/**
 * A first Riichi bot, enough to play every hand to its end in the soak and
 * the tests: it wins whenever it can, shows a ready hand at a draw, ends a
 * hand of nine terminals, never calls, and throws the tile that leaves its
 * hand nearest to ready (most tiles that improve it, then a terminal or
 * honour first), declaring riichi whenever that throw allows it. It reads
 * only its own view. Phase E of the Riichi plan gives it its levels, yaku
 * planning and defence; `level` is not read yet.
 */

import type { Action } from "../../kernel/game/actions.ts";
import type { Seat } from "../../kernel/game/state.ts";
import type { GameView } from "../../kernel/game/view.ts";
import type { BotLevel } from "../../kernel/game/bot-level.ts";
import { acceptance, countsOf, indexOf, shanten, unseenCounts, type Counts } from "../../kernel/game/bot-kit.ts";
import { isOrphan } from "./tiles.ts";

/** Steps from ready: the plainer of four groups and a pair, and seven pairs. */
function distance(counts: Counts, need: number): number {
  const plain = shanten(counts, need);
  if (need < 4) return plain;
  let pairs = 0;
  let kinds = 0;
  for (const count of counts) {
    if (count >= 2) pairs += 1;
    if (count >= 1) kinds += 1;
  }
  const seven = 6 - pairs + Math.max(0, 7 - kinds);
  return Math.min(plain, seven);
}

export function chooseRiichiAction(view: GameView, _seat: Seat, _level?: BotLevel): Action | null {
  const legal = view.legalActions;
  if (legal.length === 0) return null;
  const win = legal.find((action) => action.type === "Win");
  if (win !== undefined) return win;
  const show = legal.find((action) => action.type === "ShowTenpai" && action.show);
  if (show !== undefined) return show;
  if (view.phase === "claim") return legal.find((action) => action.type === "Pass") ?? legal[0]!;
  const nine = legal.find((action) => action.type === "NineTerminals");
  if (nine !== undefined) return nine;
  const discards = legal.filter((action): action is Extract<Action, { type: "Discard" }> => action.type === "Discard");
  if (discards.length === 0) return legal.find((action) => action.type === "Draw") ?? legal[0]!;
  const need = 4 - view.player.melds.length;
  const unseen = unseenCounts(view);
  let best: { tile: string; away: number; accepts: number; orphan: boolean } | null = null;
  for (const { tile } of discards) {
    const counts = countsOf(view.player.hand);
    counts[indexOf(tile)]! -= 1;
    const away = distance(counts, need);
    const accepts = acceptance(counts, unseen, (shape) => distance(shape, need));
    const orphan = isOrphan(indexOf(tile));
    const better =
      best === null ||
      away < best.away ||
      (away === best.away && (accepts > best.accepts || (accepts === best.accepts && orphan && !best.orphan)));
    if (better) best = { tile, away, accepts, orphan };
  }
  const riichi = legal.find((action) => action.type === "Riichi" && action.tile === best!.tile);
  return riichi ?? { type: "Discard", seat: view.seat, tile: best!.tile };
}
