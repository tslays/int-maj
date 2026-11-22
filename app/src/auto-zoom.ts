/**
 * Auto zoom, on phones only (opt-in: Settings, Table, Phone discards: Zoom,
 * `phone-discards.ts`): the table swings to the top-down view of the
 * discards (the pond zoom, `stage.ts`) by itself once you have thrown, and
 * back to your hand when the table needs you again: your turn coming round,
 * a call offered to you, a call anyone makes (the new meld is on the table,
 * not in the ponds), a new deal and the end of a hand. While the others only
 * draw and throw it stays above the ponds. A tap still toggles the view at any
 * time; the next of those moments takes over again. The view goes down only
 * once a throw's claim window has closed without a call (`createAutoZoom`).
 *
 * Tablets and computers keep the plain table: a phone is a screen whose
 * short side is at most 500 CSS pixels (`roundLayersWanted`).
 */

import type { StatePayload } from "engine";

type TableOnly = Pick<StatePayload, "table">;

const yours = (payload: StatePayload) => payload.table.find((entry) => entry.isYou) ?? null;
const meldsOf = (payload: TableOnly) => payload.table.map((entry) => entry.melds.map((meld) => `${meld.kind}:${meld.tiles.join("")}`).join(",")).join("|");
const thrown = (payload: TableOnly) => payload.table.reduce((sum, entry) => sum + entry.discards.length, 0);
/** Your own draw or throw is next: the table waits on your hand. */
const yourTurn = (payload: StatePayload) => payload.view.turn === payload.seat && (payload.view.phase === "draw" || payload.view.phase === "discard");

const meldsAt = (payload: TableOnly, seat: StatePayload["seat"]) => meldsOf({ table: payload.table.filter((entry) => entry.seat === seat) });

/**
 * Auto zoom's memory across moves: whether the view is waiting to go down
 * onto the ponds. It goes down only once a throw's claim window has closed
 * without a call (zooming at the throw itself would swing straight back up
 * when a bot calls the tile a beat later). After your throw, after another
 * player's call (once the caller has thrown in turn) and after you pass on a
 * call offered to you, it waits; your turn, your own call, a new deal and the
 * end of a hand bring your hand back and stop the wait.
 */
export function createAutoZoom() {
  let waiting = false;
  return {
    /** Go down onto the ponds once the table next leaves you be (a Pass on an offered call). */
    want(): void {
      waiting = true;
    },
    /**
     * Where a move from `before` to `next` takes the view: "out" to the table
     * and your hand at once, "late" to it once the move has played and the
     * last throw has been seen from above (your turn coming round), "in" to
     * the ponds from above, or null to leave it.
     */
    step(before: StatePayload | null, next: StatePayload): "out" | "late" | "in" | null {
      if (before === null || before.game !== next.game || before.view.handNumber !== next.view.handNumber || next.outcome !== null) {
        waiting = false;
        return "out";
      }
      // A call: a pung, chow or kong. Yours keeps the hand up; another player's shows the table, then the ponds again.
      // (Checked first: a claimed tile can leave the ponds empty, as a new deal does.)
      if (meldsOf(before) !== meldsOf(next)) {
        waiting = meldsAt(before, next.seat) === meldsAt(next, next.seat);
        return "out";
      }
      // Dealt again, the melds gone with it (a reshuffle keeps the hand's number).
      if (thrown(next) === 0 && thrown(before) > 0) {
        waiting = false;
        return "out";
      }
      const mine = yours(next);
      const was = yours(before);
      if (mine !== null && was !== null && mine.discards.length > was.discards.length) waiting = true;
      if (yourTurn(next) && !yourTurn(before)) {
        waiting = false;
        return "late";
      }
      // Anything more than a Pass or a draw asks for your hand (a call offered to you, Fishing): keep waiting.
      const asked = next.legalActions.some((action) => action.type !== "Pass" && action.type !== "Draw");
      // Someone is about to draw: the last throw's claim window closed without a call.
      if (waiting && next.view.phase === "draw" && !asked) {
        waiting = false;
        return "in";
      }
      return null;
    },
  };
}
