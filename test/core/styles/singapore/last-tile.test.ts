/**
 * The last available tile (S-131, house rule H-8): by default it can only win;
 * with `lastTile: "kong"` the player who drew it may also kong with it. The kong
 * is paid at once, takes no replacement, and the hand ends drawn unless another
 * player robs it. The kernel asks the style (`Style.kongWithoutReplacement`),
 * so a Western game, which has no such hook, is unchanged.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  apply,
  isApplyError,
  legalActions,
  newGame,
  viewFor,
  type Action,
  type ApplyResult,
  type GameState,
  type Seat,
} from "../../../../src/core/game/index.ts";
import { tilesLeft, type PlayerState } from "../../../../src/core/kernel/game/state.ts";
import { singaporeStyle } from "../../../../src/core/styles/singapore/index.ts";
import { board, type SeatSetup } from "./helpers.ts";

type Mutable = { -readonly [K in keyof GameState]: GameState[K] };

/** `seat` has just drawn the last available tile, `tile`: nothing is left to draw. */
function atLastTile(seats: Partial<Record<Seat, SeatSetup>>, seat: Seat, tile: string, lastTile: "win-only" | "kong", extra: { end?: "front" | "loose" } = {}): GameState {
  const state = board(seats, { styleOptions: { lastTile } }) as Mutable;
  state.phase = "discard";
  state.turn = seat;
  state.claimWindow = null;
  state.lastDraw = { seat, tile, end: extra.end ?? "front" };
  state.wall = { ...state.wall, front: state.wall.back + 1 - (15 - state.wall.loose.length) };
  assert.equal(tilesLeft(state), 0, "the board is at the last tile");
  return state;
}

const ok = (result: ApplyResult): { state: GameState; events: readonly { type: string }[] } => {
  assert.ok(!isApplyError(result), isApplyError(result) ? result.error : "");
  return result;
};

const kongs = (state: GameState, seat: Seat): Action[] =>
  legalActions(state, seat).filter((action) => action.type === "ConcealedKong" || action.type === "AddedKong");

const concealed: SeatSetup = { hand: "b5 b5 b5 b5 c1 c2 c3 c4 o1 o2 o3 dR dR dG" };
const added: SeatSetup = { hand: "b5 c1 c2 c3 c4 o1 o2 o3 dR dR dG", melds: [{ kind: "pung", tiles: "b5 b5 b5" }] };
// Waits on b5 (a chow with b3 b4): a Sequence Hand, 4 tai.
const robber: SeatSetup = { hand: "b3 b4 c1 c2 c3 c4 c5 c6 o1 o2 o3 c9 c9" };
const total = (state: GameState, to: Seat): number => state.ledger.filter((entry) => entry.to === to).reduce((sum, entry) => sum + entry.points!, 0);

describe("the last available tile, default win-only (H-8)", () => {
  it("offers no kong with it, concealed or added, and refuses one", () => {
    for (const [setup, type] of [[concealed, "ConcealedKong"], [added, "AddedKong"]] as const) {
      const state = atLastTile({ E: setup }, "E", "b5", "win-only");
      assert.deepEqual(kongs(state, "E"), []);
      const refused = apply(state, { type, seat: "E", tile: "b5" });
      assert.ok(isApplyError(refused));
      assert.match(refused.error, /no replacement tile/);
    }
  });

  it("is the default when the option is not sent", () => {
    const state = atLastTile({ E: concealed }, "E", "b5", "win-only") as Mutable;
    delete (state as { styleOptions?: unknown }).styleOptions;
    assert.deepEqual(kongs(state, "E"), []);
  });
});

