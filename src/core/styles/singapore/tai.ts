/**
 * Singapore hands and their tai (rules/singapore/RULES.md, Part II).
 *
 * A winning hand is four sets and a pair (or Thirteen Wonders), with at least
 * 1 tai from bonus tiles, sets or the hand itself (S-050-S-052). Its tai are
 * added and capped at 5, or 10 under H-2 (S-053, S-100). The tai for how the hand was won
 * (S-094-S-099) count only on top of that minimum.
 */

import { PLAY_TILE_KEYS, WINDS, type Wind } from "../../kernel/tiles.ts";
import {
  playerOf,
  seatWindOf,
  tilesLeft,
  type GameState,
  type MeldState,
  type Seat,
} from "../../kernel/game/state.ts";
import { capOf, optionsOf } from "./options.ts";
import { handOf } from "./hand-state.ts";

/** The default cap: a hand scoring more scores 5 (S-100). H-2 makes it 10: see `capOf`. */
export const TAI_CAP = 5;

export interface TaiElement {
  /** Stable id, e.g. `sequence`, `dragon-pong`, `animal`. */
  readonly id: string;
  readonly name: string;
  /** Tai for this element; a limit hand is `TAI_CAP` (the cap, `capOf`, under H-2). */
  readonly tai: number;
  /** A hand that scores the limit by itself. */
  readonly limit?: true;
  /** Tai for how the hand was won (S-052: never toward the minimum). */
  readonly howWon?: true;
  /** The rule it comes from. */
  readonly rule: string;
}

export interface TaiScore {
  /** Tai from bonus tiles, sets and the hand: must be at least 1 to win. */
  readonly base: number;
  /** All tai, capped at `TAI_CAP` (the cap, `capOf`, under H-2). */
  readonly tai: number;
  /** Before the cap. */
  readonly raw: number;
  readonly limit: boolean;
  readonly elements: readonly TaiElement[];
  /** The hand's name for the result: its highest-scoring named hand. */
  readonly handId: string;
  readonly handName: string;
  readonly thirteenWonders: boolean;
}

export interface WinContext {
  /** The seat's concealed tiles including the winning tile. */
  readonly concealed: readonly string[];
  readonly winningTile: string;
  readonly selfDrawn: boolean;
  readonly robbedKong?: boolean;
}

interface ConcealedSet {
  readonly kind: "chow" | "pung";
  readonly tiles: readonly string[];
}

interface Shape {
  readonly sets: readonly { readonly kind: "chow" | "pung" | "kong"; readonly tiles: readonly string[]; readonly concealed: boolean }[];
  readonly pair: string;
}

const HONOURS = new Set(["wE", "wS", "wW", "wN", "dR", "dG", "dW"]);
const DRAGONS = new Set(["dR", "dG", "dW"]);
const WIND_KEYS = new Set(["wE", "wS", "wW", "wN"]);
const TERMINALS = new Set(["b1", "b9", "c1", "c9", "o1", "o9"]);
const GREEN = new Set(["b2", "b3", "b4", "b6", "b8", "dG"]);
const THIRTEEN = ["b1", "b9", "c1", "c9", "o1", "o9", "wE", "wS", "wW", "wN", "dR", "dG", "dW"];

const isSuitKey = (key: string): boolean => /^[bco][1-9]$/.test(key);
const suitOf = (key: string): string => key[0]!;
const rankOf = (key: string): number => Number(key[1]);
const windKey = (wind: Wind): string => `w${wind}`;

