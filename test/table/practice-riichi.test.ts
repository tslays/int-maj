/**
 * Riichi Practice: every answer is graded by the engine, so these tests grade
 * each question again on their own, with `scoreHand` (through `scoreText`),
 * the settlement's `winEntries` and the furiten rule on a board, across many
 * seeds. Player text names no rule number.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { board, scoreText } from "../core/styles/riichi/helpers.ts";
import { handOf } from "../../src/core/styles/riichi/hand-state.ts";
import { isFuriten, winsOnDiscard } from "../../src/core/styles/riichi/play.ts";
import { waitsFor } from "../../src/core/styles/riichi/shape.ts";
import { keyOf, kindOf } from "../../src/core/styles/riichi/tiles.ts";
import { SEATS, seatWindOf, type GameState, type Seat } from "../../src/core/kernel/game/state.ts";
import { WINDS, type Wind } from "../../src/core/kernel/tiles.ts";
import { RI_PRACTICE_KINDS, riPracticeQuestion, type RiPracticeKind, type RiPracticeQuestion } from "../../src/table/practice-riichi.ts";

const SEEDS = Array.from({ length: 60 }, (_, index) => `r${index}`);
const RULE_ID = /\b[JHRS]-\d/;

const all = (kind: RiPracticeKind) => SEEDS.map((seed) => riPracticeQuestion(seed, kind));
const dealerFor = (seatWind: Wind): Seat => SEATS[(SEATS.length - WINDS.indexOf(seatWind)) % SEATS.length]!;

/** The question's win scored again: its tiles, melds, winds, dora and how it was won. */
function rescore(question: RiPracticeQuestion, concealed = question.tiles, win = question.winningTile!) {
  return scoreText(concealed.join(" "), {
    win,
    melds: question.melds.map((meld) => ({ kind: meld.kind, tiles: meld.tiles.join(" ") })),
    tsumo: question.selfDrawn,
    dealer: question.dealer,
    seat: question.seatWind,
    round: question.roundWind,
    dora: question.doraIndicators.join(" "),
    ura: question.uraIndicators.join(" "),
    situation: { riichi: question.riichi ? 1 : 0 },
  });
}

