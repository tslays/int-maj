/**
 * The Western advanced course: eight topic lessons of about 90 seconds, each
 * opened on its own and none locked (`docs/LEARNING.md`). Lesson data only;
 * `course.ts` plays it, as it plays the beginner course (`course-western.ts`).
 *
 * Every line stays within `rules/RULES.md` (the private `tslays/int-maj-rules`),
 * said in our own words, and was checked against the engine and the pages.
 * `cite` names the rules a line rests on:
 *
 *   R-nnn     a rule of Part I (R-050a: the books' strategy advice)
 *   II-n      a hand of the Part II catalogue (II-3 Heavenly Twins)
 *   III-n     a section of Part III, the Companion (III-1 the tiers,
 *             III-3.3 the Goulash ideas, III-3.4 showing the fish,
 *             III-5 the optional rules and the hands in play)
 *   Cn        a row of Part III §4, where the Companion overrules the
 *             Illustrated (C3 the Bouquet choice, C4 no cleared-suit double)
 *
 *   fishing        one tile away R-067; the waits R-051; showing the fish
 *                  III-3.4, never needed to win III-5; what a shown fish is
 *                  paid R-070, R-071, R-094; a special hand's fishing figure
 *                  R-069, III-1; a win on anyone's throw R-068
 *   special        special hands R-016, R-099; Heavenly Twins II-3 (limit,
 *                  concealed but for the last tile); the tiers III-1; East
 *                  double R-077, R-078; a lower tier with pungs from throws
 *                  II-17; the hands in play III-5
 *   scoring        ground score R-084, R-085, R-086, R-087; terminals are
 *                  honours R-004; a chow scores nothing R-059; doubles R-088,
 *                  R-092; no cleared-suit double C4, Purity R-091; the limit
 *                  R-093
 *   payments       the winner is paid by all R-017, R-076; East double R-077;
 *                  the nearest 100 R-095; the losers' fish R-070, R-094;
 *                  the deal R-030
 *   goulash        a drawn hand R-074; the three exchanges R-100; East R-101;
 *                  no chows R-102; the optional half-limit bar III-3.3, III-5
 *   bouquet        bonus tiles R-008, R-011, R-041, 4 each R-084; their
 *                  winds R-009; own flower or season R-088; a Bouquet R-010;
 *                  collect or keep C3, three doubles R-091
 *   false-mahjong  the penalties R-080, R-081; one chow R-019; the winner
 *                  shows R-023; the limit R-093
 *   reading        watch the throws R-050, R-050a; dead tiles R-024; one
 *                  suit R-019; careless discard R-079
 *
 * The deals are stacked, and the others' throws that matter are scripted, so
 * each lesson plays the same way every time. `test/table/course.test.ts`
 * plays every lesson through on the engine and checks the figures they say.
 */

import type { Lesson } from "./course.ts";

const NEXT = { next: true } as const;

