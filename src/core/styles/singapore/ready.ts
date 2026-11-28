/**
 * The Singapore waits panel (`Style.readyOf`, kernel/ready.ts): for a seat
 * holding 13 tiles, each tile that completes the shape (four sets and a pair,
 * or Thirteen Wonders), what it wins drawn and off a discard, in tai, as
 * `scoreWin` scores it now. A tile that completes the shape but reaches no
 * minimum tai is listed with a note, because it is the Singapore trap: the
 * hand looks done and cannot be declared. A tile passed up since the seat's
 * last turn (S-027), or thrown by it (S-028), cannot be taken off a discard
 * until its next turn.
 */

import { PLAY_TILE_KEYS } from "../../kernel/tiles.ts";
import { countOf } from "../../kernel/game/draft.ts";
import { effectiveCount, playerOf, type GameState, type MeldState, type Seat } from "../../kernel/game/state.ts";
import { afterThrow, unseenFor, type ReadyView, type ReadyWait, type WaitWin } from "../../kernel/ready.ts";
import { handOf } from "./hand-state.ts";
import { optionsOf } from "./options.ts";
import { decomposeConcealed, isThirteenWonders, scoreWin } from "./tai.ts";

/** True when the fourteen concealed tiles and the melds make a whole hand, whatever it scores. */
export function completesShape(fourteen: readonly string[], melds: readonly MeldState[]): boolean {
  return decomposeConcealed(fourteen, 4 - melds.length).length > 0 || isThirteenWonders(fourteen, melds);
}

function winWith(state: GameState, seat: Seat, tile: string, selfDrawn: boolean): WaitWin | null {
  const player = playerOf(state, seat);
  const score = scoreWin(state, seat, { concealed: [...player.hand, tile], winningTile: tile, selfDrawn });
  if (score === null) return null;
  return { name: score.handName, id: score.handId, value: { kind: "tai", tai: score.tai, limit: score.limit } };
}

export function readyOf(before: GameState, seat: Seat, throwing?: string): ReadyView | null {
  const state = throwing === undefined ? before : afterThrow(before, seat, throwing);
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return null;
  const held = [...player.hand, ...player.melds.flatMap((meld) => meld.tiles)];
  // A throw frees the tiles passed up and bars the one thrown (S-028), as afterDiscard does.
  const barred = throwing === undefined ? (handOf(state).barred[seat] ?? []) : [throwing];
  const minTai = optionsOf(state).minTai;
  const unseen = unseenFor(state, seat);
  const waits: ReadyWait[] = [];
  for (const tile of PLAY_TILE_KEYS) {
    if (countOf(held, tile) >= 4) continue;
    if (!completesShape([...player.hand, tile], player.melds)) continue;
    const selfDrawn = winWith(state, seat, tile, true);
    const discard = winWith(state, seat, tile, false);
    const passed = discard !== null && barred.includes(tile);
    const note =
      selfDrawn === null && discard === null
        ? `under ${minTai} tai`
        : passed
          ? "not off a discard until your next turn"
          : discard === null
            ? `under ${minTai} tai off a discard`
            : null;
    waits.push({ tile, unseen: unseen(tile), onDiscard: passed ? null : discard, selfDrawn, note });
  }
  return waits.length === 0 ? null : { waits };
}
