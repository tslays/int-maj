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

  it("shows a set to recognise without asking for a tap on it, and only tiles of the hand", () => {
    for (const lesson of [...course.lessons, ...course.advanced]) {
      for (const step of lesson.steps) {
        // Owner, 2026-12-03: a tap is asked for only to make a move; a set to recognise is shown.
        const tapTile = /\btap (it|one)\b|\btap (a|an|one|the|your)\b[^.:;]*\b(tile|bamboo|circle|character|wind|dragon|flower|season|pair|pung|chow|kong|set)s?\b/i;
        if (!("act" in step.expect)) assert.doesNotMatch(step.say, tapTile, `${lesson.id}: "${step.say}" asks for a tap on tiles without a move`);
        if (!("show" in step.expect)) continue;
        const hand = lesson.stack.hands?.E ?? [];
        for (const tile of step.expect.show) assert.ok(hand.includes(tile), `${lesson.id}: ${tile} is in your hand`);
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
    assert.equal(routeApi(context, { method: "GET", path: "/api/course", query: new URLSearchParams("style=singapore") })?.status, 404);
    assert.equal(routeApi(context, { method: "POST", path: "/api/course/start", query: new URLSearchParams(), body: { style: "western", lesson: 9 } })?.status, 400);
    assert.equal(routeApi(context, { method: "POST", path: "/api/course/start", query: new URLSearchParams(), body: { style: "western", lesson: 8, track: "advanced" } })?.status, 400);
    assert.equal(routeApi(context, { method: "POST", path: "/api/course/start", query: new URLSearchParams(), body: { style: "western", lesson: 0, track: "expert" } })?.status, 400);
  });
});
