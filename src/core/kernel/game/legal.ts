/**
 * Every action a seat may take right now.
 *
 * The list is the single source of truth for bots and UIs: `apply` accepts
 * exactly the actions this module offers, and each chow variant is listed
 * separately because the two other tiles identify which chow is meant.
 *
 * Phases (see state.ts):
 *   draw     the turn seat must draw from the front
 *   discard  the turn seat discards, or declares a kong/win
 *   claim    each eligible seat answers once; precedence resolves after all
 * A style adds its own actions after the shared ones (`extraActions`): the
 * Western announce and exchange phases are entirely the style's. A style may
 * also hold the table on one decision (`heldActions`): the Western Bouquet choice.
 */

import { tilesLeft, type GameState, type Seat } from "./state.ts";
import type { Action } from "./actions.ts";
import { styleFor } from "../style.ts";
import { kindKey } from "../tiles.ts";
import { countKind, tilesOfKind } from "./draft.ts";

/**
 * True when `seat`'s turn began by claiming a discard for a chow or a pung: it
 * drew nothing, so it may make no kong before it throws. Singapore S-024
 * [O Q-41]; Western R-063, R-064 (the fourth tile is added on a later turn).
 * A claimed kong's replacement is a draw, so that turn may still kong.
 */
export function turnBeganWithClaim(state: GameState, seat: Seat): boolean {
  return state.claimedTurn === seat && state.phase === "discard" && state.turn === seat;
}

function distinct(keys: readonly string[]): string[] {
  return [...new Set(keys)];
}

/**
 * True when `seat` may kong `tile` as far as the wall goes: a replacement tile
 * is left, or the style lets a kong be made without one (`kongWithoutReplacement`).
 */
export function kongTileAvailable(state: GameState, seat: Seat, tile: string): boolean {
  return tilesLeft(state) > 0 || styleFor(state).kongWithoutReplacement?.(state, seat, tile) === true;
}

export function legalActions(state: GameState, seat: Seat): Action[] {
  if (state.phase === "finished") return [];
  const style = styleFor(state);
  // A decision the style puts before everything else leaves nothing else to do.
  const held = style.heldActions?.(state, seat);
  if (held !== undefined && held !== null) return held;
  return [...sharedActions(state, seat), ...style.extraActions(state, seat)];
}

function sharedActions(state: GameState, seat: Seat): Action[] {
  if (state.phase === "draw") {
    return state.turn === seat ? [{ type: "Draw", seat }] : [];
  }

  if (state.phase === "discard") {
    if (state.turn !== seat) return [];
    const player = state.players.find((candidate) => candidate.seat === seat)!;
    const style = styleFor(state);
    const actions: Action[] = distinct(player.hand)
      .filter((tile) => style.mayDiscard?.(state, seat, tile) !== false)
      .map((tile) => ({ type: "Discard", seat, tile }));

    // No kong on a turn begun by claiming a chow or a pung. A kong is of a
    // kind of tile (a red five is a five): one concealed kong per kind,
    // named by its plain key; an added kong names the tile it adds.
    const mayKong = !turnBeganWithClaim(state, seat);
    for (const tile of mayKong ? distinct(player.hand.map(kindKey)) : []) {
      if (countKind(player.hand, tile) === 4 && kongTileAvailable(state, seat, tile) && style.mayKong?.(state, seat, tile, "concealed") !== false) {
        actions.push({ type: "ConcealedKong", seat, tile });
      }
    }
    for (const meld of mayKong ? player.melds : []) {
      if (meld.kind !== "pung") continue;
      const tile = tilesOfKind(player.hand, meld.tiles[0]!, 1)[0];
      if (tile !== undefined && kongTileAvailable(state, seat, tile) && style.mayKong?.(state, seat, tile, "added") !== false) {
        actions.push({ type: "AddedKong", seat, tile });
      }
    }

    if (
      state.lastDraw !== null &&
      state.lastDraw.seat === seat &&
      style.isWinningHand(state, seat, state.lastDraw.tile)
    ) {
      actions.push({ type: "Win", seat, kind: "self-drawn" });
    }
    return actions;
  }

  if (state.phase === "claim") {
    const window = state.claimWindow;
    if (window === null || state.turn !== seat || window.pending[0] !== seat) return [];
    const options = styleFor(state).claimOptions(state, seat, window.tile, window.discarder, window.kind);
    const actions: Action[] = options.map((option) => ({
      type: "Claim",
      seat,
      kind: option.kind,
      tiles: option.tiles,
    }));
    if (options.some((option) => option.kind === "mahjong")) {
      actions.push({ type: "Win", seat, kind: "on-discard" });
    }
    actions.push({ type: "Pass", seat });
    return actions;
  }

  return [];
}

/** True when the seat has any legal action, used by tests and simple UIs. */
export function hasLegalAction(state: GameState, seat: Seat): boolean {
  return legalActions(state, seat).length > 0;
}

/** Waits for the turn seat, exposed for a table-side hint. */
export function waitsFor(state: GameState, seat: Seat): string[] {
  return styleFor(state).waitsOf(state, seat);
}
