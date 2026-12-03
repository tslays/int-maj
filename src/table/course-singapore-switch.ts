/**
 * Singapore for a player who knows Western: one hand that plays only what
 * changes (`docs/LEARNING.md`, "What's different in this style"). Lesson data
 * only; `course.ts` plays it on the same frame as the other lessons.
 *
 * Every line is about Singapore and stays within `rules/singapore/RULES.md`
 * (the private `tslays/int-maj-rules`), said in our own words: what a Western
 * player may expect is said as their expectation, never as a Western rule, so
 * every `cite` is an S-number. The standard rules only, dealt at the defaults,
 * as every course is (owner, 2026-12-03).
 *
 *   paid at once   instant payments S-031; a dealt bite S-032, S-033;
 *                  a kong S-040, S-041
 *   the minimum    1 tai to win S-051; tai from bonus tiles and sets S-053,
 *                  S-060, S-063
 *   payment        doubling per tai, the thrower pays double S-101
 *   the rest       missed tiles S-027, paying for all S-110, the end of the
 *                  wall S-017: named only, the advanced course plays them
 *
 * Every seat's hand and the draws that matter are stacked, no bonus tile
 * among the bots', and every bot seat keeps a scripted throw while the
 * lesson lasts (so it lets every call go by). `test/table/course.test.ts`
 * plays it through and checks the payments it states.
 */

import type { Lesson } from "./course.ts";

const NEXT = { next: true } as const;

export const SINGAPORE_SWITCH: readonly Lesson[] = [
  {
    id: "from-western",
    name: "Coming from Western",
    from: "western",
    seed: "course-singapore-from-western",
    stack: {
      hands: {
        E: ["a1", "a2", "dR", "dR", "dR", "b9", "b9", "b9", "c2", "c3", "c4", "o5", "o6", "wN"],
        S: ["b1", "b2", "b4", "b5", "o1", "o2", "o8", "c5", "c6", "c8", "wE", "wS", "c9"],
        W: ["b1", "b2", "b4", "b5", "o1", "o2", "o8", "c5", "c6", "c8", "wE", "wS", "dG"],
        N: ["b3", "b6", "b6", "o3", "o7", "o9", "o9", "c4", "c7", "c9", "dW", "dW", "wS"],
      },
      draws: ["dG", "b3", "c1", "b9"],
      loose: ["o7", "wW", "c9"],
    },
    throws: { S: ["wS", "c9"], W: ["dG", "wE"], N: ["wS", "o3"] },
    steps: [
      { say: "The tiles, sets and turns are as you know them. This hand plays only what changes.", expect: NEXT, cite: ["S-050"] },
      { say: "Four animals join the flowers. Like a flower, each is set out and replaced: your Cat and Mouse.", expect: NEXT, cite: ["S-006", "S-016"] },
      {
        say: "Some sets are paid the moment they are made, win or lose: Cat and Mouse dealt to you already paid 4 from each.",
        expect: NEXT,
        cite: ["S-031", "S-032", "S-033"],
      },
      { say: "Throw the North wind.", expect: { act: "Discard", tile: "wN" }, cite: ["S-020"] },
      { say: "You drew the fourth 9 bamboo: tap Kong to reveal all four.", expect: { act: "ConcealedKong", tile: "b9" }, cite: ["S-024"] },
      { say: "A kong is paid at once too: revealed from your hand, 4 from each of the others.", expect: NEXT, cite: ["S-040", "S-041", "S-033"] },
      { say: "Throw the West wind: a 9 character now completes your hand.", expect: { act: "Discard", tile: "wW" }, cite: ["S-020", "S-050"] },
      {
        say: "A hand needs at least 1 tai to be declared. Your red dragons give 1 tai and each animal 1 more.",
        expect: { show: ["dR"] },
        cite: ["S-051", "S-053", "S-060", "S-063"],
      },
      { say: "South threw a 9 character: tap Mah Jong.", expect: { act: "Claim", kind: "mahjong" }, cite: ["S-025"] },
      { say: "Each tai doubles the payment: at 3 tai South, who threw the tile, pays you 8 and the others 4 each.", expect: NEXT, cite: ["S-101"] },
      {
        say: "Missed tiles, paying for all and the end of the wall change too: each has its lesson in the advanced course.",
        expect: NEXT,
        cite: ["S-027", "S-110", "S-017"],
      },
    ],
  },
];
