/**
 * The index of all hands for Riichi: every yaku and yakuman the scorer can
 * emit, with its han closed and open, a short line in our own words and
 * example tiles (rules/riichi/RULES.md J-100-J-112 in tslays/int-maj-rules),
 * and the things that add han but are no yaku (dora, J-060, J-061; nagashi
 * mangan, J-082). The names, han and rule numbers come from `YAKU` and
 * `YAKUMAN` in `yaku.ts`, the lists the scorer reads, so the index and the
 * scoring cannot drift apart; this file adds only how each is shown.
 *
 * The index follows the table's rules (`RiichiRules`): open tanyao (H-2),
 * the double yakuman forms (H-6), renhou (H-7), red fives (H-1) and nagashi
 * mangan (H-8) show as the game plays them. `hand-index.test.ts` fails when
 * a yaku has no entry here, or an entry names none, and scores the examples.
 */

import { resolveRules, type RiichiOptions, type RiichiRules } from "./options.ts";
import { YAKU, YAKUMAN } from "./yaku.ts";

export type RiichiHandGroupId = "one" | "two" | "more" | "yakuman" | "extra";

export interface RiichiHandGroup {
  readonly id: RiichiHandGroupId;
  readonly name: string;
}

/** The headings the index filters by, in the order of the rules. */
export const RIICHI_HAND_GROUPS: readonly RiichiHandGroup[] = [
  { id: "one", name: "1 han" },
  { id: "two", name: "2 han" },
  { id: "more", name: "3 and 6 han" },
  { id: "yakuman", name: "Yakuman" },
  { id: "extra", name: "Not a yaku" },
];

/** What the index adds to a yaku of `yaku.ts`: an English name, a line for players, tiles that show it. */
interface Presentation {
  readonly english: string;
  readonly text: string;
  /** Tile keys: a winning hand of 14 for a hand's shape; the tiles that matter for the others. */
  readonly example: readonly string[];
  /** Won by how, not by the tiles: any hand can score it. */
  readonly situation?: true;
  /** The line on the double form, for a yakuman that has one (J-112). */
  readonly double?: string;
}

const PINFU = ["c2", "c3", "c4", "o5", "o6", "o7", "b3", "b4", "b5", "b6", "b7", "b8", "o9", "o9"];

