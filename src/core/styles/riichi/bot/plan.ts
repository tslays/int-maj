/**
 * The Riichi bot's hand planner: what a hand is worth to one seat, in
 * expected points, from its own view only.
 *
 * A Riichi hand needs a yaku to win at all (J-052) and is paid by han and fu
 * (J-120-J-132), so the planner prices *lines of play*, each a shape with the
 * yaku it brings:
 *
 *   - plain: any four groups and a pair; closed it is a riichi hand, open it
 *     needs a value set (yakuhai: a dragon, the seat or round wind), held or
 *     still to come from a pair of them
 *   - tanyao: simples only (closed, or open where the table plays open tanyao)
 *   - honitsu / chinitsu: the seat's main suit with honours, or alone
 *   - toitoi: four sets of three
 *   - chiitoitsu: seven pairs, closed only
 *   - kokushi musou: the thirteen orphans, closed only
 *
 * Each line is measured with the kernel's shanten (tiles still to change)
 * restricted to that line and its acceptance (unseen tiles that bring it
 * nearer). The chance of finishing in the seat's draws left, times what the
 * line's han pay with the dora it keeps, is the line's value. The hand's
 * value is its best line plus a share of the next, so the bot keeps a second
 * way open as a careful player does.
 *
 * Once a hand is ready (tenpai) it is priced exactly: each winning tile is
 * scored with the engine's own scorer (`scoreHand`), by ron and by tsumo,
 * so a ready hand with no yaku, a furiten wait or a cheap wait is seen for
 * what it is. The han figures of the lines restate the rules for planning
 * only; `score.ts` stays the one place a real hand is scored.
 */

import { ANY_SETS, acceptance, acceptedTiles, shanten, wondersShanten, type Counts, type ShapeRules } from "../../../kernel/game/bot-kit.ts";
import type { MeldState, Seat } from "../../../kernel/game/state.ts";
import { isRedFiveKey } from "../../../kernel/tiles.ts";
import type { RiichiRules } from "../options.ts";
import { basePoints, payments, scoreHand } from "../score.ts";
import { waitsFor } from "../shape.ts";
import { isDragon, isHonour, isSimple, keyOf, kindOf, suitOf } from "../tiles.ts";
import type { WinSituation } from "../yaku.ts";
import type { Stakes } from "./placement.ts";

/** The table as the seat sees it. */
export interface PlanTable {
  readonly rules: RiichiRules;
  readonly dealer: boolean;
  /** Kind index of the seat wind and the round wind (27-30). */
  readonly seatWind: number;
  readonly roundWind: number;
  /** The dora indicators face up. */
  readonly doraIndicators: readonly string[];
  /** How many han each kind is worth as dora (a kind two indicators point at counts twice). */
  readonly doraOf: readonly number[];
  /** Copies of each kind the seat has not seen. */
  readonly unseen: Counts;
  /** All unseen tiles: the pool a draw comes from. */
  readonly pool: number;
  /** Draws the seat can still expect. */
  readonly draws: number;
  /** What any win adds besides the hand: the deposits on the table and the honba (J-083, J-085). */
  readonly bonus: number;
  /** The seat could still declare riichi on a ready closed hand (J-041). */
  readonly riichiOk: boolean;
  /** Per own draw, the chance the hand ends first: another player wins, more so against a riichi. */
  readonly hazard: number;
  /**
   * At all last: what a win and a riichi deposit are worth to the seat's
   * final place (bot/placement.ts), instead of their points and the bonus.
   * Absent in every other hand.
   */
  readonly stakes?: Stakes;
}

/** The seat's hand as the planner reads it. */
export interface PlanHand {
  /** Concealed tiles by kind. */
  readonly concealed: Counts;
  /** Red fives among the concealed tiles. */
  readonly red: number;
  readonly melds: readonly MeldState[];
}

/** How a level and temperament weigh the lines. */
export interface PlanTune {
  /** Only the plain and seven-pairs lines: a beginner playing for speed and dora. */
  readonly simple: boolean;
  /** How much nearer a call brings an open line per draw (`CALL_REACH` when absent). */
  readonly callReach?: number;
  readonly yakuReach?: number;
}

