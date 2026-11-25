/**
 * The result card's account of the money, seat by seat: who paid whom how
 * much, each with its reason. The card shows none of it until the player taps
 * a seat. A seat that paid and received nothing gets one line saying so, with
 * the reason. Pure words from the ledger the table
 * sends (`outcome.ledger`, every entry tagged with its kind), so it needs no
 * browser and the wording can be tested.
 *
 * The page citations are the book's: *The Game of Mah Jong Illustrated*. A
 * table playing with the Companion's hands only has no use for that book, so
 * `cite: false` leaves every citation out.
 */

import type { LedgerEntry, OutcomePayload, Seat } from "engine";

/** One line of a seat's settlement: paid, received or neither, and why. */
export interface SettlementLine {
  dir: "pay" | "get" | "none";
  text: string;
  why: string;
  points: number;
}

const fmt = (points: number) => points.toLocaleString("en");

const TIER_TEXT: Readonly<Record<string, string>> = {
  half: "a half-limit hand",
  limit: "a limit hand",
  middle: "a middle-limit hand",
  double: "a double-limit hand",
  calculate: "an ordinary hand",
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * @param {object} input
 * @param {object} input.outcome   the result payload (kind, winner, ledger)
 * @param {string} input.you       the viewer's seat letter
 * @param {string} input.dealer    the seat that was East this hand
 * @param {(seat: string) => string} input.name  a seat's wind name, "South"
 * @param {readonly string[]} input.fishing      the seats that announced they were fishing
 * @param {boolean} [input.cite]                 keep the Illustrated page citations (default true)
 * @param {string} [input.style]                 the game's style: another than Western keeps its own reasons
 * @returns {Record<string, { dir: "pay" | "get" | "none", text: string, why: string, points: number }[]>}
 *   each seat's payments ("Pays South 1,200") with the reason and the points for each
 */
export function explainSettlement({
  outcome,
  you,
  dealer,
  name,
  fishing,
  cite = true,
  style = "western",
}: {
  outcome: Pick<OutcomePayload, "ledger" | "kind" | "winner">;
  you: Seat;
  dealer: Seat;
  name: (seat: Seat) => string;
  fishing: readonly Seat[];
  cite?: boolean;
  style?: string;
}): Record<Seat, SettlementLine[]> {
  const western = style === "western";
  type Paid = LedgerEntry & { readonly points: number };
  const plain = (text: string) => (cite ? text : text.replace(/ \(Illustrated pp?\. [0-9, ]+\)/g, ""));
  const ledger = outcome.ledger.filter((entry): entry is Paid => entry.points !== null);
  const who = (seat: Seat) => (seat === you ? "you" : name(seat));
  const was = (seat: Seat) => (seat === you ? "were" : "was");
  const pays = (seat: Seat) => (seat === you ? "pay" : "pays");
  const share = (seat: Seat | undefined) => (seat === you ? "your" : seat === undefined ? "a" : `${name(seat)}'s`);

  const doubleNote = (entry: Paid) => {
    if (entry.doubled !== true) return "";
    if (entry.kind === "careless" && entry.covers === dealer && entry.from !== dealer && entry.to !== dealer) {
      return "East's share is paid double (Illustrated p. 21).";
    }
    if (entry.from === dealer) return "East pays double (Illustrated p. 21).";
    if (entry.to === dealer) return "East receives double (Illustrated p. 21).";
    return "";
  };

  const reasonOf = (entry: Paid) => {
    // Another style's ledger says in its own words why each payment was made (Singapore: the tai and who pays).
    if (!western) return entry.reason;
    switch (entry.kind) {
      case "win":
        return "Winning hand: every other player pays the winner.";
      case "careless":
        return `Careless discard: ${who(entry.from)} discarded a tile that ${who(
          entry.to,
        )}${entry.to === you ? "r" : "'s"} exposed sets showed was needed, so ${who(entry.from)} also ${pays(
          entry.from,
        )} ${share(entry.covers)} share (Illustrated p. 22).`;
      case "fishing":
        return `Fishing: ${who(entry.to)} ${was(entry.to)} one tile short of ${
          TIER_TEXT[entry.tier ?? ""] ?? "a hand"
        }. A fishing hand is paid by the other losing players, not by the winner (Illustrated pp. 21, 32).`;
      case "difference":
        return "The losing hands are settled by the difference between them (Illustrated p. 24).";
      case "goulash":
        return "The Goulash pool goes to the winner (Illustrated p. 21).";
      case "too-many-tiles":
        return `${capital(who(entry.from))} had too many tiles, so ${pays(entry.from)} every other player (Illustrated p. 22).`;
      case "false-mahjong":
        return `${capital(who(entry.from))} declared a false Mah Jong, so ${pays(
          entry.from,
        )} a half limit to each other player (Illustrated p. 22).`;
      default:
        return entry.reason;
    }
  };

  const seats: Record<Seat, SettlementLine[]> = { E: [], S: [], W: [], N: [] };
  for (const entry of ledger) {
    const why = plain([reasonOf(entry), doubleNote(entry)].filter(Boolean).join(" "));
    seats[entry.from].push({ dir: "pay", text: `Pays ${who(entry.to)} ${fmt(entry.points)}`, why, points: entry.points });
    seats[entry.to].push({ dir: "get", text: `Receives ${fmt(entry.points)} from ${who(entry.from)}`, why, points: entry.points });
  }

  const winner = outcome.kind === "win" ? outcome.winner : null;
  const drawn = winner === null;
  const fishers = fishing.filter((seat) => seat !== winner);
  for (const seat of Object.keys(seats) as Seat[]) {
    if (seats[seat].length > 0) continue;
    const why: string[] = [];
    if (drawn && !western) {
      why.push("Nobody went Mah Jong, so no hand scores.");
    } else if (drawn) {
      why.push(
        ledger.length === 0
          ? "Nobody went Mah Jong before the wall ran out, so nobody pays and nobody scores (Illustrated p. 21)."
          : "Nobody went Mah Jong, so no hand scores (Illustrated p. 21).",
      );
      if (fishers.includes(seat)) {
        why.push(`${capital(who(seat))} ${was(seat)} fishing, but fishing only pays when another player goes Mah Jong (Illustrated pp. 21, 32).`);
      }
    }
    seats[seat].push({ dir: "none", text: "Nothing paid or received", why: plain(why.join(" ")), points: 0 });
  }
  return seats;
}

/**
 * The result card's "Paid" line: what each loser actually paid the winner,
 * after East's double and the rounding to 100 (`outcome.points` is only the
 * single-payer base). Null when no payment is on the ledger.
 *
 * @param {object} input
 * @param {object} input.outcome   the result payload (ledger)
 * @param {string} input.dealer    the seat that was East this hand
 * @param {(seat: string) => string} input.name  a seat's wind name, "East"
 */
export function paidSummary({
  outcome,
  dealer,
  name,
}: {
  outcome: { readonly ledger?: readonly LedgerEntry[] | null };
  dealer: Seat;
  name: (seat: Seat) => string;
}): string | null {
  const wins = (outcome.ledger ?? []).filter((entry) => entry.kind === "win" && entry.points !== null);
  if (wins.length === 0) return null;
  const amounts = wins.map((entry) => entry.points ?? 0);
  const lowest = Math.min(...amounts);
  const highest = Math.max(...amounts);
  if (lowest === highest) {
    return wins.every((entry) => entry.to === dealer) ? `${fmt(highest)} each (East receives double)` : `${fmt(highest)} each`;
  }
  return `${fmt(lowest)} each, ${name(dealer)} ${fmt(highest)}`;
}
