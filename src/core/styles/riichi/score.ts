/**
 * Riichi scoring (rules/riichi/RULES.md Part II): fu, han, the limits and
 * what each player pays.
 *
 *   - fu (J-120-J-122): 20 for winning, +10 a closed ron, +2 a tsumo (not
 *     with pinfu), +2 an edge, middle or pair wait, the groups and the pair by
 *     the tables; an open hand with no other fu is 30; rounded up to 10;
 *     chiitoitsu 25; pinfu 20 by tsumo and 30 by ron
 *   - han: the yaku, and when there is one, dora, red fives and (for a
 *     riichi winner) ura dora (J-060, J-061)
 *   - base (J-130, J-131): fu x 2^(han + 2) up to 2,000; mangan 5 han,
 *     haneman 6-7, baiman 8-10, sanbaiman 11-12, yakuman 13+ (counted,
 *     H-6) or a real one, 8,000 each; kiriage (H-4) makes 1,920 a mangan
 *   - payments (J-132), each rounded up to 100: the dealer 6 x base by ron,
 *     2 x base from each by tsumo; a non-dealer 4 x base by ron, by tsumo
 *     2 x base from the dealer and 1 x base from the others
 *
 * The reading that pays most is scored (J-056). Pure: it reads only its input.
 */

import type { MeldState } from "../../kernel/game/state.ts";
import type { RiichiRules } from "./options.ts";
import { readingsOf, type Reading } from "./shape.ts";
import { countDora, countRed, isDragon, isOrphan, kindCounts, kindOf } from "./tiles.ts";
import { YAKU, yakuOf, yakumanOf, type HandFacts, type WinSituation } from "./yaku.ts";

export interface WinInput {
  /** Concealed tiles, the winning tile among them. */
  readonly concealed: readonly string[];
  readonly melds: readonly MeldState[];
  readonly winningTile: string;
  readonly situation: WinSituation;
  readonly dealer: boolean;
  /** Dora indicators face up (J-060). */
  readonly doraIndicators: readonly string[];
  /** Ura indicators beneath them; counted only for a riichi winner. */
  readonly uraIndicators: readonly string[];
  readonly rules: RiichiRules;
}

export interface ScoredYaku {
  readonly id: string;
  readonly name: string;
  /** Han of a yaku; for a yakuman, its multiple (1, or 2 for a double form). */
  readonly han: number;
  readonly rule: string;
}

export type LimitName = "mangan" | "haneman" | "baiman" | "sanbaiman" | "counted yakuman" | "yakuman";

export interface RiichiScore {
  /** The yaku scored, or the yakuman when the hand is one. */
  readonly yaku: readonly ScoredYaku[];
  /** The yakuman multiple (0: no yakuman; a counted yakuman is not one). */
  readonly yakuman: number;
  /** Han in all, dora included; 0 for a yakuman. */
  readonly han: number;
  readonly fu: number;
  readonly dora: number;
  readonly red: number;
  readonly ura: number;
  readonly limit: LimitName | null;
  /** Basic points (J-130): what the payments are multiples of. */
  readonly base: number;
  /** What the discarder pays on a ron. */
  readonly ron: number;
  /** On a tsumo, what the dealer pays (a non-dealer's win) and what each other player pays. */
  readonly tsumo: { readonly dealer: number; readonly other: number };
  readonly reading: Reading;
}

/** Up to the next 100 (J-132). */
export const roundUp = (points: number): number => Math.ceil(points / 100) * 100;

/** The pinfu test of the catalogue, for fu (J-121). */
const PINFU = YAKU.find((yaku) => yaku.id === "pinfu")!;

/** J-120-J-122: the fu of one reading. */
export function fuOf(hand: HandFacts): number {
  const reading = hand.reading;
  if (reading.kind === "pairs") return 25;
  if (reading.kind === "orphans") return 0;
  const { selfDrawn, seatWind, roundWind } = hand.situation;
  if (hand.closed && PINFU.applies(hand)) return selfDrawn ? 20 : 30;
  let fu = 20;
  if (hand.closed && !selfDrawn) fu += 10;
  if (selfDrawn) fu += 2;
  if (reading.wait === "kanchan" || reading.wait === "penchan" || reading.wait === "tanki") fu += 2;
  for (const group of reading.groups) {
    if (group.kind === "sequence") continue;
    const unit = isOrphan(group.first) ? 4 : 2;
    fu += unit * (group.concealed ? 2 : 1) * (group.kind === "quad" ? 4 : 1);
  }
  const pair = reading.pair;
  const seat = pair === seatWind;
  const round = pair === roundWind;
  if (seat && round) fu += hand.rules.doubleWindPairFu;
  else if (isDragon(pair) || seat || round) fu += 2;
  if (!hand.closed && fu === 20) return 30;
  return Math.ceil(fu / 10) * 10;
}

