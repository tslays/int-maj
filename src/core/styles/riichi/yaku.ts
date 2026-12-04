/**
 * The Riichi yaku and yakuman as data (rules/riichi/RULES.md J-100-J-112):
 * each entry names its han closed and open (null: closed only), the yaku it
 * replaces, and a test over one reading of the hand (`HandFacts`). The tests
 * are built from a few generic facts of the reading, never from a hand's own
 * special case, so the matcher stays generic (CLAUDE.md, engineering
 * invariants).
 */

import type { Group, Reading } from "./shape.ts";
import { isDragon, isHonour, isOrphan, isSimple, isTerminal, isWind, rankOf, suitOf } from "./tiles.ts";
import type { RiichiRules } from "./options.ts";

/** How the hand was won, beyond its tiles. */
export interface WinSituation {
  readonly selfDrawn: boolean;
  /** 0 no riichi, 1 riichi, 2 double riichi (J-040, J-045). */
  readonly riichi: 0 | 1 | 2;
  readonly ippatsu: boolean;
  /** Robbing a quad (J-052). */
  readonly chankan: boolean;
  /** Tsumo on a replacement tile. */
  readonly rinshan: boolean;
  /** Tsumo on the last tile of the live wall. */
  readonly haitei: boolean;
  /** Ron on the last discard. */
  readonly houtei: boolean;
  /** The dealer won on the deal (J-110). */
  readonly tenhou: boolean;
  /** A non-dealer won by tsumo on their first draw (J-110). */
  readonly chiihou: boolean;
  /** A non-dealer won by ron before their first draw (J-103). */
  readonly renhou: boolean;
  /** Kind index of the seat wind and the round wind (27-30). */
  readonly seatWind: number;
  readonly roundWind: number;
}

/** One reading of a finished hand, with the facts every test reads. */
export interface HandFacts {
  readonly reading: Reading;
  /** No tile called, except the winning tile on a ron; a closed quad keeps it closed (RULES.md, Notes). */
  readonly closed: boolean;
  /** The groups of a standard reading (melds included); empty otherwise. */
  readonly groups: readonly Group[];
  /** The pair of a standard reading, or the seven of chiitoitsu, or the kokushi pair. */
  readonly pairs: readonly number[];
  /** Kind counts of every tile of the hand, melds included (a quad as four). */
  readonly counts: readonly number[];
  /** Kind counts of the concealed tiles without the winning tile (the hand that waited). */
  readonly waited: readonly number[];
  readonly win: number;
  readonly situation: WinSituation;
  readonly rules: RiichiRules;
}

export interface YakuDef {
  readonly id: string;
  readonly name: string;
  readonly rule: string;
  readonly closed: number;
  /** Han with an open hand; null: closed only. */
  readonly open: number | null;
  /** Yaku this one replaces when both apply (J-101, J-102). */
  readonly replaces?: readonly string[];
  readonly applies: (hand: HandFacts) => boolean;
}

export interface YakumanDef {
  readonly id: string;
  readonly name: string;
  readonly rule: string;
  readonly closedOnly: boolean;
  readonly applies: (hand: HandFacts) => boolean;
  /** The form that is a double yakuman on its own (J-112, H-6). */
  readonly double?: (hand: HandFacts) => boolean;
}

// Generic facts ---------------------------------------------------------------

const kinds = (hand: HandFacts): number[] => hand.counts.flatMap((count, index) => (count > 0 ? [index] : []));
const every = (test: (index: number) => boolean) => (hand: HandFacts): boolean => kinds(hand).every(test);
const sequences = (hand: HandFacts): Group[] => hand.groups.filter((group) => group.kind === "sequence");
const sets = (hand: HandFacts): Group[] => hand.groups.filter((group) => group.kind !== "sequence");
const setsOf = (hand: HandFacts, test: (index: number) => boolean): number => sets(hand).filter((group) => test(group.first)).length;
const standard = (hand: HandFacts): boolean => hand.reading.kind === "standard";
const suitsUsed = (hand: HandFacts): Set<number> => new Set(kinds(hand).filter((index) => !isHonour(index)).map(suitOf));
const hasHonour = (hand: HandFacts): boolean => kinds(hand).some(isHonour);

