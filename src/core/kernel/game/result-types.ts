/**
 * The scoring words the shared state still uses: the Western catalogue's
 * tiers and the items of a calculated Western hand. They are defined here so
 * the kernel needs nothing from a style; the Western modules re-export them.
 * Another style keeps its own scoring in `HandResult.details` instead.
 */

/** A catalogue hand's printed value (Western). */
export type Tier = "half" | "limit" | "middle" | "double" | "calculate";

/** One ground score or double behind a calculated Western hand. */
export interface ScoreItem {
  readonly kind: "ground" | "double";
  readonly id: string;
  readonly what: string;
  readonly amount: number;
  readonly cite: string;
}
