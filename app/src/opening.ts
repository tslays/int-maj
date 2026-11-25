/**
 * The opening of a hand, as data: whether the player wants to watch it, and
 * the stages the deal passes through. No DOM, no 3D: `ceremony.ts` shows it.
 *
 * Watching the dice, the break and the deal is a preference kept on the
 * device, never part of the game: the engine deals the same hand either way,
 * and a player who wants to get straight to the tiles turns it off. The same
 * choice (Settings › Table animations) also covers the counter sticks thrown
 * over the result card (`exchange.ts`): Skip shows the final numbers at once.
 */

import type { Mutable, Seat, StatePayload } from "engine";
import { browserStorage, storedString, type StorageSource } from "./prefs.ts";
import { tileOrder } from "./tile-order.ts";

export const OPENING_KEY = "int-maj.opening";

/** On unless the player turned it off; remembered under `OPENING_KEY`. */
export function createOpeningPref({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(OPENING_KEY, storage);
  let on = stored.read() !== "off";
  return {
    get enabled() {
      return on;
    },
    set(value: boolean): void {
      on = Boolean(value);
      stored.write(on ? "on" : "off");
    },
    /** Back to showing the opening, the default. */
    reset(): void {
      this.set(true);
    },
  };
}

export const openingPref = createOpeningPref();

/**
 * How long the opening takes at each pace, as a multiple of its Faster timing
 * (the quick version, about two seconds a hand). Normal is one step slower and
 * Slower another. The opening's waits, the dice tumbling and the dice sound all
 * use it, so they follow the Pace setting together.
 */
export const OPENING_SPEED: Readonly<Record<string, number>> = { faster: 1, normal: 1.4, slower: 1.9 };

/** `ms` as the opening plays it at pace `paceId` (an unknown pace plays as Normal). */
export function openingMs(ms: number, paceId: string): number {
  return ms * (OPENING_SPEED[paceId] ?? 1.4);
}

/** Tiles a seat takes in each round of the deal: two pairs (I p. 19, rule 8). */
const ROUND = 4;

/**
 * The hand as it is dealt, stage by stage: `stages[0]` is the table with the
 * wall whole and every hand empty, the next three are the rounds of four tiles
 * each, and the last is `payload` itself (the thirteenth tile, East's
 * fourteenth, and any flowers and seasons already put out). Every stage is a
 * copy of the payload the board can reconcile, so the board needs no deal
 * logic of its own and ends exactly where the engine says. Your own tiles are
 * dealt in the table's hand order (`tileOrder`), not the engine's, so that with
 * Sort off, where every round joins at the end, the hand still lies in one run
 * instead of four blocks sorted apart (#230).
 */
type SeatCounts = Partial<Record<Seat, number>>;

export function dealStages(payload: StatePayload): StatePayload[] {
  const finals: SeatCounts = Object.fromEntries(payload.table.map((entry) => [entry.seat, entry.handCount]));
  const total = Object.values(finals).reduce((sum, count) => sum + count, 0);
  const rounds = Math.max(1, ...Object.values(finals).map((count) => Math.ceil(count / ROUND)));
  const stages: StatePayload[] = [];
  for (let round = 0; round < rounds; round++) {
    const counts: SeatCounts = Object.fromEntries(Object.entries(finals).map(([seat, count]) => [seat, Math.min(count, round * ROUND)]));
    stages.push(partial(payload, counts, total));
  }
  stages.push(payload);
  return stages;
}

/** The payload with each seat holding `counts[seat]` tiles and the wall drawn down to match. */
function partial(payload: StatePayload, counts: SeatCounts, total: number): StatePayload {
  const copy = structuredClone(payload) as Mutable<StatePayload>;
  const held = Object.values(counts).reduce((sum, count) => sum + count, 0);
  for (const entry of copy.table) {
    entry.handCount = counts[entry.seat] ?? 0;
    // Bonus tiles are put out as the deal finishes.
    entry.flowers = [];
    entry.seasons = [];
    if (entry.animals !== undefined) entry.animals = [];
  }
  const inOrder = [...payload.view.player.hand].sort((a, b) => tileOrder(a) - tileOrder(b));
  copy.view.player.hand = inOrder.slice(0, counts[payload.seat]);
  copy.view.lastDraw = null;
  const front = total === 0 ? 0 : Math.round((payload.wall.front * held) / total);
  const gap = payload.wall.front - front;
  copy.wall.front = front;
  copy.wall.remaining = payload.wall.remaining + gap;
  copy.wall.draws = payload.wall.draws + gap;
  return copy as StatePayload;
}

/** The pips each die face shows, as indices into a 3 by 3 grid. */
export const PIPS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