const PRESENTATION: Readonly<Record<string, Presentation>> = {
  riichi: {
    english: "Ready hand",
    text: "Declare riichi with a closed hand one tile from winning: you put down a 1,000-point deposit, and your hand is locked until you win.",
    example: PINFU,
    situation: true,
  },
  "double-riichi": {
    english: "Double ready",
    text: "Riichi declared with your very first discard, before anyone has called a tile. It replaces riichi.",
    example: PINFU,
    situation: true,
  },
  ippatsu: {
    english: "One shot",
    text: "After riichi, win before your next discard: by ron, or by tsumo on your next draw, with no call by anyone in between.",
    example: PINFU,
    situation: true,
  },
  "menzen-tsumo": {
    english: "Closed self-draw",
    text: "Win by drawing the winning tile yourself, with a closed hand.",
    example: PINFU,
    situation: true,
  },
  pinfu: {
    english: "All sequences",
    text: "Four sequences and a pair that is not a dragon or a wind of value, won on a two-sided wait (like 4-5 waiting on 3 or 6).",
    example: PINFU,
  },
  iipeikou: {
    english: "Twin sequences",
    text: "Two identical sequences of one suit, such as 3-4-5 of circles twice.",
    example: ["o3", "o4", "o5", "o3", "o4", "o5", "c6", "c7", "c8", "b2", "b3", "b4", "c9", "c9"],
  },
  tanyao: {
    english: "All simples",
    text: "Only the simples, 2 to 8 of the suits: no 1, no 9, no honour.",
    example: ["c2", "c3", "c4", "o4", "o5", "o6", "b6", "b7", "b8", "o2", "o2", "o2", "c8", "c8"],
  },
  haku: {
    english: "White dragon",
    text: "A pung or kong of White dragons: 1 han, open or closed.",
    example: ["dW", "dW", "dW"],
  },
  hatsu: {
    english: "Green dragon",
    text: "A pung or kong of Green dragons: 1 han, open or closed.",
    example: ["dG", "dG", "dG"],
  },
  chun: {
    english: "Red dragon",
    text: "A pung or kong of Red dragons: 1 han, open or closed.",
    example: ["dR", "dR", "dR"],
  },
  "seat-wind": {
    english: "Seat wind",
    text: "A pung or kong of your own seat's wind. When it is the round's wind too, it counts twice.",
    example: ["wS", "wS", "wS"],
  },
  "round-wind": {
    english: "Round wind",
    text: "A pung or kong of the round's wind: East in the East round, South in the South round.",
    example: ["wE", "wE", "wE"],
  },
  chankan: {
    english: "Robbing a kong",
    text: "Win on the tile another player adds to their pung to make a kong.",
    example: ["o4"],
    situation: true,
  },
  rinshan: {
    english: "After a kong",
    text: "Win by tsumo on the replacement tile you draw after your own kong.",
    example: ["c7", "c7", "c7", "c7"],
    situation: true,
  },
  haitei: {
    english: "Last draw",
    text: "Win by tsumo on the last tile of the live wall.",
    example: ["b5"],
    situation: true,
  },
  houtei: {
    english: "Last discard",
    text: "Win by ron on the last discard of the hand.",
    example: ["c3"],
    situation: true,
  },
  chiitoitsu: {
    english: "Seven pairs",
    text: "Seven different pairs. Always counted at 25 fu.",
    example: ["c1", "c1", "c5", "c5", "o3", "o3", "o8", "o8", "b2", "b2", "wN", "wN", "dW", "dW"],
  },
  ittsuu: {
    english: "Straight",
    text: "1-2-3, 4-5-6 and 7-8-9 of one suit.",
    example: ["b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8", "b9", "c3", "c4", "c5", "o7", "o7"],
  },
  sanshoku: {
    english: "Three-colour sequences",
    text: "The same sequence in all three suits, such as 5-6-7 of each.",
    example: ["c5", "c6", "c7", "o5", "o6", "o7", "b5", "b6", "b7", "c2", "c3", "c4", "o9", "o9"],
  },
  "sanshoku-doukou": {
    english: "Three-colour pungs",
    text: "Pungs or kongs of the same number in all three suits.",
    example: ["c3", "c3", "c3", "o3", "o3", "o3", "b3", "b3", "b3", "c6", "c7", "c8", "o5", "o5"],
  },
  toitoi: {
    english: "All pungs",
    text: "Four pungs or kongs and a pair: no sequence.",
    example: ["c2", "c2", "c2", "o7", "o7", "o7", "b4", "b4", "b4", "wN", "wN", "wN", "o1", "o1"],
  },
  sanankou: {
    english: "Three concealed pungs",
    text: "Three pungs or kongs made with your own draws. A pung finished on a discard does not count as concealed.",
    example: ["c2", "c2", "c2", "o7", "o7", "o7", "b4", "b4", "b4", "c5", "c6", "c7", "o1", "o1"],
  },
  sankantsu: {
    english: "Three kongs",
    text: "Three kongs of any kind.",
    example: ["c2", "c2", "c2", "c2", "o7", "o7", "o7", "o7", "b4", "b4", "b4", "b4"],
  },
  chanta: {
    english: "Ends in every set",
    text: "Every set and the pair holds a 1, a 9 or an honour, with at least one sequence and one honour.",
    example: ["c1", "c2", "c3", "o7", "o8", "o9", "b9", "b9", "b9", "dR", "dR", "dR", "wN", "wN"],
  },
  honroutou: {
    english: "Ends and honours only",
    text: "Only 1s, 9s and honours, with both present, so it comes with all pungs or seven pairs.",
    example: ["c1", "c1", "c1", "o9", "o9", "o9", "b1", "b1", "b1", "wE", "wE", "wE", "dG", "dG"],
  },
  shousangen: {
    english: "Little three dragons",
    text: "Pungs of two dragons and a pair of the third. The two dragon pungs score as dragons too.",
    example: ["dR", "dR", "dR", "dG", "dG", "dG", "dW", "dW", "c2", "c3", "c4", "o6", "o7", "o8"],
  },
  ryanpeikou: {
    english: "Twice twin sequences",
    text: "Two pairs of identical sequences. It replaces the single twin and is not read as seven pairs.",
    example: ["c2", "c3", "c4", "c2", "c3", "c4", "o6", "o7", "o8", "o6", "o7", "o8", "b5", "b5"],
  },
  honitsu: {
    english: "Half flush",
    text: "One suit plus honours, with both present.",
    example: ["o1", "o2", "o3", "o5", "o6", "o7", "o8", "o8", "o8", "wW", "wW", "wW", "dR", "dR"],
  },
  junchan: {
    english: "Terminals in every set",
    text: "Every set and the pair holds a 1 or a 9, with no honours and at least one sequence. It replaces the version with honours.",
    example: ["c1", "c2", "c3", "c7", "c8", "c9", "o1", "o2", "o3", "b9", "b9", "b9", "o9", "o9"],
  },
  chinitsu: {
    english: "Full flush",
    text: "One suit only, no honours. It replaces the half flush.",
    example: ["b1", "b2", "b3", "b2", "b3", "b4", "b5", "b6", "b7", "b7", "b8", "b9", "b5", "b5"],
  },
  tenhou: {
    english: "Blessing of heaven",
    text: "The dealer's 14 tiles, as dealt, are already a winning hand.",
    example: PINFU,
    situation: true,
  },
  chiihou: {
    english: "Blessing of earth",
    text: "A player other than the dealer wins by tsumo on their first draw, before anyone has called a tile.",
    example: PINFU,
    situation: true,
  },
  renhou: {
    english: "Blessing of man",
    text: "Win by ron before your first draw, before anyone has called a tile.",
    example: PINFU,
    situation: true,
  },
  kokushi: {
    english: "Thirteen orphans",
    text: "One of each 1, 9 and honour, plus a second of any of them. Closed only.",
    example: ["c1", "c9", "o1", "o9", "b1", "b9", "wE", "wS", "wW", "wN", "dR", "dG", "dW", "dW"],
    double: "Waiting on all thirteen (the twelve-and-one shape): a double yakuman.",
  },
  chuuren: {
    english: "Nine gates",
    text: "1-1-1, 2 to 8, 9-9-9 of one suit, plus any tile of that suit. Closed only.",
    example: ["o1", "o1", "o1", "o2", "o3", "o4", "o5", "o5", "o6", "o7", "o8", "o9", "o9", "o9"],
    double: "Waiting on all nine tiles of the suit: a double yakuman.",
  },
  suuankou: {
    english: "Four concealed pungs",
    text: "Four pungs or kongs from your own draws. By ron, only when the winning tile completes the pair. Closed only.",
    example: ["c2", "c2", "c2", "o7", "o7", "o7", "b4", "b4", "b4", "wN", "wN", "wN", "o1", "o1"],
    double: "Waiting on the pair alone: a double yakuman.",
  },
  ryuuiisou: {
    english: "All green",
    text: "Only green tiles: 2, 3, 4, 6 and 8 of bamboo and the Green dragon.",
    example: ["b2", "b3", "b4", "b2", "b3", "b4", "b6", "b6", "b6", "b8", "b8", "dG", "dG", "dG"],
  },
  suukantsu: {
    english: "Four kongs",
    text: "Four kongs of any kind.",
    example: ["c2", "c2", "c2", "c2", "o7", "o7", "o7", "o7", "b4", "b4", "b4", "b4", "wN", "wN", "wN", "wN", "dR", "dR"],
  },
  chinroutou: {
    english: "All terminals",
    text: "Only 1s and 9s.",
    example: ["c1", "c1", "c1", "c9", "c9", "c9", "o1", "o1", "o1", "b9", "b9", "b9", "o9", "o9"],
  },
  tsuuiisou: {
    english: "All honours",
    text: "Only winds and dragons.",
    example: ["wE", "wE", "wE", "wS", "wS", "wS", "dR", "dR", "dR", "dW", "dW", "dW", "wN", "wN"],
  },
  daisangen: {
    english: "Big three dragons",
    text: "Pungs or kongs of all three dragons.",
    example: ["dR", "dR", "dR", "dG", "dG", "dG", "dW", "dW", "dW", "c2", "c3", "c4", "o5", "o5"],
  },
  shousuushii: {
    english: "Little four winds",
    text: "Pungs of three winds and a pair of the fourth.",
    example: ["wE", "wE", "wE", "wS", "wS", "wS", "wW", "wW", "wW", "wN", "wN", "c5", "c6", "c7"],
  },
  daisuushii: {
    english: "Big four winds",
    text: "Pungs or kongs of all four winds.",
    example: ["wE", "wE", "wE", "wS", "wS", "wS", "wW", "wW", "wW", "wN", "wN", "wN", "o5", "o5"],
    double: "Always a double yakuman at this table.",
  },
};

