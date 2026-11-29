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

  it("show a Sequence Hand ready on one tile as the 0 tai it scores off a discard, with the 4 tai it pays drawn (S-070)", () => {
    // Three chows and c2 c3 c4 c5 wait on two tiles: the full 4 tai, nothing beside it.
    const open = hintsOf(board({ E: { hand: READY_SEQUENCE } }))[0]!;
    assert.equal(open.tai, 4);
    assert.equal(open.drawnTai, undefined);
    // Three chows, c1 c1 and c8 c9: ready on the c7 alone, an edge wait.
    const edge = hintsOf(board({ E: { hand: "b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c8 c9" } }))[0]!;
    assert.equal(edge.id, "sequence");
    assert.equal(edge.away, 1);
    assert.deepEqual([...edge.need], ["c7"]);
    assert.equal(edge.tai, 0, "nothing to score if the c7 is taken off a discard");
    assert.equal(edge.drawnTai, 4);
    // A closed wait (c7 c9 for the c8) is the same.
    const closed = hintsOf(board({ E: { hand: "b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c7 c9" } }))[0]!;
    assert.equal(closed.tai, 0);
    assert.equal(closed.drawnTai, 4);
    assert.deepEqual([...closed.need], ["c8"]);
  });

  it("count the tai the hand already holds in that figure, and the Lesser Sequence Hand's 1 as the drawn one", () => {
    // An animal (1 tai) beside the same edge wait: 1 tai off a discard (it can be declared), the Lesser Sequence's 1 + 1 drawn.
    const hand = "b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c8 c9";
    const edge = hintsOf(board({ E: { hand, animals: "a1" } }))[0]!;
    assert.equal(edge.entry, "lesser-sequence");
    assert.equal(edge.tai, 1);
    assert.ok(edge.drawnTai === undefined || edge.drawnTai > 1);
  });

  it("keep a two-sided wait at its full tai when the other waiting tile is already out of sight", () => {
    // c2 c3 c4 c5 waits on c2 and c5; with every c5 in sight only c2 is left to draw, yet it is still a two-sided wait.
    const state = board({ E: { hand: READY_SEQUENCE }, S: { discards: "c5 c5 c5" } });
    const first = hintsOf(state)[0]!;
    assert.equal(first.id, "sequence");
    assert.equal(first.tai, 4);
    assert.equal(first.drawnTai, undefined);
  });

  it("show the reported 14-tile hand (an edge wait, two chows called) as 0 tai off a discard", () => {
    // Issue #377: o3 o4 o5 and c1 c2 c3 called, b4 b5 b6, c8 c8 and o8 o9 held, a b1 to throw.
    const targets = hintsOf(
      board({ E: { hand: "b4 b5 b6 c8 c8 o8 o9 b1", melds: [{ kind: "chow", tiles: "o3 o4 o5" }, { kind: "chow", tiles: "c1 c2 c3" }] } }),
    );
    const sequence = targets.find((target) => target.id === "sequence")!;
    assert.equal(sequence.away, 1);
    assert.deepEqual([...sequence.need], ["o7"]);
    assert.equal(sequence.tai, 0);
    assert.equal(sequence.drawnTai, 4);
  });

  it("show a single wait with all four chows called as 0 tai and no drawn figure (S-070 (2))", () => {
    const melds = ["b1 b2 b3", "b4 b5 b6", "b7 b8 b9", "c2 c3 c4"].map((tiles) => ({ kind: "chow" as const, tiles }));
    const sequence = hintsOf(board({ E: { hand: "c8", melds } }), SINGAPORE_HINTS_MOST).find((target) => target.id === "sequence")!;
    assert.equal(sequence.tai, 0);
    assert.equal(sequence.drawnTai, undefined);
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
    assert.deepEqual(itemised.map(({ helpful: _, waits: __, ...line }) => line), plain);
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