/** Each group and the pair holds a tile that passes `test` (chanta, junchan). */
function everyBlock(hand: HandFacts, test: (index: number) => boolean): boolean {
  if (!standard(hand)) return false;
  const blockHas = (group: Group): boolean =>
    group.kind === "sequence" ? test(group.first) || test(group.first + 2) : test(group.first);
  return hand.groups.every(blockHas) && test(hand.pairs[0]!);
}

/** Identical sequences, counted in pairs: 1 for iipeikou, 2 for ryanpeikou. */
function peikou(hand: HandFacts): number {
  const firsts = sequences(hand).map((group) => group.first).sort((a, b) => a - b);
  let count = 0;
  for (let at = 0; at + 1 < firsts.length; at++) {
    if (firsts[at] === firsts[at + 1]) {
      count += 1;
      at += 1;
    }
  }
  return count;
}

/** A value honour: a dragon, the seat wind or the round wind (J-002). */
function isValue(hand: HandFacts, index: number): boolean {
  return isDragon(index) || index === hand.situation.seatWind || index === hand.situation.roundWind;
}

const concealedSets = (hand: HandFacts): number => sets(hand).filter((group) => group.concealed).length;
const quads = (hand: HandFacts): number => hand.groups.filter((group) => group.kind === "quad").length;

/** A set of this kind index is among the groups (a yakuhai triplet or quad). */
const setOf = (index: number | ((hand: HandFacts) => number)) => (hand: HandFacts): boolean => {
  const at = typeof index === "number" ? index : index(hand);
  return sets(hand).some((group) => group.first === at);
};

/** The same number in all three suits, as sequences or as sets. */
function sanshoku(groups: readonly Group[]): boolean {
  const bySuit = [0, 1, 2].map((suit) => new Set(groups.filter((group) => suitOf(group.first) === suit).map((group) => rankOf(group.first))));
  return [...bySuit[0]!].some((rank) => bySuit[1]!.has(rank) && bySuit[2]!.has(rank));
}

// The yaku (J-100-J-102) ------------------------------------------------------

