/**
 * The Singapore bot's hand planner: what a hand is worth, from one seat's view.
 *
 * A Singapore hand is paid by its tai (doubling with each, up to the table's
 * limit, H-2) and must reach the minimum (H-1) to be declared at all. So the
 * planner prices *lines of play*, each a source of tai with its own shape:
 *
 *   - base: any four sets and a pair; its tai come from bonus tiles, pongs of
 *     dragons and of the seat and prevailing winds (S-060-S-064)
 *   - triplets: all pongs, +2 tai (S-072)
 *   - sequence: all chows and no bonus tiles, 4 tai (1 with bonus tiles,
 *     S-070, S-071)
 *   - half flush / full flush in the seat's main suit, +2 / 4 tai (S-073, S-074)
 *   - Thirteen Wonders, the limit (S-086)
 *
 * Each line is measured with the kernel's shanten (tiles still to change)
 * restricted to that line, and its acceptance (unseen tiles that help). The
 * chance of finishing in the draws left, times what the tai pay, is the
 * line's value; a line short of the minimum tai is worth little. The hand's
 * value is its best line plus a share of the next, so a bot keeps a second
 * way open as a careful player does.
 *
 * The tai figures restate the rules for planning only; `tai.ts` (`scoreWin`)
 * stays the one place a real hand is scored.
 */

import {
  acceptance,
  acceptedTiles,
  completionChance,
  KEYS,
  KINDS,
  shanten,
  wondersShanten,
  type Counts,
  type ShapeRules,
} from "../../../kernel/game/bot-kit.ts";
import type { Wind } from "../../../kernel/tiles.ts";
import type { SingaporeOptions } from "../options.ts";

/** Points a win of 1 unit brings in on average (a discard win 4, a self-draw 6). */
export const POINTS_PER_UNIT = 4.5;

/** The meld as the planner needs it. */
export interface PlanMeld {
  readonly kind: "chow" | "pung" | "kong";
  readonly tiles: readonly string[];
  readonly exposed: boolean;
}

/** One seat's hand and what it already holds toward tai. */
export interface PlanHand {
  /** Concealed play tiles by `PLAY_TILE_KEYS` index. */
  readonly concealed: Counts;
  readonly melds: readonly PlanMeld[];
  /** Tai the seat's bonus tiles already score (S-060-S-062). */
  readonly bonusTai: number;
  /** Whether the seat holds any bonus tile (a Sequence Hand then scores 1, S-071). */
  readonly hasBonus: boolean;
}

/** The table as the seat sees it. */
export interface PlanTable {
  readonly seatWind: Wind;
  readonly prevailingWind: Wind;
  readonly options: SingaporeOptions;
  /** Copies of each tile the seat has not seen. */
  readonly unseen: Counts;
  /** All unseen tiles: the pool a draw comes from. */
  readonly pool: number;
  /** Draws this seat can still expect. */
  readonly draws: number;
  /** The chance one of the seat's draws is a bonus tile not yet shown (it then has bonus tiles). */
  readonly bonusChance: number;
  /** The chance one of its draws is a bonus tile that scores it a tai (an animal, its own flower). */
  readonly taiBonusChance: number;
}

/** How a level and temperament weigh the lines. */
export interface PlanTune {
  /** Only the base line, priced by tai of value pongs: a plain efficiency player. */
  readonly simple: boolean;
  /** A discount per tile still to change: four seats race for one wall. */
  readonly haste: number;
  /** Weight of tai: 1 prices doubling in full, lower flattens it. */
  readonly greed: number;
  /**
   * Count the tai the hand holds, not the ones it may grow: no credit for a
   * pair of value tiles or for a chance of the Fully Concealed Hand, and the
   * Sequence Hand at its 4 tai while no bonus tile is held. A hint shows what
   * a line pays as the hand stands; a bot prices expectations.
   */
  readonly held?: boolean;
}

