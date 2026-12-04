/**
 * The kernel hooks a style uses to limit play and to end the game
 * (docs/ENGINE.md): `mayDiscard` and `mayKong` (Riichi: the hand locked after
 * riichi, J-042, J-043; no swap-calling, J-023), and `endsGame` (Riichi: the
 * game length, a seat below zero, J-010, J-090). A style without them plays
 * exactly as before.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { apply, draftOf, endsGame, isApplyError, legalActions, newGame, nextHand, scoresNow, type GameState } from "../../../src/core/game/index.ts";
import { fixture, play, playError } from "../../helpers/game-fixture.ts";
import { plainStyle, withStyle } from "../../helpers/plain-style.ts";

const hands = {
  E: "c5 c5 c5 c5 b9 b9 c9 c9 o9 o4 o4 dR wN o5",
  S: "b1 b1 b1 c2 c3 c4 o6 o7 o8 dW dW dG wE",
  W: "c1 c1 c1 c6 c7 c8 o1 o2 o3 dG dW b2 b3",
  N: "wE wE wS wS wW wW wN wN dR dR c9 o9 b9",
};
const drawn = (): GameState => fixture({ phase: "discard", turn: "E", hands, lastDraw: { seat: "E", tile: "o5", end: "front" } });

describe("mayDiscard", () => {
  it("offers and accepts only the tiles the style allows", () => {
    const lockedHand = plainStyle({ mayDiscard: (state, seat, tile) => state.lastDraw?.seat !== seat || tile === state.lastDraw.tile });
    withStyle(lockedHand, () => {
      const throws = legalActions(drawn(), "E").filter((action) => action.type === "Discard");
      assert.deepEqual(throws, [{ type: "Discard", seat: "E", tile: "o5" }]);
      playError(drawn(), { type: "Discard", seat: "E", tile: "b9" }, /may not discard b9 now/);
      assert.equal(play(drawn(), { type: "Discard", seat: "E", tile: "o5" }).state.lastDiscard?.tile, "o5");
    });
  });

  it("without it every tile in hand may be thrown", () => {
    withStyle(plainStyle(), () => {
      assert.equal(legalActions(drawn(), "E").filter((action) => action.type === "Discard").length, 8);
    });
  });
});

describe("mayKong", () => {
  it("takes away a kong the wall and the turn would allow", () => {
    withStyle(plainStyle({ mayKong: (_state, _seat, _tile, kind) => kind !== "concealed" }), () => {
      assert.ok(!legalActions(drawn(), "E").some((action) => action.type === "ConcealedKong"));
      playError(drawn(), { type: "ConcealedKong", seat: "E", tile: "c5" }, /may not declare a kong of c5 now/);
    });
    withStyle(plainStyle(), () => {
      assert.ok(legalActions(drawn(), "E").some((action) => action.type === "ConcealedKong"));
    });
  });
});

describe("endsGame", () => {
  /** A finished hand in which E paid S `paid`, every seat having started from `start`. */
  const finished = (start: number, paid: number): GameState => {
    const draft = draftOf(fixture({ phase: "discard", turn: "E", hands }));
    draft.scores = { E: start, S: start, W: start, N: start };
    draft.ledger.push({ from: "E", to: "S", points: paid, reason: "win", kind: "win" });
    draft.phase = "finished";
    draft.result = {
      kind: "win", winner: "S", from: "E", selfDrawn: false, patternId: null, patternName: null, tier: null,
      points: paid, ground: null, doubles: null, raw: null, limit: 0, nextDealer: "S", reason: "test",
    };
    return draft as GameState;
  };
  const bust = plainStyle({ endsGame: (state) => Object.values(scoresNow(state) ?? {}).some((points) => points < 0) });

  it("lets the style end the game (a seat below zero)", () => {
    withStyle(bust, () => {
      assert.equal(endsGame(finished(1000, 2000)), true);
      assert.throws(() => nextHand(finished(1000, 2000)), /the game is over/);
      assert.equal(endsGame(finished(1000, 1000)), false, "exactly zero plays on");
      assert.equal(nextHand(finished(1000, 1000)).state.handNumber, 2);
    });
  });

  it("asks the style only about a finished hand", () => {
    withStyle(plainStyle({ endsGame: () => true }), () => {
      assert.equal(endsGame(fixture({ phase: "discard", turn: "E", hands })), false);
    });
  });

  it("without it the game ends after the North round, as before", () => {
    withStyle(plainStyle(), () => {
      const state = { ...finished(1000, 2000), prevailingWind: "E" as const };
      assert.equal(endsGame(state), false);
    });
  });

  it("a Western game knows none of it", () => {
    const { state } = newGame("table-limits");
    for (const field of ["scores", "pot", "deposits"]) assert.equal(field in state, false, field);
    const result = apply(state, legalActions(state, state.turn)[0]!);
    assert.ok(!isApplyError(result));
  });
});
