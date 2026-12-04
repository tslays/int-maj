/**
 * The Riichi beginner course: six lessons of a minute or so each
 * (`docs/LEARNING.md`). Lesson data only; `course.ts` plays it.
 *
 * Every line stays within `rules/riichi/RULES.md` (the private
 * `tslays/int-maj-rules`), said in our own words, and cites the rules it rests
 * on by J-number. The lessons teach the Casual preset, the default, and never
 * a Tournament or Custom switch (owner, 2026-12-04): they are dealt at
 * Casual whatever the player has set.
 *
 *   tiles       the deal J-013; the suits and honours J-001; the red fives
 *               J-003; no flowers J-001; the dead wall and the dora
 *               indicator J-014, J-015
 *   aim         four sets and a pair J-052; the chow and the pung J-021;
 *               a hand needs a yaku J-052; the dragon pung, riichi and all
 *               simples J-100; a turn's throw J-020
 *   turn        the dealer throws first J-013, J-020; play passes
 *               anticlockwise J-012; the pond in rows of six J-020
 *   calls       pung from anyone and chow from the player before you J-021;
 *               no throwing back the tile you took J-023; a call opens the
 *               hand, so no riichi J-040; a concealed kong, its replacement
 *               and a new indicator J-030, J-032
 *   winning     riichi on a closed ready hand and its stick J-040; the
 *               locked hand J-042; a win on your own draw J-052; riichi
 *               and menzen tsumo J-100; the payment J-132 and the stick
 *               back J-085
 *   first-hand  a whole hand at Easy; a hand ends with a win or a draw, the
 *               ready players paid at the draw J-080, J-081; dora and
 *               furiten, for the advanced course J-060, J-051
 *
 * The deals are stacked (`StackedDeal`), every seat's where the others' tiles
 * matter, so each lesson plays the same way every time: no bot is near
 * ready, nobody may end the hand with nine terminals, and the first throws
 * are never four of one wind. The dora indicator is not stacked: it comes
 * from the seed, chosen so that the winning hand holds no dora.
 * `test/table/course.test.ts` plays every lesson through on the engine and
 * checks the yaku and the payment the winning lesson states.
 */

import type { StyleCourse } from "./course.ts";
import { RIICHI_ADVANCED } from "./course-riichi-advanced.ts";

const NEXT = { next: true } as const;

