/**
 * The Riichi table's own facts, in a slim bar over the table: the dora
 * indicators (with a face-down tile for each still to turn), the honba and the
 * riichi deposits on the table, who is in riichi, and your own furiten. All of
 * it comes from the view's `styleTable` and `pot` (`Style.viewExtras`,
 * `src/core/styles/riichi/index.ts`); other styles leave the bar hidden.
 */

import type { StatePayload } from "engine";
import { barFacts, MAX_INDICATORS } from "./riichi-facts.ts";
import { $maybe, faceChip, seatName } from "./shared.ts";

let shownKey = "";

/** Show the bar for this payload (or hide it in another style's game); redrawn only when its facts change. */
export function showRiichiBar(payload: StatePayload | null): void {
  const bar = $maybe("#riichi-bar");
  if (bar === null) return;
  const facts = payload === null ? null : barFacts(payload);
  if (facts === null) {
    bar.hidden = true;
    shownKey = "";
    return;
  }
  const key = JSON.stringify([facts, payload!.seat]);
  bar.hidden = false;
  if (key === shownKey) return;
  shownKey = key;
  const part = (className: string, ...children: (Node | string)[]) => {
    const span = document.createElement("span");
    span.className = className;
    span.append(...children);
    return span;
  };
  const dora = part("riichi-dora", part("riichi-label", "Dora"));
  for (let at = 0; at < MAX_INDICATORS; at++) dora.append(faceChip(facts.indicators[at] ?? null));
  const parts: HTMLElement[] = [dora];
  if (facts.honba > 0) parts.push(part("riichi-pill", `${facts.honba} honba`));
  if (facts.deposits > 0) parts.push(part("riichi-pill riichi-sticks", `${facts.deposits} riichi`));
  for (const seat of facts.riichi) parts.push(part("riichi-pill riichi-in", `${seatName(seat)} in riichi`));
  if (facts.furiten) parts.push(part("riichi-pill riichi-furiten", "Furiten"));
  bar.replaceChildren(...parts);
}
