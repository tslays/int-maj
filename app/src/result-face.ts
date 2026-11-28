/**
 * What the result card shows at a glance, per style, as plain data.
 *
 * Every style's result card has the same frame (`result.ts` draws it): the
 * hand's name and tiles, one big figure, a row of chips that say where the
 * figure came from, a line on how it was paid, and the seats. What fills
 * that frame is the style's own: a Western player reads points, ground score
 * and doubles; a Singapore player reads tai and shares. Everything else (the
 * itemised sheet, the book's wording, rule numbers, rounding) sits behind one
 * "sheet" button. Pure, so Node tests can load it.
 */

import type { OutcomePayload, Seat } from "engine";
import { PAYMENT_NOTES, breakdownRows } from "./breakdown.ts";

/** The big number: "384 points", "4 tai", with a quiet line under it. */
export interface FaceFigure {
  readonly value: string;
  readonly unit: string;
  readonly note: string | null;
}

/** One chip of the "where it came from" row. */
export interface FaceChip {
  readonly text: string;
  readonly value: string;
  /** A tile key to show in the chip (an animal, a flower, a dragon). */
  readonly tile: string | null;
  /** True for a quieter chip (how a Singapore hand was won). */
  readonly quiet: boolean;
}

/** One row of the full sheet. */
export interface SheetRow {
  readonly what: string;
  readonly value: string;
  readonly cite: string;
  readonly tile: string | null;
  readonly quiet: boolean;
  /** Points to show as counters beside the row (payments during the hand). */
  readonly counters: number;
}

export interface SheetSection {
  readonly heading: string;
  readonly rows: readonly SheetRow[];
}

/** Everything the card does not show at a glance, behind one button. */
export interface FaceSheet {
  /** The button's words. */
  readonly title: string;
  readonly intro: string | null;
  readonly sections: readonly SheetSection[];
  readonly notes: readonly string[];
}

/** A style's result card, at a glance and in full. */
export interface ResultFace {
  readonly figure: FaceFigure | null;
  readonly chips: readonly FaceChip[];
  /** How the hand was paid, in a few words, over the seats. */
  readonly payLine: string | null;
  /** Short facts worth a glance (who deals next). */
  readonly badges: readonly string[];
  /** What the hand is, in the book's words, shown at a glance (a printed special hand). */
  readonly about: string | null;
  /** One line the player should take note of, shown highlighted (why the deal moves or stays after a draw). */
  readonly callout: string | null;
  readonly sheet: FaceSheet | null;
}

export interface FaceInput {
  readonly outcome: OutcomePayload;
  readonly dealer: Seat;
  /** A seat in words: "You" for the viewer, else its wind. */
  readonly name: (seat: Seat) => string;
  /** Keep the book's citations (false at a table playing the Companion's hands only). */
  readonly cite: boolean;
  /** The book pages of the winning hand, already worded ("Illustrated p. 34"), or "". */
  readonly pages: string;
}

const fmt = (points: number) => points.toLocaleString("en");
export const power = (n: number) => String(n).replace(/\d/g, (digit) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(digit)]!);

/** "You" mid-sentence is "you". */
export const inSentence = (text: string) => text.replace(/\bYou\b/g, "you");

const TIER_WORD: Readonly<Record<string, string>> = {
  half: "Half limit",
  limit: "Limit hand",
  middle: "Middle limit",
  double: "Double limit",
};

/**
 * The Western card: the hand's score as the big figure (ground score times
 * its doubles, or the printed tier of a special hand), the doubles as chips,
 * what each loser paid; the itemised ground score, the book's wording of the
 * hand and the payment notes in the sheet.
 */
export function westernFace({ outcome, dealer, name, cite, pages }: FaceInput): ResultFace {
  if (outcome.kind !== "win" || outcome.winner === null) {
    return { figure: null, chips: [], payLine: null, badges: [], about: null, callout: null, sheet: null };
  }
  let figure: FaceFigure | null = null;
  const capped = outcome.raw !== null && outcome.points !== null && outcome.raw > outcome.points;
  if (outcome.ground !== null) {
    const raw = outcome.raw ?? outcome.ground;
    const formula = outcome.doubles ? `${outcome.ground} × 2${power(outcome.doubles)}` : `${outcome.ground}, no doubles`;
    figure = {
      value: fmt(capped ? outcome.points! : raw),
      unit: "points",
      note: capped ? `${formula} = ${fmt(raw)}, limit ${fmt(outcome.limit)}` : formula,
    };
  } else if (outcome.tier && outcome.tier !== "calculate") {
    figure = { value: fmt(outcome.points ?? outcome.limit), unit: "points", note: TIER_WORD[outcome.tier] ?? null };
  } else if (outcome.points !== null) {
    figure = { value: fmt(outcome.points), unit: "points", note: null };
  }

  const sheetRows = breakdownRows(outcome.items, { cite });
  const chips: FaceChip[] = (outcome.items ?? [])
    .filter((item) => item.kind === "double")
    .map((item) => ({ text: item.what, value: `×${fmt(2 ** item.amount)}`, tile: null, quiet: false }));

  const payLine = westernPayLine(outcome.ledger, outcome.winner, dealer, name);

  const row = (entry: { what: string; value: string; cite: string }): SheetRow => ({ ...entry, tile: null, quiet: false, counters: 0 });
  const sections: SheetSection[] = [];
  if (sheetRows !== null) {
    if (sheetRows.ground.length > 0) sections.push({ heading: `Ground score = ${outcome.ground}`, rows: sheetRows.ground.map(row) });
    if (sheetRows.doubles.length > 0) sections.push({ heading: `Doubles = ${outcome.doubles}`, rows: sheetRows.doubles.map(row) });
  }
  const intro = outcome.patternDescription ? `${outcome.patternDescription}${pages ? ` ${pages}` : ""}` : null;
  // A printed special hand is what most Western hands are: what it is matters more than a sum, so its
  // description shows at a glance and the sheet is about the hand.
  const printed = outcome.ground === null && Boolean(outcome.tier) && outcome.tier !== "calculate";
  const sheet: FaceSheet | null =
    intro === null && sections.length === 0
      ? null
      : { title: printed ? "About this hand" : "Score sheet", intro, sections, notes: [...PAYMENT_NOTES] };
  return { figure, chips, payLine, badges: [], about: printed ? outcome.patternDescription : null, callout: null, sheet };
}

/**
 * What the winner received for the hand, from the ledger's win entries:
 * "North receives 400 each, East (you) 800". Null when nothing was paid for
 * the win.
 */
export function westernPayLine(
  ledger: OutcomePayload["ledger"],
  winner: Seat,
  dealer: Seat,
  name: (seat: Seat) => string,
): string | null {
  const wins = ledger.filter((entry) => entry.kind === "win" && entry.to === winner && entry.points !== null);
  if (wins.length === 0) return null;
  const who = name(winner);
  const receives = who === "You" ? "You receive" : `${who} receives`;
  const amounts = wins.map((entry) => entry.points ?? 0);
  const low = Math.min(...amounts);
  const high = Math.max(...amounts);
  if (low === high) return `${receives} ${fmt(high)} each${winner === dealer ? " (East is paid double)" : ""}`;
  return `${receives} ${fmt(low)} each, East${name(dealer) === "You" ? " (you)" : ""} ${fmt(high)}`;
}
