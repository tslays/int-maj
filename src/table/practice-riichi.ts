/**
 * Riichi Practice: questions that train the skills a Riichi table asks for,
 * away from a game (rules/riichi/RULES.md in tslays/int-maj-rules).
 *
 *   wait     thirteen tiles in riichi: which tile wins? Often more than one.
 *   yaku     a finished hand, not in riichi: can it win, and with which yaku?
 *   count    a winning hand with its dora: how many han and fu, or which limit?
 *   pay      a win of so many han: what does one player pay, or the winner collect?
 *   furiten  a ready hand, its pond and a discard: may you call Ron?
 *   safe     an opponent's riichi: which of your tiles can never deal in?
 *   name     a finished hand: which yaku does it make?
 *
 * A seeded generator builds the tiles from a theme (all simples, a flush,
 * dragons, three-colour sequences, a hand with no yaku, ...). The theme only
 * shapes what is asked: every answer is graded by the engine, by
 * `scoreHand`, `winEntries`, `isFuriten` and `winsOnDiscard` on a real Riichi
 * board (`board.ts`), never by a list kept here. Questions are dealt and
 * graded by the Casual rules, the preset the courses teach. Player-facing
 * text names no rule number (the `rule` fields stay data). The same seed
 * gives the same question.
 */

// Registers the styles: this module runs the engine directly.
import "../core/styles/index.ts";
import { SEATS, seatWindOf, type GameState, type MeldState, type Seat } from "../core/kernel/game/state.ts";
import { createRng, type Rng } from "../core/kernel/rng.ts";
import { PLAY_TILE_KEYS, WINDS, type Wind } from "../core/kernel/tiles.ts";
import { board } from "../core/styles/riichi/board.ts";
import { riichiHands } from "../core/styles/riichi/hand-index.ts";
import { handOf } from "../core/styles/riichi/hand-state.ts";
import { resolveRules } from "../core/styles/riichi/options.ts";
import { isFuriten, winsOnDiscard } from "../core/styles/riichi/play.ts";
import { basePoints, scoreHand, type RiichiScore } from "../core/styles/riichi/score.ts";
import { winEntries } from "../core/styles/riichi/settle.ts";
import { waitsFor, type Wait } from "../core/styles/riichi/shape.ts";
import { doraAfter, isOrphan, keyOf, kindOf, windIndex } from "../core/styles/riichi/tiles.ts";

export const RI_PRACTICE_KINDS = ["wait", "yaku", "count", "pay", "furiten", "safe", "name"] as const;
export type RiPracticeKind = (typeof RI_PRACTICE_KINDS)[number];

export function isRiPracticeKind(value: unknown): value is RiPracticeKind {
  return (RI_PRACTICE_KINDS as readonly unknown[]).includes(value);
}

/** The rules every question is dealt and graded by: Casual, as the courses teach. */
const RULES = resolveRules(undefined);

export interface RiPracticeMeld {
  readonly kind: MeldState["kind"];
  readonly tiles: readonly string[];
  /** Whom the set was called from, as seen from the seat that called it: its called tile lies on that side. */
  readonly side: "left" | "across" | "right";
  /** The tile called: one of `tiles`. */
  readonly called: string;
}

/** One yaku of a scored win, or a line that adds han but is no yaku (dora, red fives, ura dora). */
export interface RiPracticeYaku {
  readonly id: string;
  readonly name: string;
  readonly han: number;
}

export interface RiPracticeScore {
  readonly yaku: readonly RiPracticeYaku[];
  /** The yakuman multiple; 0 when the hand is none. */
  readonly yakuman: number;
  readonly han: number;
  readonly fu: number;
  readonly dora: number;
  readonly red: number;
  readonly ura: number;
  readonly limit: string | null;
  readonly base: number;
  readonly ron: number;
  readonly tsumo: { readonly dealer: number; readonly other: number };
  /** "3 han 30 fu", or the limit ("Mangan"). */
  readonly value: string;
}

export interface RiPracticeQuestion {
  readonly style: "riichi";
  readonly kind: RiPracticeKind;
  /** What the tiles were built to show; the missed list counts these. */
  readonly topic: string;
  /** The concealed tiles shown (the app sorts them); the winning tile among them where there is one. */
  readonly tiles: readonly string[];
  readonly melds: readonly RiPracticeMeld[];
  readonly seatWind: Wind;
  readonly roundWind: Wind;
  readonly dealer: boolean;
  /** You declared riichi. */
  readonly riichi: boolean;
  readonly selfDrawn: boolean;
  /** The discarder's seat wind on a ron (and the thrower in `furiten`); null on a tsumo. */
  readonly from: Wind | null;
  /** The tile the hand is won with (`yaku`, `count`, `pay`, `name`), or the tile thrown (`furiten`); null otherwise. */
  readonly winningTile: string | null;
  readonly doraIndicators: readonly string[];
  /** Shown only after the answer, and only for a riichi winner. */
  readonly uraIndicators: readonly string[];
  /** Four choices (three for `furiten`): tile keys for `wait` and `safe`. */
  readonly options: readonly { readonly id: string; readonly label: string }[];
  /** The right choices: one, or for `wait` every winning tile among the options. */
  readonly correct: readonly string[];
  /** The win as the engine scores it; null when the tiles are no win. For `wait`, the first right tile's win. */
  readonly score: RiPracticeScore | null;
  /** `wait`: every winning tile and how it waits. */
  readonly wins: readonly { readonly tile: string; readonly wait: string }[];
  /** `pay`: whose payment is asked (null: the winner's whole collection), the honba and riichi sticks, every payment. */
  readonly pay: {
    readonly payer: Wind | null;
    readonly honba: number;
    readonly sticks: number;
    readonly payments: readonly { readonly from: Wind; readonly points: number; readonly honba: boolean }[];
  } | null;
  /** `furiten`: your pond, what was let pass, and why the answer is what it is. */
  readonly furiten: {
    readonly pond: readonly string[];
    /** A winning tile you let pass: when, and who threw it. */
    readonly passed: { readonly tile: string; readonly by: Wind; readonly since: "riichi" | "last-discard" | "before-last-discard" } | null;
    readonly waits: readonly string[];
    /** Why: the answer's reason in a word. */
    readonly why: "clean" | "own-pond" | "passed" | "riichi-passed" | "passed-before" | "no-wait";
  } | null;
  /** `safe`: who is in riichi, their pond (the riichi tile last), what they waited on, and each choice's fate. */
  readonly safe: {
    readonly by: Wind;
    readonly pond: readonly string[];
    readonly waits: readonly string[];
    /** The choices that would have dealt in. */
    readonly dealsIn: readonly string[];
    /** The choices that are suji of a pond tile: safer, never safe. */
    readonly suji: readonly { readonly tile: string; readonly of: string }[];
  } | null;
}