export const YAKU: readonly YakuDef[] = [
  { id: "riichi", name: "Riichi", rule: "J-040", closed: 1, open: null, applies: (h) => h.situation.riichi === 1 },
  { id: "double-riichi", name: "Double riichi", rule: "J-045", closed: 2, open: null, replaces: ["riichi"], applies: (h) => h.situation.riichi === 2 },
  { id: "ippatsu", name: "Ippatsu", rule: "J-044", closed: 1, open: null, applies: (h) => h.situation.ippatsu && h.situation.riichi > 0 },
  { id: "menzen-tsumo", name: "Menzen tsumo", rule: "J-100", closed: 1, open: null, applies: (h) => h.situation.selfDrawn },
  {
    id: "pinfu",
    name: "Pinfu",
    rule: "J-100, J-121",
    closed: 1,
    open: null,
    applies: (h) => standard(h) && sequences(h).length === 4 && !isValue(h, h.pairs[0]!) && (h.reading as { wait: string }).wait === "ryanmen",
  },
  { id: "iipeikou", name: "Iipeikou", rule: "J-100", closed: 1, open: null, applies: (h) => peikou(h) === 1 },
  { id: "tanyao", name: "Tanyao", rule: "J-100, H-2", closed: 1, open: 1, applies: (h) => (h.closed || h.rules.openTanyao) && every(isSimple)(h) },
  { id: "haku", name: "Yakuhai: White dragon", rule: "J-100", closed: 1, open: 1, applies: setOf(33) },
  { id: "hatsu", name: "Yakuhai: Green dragon", rule: "J-100", closed: 1, open: 1, applies: setOf(32) },
  { id: "chun", name: "Yakuhai: Red dragon", rule: "J-100", closed: 1, open: 1, applies: setOf(31) },
  { id: "seat-wind", name: "Yakuhai: seat wind", rule: "J-100", closed: 1, open: 1, applies: setOf((h) => h.situation.seatWind) },
  { id: "round-wind", name: "Yakuhai: round wind", rule: "J-100", closed: 1, open: 1, applies: setOf((h) => h.situation.roundWind) },
  { id: "chankan", name: "Chankan", rule: "J-100", closed: 1, open: 1, applies: (h) => h.situation.chankan },
  { id: "rinshan", name: "Rinshan kaihou", rule: "J-100", closed: 1, open: 1, applies: (h) => h.situation.rinshan },
  { id: "haitei", name: "Haitei", rule: "J-100", closed: 1, open: 1, applies: (h) => h.situation.haitei && !h.situation.rinshan },
  { id: "houtei", name: "Houtei", rule: "J-100", closed: 1, open: 1, applies: (h) => h.situation.houtei },
  { id: "chiitoitsu", name: "Chiitoitsu", rule: "J-101", closed: 2, open: null, applies: (h) => h.reading.kind === "pairs" },
  {
    id: "ittsuu",
    name: "Ittsuu",
    rule: "J-101",
    closed: 2,
    open: 1,
    applies: (h) => [0, 9, 18].some((start) => [0, 3, 6].every((step) => sequences(h).some((group) => group.first === start + step))),
  },
  { id: "sanshoku", name: "Sanshoku doujun", rule: "J-101", closed: 2, open: 1, applies: (h) => sanshoku(sequences(h)) },
  { id: "sanshoku-doukou", name: "Sanshoku doukou", rule: "J-101", closed: 2, open: 2, applies: (h) => sanshoku(sets(h).filter((group) => !isHonour(group.first))) },
  { id: "toitoi", name: "Toitoi", rule: "J-101", closed: 2, open: 2, applies: (h) => standard(h) && sets(h).length === 4 },
  { id: "sanankou", name: "Sanankou", rule: "J-101, J-123", closed: 2, open: 2, applies: (h) => concealedSets(h) === 3 },
  { id: "sankantsu", name: "Sankantsu", rule: "J-101", closed: 2, open: 2, applies: (h) => quads(h) === 3 },
  {
    id: "chanta",
    name: "Chanta",
    rule: "J-101",
    closed: 2,
    open: 1,
    applies: (h) => everyBlock(h, isOrphan) && sequences(h).length > 0 && hasHonour(h),
  },
  { id: "honroutou", name: "Honroutou", rule: "J-101", closed: 2, open: 2, applies: (h) => every(isOrphan)(h) && hasHonour(h) },
  {
    id: "shousangen",
    name: "Shousangen",
    rule: "J-101",
    closed: 2,
    open: 2,
    applies: (h) => standard(h) && setsOf(h, isDragon) === 2 && isDragon(h.pairs[0]!),
  },
  { id: "ryanpeikou", name: "Ryanpeikou", rule: "J-102", closed: 3, open: null, replaces: ["iipeikou"], applies: (h) => peikou(h) === 2 },
  { id: "honitsu", name: "Honitsu", rule: "J-102", closed: 3, open: 2, applies: (h) => suitsUsed(h).size === 1 && hasHonour(h) },
  {
    id: "junchan",
    name: "Junchan",
    rule: "J-102",
    closed: 3,
    open: 2,
    replaces: ["chanta"],
    applies: (h) => everyBlock(h, isTerminal) && sequences(h).length > 0,
  },
  { id: "chinitsu", name: "Chinitsu", rule: "J-102", closed: 6, open: 5, replaces: ["honitsu"], applies: (h) => suitsUsed(h).size === 1 && !hasHonour(h) },
];

// The yakuman (J-110-J-112) ----------------------------------------------------

const GREEN = new Set([1, 2, 3, 5, 7, 32]); // 2 3 4 6 8 of bamboo, the Green dragon

/** Chuuren poutou: 1-1-1-2-...-8-9-9-9 of one suit plus one more of it. */
function chuuren(counts: readonly number[]): boolean {
  const suit = counts.findIndex((count) => count > 0);
  if (suit < 0 || suit >= 27) return false;
  const start = Math.floor(suit / 9) * 9;
  if (counts.some((count, index) => count > 0 && (index < start || index >= start + 9))) return false;
  const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  return need.every((least, rank) => counts[start + rank]! >= least);
}