export interface Line {
  readonly id: string;
  readonly tai: number;
  readonly shanten: number;
  readonly chance: number;
  /** Expected points. */
  readonly value: number;
  /** The tiles that would bring the line nearer, with the unseen copies of each; only when asked for (`linesOf`'s `tiles`). */
  readonly helpful?: readonly { readonly key: string; readonly left: number }[];
  /**
   * One tile from complete (`shanten` 0): how many different tiles would complete it, seen or not.
   * `helpful` leaves out a tile whose copies are all in sight; a rule about a hand being "ready on two tiles" (S-070) does not.
   * Only when asked for (`linesOf`'s `tiles`).
   */
  readonly waits?: number;
}

/** How many different tiles complete a line that is one tile away, whether or not any are left to draw. */
function distinctWaits(counts: Counts, measure: (counts: Counts) => number, keep?: (index: number) => boolean): number {
  let waits = 0;
  for (let index = 0; index < KINDS; index++) {
    if (counts[index]! >= 4) continue;
    if (keep !== undefined && !keep(index)) continue;
    counts[index]! += 1;
    if (measure(counts) < 0) waits += 1;
    counts[index]! -= 1;
  }
  return waits;
}

const SUIT_RANGES: readonly (readonly [number, number])[] = [
  [0, 9],
  [9, 18],
  [18, 27],
];
const HONOUR_FROM = 27;
const DRAGON_KEYS = ["dR", "dG", "dW"];

const PUNGS: ShapeRules = { chows: false, pungs: true };
const CHOWS: ShapeRules = { chows: true, pungs: false };
/** The Sequence Hand's discount for the two-sided wait it needs off a discard (S-070). */
const SEQUENCE_ODDS = 0.7;

const suitIndex = (key: string): number => (key[0] === "b" ? 0 : key[0] === "c" ? 1 : key[0] === "o" ? 2 : -1);
const keyIndex = (key: string): number => {
  const suit = suitIndex(key);
  if (suit >= 0) return suit * 9 + Number(key[1]) - 1;
  return HONOUR_FROM + ["wE", "wS", "wW", "wN", "dR", "dG", "dW"].indexOf(key);
};

/** Tai a pong of `key` scores this seat: dragons, the seat wind, the prevailing wind (S-063, S-064). */
export function pongTai(key: string, seatWind: Wind, prevailing: Wind): number {
  if (DRAGON_KEYS.includes(key)) return 1;
  return (key === `w${seatWind}` ? 1 : 0) + (key === `w${prevailing}` ? 1 : 0);
}

const HONOUR_KEYS = ["wE", "wS", "wW", "wN", "dR", "dG", "dW"];

/** Tai from pongs of value already held, and half credit for pairs of them. */
function valueTai(hand: PlanHand, table: PlanTable, pairWeight: number): number {
  let tai = 0;
  for (const meld of hand.melds) {
    if (meld.kind !== "chow") tai += pongTai(meld.tiles[0]!, table.seatWind, table.prevailingWind);
  }
  HONOUR_KEYS.forEach((key, offset) => {
    const count = hand.concealed[HONOUR_FROM + offset]!;
    const worth = pongTai(key, table.seatWind, table.prevailingWind);
    if (count >= 3) tai += worth;
    else if (count === 2) tai += worth * pairWeight;
  });
  return tai;
}

/** The seat's main suit: the one with most tiles, concealed and melded. */
export function mainSuit(hand: PlanHand): { suit: number; tiles: number } {
  let best = 0;
  let most = -1;
  SUIT_RANGES.forEach(([from, to], suit) => {
    let n = 0;
    for (let index = from; index < to; index++) n += hand.concealed[index]!;
    for (const meld of hand.melds) if (suitIndex(meld.tiles[0]!) === suit) n += 3;
    if (n > most) {
      most = n;
      best = suit;
    }
  });
  return { suit: best, tiles: most };
}

function payout(tai: number, table: PlanTable, tune: PlanTune): number {
  const cap = table.options.limit;
  // Bonus tiles still to come add tai to every line (S-060, S-061).
  const expected = Math.min(cap, tai + table.draws * table.taiBonusChance);
  const short = Math.ceil(table.options.minTai - tai - 1e-9);
  // Below the minimum the hand cannot be declared until a bonus tile lifts it.
  const reach = short > 0 ? Math.max(0.05 ** short, completionChance(short, table.draws, table.taiBonusChance)) : 1;
  const unit = 2 ** ((Math.max(1, expected) - 1) * tune.greed);
  return unit * reach * POINTS_PER_UNIT;
}

