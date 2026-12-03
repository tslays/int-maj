/**
 * The Singapore beginner course: six lessons of a minute or so each
 * (`docs/LEARNING.md`). Lesson data only; `course.ts` plays it.
 *
 * Every line stays within `rules/singapore/RULES.md` (the private
 * `tslays/int-maj-rules`), said in our own words, and cites the rules it rests
 * on by S-number, as the guide does. The lessons teach the standard rules
 * only (1 tai to win, the 5-tai limit, the standard payments), never a
 * house-rule option (owner, 2026-12-03), and are dealt at the defaults
 * (`app/src/sg-rules.ts`), whatever the player has set.
 *
 *   tiles       the deal S-015; the suits S-002; the honours S-003; the
 *               flowers and animals S-004, S-005; bonus tiles never in a set
 *               and replaced from the end of the wall S-006, S-016
 *   aim         four sets and a pair S-050, bonus tiles not counted S-006;
 *               the chow S-022; the pung S-023; honours make no chow S-003;
 *               a turn's throw S-020
 *   turn        the dealer throws first S-015, S-020; play passes to the
 *               right S-010, S-020; a bonus tile drawn is set out and
 *               replaced S-030
 *   calls       pung from anyone, then a throw S-023; chow only from the
 *               player before you S-022; a concealed kong and its
 *               replacement S-024; a kong is paid at once S-040, S-041
 *   winning     the minimum tai S-051; a dragon pung S-063; winds,
 *               animals and own flowers S-060, S-061, S-064; a win on any
 *               discard S-025; the payment table and the limit S-100, S-101
 *   first-hand  a whole hand at Easy; a hand ends with a win or at the last
 *               15 tiles S-017, S-025; instant payments S-031, S-040
 *
 * The deals are stacked (`StackedDeal`), every seat's where the others' tiles
 * matter, so each lesson plays the same way every time and no bot holds a
 * bonus tile that would pay out in the middle of a lesson.
 * `test/table/course.test.ts` plays every lesson through on the engine and
 * checks the tai and the payment the winning lesson states.
 */

import type { StyleCourse } from "./course.ts";
import { SINGAPORE_ADVANCED } from "./course-singapore-advanced.ts";
import { SINGAPORE_SWITCH } from "./course-singapore-switch.ts";

const NEXT = { next: true } as const;

