/**
 * How dangerous a discard is to the Riichi bot, in expected points lost,
 * from public information only (the seat's own view).
 *
 * For each opponent:
 *
 *   - how likely it is ready (its threat): certain in riichi (J-040); by its
 *     calls and the turn for an open or quiet hand
 *   - which tiles it cannot win on by ron: its own discards, and once in
 *     riichi every tile let pass since (furiten, J-051), the *genbutsu*
 *   - how likely a tile is one of its winning tiles: the waits that tile
 *     could complete (two-sided, edge, closed, a pair or a single wait),
 *     each weighed by how many of the tiles it would hold are still unseen.
 *     A two-sided wait whose other tile it discarded is furiten, so a *suji*
 *     tile is safer; a wait built on tiles all in sight cannot exist, so a
 *     tile beside a *kabe* (four copies seen) is safer, and an honour with
 *     three copies seen is nearly safe. A one-suit display makes its suit
 *     dangerous and the others safe; an open all-simples display makes
 *     terminals and honours safer.
 *   - what feeding it costs: a riichi hand, a dealer's more, an open hand
 *     with the dora it shows.
 *
 * The scale is set so that, against a riichi with the tiles around unseen,
 * a middle tile no discard protects is about 12 % to deal in, the same tile
 * on both sides' suji about 3 %, a suji terminal under 2 % and an honour
 * with two copies seen about 1 %: the figures the riichi.wiki defence pages
 * report from real games.
 */

import type { Counts } from "../../../kernel/game/bot-kit.ts";
import type { MeldState, Seat } from "../../../kernel/game/state.ts";
import type { OpponentView } from "../../../kernel/game/view.ts";
import { isRedFiveKey } from "../../../kernel/tiles.ts";
import { isHonour, isOrphan, isSimple, kindOf, rankOf, suitOf } from "../tiles.ts";

/** One opponent as the defence reads it. */
export interface Threat {
  readonly seat: Seat;
  /** The chance it is ready: 1 in riichi. */
  readonly ready: number;
  readonly riichi: boolean;
  /** Expected points it wins off a discard. */
  readonly loss: number;
  /** Kinds it cannot win on by ron (furiten). */
  readonly safe: ReadonlySet<number>;
  /** The suit of a one-suit display (honours aside), or -1. */
  readonly flushSuit: number;
  /** Its calls are all simples: it plays open tanyao. */
  readonly simples: boolean;
}

/** Converts weighed wait shapes into a chance (1 - e^-k·w); see the module note for the scale. */
const SCALE = 0.0051;
const WEIGHT = { ryanmen: 1, kanchan: 0.45, penchan: 0.45, shanpon: 0.6, tanki: 0.35, honourShanpon: 1.2, honourTanki: 0.5 } as const;

/**
 * The chance `kind` completes a ready hand of `threat`'s, given the copies of
 * each kind the seat has not seen (`unseen`).
 */
export function waitChance(kind: number, threat: Threat, unseen: Counts): number {
  if (threat.safe.has(kind)) return 0;
  const live = (index: number): number => unseen[index] ?? 0;
  const safe = (index: number): boolean => threat.safe.has(index);
  let weight: number;
  if (isHonour(kind)) {
    const n = live(kind);
    weight = ((n * (n - 1)) / 2) * WEIGHT.honourShanpon + n * WEIGHT.honourTanki;
  } else {
    const rank = rankOf(kind);
    const at = (r: number): number => kind + (r - rank);
    const n = live(kind);
    weight = ((n * (n - 1)) / 2) * WEIGHT.shanpon + n * WEIGHT.tanki;
    // Two-sided: (r+1, r+2) waits r and r+3; (r-2, r-1) waits r-3 and r.
    if (rank <= 6 && !safe(at(rank + 3))) weight += live(at(rank + 1)) * live(at(rank + 2)) * WEIGHT.ryanmen;
    if (rank >= 4 && !safe(at(rank - 3))) {
      weight += live(at(rank - 1)) * live(at(rank - 2)) * WEIGHT.ryanmen;
    }
    // Closed wait: (r-1, r+1).
    if (rank >= 2 && rank <= 8) weight += live(at(rank - 1)) * live(at(rank + 1)) * WEIGHT.kanchan;
    // Edge waits: 1-2 waits on 3, 8-9 waits on 7.
    if (rank === 3) weight += live(at(1)) * live(at(2)) * WEIGHT.penchan;
    if (rank === 7) weight += live(at(8)) * live(at(9)) * WEIGHT.penchan;
    if (threat.flushSuit >= 0) weight *= suitOf(kind) === threat.flushSuit ? 2.2 : 0.25;
    if (threat.simples && isOrphan(kind)) weight *= 0.35;
  }
  if (isHonour(kind) && threat.simples) weight *= 0.2;
  return 1 - Math.exp(-SCALE * weight);
}