export interface Line {
  readonly id: string;
  readonly han: number;
  /**
   * Han the finished line is sure of as the hand stands, for a hint to show:
   * its yaku (a closed plain hand's riichi), the value sets held and the dora
   * it keeps; no ura dora, no chance of a value pair turning into a set. 13
   * for the thirteen orphans (a yakuman).
   */
  readonly sure: number;
  readonly shanten: number;
  readonly chance: number;
  /** Expected points. */
  readonly value: number;
  /** The unseen tiles that bring the line nearer, by key, with their copies (only when asked: `linesOf(..., true)`). */
  readonly helpful?: readonly { readonly key: string; readonly left: number }[];
}

/** What a closed hand adds on average beyond its riichi: menzen tsumo, ura dora and ippatsu now and then. */
const RIICHI_EXTRAS = 0.6;
/** A ron is about this much likelier than a tsumo for a ready seat, per go-round: three players discard. */
const RON_WEIGHT_DAMA = 1.3;
/** After a riichi the others defend, so fewer rons come. */
const RON_WEIGHT_RIICHI = 0.9;
/** The share of a second line added to the best: a way kept open is worth a little, not a second hand. */
const SECOND_LINE = 0.1;
/** Ura dora, ippatsu and tsumo lift a riichi hand above what it shows. */
const RIICHI_LIFT = 1.15;

const PUNGS: ShapeRules = { chows: false, pungs: true };

/** Han a set of this kind is worth as yakuhai: a dragon, the seat wind, the round wind (a double wind twice). */
export function valueTimes(index: number, table: Pick<PlanTable, "seatWind" | "roundWind">): number {
  if (!isHonour(index)) return 0;
  return (isDragon(index) ? 1 : 0) + (index === table.seatWind ? 1 : 0) + (index === table.roundWind ? 1 : 0);
}

const isOpen = (melds: readonly MeldState[]): boolean => melds.some((meld) => meld.exposed);