/* ------------------------------------------------------------ tiles */

const SUITS = ["b", "c", "o"] as const;
const DRAGONS = ["dR", "dG", "dW"];
const WIND_KEYS = WINDS.map((wind) => `w${wind}`);
const HONOURS = [...WIND_KEYS, ...DRAGONS];

const pick = <T>(rng: Rng, items: readonly T[]): T => items[rng.int(items.length)]!;
const kindKeyOf = (key: string): string => keyOf(kindOf(key));
const isSuitKey = (key: string): boolean => /^[bco][0-9]$/.test(key);
const rankOfKey = (key: string): number => (key[1] === "0" ? 5 : Number(key[1]));

/** Counts of tiles used so far, by kind, so no kind is used more than four times. */
class Pool {
  private readonly counts = new Map<string, number>();
  left(key: string): number {
    return 4 - (this.counts.get(kindKeyOf(key)) ?? 0);
  }
  take(keys: readonly string[]): boolean {
    const need = new Map<string, number>();
    for (const key of keys) need.set(kindKeyOf(key), (need.get(kindKeyOf(key)) ?? 0) + 1);
    for (const [key, count] of need) if (this.left(key) < count) return false;
    for (const [key, count] of need) this.counts.set(key, (this.counts.get(key) ?? 0) + count);
    return true;
  }
  /** Every tile the wall still holds, one key per tile. */
  free(): string[] {
    return PLAY_TILE_KEYS.flatMap((key) => Array.from({ length: Math.max(0, this.left(key)) }, () => key));
  }
}

interface Group {
  readonly kind: "chow" | "pung";
  readonly tiles: readonly string[];
}

const chow = (suit: string, start: number): Group => ({ kind: "chow", tiles: [0, 1, 2].map((step) => `${suit}${start + step}`) });
const pung = (key: string): Group => ({ kind: "pung", tiles: [key, key, key] });

function drawSet(pool: Pool, make: () => Group): Group | null {
  for (let tries = 0; tries < 12; tries += 1) {
    const set = make();
    if (pool.take(set.tiles)) return set;
  }
  return null;
}

function drawPair(pool: Pool, make: () => string): string | null {
  for (let tries = 0; tries < 12; tries += 1) {
    const key = make();
    if (pool.take([key, key])) return key;
  }
  return null;
}

/* ------------------------------------------------------------ themes */

/** What a hand is built to show. The engine, not the theme, says what it scores. */
export const RI_PRACTICE_THEMES = [
  "pinfu",
  "tanyao",
  "yakuhai",
  "honitsu",
  "chinitsu",
  "toitoi",
  "sanshoku",
  "ittsuu",
  "iipeikou",
  "chanta",
  "chiitoitsu",
  "plain",
  "no-yaku",
  "dragon-pair",
  "guest-wind",
] as const;
export type RiPracticeTheme = (typeof RI_PRACTICE_THEMES)[number];

/** The yaku a theme is built to make (the `name` drill's answer). */
const THEME_YAKU: Partial<Record<RiPracticeTheme, string>> = {
  pinfu: "pinfu",
  tanyao: "tanyao",
  honitsu: "honitsu",
  chinitsu: "chinitsu",
  toitoi: "toitoi",
  sanshoku: "sanshoku",
  ittsuu: "ittsuu",
  iipeikou: "iipeikou",
  chanta: "chanta",
  chiitoitsu: "chiitoitsu",
};

/** Yaku a player mixes up with a theme's: the `name` drill offers these beside it. */
const LOOKALIKES: Readonly<Record<string, readonly string[]>> = {
  pinfu: ["tanyao", "iipeikou", "sanshoku", "ittsuu"],
  tanyao: ["pinfu", "chanta", "toitoi", "honitsu"],
  honitsu: ["chinitsu", "chanta", "toitoi", "tanyao"],
  chinitsu: ["honitsu", "ittsuu", "pinfu", "junchan"],
  toitoi: ["sanankou", "sanshoku-doukou", "honitsu", "chiitoitsu"],
  sanshoku: ["ittsuu", "sanshoku-doukou", "iipeikou", "pinfu"],
  ittsuu: ["sanshoku", "chinitsu", "chanta", "pinfu"],
  iipeikou: ["ryanpeikou", "sanshoku", "pinfu", "chiitoitsu"],
  chanta: ["junchan", "honroutou", "tanyao", "honitsu"],
  chiitoitsu: ["toitoi", "ryanpeikou", "iipeikou", "honitsu"],
};

interface Seats {
  readonly seatWind: Wind;
  readonly roundWind: Wind;
}

interface Built {
  readonly sets: readonly Group[];
  /** The pair; empty for seven pairs. */
  readonly pair: string;
  /** Seven pairs: the seven kinds. */
  readonly pairs?: readonly string[];
  /** Sets that may be called (open hand); the others stay concealed. */
  readonly open: boolean;
}

const anyChow = (rng: Rng, suit?: string, starts: readonly number[] = [1, 2, 3, 4, 5, 6, 7]) => () =>
  chow(suit ?? pick(rng, SUITS), pick(rng, starts));
const anySuit = (rng: Rng, suit?: string, ranks: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9]) => () => `${suit ?? pick(rng, SUITS)}${pick(rng, ranks)}`;
const SIMPLE = [2, 3, 4, 5, 6, 7, 8];
/** Winds that are worth nothing to this seat in this round. */
const guestWinds = (seats: Seats) => WIND_KEYS.filter((key) => key !== `w${seats.seatWind}` && key !== `w${seats.roundWind}`);
const valueHonours = (seats: Seats) => [...DRAGONS, `w${seats.seatWind}`, `w${seats.roundWind}`];

