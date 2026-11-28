/**
 * The result screen of a Singapore hand, as plain data (`result.ts` draws it).
 *
 * The engine scores a Singapore win in tai and puts its own account on the
 * result (`outcome.details`, from `src/core/styles/singapore/play.ts`): every
 * element that scored, the total before and after the cap of 5, the unit the
 * payment table gives for it, and who paid for all. The ledger says who paid
 * whom. Nothing here is a rule of its own: it only puts names to what the
 * engine decided. Pure, so Node tests can load it.
 */

import type { LedgerEntry, Seat } from "engine";
import { handLabel, handNames, type HandNamesId } from "./hand-names.ts";
import type { FaceInput, ResultFace, SheetRow, SheetSection } from "./result-face.ts";

/** One scoring element as `tai.ts` reports it. */
export interface TaiElement {
  readonly id: string;
  readonly name: string;
  readonly tai: number;
  readonly limit?: true;
  readonly howWon?: true;
}

/** `HandResult.details` of a Singapore win. */
export interface SingaporeDetails {
  readonly tai: number;
  readonly raw: number;
  readonly cap: number;
  readonly unit: number;
  readonly limit: boolean;
  readonly elements: readonly TaiElement[];
  readonly paidForAllBy?: Seat;
}

/** The details of a Singapore win, or null when `details` is not one. */
export function singaporeDetails(details: unknown): SingaporeDetails | null {
  if (typeof details !== "object" || details === null) return null;
  const value = details as Partial<SingaporeDetails>;
  if (typeof value.tai !== "number" || !Array.isArray(value.elements)) return null;
  return value as SingaporeDetails;
}

/**
 * The line under a drawn Singapore hand that says why the deal moved or stayed
 * (S-130): a declared kong passes it on, no kong keeps it. `details` is what
 * `finishDrawn` puts on the result; null when it is not that. `name` puts a
 * seat into words ("You", "East").
 */
export function drawnDealerNote(details: unknown, name: (seat: Seat) => string): string | null {
  if (typeof details !== "object" || details === null) return null;
  const value = details as { drawn?: unknown; kongs?: unknown; dealer?: unknown; nextDealer?: unknown };
  if (value.drawn !== true || typeof value.kongs !== "number") return null;
  if (typeof value.dealer !== "string" || typeof value.nextDealer !== "string") return null;
  const who = (seat: Seat): string => (name(seat) === "You" ? "you" : name(seat));
  if (value.kongs === 0) return `No kong was made in this hand, so the deal stays with ${who(value.dealer as Seat)} (S-130).`;
  return `A kong was made in this hand, so the deal passes to ${who(value.nextDealer as Seat)} (S-130).`;
}

/**
 * The line under a Singapore win that says where the deal goes (S-121): the
 * dealer who wins keeps it, otherwise it passes anticlockwise and the next
 * player becomes East. `details` is what `settle` puts on the result; null
 * when it is not that. `name` puts a seat into words ("You", "East").
 */
export function winDealerNote(
  details: unknown,
  winner: Seat,
  name: (seat: Seat) => string,
): string | null {
  if (typeof details !== "object" || details === null) return null;
  const value = details as { drawn?: unknown; dealer?: unknown; nextDealer?: unknown };
  if (value.drawn === true) return null;
  if (typeof value.dealer !== "string" || typeof value.nextDealer !== "string") return null;
  const dealer = value.dealer as Seat;
  const next = value.nextDealer as Seat;
  const you = (seat: Seat): boolean => name(seat) === "You";
  const who = (seat: Seat): string => (you(seat) ? "you" : name(seat));
  if (winner === dealer) {
    return `${you(dealer) ? "You" : name(dealer)} won as dealer, so the deal stays with ${who(dealer)} (S-121).`;
  }
  const east = you(next) ? "you are East next hand" : `${name(next)} is East next hand`;
  return `The dealer did not win, so the deal passes to ${who(next)}: ${east} (S-121).`;
}

const ROUND_WORD: Readonly<Record<string, string>> = { E: "East", S: "South", W: "West", N: "North" };
const NEXT_ROUND: Readonly<Record<string, string>> = { E: "South", S: "West", W: "North" };

/**
 * The line that says this hand closes a round (S-122): the deal is back with
 * the First Dealer, so the next prevailing wind begins; after the North round
 * the game is over (S-123). Null when the round goes on.
 */
