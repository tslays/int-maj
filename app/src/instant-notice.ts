/**
 * Notices for Singapore's instant payments, as they happen: a bite (Cat and
 * Mouse, Rooster and Centipede, both own flowers), a set of four animals or
 * flowers, a kong. The engine pays them at once (`during` entries on the
 * hand's ledger); `main.ts` compares the ledger before and after each answer
 * and calls out each new payment over the seat that receives it. Pure, so
 * Node tests can load it.
 */

import type { LedgerEntry, Seat } from "engine";

/** One call-out: over `to`, the words, and what you paid towards it (0 when nothing). */
export interface InstantNotice {
  readonly to: Seat;
  readonly words: string;
  readonly points: number;
  /** What `you` paid towards it, for the line under your hand. */
  readonly youPaid: number;
}

/** The short words of a payment's reason: "Cat and Mouse", "Red flowers", "Concealed kong". */
export function noticeWords(reason: string): string {
  const text = reason
    .replace(/^(concealed|exposed) bite: /, "")
    .replace(/^the four (red|blue) flowers$/, "$1 flowers")
    .replace(/ on a fresh tile \(paid for all\)$/, ", paid for all")
    .replace(/^exposed kong/, "kong");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The instant payments `next` adds to `before` (the same hand's ledger, so
 * only its new entries), one notice per event: each payer's share of it is
 * its own entry, and they are added together. A new hand's ledger starts
 * empty, so all its payments are new.
 */
export function newInstantNotices(
  before: readonly LedgerEntry[] | null,
  next: readonly LedgerEntry[],
  you: Seat,
): InstantNotice[] {
  const fresh = next.slice(before === null || before.length > next.length ? 0 : before.length);
  const notices: { to: Seat; reason: string; kind: string; points: number; youPaid: number }[] = [];
  for (const entry of fresh) {
    if (entry.during !== true || entry.points === null) continue;
    const last = notices.at(-1);
    const paid = entry.from === you ? entry.points : 0;
    if (last !== undefined && last.to === entry.to && last.reason === entry.reason && last.kind === entry.kind) {
      last.points += entry.points;
      last.youPaid += paid;
      continue;
    }
    notices.push({ to: entry.to, reason: entry.reason, kind: entry.kind, points: entry.points, youPaid: paid });
  }
  return notices.map(({ to, reason, points, youPaid }) => ({ to, words: noticeWords(reason), points, youPaid }));
}