/** J-130, J-131: basic points and the limit's name. */
export function basePoints(han: number, fu: number, yakuman: number, rules: RiichiRules): { base: number; limit: LimitName | null } {
  if (yakuman > 0) return { base: 8000 * yakuman, limit: "yakuman" };
  if (han >= 13 && rules.countedYakuman) return { base: 8000, limit: "counted yakuman" };
  if (han >= 11) return { base: 6000, limit: "sanbaiman" };
  if (han >= 8) return { base: 4000, limit: "baiman" };
  if (han >= 6) return { base: 3000, limit: "haneman" };
  if (han >= 5) return { base: 2000, limit: "mangan" };
  const base = fu * 2 ** (han + 2);
  if (base >= 2000 || (rules.kiriage && base === 1920)) return { base: 2000, limit: "mangan" };
  return { base, limit: null };
}

/** J-132: what the discarder pays on a ron, and each payer on a tsumo. */
export function payments(base: number, dealer: boolean): { ron: number; tsumo: { dealer: number; other: number } } {
  if (dealer) return { ron: roundUp(base * 6), tsumo: { dealer: 0, other: roundUp(base * 2) } };
  return { ron: roundUp(base * 4), tsumo: { dealer: roundUp(base * 2), other: roundUp(base) } };
}

/** The facts of one reading. */
function factsOf(input: WinInput, reading: Reading): HandFacts {
  const allKeys = [...input.concealed, ...input.melds.flatMap((meld) => meld.tiles)];
  const waited = kindCounts(input.concealed);
  waited[kindOf(input.winningTile)]! -= 1;
  return {
    reading,
    closed: input.melds.every((meld) => !meld.exposed),
    groups: reading.kind === "standard" ? reading.groups : [],
    pairs: reading.kind === "standard" ? [reading.pair] : reading.kind === "pairs" ? reading.pairs : [reading.pair],
    counts: kindCounts(allKeys),
    waited,
    win: kindOf(input.winningTile),
    situation: input.situation,
    rules: input.rules,
  };
}

/** Which score pays more: base, then han, then fu. */
function better(a: RiichiScore, b: RiichiScore | null): boolean {
  if (b === null) return true;
  if (a.base !== b.base) return a.base > b.base;
  if (a.han !== b.han) return a.han > b.han;
  return a.fu > b.fu;
}

/**
 * The score of a win, or null when the tiles make no valid hand or no
 * reading has a yaku (J-052). With several readings, the one that pays most
 * (J-056).
 */
export function scoreHand(input: WinInput): RiichiScore | null {
  const readings = readingsOf(input.concealed, input.melds, input.winningTile, !input.situation.selfDrawn);
  // J-102: a ryanpeikou is not read as chiitoitsu.
  const hasStandard = readings.some((reading) => reading.kind === "standard");
  const allKeys = [...input.concealed, ...input.melds.flatMap((meld) => meld.tiles)];
  const dora = countDora(allKeys, input.doraIndicators);
  const red = countRed(allKeys);
  const ura = input.situation.riichi > 0 ? countDora(allKeys, input.uraIndicators) : 0;
  let best: RiichiScore | null = null;
  for (const reading of readings) {
    if (reading.kind === "pairs" && hasStandard) continue;
    const hand = factsOf(input, reading);
    const yakuman = yakumanOf(hand);
    let score: RiichiScore;
    if (yakuman.length > 0) {
      const times = yakuman.reduce((sum, entry) => sum + entry.times, 0);
      const { base, limit } = basePoints(0, 0, times, input.rules);
      score = {
        yaku: yakuman.map((entry) => ({ id: entry.id, name: entry.name, han: entry.times, rule: entry.rule })),
        yakuman: times,
        han: 0,
        fu: fuOf(hand),
        dora: 0,
        red: 0,
        ura: 0,
        limit,
        base,
        ...payments(base, input.dealer),
        reading,
      };
    } else {
      const yaku = yakuOf(hand);
      if (yaku.length === 0) continue;
      const han = yaku.reduce((sum, entry) => sum + entry.han, 0) + dora + red + ura;
      const fu = fuOf(hand);
      const { base, limit } = basePoints(han, fu, 0, input.rules);
      score = { yaku, yakuman: 0, han, fu, dora, red, ura, limit, base, ...payments(base, input.dealer), reading };
    }
    if (better(score, best)) best = score;
  }
  // H-7, J-103: renhou as a mangan on its own, when that pays more.
  if (input.situation.renhou && input.rules.renhou === "mangan" && (best === null || best.base < 2000) && readings.length > 0) {
    best = {
      yaku: [{ id: "renhou", name: "Renhou", han: 5, rule: "J-103, H-7" }],
      yakuman: 0,
      han: 5,
      fu: 0,
      dora: 0,
      red: 0,
      ura: 0,
      limit: "mangan",
      base: 2000,
      ...payments(2000, input.dealer),
      reading: readings[0]!,
    };
  }
  return best;
}

/** The limit's words for the result ("double yakuman" for two, and so on). */
export function limitWords(score: Pick<RiichiScore, "limit" | "yakuman">): string | null {
  if (score.limit !== "yakuman") return score.limit;
  return ["yakuman", "double yakuman", "triple yakuman", "quadruple yakuman", "quintuple yakuman", "sextuple yakuman"][score.yakuman - 1] ?? `${score.yakuman}x yakuman`;
}