/** The sets and pair of a theme; `closed` keeps every set concealed. */
function build(theme: RiPracticeTheme, rng: Rng, pool: Pool, seats: Seats, closed: boolean): Built | null {
  const sets: Group[] = [];
  const add = (make: () => Group, times = 1): boolean => {
    for (let i = 0; i < times; i += 1) {
      const set = drawSet(pool, make);
      if (set === null) return false;
      sets.push(set);
    }
    return true;
  };
  const suit = pick(rng, SUITS);
  const open = !closed && rng.next() < 0.6;
  const plainPair = () => (rng.next() < 0.2 ? pick(rng, guestWinds(seats)) : anySuit(rng)());
  let pair: string | null = null;
  switch (theme) {
    case "pinfu":
      if (!add(anyChow(rng), 4)) return null;
      pair = drawPair(pool, plainPair);
      return pair === null ? null : { sets, pair, open: false };
    case "tanyao":
      if (!add(() => (rng.next() < 0.75 ? anyChow(rng, undefined, [2, 3, 4, 5, 6])() : pung(anySuit(rng, undefined, SIMPLE)())), 4)) return null;
      pair = drawPair(pool, anySuit(rng, undefined, SIMPLE));
      return pair === null ? null : { sets, pair, open };
    case "yakuhai":
      if (!add(() => pung(pick(rng, valueHonours(seats))))) return null;
      if (!add(() => (rng.next() < 0.7 ? anyChow(rng)() : pung(anySuit(rng)())), 3)) return null;
      pair = drawPair(pool, anySuit(rng));
      return pair === null ? null : { sets, pair, open };
    case "honitsu": {
      const honours = 1 + rng.int(2);
      if (!add(() => pung(pick(rng, HONOURS)), honours)) return null;
      if (!add(() => (rng.next() < 0.65 ? anyChow(rng, suit)() : pung(anySuit(rng, suit)())), 4 - honours)) return null;
      pair = drawPair(pool, rng.next() < 0.3 ? () => pick(rng, HONOURS) : anySuit(rng, suit));
      return pair === null ? null : { sets, pair, open };
    }
    case "chinitsu":
      if (!add(() => (rng.next() < 0.7 ? anyChow(rng, suit)() : pung(anySuit(rng, suit)())), 4)) return null;
      pair = drawPair(pool, anySuit(rng, suit));
      return pair === null ? null : { sets, pair, open };
    case "toitoi":
      if (!add(() => pung(rng.next() < 0.2 ? pick(rng, HONOURS) : anySuit(rng)()), 4)) return null;
      pair = drawPair(pool, anySuit(rng));
      return pair === null ? null : { sets, pair, open: !closed };
    case "sanshoku": {
      const start = 1 + rng.int(7);
      if (!add(() => chow("b", start)) || !add(() => chow("c", start)) || !add(() => chow("o", start))) return null;
      if (!add(() => (rng.next() < 0.6 ? anyChow(rng)() : pung(anySuit(rng)())))) return null;
      pair = drawPair(pool, plainPair);
      return pair === null ? null : { sets, pair, open };
    }
    case "ittsuu":
      if (!add(() => chow(suit, 1)) || !add(() => chow(suit, 4)) || !add(() => chow(suit, 7))) return null;
      if (!add(() => (rng.next() < 0.6 ? anyChow(rng)() : pung(anySuit(rng)())))) return null;
      pair = drawPair(pool, plainPair);
      return pair === null ? null : { sets, pair, open };
    case "iipeikou": {
      const twin = anyChow(rng)();
      if (!add(() => twin, 2)) return null;
      if (!add(() => (rng.next() < 0.7 ? anyChow(rng)() : pung(anySuit(rng)())), 2)) return null;
      pair = drawPair(pool, plainPair);
      return pair === null ? null : { sets, pair, open: false };
    }
    case "chanta": {
      const ends = () => (rng.next() < 0.6 ? chow(pick(rng, SUITS), pick(rng, [1, 7])) : pung(rng.next() < 0.5 ? pick(rng, HONOURS) : anySuit(rng, undefined, [1, 9])()));
      if (!add(() => chow(pick(rng, SUITS), pick(rng, [1, 7])))) return null;
      if (!add(ends, 3)) return null;
      pair = drawPair(pool, () => (rng.next() < 0.5 ? pick(rng, HONOURS) : anySuit(rng, undefined, [1, 9])()));
      return pair === null ? null : { sets, pair, open };
    }
    case "chiitoitsu": {
      const pairs: string[] = [];
      for (let tries = 0; pairs.length < 7 && tries < 60; tries += 1) {
        const key = rng.next() < 0.25 ? pick(rng, HONOURS) : anySuit(rng)();
        if (pairs.includes(key) || !pool.take([key, key])) continue;
        pairs.push(key);
      }
      return pairs.length === 7 ? { sets: [], pair: "", pairs, open: false } : null;
    }
    case "plain":
      // Chows and pungs with a terminal or a guest wind: nothing of value but riichi.
      if (!add(() => (rng.next() < 0.7 ? anyChow(rng)() : pung(rng.next() < 0.15 ? pick(rng, guestWinds(seats)) : anySuit(rng)())), 4)) return null;
      pair = drawPair(pool, plainPair);
      return pair === null ? null : { sets, pair, open: false };
    case "no-yaku":
    case "dragon-pair":
    case "guest-wind": {
      // Open, in several suits, with a terminal: no all simples, no flush, no value set.
      if (theme === "guest-wind" && !add(() => pung(pick(rng, guestWinds(seats))))) return null;
      if (!add(() => chow(pick(rng, SUITS), pick(rng, [1, 7])))) return null;
      if (!add(() => (rng.next() < 0.75 ? anyChow(rng)() : pung(anySuit(rng)())), theme === "guest-wind" ? 2 : 3)) return null;
      pair = drawPair(pool, theme === "dragon-pair" ? () => pick(rng, DRAGONS) : plainPair);
      return pair === null ? null : { sets, pair, open: true };
    }
  }
}

/* ------------------------------------------------------------ the deal */

interface Dealt {
  readonly theme: RiPracticeTheme;
  readonly seats: Seats;
  /** Fourteen, the melds aside; the winning tile among them. */
  readonly concealed: readonly string[];
  readonly melds: readonly MeldState[];
  /** Each meld's source side and called tile, in the order of `melds`. */
  readonly calls: readonly { readonly side: RiPracticeMeld["side"]; readonly called: string }[];
  readonly winningTile: string;
  readonly pool: Pool;
}

