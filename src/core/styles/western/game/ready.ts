/**
 * The Western waits panel (`Style.readyOf`, kernel/ready.ts): for a seat
 * holding 13 tiles, each tile that would win, what hand it makes and what that
 * hand scores, drawn and off a discard. A Western hand wins only as a
 * catalogue hand, so a tile that merely completes four sets and a pair with no
 * hand behind it is no wait and is not listed.
 *
 * Scored as `finishWin` scores a win (limit, Goulash, the table's exclusions,
 * East's first discard), so the panel says what the win would pay now.
 */

import type { GameState, Seat } from "../../../kernel/game/state.ts";
import { effectiveCount } from "../../../kernel/game/state.ts";
import { afterThrow, unseenFor, type ReadyView, type ReadyWait, type WaitWin } from "../../../kernel/ready.ts";
import { DEFAULT_LIMIT, scoreHand } from "../score.ts";
import { allowedPattern, buildHand, exclusionsOf, mayGoOut, waitsOf } from "./hands.ts";

/** The win `tile` makes, drawn or off a discard, or null when it is none. */
function winWith(state: GameState, seat: Seat, tile: string, selfDrawn: boolean): WaitWin | null {
  const hand = buildHand(state, seat, { extra: tile, winningTile: tile, selfDrawn });
  if (hand === null) return null;
  const score = scoreHand(hand, {
    limit: state.limit ?? DEFAULT_LIMIT,
    goulash: state.goulash === true,
    excluded: exclusionsOf(state),
    firstDiscardByEast: state.firstDiscardClaimedBy === seat,
  });
  const winning = score.winning;
  if (winning === null || !allowedPattern(state, winning.pattern.id, winning.tier)) return null;
  return {
    name: winning.pattern.name,
    id: winning.pattern.id,
    value: { kind: "points", tier: winning.tier, points: score.points },
  };
}

export function readyOf(before: GameState, seat: Seat, throwing?: string): ReadyView | null {
  const state = throwing === undefined ? before : afterThrow(before, seat, throwing);
  const player = state.players.find((entry) => entry.seat === seat);
  if (player === undefined || effectiveCount(player) !== 13) return null;
  const tiles = waitsOf(state, seat);
  if (tiles.length === 0) return null;
  const unseen = unseenFor(state, seat);
  // House rule: with the fish offered and not shown, no win at all until it is.
  const fishFirst = !mayGoOut(state, seat);
  const waits: ReadyWait[] = tiles.map((tile) => {
    const selfDrawn = winWith(state, seat, tile, true);
    const onDiscard = winWith(state, seat, tile, false);
    return {
      tile,
      unseen: unseen(tile),
      onDiscard: fishFirst ? null : onDiscard,
      selfDrawn: fishFirst ? null : selfDrawn,
      note: fishFirst ? "show the fish first" : null,
    };
  });
  return { waits };
}