/** Expected points lost by throwing a tile of `kind` now. */
export function danger(kind: number, threats: readonly Threat[], unseen: Counts): number {
  let total = 0;
  for (const threat of threats) total += threat.ready * waitChance(kind, threat, unseen) * threat.loss;
  return total;
}

/** The suit every exposed meld is in (honours aside), when two or more show it. */
function flushSuitOf(melds: readonly MeldState[]): number {
  const shown = melds.filter((meld) => meld.exposed);
  if (shown.length < 2) return -1;
  const suits = new Set(shown.map((meld) => kindOf(meld.tiles[0]!)).filter((index) => !isHonour(index)).map(suitOf));
  return suits.size === 1 ? [...suits][0]! : -1;
}

/** The facts the defence needs of the table. */
export interface DefenceTable {
  readonly dealer: Seat;
  /** Dora han of each kind (`PlanTable.doraOf`). */
  readonly doraOf: readonly number[];
  /** Turns played so far: the longest pond. */
  readonly turn: number;
  readonly honba: number;
  /** Each seat in riichi, and where its riichi discard lies in its discards (null: unknown, it was called). */
  readonly riichi: Partial<Record<Seat, { readonly sideways: number | null }>>;
  /** Every seat's discards and melds, the viewer's too. */
  readonly ponds: Readonly<Record<Seat, readonly string[]>>;
  readonly calls: Readonly<Record<Seat, number>>;
}

/**
 * The tiles thrown since `seat` declared riichi, by anyone: it let them pass,
 * so it is furiten for them (J-051.3). A seat's discards carry no time, so a
 * discard counts as later only when its index is past the riichi's by more
 * than the calls that seat made (each call can put a seat one discard ahead).
 */
function passedSinceRiichi(seat: Seat, table: DefenceTable): number[] {
  const entry = table.riichi[seat];
  if (entry === undefined) return [];
  const own = table.ponds[seat]!;
  const at = entry.sideways ?? own.length;
  const out: number[] = [];
  for (const [other, pond] of Object.entries(table.ponds) as [Seat, readonly string[]][]) {
    if (other === seat) continue;
    pond.forEach((key, index) => {
      if (index >= at + 1 + (table.calls[other] ?? 0)) out.push(kindOf(key));
    });
  }
  return out;
}

/** How each opponent threatens the seat. */
export function threatsOf(opponents: readonly OpponentView[], table: DefenceTable): Threat[] {
  const late = Math.max(0, Math.min(1, (table.turn - 5) / 12));
  return opponents.map((opponent) => {
    const riichi = table.riichi[opponent.seat] !== undefined;
    const shown = opponent.melds.filter((meld) => meld.exposed);
    const dealer = opponent.seat === table.dealer;
    let ready: number;
    let loss: number;
    if (riichi) {
      ready = 1;
      loss = dealer ? 7400 : 5000;
    } else {
      const base = [0.02, 0.1, 0.3, 0.6, 0.9][Math.min(4, shown.length)]!;
      ready = base + (1 - base) * late * (shown.length > 0 ? 0.4 : 0.2);
      let dora = 0;
      for (const meld of opponent.melds) for (const key of meld.tiles) dora += table.doraOf[kindOf(key)]! + (isRedFiveKey(key) ? 1 : 0);
      loss = shown.length > 0 ? 2600 + 1600 * dora : 4000;
      if (dealer) loss *= 1.5;
      if (flushSuitOf(opponent.melds) >= 0) loss *= 1.8;
    }
    loss += 300 * table.honba;
    const safe = new Set<number>([...opponent.discards.map(kindOf), ...passedSinceRiichi(opponent.seat, table)]);
    const simples = shown.length >= 2 && shown.every((meld) => meld.tiles.every((key) => isSimple(kindOf(key))));
    return { seat: opponent.seat, ready, riichi, loss, safe, flushSuit: flushSuitOf(opponent.melds), simples };
  });
}