/** Gives one five of a suit its red tile now and then (Casual plays one red five a suit). */
function redden(rng: Rng, tiles: string[]): string[] {
  const used = new Set<string>();
  return tiles.map((key) => {
    if (!isSuitKey(key) || key[1] !== "5" || used.has(key[0]!) || rng.next() >= 0.35) return key;
    used.add(key[0]!);
    return `${key[0]}0`;
  });
}

function deal(theme: RiPracticeTheme, rng: Rng, closed: boolean): Dealt | null {
  const seats: Seats = { seatWind: pick(rng, WINDS), roundWind: rng.next() < 0.7 ? "E" : "S" };
  const pool = new Pool();
  const built = build(theme, rng, pool, seats, closed);
  if (built === null) return null;
  const melds: MeldState[] = [];
  const calls: Dealt["calls"][number][] = [];
  const concealedSets: Group[] = [];
  // An open hand calls one or two of its sets; a no-yaku hand calls at least one, so it cannot win on menzen tsumo.
  const callCount = built.open ? 1 + rng.int(2) : 0;
  for (const [index, set] of rng.shuffle(built.sets).entries()) {
    if (index < callCount) {
      const tiles = redden(rng, [...set.tiles]);
      melds.push({ kind: set.kind, tiles, exposed: true });
      // A chi comes only from the player on the left; a pon or kan from any of the three.
      calls.push({ side: set.kind === "chow" ? "left" : pick(rng, ["left", "across", "right"] as const), called: pick(rng, tiles) });
    } else concealedSets.push(set);
  }
  const concealed =
    built.pairs !== undefined
      ? redden(rng, built.pairs.flatMap((key) => [key, key]))
      : redden(rng, [...concealedSets.flatMap((set) => set.tiles), built.pair, built.pair]);
  const winningTile = pick(rng, concealed);
  return { theme, seats, concealed, melds, calls, winningTile, pool };
}

/* ------------------------------------------------------------ the engine */

interface How {
  readonly selfDrawn: boolean;
  readonly riichi: boolean;
  readonly dora: readonly string[];
  readonly ura: readonly string[];
}

const PLAYER: Seat = "E";

/** The dealer that gives the player (seat E) this seat wind. */
function dealerFor(seatWind: Wind): Seat {
  return SEATS[(SEATS.length - WINDS.indexOf(seatWind)) % SEATS.length]!;
}

function scoreOf(dealt: Pick<Dealt, "seats" | "melds">, concealed: readonly string[], tile: string, how: How): RiichiScore | null {
  return scoreHand({
    concealed,
    melds: dealt.melds,
    winningTile: tile,
    situation: {
      selfDrawn: how.selfDrawn,
      riichi: how.riichi ? 1 : 0,
      ippatsu: false,
      chankan: false,
      rinshan: false,
      haitei: false,
      houtei: false,
      tenhou: false,
      chiihou: false,
      renhou: false,
      seatWind: windIndex(dealt.seats.seatWind),
      roundWind: windIndex(dealt.seats.roundWind),
    },
    dealer: dealt.seats.seatWind === "E",
    doraIndicators: how.dora,
    uraIndicators: how.riichi ? how.ura : [],
    rules: RULES,
  });
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "3 han 30 fu", or the limit's name. */
function valueOf(han: number, fu: number, limit: string | null, yakuman = 0): string {
  if (yakuman > 0) return yakuman === 1 ? "Yakuman" : `${yakuman}× yakuman`;
  if (limit !== null) return capital(limit);
  return `${han} han ${fu} fu`;
}

function practiceScore(score: RiichiScore): RiPracticeScore {
  return {
    yaku: score.yaku.map((entry) => ({ id: entry.id, name: entry.name, han: entry.han })),
    yakuman: score.yakuman,
    han: score.han,
    fu: score.fu,
    dora: score.dora,
    red: score.red,
    ura: score.ura,
    limit: score.limit,
    base: score.base,
    ron: score.ron,
    tsumo: score.tsumo,
    value: valueOf(score.han, score.fu, score.limit, score.yakuman),
  };
}

/** The yaku's name as players read it: "Tanyao (all simples)", "Yakuhai: White dragon". */
const YAKU_LABEL = new Map(
  riichiHands(RULES).map((hand) => [hand.id, hand.name.includes(":") ? hand.name : `${hand.name} (${hand.english.charAt(0).toLowerCase()}${hand.english.slice(1)})`]),
);
const yakuLabel = (id: string): string => YAKU_LABEL.get(id) ?? id;

/** A dora indicator (and the ura beneath) from what the wall still holds. */
function indicators(rng: Rng, pool: Pool, riichi: boolean): { dora: string[]; ura: string[] } {
  const free = rng.shuffle(pool.free());
  const dora = free[0]!;
  pool.take([dora]);
  if (!riichi) return { dora: [dora], ura: [] };
  const ura = free.find((key, index) => index > 0 && pool.left(key) > 0) ?? free[1]!;
  pool.take([ura]);
  return { dora: [dora], ura: [ura] };
}

/** Discards: real tiles the wall still holds, none of the kinds in `avoid`. */
function pondFrom(rng: Rng, pool: Pool, count: number, avoid: ReadonlySet<number>): string[] {
  const out: string[] = [];
  for (const key of rng.shuffle(pool.free())) {
    if (out.length >= count) break;
    if (avoid.has(kindOf(key)) || !pool.take([key])) continue;
    out.push(key);
  }
  return out;
}

/* ------------------------------------------------------------ questions */

/** The themes each drill draws from. */
const THEMES_FOR: Readonly<Record<RiPracticeKind, readonly RiPracticeTheme[]>> = {
  wait: ["pinfu", "tanyao", "iipeikou", "honitsu", "chinitsu", "chinitsu", "chiitoitsu", "plain", "plain"],
  yaku: ["tanyao", "yakuhai", "honitsu", "pinfu", "plain", "no-yaku", "no-yaku", "dragon-pair", "guest-wind"],
  count: ["pinfu", "tanyao", "yakuhai", "honitsu", "chinitsu", "toitoi", "sanshoku", "ittsuu", "iipeikou", "chanta", "chiitoitsu", "plain"],
  pay: ["pinfu", "tanyao", "yakuhai", "honitsu", "chinitsu", "toitoi", "sanshoku", "ittsuu", "iipeikou", "chanta", "chiitoitsu", "plain"],
  furiten: ["pinfu", "tanyao", "iipeikou", "honitsu", "chinitsu", "plain"],
  safe: ["pinfu", "tanyao", "iipeikou", "honitsu", "plain"],
  name: ["pinfu", "tanyao", "yakuhai", "honitsu", "chinitsu", "toitoi", "sanshoku", "ittsuu", "iipeikou", "chanta", "chiitoitsu"],
};

/**
 * A question of `kind`, the same for the same seed. `focus` names themes the
 * player has missed: about half the time the hand is built from one.
 */
export function riPracticeQuestion(seed: string, kind: RiPracticeKind, focus: readonly string[] = []): RiPracticeQuestion {
  const rng = createRng(`ri-practice/${kind}/${seed}`);
  const themes = THEMES_FOR[kind];
  const fromMissed = themes.filter((theme, index) => focus.includes(theme) && themes.indexOf(theme) === index);
  const useMissed = fromMissed.length > 0 && rng.next() < 0.5;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const theme = useMissed && attempt < 40 ? pick(rng, fromMissed) : pick(rng, themes);
    const question = ASK[kind](theme, rng, attempt);
    if (question !== null) return question;
  }
  throw new Error(`no ${kind} question from seed ${seed}`);
}