describe("the last available tile with lastTile \"kong\" (H-8, S-131)", () => {
  it("a concealed kong is paid at once, takes no replacement, and the hand ends drawn", () => {
    const state = atLastTile({ E: concealed }, "E", "b5", "kong");
    assert.deepEqual(kongs(state, "E"), [{ type: "ConcealedKong", seat: "E", tile: "b5" }]);
    const { state: after, events } = ok(apply(state, { type: "ConcealedKong", seat: "E", tile: "b5" }));
    assert.equal(after.phase, "finished");
    assert.equal(after.result!.kind, "drawn");
    assert.equal(total(after, "E"), 12, "a concealed kong pays 4 from each of the three (S-041)");
    assert.ok(events.some((event) => event.type === "KongDeclared"));
    assert.ok(!events.some((event) => event.type === "KongReplacementDrawn"), "no replacement is taken");
    assert.deepEqual(after.wall, state.wall, "nothing was drawn from the wall");
    assert.equal(after.players.find((player) => player.seat === "E")!.melds.at(-1)!.kind, "kong");
    // A kong was declared, so the deal passes (S-130).
    assert.equal(after.result!.nextDealer, "S");
  });

  it("an added kong is paid 2 each and ends the hand drawn when nobody robs it", () => {
    const state = atLastTile({ E: added, S: { hand: "b1 b2 b7 b8 c1 c2 c7 c8 o1 o2 o7 o8 dW" } }, "E", "b5", "kong");
    assert.deepEqual(kongs(state, "E"), [{ type: "AddedKong", seat: "E", tile: "b5" }]);
    const { state: after, events } = ok(apply(state, { type: "AddedKong", seat: "E", tile: "b5" }));
    assert.equal(after.result!.kind, "drawn");
    assert.equal(total(after, "E"), 6);
    assert.ok(!events.some((event) => event.type === "KongReplacementDrawn"));
  });

  it("an added kong can be robbed: the robber wins and the kong is not paid", () => {
    const state = atLastTile({ E: added, S: robber }, "E", "b5", "kong");
    const opened = ok(apply(state, { type: "AddedKong", seat: "E", tile: "b5" })).state;
    assert.equal(opened.phase, "claim");
    assert.equal(opened.claimWindow!.kind, "kong");
    const { state: after } = ok(apply(opened, { type: "Win", seat: "S", kind: "on-discard" }));
    assert.equal(after.result!.kind, "win");
    assert.equal(after.result!.winner, "S");
    assert.ok(!after.ledger.some((entry) => entry.kind === "singapore:kong"), "a robbed kong is never paid");
    assert.ok(after.ledger.some((entry) => entry.from === "E" && entry.to === "S"), "the konger pays the robber");
  });

  it("only a kong with the tile just drawn is offered, not one the hand held before", () => {
    // Four c1 in the hand, but the last tile drawn was dG: kong with dG only.
    const state = atLastTile({ E: { hand: "c1 c1 c1 c1 c2 c3 o1 o2 o3 b1 b2 b3 dR dG" } }, "E", "dG", "kong");
    assert.deepEqual(kongs(state, "E"), []);
  });

  it("the bot takes the kong (paid, and the hand ends either way)", () => {
    const state = atLastTile({ E: concealed }, "E", "b5", "kong");
    for (const level of ["easy", "medium", "hard"] as const) {
      assert.deepEqual(singaporeStyle.bot(viewFor(state, "E"), "E", level), { type: "ConcealedKong", seat: "E", tile: "b5" });
    }
    const result = ok(apply(state, singaporeStyle.bot(viewFor(state, "E"), "E")!));
    assert.equal(result.state.result!.kind, "drawn");
  });

  it("the replacement drawn as the last tile can be konged too", () => {
    const state = atLastTile({ E: concealed }, "E", "b5", "kong", { end: "loose" });
    assert.equal(kongs(state, "E").length, 1);
  });

  it("a win with the last tile is offered next to the kong", () => {
    // b5 b6 b7, b5 b5 b5 and b5 as the fourth copy: a complete hand that also holds four of a kind.
    const state = atLastTile({ E: { hand: "b5 b5 b5 b5 b6 b7 c2 c3 c4 o6 o7 o8 c9 c9" } }, "E", "b5", "kong");
    const types = legalActions(state, "E").map((action) => action.type);
    assert.ok(types.includes("ConcealedKong"));
    assert.ok(types.includes("Win"), "the self-drawn win on the last tile is still offered");
  });

  it("before the last tile a kong still takes its replacement, with either value", () => {
    for (const lastTile of ["win-only", "kong"] as const) {
      const state = atLastTile({ E: concealed }, "E", "b5", lastTile) as Mutable;
      state.wall = { ...state.wall, front: state.wall.front - 3 };
      assert.ok(tilesLeft(state) > 1);
      const { state: after, events } = ok(apply(state, { type: "ConcealedKong", seat: "E", tile: "b5" }));
      assert.equal(after.phase, "discard");
      assert.ok(events.some((event) => event.type === "KongReplacementDrawn"));
    }
  });
});

describe("Western is unchanged: a kong always needs a replacement", () => {
  it("offers no kong, and refuses one, once nothing is left to draw", () => {
    const state = newGame("west-last", {}).state as Mutable;
    const holder = state.players.find((player) => player.seat === state.turn)! as { -readonly [K in keyof PlayerState]: PlayerState[K] };
    holder.hand = ["b5", "b5", "b5", "b5", ...holder.hand.filter((key) => key !== "b5").slice(0, 10)];
    state.wall = { ...state.wall, front: state.wall.back + 1, loose: [] };
    state.lastDraw = { seat: state.turn, tile: "b5", end: "front" };
    assert.equal(tilesLeft(state), 0);
    assert.deepEqual(kongs(state, state.turn), []);
    const refused = apply(state, { type: "ConcealedKong", seat: state.turn, tile: "b5" });
    assert.ok(isApplyError(refused));
    assert.match(refused.error, /no replacement tile/);
    // With a tile left to draw the same hand may kong: the wall is what refuses.
    state.wall = { ...state.wall, front: state.wall.front - 3 };
    assert.equal(kongs(state, state.turn).length, 1);
  });
});
