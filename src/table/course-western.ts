/**
 * The Western beginner course: six lessons of a minute or so each
 * (`docs/LEARNING.md`). Lesson data only; `course.ts` plays it.
 *
 * Every line stays within `rules/RULES.md` (the private `tslays/int-maj-rules`),
 * said in our own words, and cites the rules it rests on, as the guide does:
 *
 *   tiles       the set R-001-R-004, R-006-R-008; bonus tiles R-011, R-041;
 *               the deal R-040
 *   aim         four sets and a pair R-016, R-021; the sets R-051; the
 *               ordinary hand R-019; honours R-002
 *   turn        East deals and throws first R-040, R-044; a turn R-045; the
 *               order of play R-044; a dead tile R-024
 *   calls       pung from anyone R-045, R-052; after a call, a throw R-052;
 *               chow only from the player on your left (the discarder's
 *               right) R-060, R-061; a concealed kong and its loose tile
 *               R-055, R-057, R-039
 *   winning     fishing R-067; a winning tile from any discard R-022, R-068;
 *               the winner shows the hand R-023; payment R-076, R-077
 *   first-hand  a whole hand at Easy; a hand ends with a win or an empty
 *               wall R-073, R-074
 *
 * The deals are stacked (`StackedDeal`): your hand, the others' hands where
 * their throws matter, and the draws, so each lesson plays the same way every
 * time. `test/table/course.test.ts` plays every lesson through on the engine.
 */

import type { StyleCourse } from "./course.ts";
import { WESTERN_ADVANCED } from "./course-western-advanced.ts";

const NEXT = { next: true } as const;