interface LineSpec {
  readonly id: string;
  readonly rules?: ShapeRules;
  readonly keep?: (index: number) => boolean;
  readonly tai: number;
  /** Discards can complete it (no line here is self-draw only). */
  readonly open: boolean;
  /** A further discount, e.g. the Sequence Hand's two-sided wait. */
  readonly odds?: number;
  readonly wonders?: true;
}

/** The lines this hand can still play for. */
function specs(hand: PlanHand, table: PlanTable, tune: PlanTune): LineSpec[] {
  const exposed = hand.melds.some((meld) => meld.exposed);
  const concealedBonus = table.options.fullyConcealed && !exposed && tune.held !== true ? 0.35 : 0;
  const pairs = (credit: number): number => (tune.held === true ? 0 : credit);
  const base = hand.bonusTai + concealedBonus;
  const out: LineSpec[] = [{ id: "base", tai: base + valueTai(hand, table, pairs(0.5)), open: true }];
  if (tune.simple) return out;
  if (hand.melds.every((meld) => meld.kind !== "chow")) {
    out.push({ id: "triplets", rules: PUNGS, tai: base + 2 + valueTai(hand, table, pairs(0.8)), open: true });
  }
  if (hand.melds.every((meld) => meld.kind === "chow")) {
    // 4 tai only if no bonus tile ever comes (S-070); with one, the Lesser Sequence's 1 (S-071).
    const clean = hand.hasBonus ? 0 : tune.held === true ? 1 : (1 - table.bonusChance) ** table.draws;
    out.push({ id: "sequence", rules: CHOWS, tai: base + 1 + 3 * clean, open: true, odds: SEQUENCE_ODDS });
  }
  const main = mainSuit(hand);
  const [from, to] = SUIT_RANGES[main.suit]!;
  const inSuit = (index: number): boolean => index >= from && index < to;
  const meldsIn = (allowHonours: boolean): boolean =>
    hand.melds.every((meld) => {
      const index = keyIndex(meld.tiles[0]!);
      return inSuit(index) || (allowHonours && index >= HONOUR_FROM);
    });
  if (main.tiles >= 5) {
    if (meldsIn(true)) {
      out.push({ id: "half-flush", keep: (index) => inSuit(index) || index >= HONOUR_FROM, tai: base + 2 + valueTai(hand, table, pairs(0.5)), open: true });
    }
    if (meldsIn(false)) out.push({ id: "full-flush", keep: inSuit, tai: base + 4, open: true });
  }
  if (hand.melds.length === 0) out.push({ id: "thirteen-wonders", tai: table.options.limit, open: true, wonders: true });
  return out;
}

/** The chance of finishing a line `distance` + 1 tiles away, with `helpful` unseen tiles that bring it nearer. */
function chanceOf(distance: number, helpful: number, open: boolean, odds: number, table: PlanTable, tune: PlanTune): number {
  const perDraw = table.pool > 0 ? helpful / table.pool : 0;
  // Discards widen the chance: the last tile can come from any player,
  // the others by pong (anyone) or chow (the player on the left).
  const reach = open ? 1.5 : 1;
  return completionChance(distance + 1, Math.round(table.draws * reach), perDraw) * tune.haste ** distance * odds;
}

/**
 * A Sequence Hand line ready on one tile only (an edge or closed wait, or the pair), measured to a two-sided wait instead:
 * off a discard an all-chows hand needs one (S-070 (1), S-071), so a hint counts the draw that widens the wait as a tile
 * still to come. Returns the line one tile further away, with the tiles that widen it, or null when no single tile can.
 * A line that is not such a hand comes back as it is. Only for hints (`linesOf` with `tiles`); the bot prices lines as before.
 */