export function roundEndNote(details: unknown): string | null {
  if (typeof details !== "object" || details === null) return null;
  const value = details as { roundEnds?: unknown; round?: unknown };
  if (value.roundEnds !== true || typeof value.round !== "string") return null;
  const next = NEXT_ROUND[value.round];
  if (next === undefined) return "This was the last hand of the North round, so the game is over (S-123).";
  return `The ${ROUND_WORD[value.round] ?? value.round} round is over, so the ${next} round begins (S-122).`;
}

const TILE_NAMES: Readonly<Record<string, string>> = {
  a1: "Cat",
  a2: "Mouse",
  a3: "Rooster",
  a4: "Centipede",
  f1: "Plum",
  f2: "Orchid",
  f3: "Chrysanthemum",
  f4: "Bamboo",
  s1: "Spring",
  s2: "Summer",
  s3: "Autumn",
  s4: "Winter",
  dR: "red dragons",
  dG: "green dragons",
  dW: "white dragons",
};

/** One line of the tai breakdown: what scored, its tai, and the tile it shows, if any. */
export interface TaiRow {
  readonly what: string;
  readonly value: string;
  /** A tile key to show beside the line (an animal, a flower, a dragon). */
  readonly tile: string | null;
  /** True for tai for how the hand was won (they never count toward the minimum of 1). */
  readonly howWon: boolean;
}

/** The tile an element names at its end ("Animal a1", "Pong of dR"), if any. */
function tileOf(name: string): string | null {
  const last = name.split(" ").at(-1) ?? "";
  return Object.hasOwn(TILE_NAMES, last) ? last : null;
}

/** An element as the player reads it: tiles by name, not by key, and a hand by the name the player chose. */
function describe(element: TaiElement, mode: HandNamesId): { what: string; tile: string | null } {
  const tile = tileOf(element.name);
  if (tile === null) return { what: handLabel(element.id, element.name, mode), tile: null };
  const name = TILE_NAMES[tile]!;
  switch (element.id) {
    case "animal":
      return { what: `Animal: ${name}`, tile };
    case "own-flower":
      return { what: `Own flower: ${name}`, tile };
    case "dragon-pong":
      return { what: `Pong of ${name}`, tile };
    default:
      return { what: element.name.replace(tile, name), tile };
  }
}

/** The breakdown rows, in the engine's order: bonus tiles, sets, the hand, then how it was won. */
export function taiRows(details: SingaporeDetails, mode: HandNamesId = handNames.id): TaiRow[] {
  return details.elements.map((element) => {
    const { what, tile } = describe(element, mode);
    return {
      what,
      value: element.limit === true ? "limit" : `${element.tai} tai`,
      tile,
      howWon: element.howWon === true,
    };
  });
}

/** The total line: "5 tai", or "7 tai, capped at 5". */
export function taiTotal(details: SingaporeDetails): string {
  if (details.limit && details.raw <= details.cap) return `${details.tai} tai (the limit)`;
  return details.raw > details.tai ? `${details.raw} tai, capped at ${details.tai}` : `${details.tai} tai`;
}

const fmt = (points: number) => points.toLocaleString("en");

/**
 * How the win was paid, in one or two sentences, from the ledger's win
 * entries: on a discard the shooter pays double and the others the single
 * rate; self-drawn, everyone pays double; or one player pays for all.
 */
export function payoutLines({
  details,
  ledger,
  winner,
  from,
  selfDrawn,
  name,
}: {
  details: SingaporeDetails;
  ledger: readonly LedgerEntry[];
  winner: Seat;
  from: Seat | null;
  selfDrawn: boolean;
  name: (seat: Seat) => string;
}): string[] {
  const wins = ledger.filter((entry) => entry.kind === "win" && entry.during !== true && entry.to === winner && entry.points !== null);
  const total = wins.reduce((sum, entry) => sum + (entry.points ?? 0), 0);
  const lines: string[] = [];
  const unit = `At ${details.tai} tai a single share is ${fmt(details.unit)}`;
  if (details.paidForAllBy !== undefined) {
    const payer = details.paidForAllBy;
    lines.push(`${name(payer)} pays for all: ${fmt(total)} to ${name(winner)}, what all three would have paid.`);
    lines.push(
      `${name(payer)} gave away a high-risk tile (one the winner's exposed sets were waiting for, or a fresh tile near the end of the wall), so pays the other two's shares as well; they pay nothing.`,
    );
    return lines;
  }
  if (wins.length === 1 && from !== null && wins[0]!.from === from) {
    // The house rule where the shooter alone pays a discard win.
    lines.push(`${name(from)} discarded the winning tile and pays for all: ${fmt(total)}.`);
    lines.push(unit + ".");
    return lines;
  }
  const amounts = new Set(wins.map((entry) => entry.points));
  if (selfDrawn || from === null || amounts.size === 1) {
    lines.push(`${selfDrawn ? "Self-drawn" : "Paid at the self-draw rate"}: each of the others pays ${fmt(wins[0]?.points ?? 0)}, ${fmt(total)} in all.`);
  } else {
    const shooter = wins.find((entry) => entry.from === from);
    const other = wins.find((entry) => entry.from !== from);
    lines.push(
      `${name(from)} discarded the winning tile and pays ${fmt(shooter?.points ?? 0)}; the other two pay ${fmt(other?.points ?? 0)} each, ${fmt(total)} in all.`,
    );
  }
  lines.push(unit + ".");
  return lines;
}

