/**
 * A stacked deal: hand 1 dealt from a wall arranged in advance, for a lesson
 * or a test that must open on chosen tiles. It is declarative (the tiles each
 * named seat is dealt, the next draws from the live wall, the loose tiles in
 * the order they are taken) and deterministic: the wall is still shuffled
 * from the seed, then the stacked tiles are put where the deal and the draws
 * will take them and every other tile keeps its shuffled order. The RNG
 * bookkeeping is the same as an ordinary deal's, so the hands after it are
 * dealt from the seed exactly as they would be.
 *
 * A style checks a stack against its own tile set (`Style.checkOptions`,
 * through `checkStackedDeal`); `newGame` applies it to hand 1 only.
 */

import { parseTile, tileKey, type Tile } from "../tiles.ts";
import { SEATS, type Seat } from "./state.ts";

export interface StackedDeal {
  /**
   * Each named seat's dealt tiles, in the order the deal hands them out
   * (13, or 14 for the dealer; fewer fixes only the first ones). A seat left
   * out, and the rest of a short list, is dealt from the shuffle.
   */
  readonly hands?: Partial<Record<Seat, readonly string[]>>;
  /** The live wall's next tiles after the deal, drawn in this order. */
  readonly draws?: readonly string[];
  /** The loose tiles (kong and bonus replacements), taken in this order. */
  readonly loose?: readonly string[];
}

/** Tiles the deal hands out: 13 to each seat, one more to the dealer. */
const DEALT = 13 * SEATS.length + 1;

/** The wall index of each tile a seat is dealt, in the order it is dealt (`dealHand`). */
function dealtIndices(dealer: Seat): Record<Seat, number[]> {
  const out = { E: [], S: [], W: [], N: [] } as Record<Seat, number[]>;
  let at = 0;
  for (let round = 0; round < 3; round++) {
    for (const seat of SEATS) for (let index = 0; index < 4; index++) out[seat].push(at++);
  }
  for (const seat of SEATS) out[seat].push(at++);
  out[dealer].push(at);
  return out;
}

/**
 * Refuse a stack this table cannot deal: a key that is no tile of the set,
 * more copies than the set has, a hand too long, more draws and loose tiles
 * than the wall holds, or no fixed dealer (the dealer's extra tile must be
 * known in advance). Throws, as `checkOptions` does.
 */
export function checkStackedDeal(stack: StackedDeal | undefined, set: readonly Tile[], dealer: Seat | undefined): void {
  if (stack === undefined) return;
  if (typeof stack !== "object" || stack === null) throw new Error("stack must be an object");
  if (dealer === undefined) throw new Error("a stacked deal needs a fixed dealer");
  const available = new Map<string, number>();
  for (const tile of set) available.set(tileKey(tile), (available.get(tileKey(tile)) ?? 0) + 1);
  const used = new Map<string, number>();
  const take = (key: unknown, where: string) => {
    if (typeof key !== "string") throw new Error(`${where}: tiles are keys such as "c5"`);
    let canonical: string;
    try {
      canonical = tileKey(parseTile(key));
    } catch {
      throw new Error(`${where}: ${key} is not a tile`);
    }
    const count = (used.get(canonical) ?? 0) + 1;
    if (count > (available.get(canonical) ?? 0)) throw new Error(`${where}: too many ${canonical} for this tile set`);
    used.set(canonical, count);
  };
  const list = (value: unknown, where: string): readonly unknown[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error(`${where} must be a list of tiles`);
    return value;
  };
  const hands = stack.hands ?? {};
  for (const [seat, tiles] of Object.entries(hands)) {
    if (!(SEATS as readonly string[]).includes(seat)) throw new Error(`stack.hands: ${seat} is not a seat`);
    const keys = list(tiles, `stack.hands.${seat}`);
    const most = seat === dealer ? 14 : 13;
    if (keys.length > most) throw new Error(`stack.hands.${seat}: at most ${most} tiles`);
    for (const key of keys) take(key, `stack.hands.${seat}`);
  }
  const draws = list(stack.draws, "stack.draws");
  const loose = list(stack.loose, "stack.loose");
  for (const key of draws) take(key, "stack.draws");
  for (const key of loose) take(key, "stack.loose");
  if (DEALT + draws.length + loose.length > set.length) throw new Error("stack: more draws and loose tiles than the wall holds");
}

/**
 * The shuffled wall with the stack in place: each stacked tile at the index
 * the deal, the draws or the loose end take it from; every other tile in its
 * shuffled order. Each stacked key is taken from the shuffle at its first
 * remaining copy, so the result depends only on the seed and the stack.
 */
export function stackWall(shuffled: readonly string[], stack: StackedDeal, dealer: Seat): string[] {
  const fixed = new Map<number, string>();
  const dealt = dealtIndices(dealer);
  for (const seat of SEATS) {
    (stack.hands?.[seat] ?? []).forEach((key, index) => fixed.set(dealt[seat][index]!, tileKey(parseTile(key))));
  }
  (stack.draws ?? []).forEach((key, index) => fixed.set(DEALT + index, tileKey(parseTile(key))));
  // The loose pair is filled from the far end of the wall, last tile first (`refillLoose`).
  (stack.loose ?? []).forEach((key, index) => fixed.set(shuffled.length - 1 - index, tileKey(parseTile(key))));
  const rest = [...shuffled];
  for (const key of fixed.values()) {
    const at = rest.indexOf(key);
    if (at < 0) throw new Error(`stack: no ${key} left in the wall`);
    rest.splice(at, 1);
  }
  const wall: string[] = [];
  let next = 0;
  for (let index = 0; index < shuffled.length; index++) wall.push(fixed.get(index) ?? rest[next++]!);
  return wall;
}
