/**
 * Riichi tiles, the dead wall and the dora (rules/riichi/RULES.md J-001-J-003,
 * J-013-J-015, J-060, J-061).
 *
 * Tiles are counted by kind as indices of `PLAY_TILE_KEYS` (0-8 bamboo, 9-17
 * characters, 18-26 circles, 27-30 winds E S W N, 31-33 dragons Red Green
 * White); a red five (`b0`, `c0`, `o0`) is a five of its suit.
 *
 * The wall (J-013, J-014): the kernel deals from the front of `wall.tiles`
 * and takes replacement tiles from its far end (`wall.loose`, refilled from
 * `wall.back`). The last 14 tiles are the dead wall (`RIICHI_DEAD_WALL`, the
 * kernel's `reservedTiles`): the live wall ends when only they are left, and
 * each quad's replacement shortens the live wall by one, as J-014 says. The
 * four replacement tiles are the last four of the wall; the dora indicators
 * sit in the third to seventh stacks from the far end, each with its ura
 * indicator beneath it. With at most four quads (J-031) no tile in those
 * stacks is ever drawn.
 */

import { PLAY_TILE_KEYS, isRedFiveKey, kindKey, createTileSet, redFive, isBonus, tileKey, type Tile } from "../../kernel/tiles.ts";
import type { GameState } from "../../kernel/game/state.ts";

/** J-014: the dead wall always holds 14 tiles. */
export const RIICHI_DEAD_WALL = 14;

/** J-031: at most four quads in a hand. */
export const MAX_QUADS = 4;

const INDEX = new Map(PLAY_TILE_KEYS.map((key, index) => [key, index]));

/** A tile's kind as an index of `PLAY_TILE_KEYS` (a red five is its five). */
export function kindOf(key: string): number {
  const index = INDEX.get(kindKey(key));
  if (index === undefined) throw new Error(`not a Riichi tile: ${key}`);
  return index;
}

/** The key of a kind index (a plain tile, never red). */
export function keyOf(index: number): string {
  return PLAY_TILE_KEYS[index]!;
}

export const isHonour = (index: number): boolean => index >= 27;
export const isTerminal = (index: number): boolean => index < 27 && (index % 9 === 0 || index % 9 === 8);
/** A terminal or an honour (yaochuu). */
export const isOrphan = (index: number): boolean => isHonour(index) || isTerminal(index);
/** J-002: suit tiles 2-8. */
export const isSimple = (index: number): boolean => !isOrphan(index);
export const isDragon = (index: number): boolean => index >= 31;
export const isWind = (index: number): boolean => index >= 27 && index <= 30;
/** The suit of a suit tile (0 bamboo, 1 characters, 2 circles), -1 for an honour. */
export const suitOf = (index: number): number => (index < 27 ? Math.floor(index / 9) : -1);
/** A suit tile's number, 1-9; 0 for an honour. */
export const rankOf = (index: number): number => (index < 27 ? (index % 9) + 1 : 0);

/** The 13 terminals and honours of Kokushi musou. */
export const ORPHANS: readonly number[] = PLAY_TILE_KEYS.map((_, index) => index).filter(isOrphan);

/** The wind index (27-30) of a wind: E S W N. */
export function windIndex(wind: "E" | "S" | "W" | "N"): number {
  return 27 + ["E", "S", "W", "N"].indexOf(wind);
}

/**
 * J-015: the dora is the tile after its indicator: in a suit the next
 * number, 9 to 1; East, South, West, North, East; White, Green, Red, White.
 */
export function doraAfter(indicator: string): number {
  const index = kindOf(indicator);
  if (index < 27) return Math.floor(index / 9) * 9 + ((index % 9) + 1) % 9;
  if (index <= 30) return 27 + ((index - 27 + 1) % 4);
  // Dragons in key order are Red (31), Green (32), White (33).
  const next: Record<number, number> = { 33: 32, 32: 31, 31: 33 };
  return next[index]!;
}

/** J-003, H-1: the 136 tiles, with one five of each suit red when the table plays red fives. */
export function riichiTileSet(redFives: boolean): Tile[] {
  const tiles = createTileSet().filter((tile) => !isBonus(tile));
  if (!redFives) return tiles;
  for (const prefix of ["b", "c", "o"] as const) {
    const at = tiles.findIndex((tile) => tileKey(tile) === `${prefix}5`);
    const suit = prefix === "b" ? "bamboo" : prefix === "c" ? "characters" : "circles";
    tiles[at] = redFive(suit);
  }
  return tiles;
}

/**
 * The wall index of dora indicator `n` (0 the first, 1-4 the kan dora) and,
 * with `ura`, of the ura indicator beneath it.
 */
export function indicatorIndex(state: Pick<GameState, "wall">, n: number, ura = false): number {
  const last = state.wall.tiles.length - 1;
  // Stacks of two from the far end: the replacement tiles fill the first two
  // stacks; the first indicator tops the third (J-014).
  return last - 4 - 2 * n - (ura ? 1 : 0);
}

/** The dora indicators face up now: the first, and one per quad made (J-060). */
export function doraIndicators(state: Pick<GameState, "wall">, quads: number): string[] {
  const out: string[] = [];
  for (let n = 0; n <= Math.min(quads, MAX_QUADS); n++) out.push(state.wall.tiles[indicatorIndex(state, n)]!);
  return out;
}

/** The ura indicators beneath those (J-060: shown for a riichi winner only). */
export function uraIndicators(state: Pick<GameState, "wall">, quads: number): string[] {
  const out: string[] = [];
  for (let n = 0; n <= Math.min(quads, MAX_QUADS); n++) out.push(state.wall.tiles[indicatorIndex(state, n, true)]!);
  return out;
}

/** J-060: dora in `keys` by these indicators; a tile two indicators point at counts twice. */
export function countDora(keys: readonly string[], indicators: readonly string[]): number {
  let count = 0;
  for (const indicator of indicators) {
    const dora = doraAfter(indicator);
    for (const key of keys) if (kindOf(key) === dora) count += 1;
  }
  return count;
}

/** J-061: red fives in `keys`. */
export function countRed(keys: readonly string[]): number {
  return keys.filter(isRedFiveKey).length;
}

/** Counts by kind of `keys`. */
export function kindCounts(keys: readonly string[]): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const key of keys) counts[kindOf(key)]! += 1;
  return counts;
}
