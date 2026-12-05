/**
 * What the table screens need to know about each mahjong style, as plain
 * facts, so that the screens ask this registry instead of comparing style ids
 * ("is it Singapore?"). A new style adds its entry here; the compiler lists
 * this map, and every other per-style map in the app (`Record<StyleId, ...>`:
 * result faces, practice drills, rules panels, hints, tips, walls, counters),
 * until it does. Behaviour that differs by style in one module only stays a
 * map in that module; this file holds the facts several modules share, and
 * imports nothing, so any module can read it.
 */

import type { StyleId } from "engine";

export interface StyleUi {
  /**
   * Hands come from the Western catalogue (the books): the hint styles and
   * pinned hands of the hints panel, hands the player built, the hand sheet
   * from a practice answer, and the book's citations in the payments.
   */
  readonly catalogue: boolean;
  /** Its hands have names the player chooses between (Settings, Hand names). */
  readonly handNames: boolean;
  /** Payments made during the hand (a bite, a kong) are shown as they happen. */
  readonly instantPayments: boolean;
  /** What a score is counted in, as the Continue card says it: "points". */
  readonly unit: string;
  /** The first-turn tip: seen means the player has played this style before the course existed. */
  readonly firstTurnTip: string;
  /** The start screen's line under Learn & practice, once the course is behind the player. */
  readonly practiceNote: string;
  /** Learn & practice (the course and the drills) is offered. */
  readonly practice: boolean;
  /** Its Practice has drills (a style's course may come before them). */
  readonly drills: boolean;
  /** The Hints button and its panel are offered. */
  readonly hints: boolean;
  /** The heading of a style's own Hints panel (`hints-targets.ts`); unused by Western's catalogue panel. */
  readonly hintsTitle: string;
  /** The index of all hands is offered. */
  readonly allHands: boolean;
  /** The discard pile is a choice in Settings; where not, discards lie in ordered rows by the rules (Riichi). */
  readonly discardPile: boolean;
  /** The console has a stick slot along each seat's edge (Riichi's 1,000 sticks); the seat's score sits a little further in. */
  readonly consoleSlots: boolean;
  /** Called sets lie by their shape: the called tile sideways on the side it came from (Riichi; `meld-shape.ts`). */
  readonly calledMelds: boolean;
}

export const STYLE_UI: Readonly<Record<StyleId, StyleUi>> = {
  western: {
    catalogue: true,
    handNames: false,
    instantPayments: false,
    unit: "points",
    firstTurnTip: "throw",
    practiceNote: "Spot hands, winning tiles and the best aim",
    practice: true,
    drills: true,
    hints: true,
    hintsTitle: "Nearest hands",
    allHands: true,
    discardPile: true,
    consoleSlots: false,
    calledMelds: false,
  },
  singapore: {
    catalogue: false,
    handNames: true,
    instantPayments: true,
    unit: "units",
    firstTurnTip: "sg-aim",
    practiceNote: "Count tai, find winning tiles, work out payments",
    practice: true,
    drills: true,
    hints: true,
    hintsTitle: "Nearest scoring hands",
    allHands: true,
    discardPile: true,
    consoleSlots: false,
    calledMelds: false,
  },
  // Its beginner and advanced courses and its seven drills (Phase G of the Riichi plan).
  riichi: {
    catalogue: false,
    handNames: false,
    instantPayments: false,
    unit: "points",
    firstTurnTip: "ri-aim",
    practiceNote: "Winning tiles, yaku, han and fu, furiten and safe tiles",
    practice: true,
    drills: true,
    hints: true,
    hintsTitle: "Yaku in reach",
    allHands: true,
    discardPile: false,
    consoleSlots: true,
    calledMelds: true,
  },
};

/** The style id itself when it is one, or null for anything else. */
export function knownStyle(id: string | null | undefined): StyleId | null {
  return typeof id === "string" && Object.hasOwn(STYLE_UI, id) ? (id as StyleId) : null;
}

/**
 * A per-style value for any id, a game's or a stored one: an unknown or
 * missing id reads as Western, the table's default.
 */
export function byStyle<T>(map: Readonly<Record<StyleId, T>>, id: string | null | undefined): T {
  return map[knownStyle(id) ?? "western"];
}

/** The facts of a style; an unknown id reads as Western. */
export function styleUi(id: string | null | undefined): StyleUi {
  return byStyle(STYLE_UI, id);
}