export const WESTERN_ADVANCED: readonly Lesson[] = [
  {
    id: "fishing",
    name: "Fishing",
    seed: "course-western-adv-fishing",
    stack: {
      hands: {
        E: ["c2", "c2", "c2", "c7", "c7", "c7", "c4", "c5", "dW", "dW", "dW", "wS", "wS", "b8"],
        S: ["c3"],
        W: ["b1"],
        N: ["b2"],
      },
    },
    throws: { S: ["c3"], W: ["b1"], N: ["b2"] },
    steps: [
      { say: "A hand one tile from Mah Jong is fishing, also called calling.", expect: NEXT, cite: ["R-067"] },
      {
        say: "Your 4 and 5 characters need a third: tap one to find the tiles that finish them.",
        expect: { lift: ["c4", "c5"] },
        reply: "Yes: a 3 or a 6 character makes the chow. Those are your winning tiles.",
        cite: ["R-051", "R-067"],
      },
      { say: "With Hints on, a small fish over a tile means throwing it leaves you fishing.", expect: NEXT, cite: ["R-067"] },
      { say: "Throw the 8 bamboo: everything else is made, so you are fishing on the 3 and the 6.", expect: { act: "Discard", tile: "b8" }, cite: ["R-016", "R-067"] },
      { say: "Tap Fishing to show you are one tile away. The table sees a small fish, never your tiles.", expect: { act: "DeclareFishing" }, cite: ["III-3.4", "R-067"] },
      { say: "Showing it is your choice, and a win never needs it: Don't announce keeps it to yourself.", expect: NEXT, cite: ["III-5", "R-067"] },
      { say: "If another player wins while your fish shows, the other losers pay you your hand's score, less the 20 for Mah Jong.", expect: NEXT, cite: ["R-070", "R-071", "R-094"] },
      { say: "Fishing for a special hand pays a set figure by its tier: 200, 400, 600 or 800.", expect: NEXT, cite: ["R-069", "III-1"] },
      { say: "South threw a 3 character, one of your winning tiles: tap Mah Jong.", expect: { act: "Claim", kind: "mahjong" }, cite: ["R-068"] },
    ],
  },
  {
    id: "special",
    name: "Special hands",
    seed: "course-western-adv-special",
    stack: {
      hands: {
        E: ["c1", "c1", "c3", "c3", "c4", "c4", "c5", "c5", "c6", "c6", "c8", "c8", "c9", "wN"],
        S: ["c9"],
        W: ["b1"],
        N: ["b2"],
      },
    },
    throws: { S: ["c9"], W: ["b1"], N: ["b2"] },
    steps: [
      { say: "Besides four sets and a pair, you may win with a special hand: a set pattern with a set score.", expect: NEXT, cite: ["R-016", "R-099"] },
      {
        say: "Seven pairs in one suit is Heavenly Twins: tap one of your pairs.",
        expect: { lift: ["c1", "c3", "c4", "c5", "c6", "c8"] },
        reply: "Yes: six pairs of characters. A seventh makes the hand.",
        cite: ["II-3"],
      },
      { say: "Throw the North wind: you then wait on the 9 character for the seventh pair.", expect: { act: "Discard", tile: "wN" }, cite: ["II-3", "R-067"] },
      { say: "South threw a 9 character: tap Mah Jong.", expect: { act: "Claim", kind: "mahjong" }, cite: ["R-022", "R-068"] },
      { say: "A special hand has no ground score or doubles: it scores its tier. Heavenly Twins is a limit hand, 1,000.", expect: NEXT, cite: ["R-099", "II-3"] },
      { say: "The tiers: half limit 500, limit 1,000, middle limit 1,500 and double limit 2,000.", expect: NEXT, cite: ["III-1"] },
      { say: "As East you collect double: 2,000 from each player.", expect: NEXT, cite: ["R-077", "R-078"] },
      { say: "Most special hands stay concealed but for the last tile; some may take pungs from throws, a few then at a lower tier.", expect: NEXT, cite: ["R-099", "II-3", "II-17"] },
      { say: "All hands, on the start screen, shows every special hand in play with its tier.", expect: NEXT, cite: ["III-5"] },
    ],
  },
  {
    id: "scoring",
    name: "Scoring",
    seed: "course-western-adv-scoring",
    stack: {
      hands: {
        E: ["c2", "c2", "c2", "c9", "c9", "c9", "dR", "dR", "dR", "c5", "c6", "c7", "wE", "b4"],
        S: ["b1"],
        W: ["wE"],
        N: ["b2"],
      },
    },
    throws: { S: ["b1"], W: ["wE"], N: ["b2"] },
    steps: [
      { say: "Throw the 4 bamboo: you then wait on the East wind for your pair.", expect: { act: "Discard", tile: "b4" }, cite: ["R-016", "R-067"] },
      { say: "West threw the East wind: tap Mah Jong, and we'll count the score together.", expect: { act: "Claim", kind: "mahjong" }, cite: ["R-022", "R-068"] },
      { say: "A hand is scored in two stages. First the ground score: points for each set, then the bonuses.", expect: NEXT, cite: ["R-084", "R-087"] },
      { say: "A pung of 2 to 8 scores 2 shown or 4 concealed; of 1s, 9s or honours, twice that. A chow scores nothing.", expect: NEXT, cite: ["R-084", "R-004", "R-059"] },
      { say: "Your concealed pungs: the 2 characters 4, the 9 characters 8, the red dragons 8.", expect: NEXT, cite: ["R-084"] },
      { say: "Your pair of East winds, your own wind and the round's, adds 2 and 2; making the pair with the winning tile, 2 more.", expect: NEXT, cite: ["R-085", "R-086"] },
      { say: "Going Mah Jong adds 20: a ground score of 46.", expect: NEXT, cite: ["R-086", "R-087"] },
      { say: "Then the doubles, each doubling the total. Your red dragon pung is one: 46 becomes 92.", expect: NEXT, cite: ["R-088", "R-092"] },
      { say: "One suit with honours earns no double; all one suit with no honours would earn three.", expect: NEXT, cite: ["C4", "R-091"] },
      { say: "A kong scores four times a pung, and no hand scores above the limit, 1,000.", expect: NEXT, cite: ["R-084", "R-092", "R-093"] },
    ],
  },
  {
    id: "payments",
    name: "Payments",
    seed: "course-western-adv-payments",
    stack: {
      hands: {
        E: ["c1", "c1", "c1", "c4", "c5", "c6", "dG", "dG", "dG", "c8", "c8", "wN", "b3", "o5"],
        S: ["o1", "o1", "o1", "o2", "o3", "o4", "o7", "o7", "o7", "dR", "dR", "dR", "o5"],
      },
    },
    steps: [
      { say: "When someone goes Mah Jong, the three others pay the winner, and the winner pays nobody.", expect: NEXT, cite: ["R-017", "R-076"] },
      { say: "You are East, the dealer: East pays double when another player wins, and collects double on a win.", expect: NEXT, cite: ["R-077"] },
      { say: "Throw the 5 circle, and watch.", expect: { act: "Discard", tile: "o5" }, cite: ["R-044"] },
      { say: "South won with your 5 circle. Throwing the winning tile costs you no more than the others.", expect: NEXT, cite: ["R-076"] },
      { say: "West and North each pay South's score; you, as East, pay double. Tap a seat on the result to see why.", expect: NEXT, cite: ["R-076", "R-077"] },
      { say: "Payments go to the nearest 100: over 50 rounds up, 50 or less down.", expect: NEXT, cite: ["R-095"] },
      { say: "Then the losers settle among themselves: a player showing the fish is paid by the others.", expect: NEXT, cite: ["R-070", "R-094"] },
      { say: "East keeps the deal only by winning, so South deals next.", expect: NEXT, cite: ["R-030"] },
    ],
  },
  {
    id: "goulash",
    name: "Goulash",
    seed: "course-western-adv-goulash",
    options: { goulash: true },
    stack: {
      hands: { E: ["c1", "c1", "c1", "c4", "c4", "c6", "c6", "c8", "dG", "dG", "wE", "b3", "o5", "o9"] },
    },
    steps: [
      { say: "A hand nobody wins is drawn: nobody scores, and East deals the next one as a Goulash.", expect: NEXT, cite: ["R-074", "R-100", "R-101"] },
      { say: "Before play, everyone passes three tiles, three times. First across the table, to the player opposite.", expect: NEXT, cite: ["R-100"] },
      { say: "Tap three tiles you don't need, such as your bamboo and circles, then tap Pass 3 tiles.", expect: { act: "GoulashExchange" }, cite: ["R-100"] },
      { say: "The tiles you got are marked in teal. Next, East and South swap: pass three more.", expect: { act: "GoulashExchange" }, cite: ["R-100"] },
      { say: "Last, East and North swap three.", expect: { act: "GoulashExchange" }, cite: ["R-100"] },
      { say: "A Goulash hand can't win with a chow, unless a special hand holds one: build pungs.", expect: NEXT, cite: ["R-102"] },
      { say: "East stays East to deal the Goulash, then passes the deal on, whoever wins it.", expect: NEXT, cite: ["R-101"] },
      { say: "An optional rule, off unless your table agrees, also bars half-limit hands in a Goulash.", expect: NEXT, cite: ["III-3.3", "III-5"] },
    ],
  },
  {
    id: "bouquet",
    name: "Flowers and the Bouquet",
    seed: "course-western-adv-bouquet",
    stack: {
      hands: { E: ["f1", "f2", "f3", "f4", "c1", "c1", "c1", "c5", "c6", "c7", "dW", "dW", "wE", "wS"] },
      loose: ["c9", "c9", "b2", "o3"],
    },
    steps: [
      { say: "Flowers and seasons take no part in play: each goes beside your hand, and a loose tile replaces it.", expect: NEXT, cite: ["R-008", "R-011", "R-041"] },
      { say: "Each scores 4 at the end, and each belongs to a wind: 1 is East's, 2 South's, 3 West's, 4 North's.", expect: NEXT, cite: ["R-084", "R-009"] },
      { say: "Your own flower or season is a double: as East, your Plum, flower 1, is one.", expect: NEXT, cite: ["R-088", "R-009"] },
      { say: "All four flowers, or all four seasons, make a Bouquet. You were dealt one, and must decide now.", expect: NEXT, cite: ["R-010", "C3"] },
      { say: "Collect takes 1,000 from each player at once; Keep holds three doubles for your score. Pick one.", expect: { act: "BouquetChoice" }, cite: ["C3", "R-091"] },
      { say: "The choice is final. Collected, the four tiles are out of play and score nothing more.", expect: NEXT, cite: ["C3"] },
      { say: "Kept, they stay beside your hand and add their three doubles to its score.", expect: NEXT, cite: ["C3", "R-091"] },
    ],
  },
  {
    id: "false-mahjong",
    name: "False Mah Jong",
    seed: "course-western-adv-false-mahjong",
    stack: {
      hands: { E: ["c2", "c3", "c4", "c6", "c7", "c8", "c9", "c9", "c9", "dR", "dR", "dR", "wE", "wE"] },
    },
    steps: [
      { say: "Call Mah Jong only on a complete hand: a wrong call is a false Mah Jong.", expect: NEXT, cite: ["R-080"] },
      {
        say: "This hand looks finished, but two of its sets are chows: tap the 3 character.",
        expect: { lift: ["c3"], set: ["c2", "c3", "c4"] },
        reply: "Yes: an ordinary hand allows one chow, so this is no Mah Jong.",
        cite: ["R-019"],
      },
      { say: "So there is no Mah Jong button: the table offers it only on a hand that wins.", expect: NEXT, cite: ["R-019", "R-023"] },
      { say: "At a real table, a false call made before anyone shows their tiles costs nothing: play goes on.", expect: NEXT, cite: ["R-080"] },
      { say: "Once the others have shown their hands, the caller pays each of them half the limit, 500.", expect: NEXT, cite: ["R-080", "R-093"] },
      { say: "Too many tiles: you can't win, score nothing and pay the others. Too few: you score, but can't win.", expect: NEXT, cite: ["R-080", "R-081"] },
    ],
  },
  {
    id: "reading",
    name: "Reading the table",
    seed: "course-western-adv-reading",
    stack: {
      hands: {
        E: ["c1", "c1", "c1", "c4", "c5", "c6", "dG", "dG", "dG", "c8", "c8", "o9", "b2", "wN"],
        S: ["o9"],
        W: ["o9"],
        N: ["o9"],
      },
      draws: ["b7", "o2", "b5", "wW"],
    },
    throws: { S: ["o9"], W: ["o9"], N: ["o9"] },
    steps: [
      { say: "The throws are an open book: what a player lets go hints at what they are not collecting.", expect: NEXT, cite: ["R-050"] },
      { say: "Throw the North wind, then watch what the others throw.", expect: { act: "Discard", tile: "wN" }, cite: ["R-044", "R-050"] },
      { say: "Each of the others threw a 9 circle, and nobody took one: they are dead. Throw the 2 bamboo.", expect: { act: "Discard", tile: "b2" }, cite: ["R-024"] },
      {
        say: "Your 9 circle is the last one left, so nobody can pung or pair it now: tap it.",
        expect: { lift: ["o9"] },
        reply: "Yes: only a 7-8-9 circle chow could still use it.",
        cite: ["R-024", "R-051"],
      },
      { say: "Each player collects one suit: a suit someone never throws may be the one they want.", expect: NEXT, cite: ["R-019", "R-050"] },
      { say: "Late in a hand, think twice before throwing a wind or dragon, unless it is the fourth of a pung already shown.", expect: NEXT, cite: ["R-050a"] },
      { say: "Careless discard: if a player shows three sets of one suit and you throw the tile that wins, you pay for all three losers.", expect: NEXT, cite: ["R-079"] },
      { say: "You are spared that only if you were fishing yourself or held three doubles.", expect: NEXT, cite: ["R-079"] },
      { say: "When your hand is going nowhere, play safe: throw tiles whose others are already out. Throw the 9 circle.", expect: { act: "Discard", tile: "o9" }, cite: ["R-050a", "R-024"] },
      { say: "Tap the middle of the table any time to see every throw large.", expect: NEXT, cite: ["R-050"] },
    ],
  },
];
