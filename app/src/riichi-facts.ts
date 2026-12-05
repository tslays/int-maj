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