/** One entry of the index: a yaku, a yakuman or a thing that adds han, as the index shows it. */
export interface RiichiHand {
  readonly id: string;
  /** The name players use (the result card's). */
  readonly name: string;
  readonly english: string;
  readonly group: RiichiHandGroupId;
  readonly rule: string;
  /** Han with a closed hand; null for a yakuman or a limit. */
  readonly closed: number | null;
  /** Han with an open hand; null when it needs a closed hand (or is a yakuman or a limit). */
  readonly open: number | null;
  /** Yakuman: 1; 0 for anything else. */
  readonly yakuman: number;
  /** A limit paid on its own instead of han ("mangan"), or null. */
  readonly limit: string | null;
  /** Counted for each one held (a dora, a red five). */
  readonly each: boolean;
  /** Won by how, not by the tiles: any hand can score it. */
  readonly situation: boolean;
  /** The line on its double form when the table plays it (J-112, H-6), else null. */
  readonly double: string | null;
  readonly text: string;
  readonly example: readonly string[];
}

function groupOf(closed: number): RiichiHandGroupId {
  return closed <= 1 ? "one" : closed === 2 ? "two" : "more";
}

/** What adds han without being a yaku (J-060, J-061, J-082), as the table plays them. */
function extras(rules: RiichiRules): RiichiHand[] {
  const base = { group: "extra" as const, yakuman: 0, limit: null, double: null, situation: false };
  const out: RiichiHand[] = [
    {
      ...base,
      id: "dora",
      name: "Dora",
      english: "Bonus tile",
      rule: "J-060",
      closed: 1,
      open: 1,
      each: true,
      text: "The tile after the indicator (9 turns to 1, the winds and dragons go round). Each one in a winning hand adds 1 han, and every kong turns up another indicator. Never a yaku: a hand still needs one.",
      example: ["b4", "b5"],
    },
  ];
  if (rules.redFives) {
    out.push({
      ...base,
      id: "red-five",
      name: "Red five",
      english: "Red five",
      rule: "J-003, J-061",
      closed: 1,
      open: 1,
      each: true,
      text: "One five of each suit is red. Each adds 1 han, on top of any dora it is.",
      example: ["c0", "o0", "b0"],
    });
  }
  out.push({
    ...base,
    id: "ura-dora",
    name: "Ura dora",
    english: "Hidden bonus tile",
    rule: "J-060",
    closed: 1,
    open: null,
    each: true,
    text: "When you win in riichi, the tile under each indicator is turned too, and the tiles after them are dora for you.",
    example: ["wN", "wE"],
  });
  if (rules.renhou === "mangan") {
    const shown = PRESENTATION.renhou!;
    out.push({ ...base, id: "renhou", name: "Renhou", english: shown.english, rule: "J-103, H-7", closed: null, open: null, limit: "mangan", each: false, situation: true, text: `${shown.text} Paid as a mangan on its own.`, example: shown.example });
  }
  if (rules.nagashi) {
    out.push({
      ...base,
      id: "nagashi",
      name: "Nagashi mangan",
      english: "Mangan at the draw",
      rule: "J-082, H-8",
      closed: null,
      open: null,
      limit: "mangan",
      each: false,
      situation: true,
      text: "When the wall runs out, a player whose discards are all 1s, 9s and honours, none of them called, is paid a mangan as if by tsumo.",
      example: ["c1", "o9", "wE", "dG", "b9", "wN"],
    });
  }
  return out;
}

