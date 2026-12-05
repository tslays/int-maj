/**
 * What the Riichi bar says, as plain data (`riichi-bar.ts` draws it): the honba, the riichi deposits on the table, who is in riichi
 * and your own furiten. The dora indicators are in it too, for the wall to turn up. Pure, so Node tests can load it.
 */

import type { Seat, StatePayload } from "engine";

/** What Riichi's `styleTable` holds, as the bar reads it. */
interface RiichiTable {
  readonly honba?: number;
  readonly doraIndicators?: readonly string[];
  readonly riichi?: Readonly<Record<string, { readonly double?: boolean; readonly sideways?: number | null }>>;
  /** The seat whose riichi discard has not stood yet. */
  readonly declaring?: Seat;
  readonly furiten?: boolean;
  /** Why you are furiten (the engine's `FuritenReasons`): each way on its own, since they can hold together. */
  readonly furitenWhy?: {
    readonly discards: readonly string[];
    readonly waits: readonly string[];
    readonly temporary: boolean;
    readonly riichi: boolean;
  };
}

/** The words for what the bar shows, pure so a test can read them. */
export function barFacts(payload: StatePayload): {
  indicators: readonly string[];
  honba: number;
  deposits: number;
  riichi: readonly Seat[];
  furiten: boolean;
} | null {
  if (payload.style !== "riichi") return null;
  const table = (payload.view.styleTable ?? {}) as RiichiTable;
  return {
    indicators: table.doraIndicators ?? [],
    honba: table.honba ?? 0,
    // The deposits are 1,000 each, and the pot holds only deposits.
    deposits: Math.floor((payload.view.pot ?? 0) / 1000),
    riichi: Object.keys(table.riichi ?? {}) as Seat[],
    furiten: table.furiten === true,
  };
}

/**
 * Which discard of each seat lies sideways (its index among the seat's
 * discards on the table): the tile a riichi was declared with. While the
 * declaration is still to stand (the tile may yet be won on) it is the seat's
 * last discard; once riichi stands it is the index the engine recorded, or
 * none yet when that tile was called away (the seat's next discard is turned
 * instead). Pure, so Node tests can load it.
 */
export function sidewaysAt(payload: StatePayload): Partial<Record<Seat, number>> {
  if (payload.style !== "riichi") return {};
  const table = (payload.view.styleTable ?? {}) as RiichiTable;
  const out: Partial<Record<Seat, number>> = {};
  for (const entry of payload.table) {
    const count = entry.discards.length;
    const stood = table.riichi?.[entry.seat]?.sideways;
    const at = table.declaring === entry.seat ? count - 1 : stood;
    if (typeof at === "number" && at >= 0 && at < count) out[entry.seat] = at;
  }
  return out;
}

/**
 * The tile an indicator points to, as a plain key (the next number of its suit, 9 to 1; East, South, West, North, East;
 * White, Green, Red, White). A red five is a five; a bonus tile or a bad key points to nothing.
 */
export function doraOf(indicator: string): string | null {
  const suit = /^([bco])([0-9])$/.exec(indicator);
  if (suit !== null) {
    const rank = suit[2] === "0" ? 5 : Number(suit[2]);
    return `${suit[1]}${(rank % 9) + 1}`;
  }
  const wind = /^w([ESWN])$/.exec(indicator);
  if (wind !== null) return `w${"ESWN"[("ESWN".indexOf(wind[1]!) + 1) % 4]}`;
  const dragon = /^d([RGW])$/.exec(indicator);
  if (dragon !== null) return `d${{ W: "G", G: "R", R: "W" }[dragon[1] as "W" | "G" | "R"]}`;
  return null;
}

/** Each indicator with the dora it points to, in the order they were turned up. */
export function doraPairs(indicators: readonly string[]): { indicator: string; dora: string }[] {
  const out: { indicator: string; dora: string }[] = [];
  for (const indicator of indicators) {
    const dora = doraOf(indicator);
    if (dora !== null) out.push({ indicator, dora });
  }
  return out;
}

/** The kinds that are dora now (plain keys, no red fives), each once. */
export function doraKinds(indicators: readonly string[]): string[] {
  return [...new Set(doraPairs(indicators).map((pair) => pair.dora))];
}

/** The kind a face key stands for: a red five is its five. */
export function plainKind(key: string): string {
  return /^[bco]0$/.test(key) ? `${key[0]}5` : key;
}

/** How many of the four replacement tiles are still on the dead wall: one is taken for each quad, and each quad turns a new indicator. */
export function replacementsLeft(indicators: readonly string[]): number {
  return Math.max(0, 5 - indicators.length);
}

/** A line of the furiten card: words, with a tile shown as its face where the words name one. */
export type FuritenLine = readonly (string | { readonly tile: string })[];

/** What the furiten card says: why you are furiten now, what that means, and how it ends. */
export interface FuritenCard {
  readonly why: readonly FuritenLine[];
  readonly means: string;
  readonly out: readonly FuritenLine[];
}

function tilesOf(keys: readonly string[]): { tile: string }[] {
  return [...new Set(keys.map(plainKind))].map((tile) => ({ tile }));
}

/**
 * The exact reasons you are furiten now, as the engine knows them (`furitenWhy` in the table facts): a tile you wait on is in
 * your own discards, a winning tile went by since your last throw, or one went by after Riichi. Each is told with how it ends.
 * Null when you are not furiten (or in another style). Pure, so a Node test can read the words.
 */
export function furitenCard(payload: StatePayload): FuritenCard | null {
  if (payload.style !== "riichi") return null;
  const table = (payload.view.styleTable ?? {}) as RiichiTable;
  const why = table.furitenWhy;
  if (table.furiten !== true || why === undefined) return null;
  const locked = why.riichi || table.riichi?.[payload.seat] !== undefined;
  const reasons: FuritenLine[] = [];
  const out: FuritenLine[] = [];
  if (why.discards.length > 0) {
    const thrown = tilesOf(why.discards);
    reasons.push(["You wait on ", ...tilesOf(why.waits), " and have already thrown ", ...thrown, "."]);
    if (!locked) out.push(["Change your hand so you no longer wait on ", ...thrown, "."]);
  }
  if (why.temporary) {
    reasons.push(["A tile that would have won went by and you let it pass."]);
    if (!locked) out.push(["It ends as soon as you discard your next tile."]);
  }
  if (why.riichi) reasons.push(["A tile that would have won went by after you declared Riichi."]);
  if (locked) out.push(["You are in Riichi, so this lasts until the hand ends."]);
  return {
    why: reasons,
    means: "You cannot win by Ron on anyone's discard. You can still win by Tsumo, on your own draw.",
    out,
  };
}