type Ask = (theme: RiPracticeTheme, rng: Rng, attempt: number) => RiPracticeQuestion | null;

const ASK: Readonly<Record<RiPracticeKind, Ask>> = {
  wait: waitQuestion,
  yaku: yakuQuestion,
  count: (theme, rng) => scoredQuestion("count", theme, rng),
  pay: (theme, rng) => scoredQuestion("pay", theme, rng),
  furiten: furitenQuestion,
  safe: safeQuestion,
  name: nameQuestion,
};

function common(kind: RiPracticeKind, dealt: Dealt, how: How) {
  return {
    style: "riichi" as const,
    kind,
    topic: dealt.theme,
    melds: dealt.melds.map((meld, index) => ({ kind: meld.kind, tiles: meld.tiles, ...dealt.calls[index]! })),
    seatWind: dealt.seats.seatWind,
    roundWind: dealt.seats.roundWind,
    dealer: dealt.seats.seatWind === "E",
    riichi: how.riichi,
    selfDrawn: how.selfDrawn,
    doraIndicators: how.dora,
    uraIndicators: how.riichi ? how.ura : [],
    wins: [],
    pay: null,
    furiten: null,
    safe: null,
  };
}

/** A discarder for a ron: one of the other three, as a seat wind. */
function otherWind(rng: Rng, seats: Seats): Wind {
  return pick(rng, WINDS.filter((wind) => wind !== seats.seatWind));
}

/** Tiles near the hand's own (a rank or two away), then any: the decoys of a tile question. */
function nearTiles(rng: Rng, held: readonly string[], usable: (key: string) => boolean): string[] {
  const near = new Set<string>();
  for (const key of held) {
    if (isSuitKey(key)) {
      const rank = rankOfKey(key);
      for (const step of [-2, -1, 1, 2]) if (rank + step >= 1 && rank + step <= 9) near.add(`${key[0]}${rank + step}`);
    } else near.add(key);
  }
  const close = rng.shuffle([...near].filter(usable));
  const rest = rng.shuffle(PLAY_TILE_KEYS.filter((key) => usable(key) && !near.has(key)));
  return [...close, ...rest];
}

const WAIT_WORDS: Readonly<Record<Wait, string>> = {
  ryanmen: "two-sided wait",
  kanchan: "middle wait",
  penchan: "edge wait",
  shanpon: "wait on either pair",
  tanki: "pair wait",
};

function waitWords(score: RiichiScore): string {
  if (score.reading.kind === "pairs") return "seven pairs: a pair wait";
  if (score.reading.kind === "orphans") return "thirteen orphans";
  return WAIT_WORDS[score.reading.wait];
}

/** Thirteen tiles in riichi: which tile wins? Every tile that completes the shape does, since riichi is a yaku. */
function waitQuestion(theme: RiPracticeTheme, rng: Rng): RiPracticeQuestion | null {
  const dealt = deal(theme, rng, true);
  if (dealt === null) return null;
  const at = dealt.concealed.indexOf(dealt.winningTile);
  const thirteen = dealt.concealed.filter((_, index) => index !== at);
  const how: How = { selfDrawn: false, riichi: true, ...indicators(rng, dealt.pool, true) };
  const wins: { tile: string; wait: string; score: RiichiScore }[] = [];
  for (const kind of waitsFor(thirteen, [])) {
    const tile = keyOf(kind);
    const score = scoreOf(dealt, [...thirteen, tile], tile, how);
    if (score !== null) wins.push({ tile, wait: waitWords(score), score });
  }
  if (wins.length === 0 || wins.length > 6) return null;
  const winning = new Set(wins.map((win) => win.tile));
  const held = (key: string) => thirteen.filter((tile) => kindOf(tile) === kindOf(key)).length;
  const right = rng.shuffle(wins).slice(0, rng.next() < 0.5 ? 1 : 2);
  const decoys = nearTiles(rng, thirteen, (key) => !winning.has(key) && held(key) < 4).slice(0, 4 - right.length);
  const options = rng.shuffle([...right.map((win) => win.tile), ...decoys]).map((key) => ({ id: key, label: key }));
  return {
    ...common("wait", dealt, how),
    tiles: thirteen,
    from: null,
    winningTile: null,
    options,
    correct: right.map((win) => win.tile),
    score: practiceScore(right[0]!.score),
    wins: wins.map(({ tile, wait }) => ({ tile, wait })),
  };
}

/** Yaku that are not in this score, the ones a player most often thinks they have first. */
function trapYaku(dealt: Dealt, how: How, scored: ReadonlySet<string>): string[] {
  const all = [...dealt.concealed, ...dealt.melds.flatMap((meld) => meld.tiles)];
  const traps: string[] = [];
  if (!how.riichi) traps.push("riichi");
  if (all.some((key) => isOrphan(kindOf(key)))) traps.push("tanyao");
  if (dealt.melds.length > 0) traps.push("pinfu", "menzen-tsumo");
  else if (!how.selfDrawn) traps.push("menzen-tsumo");
  for (const dragon of DRAGONS) if (all.filter((key) => key === dragon).length === 2) traps.push(dragon === "dR" ? "chun" : dragon === "dG" ? "hatsu" : "haku");
  if (WIND_KEYS.some((wind) => all.filter((key) => key === wind).length >= 3)) traps.push("seat-wind", "round-wind");
  const fill = ["tanyao", "pinfu", "menzen-tsumo", "honitsu", "toitoi", "iipeikou", "haku", "chun"];
  return [...new Set([...traps, ...fill])].filter((id) => !scored.has(id));
}