/** Every entry the table's rules play, in the order of the rules. */
export function riichiHands(rules: RiichiRules): RiichiHand[] {
  const yaku: RiichiHand[] = YAKU.map((entry) => {
    const shown = PRESENTATION[entry.id];
    if (shown === undefined) throw new Error(`the Riichi index has no entry for ${entry.id}`);
    // Open tanyao is a house rule (H-2): closed only at a table without it.
    const open = entry.id === "tanyao" && !rules.openTanyao ? null : entry.open;
    return {
      id: entry.id,
      name: entry.name,
      english: shown.english,
      group: groupOf(entry.closed),
      rule: entry.rule,
      closed: entry.closed,
      open,
      yakuman: 0,
      limit: null,
      each: false,
      situation: shown.situation === true,
      double: null,
      text: shown.text,
      example: shown.example,
    };
  });
  const yakuman: RiichiHand[] = YAKUMAN.filter((entry) => entry.id !== "renhou" || rules.renhou === "yakuman").map((entry) => {
    const shown = PRESENTATION[entry.id];
    if (shown === undefined) throw new Error(`the Riichi index has no entry for ${entry.id}`);
    return {
      id: entry.id,
      name: entry.name,
      english: shown.english,
      group: "yakuman" as const,
      rule: entry.rule,
      closed: null,
      open: null,
      yakuman: 1,
      limit: null,
      each: false,
      situation: shown.situation === true,
      double: rules.doubleYakuman && shown.double !== undefined ? shown.double : null,
      text: shown.text,
      example: shown.example,
    };
  });
  return [...yaku, ...yakuman, ...extras(rules)];
}

/** The payload of `GET /api/hands?style=riichi`, for the rules of `options` (Casual when absent). */
export function riichiHandIndex(options?: RiichiOptions): {
  readonly style: "riichi";
  readonly preset: RiichiRules["preset"];
  readonly groups: readonly RiichiHandGroup[];
  readonly hands: readonly RiichiHand[];
} {
  const rules = resolveRules(options);
  return { style: "riichi", preset: rules.preset, groups: RIICHI_HAND_GROUPS, hands: riichiHands(rules) };
}

/** The ids that have a line here: for the test that every yaku is listed and none is made up. */
export const INDEXED_IDS: readonly string[] = Object.keys(PRESENTATION);
