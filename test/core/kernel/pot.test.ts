/**
 * The pot and the running score (src/core/kernel/game/pot.ts): points on the
 * table that no seat owns until a style hands them out (Riichi deposits,
 * J-040, J-047, J-085), and each seat's points from hand to hand (J-011).
 * The ledger stays seat to seat; the pot is carried, its record is per hand.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  draftOf,
  handTotals,
  nextHand,
  payIntoPot,
  payOutOfPot,
  scoresNow,
  viewFor,
  type GameState,
} from "../../../src/core/game/index.ts";
import { fixture } from "../../helpers/game-fixture.ts";
import { plainStyle, withStyle } from "../../helpers/plain-style.ts";

const START = { E: 25000, S: 25000, W: 25000, N: 25000 };

/** A hand where S and W each put 1,000 on the table, then E paid N 8,000 and N took the pot. */
function played(): GameState {
  const draft = draftOf({ ...fixture({ phase: "discard", turn: "E" }), scores: START, pot: 1000 });
  payIntoPot(draft, "S", 1000, "riichi deposit", "western:deposit");
  payIntoPot(draft, "W", 1000, "riichi deposit", "western:deposit");
  draft.ledger.push({ from: "E", to: "N", points: 8000, reason: "win", kind: "win" });
  payOutOfPot(draft, "N", 3000, "the deposits on the table", "western:deposit");
  draft.phase = "finished";
  draft.result = {
    kind: "win", winner: "N", from: "E", selfDrawn: false, patternId: null, patternName: null, tier: null,
    points: 8000, ground: null, doubles: null, raw: null, limit: 0, nextDealer: "S", reason: "test",
  };
  return draft as GameState;
}

describe("the pot", () => {
  it("records each deposit and moves the pot", () => {
    const state = played();
    assert.equal(state.pot, 0);
    assert.deepEqual(
      state.deposits?.map((entry) => `${entry.seat} ${entry.direction} ${entry.points}`),
      ["S in 1000", "W in 1000", "N out 3000"],
    );
  });

  it("never pays out more than it holds, nor a figure that is not positive", () => {
    const draft = draftOf(fixture());
    payIntoPot(draft, "E", 1000, "deposit", "western:deposit");
    assert.throws(() => payOutOfPot(draft, "S", 2000, "too much", "western:deposit"), /holds 1000/);
    assert.throws(() => payIntoPot(draft, "S", 0, "nothing", "western:deposit"), /positive/);
  });

  it("adds the deposits to the ledger in each seat's change, and to the running score", () => {
    const state = played();
    assert.deepEqual(handTotals(state), { E: -8000, S: -1000, W: -1000, N: 11000 });
    assert.deepEqual(scoresNow(state), { E: 17000, S: 24000, W: 24000, N: 36000 });
    assert.equal(scoresNow(fixture()), null, "no running score in a game without one");
  });

  it("carries the score and the pot into the next hand, and clears the hand's record", () => {
    withStyle(plainStyle(), () => {
      const before = { ...played(), pot: 2000 };
      const next = nextHand(before).state;
      assert.deepEqual(next.scores, { E: 17000, S: 24000, W: 24000, N: 36000 });
      assert.equal(next.pot, 2000);
      assert.equal("deposits" in next, false);
    });
  });

  it("is public: every seat's view shows the scores, the pot and the deposits", () => {
    withStyle(plainStyle(), () => {
      const view = viewFor(played(), "E");
      assert.deepEqual(view.scores, START);
      assert.equal(view.pot, 0);
      assert.equal(view.deposits?.length, 3);
      const plain = viewFor(fixture(), "E");
      for (const field of ["scores", "pot", "deposits"]) assert.equal(field in plain, false, field);
    });
  });
});
