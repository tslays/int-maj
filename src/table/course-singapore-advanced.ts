/**
 * The Singapore advanced course: seven topic lessons of about 90 seconds,
 * each opened on its own and none locked (`docs/LEARNING.md`). Lesson data
 * only; `course.ts` plays it, as it plays the beginner course
 * (`course-singapore.ts`).
 *
 * Every line stays within `rules/singapore/RULES.md` (the private
 * `tslays/int-maj-rules`), said in our own words, and was checked against the
 * engine (`src/core/styles/singapore`). `cite` names the S-numbers (and the
 * H-numbers of the house rules) a line rests on. The lessons are dealt at the
 * default house rules (`app/src/sg-rules.ts`), whatever the player has set.
 *
 *   tai          where tai come from S-053; animals and own flowers S-060,
 *                S-061; dragon and wind pungs S-063, S-064; Half and Full
 *                Flush S-073, S-074; Triplets S-072, All Honours S-079; the
 *                limit S-100; the payment table S-101; tai for how you won
 *                S-052, Fully Concealed S-098 (H-5)
 *   kongs        paid at once, win or lose S-031, S-040; revealed or kept
 *                S-024, S-040; the rates S-033, S-041; robbed S-042; they
 *                stand S-132; the deal after a drawn hand S-130
 *   bites        the events S-031; dealt or drawn S-032; the rates S-033;
 *                their tai as well S-034, S-060, S-061; they stand S-132
 *   pay-all      one player pays the whole win S-110; the displays S-111;
 *                Three Lesser Scholars S-080; fresh tiles S-113, S-114
 *   missed       a missed discard S-027; a sacred discard S-028; a claim in
 *                breach is a false win S-140, never offered S-144
 *   dead-wall    the last 15 tiles S-017; replacements S-016; a drawn hand
 *                S-130, payments stand S-132; the last tile S-099, S-131
 *                (H-8); the fresh-tile zones S-043, S-113, S-114
 *   house-rules  Settings, Rules: the minimum H-1 (S-051), the limit H-2
 *                (S-100), the scale H-3 (S-033); the rest at their defaults
 *                H-4 to H-9
 *
 * "The bite and the throw", once one topic, follows the rules' own sections:
 * a bite is one of the instant payments of bonus tiles (S-031, section D),
 * kongs are paid by section E, and what a throw costs is the payment table
 * (the thrower pays double, S-101) and paying for all (S-110-S-114). So kongs
 * and bites are a lesson each, and the throw is taught in "Tai and payment"
 * and "Paying for all".
 *
 * Every seat's hand and the draws that matter are stacked, with no bonus tile
 * among the bots', and every bot seat has a scripted throw left while the
 * lesson needs it (so it lets every call go by): each lesson plays the same
 * way every time and nothing is paid out that it does not teach.
 * `test/table/course.test.ts` plays every lesson through on the engine and
 * checks the tai, the payments and the bars the lessons state.
 */

import type { Lesson } from "./course.ts";

const NEXT = { next: true } as const;

/** The bots' hands for the lessons that never get past your second throw. */
const QUIET = {
  S: ["b1", "b2", "b4", "b5", "o1", "o2", "o8", "c5", "c6", "c8", "wE", "wS", "dG"],
  W: ["b1", "b2", "b4", "b5", "o1", "o2", "o8", "c5", "c6", "c8", "wE", "wS", "dG"],
  N: ["b3", "b6", "b6", "o3", "o7", "o9", "o9", "c4", "c7", "c9", "dW", "dW", "wS"],
} as const;

