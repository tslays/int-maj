/**
 * A complete hand that only the Goulash half-limit bar keeps from winning
 * (C p. 55, `GOULASH_NO_HALF_LIMIT`) is named in your own view, so the table
 * can say why there is no Mah Jong (#393). The bar itself is unchanged.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { GOULASH_NO_HALF_LIMIT, handIsComplete, viewFor } from "../../../../src/core/game/index.ts";
import { barredWinOf } from "../../../../src/core/styles/western/game/hands.ts";
import { fixture } from "../../../helpers/game-fixture.ts";

const OTHERS = {
  S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 dR dR wE wE",
  W: "b2 b3 b5 b6 c1 c2 c3 c4 c6 o6 o7 o8 wN",
  N: "c1 c2 c3 c4 o4 o6 o7 o8 wS wW dW dW wN",
};
const WALL: readonly string[] = Array.from({ length: 40 }, (_, index) => ["o9", "wS", "c5", "b1"][index % 4]!);
// Big Robert with runs of different numbers (C p. 14): half limit, the hand of #393.
const MIXED = "b3 b4 b5 b6 o2 o3 o4 o5 c6 c7 c8 c9 dG dG";
const MIXED_WAITING = "b3 b4 b5 b6 o2 o3 o4 o5 c6 c7 c8 c9 dG";
// The same numbers in all three runs: limit, which the bar leaves alone.
const SAME = "b3 b4 b5 b6 o3 o4 o5 o6 c3 c4 c5 c6 dG dG";
const RULE = [GOULASH_NO_HALF_LIMIT];

const ownTurn = (hand: string, options: { goulash?: boolean; excludedHands?: readonly string[] }) =>
  fixture({
    hands: { E: hand, ...OTHERS },
    wall: WALL,
    phase: "discard",
    turn: "E",
    lastDraw: { seat: "E", tile: "dG", end: "front" },
    ...options,
  });

describe("a complete hand the Goulash bar leaves out (#393)", () => {
  it("names the barred Big Robert on your own turn, and it is no win", () => {
    const state = ownTurn(MIXED, { goulash: true, excludedHands: RULE });
    assert.equal(handIsComplete(state, "E", "dG"), null);
    const barred = barredWinOf(state, "E");
    assert.equal(barred?.pattern, "big-robert-mixed");
    assert.equal(barred?.name, "Big Robert");
    assert.equal(barred?.tier, "half");
    assert.equal(barred?.on, "self-drawn");
    assert.ok(barred?.scoringWhen !== null && barred?.scoringWhen !== undefined);
    // In the view for that seat only.
    assert.equal(viewFor(state, "E").barredWin?.pattern, "big-robert-mixed");
    assert.equal(viewFor(state, "S").barredWin, undefined);
    assert.ok(!viewFor(state, "E").legalActions.some((action) => action.type === "Win"));
  });

  it("names it on a discard you are asked about", () => {
    const state = fixture({
      hands: { E: MIXED_WAITING, ...OTHERS },
      wall: WALL,
      phase: "claim",
      turn: "E",
      goulash: true,
      excludedHands: RULE,
      claimWindow: { discarder: "N", tile: "dG", pending: ["E"], claims: [] },
    });
    const barred = barredWinOf(state, "E");
    assert.equal(barred?.pattern, "big-robert-mixed");
    assert.equal(barred?.on, "discard");
  });

  it("is null when the hand wins: same numbers, the rule off, or no Goulash", () => {
    assert.equal(barredWinOf(ownTurn(SAME, { goulash: true, excludedHands: RULE }), "E"), null);
    assert.equal(handIsComplete(ownTurn(SAME, { goulash: true, excludedHands: RULE }), "E", "dG")?.winning?.pattern.id, "big-robert");
    for (const options of [{ goulash: true }, { goulash: false, excludedHands: RULE }, {}]) {
      const state = ownTurn(MIXED, options);
      assert.equal(barredWinOf(state, "E"), null);
      assert.equal(handIsComplete(state, "E", "dG")?.winning?.pattern.id, "big-robert-mixed");
    }
  });

  it("is null for an incomplete hand", () => {
    const state = ownTurn("b3 b4 b5 b6 o2 o3 o4 o5 c6 c7 c8 c9 dG wN", { goulash: true, excludedHands: RULE });
    assert.equal(barredWinOf(state, "E"), null);
  });
});
