/**
 * The counter sticks: what a payment looks like in the players' own counters.
 * Pure, so it needs no browser and is tested on real engine hands.
 *
 * The values and how many of each a player starts with are the Illustrated's
 * Western counters (p. 23): 10 × 100, 8 × 500, 7 × 1000 and 1 × 4000, 16 000
 * in all. The Illustrated gives them no colours; the Companion (p. 55) makes
 * them from "small sticks dipped in the appropriate coloured dye" and names
 * the colours for the same set: ten yellow (100), eight green (500), seven
 * blue (1000) and one red (4000). Every payment is a multiple of 100
 * (Illustrated p. 22), so every payment can be shown in sticks.
 *
 * Neither book says how change is made, so a payment is simply shown in the
 * fewest sticks. That is a picture of the payment, nothing more: the scores
 * come from the ledger, never from the sticks.
 */

import type { LedgerEntry, Seat, StyleId } from "engine";
import { byStyle } from "./style-ui.ts";
import type { TenbouLook } from "./tenbou.ts";

export interface Transfer {
  from: Seat;
  to: Seat;
  points: number;
  sticks: number[];
}

export interface ExchangePhase {
  kind: string;
  transfers: Transfer[];
}

export interface Counter {
  readonly value: number;
  readonly color: string;
  readonly count: number;
}

/** The four sticks, largest first: value, colour, and how many a player starts with. */
export const STICKS: readonly Counter[] = Object.freeze([
  Object.freeze({ value: 4000, color: "red", count: 1 }),
  Object.freeze({ value: 1000, color: "blue", count: 7 }),
  Object.freeze({ value: 500, color: "green", count: 8 }),
  Object.freeze({ value: 100, color: "yellow", count: 10 }),
]);

/**
 * Singapore's counters: a Singapore table plays with chips, not sticks, and
 * pays in units (a bite 2, a dealt bite 4, a kong 2 or 4 a player). Plain
 * poker chips, largest first: black 50, blue 10, red 5, white 1. The books
 * give no set, so the values are the owner's (2026-11-25): small enough that
 * a bite still throws a few chips. A player starts with 200 u (rules S-104):
 * 2 × 50, 5 × 10, 6 × 5 and 20 × 1, enough small chips to make change.
 */
export const CHIPS: readonly Counter[] = Object.freeze([
  Object.freeze({ value: 50, color: "black", count: 2 }),
  Object.freeze({ value: 10, color: "blue", count: 5 }),
  Object.freeze({ value: 5, color: "red", count: 6 }),
  Object.freeze({ value: 1, color: "white", count: 20 }),
]);

/**
 * Riichi's point sticks (tenbou), largest first, in the two looks of the
 * Settings (`tenbou.ts` draws the marks: dots, never numbers). The classic set
 * is ivory with 100, 1,000, 5,000 and 10,000 and no 500 (a payment of 500 is
 * five 100s). The coloured set is the club one: a red 10,000, yellow 5,000,
 * blue 1,000, a green 500 and the white classic stick for the 100. Both hold
 * 25,000, a Casual player's start; the Tournament's 30,000 is the engine's
 * (`startPoints`), the table reads the running score from the view. A payment
 * is a picture, never the score.
 */
export const TENBOU_CLASSIC: readonly Counter[] = Object.freeze([
  Object.freeze({ value: 10000, color: "ivory", count: 1 }),
  Object.freeze({ value: 5000, color: "ivory", count: 2 }),
  Object.freeze({ value: 1000, color: "ivory", count: 4 }),
  Object.freeze({ value: 100, color: "ivory", count: 10 }),
]);

export const TENBOU_COLOURED: readonly Counter[] = Object.freeze([
  Object.freeze({ value: 10000, color: "red", count: 1 }),
  Object.freeze({ value: 5000, color: "yellow", count: 2 }),
  Object.freeze({ value: 1000, color: "blue", count: 4 }),
  Object.freeze({ value: 500, color: "green", count: 1 }),
  Object.freeze({ value: 100, color: "ivory", count: 5 }),
]);

/** The tenbou set of a look. */
export function tenbouSet(look: TenbouLook): readonly Counter[] {
  return look === "coloured" ? TENBOU_COLOURED : TENBOU_CLASSIC;
}

/** The classic tenbou, the default set. */
export const TENBOU = TENBOU_CLASSIC;

/** The look of a tenbou set (the classic one for any other set). */
export function lookOf(set: readonly Counter[]): TenbouLook {
  return set === TENBOU_COLOURED ? "coloured" : "classic";
}

