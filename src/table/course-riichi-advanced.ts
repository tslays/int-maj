/**
 * The Riichi advanced course: eight topic lessons of about 90 seconds, each
 * opened on its own and none locked (`docs/LEARNING.md`). Lesson data only;
 * `course.ts` plays it, as it plays the beginner course (`course-riichi.ts`).
 *
 * Every line stays within `rules/riichi/RULES.md` (the private
 * `tslays/int-maj-rules`), said in our own words, and was checked against the
 * engine (`src/core/styles/riichi`). `cite` names the J-numbers a line rests
 * on; the player never sees them (owner, 2026-12-04). The lessons teach the
 * Casual preset, the default, and are dealt at it whatever the player has
 * set. "Reading the table" follows riichi.wiki's defence pages (genbutsu and
 * suji, owner, 2026-12-04), which rest on furiten (J-051).
 *
 *   yaku          a hand needs a yaku J-052; pinfu, tanyao, menzen tsumo
 *                 J-100; which survive a call J-100, J-102
 *   dora          the indicator J-015; dora and red fives J-060, J-061; not
 *                 a yaku J-052; ura dora for a riichi winner J-060; kan dora
 *                 J-030
 *   furiten       by your own discards J-051; tsumo still wins J-051; the
 *                 temporary and riichi forms J-051
 *   han-fu        han and fu J-120, J-130; the fu counted J-120; the payment
 *                 J-132; the limits J-131
 *   payments      the start J-011; a ron paid by the thrower J-132; the stick
 *                 back J-085; a tsumo shared J-132; honba J-083
 *   draws         the rounds J-010; the dealer's repeat J-084; the payments
 *                 at an exhaustive draw J-081; nine terminals and the other
 *                 abortive draws J-080; honba J-083
 *   big-hands     seven pairs J-052, J-101; its fu J-120; thirteen orphans
 *                 and yakuman J-110, J-131; Casual's double forms J-112
 *   reading       a riichi hand is locked J-042; a tile in its own discards
 *                 cannot win for it (genbutsu) J-051; suji J-051
 *
 * Every seat's hand and the draws that matter are stacked, and every bot
 * seat has a scripted throw left while the lesson needs it (so it lets every
 * call go by); a bot's scripted `riichi:<tile>` declares riichi. No bot is
 * near ready but the one a lesson needs, nobody may end the hand with nine
 * terminals, and the first throws are never four of one wind. The dora
 * indicators come from the seed, chosen so the numbers the lessons say hold.
 * `test/table/course.test.ts` plays every lesson through on the engine and
 * checks the yaku, han, fu and payments the lessons state.
 */

import type { Lesson } from "./course.ts";

const NEXT = { next: true } as const;

/** Bots far from ready, with no nine terminals: each lesson replaces the seat it needs. */
const QUIET = {
  S: ["b1", "b4", "b7", "c2", "c5", "c8", "o3", "o6", "o9", "wE", "wS", "dG", "dW"],
  W: ["b2", "b5", "b8", "c3", "c6", "c9", "o1", "o4", "o7", "wW", "wN", "dR", "dG"],
  N: ["b3", "b6", "b9", "c1", "c4", "c7", "o2", "o5", "o8", "wE", "wS", "wW", "dR"],
} as const;

