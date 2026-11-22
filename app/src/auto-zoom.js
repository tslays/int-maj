/**
 * Auto zoom, on phones only (opt-in: Settings, Table, Phone discards: Zoom,
 * `phone-discards.js`): the table swings to the top-down view of the
 * discards (the pond zoom, `stage.js`) by itself once you have thrown, and
 * back to your hand when the table needs you again: your turn coming round,
 * a call offered to you, a call anyone makes (the new meld is on the table,
 * not in the ponds), a new deal and the end of a hand. While the others only
 * draw and throw it stays above the ponds. A tap still toggles the view at any
 * time; the next of those moments takes over again.
 *
 * Tablets and computers keep the plain table: a phone is a screen whose
 * short side is at most 500 CSS pixels (`roundLayersWanted`).
 */

const yours = (payload) => payload.table.find((entry) => entry.isYou) ?? null;
const meldsOf = (payload) => payload.table.map((entry) => entry.melds.map((meld) => `${meld.kind}:${meld.tiles.join("")}`).join(",")).join("|");
const thrown = (payload) => payload.table.reduce((sum, entry) => sum + entry.discards.length, 0);
/** Your own draw or throw is next: the table waits on your hand. */
const yourTurn = (payload) => payload.view.turn === payload.seat && (payload.view.phase === "draw" || payload.view.phase === "discard");

/**
 * Where a move from `before` to `next` takes the view: "out" to the table and
 * your hand, "in" to the ponds from above, or null to leave it as it is.
 */
export function autoZoomStep(before, next) {
  if (before === null || before.game !== next.game || before.view.handNumber !== next.view.handNumber) return "out";
  // A hand over, or dealt again (a reshuffle keeps the hand's number).
  if (next.outcome !== null || thrown(next) < thrown(before)) return "out";
  // A call: a pung, chow or kong, yours or another player's.
  if (meldsOf(before) !== meldsOf(next)) return "out";
  const mine = yours(next);
  const was = yours(before);
  // Your throw, unless the table at once asks something more of you (Fishing, say): that wants your hand.
  const asked = next.legalActions.some((action) => action.type !== "Pass" && action.type !== "Draw");
  if (mine !== null && was !== null && mine.discards.length > was.discards.length) return asked ? null : "in";
  if (yourTurn(next) && !yourTurn(before)) return "out";
  return null;
}