/** Whether a set is Riichi's tenbou (marked with dots, not numbers). */
export function isTenbou(set: readonly Counter[]): boolean {
  return set === TENBOU_CLASSIC || set === TENBOU_COLOURED;
}

/** The counters a style pays with: chips for Singapore, tenbou (in the chosen look) for Riichi, the Western sticks otherwise. */
export function counterSet(style: string, look: TenbouLook = "classic"): readonly Counter[] {
  return style === "riichi" ? tenbouSet(look) : byStyle(COUNTERS, style);
}

const COUNTERS: Readonly<Record<StyleId, readonly Counter[]>> = { western: STICKS, singapore: CHIPS, riichi: TENBOU };

/** What a player starts with: the value of a style's counters, 16,000 in the Western game and 200 u in Singapore (S-104). */
export function startingPoints(style: string): number {
  return counterSet(style).reduce((sum, counter) => sum + counter.value * counter.count, 0);
}

/** Whether a set is chips (round) rather than sticks. */
export function isChips(set: readonly Counter[]): boolean {
  return set === CHIPS;
}

/** A counter's colour by its value, in a set (the sticks by default). */
export function stickColor(value: number, set: readonly Counter[] = STICKS): string {
  const counter = set.find((entry) => entry.value === value);
  if (!counter) throw new Error(`no counter is worth ${value}`);
  return counter.color;
}

/**
 * The number printed on a counter, so a player can read its worth and not
 * only its colour: the value itself, as the scores show it (a chip "50", a
 * stick "1000"). The books print no marks on the counters; this is only how
 * the app draws them. Throws on a value the set has no counter for.
 */
export function counterLabel(value: number, set: readonly Counter[] = STICKS): string {
  if (!set.some((entry) => entry.value === value)) throw new Error(`no counter is worth ${value}`);
  return String(value);
}

/**
 * A payment in the fewest counters of a set, largest first: 1200 in sticks is
 * [1000, 100, 100], 12 in chips is [10, 1, 1]. Throws on a payment the set
 * cannot make (negative, or not a multiple of its smallest counter).
 */
export function countersFor(points: number, set: readonly Counter[]): number[] {
  const smallest = set[set.length - 1]!.value;
  if (!Number.isInteger(points) || points < 0 || points % smallest !== 0) {
    throw new Error(`${points} cannot be paid in counters`);
  }
  const counters: number[] = [];
  let left = points;
  for (const { value } of set) {
    while (left >= value) {
      counters.push(value);
      left -= value;
    }
  }
  return counters;
}

/** A payment in the fewest sticks, largest first: 1200 is [1000, 100, 100]. */
export function sticksFor(points: number): number[] {
  return countersFor(points, STICKS);
}

/** The part of a payment a set can show: what is left once the odd remainder below its smallest counter is dropped. */
export function payable(points: number, set: readonly Counter[]): number {
  const smallest = set[set.length - 1]!.value;
  return points - (points % smallest);
}

/**
 * The exchange to animate, from the ledger: phases in ledger order, one per
 * run of entries of the same kind (the winner's payments fly together, then
 * the fishing payments, then the differences between losers). Within a
 * phase, payments between the same two seats are merged. Entries with no
 * points are left out.
 *
 * @param {readonly { kind?: string, from: string, to: string, points: number | null }[]} ledger
 * @returns {{ kind: string, transfers: { from: string, to: string, points: number, sticks: number[] }[] }[]}
 */
export function exchangePlan(
  ledger: readonly (Pick<LedgerEntry, "from" | "to" | "points"> & { readonly kind?: string })[],
  set: readonly Counter[] = STICKS,
): ExchangePhase[] {
  const phases: ExchangePhase[] = [];
  for (const entry of ledger) {
    if (entry.points === null || entry.points <= 0) continue;
    const kind = entry.kind ?? "other";
    let phase = phases[phases.length - 1];
    if (!phase || phase.kind !== kind) {
      phase = { kind, transfers: [] };
      phases.push(phase);
    }
    const same = phase.transfers.find((transfer) => transfer.from === entry.from && transfer.to === entry.to);
    if (same) same.points += entry.points;
    else phase.transfers.push({ from: entry.from, to: entry.to, points: entry.points, sticks: [] });
  }
  for (const phase of phases) {
    // A sum agreed at the table (a Goulash pool) need not be in hundreds: its
    // odd remainder has no stick, but the numbers still come from the ledger.
    for (const transfer of phase.transfers) transfer.sticks = countersFor(payable(transfer.points, set), set);
  }
  return phases;
}