/** A finished hand, not in riichi: can it win, and with which yaku? "No yaku" is one of the choices. */
function yakuQuestion(theme: RiPracticeTheme, rng: Rng, attempt: number): RiPracticeQuestion | null {
  const dealt = deal(theme, rng, theme === "pinfu" || theme === "plain");
  if (dealt === null) return null;
  const closed = dealt.melds.length === 0;
  const selfDrawn = closed && rng.next() < 0.4;
  const how: How = { selfDrawn, riichi: false, dora: [], ura: [] };
  const score = scoreOf(dealt, dealt.concealed, dealt.winningTile, how);
  // About two questions in five are no win; the no-yaku themes are built for them.
  const noYakuTheme = theme === "no-yaku" || theme === "dragon-pair" || theme === "guest-wind";
  if (attempt < 30 && (score === null) !== noYakuTheme && theme !== "plain") return null;
  if (score !== null && score.yakuman > 0) return null;
  const scored = new Set(score?.yaku.map((entry) => entry.id) ?? []);
  const right = score === null ? null : pick(rng, score.yaku).id;
  const decoys = rng.shuffle(trapYaku(dealt, how, scored).slice(0, 5)).slice(0, right === null ? 3 : 2);
  const named = rng.shuffle([...(right === null ? [] : [right]), ...decoys]).map((id) => ({ id, label: yakuLabel(id) }));
  const from = selfDrawn ? null : otherWind(rng, dealt.seats);
  return {
    ...common("yaku", dealt, how),
    tiles: dealt.concealed,
    from,
    winningTile: dealt.winningTile,
    options: [...named, { id: "none", label: "No yaku: it can't win" }],
    correct: [right ?? "none"],
    score: score === null ? null : practiceScore(score),
  };
}

/** A win the drills can score: a hand with a yaku, how it was won, and its dora. */
function scoredWin(theme: RiPracticeTheme, rng: Rng) {
  const dealt = deal(theme, rng, false);
  if (dealt === null) return null;
  const closed = dealt.melds.length === 0;
  const riichi = closed && rng.next() < 0.55;
  const selfDrawn = rng.next() < 0.4;
  const how: How = { selfDrawn, riichi, ...indicators(rng, dealt.pool, riichi) };
  const score = scoreOf(dealt, dealt.concealed, dealt.winningTile, how);
  if (score === null || score.yakuman > 0) return null;
  return { dealt, how, score };
}

/** Values a player gets wrong: a han or a band of fu off (20 fu only where a hand can have it: a self-draw). */
function valueDecoys(rng: Rng, score: RiichiScore, selfDrawn: boolean): string[] {
  const answer = valueOf(score.han, score.fu, score.limit);
  const lowest = selfDrawn ? 20 : 30;
  const fus = score.reading.kind === "pairs" ? [25] : [20, 30, 40, 50, 60, 70].filter((fu) => fu >= lowest && Math.abs(fu - score.fu) <= 20);
  const out = new Set<string>();
  const add = (han: number, fu: number) => {
    if (han < 1) return;
    const { limit } = basePoints(han, fu, 0, RULES);
    const label = valueOf(han, fu, limit);
    if (label !== answer) out.add(label);
  };
  for (const fu of rng.shuffle(fus)) add(score.han, fu);
  for (const step of [-1, 1, -2, 2]) add(score.han + step, score.fu);
  for (const fu of fus) {
    add(score.han + 1, fu);
    add(score.han - 1, fu);
  }
  return rng.shuffle([...out].slice(0, 6));
}

/** Basic points of a value label, to put the choices in order. */
function valueOrder(label: string): number {
  const limits = ["Mangan", "Haneman", "Baiman", "Sanbaiman", "Counted yakuman", "Yakuman"];
  const at = limits.indexOf(label);
  if (at >= 0) return 10_000 + at;
  const match = /^(\d+) han (\d+) fu$/.exec(label);
  return match === null ? 0 : basePoints(Number(match[1]), Number(match[2]), 0, RULES).base;
}

/** `count` and `pay`: a winning hand with its dora; its value, or who pays what. */
function scoredQuestion(kind: "count" | "pay", theme: RiPracticeTheme, rng: Rng): RiPracticeQuestion | null {
  const won = scoredWin(theme, rng);
  if (won === null) return null;
  const { dealt, how, score } = won;
  const from = how.selfDrawn ? null : otherWind(rng, dealt.seats);
  const base = { ...common(kind, dealt, how), tiles: dealt.concealed, from, winningTile: dealt.winningTile, score: practiceScore(score) };
  if (kind === "count") {
    const answer = valueOf(score.han, score.fu, score.limit);
    const decoys = valueDecoys(rng, score, how.selfDrawn).slice(0, 3);
    if (decoys.length < 3) return null;
    const options = [answer, ...decoys].sort((a, b) => valueOrder(a) - valueOrder(b)).map((label) => ({ id: label, label }));
    return { ...base, options, correct: [answer] };
  }
  // Who pays what, on a real board: the engine's own settlement, with honba and the riichi sticks on the table.
  const honba = rng.next() < 0.4 ? 1 + rng.int(2) : 0;
  const sticks = (how.riichi ? 1 : 0) + (rng.next() < 0.3 ? 1 : 0);
  const state = board({
    seats: { [PLAYER]: { hand: dealt.concealed.join(" "), melds: dealt.melds.map((meld) => ({ kind: meld.kind, tiles: meld.tiles.join(" ") })) } },
    dealer: dealerFor(dealt.seats.seatWind),
    prevailingWind: dealt.seats.roundWind,
    honba,
  });
  const seatOf = (wind: Wind): Seat => SEATS.find((seat) => seatWindOf(state, seat) === wind)!;
  const entries = winEntries(state, PLAYER, from === null ? null : seatOf(from), score, honba, RULES);
  const payments = entries.map((entry) => ({ from: seatWindOf(state, entry.from), points: entry.points ?? 0, honba: entry.kind === "riichi:honba" }));
  const losers = WINDS.filter((wind) => wind !== dealt.seats.seatWind);
  const roll = rng.next();
  const payer: Wind | null = roll < 0.3 ? null : from !== null ? from : pick(rng, losers);
  const owed = (wind: Wind | null) => payments.filter((entry) => wind === null || entry.from === wind).reduce((sum, entry) => sum + entry.points, 0);
  const answer = owed(payer) + (payer === null ? sticks * 1000 : 0);
  // The slips: the wrong side's table, the other payer's share, the honba or the sticks forgotten, a doubling.
  const dealer = dealt.seats.seatWind === "E";
  const other = basePoints(score.han, score.fu, 0, RULES);
  const flipped = dealer ? Math.ceil((other.base * 4) / 100) * 100 : Math.ceil((other.base * 6) / 100) * 100;
  const honbaPart = payments.filter((entry) => entry.honba && (payer === null || entry.from === payer)).reduce((sum, entry) => sum + entry.points, 0);
  const slips = [
    score.ron,
    flipped,
    score.tsumo.other,
    score.tsumo.dealer,
    score.tsumo.other * 3,
    score.tsumo.dealer + score.tsumo.other * 2,
    answer - honbaPart,
    answer - sticks * 1000,
    answer + 300 * Math.max(1, honba),
    answer * 2,
    Math.ceil(answer / 200) * 100,
  ].filter((value) => value > 0 && value % 100 === 0 && value !== answer);
  const decoys = rng.shuffle([...new Set(slips)]).slice(0, 3);
  if (decoys.length < 3) return null;
  const options = [answer, ...decoys].sort((a, b) => a - b).map((value) => ({ id: String(value), label: value.toLocaleString("en") }));
  return { ...base, options, correct: [String(answer)], pay: { payer, honba, sticks, payments } };
}

