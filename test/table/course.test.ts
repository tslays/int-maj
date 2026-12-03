import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createApiContext, routeApi } from "../../src/table/api.ts";
import { courseFor } from "../../src/table/course.ts";
import { call, playLesson } from "../helpers/course-play.ts";

describe("the Western course", () => {
  const course = courseFor("western")!;

  it("lists its six lessons, and the eight of the advanced course", () => {
    const list = call(createApiContext(), "/api/course?style=western") as unknown as { lessons: { id: string }[]; advanced: { id: string }[] };
    assert.deepEqual(
      list.lessons.map((lesson) => lesson.id),
      ["tiles", "aim", "turn", "calls", "winning", "first-hand"],
    );
    assert.deepEqual(
      list.advanced.map((lesson) => lesson.id),
      ["fishing", "special", "scoring", "payments", "goulash", "bouquet", "false-mahjong", "reading"],
    );
    // A lesson id names one lesson of the style, whichever course it is in (its statistics and progress).
    const ids = [...list.lessons, ...list.advanced].map((lesson) => lesson.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  for (const [index, lesson] of course.lessons.entries()) {
    it(`plays "${lesson.name}" through on the engine, every step in turn`, () => {
      const { played } = playLesson("western", index);
      // Every step the player is asked for is done, in order.
      const steps = [...new Set(played.map((entry) => entry.step))];
      for (let step = 0; step < lesson.steps.length; step++) assert.ok(steps.includes(step), `step ${step} of ${lesson.id} was never reached`);
    });
  }

  for (const [index, lesson] of course.advanced.entries()) {
    it(`plays the advanced "${lesson.name}" through on the engine, every step in turn`, () => {
      const { played } = playLesson("western", index, undefined, "advanced");
      const steps = [...new Set(played.map((entry) => entry.step))];
      for (let step = 0; step < lesson.steps.length; step++) assert.ok(steps.includes(step), `step ${step} of ${lesson.id} was never reached`);
    });
  }

  it("cites a rule for every line, in one short sentence or two", () => {
    // R-nnn: Part I; II-n: a hand of Part II; III-n: a section of Part III; Cn: a row of Part III §4.
    const cites = /^(R-\d{3}[a-z]?|II-\d{1,2}|III-\d(\.\d)?|C\d)$/;
    for (const lesson of [...course.lessons, ...course.advanced]) {
      for (const step of lesson.steps) {
        assert.ok(step.cite.length > 0 && step.cite.every((cite) => cites.test(cite)), `${lesson.id}: ${step.say}`);
        assert.ok(step.say.length <= 140, `${lesson.id}: too long: ${step.say}`);
      }
    }
  });

  it("says the figures the engine scores: the worked hand, the special hand and the payments", () => {
    const at = (id: string) => course.advanced.findIndex((lesson) => lesson.id === id);
    const outcome = (id: string) => {
      const { last } = playLesson("western", at(id), undefined, "advanced");
      return last.view.result!;
    };
    // Scoring: 4 + 8 + 8 + 2 + 2 + 2 + 20 = 46, one double, 92; East collects double, 184, paid as 200.
    const scoring = outcome("scoring");
    assert.equal(scoring.ground, 46);
    assert.equal(scoring.doubles, 1);
    assert.equal(scoring.points, 92);
    const says = (id: string) => course.advanced[at(id)]!.steps.map((step) => step.say).join(" ");
    assert.match(says("scoring"), /ground score of 46/);
    assert.match(says("scoring"), /46 becomes 92/);
    // Special hands: Heavenly Twins, limit; East collects 2,000 from each.
    const special = outcome("special");
    assert.equal(special.patternName, "Heavenly Twins");
    assert.equal(special.points, 1000);
    assert.match(says("special"), /2,000 from each/);
    // Payments: South wins on your throw; West and North pay 100, you as East 200; the deal passes to South.
    const { last } = playLesson("western", at("payments"), undefined, "advanced");
    assert.equal(last.view.result!.winner, "S");
    assert.equal(last.view.result!.nextDealer, "S");
    const paid = (seat: string) => last.view.ledger.filter((entry) => entry.from === seat && entry.to === "S").reduce((sum, entry) => sum + (entry.points ?? 0), 0);
    assert.deepEqual([paid("W"), paid("N"), paid("E")], [100, 100, 200]);
  });

  it("deals the false Mah Jong hand with no Mah Jong to call, and the Goulash lesson as a Goulash", () => {
    const at = (id: string) => course.advanced.findIndex((lesson) => lesson.id === id);
    const falseHand = call(createApiContext(), "/api/course/start", { style: "western", lesson: at("false-mahjong"), track: "advanced" });
    assert.ok(!falseHand.legalActions.some((action) => action.type === "Win"));
    const goulash = call(createApiContext(), "/api/course/start", { style: "western", lesson: at("goulash"), track: "advanced" });
    assert.equal(goulash.view.phase, "exchange");
    assert.equal(goulash.course?.track, "advanced");
  });

  it("plays the same way every time", () => {
    assert.deepEqual(playLesson("western", 3).played, playLesson("western", 3).played);
  });

  it("takes only the move the step asks for", () => {
    const context = createApiContext();
    const payload = call(context, "/api/course/start", { style: "western", lesson: 2 });
    // Step 0 is a Next: no move is taken yet.
    const early = routeApi(context, { method: "POST", path: "/api/move", query: new URLSearchParams(), body: { game: payload.game, action: { type: "Discard", seat: "E", tile: "wN" } } });
    assert.equal(early?.status, 400);
    const next = call(context, "/api/course/next", { game: payload.game });
    assert.equal(next.course?.step, 1);
    const wrong = routeApi(context, { method: "POST", path: "/api/move", query: new URLSearchParams(), body: { game: payload.game, action: { type: "Discard", seat: "E", tile: "o2" } } });
    assert.equal(wrong?.status, 400);
    const right = call(context, "/api/move", { game: payload.game, action: { type: "Discard", seat: "E", tile: "wN" } });
    assert.equal(right.course?.step, 2);
    // A lesson is one hand, played once.
    const undo = routeApi(context, { method: "POST", path: "/api/undo", query: new URLSearchParams(), body: { game: payload.game } });
    assert.equal(undo?.status, 400);
  });

  it("refuses a style with no course and a lesson out of range", () => {
    const context = createApiContext();
    assert.equal(routeApi(context, { method: "GET", path: "/api/course", query: new URLSearchParams("style=nowhere") })?.status, 404);
    assert.equal(routeApi(context, { method: "POST", path: "/api/course/start", query: new URLSearchParams(), body: { style: "western", lesson: 9 } })?.status, 400);
    assert.equal(routeApi(context, { method: "POST", path: "/api/course/start", query: new URLSearchParams(), body: { style: "western", lesson: 8, track: "advanced" } })?.status, 400);
    assert.equal(routeApi(context, { method: "POST", path: "/api/course/start", query: new URLSearchParams(), body: { style: "western", lesson: 0, track: "expert" } })?.status, 400);
  });
});

// Owner, 2026-12-03: a tap is asked for only to make a move; a set to recognise is shown.
// Every style's lessons, beginner and advanced.
describe("every course", () => {
  for (const style of ["western", "singapore"]) {
    const course = courseFor(style)!;
    it(`${style}: shows a set to recognise without asking for a tap on it, and only tiles of the hand`, () => {
      for (const lesson of [...course.lessons, ...course.advanced]) {
        for (const step of lesson.steps) {
          const tapTile = /\btap (it|one)\b|\btap (a|an|one|the|your)\b[^.:;]*\b(tile|bamboo|circle|character|wind|dragon|flower|season|animal|pair|pung|chow|kong|set)s?\b/i;
          if (!("act" in step.expect)) assert.doesNotMatch(step.say, tapTile, `${lesson.id}: "${step.say}" asks for a tap on tiles without a move`);
          if (!("show" in step.expect)) continue;
          const hand = lesson.stack.hands?.E ?? [];
          for (const tile of step.expect.show) assert.ok(hand.includes(tile), `${lesson.id}: ${tile} is in your hand`);
        }
      }
    });
  }
});

describe("the Singapore course", () => {
  const course = courseFor("singapore")!;

  it("lists its six lessons", () => {
    const list = call(createApiContext(), "/api/course?style=singapore") as unknown as { lessons: { id: string }[]; advanced: { id: string }[] };
    assert.deepEqual(
      list.lessons.map((lesson) => lesson.id),
      ["tiles", "aim", "turn", "calls", "winning", "first-hand"],
    );
    assert.deepEqual(list.advanced, []);
  });

  for (const [index, lesson] of course.lessons.entries()) {
    it(`plays "${lesson.name}" through on the engine, every step in turn`, () => {
      const { played } = playLesson("singapore", index);
      const steps = [...new Set(played.map((entry) => entry.step))];
      for (let step = 0; step < lesson.steps.length; step++) assert.ok(steps.includes(step), `step ${step} of ${lesson.id} was never reached`);
    });
  }

  it("cites rules/singapore/RULES.md for every line, in one short sentence or two", () => {
    // S-nnn: a rule of Parts I-II; H-n: a house rule of Part III §2.
    const cites = /^(S-\d{3}|H-\d)$/;
    for (const lesson of course.lessons) {
      for (const step of lesson.steps) {
        assert.ok(step.cite.length > 0 && step.cite.every((cite) => cites.test(cite)), `${lesson.id}: ${step.say}`);
        assert.ok(step.say.length <= 140, `${lesson.id}: too long: ${step.say}`);
      }
    }
  });

  it("deals at the default house rules, whatever the player has set", () => {
    const opened = call(createApiContext(), "/api/course/start", { style: "singapore", lesson: 4 });
    const options = opened.view.styleOptions ?? {};
    assert.ok(options.minTai === undefined || options.minTai === 1);
    assert.ok(options.limit === undefined || options.limit === 5);
  });

  it("sets out your flower and animal and replaces them from the end of the wall (The tiles)", () => {
    const opened = call(createApiContext(), "/api/course/start", { style: "singapore", lesson: 0 });
    const you = opened.view.player;
    assert.deepEqual([you.flowers, you.animals], [["f1"], ["a1"]]);
    assert.ok(you.hand.includes("wS") && you.hand.includes("dW"));
    assert.equal(you.hand.length, 14);
    assert.ok(opened.view.opponents.every((seat) => seat.flowers.length + seat.seasons.length + (seat.animals?.length ?? 0) === 0));
    // Nobody else holds a bonus tile: nothing is paid out in the lesson.
    assert.deepEqual(opened.view.ledger, []);
  });

  it("says the drawn flower and the kong payment the engine makes (A turn, Calls)", () => {
    const turn = playLesson("singapore", 2);
    assert.deepEqual(turn.last.view.player.flowers, ["f3"]);
    const calls = playLesson("singapore", 3);
    assert.deepEqual(
      calls.last.view.ledger.map((entry) => [entry.from, entry.to, entry.points]),
      [["S", "E", 4], ["W", "E", 4], ["N", "E", 4]],
    );
  });

  it("says the tai and the payment the engine scores (Winning)", () => {
    const { last } = playLesson("singapore", 4);
    const result = last.view.result!;
    assert.equal(result.winner, "E");
    assert.equal(result.from, "W");
    assert.equal(result.points, 1);
    const paid = (seat: string) => last.view.ledger.filter((entry) => entry.from === seat && entry.to === "E").reduce((sum, entry) => sum + (entry.points ?? 0), 0);
    assert.deepEqual([paid("W"), paid("S"), paid("N")], [2, 1, 1]);
    const says = course.lessons[4]!.steps.map((step) => step.say).join(" ");
    assert.match(says, /pays you 2 and the others 1 each/);
  });

  it("plays the same way every time", () => {
    assert.deepEqual(playLesson("singapore", 3).played, playLesson("singapore", 3).played);
  });
});