export const RIICHI_ADVANCED: readonly Lesson[] = [
  {
    id: "yaku",
    name: "Yaku",
    seed: "course-riichi-adv-yaku-2",
    stack: {
      hands: { ...QUIET, E: ["c2", "c3", "c4", "o4", "o5", "o6", "b3", "b4", "b6", "b7", "b8", "c6", "c6", "wN"] },
      draws: ["o9", "c9", "b9", "b2"],
    },
    throws: { S: ["wE"], W: ["wW"], N: ["wS"] },
    steps: [
      { say: "Every winning hand needs at least one yaku, and they add up: this hand is building three at once.", expect: NEXT, cite: ["J-052", "J-100"] },
      { say: "Runs only, and a pair that is no dragon or value wind: won on a two-sided wait, that is pinfu.", expect: { show: ["c2", "c3", "c4", "o4", "o5", "o6", "b6", "b7", "b8"] }, cite: ["J-100"] },
      { say: "Throw the North wind: then every tile is a 2 to 8 (tanyao), and you wait on a 2 or 5 bamboo.", expect: { act: "Discard", tile: "wN" }, cite: ["J-100"] },
      { say: "You drew the 2 bamboo: tap Tsumo.", expect: { act: "Win" }, cite: ["J-052"] },
      { say: "Pinfu, tanyao, and menzen tsumo for a closed hand won on your own draw: three yaku, 3 han.", expect: NEXT, cite: ["J-100"] },
      { say: "Riichi, menzen tsumo and pinfu need a closed hand. Tanyao and a dragon or value-wind pung count after a call too.", expect: NEXT, cite: ["J-100"] },
      { say: "Some yaku are worth less once you call: one suit with honours is 3 han closed, 2 open.", expect: NEXT, cite: ["J-102"] },
    ],
  },
  {
    id: "dora",
    name: "Dora",
    seed: "course-riichi-adv-dora-2",
    stack: {
      hands: { ...QUIET, E: ["c2", "c3", "c4", "o0", "o6", "o7", "b2", "b3", "b4", "b5", "b5", "c7", "wN", "wW"] },
      draws: ["o1", "b1", "c1", "c8", "o1", "b1", "c1", "dW", "o9", "b9", "b8", "c9"],
    },
    throws: { S: ["wE", "wS", "dG"], W: ["wW", "wN", "dR"], N: ["wE", "wS", "dR"] },
    steps: [
      { say: "The tile turned up on the dead wall is the indicator: the dora is the next tile after it, a 9 turning to 1.", expect: NEXT, cite: ["J-015"] },
      { say: "The indicator here is a 3 character, so your 4 character is dora: each dora in a winning hand adds a han.", expect: { show: ["c4"] }, cite: ["J-015", "J-060"] },
      { say: "Each red five adds a han too: your 5 circle is one.", expect: { show: ["o0"] }, cite: ["J-061"] },
      { say: "But dora are never a yaku: a hand with only dora cannot win. Throw the West wind.", expect: { act: "Discard", tile: "wW" }, cite: ["J-052", "J-020"] },
      { say: "You drew an 8 character: tap Riichi, then the North wind. Riichi gives the hand its yaku.", expect: { act: "Riichi", tile: "wN" }, cite: ["J-040"] },
      { say: "This white dragon does not win: throw it.", expect: { act: "Discard", tile: "dW" }, cite: ["J-042"] },
      { say: "You drew the 9 character: tap Tsumo.", expect: { act: "Win" }, cite: ["J-052"] },
      { say: "A riichi winner also turns the tile under each indicator, the ura dora: a 7 character, so your 8 character adds a han.", expect: NEXT, cite: ["J-060"] },
      { say: "Riichi, menzen tsumo and pinfu, and three dora: 6 han, a haneman. Each player pays you 6,000.", expect: NEXT, cite: ["J-131", "J-132"] },
      { say: "Each kong turns up one more indicator, so more dora, for everyone.", expect: NEXT, cite: ["J-030", "J-060"] },
    ],
  },
  {
    id: "furiten",
    name: "Furiten",
    seed: "course-riichi-adv-furiten",
    stack: {
      hands: { ...QUIET, E: ["c1", "c2", "c3", "b4", "b5", "b6", "b7", "b8", "b9", "dW", "dW", "o3", "o5", "o9"] },
      draws: ["c9", "b1", "o1", "o4", "c1", "o5", "b9", "o2"],
    },
    throws: { S: ["wE", "wS"], W: ["wW", "o5"], N: ["wE", "dR"] },
    steps: [
      { say: "While a tile you wait on lies in your own discards, you cannot win on anyone's throw: that is furiten.", expect: NEXT, cite: ["J-051"] },
      { say: "Throw the 5 circle.", expect: { act: "Discard", tile: "o5" }, cite: ["J-020"] },
      { say: "You drew a 4 circle: throw the 9 circle, and you wait on a 2 or 5 circle.", expect: { act: "Discard", tile: "o9" }, cite: ["J-050"] },
      { say: "But your own 5 circle lies in your discards: you are furiten, and the table says so.", expect: NEXT, cite: ["J-051"] },
      { say: "Watch: a 5 circle thrown now brings no Ron. Then tap Tsumo on the 2 circle you draw.", expect: { act: "Win" }, cite: ["J-051"] },
      { say: "Drawing a winning tile yourself still wins: furiten only stops a win on a throw.", expect: NEXT, cite: ["J-051"] },
      { say: "Letting a winning tile go by makes you furiten too, until your next draw; after riichi, for the rest of the hand.", expect: NEXT, cite: ["J-051"] },
    ],
  },
  {
    id: "han-fu",
    name: "Han and fu",
    seed: "course-riichi-adv-han-fu-2",
    stack: {
      hands: { ...QUIET, E: ["dW", "dW", "dW", "c2", "c3", "c4", "o6", "o7", "o8", "b2", "b3", "b5", "b5", "wN"] },
      draws: ["c9", "b4"],
    },
    throws: { S: ["wE"], W: ["b4"] },
    steps: [
      { say: "A hand's value is its han and its fu: han from the yaku and dora, fu from how it is built and won.", expect: NEXT, cite: ["J-120", "J-130"] },
      { say: "Throw the North wind: your white dragons are the yaku, and you wait on a 1 or 4 bamboo.", expect: { act: "Discard", tile: "wN" }, cite: ["J-100"] },
      { say: "West threw a 4 bamboo: tap Ron.", expect: { act: "Claim", kind: "mahjong" }, cite: ["J-052"] },
      { say: "Fu: 20 for winning, 10 for a closed hand won on a throw, 8 for your hidden dragon pung. 38, rounded up to 40.", expect: NEXT, cite: ["J-120"] },
      { say: "1 han and 40 fu: as the dealer you take 2,000 from the player who threw it.", expect: NEXT, cite: ["J-130", "J-132"] },
      { say: "Each han doubles the value, up to the limits: 5 han is a mangan, 12,000 for a dealer's Ron, and more han pay more.", expect: NEXT, cite: ["J-130", "J-131"] },
    ],
  },
  {
    id: "payments",
    name: "Payments and sticks",
    seed: "course-riichi-adv-payments-2",
    stack: {
      hands: {
        E: ["c6", "c7", "c8", "o7", "o8", "b4", "b9", "b9", "dR", "wS", "wW", "wN", "o1", "c1"],
        S: ["c2", "c3", "c4", "o3", "o4", "o5", "b6", "b7", "b8", "o9", "o9", "b2", "dG"],
        W: QUIET.W,
        N: QUIET.N,
      },
      draws: ["wN", "o2", "c9", "o9", "b3", "c5", "b6", "c2", "dR", "o6", "o2", "o1"],
    },
    throws: { S: ["wN", "riichi:dG", "dR"], W: ["wW", "c9", "o6"], N: ["wE", "wS", "o2"] },
    steps: [
      { say: "Everyone starts with 25,000 points, and every win moves points.", expect: NEXT, cite: ["J-011", "J-132"] },
      { say: "Throw the North wind.", expect: { act: "Discard", tile: "wN" }, cite: ["J-020"] },
      { say: "Throw the West wind.", expect: { act: "Discard", tile: "wW" }, cite: ["J-020"] },
      { say: "Now South declares riichi and puts down a 1,000-point stick. When your turn comes, throw the 1 character.", expect: { act: "Discard", tile: "c1" }, cite: ["J-040"] },
      { say: "Now throw the 4 bamboo: it is the tile South waits on, so you will see what a win on your throw costs.", expect: { act: "Discard", tile: "b4" }, cite: ["J-052"] },
      { say: "South won on your throw, so you alone pay: riichi and pinfu, 2 han and 30 fu, 2,000 points.", expect: NEXT, cite: ["J-132"] },
      { say: "South also takes back its 1,000-point stick: the winner collects every riichi stick on the table.", expect: NEXT, cite: ["J-085"] },
      { say: "Won by Tsumo instead, all three others pay, and the dealer pays twice what each of the others does.", expect: NEXT, cite: ["J-132"] },
      { say: "When the dealer deals again, a honba stick is added: each adds 300 to the next win.", expect: NEXT, cite: ["J-083"] },
    ],
  },
  {
    id: "draws",
    name: "Rounds, dealer and draws",
    seed: "course-riichi-adv-draws",
    stack: {
      hands: { ...QUIET, E: ["c1", "c9", "o1", "o9", "b1", "b9", "wE", "wS", "dR", "c4", "c5", "o4", "b6", "b7"] },
    },
    steps: [
      { say: "A game has an East round and a South round: in each, every player deals in turn.", expect: NEXT, cite: ["J-010"] },
      { say: "The dealer deals again after winning, or when the wall runs out with their hand one tile from winning.", expect: NEXT, cite: ["J-084"] },
      { say: "When the wall runs out, the players one tile from winning share 3,000 points from the others.", expect: NEXT, cite: ["J-081"] },
      {
        say: "Your first tiles hold nine different 1s, 9s and honours: on your first turn you may end the hand.",
        expect: { show: ["c1", "c9", "o1", "o9", "b1", "b9", "wE", "wS", "dR"] },
        cite: ["J-080"],
      },
      { say: "Tap Nine terminals: the hand ends, and nobody pays.", expect: { act: "NineTerminals" }, cite: ["J-080"] },
      { say: "After a hand ends like this, you deal again, with one honba added.", expect: NEXT, cite: ["J-080", "J-083"] },
      { say: "A hand also ends at once on four of one wind thrown first, four riichi, four kongs or three Rons.", expect: NEXT, cite: ["J-080"] },
    ],
  },
  {
    id: "big-hands",
    name: "Big hands",
    seed: "course-riichi-adv-big-hands",
    stack: {
      hands: { ...QUIET, E: ["c1", "c1", "o3", "o3", "b7", "b7", "wN", "wN", "dW", "dW", "o9", "b2", "c8", "c6"] },
      draws: ["o1", "b1", "o2", "c6", "b4", "c2", "b5", "b9", "o4", "b8", "c4", "o9"],
    },
    throws: { S: ["wE", "wS", "dG"], W: ["wW", "dR", "c9"], N: ["wE", "wS", "dR"] },
    steps: [
      { say: "Two hands break the rule of four sets and a pair: seven pairs, and the thirteen orphans.", expect: NEXT, cite: ["J-052"] },
      { say: "Five pairs already: seven pairs (chiitoitsu) needs seven different pairs, in a closed hand.", expect: { show: ["c1", "o3", "b7", "wN", "dW"] }, cite: ["J-101"] },
      { say: "Throw the 8 character.", expect: { act: "Discard", tile: "c8" }, cite: ["J-020"] },
      { say: "You drew a second 6 character: six pairs. Tap Riichi, then the 2 bamboo, to wait on the 9 circle.", expect: { act: "Riichi", tile: "b2" }, cite: ["J-040", "J-101"] },
      { say: "This 9 bamboo does not win: throw it.", expect: { act: "Discard", tile: "b9" }, cite: ["J-042"] },
      { say: "The 9 circle: tap Tsumo.", expect: { act: "Win" }, cite: ["J-052"] },
      { say: "Seven pairs is 2 han, with riichi and menzen tsumo 4 han, and it is always counted at 25 fu.", expect: NEXT, cite: ["J-101", "J-120"] },
      { say: "The thirteen orphans, one of each 1, 9 and honour plus one more, is a yakuman: 32,000 points, 48,000 for a dealer.", expect: NEXT, cite: ["J-110", "J-131"] },
      { say: "A few yakuman are paid double here, such as the thirteen orphans waiting on all thirteen tiles.", expect: NEXT, cite: ["J-112"] },
    ],
  },
  {
    id: "reading",
    name: "Reading the table",
    seed: "course-riichi-adv-reading",
    stack: {
      hands: {
        E: ["c6", "c7", "c8", "o7", "o8", "b9", "b9", "dR", "wS", "wE", "wN", "o1", "c1", "b5"],
        S: QUIET.S,
        W: ["c2", "c3", "c4", "o3", "o4", "o5", "b6", "b7", "b8", "o9", "o9", "b2", "c8"],
        N: QUIET.N,
      },
      draws: ["o1", "dG", "c9", "o2", "b1", "b3", "c2", "o6"],
    },
    throws: { S: ["wE", "wS"], W: ["c8", "riichi:dG"], N: ["wW", "dR"] },
    steps: [
      { say: "After riichi a hand is locked and waiting: any tile you throw might be the one it needs.", expect: NEXT, cite: ["J-042"] },
      { say: "Throw the North wind.", expect: { act: "Discard", tile: "wN" }, cite: ["J-020"] },
      { say: "Throw the East wind.", expect: { act: "Discard", tile: "wE" }, cite: ["J-020"] },
      { say: "Now West declares riichi. A tile West threw can never win for West: throw the 8 character, as West did.", expect: { act: "Discard", tile: "c8" }, cite: ["J-051"] },
      { say: "A tile in the riichi player's own discards is safe against them: it is called genbutsu.", expect: NEXT, cite: ["J-051"] },
      { say: "A weaker guide is suji: after a thrown 4, a 1 or a 7 of that suit is less likely to win, but not safe.", expect: NEXT, cite: ["J-051"] },
    ],
  },
];