/** A finished hand: which yaku does it make? One choice is the hand's own; the others are its lookalikes. */
function nameQuestion(theme: RiPracticeTheme, rng: Rng): RiPracticeQuestion | null {
  const dealt = deal(theme, rng, false);
  if (dealt === null) return null;
  const closed = dealt.melds.length === 0;
  const selfDrawn = closed && rng.next() < 0.3;
  const how: How = { selfDrawn, riichi: false, dora: [], ura: [] };
  const score = scoreOf(dealt, dealt.concealed, dealt.winningTile, how);
  if (score === null || score.yakuman > 0) return null;
  const scored = new Set(score.yaku.map((entry) => entry.id));
  const own = THEME_YAKU[theme];
  const right = own !== undefined && scored.has(own) ? own : theme === "yakuhai" ? score.yaku.find((entry) => entry.id !== "menzen-tsumo")?.id : undefined;
  if (right === undefined) return null;
  const pool = [...(LOOKALIKES[right] ?? ["tanyao", "toitoi", "honitsu", "shousangen"]), "sanshoku", "toitoi", "chanta", "honitsu", "ittsuu"];
  const decoys = rng.shuffle([...new Set(pool)].filter((id) => !scored.has(id) && YAKU_LABEL.has(id))).slice(0, 3);
  if (decoys.length < 3) return null;
  const options = rng.shuffle([right, ...decoys]).map((id) => ({ id, label: yakuLabel(id) }));
  return {
    ...common("name", dealt, how),
    tiles: dealt.concealed,
    from: selfDrawn ? null : otherWind(rng, dealt.seats),
    winningTile: dealt.winningTile,
    options,
    correct: [right],
    score: practiceScore(score),
  };
}

/* ------------------------------------------------------------ furiten */

const FURITEN_CASES = ["clean", "own-pond", "passed", "riichi-passed", "passed-before", "no-wait"] as const;

/** A ready hand, its pond and a discard: may you call Ron? Graded by the engine's furiten (`isFuriten`) on a board. */
function furitenQuestion(theme: RiPracticeTheme, rng: Rng): RiPracticeQuestion | null {
  const dealt = deal(theme, rng, true);
  if (dealt === null) return null;
  const at = dealt.concealed.indexOf(dealt.winningTile);
  const thirteen = dealt.concealed.filter((_, index) => index !== at);
  const waits = waitsFor(thirteen, []);
  if (waits.length === 0 || waits.length > 4) return null;
  const which = pick(rng, FURITEN_CASES);
  const riichi = which === "riichi-passed" || ((which === "clean" || which === "own-pond" || which === "no-wait") && rng.next() < 0.5);
  const how: How = { selfDrawn: false, riichi, dora: [], ura: [] };
  // Without riichi every wait must have a yaku by ron, so "doesn't win" only ever means "not a winning tile".
  if (waits.some((kind) => scoreOf(dealt, [...thirteen, keyOf(kind)], keyOf(kind), how) === null)) return null;
  const waitSet = new Set(waits);
  const pond = pondFrom(rng, dealt.pool, 5 + rng.int(4), waitSet);
  if (pond.length < 5) return null;
  const thrower = otherWind(rng, dealt.seats);
  const takeWait = (): string | null => {
    const key = keyOf(pick(rng, waits));
    return dealt.pool.take([key]) ? key : null;
  };
  const discard = which === "no-wait" ? pondFrom(rng, dealt.pool, 1, waitSet)[0] : takeWait();
  if (discard === undefined || discard === null) return null;
  let passed: NonNullable<RiPracticeQuestion["furiten"]>["passed"] = null;
  if (which === "own-pond") {
    // A winning tile among your own discards: the one thrown now, or another of the waits.
    const thrown = takeWait();
    if (thrown === null) return null;
    pond.splice(1 + rng.int(pond.length - 1), 0, thrown);
  } else if (which === "passed" || which === "riichi-passed" || which === "passed-before") {
    const since = which === "passed" ? "last-discard" : which === "riichi-passed" ? "riichi" : "before-last-discard";
    const tile = takeWait();
    if (tile === null) return null;
    passed = { tile, by: otherWind(rng, dealt.seats), since };
  }
  const dealer = dealerFor(dealt.seats.seatWind);
  const state = board({
    seats: { [PLAYER]: { hand: thirteen.join(" "), pond: pond.join(" ") } },
    dealer,
    prevailingWind: dealt.seats.roundWind,
    riichi: riichi ? [PLAYER] : [],
  });
  const seatOf = (wind: Wind): Seat => SEATS.find((seat) => seatWindOf(state, seat) === wind)!;
  // What the board needs to remember about a tile let pass.
  const marked = structuredClone(state) as GameState & { styleHand: unknown; turn: Seat };
  const hand = handOf(state);
  marked.styleHand = {
    ...hand,
    passed: which === "passed" ? { [PLAYER]: pond.length } : which === "passed-before" ? { [PLAYER]: pond.length - 1 } : {},
    riichiFuriten: which === "riichi-passed" ? [PLAYER] : [],
  };
  marked.turn = seatOf(thrower);
  const graded = marked as GameState;
  const isWait = waitSet.has(kindOf(discard));
  const furiten = isFuriten(graded, PLAYER);
  const answer = !isWait ? "miss" : furiten ? "furiten" : winsOnDiscard(graded, PLAYER, discard) ? "ron" : null;
  if (answer === null) return null;
  const why: NonNullable<RiPracticeQuestion["furiten"]>["why"] =
    which === "no-wait" ? "no-wait" : which === "own-pond" ? "own-pond" : which === "passed" ? "passed" : which === "riichi-passed" ? "riichi-passed" : which === "passed-before" ? "passed-before" : "clean";
  // The engine and the case must agree: a case that grades otherwise is dealt again.
  const expected = why === "no-wait" ? "miss" : why === "clean" || why === "passed-before" ? "ron" : "furiten";
  if (answer !== expected) return null;
  const score = isWait ? scoreOf(dealt, [...thirteen, discard], discard, how) : null;
  return {
    ...common("furiten", { ...dealt, theme: dealt.theme }, how),
    topic: why,
    tiles: thirteen,
    from: thrower,
    winningTile: discard,
    options: [
      { id: "ron", label: "Yes: Ron" },
      { id: "furiten", label: "No: you're furiten" },
      { id: "miss", label: "No: that tile doesn't win" },
    ],
    correct: [answer],
    score: score === null ? null : practiceScore(score),
    furiten: { pond, passed, waits: waits.map(keyOf), why },
  };
}