function countsOf(keys: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

/** Every split of `keys` into `need` chows/pungs and one pair. */
export function decomposeConcealed(keys: readonly string[], need: number): { sets: ConcealedSet[]; pair: string }[] {
  const out: { sets: ConcealedSet[]; pair: string }[] = [];
  if (keys.length !== need * 3 + 2) return out;
  const counts = countsOf(keys);
  for (const pair of PLAY_TILE_KEYS) {
    if ((counts.get(pair) ?? 0) < 2) continue;
    counts.set(pair, counts.get(pair)! - 2);
    walk(counts, [], need, (sets) => out.push({ sets, pair }));
    counts.set(pair, counts.get(pair)! + 2);
  }
  return out;
}

function walk(counts: Map<string, number>, sets: ConcealedSet[], need: number, done: (sets: ConcealedSet[]) => void): void {
  const first = PLAY_TILE_KEYS.find((key) => (counts.get(key) ?? 0) > 0);
  if (first === undefined) {
    if (sets.length === need) done([...sets]);
    return;
  }
  if (sets.length >= need) return;
  const count = counts.get(first)!;
  if (count >= 3) {
    counts.set(first, count - 3);
    walk(counts, [...sets, { kind: "pung", tiles: [first, first, first] }], need, done);
    counts.set(first, count);
  }
  if (isSuitKey(first) && rankOf(first) <= 7) {
    const second = `${suitOf(first)}${rankOf(first) + 1}`;
    const third = `${suitOf(first)}${rankOf(first) + 2}`;
    if ((counts.get(second) ?? 0) > 0 && (counts.get(third) ?? 0) > 0) {
      counts.set(first, count - 1);
      counts.set(second, counts.get(second)! - 1);
      counts.set(third, counts.get(third)! - 1);
      walk(counts, [...sets, { kind: "chow", tiles: [first, second, third] }], need, done);
      counts.set(first, count);
      counts.set(second, counts.get(second)! + 1);
      counts.set(third, counts.get(third)! + 1);
    }
  }
}

/** S-086: one of each terminal and honour, and a duplicate of one. */
export function isThirteenWonders(concealed: readonly string[], melds: readonly MeldState[]): boolean {
  if (melds.length > 0 || concealed.length !== 14) return false;
  const counts = countsOf(concealed);
  return THIRTEEN.every((key) => (counts.get(key) ?? 0) >= 1) && [...counts.keys()].every((key) => THIRTEEN.includes(key));
}

/** S-085: 1112345678999 of one suit plus any tile of it, fully concealed. */
function isNineGates(concealed: readonly string[], melds: readonly MeldState[]): boolean {
  if (melds.length > 0 || concealed.length !== 14 || !concealed.every(isSuitKey)) return false;
  const suit = suitOf(concealed[0]!);
  if (!concealed.every((key) => suitOf(key) === suit)) return false;
  const counts = countsOf(concealed);
  const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  return need.every((n, index) => (counts.get(`${suit}${index + 1}`) ?? 0) >= n);
}

function shapesOf(melds: readonly MeldState[], concealed: readonly string[]): Shape[] {
  const fixed = melds.map((meld) => ({
    kind: meld.kind,
    tiles: meld.tiles,
    concealed: !meld.exposed,
  }));
  return decomposeConcealed(concealed, 4 - melds.length).map((split) => ({
    sets: [...fixed, ...split.sets.map((set) => ({ ...set, concealed: true }))],
    pair: split.pair,
  }));
}

/** The pair a Sequence Hand may have: a suit tile or a wind of no value (S-070). */
function sequencePair(pair: string, seatWind: Wind, prevailing: Wind): boolean {
  if (DRAGONS.has(pair)) return false;
  if (pair === windKey(seatWind) || pair === windKey(prevailing)) return false;
  return true;
}

/** The tiles that would make the 13 tiles a sequence shape (all chows, pair of no value). */
function sequenceWaits(melds: readonly MeldState[], thirteen: readonly string[], seatWind: Wind, prevailing: Wind): Set<string> {
  const waits = new Set<string>();
  if (melds.some((meld) => meld.kind !== "chow")) return waits;
  for (const key of PLAY_TILE_KEYS) {
    for (const split of decomposeConcealed([...thirteen, key], 4 - melds.length)) {
      if (split.sets.every((set) => set.kind === "chow") && sequencePair(split.pair, seatWind, prevailing)) {
        waits.add(key);
        break;
      }
    }
  }
  return waits;
}

function ownIndex(wind: Wind): number {
  return WINDS.indexOf(wind) + 1;
}

/** Bonus-tile tai (S-060-S-062). */
function bonusElements(state: GameState, seat: Seat): TaiElement[] {
  const player = playerOf(state, seat);
  const animals = player.animals ?? [];
  const own = ownIndex(seatWindOf(state, seat));
  const out: TaiElement[] = [];
  for (const animal of animals) out.push({ id: "animal", name: `Animal ${animal}`, tai: 1, rule: "S-060" });
  if (animals.length === 4) out.push({ id: "all-animals", name: "All four animals", tai: 1, rule: "S-060" });
  for (const key of [...player.flowers, ...player.seasons]) {
    if (Number(key[1]) === own) out.push({ id: "own-flower", name: `Own flower ${key}`, tai: 1, rule: "S-061" });
  }
  if (player.flowers.length === 4) out.push({ id: "flower-set", name: "Set of four red flowers", tai: 1, rule: "S-062" });
  if (player.seasons.length === 4) out.push({ id: "season-set", name: "Set of four blue flowers", tai: 1, rule: "S-062" });
  return out;
}

function hasBonus(state: GameState, seat: Seat): boolean {
  const player = playerOf(state, seat);
  return player.flowers.length + player.seasons.length + (player.animals?.length ?? 0) > 0;
}

/** Tai of pongs and kongs of value: dragons, the seat wind and the prevailing wind (S-063, S-064). */
function valueSetElements(tripletKeys: readonly string[], seatWind: Wind, prevailing: Wind): TaiElement[] {
  const out: TaiElement[] = [];
  for (const key of tripletKeys.filter((tile) => DRAGONS.has(tile))) {
    out.push({ id: "dragon-pong", name: `Pong of ${key}`, tai: 1, rule: "S-063" });
  }
  for (const key of tripletKeys) {
    if (key === windKey(seatWind)) out.push({ id: "seat-wind", name: "Pong of the seat wind", tai: 1, rule: "S-064" });
    if (key === windKey(prevailing)) out.push({ id: "prevailing-wind", name: "Pong of the prevailing wind", tai: 1, rule: "S-064" });
  }
  return out;
}

const sumOf = (elements: readonly TaiElement[]): number => elements.reduce((sum, element) => sum + element.tai, 0);

/**
 * The tai a seat shows on the table (S-111, the cap - 1 and cap - 2 rows): its
 * exposed pongs and kongs of value plus its bonus tiles, which are all face up.
 * A concealed kong is not shown; chows are worth nothing. `melds` defaults to
 * the seat's own, and is given to look at the melds before a claim.
 */
export function exposedTai(state: GameState, seat: Seat, melds: readonly MeldState[] = playerOf(state, seat).melds): number {
  const shown = melds.filter((meld) => meld.exposed && meld.kind !== "chow").map((meld) => meld.tiles[0]!);
  return sumOf(valueSetElements(shown, seatWindOf(state, seat), state.prevailingWind)) + sumOf(bonusElements(state, seat));
}

/** The tai a pong or kong of `tile` is worth to `seat`: 1 for a dragon or a wind of value, 2 for the double wind, else 0. */
export function pongTai(state: GameState, seat: Seat, tile: string): number {
  return sumOf(valueSetElements([tile], seatWindOf(state, seat), state.prevailingWind));
}

const LIMIT = (cap: number, id: string, name: string, rule: string): TaiElement => ({ id, name, tai: cap, limit: true, rule });

/** Tai of one way of reading the hand, before how it was won. */
function shapeElements(state: GameState, seat: Seat, shape: Shape, context: WinContext, melds: readonly MeldState[]): TaiElement[] {
  const options = optionsOf(state);
  const cap = capOf(state);
  const seatWind = seatWindOf(state, seat);
  const prevailing = state.prevailingWind;
  const out: TaiElement[] = [];
  const triplets = shape.sets.filter((set) => set.kind !== "chow");
  const tripletKeys = triplets.map((set) => set.tiles[0]!);
  const allKeys = [...shape.sets.flatMap((set) => set.tiles), shape.pair, shape.pair];
  const suits = new Set(allKeys.filter(isSuitKey).map(suitOf));
  const honours = allKeys.some((key) => HONOURS.has(key));
  const allChows = shape.sets.every((set) => set.kind === "chow");
  const allTriplets = triplets.length === 4;

  // Sets of value (S-063, S-064).
  const dragonPongs = tripletKeys.filter((key) => DRAGONS.has(key));
  out.push(...valueSetElements(tripletKeys, seatWind, prevailing));

  // Limit hands (S-075-S-091).
  const windPongs = tripletKeys.filter((key) => WIND_KEYS.has(key));
  if (dragonPongs.length === 3) out.push(LIMIT(cap, "three-great-scholars", "Three Great Scholars", "S-081"));
  if (windPongs.length === 4) out.push(LIMIT(cap, "four-great-blessings", "Four Great Blessings", "S-083"));
  if (!honours && allKeys.every((key) => TERMINALS.has(key))) out.push(LIMIT(cap, "pure-terminals", "Pure Terminals", "S-078"));
  if (suits.size === 0) out.push(LIMIT(cap, "all-honours", "All Honours", "S-079"));
  if (shape.sets.filter((set) => set.kind === "kong").length === 4) out.push(LIMIT(cap, "eighteen-arhats", "Eighteen Arhats", "S-088"));
  if (allTriplets && triplets.every((set) => set.concealed) && context.selfDrawn) {
    out.push(LIMIT(cap, "hidden-treasure", "Hidden Treasure", "S-087"));
  }
  if (isNineGates(context.concealed, melds)) out.push(LIMIT(cap, "nine-gates", "Nine Gates", "S-085"));

  // The hand (S-070-S-084).
  const fullFlush = suits.size === 1 && !honours;
  const halfFlush = suits.size === 1 && honours;
  const pureGreen = options.pureGreen !== "none" && allKeys.every((key) => GREEN.has(key));
  let sequence = false;
  if (allChows && sequencePair(shape.pair, seatWind, prevailing)) {
    const thirteen = [...context.concealed];
    thirteen.splice(thirteen.indexOf(context.winningTile), 1);
    const waits = sequenceWaits(melds, thirteen, seatWind, prevailing);
    const exposedChows = melds.filter((meld) => meld.kind === "chow" && meld.exposed).length;
    sequence = context.selfDrawn ? !(exposedChows === 4) : waits.size >= 2;
  }
  if (sequence) {
    if (hasBonus(state, seat)) out.push({ id: "lesser-sequence", name: "Lesser Sequence Hand", tai: 1, rule: "S-071" });
    else if (fullFlush) out.push(LIMIT(cap, "full-flush-sequence", "Full Flush Sequence Hand", "S-075"));
    else out.push({ id: "sequence", name: "Sequence Hand", tai: 4, rule: "S-070" });
  }
  if (allTriplets) {
    if (fullFlush) out.push(LIMIT(cap, "full-flush-triplets", "Full Flush Triplets Hand", "S-076"));
    out.push({ id: "triplets", name: "Triplets Hand", tai: 2, rule: "S-072" });
    if (honours && suits.size > 0 && allKeys.every((key) => TERMINALS.has(key) || HONOURS.has(key))) {
      out.push({ id: "mixed-terminals", name: "Mixed Terminals", tai: 2, rule: "S-077" });
    }
  }
  if (pureGreen) {
    if (options.pureGreen === "limit") out.push(LIMIT(cap, "pure-green", "Pure Green Suit", "S-084"));
    else out.push({ id: "pure-green", name: "Pure Green Suit", tai: 4, rule: "S-084" });
  } else if (fullFlush) {
    out.push({ id: "full-flush", name: "Full Flush", tai: 4, rule: "S-074" });
  } else if (halfFlush) {
    out.push({ id: "half-flush", name: "Half Flush", tai: 2, rule: "S-073" });
  }
  const dragonPair = DRAGONS.has(shape.pair);
  if (dragonPongs.length === 2 && dragonPair) {
    out.push({ id: "three-lesser-scholars", name: "Three Lesser Scholars", tai: 1, rule: "S-080" });
  }
  if (windPongs.length === 3 && WIND_KEYS.has(shape.pair)) {
    out.push({ id: "four-lesser-blessings", name: "Four Lesser Blessings", tai: 2, rule: "S-082" });
  }
  return out;
}

/** Tai for how the hand was won (S-094-S-099). */
function howWonElements(state: GameState, seat: Seat, context: WinContext, melds: readonly MeldState[]): TaiElement[] {
  const out: TaiElement[] = [];
  const options = optionsOf(state);
  const cap = capOf(state);
  const hand = handOf(state);
  const loose = context.selfDrawn && state.lastDraw?.seat === seat && state.lastDraw.end === "loose";
  if (loose && hand.lastLoose?.seat === seat) {
    if (hand.lastLoose.why === "kong" && (hand.kongRun[seat] ?? 0) >= 2) {
      out.push({ ...LIMIT(cap, "kong-on-kong", "Kong on Kong", "S-096"), howWon: true });
    } else if (hand.lastLoose.why === "kong") {
      out.push({ id: "kong-replacement", name: "Win on a kong replacement", tai: 1, howWon: true, rule: "S-095" });
    } else {
      out.push({ id: "flower-replacement", name: "Win on a flower replacement", tai: 1, howWon: true, rule: "S-094" });
    }
  }
  if (context.robbedKong === true) out.push({ id: "robbing-kong", name: "Robbing the Kong", tai: 1, howWon: true, rule: "S-097" });
  if (options.fullyConcealed && context.selfDrawn && melds.every((meld) => !meld.exposed)) {
    out.push({ id: "fully-concealed", name: "Fully Concealed Hand", tai: 1, howWon: true, rule: "S-098" });
  }
  if (context.selfDrawn && state.lastDraw?.seat === seat && state.lastDraw.end === "front" && tilesLeft(state) === 0) {
    out.push({ id: "last-tile", name: "Last available tile", tai: 1, howWon: true, rule: "S-099" });
  }
  return out;
}

/** S-091: a non-dealer wins before their first discard and before any claim. */
function isEarthly(state: GameState, seat: Seat): boolean {
  if (seat === state.dealer) return false;
  if (playerOf(state, seat).discards.length > 0) return false;
  return state.players.every((player) => player.melds.every((meld) => !meld.exposed));
}

/**
 * S-090: the dealer wins on the dealt tiles, after every replacement and before
 * any discard: no one has a set out (a kong needs a draw, a claim needs a
 * discard) and no one has discarded, since the dealer discards first.
 */
export function isHeavenly(state: GameState, seat: Seat): boolean {
  if (seat !== state.dealer) return false;
  return state.players.every((other) => other.melds.length === 0 && other.discards.length === 0);
}

function total(elements: readonly TaiElement[], cap: number): { base: number; raw: number; limit: boolean } {
  const limit = elements.some((element) => element.limit === true && element.howWon !== true);
  const base = limit ? cap : elements.filter((element) => element.howWon !== true).reduce((sum, e) => sum + e.tai, 0);
  if (base === 0) return { base: 0, raw: 0, limit: false };
  const howWonLimit = elements.some((element) => element.limit === true && element.howWon === true);
  const raw = limit || howWonLimit ? cap : elements.reduce((sum, e) => sum + e.tai, 0);
  return { base, raw, limit: limit || howWonLimit };
}

function named(elements: readonly TaiElement[]): { id: string; name: string } {
  const hands = elements.filter((element) => !["animal", "all-animals", "own-flower", "flower-set", "season-set", "dragon-pong", "seat-wind", "prevailing-wind"].includes(element.id) && element.howWon !== true);
  const best = [...hands].sort((a, b) => b.tai - a.tai)[0];
  return best === undefined ? { id: "singapore", name: "Winning hand" } : { id: best.id, name: best.name };
}

/**
 * The best reading of the seat's tiles as a win, or null when they are not a
 * winning hand (not four sets and a pair, or below the minimum tai: 1, or 2 under H-1).
 */
export function scoreWin(state: GameState, seat: Seat, context: WinContext): TaiScore | null {
  const player = playerOf(state, seat);
  const options = optionsOf(state);
  const cap = capOf(state);
  const melds = player.melds;
  const bonus = bonusElements(state, seat);
  const howWon = howWonElements(state, seat, context, melds);
  const earthly = isEarthly(state, seat) ? [LIMIT(cap, "earthly", "Earthly Hand", "S-091")] : [];
  const heavenly = context.selfDrawn && isHeavenly(state, seat) ? [LIMIT(cap, "heavenly", "Heavenly Hand", "S-090")] : [];

  const candidates: TaiElement[][] = [];
  if (isThirteenWonders(context.concealed, melds)) {
    candidates.push([LIMIT(cap, "thirteen-wonders", "Thirteen Wonders", "S-086"), ...bonus]);
  }
  for (const shape of shapesOf(melds, context.concealed)) {
    candidates.push([...shapeElements(state, seat, shape, context, melds), ...bonus, ...earthly, ...heavenly]);
  }

  let best: TaiScore | null = null;
  for (const base of candidates) {
    const elements = [...base, ...howWon];
    const sum = total(elements, cap);
    if (sum.base < options.minTai) continue;
    const tai = Math.min(cap, sum.raw);
    if (best !== null && (tai < best.tai || (tai === best.tai && sum.base <= best.base))) continue;
    const name = named(elements);
    best = {
      base: sum.base,
      tai,
      raw: sum.raw,
      limit: sum.limit || sum.raw >= cap,
      elements,
      handId: name.id,
      handName: name.name,
      thirteenWonders: elements.some((element) => element.id === "thirteen-wonders"),
    };
  }
  return best;
}

/** One kind of element a win can show: what the index of all hands lists (`hand-index.ts`). */
export interface TaiElementInfo {
  readonly id: string;
  /** The name the result screen gives it (a bonus tile or a pong adds the tile's name there). */
  readonly name: string;
  /** Tai of the element on its own; a limit hand is `TAI_CAP` (the cap, `capOf`, under H-2). */
  readonly tai: number;
  readonly limit?: true;
  /** Counts only on top of other tai (S-052). */
  readonly howWon?: true;
  readonly rule: string;
}

/**
 * Every element `scoreWin` can put on a win, in the order of the rules, and
 * the two limit hands `play.ts` settles itself (S-035). The index of all hands
 * is built from this list; `test/core/styles/singapore/hand-index.test.ts`
 * reads the sources above and fails when an element id is emitted that is not
 * here, or here with another name, tai or limit than the code gives it.
 */
export const TAI_ELEMENTS: readonly TaiElementInfo[] = [
  { id: "animal", name: "Animal", tai: 1, rule: "S-060" },
  { id: "all-animals", name: "All four animals", tai: 1, rule: "S-060" },
  { id: "own-flower", name: "Own flower", tai: 1, rule: "S-061" },
  { id: "flower-set", name: "Set of four red flowers", tai: 1, rule: "S-062" },
  { id: "season-set", name: "Set of four blue flowers", tai: 1, rule: "S-062" },
  { id: "dragon-pong", name: "Dragon pong", tai: 1, rule: "S-063" },
  { id: "seat-wind", name: "Pong of the seat wind", tai: 1, rule: "S-064" },
  { id: "prevailing-wind", name: "Pong of the prevailing wind", tai: 1, rule: "S-064" },
  { id: "lesser-sequence", name: "Lesser Sequence Hand", tai: 1, rule: "S-071" },
  { id: "sequence", name: "Sequence Hand", tai: 4, rule: "S-070" },
  { id: "triplets", name: "Triplets Hand", tai: 2, rule: "S-072" },
  { id: "half-flush", name: "Half Flush", tai: 2, rule: "S-073" },
  { id: "full-flush", name: "Full Flush", tai: 4, rule: "S-074" },
  { id: "mixed-terminals", name: "Mixed Terminals", tai: 2, rule: "S-077" },
  { id: "pure-green", name: "Pure Green Suit", tai: 4, rule: "S-084" },
  { id: "three-lesser-scholars", name: "Three Lesser Scholars", tai: 1, rule: "S-080" },
  { id: "four-lesser-blessings", name: "Four Lesser Blessings", tai: 2, rule: "S-082" },
  { id: "full-flush-sequence", name: "Full Flush Sequence Hand", tai: TAI_CAP, limit: true, rule: "S-075" },
  { id: "full-flush-triplets", name: "Full Flush Triplets Hand", tai: TAI_CAP, limit: true, rule: "S-076" },
  { id: "pure-terminals", name: "Pure Terminals", tai: TAI_CAP, limit: true, rule: "S-078" },
  { id: "all-honours", name: "All Honours", tai: TAI_CAP, limit: true, rule: "S-079" },
  { id: "three-great-scholars", name: "Three Great Scholars", tai: TAI_CAP, limit: true, rule: "S-081" },
  { id: "four-great-blessings", name: "Four Great Blessings", tai: TAI_CAP, limit: true, rule: "S-083" },
  { id: "nine-gates", name: "Nine Gates", tai: TAI_CAP, limit: true, rule: "S-085" },
  { id: "thirteen-wonders", name: "Thirteen Wonders", tai: TAI_CAP, limit: true, rule: "S-086" },
  { id: "hidden-treasure", name: "Hidden Treasure", tai: TAI_CAP, limit: true, rule: "S-087" },
  { id: "eighteen-arhats", name: "Eighteen Arhats", tai: TAI_CAP, limit: true, rule: "S-088" },
  { id: "eight-flowers", name: "Eight Flowers", tai: TAI_CAP, limit: true, rule: "S-035" },
  { id: "robbing-the-eighth", name: "Robbing the Eighth", tai: TAI_CAP, limit: true, rule: "S-035" },
  { id: "heavenly", name: "Heavenly Hand", tai: TAI_CAP, limit: true, rule: "S-090" },
  { id: "earthly", name: "Earthly Hand", tai: TAI_CAP, limit: true, rule: "S-091" },
  { id: "kong-on-kong", name: "Kong on Kong", tai: TAI_CAP, limit: true, howWon: true, rule: "S-096" },
  { id: "flower-replacement", name: "Win on a flower replacement", tai: 1, howWon: true, rule: "S-094" },
  { id: "kong-replacement", name: "Win on a kong replacement", tai: 1, howWon: true, rule: "S-095" },
  { id: "robbing-kong", name: "Robbing the Kong", tai: 1, howWon: true, rule: "S-097" },
  { id: "fully-concealed", name: "Fully Concealed Hand", tai: 1, howWon: true, rule: "S-098" },
  { id: "last-tile", name: "Last available tile", tai: 1, howWon: true, rule: "S-099" },
];

/** S-101: the value doubles with each tai; one non-discarding loser pays this. */
export function unitFor(tai: number, cap: number = TAI_CAP): number {
  return 2 ** (Math.max(1, Math.min(cap, tai)) - 1);
}