/** One instant payment of the hand, as received: who got how much for what. */
export interface InstantLine {
  readonly to: Seat;
  readonly points: number;
  readonly what: string;
}

/**
 * The payments made during the hand (bites, sets of animals or flowers,
 * kongs), one line per event: the entries of one event, paid by each of the
 * others to the same seat for the same reason, are added together. They
 * stand whether the hand is won or drawn.
 */
export function instantLines(ledger: readonly LedgerEntry[]): InstantLine[] {
  const lines: { to: Seat; points: number; what: string; kind: string; payers: Set<Seat> }[] = [];
  for (const entry of ledger) {
    if (entry.during !== true || entry.points === null) continue;
    const last = lines.at(-1);
    // Each payer pays its share as an entry of its own, one after the other;
    // a seat that has already paid towards the line starts the next event
    // (two kongs in a row are two lines).
    if (
      last !== undefined &&
      last.to === entry.to &&
      last.kind === entry.kind &&
      last.what === entry.reason &&
      !last.payers.has(entry.from)
    ) {
      last.points += entry.points;
      last.payers.add(entry.from);
      continue;
    }
    lines.push({ to: entry.to, points: entry.points, what: entry.reason, kind: entry.kind, payers: new Set([entry.from]) });
  }
  return lines.map(({ to, points, what }) => ({ to, points, what: capital(what) }));
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "You ..." mid-sentence is "you ...". */
const lower = (text: string) => text.replace(/^You /, "you ");

/** "You pay" / "West pays". */
const subject = (who: string, verb: string, verbs: string) => (who === "You" ? `You ${verb}` : `${who} ${verbs}`);

/**
 * How the win was paid, in a few words for the line over the seats: "Self-drawn:
 * each pays 16", "West pays 32, the others 16 each", "West pays for all: 48".
 * The full sentences stay in the sheet (`payoutLines`).
 */
export function payoutShort({
  details,
  ledger,
  winner,
  from,
  selfDrawn,
  name,
}: Parameters<typeof payoutLines>[0]): string | null {
  const wins = ledger.filter((entry) => entry.kind === "win" && entry.during !== true && entry.to === winner && entry.points !== null);
  if (wins.length === 0) return null;
  const total = wins.reduce((sum, entry) => sum + (entry.points ?? 0), 0);
  if (details.paidForAllBy !== undefined) return `${subject(name(details.paidForAllBy), "pay", "pays")} for all: ${fmt(total)}`;
  if (wins.length === 1 && from !== null && wins[0]!.from === from) return `${subject(name(from), "pay", "pays")} it all: ${fmt(total)}`;
  const amounts = new Set(wins.map((entry) => entry.points));
  if (selfDrawn || from === null || amounts.size === 1) {
    return `${selfDrawn ? "Self-drawn: each" : "Each"} pays ${fmt(wins[0]?.points ?? 0)}`;
  }
  const shooter = wins.find((entry) => entry.from === from);
  const other = wins.find((entry) => entry.from !== from);
  return `${subject(name(from), "pay", "pays")} ${fmt(shooter?.points ?? 0)}, the others ${fmt(other?.points ?? 0)} each`;
}

/**
 * Who deals the next hand, in a few words ("You keep the deal", "South deals
 * next"), won or drawn; null when the result does not say. The full reason,
 * with its rule, is in the sheet (`winDealerNote`, `drawnDealerNote`).
 */
export function dealerShort(details: unknown, name: (seat: Seat) => string): string | null {
  if (typeof details !== "object" || details === null) return null;
  const value = details as { dealer?: unknown; nextDealer?: unknown };
  if (typeof value.dealer !== "string" || typeof value.nextDealer !== "string") return null;
  if (value.dealer === value.nextDealer) return subject(name(value.dealer as Seat), "keep the deal", "keeps the deal");
  return subject(name(value.nextDealer as Seat), "deal next", "deals next");
}

/**
 * Why the deal moves or stays after a drawn hand, in one line the player
 * should take note of (S-130): "A kong was made, so the deal moves: South
 * deals next" or "No kong was made: you keep the deal". Null when the result
 * is not a drawn Singapore hand.
 */
export function drawnDealerShort(details: unknown, name: (seat: Seat) => string): string | null {
  if (typeof details !== "object" || details === null) return null;
  const value = details as { drawn?: unknown; kongs?: unknown; dealer?: unknown; nextDealer?: unknown };
  if (value.drawn !== true || typeof value.kongs !== "number") return null;
  if (typeof value.dealer !== "string" || typeof value.nextDealer !== "string") return null;
  if (value.kongs === 0) return `No kong was made: ${lower(subject(name(value.dealer as Seat), "keep the deal", "keeps the deal"))}`;
  return `A kong was made, so the deal moves: ${lower(subject(name(value.nextDealer as Seat), "deal next", "deals next"))}`;
}

/** "South round begins" / "Last hand of the game"; null while the round goes on. */
export function roundShort(details: unknown): string | null {
  if (typeof details !== "object" || details === null) return null;
  const value = details as { roundEnds?: unknown; round?: unknown };
  if (value.roundEnds !== true || typeof value.round !== "string") return null;
  const next = NEXT_ROUND[value.round];
  return next === undefined ? "Last hand of the game" : `The ${next} round begins`;
}

/**
 * The Singapore card: the tai as the big figure with the size of a share,
 * every element that scored as a chip with its tile, how the win was paid and
 * who deals next; the payments during the hand, the full payout sentences
 * and the rules behind them in the sheet. A drawn hand shows the payments
 * made during it, which stand.
 */
export function singaporeFace({ outcome, name }: FaceInput, mode: HandNamesId = handNames.id): ResultFace {
  const instant = instantLines(outcome.ledger);
  const instantRows: SheetRow[] = instant.map((line) => ({
    what: `${line.what}: ${name(line.to)}`,
    value: `+${fmt(line.points)}`,
    cite: "",
    tile: null,
    quiet: false,
    counters: line.points,
  }));
  const badges = [dealerShort(outcome.details, name), roundShort(outcome.details)].filter((text): text is string => text !== null);
  const tai = singaporeDetails(outcome.details);
  if (outcome.kind !== "win" || outcome.winner === null || tai === null) {
    const notes = [drawnDealerNote(outcome.details, name), roundEndNote(outcome.details)].filter((text): text is string => text !== null);
    const callout = drawnDealerShort(outcome.details, name);
    return {
      figure: null,
      about: null,
      callout,
      chips: instant.map((line) => ({ text: `${line.what}: ${name(line.to)}`, value: `+${fmt(line.points)}`, tile: null, quiet: false })),
      payLine: instant.length > 0 ? "Payments during the hand stand" : null,
      // The callout says who deals next, with the reason; no second badge for it.
      badges: callout === null ? badges : badges.filter((text) => text !== dealerShort(outcome.details, name)),
      sheet: notes.length === 0 ? null : { title: "Why", intro: null, sections: [], notes },
    };
  }
  const capNote = tai.limit && tai.raw <= tai.cap ? "the limit" : tai.raw > tai.tai ? `${tai.raw} tai, capped at ${tai.tai}` : null;
  const rows = taiRows(tai, mode);
  const winner = outcome.winner;
  const paid = { details: tai, ledger: outcome.ledger, winner, from: outcome.from, selfDrawn: outcome.selfDrawn, name };
  const sections: SheetSection[] = [
    {
      heading: `Tai: ${taiTotal(tai)}`,
      rows: rows.map((row) => ({ what: row.what, value: row.value, cite: "", tile: row.tile, quiet: row.howWon, counters: 0 })),
    },
  ];
  if (instantRows.length > 0) sections.push({ heading: `Paid during the hand (${instantRows.length})`, rows: instantRows });
  if (instant.length > 0) badges.push(`${instant.length} paid during the hand`);
  return {
    figure: { value: String(tai.tai), unit: "tai", note: [capNote, `${fmt(tai.unit)} a share`].filter(Boolean).join(" · ") },
    chips: rows.map((row) => ({ text: row.what, value: row.value === "limit" ? "limit" : `+${row.value.replace(/ tai$/, "")}`, tile: row.tile, quiet: row.howWon })),
    payLine: payoutShort(paid),
    badges,
    about: null,
    callout: null,
    sheet: {
      title: "Tai and payments",
      intro: null,
      sections,
      notes: [...payoutLines(paid), winDealerNote(outcome.details, winner, name), roundEndNote(outcome.details)].filter(
        (text): text is string => text !== null,
      ),
    },
  };
}
