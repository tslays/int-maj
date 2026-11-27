/**
 * The index of all hands for Singapore: every element a win can show, with its
 * tai, a short line in our own words and example tiles (rules/singapore/RULES.md,
 * Part II). The names, tai and rule numbers come from `TAI_ELEMENTS` in
 * `tai.ts`, the list of what `scoreWin` can emit, so the index and the scoring
 * cannot drift apart; this file adds only how each is shown: its heading, its
 * line and its tiles. `hand-index.test.ts` fails when an element has no entry
 * here, or an entry names none, and scores the example hands.
 */

import { TAI_ELEMENTS, type TaiElementInfo } from "./tai.ts";

export type SingaporeHandGroupId = "bonus" | "sets" | "hands" | "limit" | "won";

export interface SingaporeHandGroup {
  readonly id: SingaporeHandGroupId;
  readonly name: string;
}

/** The headings the index filters by, in the order of the rules. */
export const SINGAPORE_HAND_GROUPS: readonly SingaporeHandGroup[] = [
  { id: "bonus", name: "Bonus tiles" },
  { id: "sets", name: "Sets of value" },
  { id: "hands", name: "Hands" },
  { id: "limit", name: "Limit hands" },
  { id: "won", name: "How you win" },
];

/** What the index adds to an element of `tai.ts`: where it is filed, a line for players, and tiles that show it. */
interface Presentation {
  readonly group: SingaporeHandGroupId;
  readonly text: string;
  /**
   * Tile keys. A hand lists its 14 winning tiles, then any bonus tiles it
   * needs; the others list the tiles that make the element.
   */
  readonly example: readonly string[];
}