export const SINGAPORE_COURSE: StyleCourse = {
  style: "singapore",
  advanced: SINGAPORE_ADVANCED,
  switch: SINGAPORE_SWITCH,
  lessons: [
    {
      id: "tiles",
      name: "The tiles",
      seed: "course-singapore-tiles",
      stack: {
        hands: {
          E: ["b2", "b5", "b8", "o3", "o5", "o7", "c1", "c4", "c9", "wE", "dR", "dG", "f1", "a1"],
          S: ["b1", "b1", "b3", "b4", "b6", "b7", "b9", "o1", "o2", "o4", "o6", "c2", "c3"],
          W: ["b1", "b3", "b4", "b6", "b7", "b9", "o1", "o2", "o4", "o6", "o8", "c5", "c6"],
          N: ["c2", "c3", "c5", "c6", "c7", "c8", "o8", "o9", "b3", "b4", "wN", "wW", "dW"],
        },
        loose: ["wS", "dW"],
      },
      steps: [
        { say: "These are your tiles: as East, the dealer, you start with fourteen, the others with thirteen.", expect: NEXT, cite: ["S-015"] },
        { say: "There are three suits, numbered 1 to 9, four of each tile. The first is bamboo: your 2, 5 and 8.", expect: { show: ["b2", "b5", "b8"] }, cite: ["S-002"] },
        { say: "The second suit is circles: your 3, 5 and 7.", expect: { show: ["o3", "o5", "o7"] }, cite: ["S-002"] },
        { say: "The third suit is characters: your 1, 4 and 9.", expect: { show: ["c1", "c4", "c9"] }, cite: ["S-002"] },
        { say: "Winds and dragons are the honours, four of each and with no numbers: your East wind and two dragons.", expect: { show: ["wE", "dR", "dG"] }, cite: ["S-003"] },
        { say: "Your flower and your animal went beside your hand, and tiles from the end of the wall replaced them.", expect: NEXT, cite: ["S-006", "S-016"] },
        { say: "These bonus tiles are never part of a set: eight flowers, 1 to 4 in red and in blue, and four animals.", expect: NEXT, cite: ["S-004", "S-005", "S-006"] },
      ],
    },
    {
      id: "aim",
      name: "The aim",
      seed: "course-singapore-aim",
      stack: {
        hands: {
          E: ["c2", "c3", "c4", "o6", "o7", "o8", "b5", "b5", "b5", "dG", "dG", "dG", "wS", "c9"],
          S: ["b1", "b2", "b3", "b4", "b6", "b7", "b8", "b9", "o1", "o2", "o3", "o4", "c5"],
          W: ["c1", "c1", "c6", "c7", "c8", "o1", "o2", "o3", "o5", "o9", "o9", "b1", "b2"],
          N: ["c5", "c6", "c7", "c8", "o4", "o5", "b3", "b4", "b6", "b7", "wN", "wN", "wW"],
        },
      },
      steps: [
        { say: "To win, be the first to make fourteen tiles into four sets and a pair; bonus tiles do not count.", expect: NEXT, cite: ["S-050", "S-006"] },
        { say: "A chow is a run of three in one suit: your 2, 3 and 4 of characters.", expect: { show: ["c2", "c3", "c4"] }, cite: ["S-022"] },
        { say: "Mix the suits as you like, with as many chows as you like: here is a run of circles.", expect: { show: ["o6", "o7", "o8"] }, cite: ["S-050"] },
        { say: "A pung is three alike: your three 5 bamboo.", expect: { show: ["b5"] }, cite: ["S-023"] },
        { say: "Winds and dragons make pungs, never runs: your three green dragons.", expect: { show: ["dG"] }, cite: ["S-003", "S-023"] },
        { say: "The 9 character fits no set: throw it.", expect: { act: "Discard", tile: "c9" }, cite: ["S-020"] },
        { say: "Your four sets are made: a second South wind would be the pair that wins.", expect: NEXT, cite: ["S-050"] },
      ],
    },
    {
      id: "turn",
      name: "A turn",
      seed: "course-singapore-turn",
      stack: {
        hands: {
          E: ["c1", "c1", "c1", "c3", "c4", "c5", "c7", "c7", "dG", "dG", "dG", "o2", "o9", "wN"],
          S: ["b1", "b1", "b2", "b2", "b4", "b5", "b6", "b7", "b7", "b9", "b9", "b9", "c2"],
          W: ["o1", "o1", "o3", "o4", "o5", "o5", "o6", "o7", "o8", "o8", "o9", "wS", "dR"],
          N: ["c2", "c2", "c3", "c4", "c5", "c6", "c6", "c8", "c8", "c8", "c9", "c9", "c9"],
        },
        draws: ["b3", "o2", "wW", "f3"],
        loose: ["b8"],
      },
      throws: { S: ["b3"], W: ["o2"], N: ["wW"] },
      steps: [
        { say: "You are East, the dealer, so you hold fourteen tiles and throw first.", expect: NEXT, cite: ["S-015", "S-020"] },
        { say: "Throw the North wind: tap it to lift it, then tap it again.", expect: { act: "Discard", tile: "wN" }, cite: ["S-020"] },
        { say: "Play passes to your right: South, then West and North each draw a tile and throw one.", expect: NEXT, cite: ["S-010", "S-020"] },
        { say: "You drew a flower: it went beside your hand and a tile from the end of the wall replaced it. Throw that 8 bamboo.", expect: { act: "Discard", tile: "b8" }, cite: ["S-020", "S-030"] },
        { say: "A bonus tile is never thrown: each one you draw is set out and replaced, so you always throw a playing tile.", expect: NEXT, cite: ["S-030"] },
      ],
    },
    {
      id: "calls",
      name: "Calls",
      seed: "course-singapore-calls",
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
        { say: "You can take another player's throw to finish a set. First, throw the West wind.", expect: { act: "Discard", tile: "wW" }, cite: ["S-020"] },
        { say: "South threw a 5 character and you hold two: tap Pung. Anyone's throw can make your pung.", expect: { act: "Claim", kind: "pung" }, cite: ["S-023"] },
        { say: "The pung lies face up. After a call you throw, without drawing: throw the 1 circle.", expect: { act: "Discard", tile: "o1" }, cite: ["S-023"] },
        { say: "North, who plays just before you, threw a 4 character. Only that player's throw makes a chow: tap Chow.", expect: { act: "Claim", kind: "chow" }, cite: ["S-022"] },
        { say: "Throw the South wind.", expect: { act: "Discard", tile: "wS" }, cite: ["S-022"] },
        { say: "You drew the fourth 9 bamboo: four alike are a kong. Tap Kong.", expect: { act: "ConcealedKong", tile: "b9" }, cite: ["S-024"] },
        { say: "A kong counts as three tiles, so a replacement came from the end of the wall, and each of the others paid you for it.", expect: NEXT, cite: ["S-021", "S-024", "S-040"] },
      ],
    },
    {
      id: "winning",
      name: "Winning",
      seed: "course-singapore-winning",
      stack: {
        hands: {
          E: ["dR", "dR", "dR", "c2", "c3", "c4", "b5", "b6", "b7", "o3", "o4", "o5", "wS", "b9"],
          S: ["b1", "b1", "b2", "b3", "b4", "o6", "o6", "o7", "o8", "c6", "c7", "c8", "c9"],
          W: ["b2", "b3", "b4", "b6", "b6", "b6", "o5", "o5", "o7", "o7", "o9", "o9", "wS"],
          N: ["o1", "o1", "o1", "o2", "o3", "o4", "b8", "b8", "c1", "c1", "dW", "dW", "wN"],
        },
        draws: ["o8", "b2"],
      },
      throws: { S: ["o8"], W: ["wS"] },
      steps: [
        { say: "A winning hand must also be worth at least 1 tai: a hand with none cannot be declared.", expect: NEXT, cite: ["S-051"] },
        { say: "A pung of dragons is 1 tai: your three red dragons give this hand its tai.", expect: { show: ["dR"] }, cite: ["S-063"] },
        { say: "A pung of your seat's or the round's wind is 1 tai too, and so is each animal and each flower of your seat's number.", expect: NEXT, cite: ["S-060", "S-061", "S-064"] },
        { say: "Throw the 9 bamboo: one more South wind then completes your hand.", expect: { act: "Discard", tile: "b9" }, cite: ["S-050"] },
        { say: "West threw the South wind. A winning tile may come from anyone's throw: tap Mah Jong.", expect: { act: "Claim", kind: "mahjong" }, cite: ["S-025", "S-026"] },
        { say: "One tai: West, who threw it, pays you 2 and the others 1 each. Each more tai doubles it, up to the 5-tai limit.", expect: NEXT, cite: ["S-100", "S-101"] },
      ],
    },
    {
      id: "first-hand",
      name: "Your first hand",
      seed: "course-singapore-first-hand",
      stack: {
        hands: { E: ["c2", "c3", "c4", "c6", "c6", "c7", "c8", "c9", "dR", "dR", "wE", "wE", "b3", "o7"] },
      },
      steps: [
        { say: "Now a whole hand against three Easy bots, with no more steps: play it your way.", expect: NEXT, cite: ["S-020"] },
        { say: "Make four sets and a pair worth at least 1 tai: a pung of your red dragons or East winds gives it.", expect: { play: true }, cite: ["S-050", "S-051", "S-063", "S-064"] },
        { say: "A hand ends when someone goes Mah Jong, or with no winner when only the last 15 tiles are left.", expect: NEXT, cite: ["S-017", "S-025"] },
        { say: "One more thing: kongs and some pairs and sets of bonus tiles are paid at once, by each of the others, whoever wins.", expect: NEXT, cite: ["S-031", "S-040"] },
      ],
    },
  ],
};
