/**
 * The Riichi waits panel (`Style.readyOf`, kernel/ready.ts): for a seat
 * holding 13 tiles, each tile that completes the hand (J-050), what it wins
 * by ron and by tsumo in han and fu, as the hand stands (no ura dora, none of
 * the moment's own yaku). A tile that completes the shape without a yaku
 * carries a note, and so does a ron the seat is furiten for (J-051).
 */

import { effectiveCount, playerOf, type GameState, type Seat } from "../../kernel/game/state.ts";
import { afterThrow, unseenFor, type ReadyView, type ReadyWait, type WaitWin } from "../../kernel/ready.ts";
import { isFuriten, scoreFor } from "./play.ts";
import { limitWords } from "./score.ts";
import { waitsFor } from "./shape.ts";
import { keyOf } from "./tiles.ts";

function winWith(state: GameState, seat: Seat, tile: string, selfDrawn: boolean): WaitWin | null {
  const player = playerOf(state, seat);
  const score = scoreFor(state, seat, [...player.hand, tile], tile, selfDrawn, false, false, true);
  if (score === null) return null;
  const total = selfDrawn
    ? seat === state.dealer
      ? score.tsumo.other * 3
      : score.tsumo.dealer + score.tsumo.other * 2
    : score.ron;
  return {
    name: score.yaku.map((yaku) => yaku.name).join(", "),
    id: score.yaku[0]?.id ?? null,
    value: { kind: "han", han: score.han, fu: score.fu, limit: limitWords(score), yakuman: score.yakuman, points: total },
  };
}

export function readyOf(before: GameState, seat: Seat, throwing?: string): ReadyView | null {
  const state = throwing === undefined ? before : afterThrow(before, seat, throwing);
  const player = playerOf(state, seat);
  if (effectiveCount(player) !== 13) return null;
  const furiten = isFuriten(before, seat, throwing);
  const unseen = unseenFor(state, seat);
  const waits: ReadyWait[] = [];
  for (const index of waitsFor(player.hand, player.melds)) {
    const tile = keyOf(index);
    const selfDrawn = winWith(state, seat, tile, true);
    const ron = winWith(state, seat, tile, false);
    const note =
      selfDrawn === null && ron === null
        ? "no yaku"
        : furiten && ron !== null
          ? "furiten: not by ron"
          : ron === null
            ? "no yaku by ron"
            : null;
    waits.push({ tile, unseen: unseen(tile), onDiscard: furiten ? null : ron, selfDrawn, note });
  }
  return waits.length === 0 ? null : { waits };
}
