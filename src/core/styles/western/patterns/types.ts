/**
 * Pattern-table schema. The table is data: the matcher is generic and never
 * knows any hand by name.
 */

import type { Hand } from "../../../kernel/hand.ts";
import type { HandShape } from "../../../kernel/shape.ts";
import type { Group } from "./predicates.ts";

import type { Tier } from "../../../kernel/game/result-types.ts";

export type { Tier };

/**
 * Printed winning values. `calculate` is the book's instruction to compute the
 * score from the earlier rules, so it has no fixed point value.
 */
export const TIER_POINTS: Readonly<Record<Tier, number | null>> = Object.freeze({
  half: 500,
  limit: 1000,
  middle: 1500,
  double: 2000,
  calculate: null,
});

/**
 * Printed fishing values, one per winning tier, as the Companion prints them
 * (C p. 4): half 200, limit 400, middle 600, double 800. The Illustrated book
 * prints 500 for a double limit; the Companion's figure governs (the owner's
 * ruling, rules/RULES.md Part III). `calculate` has no fixed fishing figure
 * because the hand score is computed.
 */
export const TIER_FISHING: Readonly<Record<Tier, number | null>> = Object.freeze({
  half: 200,
  limit: 400,
  middle: 600,
  double: 800,
  calculate: null,
});

export type PatternCategory =
  | "plain"
  | "run"
  | "chow"
  | "pairs"
  | "honour"
  | "dragon"
  | "suit";

export interface MatchContext {
  readonly shape: HandShape;
  readonly hand: Hand;
  readonly isConcealed: boolean;
  readonly isSelfDrawn: boolean;
  /** A Goulash hand: Ordinary and Purity may not hold a chow (I p. 21). */
  readonly noChows?: boolean;
}

export type PatternPredicate = (context: MatchContext) => boolean;

/**
 * Where a hand is printed, book by book. The two books number their pages
 * independently, so a page number means nothing without its book: every
 * reference shown to a player names the book.
 */
export interface PageRefs {
  /** Pages of *The Game of Mah Jong Illustrated* (primary). */
  readonly illustrated: readonly number[];
  /** Pages of *The Mah Jong Player's Companion* (supplement). */
  readonly companion: readonly number[];
}

export interface HandPattern {
  /** Stable kebab-case identifier. */
  readonly id: string;
  readonly name: string;
  /**
   * Every printed page where the hand appears, by book: the Illustrated hand
   * page (`rules/RULES.md` Part II) and the Companion's short list, hand page
   * and synopsis. One canonical pattern keeps all references.
   */
  readonly pages: PageRefs;
  readonly category: PatternCategory;
  /**
   * Value when the hand is concealed. The book's precedence rule is
   * "highest tier wins, never additive".
   */
  readonly tier: Tier;
  /**
   * Value when any meld is exposed. `null` means the pattern is
   * concealed-only: it does not exist in an exposed form.
   */
  readonly exposedTier: Tier | null;
  /**
   * True for hands whose definition says every tile must come from the wall
   * (the winning tile included), e.g. Chow Chow.
   */
  readonly requiresSelfDrawn: boolean;
  /** Canonical composition, in the book's shorthand expanded. */
  readonly description: string;
  /** Where the composition was transcribed from. */
  readonly source: string;
  /**
   * True when only *The Game of Mah Jong Illustrated* prints the hand: the
   * Companion's catalogue does not have it (rules/AUDIT.md, "Missing from the
   * table"). The "Companion hands" hand sets leave these hands out.
   */
  readonly illustratedOnly?: boolean;
  /**
   * True when the Companion prints the hand but without a sample picture: its
   * synopsis marks it "N/I", Not Illustrated [C p. 4]. The "Companion hands
   * with pictures" hand set leaves these out.
   */
  readonly companionUnillustrated?: boolean;
  /**
   * True for the special hands built only from chows, pungs or runs with free
   * numbers spread over mixed suits, with no wind, dragon or number required:
   * nearly any deal is halfway to one. The "Rare" hand set leaves these out
   * (a house rule, rules/RULES.md Part III §5; docs/BALANCE.md).
   */
  readonly easyMixed?: boolean;
  /**
   * For a scoring variant: the id of the canonical hand it is another reading
   * of. The variant shares that hand's card; see `scoringWhen`.
   */
  readonly variantOf?: string;
  /**
   * The condition under which a hand's scoring applies, for a hand with more
   * than one scoring (its canonical entry and each `variantOf` entry). Shown
   * on the card beside the tier it pays.
   */
  readonly scoringWhen?: string;
  /**
   * True when the composition or its tier is a conservative reading of a
   * cropped page. The reading and its reasoning is in rules/archive/ASSUMPTIONS.md
 * (historical); the normative rule is rules/RULES.md.
   */
  readonly provisional?: boolean;
  /** Transcription uncertainty or assumption; also recorded in rules/archive/NOTES.md. */
  readonly notes?: string;
  readonly match: PatternPredicate;
  /**
   * The hand as a partition into groups, for the patterns that are one: the
   * alternative readings for a hand whose own wind is the argument (`"wE"`
   * ...). `match` is derived from it, so a pattern states its structure once;
   * `closestHands` reads it to say how near a player's tiles are, exactly.
   * Absent for hands no group list describes.
   */
  readonly groups?: (ownWind: string) => readonly (readonly Group[])[];
  /**
   * How the winning hand is laid out when shown, where the book's picture
   * groups it differently from `groups` (or from four sets and a pair).
   * Display only; see `arrangement.ts`.
   */
  readonly arrangement?: (ownWind: string) => readonly (readonly Group[])[];
}
