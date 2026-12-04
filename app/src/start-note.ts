/** The start screen's words, pure so Node tests can load them. */

import type { Seat, StatePayload } from "engine";

import { rulesEntry } from "./game-style.ts";
import { styleUi } from "./style-ui.ts";

const WIND: Readonly<Record<string, string>> = { E: "East", S: "South", W: "West", N: "North" };

/**
 * "Western · East round · hand 3 · 16,400 points": which mahjong the saved
 * game is and where it stands, for the Continue card. A Singapore table
 * counts units ("· 212 units"), not points.
 */
export function continueNote(payload: StatePayload, totals: Readonly<Record<Seat, number>>): string {
  const view = payload.view;
  const unit = styleUi(payload.style).unit;
  return `${rulesEntry(payload.style).label} · ${WIND[view.prevailingWind] ?? view.prevailingWind} round · hand ${view.handNumber} · ${totals[payload.seat].toLocaleString("en-US")} ${unit}`;
}
