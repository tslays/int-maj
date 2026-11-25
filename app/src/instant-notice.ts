/**
 * Notices for Singapore's instant payments, as they happen: a bite (Cat and
 * Mouse, Rooster and Centipede, both own flowers), a set of four animals or
 * flowers, a kong. The engine pays them at once (`during` entries on the
 * hand's ledger); `main.ts` compares the ledger before and after each answer
 * and celebrates each new payment at the seat that receives it. Also the
 * smaller moments with no payment: an animal, or a flower of the seat's own
 * number, set out. Pure, so Node tests can load it.
 */

import type { LedgerEntry, Seat, TableSeat } from "engine";

/** What kind of event an instant payment was: the banner's big word. */
export type InstantKind = "bite" | "set" | "kong";

/** One celebration: at `to`, the words, the event's tiles, what each paid and what you paid. */
export interface InstantNotice {
  readonly to: Seat;
  readonly words: string;
  readonly kind: InstantKind;
  readonly points: number;
  /** The seats that paid, each with its share, in ledger order. */
  readonly payers: readonly { readonly from: Seat; readonly points: number }[];
  /** What `you` paid towards it, for the line under the bubble (0 when nothing). */
  readonly youPaid: number;
  /** The tiles that made it (a kong's four), for the banner; empty when not known. */
  readonly tiles: readonly string[];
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

/** The banner's word for a ledger kind: "singapore:bite" is a bite. */
export function instantKind(kind: string): InstantKind {
  if (kind.endsWith(":kong")) return "kong";
  if (kind.endsWith(":set")) return "set";
  return "bite";
}

const WIND_ORDER = ["E", "S", "W", "N"];

/** The number on a seat's own flowers: East's are 1, South's 2, and so on (S-031). */
export function ownNumber(wind: string): number {
  return WIND_ORDER.indexOf(wind) + 1;
}

/**
 * The tiles a reason names, for the banner. A kong's are its four tiles,
 * found by `kongTile` (the receiver's newest kong); own flowers need the
 * receiver's wind.
 */
export function eventTiles(reason: string, wind: string | null, kongTile: string | null): string[] {
  if (/Cat and Mouse/.test(reason)) return ["a1", "a2"];
  if (/Rooster and Centipede/.test(reason)) return ["a3", "a4"];
  if (/all four animals/.test(reason)) return ["a1", "a2", "a3", "a4"];
  if (/both own flowers/.test(reason)) {
    const own = wind === null ? 0 : ownNumber(wind);
    return own > 0 ? [`f${own}`, `s${own}`] : [];
  }
  if (/four red flowers/.test(reason)) return ["f1", "f2", "f3", "f4"];
  if (/four blue flowers/.test(reason)) return ["s1", "s2", "s3", "s4"];
  if (/kong/.test(reason) && kongTile !== null) return [kongTile, kongTile, kongTile, kongTile];
  return [];
}

/**
 * The instant payments `next` adds to `before` (the same hand's ledger, so
 * only its new entries), one notice per event: each payer's share of it is
 * its own entry, and they are added together. A share from a seat that has
 * already paid towards the notice starts a new one, so two kongs in a row
 * (Kong on Kong) are two notices, not one for twice the money. A new hand's
 * ledger starts empty, so all its payments are new.
 */
export function newInstantNotices(
  before: readonly LedgerEntry[] | null,
  next: readonly LedgerEntry[],
  you: Seat,
  { table = [] }: { table?: readonly TableSeat[] } = {},
): InstantNotice[] {
  const fresh = next.slice(before === null || before.length > next.length ? 0 : before.length);
  const notices: { to: Seat; reason: string; kind: string; points: number; youPaid: number; payers: { from: Seat; points: number }[] }[] = [];
  for (const entry of fresh) {
    if (entry.during !== true || entry.points === null) continue;
    const last = notices.at(-1);
    const paid = entry.from === you ? entry.points : 0;
    if (
      last !== undefined &&
      last.to === entry.to &&
      last.reason === entry.reason &&
      last.kind === entry.kind &&
      !last.payers.some((payer) => payer.from === entry.from)
    ) {
      last.points += entry.points;
      last.youPaid += paid;
      last.payers.push({ from: entry.from, points: entry.points });
      continue;
    }
    notices.push({ to: entry.to, reason: entry.reason, kind: entry.kind, points: entry.points, youPaid: paid, payers: [{ from: entry.from, points: entry.points }] });
  }
  return notices.map(({ to, reason, kind, points, youPaid, payers }) => {
    const seat = table.find((entry) => entry.seat === to);
    const kong = seat?.melds.findLast((meld) => meld.kind === "kong");
    return {
      to,
      words: noticeWords(reason),
      kind: instantKind(kind),
      points,
      payers,
      youPaid,
      tiles: eventTiles(reason, seat?.wind ?? null, kong?.tiles[0] ?? null),
    };
  });
}

/** A bonus tile worth a moment: an animal, or a flower or season of the seat's own number. */
export interface BonusMoment {
  readonly seat: Seat;
  readonly tile: string;
  readonly kind: "animal" | "own-flower";
  /** "Cat!", "Own flower!". */
  readonly words: string;
}

const ANIMAL_NAMES: Readonly<Record<string, string>> = { a1: "Cat", a2: "Mouse", a3: "Rooster", a4: "Centipede" };

/**
 * The bonus tiles `next` sets out that `before` did not have (the same hand;
 * `before` null for a hand just dealt), that are worth a moment: every
 * animal, and a flower or season of the seat's own number. Another seat's
 * number scores nothing, so it gets none.
 */
export function newBonusMoments(before: readonly TableSeat[] | null, next: readonly TableSeat[]): BonusMoment[] {
  const moments: BonusMoment[] = [];
  for (const seat of next) {
    const was = before?.find((entry) => entry.seat === seat.seat);
    const had = new Set([...(was?.flowers ?? []), ...(was?.seasons ?? []), ...(was?.animals ?? [])]);
    const own = ownNumber(seat.wind);
    for (const tile of seat.animals ?? []) {
      if (!had.has(tile)) moments.push({ seat: seat.seat, tile, kind: "animal", words: `${ANIMAL_NAMES[tile] ?? "Animal"}!` });
    }
    for (const tile of [...seat.flowers, ...seat.seasons]) {
      if (had.has(tile) || tile !== `${tile[0]}${own}`) continue;
      moments.push({ seat: seat.seat, tile, kind: "own-flower", words: "Own flower!" });
    }
  }
  return moments;
}
