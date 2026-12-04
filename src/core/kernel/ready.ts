/**
 * What a seat waits on, as every style reports it: the tiles that would win
 * its 13 tiles, how many of each it has not seen, and what each would win.
 * The table shows it in the waits panel (docs/APP.md, "Waits panel"), the way
 * riichi apps show a ready hand. Style-neutral: a style fills it from its own
 * rules (`Style.readyOf`), and a new style adds its own kind of `WaitValue`.
 *
 * Worked out for one seat from its own tiles and what is in sight to it, so
 * it never shows another seat's concealed tiles.
 */

import type { Tier } from "./game/result-types.ts";
import type { GameState, Seat } from "./game/state.ts";
import { viewFor } from "./game/view.ts";
import { indexOf, unseenCounts } from "./game/bot-kit.ts";

/** What a win is worth, in the style's own currency. */
export type WaitValue =
  /** Singapore: tai, and whether the hand reaches the cap. */
  | { readonly kind: "tai"; readonly tai: number; readonly limit: boolean }
  /** Western: the hand's tier and its points (ground x doubles, or the printed figure). */
  | { readonly kind: "points"; readonly tier: Tier; readonly points: number | null }
  /**
   * Riichi: han and fu, the limit's name ("mangan", ...) or null, the yakuman
   * count (0 for none), and the points the win collects before honba and
   * deposits (a ron from the discarder, or a tsumo's total).
   */
  | {
      readonly kind: "han";
      readonly han: number;
      readonly fu: number;
      readonly limit: string | null;
      readonly yakuman: number;
      readonly points: number;
    };

/** One way a wait wins: the hand it makes and its worth. */
export interface WaitWin {
  /** The hand's name in the style's own words (English; the app may translate by `id`). */
  readonly name: string;
  /** The hand's id in the style's index of hands, or null when it has none. */
  readonly id: string | null;
  readonly value: WaitValue;
}

/** One tile that completes the hand's shape. */
export interface ReadyWait {
  readonly tile: string;
  /** Copies the seat has not seen (not in its hand, any meld or any discard). */
  readonly unseen: number;
  /** The win when another player throws it; null when that is no win. */
  readonly onDiscard: WaitWin | null;
  /** The win when the seat draws it itself; null when that is no win. */
  readonly selfDrawn: WaitWin | null;
  /**
   * Why the tile does not win, or does not win off a discard, in a few words
   * ("under 1 tai", "passed up: wait for your turn"); null when it wins both ways
   * or only a self-drawn-only hand explains it (onDiscard null, selfDrawn set).
   */
  readonly note: string | null;
}

/** A seat that waits: its tiles in key order. A tile with neither win and no note is left out. */
export interface ReadyView {
  readonly waits: readonly ReadyWait[];
}

/** True when some wait wins in at least one way. */
export function isReady(ready: ReadyView | null): boolean {
  return ready !== null && ready.waits.some((wait) => wait.onDiscard !== null || wait.selfDrawn !== null);
}

/** Copies of a tile the seat has not seen, read from its own view only. */
export function unseenFor(state: GameState, seat: Seat): (tile: string) => number {
  const unseen = unseenCounts(viewFor(state, seat));
  return (tile) => unseen[indexOf(tile)] ?? 0;
}

/**
 * The state as it would be once `seat` throws `tile` from its hand: the tile
 * leaves the hand and lies on top of its discards. Nothing else moves; a style
 * adds what its own rules change on a throw.
 */
export function afterThrow(state: GameState, seat: Seat, tile: string): GameState {
  return {
    ...state,
    players: state.players.map((player) => {
      if (player.seat !== seat) return player;
      const hand = player.hand.slice();
      const at = hand.indexOf(tile);
      if (at < 0) return player;
      hand.splice(at, 1);
      return { ...player, hand, discards: [...player.discards, tile] };
    }) as unknown as GameState["players"],
  };
}
