/**
 * Riichi's locked hand: once you have declared riichi you can only throw the
 * tile you draw (J-042), so when that is the whole choice there is nothing to
 * decide and the table throws it for you. Pure, so Node tests can load it.
 */

import type { Action, StatePayload } from "engine";

/**
 * The throw the table makes for you, or null when you have a decision: not in
 * riichi, or something else on offer (a win, a concealed kong). The throw is
 * the drawn tile.
 */
export function lockedThrow(payload: Pick<StatePayload, "style" | "seat" | "view">, legal: readonly Action[]): Action | null {
  if (payload.style !== "riichi") return null;
  if (!Object.hasOwn((payload.view.styleTable?.riichi ?? {}) as object, payload.seat)) return null;
  if (legal.length === 0 || !legal.every((action) => action.type === "Discard")) return null;
  const drawn = payload.view.lastDraw?.tile;
  return legal.find((action) => action.type === "Discard" && action.tile === drawn) ?? legal[0]!;
}