describe("Riichi practice", () => {
  it("asks every drill with choices that hold the right answer, the same for the same seed", () => {
    for (const kind of RI_PRACTICE_KINDS) {
      for (const question of all(kind).slice(0, 20)) {
        assert.equal(question.kind, kind);
        assert.ok(question.options.length >= 3, JSON.stringify(question.options));
        assert.equal(new Set(question.options.map((option) => option.id)).size, question.options.length, "no choice twice");
        assert.ok(question.correct.length > 0 && question.correct.every((id) => question.options.some((option) => option.id === id)));
        for (const option of question.options) assert.doesNotMatch(option.label, RULE_ID, "no rule number for players");
        for (const entry of question.score?.yaku ?? []) assert.doesNotMatch(entry.name, RULE_ID);
      }
      assert.deepEqual(riPracticeQuestion("same", kind), riPracticeQuestion("same", kind));
    }
  });

  it("shows each called set with the tile that was called and whom it came from, a chi always from the left", () => {
    let seen = 0;
    for (const kind of RI_PRACTICE_KINDS) {
      for (const question of all(kind)) {
        for (const meld of question.melds) {
          seen += 1;
          assert.ok(meld.tiles.includes(meld.called), "the called tile is one of the set's");
          if (meld.kind === "chow") assert.equal(meld.side, "left");
          assert.ok(["left", "across", "right"].includes(meld.side));
        }
      }
    }
    assert.ok(seen > 0, "some questions hold called sets");
  });

  it("Winning tile: the right choices are exactly the options that complete the hand", () => {
    for (const question of all("wait")) {
      assert.equal(question.tiles.length, 13);
      assert.ok(question.riichi, "in riichi: every winning shape has a yaku");
      const waits = new Set(waitsFor(question.tiles, []).map(keyOf));
      assert.deepEqual(new Set(question.wins.map((win) => win.tile)), waits);
      for (const option of question.options) assert.equal(question.correct.includes(option.id), waits.has(option.id), option.id);
      for (const tile of question.correct) assert.ok(rescore(question, [...question.tiles, tile], tile) !== null);
      for (const win of question.wins) assert.match(win.wait, /wait|pairs/);
    }
  });

  it("Has it a yaku?: no yaku exactly when the engine finds none; every other choice is a yaku it does not make", () => {
    let none = 0;
    for (const question of all("yaku")) {
      assert.equal(question.riichi, false);
      const score = rescore(question);
      const scored = new Set(score?.yaku.map((entry) => entry.id) ?? []);
      if (score === null) {
        none += 1;
        assert.deepEqual(question.correct, ["none"]);
      } else assert.ok(scored.has(question.correct[0]!));
      for (const option of question.options) {
        if (!question.correct.includes(option.id)) assert.ok(!scored.has(option.id), `${option.id} is a decoy the hand does make`);
      }
      assert.ok(question.options.some((option) => option.id === "none"));
    }
    assert.ok(none > 10 && none < 50, `a mix of wins and no-wins: ${none} of ${SEEDS.length}`);
  });

  it("Count the hand: the answer is the engine's han and fu, or its limit; no other choice is", () => {
    for (const question of all("count")) {
      const score = rescore(question);
      assert.ok(score !== null);
      assert.equal(question.score?.han, score.han);
      assert.equal(question.score?.fu, score.fu);
      assert.equal(question.correct[0], question.score?.value);
      const expected = score.limit === null ? `${score.han} han ${score.fu} fu` : score.limit.charAt(0).toUpperCase() + score.limit.slice(1);
      assert.equal(question.correct[0], expected);
      if (!question.selfDrawn) for (const option of question.options) assert.doesNotMatch(option.label, / 20 fu$/, "no 20 fu for a ron");
    }
  });

  it("Pay the win: the answer is what the settlement takes from that player, honba and riichi sticks as the table holds them", () => {
    for (const question of all("pay")) {
      const pay = question.pay!;
      const score = rescore(question)!;
      assert.equal(question.score?.base, score.base);
      const owed = pay.payments.filter((entry) => pay.payer === null || entry.from === pay.payer).reduce((sum, entry) => sum + entry.points, 0);
      assert.equal(Number(question.correct[0]), owed + (pay.payer === null ? pay.sticks * 1000 : 0));
      // Ron: the discarder alone pays the hand and 300 a honba; tsumo: everyone, 100 a honba each.
      const payers = new Set(pay.payments.map((entry) => entry.from));
      if (question.from !== null) {
        assert.deepEqual([...payers], [question.from]);
        assert.equal(pay.payments.reduce((sum, entry) => sum + entry.points, 0), score.ron + 300 * pay.honba);
      } else {
        assert.equal(payers.size, 3);
        const hand = pay.payments.filter((entry) => !entry.honba).reduce((sum, entry) => sum + entry.points, 0);
        assert.equal(hand, question.dealer ? score.tsumo.other * 3 : score.tsumo.dealer + score.tsumo.other * 2);
      }
    }
  });

  it("Furiten or not?: graded by the furiten rule on a board, for each way a ready hand can be furiten or not", () => {
    const seen = new Set<string>();
    for (const question of all("furiten")) {
      const facts = question.furiten!;
      seen.add(facts.why);
      const dealer = dealerFor(question.seatWind);
      const state = board({
        seats: { E: { hand: question.tiles.join(" "), pond: facts.pond.join(" ") } },
        dealer,
        prevailingWind: question.roundWind,
        riichi: question.riichi ? ["E"] : [],
      });
      const marked = structuredClone(state) as GameState & { styleHand: unknown; turn: Seat };
      const passedAt = facts.passed?.since === "last-discard" ? facts.pond.length : facts.passed?.since === "before-last-discard" ? facts.pond.length - 1 : undefined;
      marked.styleHand = { ...handOf(state), passed: passedAt === undefined ? {} : { E: passedAt }, riichiFuriten: facts.passed?.since === "riichi" ? ["E"] : [] };
      marked.turn = SEATS.find((seat) => seatWindOf(state, seat) === question.from)!;
      const waits = new Set(waitsFor(question.tiles, []).map(keyOf));
      const tile = question.winningTile!;
      const expected = !waits.has(keyOf(kindOf(tile))) ? "miss" : isFuriten(marked, "E") ? "furiten" : winsOnDiscard(marked, "E", tile) ? "ron" : "none";
      assert.deepEqual(question.correct, [expected], JSON.stringify(facts));
      if (facts.why === "own-pond") assert.ok(facts.pond.some((key) => waits.has(keyOf(kindOf(key)))));
    }
    assert.deepEqual([...seen].sort(), ["clean", "no-wait", "own-pond", "passed", "passed-before", "riichi-passed"]);
  });

  it("Safe tile: the right choice is in the riichi player's pond; the others are not, and what deals in is the engine's", () => {
    for (const question of all("safe")) {
      const safe = question.safe!;
      const pond = new Set(safe.pond.map(kindOf));
      for (const option of question.options) {
        assert.ok(question.tiles.some((key) => kindOf(key) === kindOf(option.id)), "a tile you hold");
        assert.equal(question.correct.includes(option.id), pond.has(kindOf(option.id)), option.id);
      }
      for (const key of safe.waits) assert.ok(!pond.has(kindOf(key)), "their riichi is not furiten");
      for (const key of safe.dealsIn) assert.ok(safe.waits.some((wait) => kindOf(wait) === kindOf(key)));
      for (const { tile, of } of safe.suji) assert.equal(Math.abs(Number(tile[1]) - Number(of[1])), 3);
    }
  });

  it("Name the yaku: the answer is a yaku the hand makes; the lookalikes beside it are not", () => {
    for (const question of all("name")) {
      const score = rescore(question)!;
      const scored = new Set(score.yaku.map((entry) => entry.id));
      assert.ok(scored.has(question.correct[0]!));
      for (const option of question.options) if (!question.correct.includes(option.id)) assert.ok(!scored.has(option.id), option.id);
    }
  });

  it("asks again from a missed theme about half the time", () => {
    const asked = SEEDS.map((seed) => riPracticeQuestion(seed, "name", ["chiitoitsu"]).topic);
    const share = asked.filter((topic) => topic === "chiitoitsu").length / asked.length;
    assert.ok(share > 0.3 && share < 0.8, String(share));
  });
});
