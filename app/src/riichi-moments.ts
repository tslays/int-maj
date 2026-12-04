/**
 * The moments of Riichi's core loop, read from the answers alone: your hand is
 * ready and you may declare, a seat declares riichi (the discard laid
 * sideways, before it has stood), and you are in riichi. `main.ts` compares the
 * table before and after each answer and `riichi-show.ts` makes the moment
 * seen and heard. Pure, so Node tests can load it.
 */

import type { Seat, StatePayload } from "engine";

/** A seat that has just declared riichi. */
export interface Declared {
  readonly seat: Seat;
  /** A double riichi: declared with the first discard of the hand, before any call. */
  readonly double: boolean;
}

interface RiichiTable {
  readonly riichi?: Readonly<Record<string, unknown>>;
  readonly declaring?: Seat;
}

/** The seats that have declared: those in riichi, and one whose declaring discard has not stood yet. */
function declaredSeats(payload: StatePayload): Set<Seat> {
  const table = (payload.view.styleTable ?? {}) as RiichiTable;
  const seats = new Set(Object.keys(table.riichi ?? {}) as Seat[]);
  if (table.declaring !== undefined) seats.add(table.declaring);
  return seats;
}

/** Whether you are in riichi: your hand is locked. */
export function inRiichi(payload: StatePayload | null): boolean {
  if (payload === null || payload.style !== "riichi") return false;
  return declaredSeats(payload).has(payload.seat);
}

/**
 * The seats that declared between `before` and `next`, in the same hand of the
 * same game. A hand dealt again, a game resumed (nothing before it) or an undo
 * declares nothing new.
 */
export function newDeclarations(before: StatePayload | null, next: StatePayload): Declared[] {
  if (next.style !== "riichi" || before === null || before.style !== "riichi") return [];
  if (before.game !== next.game || before.view.handNumber !== next.view.handNumber) return [];
  const had = declaredSeats(before);
  const out: Declared[] = [];
  for (const seat of declaredSeats(next)) {
    if (had.has(seat)) continue;
    // Double riichi: the declaring discard is the seat's first and nobody has called yet.
    const entry = next.table.find((item) => item.seat === seat);
    const double = entry !== undefined && entry.discards.length <= 1 && next.table.every((item) => item.melds.length === 0);
    out.push({ seat, double });
  }
  return out;
}

/** Riichi is on offer to you: your hand is ready and may be declared with a tile you can throw. */
export function riichiOffered(payload: StatePayload | null): boolean {
  return payload !== null && payload.style === "riichi" && payload.legalActions.some((action) => action.type === "Riichi");
}