export const RIICHI_COURSE: StyleCourse = {
  style: "riichi",
  advanced: RIICHI_ADVANCED,
  lessons: [
    {
      id: "tiles",
      name: "The tiles",
      seed: "course-riichi-tiles",
      stack: {
        hands: {
          E: ["b2", "b0", "b8", "o3", "o5", "o7", "c1", "c4", "c9", "wE", "wS", "dR", "dG", "dW"],
          S: ["b1", "b1", "b3", "b4", "b6", "b7", "b9", "o1", "o2", "o4", "o6", "c2", "c3"],
          W: ["b1", "b3", "b4", "b6", "b7", "b9", "o1", "o2", "o4", "o6", "o8", "c5", "c6"],
          N: ["c2", "c3", "c5", "c6", "c7", "c8", "o8", "o9", "b3", "b4", "wN", "wW", "c7"],
        },
      },
      steps: [
        { say: "These are your tiles: as East, the dealer, you start with fourteen, the others with thirteen.", expect: NEXT, cite: ["J-013"] },
        { say: "There are three suits, numbered 1 to 9, four of each tile. The first is bamboo: your 2, 5 and 8.", expect: { show: ["b2", "b0", "b8"] }, cite: ["J-001"] },
        { say: "Your 5 bamboo is red: one 5 of each suit is, and it adds value to a winning hand.", expect: { show: ["b0"] }, cite: ["J-003"] },
        { say: "The second suit is circles: your 3, 5 and 7.", expect: { show: ["o3", "o5", "o7"] }, cite: ["J-001"] },
        { say: "The third suit is characters: your 1, 4 and 9.", expect: { show: ["c1", "c4", "c9"] }, cite: ["J-001"] },
        { say: "Winds and dragons are the honours, four of each with no numbers: your two winds and three dragons.", expect: { show: ["wE", "wS", "dR", "dG", "dW"] }, cite: ["J-001"] },
        { say: "There are no flowers or seasons: 136 tiles in all.", expect: NEXT, cite: ["J-001"] },
        { say: "The last fourteen tiles of the wall are the dead wall, out of play. The tile turned up there shows the dora: more on it later.", expect: NEXT, cite: ["J-014", "J-015"] },
      ],
    },
    {
      id: "aim",
      name: "The aim",
      seed: "course-riichi-aim",
      stack: {
        hands: {
          E: ["c2", "c3", "c4", "o6", "o7", "o8", "b5", "b5", "b5", "dR", "dR", "dR", "wS", "c9"],
          S: ["b1", "b2", "b3", "b4", "b6", "b7", "b8", "b9", "o1", "o2", "o3", "o4", "c5"],
          W: ["c1", "c1", "c6", "c7", "c8", "o1", "o2", "o3", "o5", "o9", "o9", "b1", "b2"],
          N: ["c5", "c6", "c7", "c8", "o4", "o5", "b3", "b4", "b6", "b7", "wN", "wN", "wW"],
        },
      },
      steps: [
        { say: "To win, be the first to make fourteen tiles into four sets and a pair.", expect: NEXT, cite: ["J-052"] },
        { say: "A chow is a run of three in one suit: your 2, 3 and 4 of characters.", expect: { show: ["c2", "c3", "c4"] }, cite: ["J-021", "J-052"] },
        { say: "Mix the suits as you like, with as many chows as you like: here is a run of circles.", expect: { show: ["o6", "o7", "o8"] }, cite: ["J-052"] },
        { say: "A pung is three alike: your three 5 bamboo.", expect: { show: ["b5"] }, cite: ["J-021", "J-052"] },
        { say: "Winds and dragons make pungs, never runs: your three red dragons.", expect: { show: ["dR"] }, cite: ["J-001", "J-052"] },
        { say: "The hand also needs a yaku, a scoring pattern: complete but with none, it cannot win.", expect: NEXT, cite: ["J-052"] },
        { say: "Your red dragon pung is a yaku. Riichi and a hand of only 2s to 8s are two more you will meet soon.", expect: NEXT, cite: ["J-100"] },
        { say: "The 9 character fits no set: throw it.", expect: { act: "Discard", tile: "c9" }, cite: ["J-020"] },
        { say: "Your four sets and their yaku are made: a second South wind would be the pair that wins.", expect: NEXT, cite: ["J-052"] },
      ],
    },
    {
      id: "turn",
      name: "A turn",
      seed: "course-riichi-turn",
      stack: {
        hands: {
          E: ["c1", "c1", "c1", "c3", "c4", "c5", "c7", "c7", "dG", "dG", "dG", "o2", "o5", "wN"],
          S: ["b1", "b1", "b2", "b2", "b4", "b5", "b6", "b7", "b7", "b9", "b9", "b9", "c2"],
          W: ["o1", "o1", "o3", "o4", "o5", "o5", "o6", "o7", "o8", "o8", "o9", "wS", "dR"],
          N: ["c2", "c2", "c3", "c4", "c5", "c6", "c6", "c8", "c8", "c8", "c9", "o9", "b9"],
        },
        draws: ["b3", "o2", "wW", "b8"],
      },
      throws: { S: ["b3"], W: ["o2"], N: ["wW"] },
      steps: [
        { say: "You are East, the dealer, so you hold fourteen tiles and throw first.", expect: NEXT, cite: ["J-013", "J-020"] },
        { say: "Throw the North wind: tap it to lift it, then tap it again.", expect: { act: "Discard", tile: "wN" }, cite: ["J-020"] },
        { say: "Play passes anticlockwise: South, then West and North each draw a tile and throw one.", expect: NEXT, cite: ["J-012", "J-020"] },
        { say: "Your turn again: you drew the 8 bamboo. It fits nothing, so throw it.", expect: { act: "Discard", tile: "b8" }, cite: ["J-020"] },
        { say: "Each throw stays in front of you, in order, in rows of six: everyone can read your discards.", expect: NEXT, cite: ["J-020"] },
      ],
    },
    {
      id: "calls",
      name: "Calls",
      seed: "course-riichi-calls",
      stack: {
        hands: {
          E: ["c2", "c3", "c5", "c5", "c8", "b9", "b9", "b9", "o1", "dR", "dR", "dR", "wW", "wS"],
          S: ["o2", "o4", "o4", "o6", "o8", "b1", "b4", "b6", "dW", "dW", "wS", "c5", "o9"],
          W: ["b1", "b2", "b4", "b6", "b7", "b8", "c2", "c6", "o2", "o5", "o8", "dW", "wS"],
          N: ["c1", "c1", "c7", "c7", "c9", "b3", "b5", "o1", "o3", "o7", "wN", "dG", "c4"],
        },
        draws: ["o3", "wN", "wE", "c6", "dG", "wN", "wE", "b9"],
        loose: ["c7"],
      },
      throws: { S: ["c5", "wN", "dG"], W: ["wE", "wN"], N: ["c4", "wE"] },
      steps: [
        { say: "You can take another player's throw to finish a set. First, throw the West wind.", expect: { act: "Discard", tile: "wW" }, cite: ["J-020"] },
        { say: "South threw a 5 character and you hold two: tap Pung. Anyone's throw can make your pung.", expect: { act: "Claim", kind: "pung" }, cite: ["J-021"] },
        { say: "The pung lies face up. After a call you throw without drawing, but never the tile you took: throw the 1 circle.", expect: { act: "Discard", tile: "o1" }, cite: ["J-021", "J-023"] },
        { say: "North, who plays just before you, threw a 4 character. Only that player's throw makes a chow: tap Chow.", expect: { act: "Claim", kind: "chow" }, cite: ["J-021"] },
        { say: "A call opens your hand, and an open hand cannot declare riichi: your red dragons are its yaku.", expect: NEXT, cite: ["J-040", "J-100"] },
        { say: "Throw the South wind.", expect: { act: "Discard", tile: "wS" }, cite: ["J-020"] },
        { say: "You drew the fourth 9 bamboo: four alike are a kong. Tap Kong.", expect: { act: "ConcealedKong", tile: "b9" }, cite: ["J-030"] },
        { say: "A kong counts as three tiles: a replacement came from the dead wall, and a second tile there turned up to show a dora.", expect: NEXT, cite: ["J-020", "J-030", "J-032"] },
      ],
    },
    {
      id: "winning",
      name: "Riichi and winning",
      seed: "course-riichi-winning",
      stack: {
        hands: {
          E: ["c1", "c2", "c3", "o4", "o5", "o6", "b7", "b8", "b9", "dW", "dW", "o3", "wN", "wW"],
          S: ["b1", "b1", "b2", "b3", "b4", "c6", "c6", "c7", "c8", "o7", "o8", "c9", "wS"],
          W: ["b2", "b3", "b4", "b6", "b6", "b6", "c5", "c5", "o9", "o9", "c7", "dG", "wS"],
          N: ["o7", "o7", "o8", "c4", "c4", "b5", "b6", "b8", "b8", "dR", "dR", "wE", "wE"],
        },
        draws: ["c2", "c3", "b9", "o2", "c1", "o9", "dG", "c9", "b1", "c4", "dR", "o1"],
      },
      throws: { S: ["c2", "c1", "b1"], W: ["c3", "o9", "c4"], N: ["b9", "dG", "dR"] },
      steps: [
        { say: "Riichi is a yaku any closed hand can make: call nothing, and declare it once you are one tile from winning.", expect: NEXT, cite: ["J-040", "J-100"] },
        { say: "Throw the West wind.", expect: { act: "Discard", tile: "wW" }, cite: ["J-020"] },
        { say: "You drew a 2 circle: throw the North wind and you are one tile from winning. Tap Riichi, then the North wind.", expect: { act: "Riichi", tile: "wN" }, cite: ["J-040"] },
        { say: "You put down a 1,000-point stick and turned your throw sideways: riichi is now your yaku.", expect: NEXT, cite: ["J-040", "J-100"] },
        { say: "Your hand is locked now: no more calls, and each tile you draw that does not win, you throw.", expect: NEXT, cite: ["J-042"] },
        { say: "This 9 character does not win: throw it.", expect: { act: "Discard", tile: "c9" }, cite: ["J-042"] },
        { say: "You drew a 1 circle, which completes your hand: tap Tsumo.", expect: { act: "Win" }, cite: ["J-052"] },
        { say: "Riichi, and a closed hand won on your own draw (menzen tsumo): two yaku, 2 han.", expect: NEXT, cite: ["J-100"] },
        { say: "As the dealer you take 1,000 from each player, and your riichi stick comes back to you.", expect: NEXT, cite: ["J-132", "J-085"] },
        { say: "A winning tile anyone throws wins too: you tap Ron, and the player who threw it pays it all.", expect: NEXT, cite: ["J-052", "J-132"] },
      ],
    },
    {
      id: "first-hand",
      name: "Your first hand",
      seed: "course-riichi-first-hand",
      stack: {
        hands: { E: ["c2", "c3", "c4", "c6", "c6", "o4", "o5", "o6", "b3", "b4", "dR", "dR", "wN", "o9"] },
      },
      steps: [
        { say: "Now a whole hand against three Easy bots, with no more steps: play it your way.", expect: NEXT, cite: ["J-020"] },
        { say: "Make four sets and a pair with a yaku: keep it closed for riichi, or build a red dragon pung.", expect: { play: true }, cite: ["J-040", "J-052", "J-100"] },
        { say: "A hand ends with a win, or when the wall runs out: then the players one tile from winning are paid by the others.", expect: NEXT, cite: ["J-080", "J-081"] },
        { say: "Two more ideas wait in the advanced course: dora, which add value, and furiten, which can stop a win on a throw.", expect: NEXT, cite: ["J-060", "J-051"] },
      ],
    },
  ],
};
