/**
 * Taking tiles from the wall: the live end, the loose tiles, and the
 * immediate replacement of flowers and seasons.
 */

import { isBonus, parseTile } from "../tiles.ts";
import type { Event } from "./events.ts";
import { tilesLeft, type GameState, type Seat } from "./state.ts";
import { type Draft, type Emit, draftPlayer } from "./draft.ts";
import { styleFor } from "../style.ts";

/** Refill the loose pair from the replacement end of the wall. */
export function refillLoose(draft: Draft): void {
  while (draft.wall.loose.length < 2 && draft.wall.front <= draft.wall.back) {
    draft.wall.loose.push(draft.wall.tiles[draft.wall.back]!);
    draft.wall.back -= 1;
  }
}

export function drawFrom(draft: Draft, end: "front" | "loose"): string | null {
  // A style may keep the last tiles of the wall undrawn (Singapore, S-017).
  const reserved = styleFor(draft).reservedTiles(draft as GameState);
  if (reserved > 0 && tilesLeft(draft as GameState) === 0) return null;
  if (end === "front") {
    if (draft.wall.front > draft.wall.back) {
      // The live wall is gone: the loose pair is drawn down last, so no tile
      // is left over when the hand is drawn (I p. 21).
      return draft.wall.loose.shift() ?? null;
    }
    const key = draft.wall.tiles[draft.wall.front]!;
    draft.wall.front += 1;
    return key;
  }
  if (draft.wall.loose.length === 0) refillLoose(draft);
  const key = draft.wall.loose.shift();
  if (key === undefined) return null;
  if (draft.wall.loose.length === 0) refillLoose(draft);
  return key;
}

function addBonus(draft: Draft, seat: Seat, key: string): void {
  const player = draftPlayer(draft, seat);
  const tile = parseTile(key);
  if (tile.kind === "flower") player.flowers.push(key);
  else if (tile.kind === "animal") (player.animals ??= []).push(key);
  else player.seasons.push(key);
}

/**
 * Bonus tiles are drawn and replaced immediately. The replacement comes from
 * the loose end (back), like a kong replacement (R-039).
 * Returns the play tile finally held, or null when the wall ran out.
 * `dealt` when `tile` came in the opening deal (its replacements did not).
 */
export function replaceBonus(
  draft: Draft,
  seat: Seat,
  tile: string,
  events: Event[],
  emit: Emit,
  dealt = false,
): string | null {
  const style = styleFor(draft);
  let current = tile;
  let fromDeal = dealt;
  while (isBonus(parseTile(current))) {
    // Keep the bonus even when no replacement exists: the tile has been
    // turned over, so it belongs to the pool. Dropping it here made the
    // final bonus tile vanish from the 144-tile census.
    addBonus(draft, seat, current);
    style.onBonusExposed(draft, seat, current, fromDeal, emit);
    // A style may end the hand on a bonus tile (Singapore: eight flowers).
    if (draft.phase === "finished") return null;
    fromDeal = false;
    const replacement = drawFrom(draft, "loose");
    if (replacement === null) {
      style.finishDrawn(draft, "wall exhausted while replacing a bonus tile", emit);
      return null;
    }
    emit({ type: "FlowerReplaced", seat, tile: current, replacement });
    current = replacement;
  }
  return current;
}
