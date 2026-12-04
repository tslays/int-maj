/**
 * What the table layer needs to know about each style, as plain facts: the
 * session's payloads and the problem report read them here instead of asking
 * whether the game is Western or Singapore. A new style adds its entry; the
 * compiler lists this map until it does. Behaviour that differs by style in
 * one place only stays a per-style map in that place (`api.ts`, `STYLE_ROUTES`).
 */

import type { StyleId } from "../core/kernel/style.ts";
import { DEFAULT_OPTIONS as SINGAPORE_DEFAULTS } from "../core/styles/singapore/options.ts";

export interface TableStyle {
  /** The style's name as the report's Style line prints it: "Singapore". */
  readonly name: string;
  /**
   * Hands are the Western catalogue's (the books): the result sheet groups
   * the hand and cites its pages, fishing throws, the hand checker, pinned
   * hands and hint styles, and the Rules tab's house rules (Goulash, hand set).
   */
  readonly catalogue: boolean;
  /** Seats collect animals: the payload lists each seat's. */
  readonly animals: boolean;
  /** The report's unit of score: "points". */
  readonly scoreUnit: string;
  /**
   * The style's own house rules (`styleOptions`) with their defaults, in the
   * order a report lists them; null for a style without (Western's house
   * rules are the Rules tab, `HouseRules`).
   */
  readonly optionDefaults: Readonly<Record<string, unknown>> | null;
}

export const TABLE_STYLES: Readonly<Record<StyleId, TableStyle>> = {
  western: {
    name: "Western",
    catalogue: true,
    animals: false,
    scoreUnit: "points",
    optionDefaults: null,
  },
  singapore: {
    name: "Singapore",
    catalogue: false,
    animals: true,
    scoreUnit: "units; every stack started at 200",
    optionDefaults: { ...SINGAPORE_DEFAULTS },
  },
  // Not playable yet (no table until Phase F of the Riichi plan); its facts are known already.
  riichi: {
    name: "Riichi",
    catalogue: false,
    animals: false,
    scoreUnit: "points; every player started at 25,000 (30,000 in Tournament)",
    optionDefaults: { preset: "casual" },
  },
};
