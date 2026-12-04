/**
 * Tools every style's bot can use. Pure and deterministic, and they read only
 * what a seat's own `GameView` shows.
 *
 *   - tile counts by `PLAY_TILE_KEYS` index (`countsOf`, `unseenCounts`)
 *   - `slip`: a number in [0, 1) fixed by the view and a tile, so a bot can
 *     misjudge a choice at a lower level without a random source
 *   - `shanten`: how many tiles a hand is from ready for four sets and a pair
 *     (0 = ready, -1 = complete), optionally with chows or pungs ruled out and
 *     tiles left out, so a style can measure one line of play (a flush, all
 *     pungs, all chows) as well as the plain hand
 *   - `acceptance`: the unseen tiles that bring a hand nearer
 *   - `completionChance`: how likely a hand that far away is finished in time
 */

import { PLAY_TILE_KEYS, RED_FIVE_KEYS, kindKey } from "../tiles.ts";
import type { GameView } from "./view.ts";

export const KEYS = PLAY_TILE_KEYS;
export const KINDS = KEYS.length;
/** Index by key; a red five has its five's index (counts are by kind). */
const INDEX: ReadonlyMap<string, number> = new Map([
  ...KEYS.map((key, index): [string, number] => [key, index]),
  ...RED_FIVE_KEYS.map((key): [string, number] => [key, KEYS.indexOf(kindKey(key))]),
]);

/** Tile counts by `PLAY_TILE_KEYS` index. */
export type Counts = Int8Array;

export function indexOf(key: string): number {
  const index = INDEX.get(key);
  if (index === undefined) throw new Error(`not a play tile: ${key}`);
  return index;
}

/** Counts of the play tiles in `keys`; bonus tiles are skipped. */
export function countsOf(keys: readonly string[]): Counts {
  const counts = new Int8Array(KINDS);
  for (const key of keys) {
    const index = INDEX.get(key);
    if (index !== undefined) counts[index]! += 1;
  }
  return counts;
}

/** Copies of each tile this seat has not seen: not in its hand, any meld or any discard. */
export function unseenCounts(view: GameView): Counts {
  const seen = countsOf([
    ...view.player.hand,
    ...view.player.melds.flatMap((meld) => meld.tiles),
    ...view.player.discards,
    ...view.opponents.flatMap((opponent) => [...opponent.discards, ...opponent.melds.flatMap((meld) => meld.tiles)]),
  ]);
  const unseen = new Int8Array(KINDS);
  for (let index = 0; index < KINDS; index++) unseen[index] = Math.max(0, 4 - seen[index]!);
  return unseen;
}

/** A number in [0, 1) fixed by the view and the tile: a misjudgement without a random source. */
export function slip(view: GameView, tile: string): number {
  const text = `${view.seat}|${view.wallRemaining}|${view.player.hand.join("")}|${view.player.discards.length}|${tile}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash / 0x100000000;
}

// Shanten ----------------------------------------------------------------------

/** Which sets a line of play may use. The pair is always allowed. */
export interface ShapeRules {
  readonly chows: boolean;
  readonly pungs: boolean;
}

export const ANY_SETS: ShapeRules = Object.freeze({ chows: true, pungs: true });

/** One way to read a block of tiles: whole sets, partial sets, and whether it holds the pair. */
type Reading = readonly [sets: number, partials: number, pair: number];

const memo = new Map<string, readonly Reading[]>();

/** Every useful reading of one suit (9 ranks, chows possible) or of the honours (no chows). */
function readings(block: readonly number[], chowsHere: boolean, rules: ShapeRules): readonly Reading[] {
  const key = `${chowsHere ? 1 : 0}${rules.chows ? 1 : 0}${rules.pungs ? 1 : 0}${block.join("")}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  const counts = [...block];
  const found = new Map<number, Reading>();
  const chows = chowsHere && rules.chows;
  const visit = (from: number, sets: number, partials: number, pair: number): void => {
    let at = from;
    while (at < counts.length && counts[at] === 0) at += 1;
    if (at === counts.length) {
      found.set(sets * 100 + partials * 10 + pair, [sets, partials, pair]);
      return;
    }
    if (rules.pungs && counts[at]! >= 3) {
      counts[at]! -= 3;
      visit(at, sets + 1, partials, pair);
      counts[at]! += 3;
    }
    if (chows && at + 2 < counts.length && counts[at + 1]! > 0 && counts[at + 2]! > 0) {
      counts[at]! -= 1;
      counts[at + 1]! -= 1;
      counts[at + 2]! -= 1;
      visit(at, sets + 1, partials, pair);
      counts[at]! += 1;
      counts[at + 1]! += 1;
      counts[at + 2]! += 1;
    }
    if (counts[at]! >= 2) {
      counts[at]! -= 2;
      if (pair === 0) visit(at, sets, partials, 1);
      if (rules.pungs) visit(at, sets, partials + 1, pair);
      counts[at]! += 2;
    }
    if (chows && at + 1 < counts.length && counts[at + 1]! > 0) {
      counts[at]! -= 1;
      counts[at + 1]! -= 1;
      visit(at, sets, partials + 1, pair);
      counts[at]! += 1;
      counts[at + 1]! += 1;
    }
    if (chows && at + 2 < counts.length && counts[at + 2]! > 0) {
      counts[at]! -= 1;
      counts[at + 2]! -= 1;
      visit(at, sets, partials + 1, pair);
      counts[at]! += 1;
      counts[at + 2]! += 1;
    }
    // Leave one tile of this kind out.
    counts[at]! -= 1;
    visit(at, sets, partials, pair);
    counts[at]! += 1;
  };
  visit(0, 0, 0, 0);
  // Keep only readings no other reading beats on all three counts.
  const all = [...found.values()];
  const kept = all.filter(
    (a) => !all.some((b) => b !== a && b[0] >= a[0] && b[1] >= a[1] && b[2] >= a[2] && (b[0] > a[0] || b[1] > a[1] || b[2] > a[2])),
  );
  memo.set(key, kept);
  return kept;
}