const PRESENTATION: Readonly<Record<string, Presentation>> = {
  animal: {
    group: "bonus",
    text: "Each animal tile you collect pays 1 tai.",
    example: ["a1"],
  },
  "all-animals": {
    group: "bonus",
    text: "All four animals: 1 more tai on top of the four, 5 in all.",
    example: ["a1", "a2", "a3", "a4"],
  },
  "own-flower": {
    group: "bonus",
    text: "A flower or season numbered like your seat (East 1, South 2, West 3, North 4): 1 tai each, 2 for both. The others score nothing.",
    example: ["f1", "s1"],
  },
  "flower-set": {
    group: "bonus",
    text: "All four red flowers: 1 tai for the set, and 1 more for your own flower in it.",
    example: ["f1", "f2", "f3", "f4"],
  },
  "season-set": {
    group: "bonus",
    text: "All four blue flowers: 1 tai for the set, and 1 more for your own flower in it.",
    example: ["s1", "s2", "s3", "s4"],
  },
  "dragon-pong": {
    group: "sets",
    text: "A pong or kong of any dragon, open or concealed: 1 tai each.",
    example: ["dR", "dR", "dR"],
  },
  "seat-wind": {
    group: "sets",
    text: "A pong or kong of the wind you sit at: 1 tai. When your seat wind is also the prevailing wind, it pays 2.",
    example: ["wE", "wE", "wE"],
  },
  "prevailing-wind": {
    group: "sets",
    text: "A pong or kong of the wind of the round: 1 tai. A pong of each wind pays both.",
    example: ["wS", "wS", "wS"],
  },
  "lesser-sequence": {
    group: "hands",
    text: "Four chows and a plain pair like a Sequence Hand, but you collected a bonus tile that scores nothing: 1 tai.",
    example: ["b1", "b2", "b3", "b4", "b5", "b6", "c2", "c3", "c4", "c9", "c9", "o6", "o7", "o8", "f2"],
  },
  sequence: {
    group: "hands",
    text: "Four chows and a pair that is no dragon and no value wind, with no bonus tile. A discard must complete a two-sided wait.",
    example: ["b1", "b2", "b3", "b4", "b5", "b6", "c2", "c3", "c4", "c9", "c9", "o6", "o7", "o8"],
  },
  triplets: {
    group: "hands",
    text: "Four pongs or kongs and a pair, open or concealed.",
    example: ["b1", "b1", "b1", "b5", "b5", "b5", "c4", "c4", "c4", "c9", "c9", "o7", "o7", "o7"],
  },
  "half-flush": {
    group: "hands",
    text: "One suit plus winds or dragons, and nothing from another suit.",
    example: ["b1", "b2", "b3", "b4", "b5", "b5", "b5", "b6", "b7", "b8", "b9", "wN", "wN", "wN"],
  },
  "full-flush": {
    group: "hands",
    text: "Tiles of one suit only, with no winds or dragons.",
    example: ["b1", "b2", "b3", "b2", "b3", "b4", "b4", "b5", "b6", "b7", "b7", "b7", "b9", "b9"],
  },
  "mixed-terminals": {
    group: "hands",
    text: "Only pongs and a pair of 1s, 9s, winds and dragons. It adds 2 to the Triplets Hand's 2, 4 in all.",
    example: ["b1", "b1", "b1", "c9", "c9", "c9", "o1", "o1", "o1", "wS", "wS", "wS", "dR", "dR"],
  },
  "pure-green": {
    group: "hands",
    text: "Only the green tiles: Bamboo 2, 3, 4, 6, 8 and the Green Dragon. It takes the place of a flush. A table may make it a limit hand, or leave it out.",
    example: ["b2", "b2", "b3", "b3", "b4", "b4", "b6", "b6", "b6", "b8", "b8", "b8", "dG", "dG"],
  },
  "three-lesser-scholars": {
    group: "hands",
    text: "Pongs of two dragons and a pair of the third. It adds 1 to the two dragon pongs' 2, 3 in all.",
    example: ["b2", "b3", "b4", "c5", "c6", "c7", "dR", "dR", "dR", "dG", "dG", "dG", "dW", "dW"],
  },
  "four-lesser-blessings": {
    group: "hands",
    text: "Pongs of three winds and a pair of the fourth. It adds 2 to any value winds and the Half Flush it nearly always is.",
    example: ["b2", "b3", "b4", "wE", "wE", "wS", "wS", "wS", "wW", "wW", "wW", "wN", "wN", "wN"],
  },
  "full-flush-sequence": {
    group: "limit",
    text: "A Full Flush made of chows only, as a Sequence Hand. With a bonus tile it is a Lesser Sequence Hand and pays 5 tai.",
    example: ["b1", "b2", "b3", "b2", "b3", "b4", "b4", "b5", "b5", "b5", "b6", "b7", "b8", "b9"],
  },
  "full-flush-triplets": {
    group: "limit",
    text: "A Full Flush made of pongs and a pair.",
    example: ["b1", "b1", "b1", "b3", "b3", "b3", "b5", "b5", "b5", "b7", "b7", "b7", "b9", "b9"],
  },
  "pure-terminals": {
    group: "limit",
    text: "Pongs and a pair of 1s and 9s only, with no winds or dragons.",
    example: ["b1", "b1", "b1", "b9", "b9", "b9", "c1", "c1", "c1", "o9", "o9", "o9", "c9", "c9"],
  },
  "all-honours": {
    group: "limit",
    text: "Pongs and a pair of winds and dragons only.",
    example: ["wS", "wS", "wS", "wW", "wW", "wW", "wN", "wN", "dR", "dR", "dR", "dG", "dG", "dG"],
  },
  "three-great-scholars": {
    group: "limit",
    text: "Pongs or kongs of all three dragons. It scores the limit once you win with it.",
    example: ["b2", "b3", "b4", "c5", "c5", "dR", "dR", "dR", "dG", "dG", "dG", "dW", "dW", "dW"],
  },
  "four-great-blessings": {
    group: "limit",
    text: "Pongs or kongs of all four winds.",
    example: ["b2", "b2", "wE", "wE", "wE", "wS", "wS", "wS", "wW", "wW", "wW", "wN", "wN", "wN"],
  },
  "nine-gates": {
    group: "limit",
    text: "Concealed 1-1-1, 2 to 8 and 9-9-9 of one suit, and any tile of that suit to win.",
    example: ["b1", "b1", "b1", "b2", "b3", "b4", "b5", "b5", "b6", "b7", "b8", "b9", "b9", "b9"],
  },
  "thirteen-wonders": {
    group: "limit",
    text: "One of each 1 and 9 of the suits, the four winds and the three dragons, and a second of any of them. It can rob a kong, and it is paid as a self-draw however you win.",
    example: ["b1", "b9", "c1", "c9", "o1", "o9", "wE", "wS", "wW", "wN", "dR", "dG", "dW", "dW"],
  },
  "hidden-treasure": {
    group: "limit",
    text: "Four concealed pongs or kongs and a pair, won by drawing the last tile yourself. A win on a discard does not count.",
    example: ["b2", "b2", "b2", "c5", "c5", "c5", "o8", "o8", "o8", "wN", "wN", "wN", "dR", "dR"],
  },
  "eighteen-arhats": {
    group: "limit",
    text: "Four kongs and a pair.",
    example: ["b2", "b2", "b2", "b2", "c5", "c5", "c5", "c5", "o8", "o8", "o8", "o8", "dR", "dR", "dR", "dR", "b9", "b9"],
  },
  "eight-flowers": {
    group: "limit",
    text: "All eight flowers and seasons are yours: you win at once.",
    example: ["f1", "f2", "f3", "f4", "s1", "s2", "s3", "s4"],
  },
  "robbing-the-eighth": {
    group: "limit",
    text: "You hold seven flowers and seasons and another player shows the eighth: you win with it, and they pay as the shooter.",
    example: ["f1", "f2", "f3", "f4", "s1", "s2", "s3"],
  },
  heavenly: {
    group: "limit",
    text: "The dealer wins on the 14 tiles dealt, once any bonus tiles are replaced and before the first discard.",
    example: ["b1", "b2", "b3", "c4", "c5", "c6", "o7", "o8", "o9", "b9", "b9", "b9", "dR", "dR"],
  },
  earthly: {
    group: "limit",
    text: "A player who is not the dealer wins before their first discard, before anyone has claimed a tile.",
    example: ["b1", "b2", "b3", "c4", "c5", "c6", "o7", "o8", "o9", "b9", "b9", "b9", "dR", "dR"],
  },
  "kong-on-kong": {
    group: "limit",
    text: "You make a kong, the replacement tile makes a second kong, and the next replacement wins. It needs another tai to meet the minimum.",
    example: ["b5", "b5", "b5", "b5", "c7", "c7", "c7", "c7"],
  },
  "flower-replacement": {
    group: "won",
    text: "You win on the tile that replaces a flower, season or animal, however many came in a row: 1 tai. It needs another tai to meet the minimum.",
    example: ["f3"],
  },
  "kong-replacement": {
    group: "won",
    text: "You win on the tile that replaces a kong, whichever kind: 1 tai. It needs another tai to meet the minimum.",
    example: ["c3", "c3", "c3", "c3"],
  },
  "robbing-kong": {
    group: "won",
    text: "You win on the tile another player adds to a pong to make a kong: 1 tai. It needs another tai to meet the minimum.",
    example: ["o4"],
  },
  "fully-concealed": {
    group: "won",
    text: "You made no open set (concealed kongs are fine) and drew the winning tile yourself: 1 tai. It needs another tai to meet the minimum, and a table can leave it out.",
    example: ["b2", "b3", "b4", "c3", "c4", "c5", "o5", "o6", "o7", "dR", "dR", "dR", "wS", "wS"],
  },
  "last-tile": {
    group: "won",
    text: "You win by drawing the last tile that can be drawn (the wall's reserve is not counted): 1 tai. It needs another tai to meet the minimum.",
    example: ["c5"],
  },
};

/** One entry of the index: an element of `tai.ts` with how the index shows it. */
export interface SingaporeHand extends TaiElementInfo {
  readonly group: SingaporeHandGroupId;
  readonly text: string;
  readonly example: readonly string[];
}

/** Every element, in the order of the rules, with its line and example tiles. */
export const SINGAPORE_HANDS: readonly SingaporeHand[] = TAI_ELEMENTS.map((element) => {
  const shown = PRESENTATION[element.id];
  if (shown === undefined) throw new Error(`the Singapore index has no entry for ${element.id}`);
  return { ...element, ...shown };
});

/** The payload of `GET /api/hands?style=singapore`. */
export function singaporeHandIndex(): {
  readonly style: "singapore";
  readonly groups: readonly SingaporeHandGroup[];
  readonly hands: readonly SingaporeHand[];
} {
  return { style: "singapore", groups: SINGAPORE_HAND_GROUPS, hands: SINGAPORE_HANDS };
}

/** The ids of the entries that have a line here: for the test that every element is listed and none is made up. */
export const INDEXED_IDS: readonly string[] = Object.keys(PRESENTATION);
