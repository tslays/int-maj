import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createApiContext, routeApi } from "../../src/table/api.ts";
import { courseFor } from "../../src/table/course.ts";
import { call, playLesson, type Answer } from "../helpers/course-play.ts";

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
  for (const style of ["western", "singapore", "riichi"]) {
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

  it("lists its six lessons, and the six of the advanced course", () => {
    const list = call(createApiContext(), "/api/course?style=singapore") as unknown as { lessons: { id: string }[]; advanced: { id: string }[] };
    assert.deepEqual(
      list.lessons.map((lesson) => lesson.id),
      ["tiles", "aim", "turn", "calls", "winning", "first-hand"],
    );
    assert.deepEqual(
      list.advanced.map((lesson) => lesson.id),
      ["tai", "kongs", "bites", "pay-all", "missed", "dead-wall"],
    );
    const ids = [...list.lessons, ...list.advanced].map((lesson) => lesson.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  for (const [index, lesson] of course.lessons.entries()) {
    it(`plays "${lesson.name}" through on the engine, every step in turn`, () => {
      const { played } = playLesson("singapore", index);
      const steps = [...new Set(played.map((entry) => entry.step))];
      for (let step = 0; step < lesson.steps.length; step++) assert.ok(steps.includes(step), `step ${step} of ${lesson.id} was never reached`);
    });
  }

  for (const [index, lesson] of course.advanced.entries()) {
    it(`plays the advanced "${lesson.name}" through on the engine, every step in turn`, () => {
      const { played } = playLesson("singapore", index, undefined, "advanced");
      const steps = [...new Set(played.map((entry) => entry.step))];
      for (let step = 0; step < lesson.steps.length; step++) assert.ok(steps.includes(step), `step ${step} of ${lesson.id} was never reached`);
    });
  }

  it("cites rules/singapore/RULES.md for every line, in one short sentence or two, and never a house rule", () => {
    // S-nnn: a rule of Parts I-II. No H-n: the courses teach the standard rules only (owner, 2026-12-03).
    const cites = /^S-\d{3}$/;
    for (const lesson of [...course.lessons, ...course.advanced]) {
      for (const step of lesson.steps) {
        assert.ok(step.cite.length > 0 && step.cite.every((cite) => cites.test(cite)), `${lesson.id}: ${step.say}`);
        assert.ok(step.say.length <= 140, `${lesson.id}: too long: ${step.say}`);
      }
    }
  });

  it("deals at the default house rules, whatever the player has set", () => {
    for (const [lesson, track] of [[4, "beginner"], [0, "advanced"], [5, "advanced"]] as const) {
      const opened = call(createApiContext(), "/api/course/start", { style: "singapore", lesson, track });
      const options = opened.view.styleOptions ?? {};
      assert.ok(options.minTai === undefined || options.minTai === 1);
      assert.ok(options.limit === undefined || options.limit === 5);
      assert.ok(options.scale === undefined || options.scale === "standard");
    }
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

  describe("the advanced course says what the engine does", () => {
    const at = (id: string) => course.advanced.findIndex((lesson) => lesson.id === id);
    const says = (id: string) => course.advanced[at(id)]!.steps.map((step) => step.say).join(" ");
    const play = (id: string) => playLesson("singapore", at(id), undefined, "advanced");
    const paid = (ledger: readonly { from: string; to: string; points: number | null }[], from: string, to = "E") =>
      ledger.filter((entry) => entry.from === from && entry.to === to).reduce((sum, entry) => sum + (entry.points ?? 0), 0);

    it("Tai and payment: a Half Flush, a dragon pung and an animal, 4 tai; the thrower pays 16, the others 8", () => {
      const { last } = play("tai");
      const result = last.view.result!;
      assert.deepEqual([result.winner, result.from, result.points], ["E", "S", 4]);
      assert.equal(result.patternName, "Half Flush");
      // The Rooster is set out and scores; West's flower, 3, scores nothing for East.
      assert.deepEqual([last.view.player.animals, last.view.player.flowers], [["a3"], ["f3"]]);
      assert.deepEqual([paid(last.view.ledger, "S"), paid(last.view.ledger, "W"), paid(last.view.ledger, "N")], [16, 8, 8]);
      assert.match(says("tai"), /4 tai/);
      assert.match(says("tai"), /pays you 16 and the others 8 each/);
    });

    it("Instant payments: kongs: 4 from each for a concealed kong revealed, 2 for a kong from a throw", () => {
      const { last } = play("kongs");
      assert.deepEqual(
        last.view.ledger.map((entry) => [entry.from, entry.to, entry.points, entry.kind]),
        [
          ["S", "E", 4, "singapore:kong"],
          ["W", "E", 4, "singapore:kong"],
          ["N", "E", 4, "singapore:kong"],
          ["S", "E", 2, "singapore:kong"],
          ["W", "E", 2, "singapore:kong"],
          ["N", "E", 2, "singapore:kong"],
        ],
      );
      assert.match(says("kongs"), /4 units from each/);
      assert.match(says("kongs"), /2 units from each/);
    });

    it("Instant payments: bites and sets: a dealt bite pays 4 from each, a drawn one 2", () => {
      const opened = call(createApiContext(), "/api/course/start", { style: "singapore", lesson: at("bites"), track: "advanced" });
      assert.deepEqual(opened.view.ledger.map((entry) => [entry.from, entry.points, entry.kind]), [["S", 4, "singapore:bite"], ["W", 4, "singapore:bite"], ["N", 4, "singapore:bite"]]);
      const { last } = play("bites");
      assert.deepEqual(last.view.player.seasons, ["s1"]);
      assert.deepEqual(last.view.ledger.slice(3).map((entry) => [entry.from, entry.points, entry.kind]), [["S", 2, "singapore:bite"], ["W", 2, "singapore:bite"], ["N", 2, "singapore:bite"]]);
      assert.match(says("bites"), /pays double, 4 from each/);
      assert.match(says("bites"), /2 from each/);
    });

    it("Paying for all: West threw the third dragon to two shown dragon pungs and pays the whole 3-tai win, 16", () => {
      const { last } = play("pay-all");
      const result = last.view.result!;
      assert.deepEqual([result.winner, result.from, result.points, result.patternName], ["E", "W", 3, "Three Lesser Scholars"]);
      assert.deepEqual([paid(last.view.ledger, "W"), paid(last.view.ledger, "S"), paid(last.view.ledger, "N")], [16, 0, 0]);
      assert.match(says("pay-all"), /3 tai/);
      assert.match(says("pay-all"), /West pays the whole win, 16/);
    });

    it("Missed tiles: after a pass, the next South wind thrown is barred; drawing one still wins", () => {
      const { last, answers } = play("missed");
      // West threw a South wind while the miss held, and the table stopped for no claim of yours:
      // with your hand waiting on it, only the bar (S-027) keeps Mah Jong off.
      const west = last.view.opponents.find((seat) => seat.seat === "W")!;
      assert.deepEqual(west.discards, ["wS"]);
      for (const answer of answers.filter((item) => item.course?.step === 4)) {
        assert.ok(!answer.legalActions.some((action) => action.type === "Claim"), "no claim on the barred South wind");
      }
      const result = last.view.result!;
      assert.deepEqual([result.winner, result.from], ["E", null]);
    });

    it("The end of the wall pays nothing out", () => {
      assert.deepEqual(play("dead-wall").last.view.ledger, []);
    });

    it("teaches no house-rule option (owner, 2026-12-03)", () => {
      for (const lesson of [...course.lessons, ...course.advanced]) {
        for (const step of lesson.steps) assert.doesNotMatch(step.say, /house rule|stricter|half scale|10-tai|Settings/i, `${lesson.id}: ${step.say}`);
      }
    });
  });
});

describe("the Riichi course", () => {
  const course = courseFor("riichi")!;

  it("lists its six lessons", () => {
    const list = call(createApiContext(), "/api/course?style=riichi") as unknown as { lessons: { id: string }[]; advanced: { id: string }[] };
    assert.deepEqual(
      list.lessons.map((lesson) => lesson.id),
      ["tiles", "aim", "turn", "calls", "winning", "first-hand"],
    );
  });

  for (const [index, lesson] of course.lessons.entries()) {
    it(`plays "${lesson.name}" through on the engine, every step in turn`, () => {
      const { played } = playLesson("riichi", index);
      const steps = [...new Set(played.map((entry) => entry.step))];
      for (let step = 0; step < lesson.steps.length; step++) assert.ok(steps.includes(step), `step ${step} of ${lesson.id} was never reached`);
    });
  }

  it("cites rules/riichi/RULES.md for every line, in one short sentence or two, and never a house rule", () => {
    // J-nnn: a rule of Parts I-II. No H-n: the courses teach the Casual preset only (owner, 2026-12-04).
    const cites = /^J-\d{3}$/;
    for (const lesson of [...course.lessons, ...course.advanced]) {
      for (const step of lesson.steps) {
        assert.ok(step.cite.length > 0 && step.cite.every((cite) => cites.test(cite)), `${lesson.id}: ${step.say}`);
        assert.ok(step.say.length <= 140, `${lesson.id}: too long: ${step.say}`);
        // The rule numbers are ours: the player never sees one (owner, 2026-12-04).
        assert.doesNotMatch(step.say, /\b[JHRS]-\d/, `${lesson.id}: ${step.say}`);
      }
    }
  });

  it("deals at Casual, whatever the player has set, with a red five among your tiles (The tiles)", () => {
    const opened = call(createApiContext(), "/api/course/start", { style: "riichi", lesson: 0 });
    assert.equal(opened.view.styleOptions, undefined, "the default table: Casual");
    assert.ok(opened.view.player.hand.includes("b0"));
    assert.equal(opened.view.player.hand.length, 14);
  });

  it("turns a second dora indicator for the concealed kong (Calls)", () => {
    const { last } = playLesson("riichi", 3);
    const table = last.view.styleTable as { doraIndicators: string[] };
    assert.equal(table.doraIndicators.length, 2);
    assert.ok(last.view.player.melds.some((meld) => meld.kind === "kong" && meld.tiles.every((tile) => tile === "b9")));
  });

  it("says the yaku and the payment the engine scores (Riichi and winning)", () => {
    const { last } = playLesson("riichi", 4);
    const result = last.view.result!;
    assert.equal(result.winner, "E");
    assert.equal(result.selfDrawn, true);
    const win = (result.details as { wins: { yaku: { id: string }[]; han: number; fu: number; dora: number; red: number; ura: number }[] }).wins[0]!;
    assert.deepEqual(win.yaku.map((yaku) => yaku.id), ["riichi", "menzen-tsumo"], "no ippatsu, no pinfu, no double riichi");
    assert.deepEqual([win.han, win.dora + win.red + win.ura], [2, 0]);
    assert.deepEqual(
      last.view.ledger.map((entry) => [entry.from, entry.to, entry.points]),
      [["S", "E", 1000], ["W", "E", 1000], ["N", "E", 1000]],
    );
    // Your own stick back from the table.
    assert.deepEqual(last.view.deposits?.map((entry) => [entry.seat, entry.direction, entry.points]), [["E", "in", 1000], ["E", "out", 1000]]);
    const says = course.lessons[4]!.steps.map((step) => step.say).join(" ");
    assert.match(says, /two yaku, 2 han/);
    assert.match(says, /take 1,000 from each player, and your riichi stick comes back/);
  });

  it("plays the same way every time", () => {
    assert.deepEqual(playLesson("riichi", 4).played, playLesson("riichi", 4).played);
    assert.deepEqual(playLesson("riichi", 4, undefined, "advanced").played, playLesson("riichi", 4, undefined, "advanced").played);
  });

  it("lists the eight lessons of the advanced course", () => {
    const list = call(createApiContext(), "/api/course?style=riichi") as unknown as { lessons: { id: string }[]; advanced: { id: string }[] };
    assert.deepEqual(
      list.advanced.map((lesson) => lesson.id),
      ["yaku", "dora", "furiten", "han-fu", "payments", "draws", "big-hands", "reading"],
    );
    const ids = [...list.lessons, ...list.advanced].map((lesson) => lesson.id);
    assert.equal(new Set(ids).size, ids.length);
  });

  for (const [index, lesson] of course.advanced.entries()) {
    it(`plays the advanced "${lesson.name}" through on the engine, every step in turn`, () => {
      const { played } = playLesson("riichi", index, undefined, "advanced");
      const steps = [...new Set(played.map((entry) => entry.step))];
      for (let step = 0; step < lesson.steps.length; step++) assert.ok(steps.includes(step), `step ${step} of ${lesson.id} was never reached`);
    });
  }

  describe("the advanced course says what the engine does", () => {
    const at = (id: string) => course.advanced.findIndex((lesson) => lesson.id === id);
    const says = (id: string) => course.advanced[at(id)]!.steps.map((step) => step.say).join(" ");
    type Win = { seat: string; yaku: { id: string }[]; han: number; fu: number; dora: number; red: number; ura: number; limit: string | null };
    const played = (id: string) => playLesson("riichi", at(id), undefined, "advanced");
    const winOf = (last: Answer) => (last.view.result!.details as { wins: Win[] }).wins[0]!;
    const paid = (last: Answer) => last.view.ledger.map((entry) => [entry.from, entry.to, entry.points]);

    it("Yaku: pinfu, tanyao and menzen tsumo, 3 han, no dora", () => {
      const { last } = played("yaku");
      const win = winOf(last);
      assert.deepEqual(win.yaku.map((yaku) => yaku.id).sort(), ["menzen-tsumo", "pinfu", "tanyao"]);
      assert.deepEqual([win.han, win.dora + win.red + win.ura], [3, 0]);
      assert.match(says("yaku"), /three yaku, 3 han/);
    });

    it("Dora: a dora, a red five and an ura dora make a haneman, 6,000 from each", () => {
      const { last } = played("dora");
      const win = winOf(last);
      assert.deepEqual([win.dora, win.red, win.ura, win.han, win.limit], [1, 1, 1, 6, "haneman"]);
      const details = last.view.result!.details as { doraIndicators: string[]; uraIndicators: string[] };
      assert.deepEqual([details.doraIndicators, details.uraIndicators], [["c3"], ["c7"]]);
      assert.deepEqual(paid(last), [["S", "E", 6000], ["W", "E", 6000], ["N", "E", 6000]]);
      assert.match(says("dora"), /a 3 character, so your 4 character is dora[\s\S]*a 7 character, so your 8 character[\s\S]*6 han, a haneman\. Each player pays you 6,000/);
    });

    it("Furiten: no Ron on the 5 circle in your own discards, and Tsumo on the 2 circle", () => {
      const lines: string[] = [];
      const { last, answers } = playLesson("riichi", at("furiten"), (line) => lines.push(line.trim()), "advanced");
      assert.ok(answers.some((answer) => (answer.view.styleTable as { furiten?: boolean } | undefined)?.furiten === true), "the table says Furiten");
      const thrown = lines.indexOf("W discards o5");
      assert.ok(thrown >= 0, "West throws the 5 circle");
      assert.equal(lines[thrown + 1], "N draws a tile", "nobody wins on it: play goes on");
      assert.equal(last.view.result!.winner, "E");
      assert.equal(last.view.result!.selfDrawn, true);
    });

    it("Han and fu: a white dragon pung, 1 han 40 fu, 2,000 from the thrower", () => {
      const { last } = played("han-fu");
      const win = winOf(last);
      assert.deepEqual([win.yaku.map((yaku) => yaku.id), win.han, win.fu, win.dora + win.red + win.ura], [["haku"], 1, 40, 0]);
      assert.deepEqual(paid(last), [["W", "E", 2000]]);
      assert.match(says("han-fu"), /38, rounded up to 40[\s\S]*1 han and 40 fu[\s\S]*2,000/);
    });

    it("Payments and sticks: South's riichi and pinfu on your throw, 2,000, and South's stick back", () => {
      const { last } = played("payments");
      const win = winOf(last);
      assert.equal(win.seat, "S");
      assert.deepEqual([win.yaku.map((yaku) => yaku.id), win.han, win.fu], [["riichi", "pinfu"], 2, 30]);
      assert.deepEqual(paid(last), [["E", "S", 2000]]);
      assert.deepEqual(last.view.deposits?.map((entry) => [entry.seat, entry.direction, entry.points]), [["S", "in", 1000], ["S", "out", 1000]]);
      assert.match(says("payments"), /2 han and 30 fu, 2,000 points/);
    });

    it("Rounds, dealer and draws: nine terminals end the hand, nobody pays, you deal again", () => {
      const { last } = played("draws");
      const result = last.view.result!.details as { draw: string; why: string; nextDealer: string };
      assert.deepEqual([result.draw, result.why, result.nextDealer], ["abortive", "nine terminals", "E"]);
      assert.deepEqual(paid(last), []);
    });

    it("Big hands: seven pairs with riichi and menzen tsumo, 4 han 25 fu, 3,200 from each", () => {
      const { last } = played("big-hands");
      const win = winOf(last);
      assert.deepEqual([win.yaku.map((yaku) => yaku.id).sort(), win.han, win.fu], [["chiitoitsu", "menzen-tsumo", "riichi"], 4, 25]);
      assert.deepEqual(paid(last), [["S", "E", 3200], ["W", "E", 3200], ["N", "E", 3200]]);
    });

    it("Reading the table: West's riichi, and the 8 character it threw is safe", () => {
      const { last } = played("reading");
      assert.ok(Object.hasOwn(last.view.styleTable!.riichi as object, "W"), "West is in riichi");
      assert.equal(last.view.result, null, "nobody won on your throw");
      assert.ok(last.view.opponents.find((seat) => seat.seat === "W")!.discards.some((tile) => tile === "c8"));
    });
  });
});