export const SINGAPORE_ADVANCED: readonly Lesson[] = [
  {
    id: "tai",
    name: "Tai and payment",
    seed: "course-singapore-adv-tai",
    stack: {
      hands: {
        E: ["c2", "c3", "c4", "c6", "c7", "c8", "dR", "dR", "dR", "c9", "c9", "c5", "a3", "f3"],
        S: ["c5", "b1", "b2", "b3", "o2", "o3", "o4", "o6", "o7", "o8", "wE", "wS", "wW"],
        W: ["b5", "b6", "b7", "b8", "b9", "o5", "o5", "o9", "o9", "c1", "c1", "wN", "dG"],
        N: ["b1", "b2", "b3", "b5", "b6", "b7", "o2", "o3", "o4", "c1", "c6", "c7", "dW"],
      },
      draws: ["o8"],
      loose: ["c5", "b4"],
    },
    throws: { S: ["c5"], W: ["wN"], N: ["dW"] },
    steps: [
      { say: "Tai come from three places: your bonus tiles, your sets, and the pattern of the whole hand.", expect: NEXT, cite: ["S-053"] },
      {
        say: "Each animal is 1 tai: your Rooster is one. A flower counts only if it is your seat's number: as East, your 3 scores nothing.",
        expect: NEXT,
        cite: ["S-060", "S-061"],
      },
      { say: "A pung of dragons is 1 tai, and so is a pung of your seat's or the round's wind.", expect: { show: ["dR"] }, cite: ["S-063", "S-064"] },
      {
        say: "One suit with winds or dragons is a Half Flush, 2 tai; one suit and nothing else, a Full Flush, 4.",
        expect: { show: ["c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"] },
        cite: ["S-073", "S-074"],
      },
      { say: "Throw the 4 bamboo to keep to one suit: a 5 or a 9 character then completes your hand.", expect: { act: "Discard", tile: "b4" }, cite: ["S-050", "S-073"] },
      { say: "South threw a 5 character: tap Mah Jong.", expect: { act: "Claim", kind: "mahjong" }, cite: ["S-025"] },
      { say: "Half Flush 2, the dragons 1, the Rooster 1: 4 tai. The tai are added, then capped at the limit of 5.", expect: NEXT, cite: ["S-053", "S-100"] },
      { say: "Each tai doubles the payment: at 4 tai South, who threw the tile, pays you 16 and the others 8 each.", expect: NEXT, cite: ["S-101"] },
      { say: "Four pungs and a pair is 2 tai, and the rarest hands, such as all honours, score the limit.", expect: NEXT, cite: ["S-072", "S-079", "S-100"] },
      {
        say: "Tai for how you won, such as from the wall with nothing claimed, count only when the hand has 1 tai already.",
        expect: NEXT,
        cite: ["S-052", "S-098", "H-5"],
      },
    ],
  },
  {
    id: "kongs",
    name: "Kongs paid at once",
    seed: "course-singapore-adv-kongs",
    stack: {
      hands: {
        E: ["b9", "b9", "b9", "dW", "dW", "dW", "c1", "c2", "c3", "o4", "o5", "wN", "wW", "wS"],
        S: ["o1", "dW", "b1", "b2", "b3", "o7", "o8", "c4", "c5", "c6", "wE", "c8", "b5"],
        W: ["o2", "b1", "b4", "b5", "b6", "o7", "o8", "c4", "c5", "c6", "wE", "wE", "b7"],
        N: ["c9", "b2", "b3", "b4", "b6", "b7", "o1", "o2", "o3", "c8", "dR", "dR", "dG"],
      },
      draws: ["b8", "o9", "c2", "b9", "c1"],
      loose: ["o6", "c7"],
    },
    throws: { S: ["o1", "dW"], W: ["o2", "b1"], N: ["c9", "b2"] },
    steps: [
      { say: "A kong is paid the moment it is made, by each of the other three, whether or not you win the hand.", expect: NEXT, cite: ["S-031", "S-040"] },
      { say: "Throw the North wind.", expect: { act: "Discard", tile: "wN" }, cite: ["S-020"] },
      { say: "You drew the fourth 9 bamboo: tap Kong to reveal all four.", expect: { act: "ConcealedKong", tile: "b9" }, cite: ["S-024"] },
      {
        say: "A concealed kong revealed pays double: 4 units from each. Kept hidden in your hand, it earns nothing.",
        expect: NEXT,
        cite: ["S-040", "S-041", "S-033"],
      },
      { say: "A replacement came from the end of the wall: now throw the West wind.", expect: { act: "Discard", tile: "wW" }, cite: ["S-024"] },
      { say: "South threw a white dragon and you hold three: tap Kong.", expect: { act: "Claim", kind: "kong" }, cite: ["S-024"] },
      { say: "A kong from a throw pays 2 units from each, and so does a fourth tile added to a pung you have shown.", expect: NEXT, cite: ["S-041", "S-033"] },
      { say: "Throw the South wind.", expect: { act: "Discard", tile: "wS" }, cite: ["S-024"] },
      { say: "A tile added to a shown pung can be robbed by a player who wins on it: that kong is not paid.", expect: NEXT, cite: ["S-042"] },
      { say: "Kong payments stand whatever the result, and a drawn hand with a kong in it passes the deal on.", expect: NEXT, cite: ["S-132", "S-130"] },
    ],
  },
  {
    id: "bites",
    name: "Bites and sets",
    seed: "course-singapore-adv-bites",
    stack: {
      hands: {
        E: ["a1", "a2", "f1", "dR", "dR", "dR", "c2", "c3", "c4", "o5", "o6", "o7", "wN", "b9"],
        S: ["b1", "b4", "b5", "b6", "o1", "o2", "o3", "c5", "c6", "c7", "wE", "wS", "dG"],
        W: ["b1", "b4", "b5", "b6", "o1", "o2", "o3", "c5", "c6", "c7", "wE", "wS", "dG"],
        N: ["b7", "b8", "b9", "o8", "o9", "c1", "c1", "c9", "c9", "wE", "wS", "dW", "dW"],
      },
      draws: ["b7", "o4", "c3", "s1"],
      loose: ["b2", "b3", "wW", "c8"],
    },
    throws: { S: ["dG"], W: ["wS"], N: ["wE"] },
    steps: [
      { say: "Some sets of bonus tiles are paid at once, by each of the other three, win or lose.", expect: NEXT, cite: ["S-031"] },
      { say: "A bite is a pair: Cat and Mouse, Rooster and Centipede, or both flowers of your seat's number.", expect: NEXT, cite: ["S-031"] },
      {
        say: "Your Cat and Mouse were dealt to you: a bite in your first tiles is concealed and pays double, 4 from each.",
        expect: NEXT,
        cite: ["S-032", "S-033"],
      },
      { say: "Throw the North wind.", expect: { act: "Discard", tile: "wN" }, cite: ["S-020"] },
      {
        say: "You drew blue flower 1: with your red 1, both your flowers bite, exposed this time, 2 from each. Throw the West wind.",
        expect: { act: "Discard", tile: "wW" },
        cite: ["S-031", "S-032", "S-033"],
      },
      { say: "All four animals pay 4 more from each, on top of both bites; so does a set of four flowers of one colour.", expect: NEXT, cite: ["S-031", "S-033"] },
      {
        say: "At a win your bonus tiles still score their tai too: each animal 1, all four 5, each of your own flowers 1.",
        expect: NEXT,
        cite: ["S-034", "S-060", "S-061"],
      },
      { say: "Each is paid once, when it is made, and stands whoever wins the hand, even if nobody does.", expect: NEXT, cite: ["S-031", "S-132"] },
    ],
  },
  {
    id: "pay-all",
    name: "Paying for all",
    seed: "course-singapore-adv-pay-all",
    stack: {
      hands: {
        E: ["dR", "dR", "dG", "dG", "c2", "c3", "c4", "o6", "o7", "o8", "dW", "wN", "b1", "b9"],
        S: ["dR", "dG", "o1", "b2", "b3", "b4", "b5", "b6", "c5", "c6", "c7", "wE", "wS"],
        W: ["dW", "b2", "b3", "b5", "b6", "b7", "o2", "o3", "o4", "c5", "c6", "c8", "wE"],
        N: ["c9", "b7", "b8", "b8", "o2", "o3", "o5", "o5", "c1", "c1", "wS", "wW", "wW"],
      },
      draws: ["o9", "b4", "o4", "c8"],
    },
    throws: { S: ["dR", "dG", "o1"], W: ["dW"], N: ["c9"] },
    steps: [
      {
        say: "Sometimes one player pays a whole win alone, the other losers' shares as well as their own: paying for all.",
        expect: NEXT,
        cite: ["S-110"],
      },
      { say: "Throw the North wind.", expect: { act: "Discard", tile: "wN" }, cite: ["S-020"] },
      { say: "South threw a red dragon: tap Pung.", expect: { act: "Claim", kind: "pung" }, cite: ["S-023"] },
      { say: "Throw the 1 bamboo.", expect: { act: "Discard", tile: "b1" }, cite: ["S-023"] },
      { say: "South threw a green dragon too: tap Pung.", expect: { act: "Claim", kind: "pung" }, cite: ["S-023"] },
      { say: "Throw the 9 bamboo. Two dragon pungs on show tell everyone you want the third.", expect: { act: "Discard", tile: "b9" }, cite: ["S-111"] },
      { say: "West threw the white dragon, your pair: tap Mah Jong.", expect: { act: "Claim", kind: "mahjong" }, cite: ["S-025"] },
      { say: "Two dragon pungs and a pair of the third are Three Lesser Scholars: 3 tai.", expect: NEXT, cite: ["S-080"] },
      {
        say: "West threw the third dragon to your two shown dragon pungs, so West pays the whole win, 16, the others nothing.",
        expect: NEXT,
        cite: ["S-110", "S-111"],
      },
      { say: "So it goes for the fourth wind to three shown wind pungs, or a suit's tile to three shown sets of it.", expect: NEXT, cite: ["S-111"] },
      { say: "With 5 or fewer tiles left, throwing a tile nobody has seen yet risks paying a whole win too.", expect: NEXT, cite: ["S-113", "S-114"] },
    ],
  },
  {
    id: "missed",
    name: "Missed tiles",
    seed: "course-singapore-adv-missed",
    stack: {
      hands: {
        E: ["dG", "dG", "dG", "c2", "c3", "c4", "o5", "o6", "o7", "b1", "b2", "b3", "wS", "wN"],
        S: ["wS", "b4", "b5", "b6", "o1", "o2", "o3", "c5", "c6", "c7", "c8", "dR", "wE"],
        W: ["wS", "b4", "b5", "b7", "o1", "o2", "o4", "c5", "c6", "c8", "c9", "dR", "wE"],
        N: ["c9", "b6", "b7", "b8", "o3", "o4", "o8", "o9", "c1", "c1", "dW", "dW", "wW"],
      },
      draws: ["b8", "b9", "o9", "wS"],
    },
    throws: { S: ["wS"], W: ["wS"], N: ["c9"] },
    steps: [
      { say: "Let go a throw you could have won on or punged, and for a while you may not take that tile from a throw.", expect: NEXT, cite: ["S-027"] },
      { say: "Throw the North wind: then a South wind, for your pair, completes your hand.", expect: { act: "Discard", tile: "wN" }, cite: ["S-050"] },
      { say: "South threw a South wind, your winning tile. Tap Pass this time, to see what it costs.", expect: { act: "Pass" }, cite: ["S-027"] },
      { say: "Until your next turn, you may not take another South wind from a throw, to win or to pung.", expect: NEXT, cite: ["S-027"] },
      {
        say: "West threw one too, and the table offered you nothing. Drawing it yourself still wins: tap Mah Jong.",
        expect: { act: "Win" },
        cite: ["S-027", "S-025"],
      },
      { say: "The same goes for a tile you threw yourself: you cannot take one from a throw until your next turn.", expect: NEXT, cite: ["S-028"] },
      { say: "Waiting on two tiles, a miss bars only the tile let go: you may still win on the other.", expect: NEXT, cite: ["S-027"] },
      { say: "A win on a missed tile would be a false win, so the table never offers one.", expect: NEXT, cite: ["S-140", "S-144"] },
    ],
  },
  {
    id: "dead-wall",
    name: "The end of the wall",
    seed: "course-singapore-adv-dead-wall",
    stack: {
      hands: {
        E: ["c1", "c2", "c3", "o4", "o5", "o6", "b7", "b8", "b9", "dR", "dR", "wE", "wW", "wN"],
        ...QUIET,
      },
      draws: ["c7", "o3", "b3", "o7"],
    },
    throws: { S: ["o8"], W: ["b5"], N: ["c9"] },
    steps: [
      { say: "The wall counter shows the tiles left to draw. It leaves out the last 15, which are never drawn.", expect: NEXT, cite: ["S-017"] },
      { say: "Throw the North wind, and watch the counter as each player draws.", expect: { act: "Discard", tile: "wN" }, cite: ["S-020", "S-017"] },
      { say: "One tile fewer for each draw. Throw the West wind.", expect: { act: "Discard", tile: "wW" }, cite: ["S-020"] },
      { say: "Bonus and kong replacements come from the end of the wall, and count down the same tiles.", expect: NEXT, cite: ["S-016", "S-017"] },
      { say: "When only the 15 are left and nobody has won, the hand is drawn. Payments made at once still stand.", expect: NEXT, cite: ["S-017", "S-130", "S-132"] },
      { say: "The last tile you can draw is never thrown: it can only win, and winning on it adds 1 tai.", expect: NEXT, cite: ["S-099", "S-131", "H-8"] },
      {
        say: "With 7 or fewer left, a kong on an unseen tile you throw is yours to pay in full; with 5 or fewer, a win on it too.",
        expect: NEXT,
        cite: ["S-043", "S-113", "S-114"],
      },
      { say: "After a drawn hand the dealer deals again, unless a kong was made in it: then the deal passes on.", expect: NEXT, cite: ["S-130"] },
    ],
  },
  {
    id: "house-rules",
    name: "House rules",
    seed: "course-singapore-adv-house-rules",
    stack: {
      hands: {
        E: ["dR", "dR", "dR", "c1", "c2", "c3", "o4", "o5", "o6", "b7", "b8", "b9", "wN", "wW"],
        ...QUIET,
      },
    },
    steps: [
      { say: "Tables agree a few house rules before they play. Settings, Rules sets three of them for your games.", expect: NEXT, cite: ["H-1", "H-2", "H-3"] },
      { say: "Your red dragon pung is 1 tai: enough to win at the usual minimum of 1 tai.", expect: { show: ["dR"] }, cite: ["S-051", "S-063", "H-1"] },
      { say: "A stricter table asks for 2 or 3 tai: then this hand needs more before it may win.", expect: NEXT, cite: ["S-051", "H-1"] },
      { say: "The limit caps a hand at 5 tai; at a 10-tai limit the doubling runs on, each tai doubling the payment again.", expect: NEXT, cite: ["S-100", "H-2"] },
      { say: "The half scale halves what is paid at once: a bite or a kong 1 unit, a concealed one 2, a set 2.", expect: NEXT, cite: ["S-033", "H-3"] },
      { say: "A change starts with your next new game. In a room, the rules of the player who started it apply.", expect: NEXT, cite: ["H-1", "H-2", "H-3"] },
      {
        say: "Every other house rule stays at the club default; the rule sheet in How to play lists them all.",
        expect: NEXT,
        cite: ["H-4", "H-5", "H-6", "H-7", "H-8", "H-9"],
      },
    ],
  },
];