export const YAKUMAN: readonly YakumanDef[] = [
  { id: "tenhou", name: "Tenhou", rule: "J-110", closedOnly: true, applies: (h) => h.situation.tenhou },
  { id: "chiihou", name: "Chiihou", rule: "J-110", closedOnly: true, applies: (h) => h.situation.chiihou },
  { id: "renhou", name: "Renhou", rule: "J-103, H-7", closedOnly: true, applies: (h) => h.situation.renhou && h.rules.renhou === "yakuman" },
  {
    id: "kokushi",
    name: "Kokushi musou",
    rule: "J-110, J-112",
    closedOnly: true,
    applies: (h) => h.reading.kind === "orphans",
    double: (h) => h.reading.kind === "orphans" && h.reading.thirteenWait,
  },
  {
    id: "chuuren",
    name: "Chuuren poutou",
    rule: "J-110, J-112",
    closedOnly: true,
    applies: (h) => standard(h) && quads(h) === 0 && chuuren(h.counts),
    // Junsei: the 13 tiles that waited were exactly 1112345678999 (a nine-sided wait).
    double: (h) => {
      const start = Math.floor(h.win / 9) * 9;
      return [3, 1, 1, 1, 1, 1, 1, 1, 3].every((count, rank) => h.waited[start + rank] === count);
    },
  },
  {
    id: "suuankou",
    name: "Suuankou",
    rule: "J-110, J-112, J-123",
    closedOnly: true,
    applies: (h) => concealedSets(h) === 4,
    double: (h) => (h.reading as { wait?: string }).wait === "tanki",
  },
  { id: "ryuuiisou", name: "Ryuuiisou", rule: "J-110", closedOnly: false, applies: every((index) => GREEN.has(index)) },
  { id: "suukantsu", name: "Suukantsu", rule: "J-110", closedOnly: false, applies: (h) => quads(h) === 4 },
  { id: "chinroutou", name: "Chinroutou", rule: "J-110", closedOnly: false, applies: every(isTerminal) },
  { id: "tsuuiisou", name: "Tsuuiisou", rule: "J-110", closedOnly: false, applies: every(isHonour) },
  { id: "daisangen", name: "Daisangen", rule: "J-110", closedOnly: false, applies: (h) => setsOf(h, isDragon) === 3 },
  {
    id: "shousuushii",
    name: "Shousuushii",
    rule: "J-110",
    closedOnly: false,
    applies: (h) => standard(h) && setsOf(h, isWind) === 3 && isWind(h.pairs[0]!),
  },
  { id: "daisuushii", name: "Daisuushii", rule: "J-110, J-112", closedOnly: false, applies: (h) => setsOf(h, isWind) === 4, double: () => true },
];

/** The yaku that apply to a reading, after replacements, with their han (J-100-J-102). */
export function yakuOf(hand: HandFacts): { id: string; name: string; han: number; rule: string }[] {
  const found = YAKU.filter((yaku) => (hand.closed || yaku.open !== null) && yaku.applies(hand));
  const replaced = new Set(found.flatMap((yaku) => yaku.replaces ?? []));
  return found
    .filter((yaku) => !replaced.has(yaku.id))
    .map((yaku) => ({ id: yaku.id, name: yaku.name, han: hand.closed ? yaku.closed : yaku.open!, rule: yaku.rule }));
}

/**
 * The yakuman of a reading, each with its multiple (2 for a double form when
 * the table plays them, J-112, H-6). Without stacking (J-111 minority, H-6)
 * only the largest one counts.
 */
export function yakumanOf(hand: HandFacts): { id: string; name: string; times: number; rule: string }[] {
  const found = YAKUMAN.filter((yakuman) => (hand.closed || !yakuman.closedOnly) && yakuman.applies(hand)).map((yakuman) => ({
    id: yakuman.id,
    name: yakuman.name,
    times: hand.rules.doubleYakuman && yakuman.double?.(hand) === true ? 2 : 1,
    rule: yakuman.rule,
  }));
  if (hand.rules.stacking || found.length <= 1) return found;
  const best = found.reduce((a, b) => (b.times > a.times ? b : a));
  return [best];
}
