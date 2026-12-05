/**
 * The moments of Riichi's core loop, read from the answers alone: your hand is
 * ready and you may declare, a seat declares riichi (the discard laid
 * sideways, before it has stood), you are in riichi, and a seat makes a kan
 * (with the new dora indicator it turns). `main.ts` compares the table before
 * and after each answer and `riichi-show.ts` makes the moment seen and heard. Pure, so Node tests can load it.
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
  readonly doraIndicators?: readonly string[];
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

/** A kan made between two answers: who made it, and the dora indicator it turned up (the engine turns it at once). */
export interface Kan {
  readonly seat: Seat;
  /** The new indicator's place in the table's list (0 is the first) and its tile; null when none was turned. */
  readonly indicator: { readonly index: number; readonly key: string } | null;
}

/** How many quads a seat has on the table: a quad made by adding to a pung counts, though it adds no meld. */
function quadsOf(payload: StatePayload, seat: Seat): number {
  const entry = payload.table.find((item) => item.seat === seat);
  return entry === undefined ? 0 : entry.melds.filter((meld) => meld.kind === "kong").length;
}

/**
 * The kans made between `before` and `next`, in the same hand of the same
 * game. Each seat's new quads count (a concealed, a claimed and an added kan
 * alike); the indicators turned up go with the last of them. A hand dealt
 * again, a game resumed (nothing before it) or an undo has none.
 */
export function newKans(before: StatePayload | null, next: StatePayload): Kan[] {
  if (next.style !== "riichi" || before === null || before.style !== "riichi") return [];
  if (before.game !== next.game || before.view.handNumber !== next.view.handNumber) return [];
  const seen = ((before.view.styleTable ?? {}) as RiichiTable).doraIndicators ?? [];
  const now = ((next.view.styleTable ?? {}) as RiichiTable).doraIndicators ?? [];
  const seats: Seat[] = [];
  for (const entry of next.table) {
    for (let more = quadsOf(next, entry.seat) - quadsOf(before, entry.seat); more > 0; more--) seats.push(entry.seat);
  }
  // Indicators only ever grow within a hand: a shorter list is not a kan.
  const turned = now.length > seen.length ? { index: now.length - 1, key: now[now.length - 1]! } : null;
  return seats.map((seat, at) => ({ seat, indicator: at === seats.length - 1 ? turned : null }));
}