/**
 * Tiles still to change before the hand is ready (0) or complete (-1), for
 * `need` more sets and a pair from the concealed `counts`. Tiles at an index
 * `keep` rejects are left out (a flush line ignores the other suits).
 */
export function shanten(counts: Counts, need: number, rules: ShapeRules = ANY_SETS, keep?: (index: number) => boolean): number {
  const take = (from: number, to: number): number[] => {
    const out: number[] = [];
    for (let index = from; index < to; index++) out.push(keep === undefined || keep(index) ? counts[index]! : 0);
    return out;
  };
  const blocks = [
    readings(take(0, 9), true, rules),
    readings(take(9, 18), true, rules),
    readings(take(18, 27), true, rules),
    readings(take(27, 34), false, rules),
  ];
  let best = 2 * need;
  for (const a of blocks[0]!) {
    for (const b of blocks[1]!) {
      for (const c of blocks[2]!) {
        for (const d of blocks[3]!) {
          const pair = a[2] + b[2] + c[2] + d[2];
          if (pair > 1) continue;
          const sets = Math.min(need, a[0] + b[0] + c[0] + d[0]);
          const partials = Math.min(need - sets, a[1] + b[1] + c[1] + d[1]);
          const value = 2 * (need - sets) - partials - pair;
          if (value < best) best = value;
        }
      }
    }
  }
  return best;
}

/** The 13 different terminals and honours of a Thirteen Wonders hand. */
const WONDERS = ["b1", "b9", "c1", "c9", "o1", "o9", "wE", "wS", "wW", "wN", "dR", "dG", "dW"].map(indexOf);

/** Tiles to change before the concealed hand is ready for Thirteen Wonders (-1 when complete). */
export function wondersShanten(counts: Counts): number {
  let kinds = 0;
  let pair = 0;
  for (const index of WONDERS) {
    if (counts[index]! > 0) kinds += 1;
    if (counts[index]! > 1) pair = 1;
  }
  return 13 - kinds - pair;
}

/**
 * The unseen copies of tiles that would bring the hand nearer under `measure`
 * (a shanten function of the counts), counting only tiles `keep` allows.
 */
export function acceptance(counts: Counts, unseen: Counts, measure: (counts: Counts) => number, keep?: (index: number) => boolean): number {
  const now = measure(counts);
  let total = 0;
  for (let index = 0; index < KINDS; index++) {
    if (unseen[index] === 0 || counts[index]! >= 4) continue;
    if (keep !== undefined && !keep(index)) continue;
    counts[index]! += 1;
    if (measure(counts) < now) total += unseen[index]!;
    counts[index]! -= 1;
  }
  return total;
}

/**
 * The tiles that would bring the hand nearer under `measure`, by index, with
 * how many copies of each are unseen: `acceptance` itemised, for a hint that
 * names the tiles.
 */
export function acceptedTiles(
  counts: Counts,
  unseen: Counts,
  measure: (counts: Counts) => number,
  keep?: (index: number) => boolean,
): { readonly index: number; readonly left: number }[] {
  const now = measure(counts);
  const out: { index: number; left: number }[] = [];
  for (let index = 0; index < KINDS; index++) {
    if (unseen[index] === 0 || counts[index]! >= 4) continue;
    if (keep !== undefined && !keep(index)) continue;
    counts[index]! += 1;
    if (measure(counts) < now) out.push({ index, left: unseen[index]! });
    counts[index]! -= 1;
  }
  return out;
}

/**
 * The chance of drawing at least `needed` useful tiles in `draws` draws when
 * each draw is useful with chance `chance` (a binomial tail).
 */
export function completionChance(needed: number, draws: number, chance: number): number {
  if (needed <= 0) return 1;
  if (draws < needed || chance <= 0) return 0;
  const p = Math.min(0.95, chance);
  // P(X < needed) summed directly; draws is small (at most ~30).
  let term = (1 - p) ** draws;
  let below = 0;
  for (let k = 0; k < needed; k++) {
    below += term;
    term = (term * (draws - k) * p) / ((k + 1) * (1 - p));
  }
  return Math.max(0, Math.min(1, 1 - below));
}
