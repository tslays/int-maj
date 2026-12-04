/**
 * The pot and the running score, for a style that plays from a starting
 * stake (Riichi): points put on the table that no seat owns until the style
 * hands them out, and each seat's points carried from hand to hand.
 *
 *   payIntoPot / payOutOfPot   record a deposit (`GameState.deposits`) and
 *                              move the pot (`GameState.pot`)
 *   handTotals                 each seat's change this hand: its ledger and
 *                              its deposits
 *   scoresNow                  `GameState.scores` with this hand's change
 *
 * Western and Singapore use none of it: their states carry no `scores`,
 * `pot` or `deposits`, and the table keeps their score.
 */

import { SEATS, type DepositEntry, type GameState, type LedgerKind, type Seat } from "./state.ts";
import type { Draft } from "./draft.ts";

/** `seat` puts `points` on the table (a riichi deposit). */
export function payIntoPot(draft: Draft, seat: Seat, points: number, reason: string, kind: LedgerKind): void {
  if (!(points > 0)) throw new RangeError(`a deposit must be positive: ${points}`);
  (draft.deposits ??= []).push({ seat, direction: "in", points, reason, kind });
  draft.pot = (draft.pot ?? 0) + points;
}

/** `seat` takes `points` from the table (the winner takes the pot); never more than is on it. */
export function payOutOfPot(draft: Draft, seat: Seat, points: number, reason: string, kind: LedgerKind): void {
  if (!(points > 0)) throw new RangeError(`a payment from the pot must be positive: ${points}`);
  const pot = draft.pot ?? 0;
  if (points > pot) throw new RangeError(`the pot holds ${pot}, not ${points}`);
  (draft.deposits ??= []).push({ seat, direction: "out", points, reason, kind });
  draft.pot = pot - points;
}

/** The deposit's effect on its seat's points: minus going in, plus coming out. */
export function depositChange(entry: DepositEntry): number {
  return entry.direction === "in" ? -entry.points : entry.points;
}

/**
 * Each seat's change this hand: what the ledger paid it less what it paid,
 * and what it took from the pot less what it put in. A Calculate figure
 * still to be supplied (`points: null`) counts as nothing.
 */
export function handTotals(state: GameState): Record<Seat, number> {
  const totals: Record<Seat, number> = { E: 0, S: 0, W: 0, N: 0 };
  for (const entry of state.ledger) {
    if (entry.points === null) continue;
    totals[entry.to] += entry.points;
    totals[entry.from] -= entry.points;
  }
  for (const entry of state.deposits ?? []) totals[entry.seat] += depositChange(entry);
  return totals;
}

/** Each seat's points now (`scores` plus this hand's change); null for a game without a running score. */
export function scoresNow(state: GameState): Record<Seat, number> | null {
  if (state.scores === undefined) return null;
  const change = handTotals(state);
  return Object.fromEntries(SEATS.map((seat) => [seat, state.scores![seat] + change[seat]])) as Record<Seat, number>;
}