/* ------------------------------------------------------------ safe tile */

/** Suji: the tile three away in the same suit, which a two-sided wait on the pond tile would also have taken. */
function sujiOf(key: string, pond: readonly string[]): string | null {
  if (!isSuitKey(key)) return null;
  const rank = rankOfKey(key);
  for (const step of [-3, 3]) {
    const other = `${key[0]}${rank + step}`;
    if (rank + step >= 1 && rank + step <= 9 && pond.some((tile) => kindOf(tile) === kindOf(other))) return other;
  }
  return null;
}

/** An opponent's riichi: which of your tiles can never deal in? A tile in their own pond, by furiten. */
function safeQuestion(theme: RiPracticeTheme, rng: Rng): RiPracticeQuestion | null {
  const dealt = deal(theme, rng, true);
  if (dealt === null) return null;
  const at = dealt.concealed.indexOf(dealt.winningTile);
  const theirs = dealt.concealed.filter((_, index) => index !== at);
  const waits = waitsFor(theirs, []);
  if (waits.length === 0 || waits.length > 4) return null;
  const waitSet = new Set(waits);
  // Their pond holds none of their waits: the riichi is not furiten. The riichi tile is the last.
  const pond = pondFrom(rng, dealt.pool, 6 + rng.int(4), waitSet);
  if (pond.length < 6) return null;
  // Your fourteen: the wall's tiles, with one of their pond's kinds and often one of their waits.
  const pondKinds = new Set(pond.map(kindOf));
  const free = rng.shuffle(dealt.pool.free());
  const safeTile = free.find((key) => pondKinds.has(kindOf(key)));
  if (safeTile === undefined || !dealt.pool.take([safeTile])) return null;
  const dangerous = rng.next() < 0.7 ? free.find((key) => waitSet.has(kindOf(key)) && dealt.pool.left(key) > 0) : undefined;
  if (dangerous !== undefined) dealt.pool.take([dangerous]);
  const rest = pondFrom(rng, dealt.pool, 14 - 1 - (dangerous === undefined ? 0 : 1), pondKinds);
  const mine = [safeTile, ...(dangerous === undefined ? [] : [dangerous]), ...rest];
  if (mine.length !== 14) return null;
  // Three choices that are not in their pond: their wait when you hold one, a suji tile, any other.
  const unsafe = [...new Set(mine.filter((key) => !pondKinds.has(kindOf(key))).map(kindKeyOf))];
  const danger = dangerous === undefined ? null : kindKeyOf(dangerous);
  const suji = rng.shuffle(unsafe.filter((key) => sujiOf(key, pond) !== null && key !== danger));
  const others = rng.shuffle(unsafe.filter((key) => !suji.includes(key) && key !== danger));
  const decoys = [...new Set([...(danger === null ? [] : [danger]), ...suji.slice(0, 1), ...others, ...suji])].slice(0, 3);
  if (decoys.length < 3) return null;
  const by = otherWind(rng, dealt.seats);
  // A board with them in riichi, you to throw: the engine says which choices they could Ron.
  const placeholder = board({ seats: {}, dealer: dealerFor(dealt.seats.seatWind) });
  const theirSeat = SEATS.find((seat) => seatWindOf(placeholder, seat) === by)!;
  const state = board({
    seats: { [PLAYER]: { hand: mine.join(" ") }, [theirSeat]: { hand: theirs.join(" "), pond: pond.join(" ") } },
    dealer: dealerFor(dealt.seats.seatWind),
    prevailingWind: dealt.seats.roundWind,
    riichi: [theirSeat],
    turn: PLAYER,
  });
  const safeKey = kindKeyOf(safeTile);
  if (winsOnDiscard(state, theirSeat, safeKey)) return null;
  const dealsIn = decoys.filter((key) => winsOnDiscard(state, theirSeat, key));
  const options = rng.shuffle([safeKey, ...decoys]).map((key) => ({ id: key, label: key }));
  const how: How = { selfDrawn: false, riichi: false, dora: [], ura: [] };
  return {
    ...common("safe", dealt, how),
    topic: dangerous === undefined ? "genbutsu" : "deal-in",
    tiles: mine,
    melds: [],
    from: null,
    winningTile: null,
    options,
    correct: [safeKey],
    score: null,
    safe: {
      by,
      pond,
      waits: waits.map(keyOf),
      dealsIn,
      suji: decoys.flatMap((key) => {
        const of = sujiOf(key, pond);
        return of === null ? [] : [{ tile: key, of }];
      }),
    },
  };
}

/** The dora a dora indicator shows (for the reveal). */
export function riDoraOf(indicator: string): string {
  return keyOf(doraAfter(indicator));
}