export const WESTERN_COURSE: StyleCourse = {
  style: "western",
  advanced: WESTERN_ADVANCED,
  lessons: [
    {
      id: "tiles",
      name: "The tiles",
      seed: "course-western-tiles",
      stack: {
        hands: { E: ["f1", "b2", "b5", "b8", "o3", "o5", "o7", "c1", "c4", "c9", "wE", "wS", "dR", "dG"] },
        loose: ["dW"],
      },
      steps: [
        { say: "These are your tiles: as East, the dealer, you start with fourteen, the others with thirteen.", expect: NEXT, cite: ["R-015", "R-040"] },
        { say: "There are three suits, numbered 1 to 9. The first is bamboo: tap a bamboo tile.", expect: { lift: ["b2", "b5", "b8"] }, reply: "Yes: your bamboos, the 2, 5 and 8.", cite: ["R-002", "R-003"] },
        { say: "The second suit is circles: tap a circle.", expect: { lift: ["o3", "o5", "o7"] }, reply: "Yes: your circles, the 3, 5 and 7.", cite: ["R-002", "R-003"] },
        { say: "The third suit is characters: tap a character.", expect: { lift: ["c1", "c4", "c9"] }, reply: "Yes: your characters, the 1, 4 and 9.", cite: ["R-002", "R-003"] },
        { say: "There are four of every suit tile; the 1s and 9s, the terminals, are worth more.", expect: NEXT, cite: ["R-003", "R-004"] },
        { say: "Winds and dragons are the honours, four of each, with no numbers: tap the red dragon.", expect: { lift: ["dR"] }, reply: "Yes: the red dragon, an honour.", cite: ["R-002", "R-006", "R-007"] },
        { say: "Your flower went beside your hand and a new tile replaced it: flowers and seasons only add to the score.", expect: NEXT, cite: ["R-008", "R-011", "R-041"] },
      ],
    },
    {
      id: "aim",
      name: "The aim",
      seed: "course-western-aim",
      stack: {
        hands: { E: ["c2", "c3", "c4", "c6", "c6", "c6", "c9", "c9", "c9", "dR", "dR", "dR", "wE", "b5"] },
      },
      steps: [
        { say: "To win, be the first to make fourteen tiles into four sets and a pair.", expect: NEXT, cite: ["R-016", "R-021"] },
        { say: "A pung is three alike: tap one of your 6 characters.", expect: { lift: ["c6"] }, reply: "Yes: three 6 characters, a pung.", cite: ["R-051"] },
        { say: "A chow is a run of three in one suit: tap the 3 character in the middle of yours.", expect: { lift: ["c3"], set: ["c2", "c3", "c4"] }, reply: "Yes: 2, 3 and 4 of characters, a chow.", cite: ["R-051"] },
        { say: "Winds and dragons make pungs too, but never runs: tap a red dragon.", expect: { lift: ["dR"] }, reply: "Yes: three red dragons, a pung of honours.", cite: ["R-002", "R-051"] },
        { say: "In an ordinary hand the suit tiles are all one suit, with one chow at most: throw the 5 bamboo.", expect: { act: "Discard", tile: "b5" }, cite: ["R-019"] },
        { say: "Your four sets are made: a second East wind would be the pair that wins.", expect: NEXT, cite: ["R-016", "R-021"] },
      ],
    },
    {
      id: "turn",
      name: "A turn",
      seed: "course-western-turn",
      stack: {
        hands: {
          E: ["c1", "c1", "c1", "c3", "c4", "c5", "c7", "c7", "dG", "dG", "dG", "o2", "o9", "wN"],
          S: ["b1", "b1", "b2", "b2", "b3", "b4", "b5", "b6", "b7", "b7", "b9", "b9", "b9"],
          W: ["o1", "o1", "o3", "o4", "o5", "o5", "o6", "o7", "o8", "o8", "o9", "wS", "dR"],
          N: ["c2", "c2", "c3", "c4", "c5", "c6", "c6", "c8", "c8", "c8", "c9", "c9", "c9"],
        },
        draws: ["b3", "o2", "c4", "b8"],
      },
      throws: { S: ["b3"], W: ["o2"], N: ["c4"] },
      steps: [
        { say: "You are East, the dealer, so you hold fourteen tiles and throw first.", expect: NEXT, cite: ["R-040", "R-044"] },
        { say: "Throw the North wind: tap it to lift it, then tap it again.", expect: { act: "Discard", tile: "wN" }, cite: ["R-044"] },
        { say: "Play goes on to South, West and North: each draws a tile from the wall and throws one.", expect: NEXT, cite: ["R-044", "R-045"] },
        { say: "Your turn again: the game drew the 8 bamboo for you. Throw it.", expect: { act: "Discard", tile: "b8" }, cite: ["R-045"] },
        { say: "A tile nobody takes is dead: it stays in the middle for the rest of the hand.", expect: NEXT, cite: ["R-024"] },
      ],
    },
    {
      id: "calls",
      name: "Calls",
      seed: "course-western-calls",
      stack: {
        hands: {
          E: ["c2", "c3", "c5", "c5", "c8", "b9", "b9", "b9", "o1", "dR", "dR", "dR", "wW", "wS"],
          S: ["o4", "o4", "o5", "o5", "o6", "o6", "o7", "o8", "o8", "o9", "o9", "o9", "c5"],
          W: ["b1", "b1", "b2", "b2", "b3", "b3", "b4", "b5", "b6", "b7", "b7", "b8", "b8"],
          N: ["c1", "c1", "c1", "c6", "c6", "c7", "c7", "c7", "c8", "c9", "c9", "c9", "c4"],
        },
        draws: ["o5", "wN", "wE", "c6", "dG", "wN", "wE", "b9"],
        loose: ["c7"],
      },
      throws: { S: ["c5", "wN", "dG"], W: ["wE", "wN"], N: ["c4", "wE"] },
      steps: [
        { say: "You can take another player's throw to finish a set. First, throw the West wind.", expect: { act: "Discard", tile: "wW" }, cite: ["R-045"] },
        { say: "South threw a 5 character and you hold two: tap Pung. Anyone's throw can make your pung.", expect: { act: "Claim", kind: "pung" }, cite: ["R-045", "R-052"] },
        { say: "The pung lies face up. After a call you throw, as in any turn: throw the 1 circle.", expect: { act: "Discard", tile: "o1" }, cite: ["R-052"] },
        { say: "North, on your left, threw a 4 character. Only the next player may chow a throw, except to win: tap Chow.", expect: { act: "Claim", kind: "chow" }, cite: ["R-060", "R-061"] },
        { say: "Throw the South wind.", expect: { act: "Discard", tile: "wS" }, cite: ["R-052", "R-060"] },
        { say: "You drew the fourth 9 bamboo: four alike are a kong. Tap Kong.", expect: { act: "ConcealedKong", tile: "b9" }, cite: ["R-057"] },
        { say: "A kong counts as three tiles, so you took a loose tile from the end of the wall to make up your hand.", expect: NEXT, cite: ["R-039", "R-055", "R-057"] },
      ],
    },
    {
      id: "winning",
      name: "Winning",
      seed: "course-western-winning",
      stack: {
        hands: {
          E: ["c1", "c1", "c1", "c5", "c6", "c7", "c9", "c9", "c9", "dG", "dG", "dG", "wS", "b4"],
          S: ["b1", "b2", "b3", "b5", "b6", "b7", "o2", "o3", "o4", "o6", "o6", "o8", "o8"],
          W: ["b2", "b3", "b4", "b6", "b6", "b6", "o5", "o5", "o7", "o7", "o9", "o9", "wS"],
          N: ["o1", "o1", "o1", "o3", "o4", "o5", "b8", "b8", "b9", "b9", "dW", "dW", "wN"],
        },
        draws: ["o8", "b2"],
      },
      throws: { S: ["o8"], W: ["wS"] },
      steps: [
        { say: "Throw the 4 bamboo: your thirteen tiles then need just one more tile to win.", expect: { act: "Discard", tile: "b4" }, cite: ["R-016", "R-067"] },
        { say: "One tile from Mah Jong is called fishing, and showing it can score; the advanced course explains. For now, tap Don't announce.", expect: { act: "Pass" }, cite: ["R-067"] },
        { say: "West threw the South wind you wait for. A winning tile may come from anyone's throw: tap Mah Jong.", expect: { act: "Claim", kind: "mahjong" }, cite: ["R-022", "R-068"] },
        { say: "You won: your hand is shown, and every other player pays you. East pays and receives double.", expect: NEXT, cite: ["R-023", "R-076", "R-077"] },
      ],
    },
    {
      id: "first-hand",
      name: "Your first hand",
      seed: "course-western-first-hand",
      stack: {
        hands: { E: ["c2", "c3", "c4", "c6", "c6", "c7", "c8", "c9", "dR", "dR", "wE", "wE", "b3", "o7"] },
      },
      steps: [
        { say: "Now a whole hand against three Easy bots, with no more steps: play it your way.", expect: NEXT, cite: ["R-016", "R-045"] },
        { say: "Aim for four sets and a pair, in one suit with winds and dragons. Throw what does not fit.", expect: { play: true }, cite: ["R-016", "R-019"] },
        { say: "A hand ends when someone goes Mah Jong, or with no winner when the wall runs out.", expect: NEXT, cite: ["R-073", "R-074"] },
      ],
    },
  ],
};