export function widenedSequence(line: Line, hand: PlanHand, table: PlanTable, tune: PlanTune): Line | null {
  if (line.id !== "sequence" || line.shanten !== 0 || line.waits === undefined || line.waits >= 2) return line;
  const need = 4 - hand.melds.length;
  const counts = new Int8Array(hand.concealed) as Counts;
  const measure = (c: Counts): number => shanten(c, need, CHOWS);
  const helpful: { key: string; left: number }[] = [];
  for (let draw = 0; draw < KINDS; draw++) {
    const left = table.unseen[draw]!;
    if (left <= 0 || counts[draw]! >= 4) continue;
    counts[draw]! += 1;
    let widens = false;
    for (let thrown = 0; thrown < KINDS && !widens; thrown++) {
      if (thrown === draw || counts[thrown]! === 0) continue;
      counts[thrown]! -= 1;
      widens = measure(counts) === 0 && distinctWaits(counts, measure) >= 2;
      counts[thrown]! += 1;
    }
    counts[draw]! -= 1;
    if (widens) helpful.push({ key: KEYS[draw]!, left });
  }
  if (helpful.length === 0) return null;
  const chance = chanceOf(1, helpful.reduce((sum, tile) => sum + tile.left, 0), true, SEQUENCE_ODDS, table, tune);
  const { waits: _waits, ...rest } = line;
  return { ...rest, shanten: 1, chance, value: chance * payout(line.tai, table, tune), helpful };
}

/**
 * Every line the hand can play for, priced. With `tiles` each line also names
 * the tiles that would bring it nearer (a hint's "tiles you still need"); the
 * bot never asks, so its choices cost what they did.
 */
export function linesOf(hand: PlanHand, table: PlanTable, tune: PlanTune, tiles = false): Line[] {
  const need = 4 - hand.melds.length;
  const counts = new Int8Array(hand.concealed) as Counts;
  const lines: Line[] = [];
  for (const spec of specs(hand, table, tune)) {
    const measure = spec.wonders === true
      ? (c: Counts) => wondersShanten(c)
      : (c: Counts) => shanten(c, need, spec.rules, spec.keep);
    const distance = measure(counts);
    let chance: number;
    let helpfulTiles: { key: string; left: number }[] | undefined;
    if (distance < 0) {
      chance = 1;
      if (tiles) helpfulTiles = [];
    } else {
      // Thirteen Wonders far from ready is not worth pricing.
      if (spec.wonders === true && distance > 3) continue;
      let helpful: number;
      if (tiles) {
        const accepted = acceptedTiles(counts, table.unseen, measure, spec.keep);
        helpfulTiles = accepted.map(({ index, left }) => ({ key: KEYS[index]!, left }));
        helpful = accepted.reduce((sum, { left }) => sum + left, 0);
      } else {
        helpful = acceptance(counts, table.unseen, measure, spec.keep);
      }
      chance = chanceOf(distance, helpful, spec.open, spec.odds ?? 1, table, tune);
    }
    lines.push({
      id: spec.id,
      tai: spec.tai,
      shanten: distance,
      chance,
      value: chance * payout(spec.tai, table, tune),
      ...(helpfulTiles === undefined ? {} : { helpful: helpfulTiles }),
      ...(tiles && distance === 0 ? { waits: distinctWaits(counts, measure, spec.keep) } : {}),
    });
  }
  return lines;
}

/** The hand's value: its best line, and a share of the next. */
export function handValue(hand: PlanHand, table: PlanTable, tune: PlanTune): number {
  const values = linesOf(hand, table, tune)
    .map((line) => line.value)
    .sort((a, b) => b - a);
  return (values[0] ?? 0) + 0.3 * (values[1] ?? 0);
}

/** Concealed counts less one copy of each tile in `keys`, or null when one is missing. */
export function without(counts: Counts, keys: readonly string[]): Counts | null {
  const out = new Int8Array(counts) as Counts;
  for (const key of keys) {
    const index = keyIndex(key);
    if (index < 0 || index >= KINDS || out[index]! <= 0) return null;
    out[index]! -= 1;
  }
  return out;
}
