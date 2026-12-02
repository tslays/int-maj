/**
 * The Bouquet choice at the table (Western, Companion p. 63): the words of its
 * two buttons, and the call-out when a Bouquet is decided. Pure, so Node tests
 * can load it.
 *
 * A player who forms a Bouquet (all four Seasons or all four Flowers) must
 * decide at once: collect one 1,000 counter from each other player, the four
 * tiles then turned face down and scoring nothing more, or keep the tiles for
 * their three doubles at the end of the hand.
 */

import type { StatePayload } from "engine";

export const BOUQUET_BONUS = 1000;

/** What each button says: the label, and under it what the choice pays. */
export function bouquetButtons(_bouquet: "seasons" | "flowers"): Record<"collect" | "keep", { label: string; note: string }> {
  return {
    collect: { label: `Collect ${(BOUQUET_BONUS * 3).toLocaleString("en")}`, note: `${BOUQUET_BONUS.toLocaleString("en")} from each player` },
    keep: { label: "Keep", note: "3 doubles if you win" },
  };
}

export interface BouquetCallout {
  readonly seat: StatePayload["seat"];
  readonly words: string;
}

/**
 * The Bouquet decisions this answer made: the decision that waited in `before`
 * and has been answered in `next` (the same hand). A seat whose face-down
 * tiles grew collected the bonus; otherwise it kept the doubles.
 */
export function bouquetDecided(before: StatePayload | null, next: StatePayload): BouquetCallout[] {
  if (before === null || before.game !== next.game || before.view.handNumber !== next.view.handNumber) return [];
  const waiting = before.view.bouquetDecision;
  if (waiting === undefined) return [];
  const still = next.view.bouquetDecision;
  if (still !== undefined && still.seat === waiting.seat && still.bouquet === waiting.bouquet) return [];
  const had = before.table.find((entry) => entry.seat === waiting.seat)?.collected?.length ?? 0;
  const has = next.table.find((entry) => entry.seat === waiting.seat)?.collected?.length ?? 0;
  return [{ seat: waiting.seat, words: has > had ? `Bouquet! +${(BOUQUET_BONUS * 3).toLocaleString("en")}` : "Bouquet kept" }];
}
