/**
 * Singapore rounds and the end of the game (rules/singapore/RULES.md §L,
 * S-120-S-123), instant payments in a drawn hand (S-132) and the closed list
 * of hands (S-093).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  draftOf,
  endsGame,
  newGame,
  nextHand,
  type Draft,
  type GameState,
  type LedgerEntry,
} from "../../../../src/core/game/index.ts";
import { onBonusExposed } from "../../../../src/core/styles/singapore/payments.ts";
import { finishDrawn } from "../../../../src/core/styles/singapore/play.ts";
import { scoreWin } from "../../../../src/core/styles/singapore/tai.ts";
import { updateHand } from "../../../../src/core/styles/singapore/hand-state.ts";
import { board } from "./helpers.ts";

const noEmit = (): void => {};

/** Ends the hand drawn; a kong made in it passes the deal on (S-121, S-130). */
function drawn(state: GameState, passDeal: boolean): GameState {
  const draft = draftOf(state);
  if (passDeal) updateHand(draft, () => ({ kongs: 1 }));
  finishDrawn(draft, "wall", noEmit);
  return draft as GameState;
}

describe("Singapore rounds and the end of the game (S-120-S-123)", () => {
  it("four rounds of four dealers, East to North, then the game ends", () => {
    let state: GameState = newGame("sg-rounds", { style: "singapore", dealer: "E" }).state;
    const winds: GameState["prevailingWind"][] = [];
    for (let hand = 1; ; hand++) {
      assert.ok(hand <= 16, "the game did not end after the North round");
      winds.push(state.prevailingWind);
      state = drawn(state, true);
      if (endsGame(state)) break;
      state = nextHand(state).state;
    }
    assert.equal(winds.join(""), "EEEESSSSWWWWNNNN");
  });

  it("a dealer who keeps the deal stays in the same round, any number of times", () => {
    let state: GameState = newGame("sg-repeat", { style: "singapore", dealer: "E" }).state;
    for (let hand = 0; hand < 6; hand++) {
      state = drawn(state, false);
      assert.equal(endsGame(state), false);
      state = nextHand(state).state;
      assert.equal(state.prevailingWind, "E");
    }
    state = drawn(state, true);
    state = nextHand(state).state;
    assert.equal(state.prevailingWind, "E", "the round lasts until the deal returns to the first dealer");
  });
});

describe("Singapore drawn hands (S-132)", () => {
  it("instant payments already made stand when the hand is drawn", () => {
    const draft: Draft = draftOf(board({ E: {} }));
    for (const tile of ["a1", "a2"]) {
      (draft.players[0]!.animals ??= []).push(tile);
      onBonusExposed(draft, "E", tile, true, noEmit);
    }
    const before = (draft.ledger as LedgerEntry[]).map((entry) => ({ ...entry }));
    assert.equal(before.length, 3);
    finishDrawn(draft, "wall", noEmit);
    assert.equal(draft.result!.kind, "drawn");
    assert.deepEqual(draft.ledger, before);
  });
});

describe("Singapore hands (S-093)", () => {
  /** Whether East's hand wins on a discard of `tile` (already in the hand). */
  const wins = (hand: string, tile: string): boolean =>
    scoreWin(board({ E: { hand } }), "E", { concealed: hand.split(" "), winningTile: tile, selfDrawn: false }) !== null;

  it("seven pairs is no hand, though four sets and a pair with a tai are", () => {
    assert.equal(wins("b1 b1 b3 b3 b5 b5 c2 c2 c4 c4 o6 o6 o8 o8", "o8"), false);
    assert.equal(wins("b1 b2 b3 b4 b5 b6 c2 c3 c4 dR dR dR o9 o9", "o9"), true);
  });
});
