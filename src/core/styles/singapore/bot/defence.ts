/**
 * How dangerous a discard is to the Singapore bot, in points, from public
 * information only.
 *
 * For each opponent: how near its hand looks (its exposed sets and the wall),
 * how likely this tile is its winning tile (copies still live, its own
 * discards, a one-suit display), and what feeding it costs: the shooter pays
 * double (S-103), or everything under H-4, and a discard that completes a
 * high-risk display (S-111) or a fresh tile in the last five (S-113) makes
 * the thrower pay for all.
 */

import type { Counts } from "../../../kernel/game/bot-kit.ts";
import type { MeldState } from "../../../kernel/game/state.ts";
import type { OpponentView } from "../../../kernel/game/view.ts";
import type { Wind } from "../../../kernel/tiles.ts";
import { completesDisplay, FRESH_WIN_ZONE } from "../liability.ts";
import type { SingaporeOptions } from "../options.ts";
import { pongTai } from "./plan.ts";

/** Playable tiles at the start of a Singapore hand, after the deal: the scale for "late". */
const OPENING_DRAWS = 80;

export interface DefenceTable {
  readonly options: SingaporeOptions;
  readonly drawsLeft: number;
  readonly prevailingWind: Wind;
  /** Each opponent's seat wind. */
  readonly windOf: (seat: OpponentView["seat"]) => Wind;
  readonly unseen: Counts;
  /** Live copies by tile key (the `unseen` count). */
  readonly live: (key: string) => number;
  /** S-114 / H-7: no copy of this tile has been shown. */
  readonly fresh: (key: string) => boolean;
}

const group = (key: string): string => (/^[bco]/.test(key) ? key[0]! : "h");

/** How near an opponent's hand looks: 0 (far) to 1 (surely ready). */
export function readiness(opponent: OpponentView, drawsLeft: number): number {
  const shown = opponent.melds.filter((meld) => meld.exposed).length;
  const late = Math.max(0, Math.min(1, 1 - drawsLeft / OPENING_DRAWS));
  const byMelds = [0.08, 0.18, 0.4, 0.7, 0.95][Math.min(4, shown)]!;
  return Math.min(1, byMelds + 0.45 * late * (1 - byMelds));
}

/** The suit an opponent's exposed sets are all in (honours aside), when it shows two or more. */
function flushSuit(melds: readonly MeldState[]): string | null {
  const shown = melds.filter((meld) => meld.exposed);
  if (shown.length < 2) return null;
  const suits = new Set(shown.map((meld) => group(meld.tiles[0]!)).filter((g) => g !== "h"));
  return suits.size === 1 ? [...suits][0]! : null;
}

/** The opponent's tai as its exposed sets and bonus tiles show them. */
function shownTai(opponent: OpponentView, table: DefenceTable): number {
  const wind = table.windOf(opponent.seat);
  let tai = 1;
  for (const meld of opponent.melds) {
    if (meld.exposed && meld.kind !== "chow") tai += pongTai(meld.tiles[0]!, wind, table.prevailingWind);
  }
  if (flushSuit(opponent.melds) !== null) tai += 2;
  tai += (opponent.animals?.length ?? 0) * 0.5;
  return Math.min(table.options.limit, tai);
}

/** The chance that `key` is this opponent's winning tile, if it is ready. */
function hitChance(opponent: OpponentView, key: string, table: DefenceTable): number {
  const live = table.live(key);
  if (live === 0) return 0;
  let chance = 0.07;
  if (group(key) === "h") chance *= live === 1 ? 0.3 : 0.8;
  else {
    const rank = Number(key[1]);
    if (rank === 1 || rank === 9) chance *= 0.75;
    else if (rank >= 3 && rank <= 7) chance *= 1.15;
  }
  // A ready player rarely throws the tile it waits on, and cannot win on it
  // until its own next turn (S-028).
  if (opponent.discards.includes(key)) chance *= 0.25;
  const suit = flushSuit(opponent.melds);
  if (suit !== null) chance *= group(key) === suit ? 3 : group(key) === "h" ? 1 : 0.15;
  return Math.min(0.9, chance);
}

/** Expected points lost by throwing `key` (the planner's unit: points). */
export function danger(key: string, opponents: readonly OpponentView[], table: DefenceTable): number {
  let total = 0;
  for (const opponent of opponents) {
    const ready = readiness(opponent, table.drawsLeft);
    const unit = 2 ** (shownTai(opponent, table) - 1);
    const shooterShare = table.options.whoPays === "shooter" ? 4 : 2;
    let loss = ready * hitChance(opponent, key, table) * unit * shooterShare;
    // Paying for all: the whole win, near certain to be taken when the display shows.
    if (completesDisplay({ styleOptions: table.options as unknown as Record<string, unknown> }, opponent.melds, key)) {
      loss += Math.max(ready, 0.5) * 2 ** (table.options.limit - 2) * 4;
    } else if (table.drawsLeft <= FRESH_WIN_ZONE && table.fresh(key)) {
      loss += ready * hitChance(opponent, key, table) * unit * 4;
    }
    total += loss;
  }
  return total;
}