/** Steps from ready for seven different pairs (-1 complete). */
export function pairsShanten(counts: Counts): number {
  let pairs = 0;
  let kinds = 0;
  for (const count of counts) {
    if (count >= 2) pairs += 1;
    if (count >= 1) kinds += 1;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

/** The plainest measure: four groups and a pair, seven pairs, or the orphans (the engine's three readings). */
export function handShanten(counts: Counts, melds: readonly MeldState[]): number {
  const need = 4 - melds.length;
  const plain = shanten(counts, need);
  if (melds.length > 0) return plain;
  return Math.min(plain, pairsShanten(counts), wondersShanten(counts));
}

/** Points paid for a win of `han` (a fraction mixes the two neighbours) at `fu`, plus the table's bonus. */
export function pointsFor(han: number, fu: number, table: PlanTable): number {
  if (han <= 0) return 0;
  const pay = (whole: number): number => {
    if (whole <= 0) return 0;
    return payments(basePoints(whole, fu, 0, table.rules).base, table.dealer).ron;
  };
  const low = Math.floor(han);
  const part = han - low;
  return ronWorth((1 - part) * pay(low) + part * pay(low + 1), table);
}

/** What a ron paying `paid` is worth to the seat: the payment and the bonus, or at all last its stakes. */
function ronWorth(paid: number, table: PlanTable, exact = false): number {
  return table.stakes === undefined ? paid + table.bonus : table.stakes.ron(paid, undefined, exact);
}

/** What a riichi deposit costs the seat. */
export function depositCost(table: PlanTable): number {
  return table.stakes?.deposit ?? 1000;
}

/** Dora han among the concealed tiles `keep` allows and every meld. */
function doraHan(hand: PlanHand, table: PlanTable, keep?: (index: number) => boolean): number {
  let han = 0;
  for (let index = 0; index < hand.concealed.length; index++) {
    if (keep === undefined || keep(index)) han += hand.concealed[index]! * table.doraOf[index]!;
  }
  const fivesKept = keep === undefined || [4, 13, 22].some((index) => keep(index) && hand.concealed[index]! > 0);
  if (fivesKept) han += hand.red;
  for (const meld of hand.melds) {
    for (const key of meld.tiles) han += table.doraOf[kindOf(key)]! + (isRedFiveKey(key) ? 1 : 0);
  }
  return han;
}

/** Yakuhai held: value sets in the melds and among the concealed tiles. */
function valueSets(hand: PlanHand, table: PlanTable): number {
  let han = 0;
  for (const meld of hand.melds) if (meld.kind !== "chow") han += valueTimes(kindOf(meld.tiles[0]!), table);
  for (let index = 27; index < 34; index++) if (hand.concealed[index]! >= 3) han += valueTimes(index, table);
  return han;
}

/**
 * The chance a pair of value honours still becomes a set: a pon or a draw of
 * a live copy; a hand that stays closed (for riichi) has the draw alone.
 */
function pairChance(index: number, table: PlanTable, drawOnly: boolean): number {
  const live = table.unseen[index]!;
  if (drawOnly) return live >= 2 ? 0.25 : live === 1 ? 0.13 : 0;
  return live >= 2 ? 0.55 : live === 1 ? 0.3 : 0;
}

/**
 * Value pairs held: their expected han, and the chance at least one becomes a
 * set (a yaku for an open hand). A hand's only pair is most likely its head,
 * so it counts for less.
 */
function valuePairs(hand: PlanHand, table: PlanTable, drawOnly = false): { han: number; chance: number } {
  let han = 0;
  let none = 1;
  let pairs = 0;
  for (const count of hand.concealed) if (count === 2) pairs += 1;
  const head = pairs <= 1 ? 0.4 : 1;
  for (let index = 27; index < 34; index++) {
    if (hand.concealed[index] !== 2) continue;
    const times = valueTimes(index, table);
    if (times === 0) continue;
    const chance = pairChance(index, table, drawOnly) * head;
    han += chance * times;
    none *= 1 - chance;
  }
  return { han, chance: 1 - none };
}

interface LineSpec {
  readonly id: string;
  readonly measure: (counts: Counts) => number;
  readonly keep?: (index: number) => boolean;
  /** Han once the line is finished (with its yaku). */
  readonly han: number;
  /** Han the finished line is sure of as the hand stands (`Line.sure`). */
  readonly sure: number;
  /** The chance the finished line has a yaku at all (an open hand waiting on a value pair). */
  readonly yaku: number;
  readonly fu: number;
  /** Calls may bring it nearer (an open line); a closed-only line advances by draws alone. */
  readonly open: boolean;
  /** For a hand still closed: the han the line has if it calls its way there (no riichi, open han); absent when it cannot. */
  readonly openHan?: number;
  /** A limit hand: its points, not han. */
  readonly points?: number;
  /** Its yaku is not in hand yet (all simples, a value pair still to become a set): calls towards it are a gamble. */
  readonly unsure?: boolean;
}

/** The seat's main suit and how many of its tiles (melds included) are in it. */
function mainSuit(hand: PlanHand): { suit: number; tiles: number; honours: number } {
  const bySuit = [0, 0, 0];
  let honours = 0;
  for (let index = 0; index < 34; index++) {
    if (index < 27) bySuit[suitOf(index)]! += hand.concealed[index]!;
    else honours += hand.concealed[index]!;
  }
  for (const meld of hand.melds) {
    const first = kindOf(meld.tiles[0]!);
    if (first < 27) bySuit[suitOf(first)]! += 3;
    else honours += 3;
  }
  const suit = bySuit.indexOf(Math.max(...bySuit));
  return { suit, tiles: bySuit[suit]!, honours };
}

/** The lines this hand can still play for. */
function specs(hand: PlanHand, table: PlanTable, tune: PlanTune): LineSpec[] {
  const need = 4 - hand.melds.length;
  const open = isOpen(hand.melds);
  const closedHan = open ? 0 : table.riichiOk ? 1 + RIICHI_EXTRAS : 0.4;
  const held = valueSets(hand, table);
  const pairs = valuePairs(hand, table);
  // A hand that stays closed can only draw its value pair's third tile.
  const closedPairs = open ? pairs : valuePairs(hand, table, true);
  const out: LineSpec[] = [];
  const plain = (counts: Counts): number => shanten(counts, need);

  // Plain: closed, a riichi hand (or tsumo only when riichi is out of reach); open, it needs yakuhai.
  if (!open) {
    const dora = doraHan(hand, table);
    out.push({
      id: "plain",
      measure: plain,
      han: closedHan + held + closedPairs.han + dora,
      sure: 1 + held + dora,
      yaku: 1,
      fu: 35,
      open: held > 0,
      ...(held > 0 ? { openHan: held + pairs.han + dora } : {}),
    });
  } else if (held > 0) {
    out.push({ id: "plain", measure: plain, han: held + pairs.han + doraHan(hand, table), sure: held + doraHan(hand, table), yaku: 1, fu: 30, open: true });
  } else if (pairs.chance > 0) {
    out.push({ id: "plain", measure: plain, han: 1 + doraHan(hand, table), sure: 1 + doraHan(hand, table), yaku: pairs.chance, fu: 30, open: true, unsure: true });
  }
  if (hand.melds.length === 0) {
    out.push({ id: "chiitoitsu", measure: pairsShanten, han: 2 + closedHan + doraHan(hand, table), sure: 2 + doraHan(hand, table), yaku: 1, fu: 25, open: false });
    const orphans = wondersShanten(hand.concealed);
    if (orphans <= 4) {
      out.push({ id: "kokushi", measure: wondersShanten, han: 13, sure: 13, yaku: 1, fu: 0, open: false, points: ronWorth(payments(8000, table.dealer).ron, table) });
    }
  }
  if (tune.simple) return out;

  const meldsAll = (test: (index: number) => boolean): boolean =>
    hand.melds.every((meld) => meld.tiles.every((key) => test(kindOf(key))));
  if ((!open || table.rules.openTanyao) && meldsAll(isSimple)) {
    out.push({
      id: "tanyao",
      measure: (counts) => shanten(counts, need, ANY_SETS, isSimple),
      keep: isSimple,
      han: 1 + closedHan + (open ? 0 : 0.3) + doraHan(hand, table, isSimple),
      sure: 1 + doraHan(hand, table, isSimple),
      yaku: 1,
      fu: open ? 30 : 35,
      open: open || table.rules.openTanyao,
      unsure: true,
      ...(table.rules.openTanyao ? { openHan: 1 + doraHan(hand, table, isSimple) } : {}),
    });
  }
  const main = mainSuit(hand);
  const inSuit = (index: number): boolean => index < 27 && suitOf(index) === main.suit;
  const withHonours = (index: number): boolean => inSuit(index) || isHonour(index);
  if (main.tiles + main.honours >= 8 && meldsAll(withHonours)) {
    out.push({
      id: "honitsu",
      measure: (counts) => shanten(counts, need, ANY_SETS, withHonours),
      keep: withHonours,
      han: (open ? 2 : 3) + closedHan + held + closedPairs.han + doraHan(hand, table, withHonours),
      sure: (open ? 2 : 3) + held + doraHan(hand, table, withHonours),
      yaku: 1,
      fu: 30,
      open: true,
      openHan: 2 + held + pairs.han + doraHan(hand, table, withHonours),
    });
  }
  if (main.tiles >= 9 && meldsAll(inSuit)) {
    out.push({
      id: "chinitsu",
      measure: (counts) => shanten(counts, need, ANY_SETS, inSuit),
      keep: inSuit,
      han: (open ? 5 : 6) + closedHan + doraHan(hand, table, inSuit),
      sure: (open ? 5 : 6) + doraHan(hand, table, inSuit),
      yaku: 1,
      fu: 30,
      open: true,
      openHan: 5 + doraHan(hand, table, inSuit),
    });
  }
  if (hand.melds.every((meld) => meld.kind !== "chow")) {
    let pairsHeld = hand.melds.length;
    for (const count of hand.concealed) if (count >= 2) pairsHeld += 1;
    if (pairsHeld >= 3) {
      let valuePairHan = 0;
      for (let index = 27; index < 34; index++) if (hand.concealed[index] === 2) valuePairHan += 0.7 * valueTimes(index, table);
      out.push({
        id: "toitoi",
        measure: (counts) => shanten(counts, need, PUNGS),
        han: 2 + (open ? 0 : 1.5) + held + valuePairHan + doraHan(hand, table),
        sure: 2 + held + doraHan(hand, table),
        yaku: 1,
        fu: 40,
        open: true,
        openHan: 2 + held + valuePairHan + doraHan(hand, table),
      });
    }
  }
  return out;
}

/**
 * Tiles a hand usually accepts at each distance from ready (0: the winning
 * tiles of a ready hand): the scale for the steps after the next one, which
 * the hand's present acceptance cannot tell.
 */
const TYPICAL = [6, 18, 28, 34, 38, 40, 42, 44, 46, 48, 50, 52, 54, 56];
/** What `acceptance` usually counts at each distance: the yardstick for a hand's own shape. */
const USUAL_ACCEPTANCE = [6, 22, 40, 55, 65, 72, 76, 78, 80, 82, 84, 86, 88, 90];
/** Per own draw, the chance the hand ends without the seat: another player wins or the wall runs out first. */
export const HAZARD = 0.04;
/** A call can bring an open line one step nearer off any other player's discard. */
const CALL_REACH = 0.9;
/** The last step: a ron off three players' discards, as well as the seat's own draw. */
const RON_REACH = 0.9;

/**
 * The chance a hand `distance` steps from ready, with `accepted` unseen tiles
 * that bring it one step nearer now, is finished in `draws` draws: a race of
 * steps, each a draw that helps, while the hand may end any draw (`hazard`).
 */
export function finishChance(distance: number, accepted: number, open: boolean, pool: number, draws: number, hazard: number, ron = true, callReach = CALL_REACH): number {
  if (distance < -0.5) return 1;
  if (pool <= 0 || accepted <= 0 || draws <= 0) return 0;
  const steps = distance + 1;
  const shape = Math.max(0.15, Math.min(2.5, accepted / USUAL_ACCEPTANCE[Math.min(distance, USUAL_ACCEPTANCE.length - 1)]!));
  const chances: number[] = [];
  for (let step = 0; step < steps; step++) {
    const left = distance - step;
    // A ready hand's own winning tiles are known. A hand further away takes its next step as fast
    // as its acceptance against the usual allows, and the steps after it at the usual pace.
    const usual = TYPICAL[Math.min(left, TYPICAL.length - 1)]!;
    const tiles = distance === 0 ? accepted : step === 0 ? usual * shape : usual;
    const reach = left === 0 ? (ron ? 1 + RON_REACH : 1) : open ? 1 + callReach : 1;
    chances.push(Math.min(0.9, (tiles / pool) * reach));
  }
  // Probability of having made each number of steps, the hand still alive.
  let at = new Array<number>(steps + 1).fill(0);
  at[0] = 1;
  let done = 0;
  for (let draw = 0; draw < draws; draw++) {
    const next = new Array<number>(steps + 1).fill(0);
    for (let made = 0; made < steps; made++) {
      const mass = at[made]! * (1 - hazard);
      if (mass === 0) continue;
      const p = chances[made]!;
      next[made + 1]! += mass * p;
      next[made]! += mass * (1 - p);
    }
    done += next[steps]!;
    next[steps] = 0;
    at = next;
  }
  return done;
}

/** Every line the hand can play for, priced; with `withTiles`, each names the tiles that bring it nearer (for Hints). */
export function linesOf(hand: PlanHand, table: PlanTable, tune: PlanTune, withTiles = false): Line[] {
  const counts = new Int8Array(hand.concealed) as Counts;
  const lines: Line[] = [];
  for (const spec of specs(hand, table, tune)) {
    const distance = spec.measure(counts);
    const accepted = distance < 0 ? 0 : acceptance(counts, table.unseen, spec.measure, spec.keep);
    const price = (han: number, open: boolean): number => {
      const reach = spec.unsure === true ? tune.callReach : (tune.yakuReach ?? tune.callReach);
      const chance = distance < 0 ? 1 : finishChance(distance, accepted, open, table.pool, table.draws, table.hazard, true, reach);
      return chance * spec.yaku * (spec.points ?? pointsFor(han, spec.fu, table));
    };
    // A closed hand may stay closed (and declare riichi) or call its way there with the open han.
    let value = price(spec.han, spec.open && isOpen(hand.melds));
    if (spec.open && !isOpen(hand.melds) && spec.openHan !== undefined) value = Math.max(value, price(spec.openHan, true));
    const chance = distance < 0 ? 1 : finishChance(distance, accepted, false, table.pool, table.draws, table.hazard);
    const helpful =
      withTiles && distance >= 0
        ? acceptedTiles(counts, table.unseen, spec.measure, spec.keep).map((tile) => ({ key: keyOf(tile.index), left: tile.left }))
        : undefined;
    lines.push({ id: spec.id, han: spec.han, sure: spec.sure, shanten: distance, chance, value, ...(helpful === undefined ? {} : { helpful }) });
  }
  return lines;
}

// A ready hand, priced exactly ------------------------------------------------

/** A ready hand's worth: the chance it wins before the wall runs out, and what a win pays on average. */
export interface Ready {
  readonly value: number;
  readonly chance: number;
  /** Average points of a win, the table's bonus included. */
  readonly points: number;
  /** Unseen copies of the tiles it can win on. */
  readonly live: number;
  /** Winning tiles, by kind. */
  readonly waits: readonly number[];
}

/** The situation of a win still to come: only riichi is known (as the waits panel scores it). */
function previewSituation(table: PlanTable, selfDrawn: boolean, riichi: 0 | 1 | 2): WinSituation {
  return {
    selfDrawn,
    riichi,
    ippatsu: false,
    chankan: false,
    rinshan: false,
    haitei: false,
    houtei: false,
    tenhou: false,
    chiihou: false,
    renhou: false,
    seatWind: table.seatWind,
    roundWind: table.roundWind,
  };
}

/**
 * At all last (`table.stakes`), what taking a ron on `tile` off `payer` is
 * worth to the seat now; null when it is no win (no yaku).
 */
export function ronWorthNow(keys: readonly string[], melds: readonly MeldState[], table: PlanTable, riichi: 0 | 1 | 2, tile: string, payer: Seat): number | null {
  if (table.stakes === undefined) return null;
  const score = scoreHand({
    concealed: [...keys, tile],
    melds,
    winningTile: tile,
    dealer: table.dealer,
    doraIndicators: table.doraIndicators,
    uraIndicators: [],
    rules: table.rules,
    situation: previewSituation(table, false, riichi),
  });
  return score === null ? null : table.stakes.ron(score.ron * (riichi > 0 ? RIICHI_LIFT : 1), payer, riichi === 0);
}

/**
 * The 13 concealed tiles `keys` with `melds`, priced as a ready hand: each
 * winning tile scored by tsumo and by ron (`riichi` 0 for a hand that stays
 * quiet, 1 or 2 for one that is or will be in riichi); a ron the seat is
 * furiten for (`thrown` holds its own discards) or one with no yaku does not
 * count. Null when the hand is not ready.
 */
export function readyValue(
  keys: readonly string[],
  melds: readonly MeldState[],
  table: PlanTable,
  riichi: 0 | 1 | 2,
  thrown: ReadonlySet<number>,
): Ready | null {
  const waits = waitsFor(keys, melds);
  if (waits.length === 0) return null;
  const furiten = waits.some((wait) => thrown.has(wait));
  const ronWeight = riichi > 0 ? RON_WEIGHT_RIICHI : RON_WEIGHT_DAMA;
  // Ura dora, ippatsu and tsumo lift a riichi hand above what it shows.
  const lift = riichi > 0 ? RIICHI_LIFT : 1;
  let weight = 0;
  let paid = 0;
  let live = 0;
  for (const wait of waits) {
    const left = table.unseen[wait]!;
    if (left <= 0) continue;
    const tile = keyOf(wait);
    const input = {
      concealed: [...keys, tile],
      melds,
      winningTile: tile,
      dealer: table.dealer,
      doraIndicators: table.doraIndicators,
      uraIndicators: [],
      rules: table.rules,
    };
    const tsumo = scoreHand({ ...input, situation: previewSituation(table, true, riichi) });
    const ron = furiten ? null : scoreHand({ ...input, situation: previewSituation(table, false, riichi) });
    if (tsumo !== null) {
      const dealerPays = tsumo.tsumo.dealer * lift;
      const otherPays = tsumo.tsumo.other * lift;
      const each =
        table.stakes === undefined
          ? (table.dealer ? otherPays * 3 : dealerPays + otherPays * 2) + table.bonus
          : table.stakes.tsumo(dealerPays, otherPays, riichi === 0);
      weight += left;
      paid += left * each;
    }
    if (ron !== null) {
      weight += left * ronWeight;
      paid += left * ronWeight * ronWorth(ron.ron * lift, table, riichi === 0);
    }
    live += left;
  }
  if (weight === 0) return { value: 0, chance: 0, points: 0, live, waits };
  const chance = finishChance(0, weight, false, table.pool, table.draws, table.hazard, false);
  const points = paid / weight;
  return { value: chance * points, chance, points, live, waits };
}

/**
 * The hand's value in expected points: a ready hand priced exactly (as a
 * riichi when it may still declare one, or as it is when it may stay quiet,
 * whichever is worth more), plus a share of a line that could still grow; a
 * hand not yet ready, its best line and a share of the next.
 */
export function handValue(
  keys: readonly string[],
  melds: readonly MeldState[],
  table: PlanTable,
  tune: PlanTune,
  options: { readonly thrown: ReadonlySet<number>; readonly inRiichi: 0 | 1 | 2 },
): number {
  const hand = planHandOf(keys, melds);
  const lines = linesOf(hand, table, tune);
  const tenpai = waitsFor(keys, melds).length > 0;
  if (tenpai) {
    const closed = !isOpen(melds);
    const quiet = readyValue(keys, melds, table, options.inRiichi, options.thrown);
    let best = quiet?.value ?? 0;
    if (options.inRiichi === 0 && closed && table.riichiOk) {
      const declared = readyValue(keys, melds, table, 1, options.thrown);
      if (declared !== null) best = Math.max(best, declared.value - (1 - declared.chance) * depositCost(table));
    }
    const growth = lines.filter((line) => line.shanten >= 1).reduce((most, line) => Math.max(most, line.value), 0);
    return best + SECOND_LINE * growth + drawValue(0, 0, false, table);
  }
  const values = lines.map((line) => line.value).sort((a, b) => b - a);
  const counts = new Int8Array(hand.concealed) as Counts;
  const near = (c: Counts): number => handShanten(c, melds);
  const distance = near(counts);
  const ready = drawValue(distance, acceptance(counts, table.unseen, near), isOpen(melds), table);
  return (values[0] ?? 0) + SECOND_LINE * (values[1] ?? 0) + ready;
}

/**
 * The chance a hand `distance` steps from ready (with `accepted` tiles that
 * help now) is ready by the time the wall runs out, at the usual pace.
 */
export function readyChance(distance: number, accepted: number, open: boolean, pool: number, draws: number): number {
  if (distance <= 0) return 1;
  if (pool <= 0 || accepted <= 0 || draws <= 0) return 0;
  const shape = Math.max(0.15, Math.min(2.5, accepted / USUAL_ACCEPTANCE[Math.min(distance, USUAL_ACCEPTANCE.length - 1)]!));
  const chances: number[] = [];
  for (let left = distance; left >= 1; left--) {
    const usual = TYPICAL[Math.min(left, TYPICAL.length - 1)]!;
    chances.push(Math.min(0.9, ((left === distance ? usual * shape : usual) / pool) * (open ? 1 + CALL_REACH : 1)));
  }
  let at = new Array<number>(distance + 1).fill(0);
  at[0] = 1;
  for (let draw = 0; draw < draws; draw++) {
    const next = [...at];
    for (let made = distance - 1; made >= 0; made--) {
      const moved = at[made]! * chances[made]!;
      next[made]! -= moved;
      next[made + 1]! += moved;
    }
    at = next;
  }
  return at[distance]!;
}

/**
 * At an exhaustive draw a ready hand is paid by the others and a hand not
 * ready pays (J-081): being ready by then is worth about this much.
 */
const READY_AT_DRAW = 1500;

/** What reaching the exhaustive draw ready is worth now: the payment, the chance of being ready, the chance nobody wins first. */
function drawValue(distance: number, accepted: number, open: boolean, table: PlanTable): number {
  const survive = (1 - table.hazard) ** table.draws;
  return READY_AT_DRAW * survive * readyChance(distance, accepted, open, table.pool, table.draws);
}

/** Counts and red fives of tile keys. */
export function planHandOf(keys: readonly string[], melds: readonly MeldState[]): PlanHand {
  const concealed = new Int8Array(34) as Counts;
  let red = 0;
  for (const key of keys) {
    concealed[kindOf(key)]! += 1;
    if (isRedFiveKey(key)) red += 1;
  }
  return { concealed, red, melds };
}
