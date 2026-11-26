/** The start screen's words, pure so Node tests can load them. */

import type { Seat, StatePayload } from "engine";

const WIND: Readonly<Record<string, string>> = { E: "East", S: "South", W: "West", N: "North" };

/**
 * "East round · hand 3 · 16,400 points": where the saved game stands, for the
 * Continue card. A Singapore table counts units ("· 212 units"), not points.
 */
export function continueNote(payload: StatePayload, totals: Readonly<Record<Seat, number>>): string {
  const view = payload.view;
  const unit = payload.style === "singapore" ? "units" : "points";
  return `${WIND[view.prevailingWind] ?? view.prevailingWind} round · hand ${view.handNumber} · ${totals[payload.seat].toLocaleString("en-US")} ${unit}`;
}
