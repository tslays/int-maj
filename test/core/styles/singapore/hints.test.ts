/** Singapore Hints (src/core/styles/singapore/hints.ts): the nearest scoring targets, from the seat's own view only. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { apply, isApplyError, newGame, viewFor, type GameState } from "../../../../src/core/game/index.ts";
import { countsOf } from "../../../../src/core/kernel/game/bot-kit.ts";
import { styleFor } from "../../../../src/core/kernel/style.ts";
import { chooseSingaporeAction, planningOf } from "../../../../src/core/styles/singapore/bot.ts";
import { linesOf, type PlanHand, type PlanTune } from "../../../../src/core/styles/singapore/bot/plan.ts";
import { singaporeHandIndex } from "../../../../src/core/styles/singapore/hand-index.ts";
import { singaporeHints, SINGAPORE_HINTS_MOST, SINGAPORE_HINTS_SHOWN } from "../../../../src/core/styles/singapore/hints.ts";
import { singaporeStyle } from "../../../../src/core/styles/singapore/index.ts";
import { board } from "./helpers.ts";

// Three chows and c2 c3 c4 c5: ready for a Sequence Hand, a c2 or a c5 making the pair.
const READY_SEQUENCE = "b1 b2 b3 b4 b5 b6 b7 b8 b9 c2 c3 c4 c5";

const hintsOf = (state: GameState, limit?: number) => singaporeHints(viewFor(state, "E"), limit);

describe("Singapore hints", () => {
  it("are the Singapore style's, and Western has none", () => {
    assert.equal(styleFor(newGame("sg-hints-0", { style: "singapore" }).state).hints, singaporeStyle.hints);
    assert.equal(styleFor(newGame("sg-hints-0").state).hints, undefined);
  });

  it("name the nearest target with its tai, the tile it needs and a chance", () => {
    const targets = hintsOf(board({ E: { hand: READY_SEQUENCE } }));
    const first = targets[0]!;
    assert.equal(first.id, "sequence");
    assert.equal(first.name, "Sequence Hand");
    assert.equal(first.entry, "sequence");
    assert.equal(first.tai, 4);
    assert.equal(first.limit, false);
    assert.equal(first.away, 1);
    // c2 c3 c4 c5 waits on either end: the c2 makes the pair, the c5 makes the pair.
    assert.deepEqual([...first.need].sort(), ["c2", "c5"]);
    assert.deepEqual(first.unseen, { c2: 3, c5: 3 }, "one of each is in your hand: three are unseen");
    assert.ok(first.chance > 0.2 && first.chance <= 1, `chance ${first.chance}`);
  });

  it("call the all-chows hand the Lesser Sequence Hand once a bonus tile is held (S-070, S-071)", () => {
    const first = hintsOf(board({ E: { hand: READY_SEQUENCE, flowers: "f3" } }))[0]!;
    assert.equal(first.id, "sequence");
    assert.equal(first.name, "Lesser Sequence Hand");
    assert.equal(first.entry, "lesser-sequence");
    assert.equal(first.tai, 1);
  });

  it("say a complete line is complete, on the turn's 14 tiles", () => {
    const targets = hintsOf(board({ E: { hand: `${READY_SEQUENCE} c5` } }));
    const done = targets.find((target) => target.id === "sequence")!;
    assert.equal(done.away, 0);
    assert.deepEqual(done.need, []);
    assert.equal(done.chance, 1);
    assert.equal(targets[0]!.id, "sequence", "complete comes first");
  });

  it("measure the other lines after the best discard of 14 tiles", () => {
    // Fourteen tiles, four pongs and two odd tiles: throw either and the other is the pair to wait for.
    const targets = hintsOf(board({ E: { hand: "b2 b2 b2 c4 c4 c4 o6 o6 o6 wE wE wE dR c9" } }), SINGAPORE_HINTS_MOST);
    const triplets = targets.find((target) => target.id === "triplets")!;
    assert.equal(triplets.away, 1, "ready after one discard");
    assert.deepEqual([...triplets.need].sort(), ["c9", "dR"]);
  });

  it("only offer targets that reach the table's minimum tai, and no more than asked", () => {
    for (const minTai of [1, 2]) {
      for (let game = 0; game < 6; game++) {
        const { state } = newGame(`sg-hints-min-${game}`, { style: "singapore", styleOptions: { minTai } });
        const view = viewFor(state, "E");
        const all = singaporeHints(view, SINGAPORE_HINTS_MOST);
        for (const target of all) assert.ok(target.tai >= minTai, `${target.id} ${target.tai} < ${minTai}`);
        assert.ok(singaporeHints(view).length <= SINGAPORE_HINTS_SHOWN);
        assert.ok(singaporeHints(view, 1).length <= 1);
        assert.ok(all.length <= SINGAPORE_HINTS_MOST);
      }
    }
  });

  it("list nearest first, then what a line is worth", () => {
    const targets = hintsOf(board({ E: { hand: "b1 b2 b3 b5 b5 b6 b7 c2 c3 c4 c8 wE wE" } }), SINGAPORE_HINTS_MOST);
    for (let i = 1; i < targets.length; i++) assert.ok(targets[i - 1]!.away <= targets[i]!.away);
  });

  it("read the seat's own view and nothing of another seat's concealed tiles", () => {
    const base = { E: { hand: READY_SEQUENCE } };
    const one = board({ ...base, S: { hand: "b1 b1 b1 b2 b2 b2 c1 c1 c1 o1 o1 o1 wE" } });
    const other = board({ ...base, S: { hand: "dR dR dR dG dG dG dW dW dW wS wS wS wN" }, W: { hand: "o9 o9 o9 o8 o8 o8 c9 c9 c9 b9 b9 b9 wW" } });
    // Same discards on both tables: what is in sight is the same, only the concealed tiles differ.
    assert.deepEqual(hintsOf(one, SINGAPORE_HINTS_MOST), hintsOf(other, SINGAPORE_HINTS_MOST));
  });

  it("are empty once the hand is over", () => {
    const state = board({ E: { hand: READY_SEQUENCE } });
    assert.deepEqual(singaporeHints({ ...viewFor(state, "E"), phase: "finished" }), []);
  });

  it("leave out a line no unseen tile can bring nearer", () => {
    // Three chows, c2 c3 c4 and a lone c9, all four c9 in sight (one held, three thrown): the hand waits on a tile that cannot come.
    const dead = "b1 b2 b3 b4 b5 b6 b7 b8 b9 c2 c3 c4 c9";
    assert.ok(hintsOf(board({ E: { hand: dead } }), SINGAPORE_HINTS_MOST).some((target) => target.id === "sequence"));
    const targets = hintsOf(board({ E: { hand: dead }, S: { discards: "c9 c9 c9" } }), SINGAPORE_HINTS_MOST);
    assert.ok(!targets.some((target) => target.id === "sequence"));
  });

  it("price a line as the bot does: asking for the tiles changes no figure", () => {
    const state = board({ E: { hand: READY_SEQUENCE } });
    const plan = planningOf(viewFor(state, "E"));
    const hand: PlanHand = { concealed: countsOf(viewFor(state, "E").player.hand), melds: plan.melds, bonusTai: plan.bonusTai, hasBonus: plan.hasBonus };
    const tune: PlanTune = { simple: false, haste: 0.35, greed: 1 };
    const plain = linesOf(hand, plan.table, tune);
    const itemised = linesOf(hand, plan.table, tune, true);
    assert.deepEqual(itemised.map(({ helpful: _, ...line }) => line), plain);
  });

  it("only link to entries the index of all hands has, through whole games", () => {
    const indexed = new Set(singaporeHandIndex().hands.map((hand) => hand.id));
    let seen = 0;
    for (const seed of ["sg-hints-a", "sg-hints-b"]) {
      let state: GameState = newGame(seed, { style: "singapore" }).state;
      for (let step = 0; step < 400 && state.phase !== "finished"; step++) {
        const view = viewFor(state, "E");
        for (const target of singaporeHints(view, SINGAPORE_HINTS_MOST)) {
          seen++;
          if (target.entry !== null) assert.ok(indexed.has(target.entry), `${target.entry} is not in the index`);
          assert.ok(target.chance >= 0 && target.chance <= 1);
          assert.ok(target.away >= 0 && target.away <= 6);
          assert.equal(target.need.length, Object.keys(target.unseen).length);
        }
        const seat = state.turn;
        const next = apply(state, chooseSingaporeAction(viewFor(state, seat), seat) ?? viewFor(state, seat).legalActions[0]!);
        if (isApplyError(next)) break;
        state = next.state;
      }
    }
    assert.ok(seen > 20, `only ${seen} targets seen`);
  });
});
