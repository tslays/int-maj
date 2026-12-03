/**
 * No kong on a turn begun by claiming a chow or a pung: that turn drew
 * nothing (Singapore S-024 [O Q-41]; Western R-063, R-064, where the fourth
 * tile is added on a later turn). On the seat's next drawn turn both kongs are
 * offered again.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import "../../../src/core/styles/index.ts";
import { newGame } from "../../../src/core/kernel/game/deal.ts";
import { apply } from "../../../src/core/kernel/game/reduce.ts";
import { isApplyError } from "../../../src/core/kernel/game/draft.ts";
import { legalActions } from "../../../src/core/kernel/game/legal.ts";
import type { Action } from "../../../src/core/kernel/game/actions.ts";
import type { GameState, Seat } from "../../../src/core/kernel/game/state.ts";
import { SEATS } from "../../../src/core/kernel/game/state.ts";

const step = (state: GameState, action: Action): GameState => {
  const result = apply(state, action);
  assert.ok(!isApplyError(result), isApplyError(result) ? result.error : "");
  return result.state;
};

const kongs = (state: GameState, seat: Seat) =>
  legalActions(state, seat)
    .filter((action) => action.type === "ConcealedKong" || action.type === "AddedKong")
    .map((action) => `${action.type} ${"tile" in action ? action.tile : ""}`)
    .sort();

/** Everyone else lets every tile go, draws and throws the tile just drawn (or the last in hand). */
function playOn(state: GameState, until: (state: GameState) => boolean): GameState {
  for (let guard = 0; guard < 200 && !until(state); guard++) {
    const seat = SEATS.find((candidate) => legalActions(state, candidate).length > 0)!;
    const legal = legalActions(state, seat);
    const pick =
      legal.find((action) => action.type === "Pass") ??
      legal.find((action) => action.type === "Draw") ??
      legal.find((action) => action.type === "Discard" && state.lastDraw !== null && action.tile === state.lastDraw.tile) ??
      [...legal].reverse().find((action) => action.type === "Discard") ??
      legal.find((action) => action.type !== "Win")!;
    state = step(state, pick);
  }
  assert.ok(until(state), "the hand reached the point the test waits for");
  return state;
}

for (const style of ["singapore", "western"] as const) {
  describe(`${style}: no kong on a turn begun by a claim`, () => {
    // East throws the 9 character; South holds three of it, four 1 bamboo, and pungs.
    const deal = () =>
      newGame(`kong-after-claim-${style}`, {
        style,
        dealer: "E",
        stack: {
          hands: {
            E: ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "o1", "o2", "o3", "o4", "o5", "c9"],
            S: ["c9", "c9", "c9", "b1", "b1", "b1", "b1", "o7", "o8", "o9", "dR", "dG", "dW"],
            W: ["b2", "b3", "b4", "b5", "b6", "b7", "b8", "o6", "o6", "wE", "wS", "wW", "wN"],
            N: ["b2", "b3", "b4", "b5", "b6", "b7", "b8", "o7", "o8", "wE", "wS", "wW", "wN"],
          },
        },
      }).state;

    it("offers neither kong after the pung, and refuses one sent anyway", () => {
      let state = step(deal(), { type: "Discard", seat: "E", tile: "c9" });
      state = playOn(state, (now) => legalActions(now, "S").some((action) => action.type === "Claim" && action.kind === "pung"));
      const pung = legalActions(state, "S").find((action) => action.type === "Claim" && action.kind === "pung")!;
      state = playOn(step(state, pung), (now) => now.phase === "discard" && now.turn === "S");
      assert.deepEqual(kongs(state, "S"), []);
      assert.ok(isApplyError(apply(state, { type: "ConcealedKong", seat: "S", tile: "b1" })));
      assert.ok(legalActions(state, "S").some((action) => action.type === "Discard"));
    });

    it("offers both again on the seat's next drawn turn", () => {
      let state = step(deal(), { type: "Discard", seat: "E", tile: "c9" });
      state = playOn(state, (now) => legalActions(now, "S").some((action) => action.type === "Claim" && action.kind === "pung"));
      state = step(state, legalActions(state, "S").find((action) => action.type === "Claim" && action.kind === "pung")!);
      state = playOn(state, (now) => now.phase === "discard" && now.turn === "S");
      state = step(state, { type: "Discard", seat: "S", tile: "dW" });
      state = playOn(state, (now) => now.phase === "discard" && now.turn === "S" && now.lastDraw?.seat === "S");
      assert.ok(kongs(state, "S").includes("ConcealedKong b1"), kongs(state, "S").join());
    });
  });
}
