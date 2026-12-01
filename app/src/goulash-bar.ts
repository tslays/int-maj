/**
 * Which hands the table leaves out while a Goulash is played with the
 * half-limit rule on (C p. 55). The engine decides this and says so in the
 * view's `excludedHands` as the token "tier:half" (`tierExclusion` in core,
 * which this module cannot import). The app only reads that token.
 */

import type { GameView, Tier } from "engine";
import { barredIcon } from "./barred-mark.ts";

const HALF_BAR = "tier:half";

/** A hand, or one scoring of it, as far as the bar is concerned. */
export interface BarredScoring {
  readonly concealedTier: Tier;
  readonly exposedTier: Tier | null;
}

/** True when the view bars half-limit hands in the hand in play. */
export function halfLimitBarred(excludedHands: unknown): boolean {
  return Array.isArray(excludedHands) && excludedHands.includes(HALF_BAR);
}

/**
 * True when every scoring of this hand is half limit, so the bar leaves
 * nothing to play it at. A hand with one scoring the bar does not touch
 * stays listed.
 */
export function barredInGoulash(
  hand: { readonly concealedTier?: Tier; readonly readings?: readonly BarredScoring[] },
  excludedHands: unknown,
): boolean {
  if (!halfLimitBarred(excludedHands)) return false;
  const readings = Array.isArray(hand.readings) && hand.readings.length > 0 ? hand.readings : null;
  if (readings === null) return hand.concealedTier === "half";
  return readings.every((reading) => readingBarred(reading, excludedHands));
}

/**
 * True when the bar leaves out this one scoring of a hand (a `readings`
 * entry): Big Robert's mixed-numbers half limit goes, its same-numbers
 * limit stays, so the hand's sheet lists only the scorings in play.
 */
export function readingBarred(reading: BarredScoring, excludedHands: unknown): boolean {
  return (
    halfLimitBarred(excludedHands) &&
    reading.concealedTier === "half" &&
    (reading.exposedTier === null || reading.exposedTier === "half")
  );
}

/**
 * True when the bar leaves out the exposed scoring of a reading the book
 * allows exposed at half limit, while its concealed scoring stays: Dragonfly
 * is limit concealed and half limit exposed, so in such a Goulash it is
 * concealed only, and a called pung ends it (#295).
 */
export function exposedBarred(reading: BarredScoring, excludedHands: unknown): boolean {
  return halfLimitBarred(excludedHands) && reading.exposedTier === "half" && reading.concealedTier !== "half";
}

/**
 * The quiet marker row of a Goulash hand: a whole row under the figures. With
 * the half-limit bar it carries the struck-out 500 mark, which opens the reason (#393).
 */
export function goulashRow(barred: boolean): string {
  const mark = barred
    ? `<button class="badge-barred" type="button" data-barred-why aria-label="No half-limit hands in this Goulash. Why?">${barredIcon()}</button>`
    : "";
  return `<span class="badge-goulash">Goulash${mark}</span>`;
}

/** Is this view's hand a Goulash? The exchange view or the record of the exchanges says so, the whole hand through. */
export function isGoulashView(view: Pick<GameView, "goulash" | "goulashReceived"> | null | undefined): boolean {
  return view?.goulash != null || view?.goulashReceived != null;
}
