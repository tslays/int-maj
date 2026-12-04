/**
 * Your furiten, as one small red tag beside your hand: while you are furiten
 * you cannot win on a discard, only on your own draw, and you should see why
 * Ron is not offered. The honba and the riichi deposits are on the console
 * (`stage.ts`), who is in riichi is the stick in each seat's slot
 * (`board-sticks.ts`), and the dora indicators are turned up on the dead wall
 * itself (`board-wall.ts`), so nothing else is put over the table. Other
 * styles leave the tag hidden.
 */

import type { StatePayload } from "engine";
import { barFacts } from "./riichi-facts.ts";
import { $maybe } from "./shared.ts";

/** Show the tag for this payload (hidden in another style's game and when you are not furiten). */
export function showFuriten(payload: StatePayload | null): void {
  const tag = $maybe("#furiten-tag");
  if (tag === null) return;
  const facts = payload === null ? null : barFacts(payload);
  tag.hidden = facts === null || !facts.furiten;
}
