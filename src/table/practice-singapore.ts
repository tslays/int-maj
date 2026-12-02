/**
 * Singapore Practice: questions that train the skills a Singapore table asks
 * for, away from a game (rules/singapore/RULES.md, Part II).
 *
 *   tai   a finished win: how many tai is it? Or is it no win at all?
 *   wait  thirteen tiles: which tile wins? A tile that completes the shape
 *         but scores no tai is no winning tile (S-051).
 *   pay   a win of so many tai: what does one player pay, or the winner collect?
 *
 * Singapore has no catalogue of example hands, so a seeded generator builds
 * the tiles from a theme (a Sequence Hand, a flush, dragons, a limit hand, a
 * hand with no tai, ...). The theme only shapes what is asked: every answer
 * is graded by the engine itself, by `scoreWin` and the settlement's
 * `winEntries`, on a real Singapore board (`board`), never by a list kept
 * here. The questions follow the player's house rules (H-1 minimum tai, H-2
 * cap); each is graded under the club defaults as well, and `underDefaults`
 * says what changes there, so a house rule is never learnt as the standard.
 * The same seed and rules give the same question.
 */

// Registers the styles: this module runs the engine directly.
import "../core/styles/index.ts";
import { board } from "../core/styles/singapore/board.ts";
import { DEFAULT_OPTIONS, checkSingaporeOptions } from "../core/styles/singapore/options.ts";
import { winEntries } from "../core/styles/singapore/play.ts";
import { decomposeConcealed, isThirteenWonders, scoreWin, unitFor, type TaiScore } from "../core/styles/singapore/tai.ts";
import { SEATS, seatWindOf, type GameState, type MeldState, type Seat } from "../core/kernel/game/state.ts";
import { createRng, type Rng } from "../core/kernel/rng.ts";
import { PLAY_TILE_KEYS, WINDS, type Wind } from "../core/kernel/tiles.ts";

export const SG_PRACTICE_KINDS = ["tai", "wait", "pay"] as const;
export type SgPracticeKind = (typeof SG_PRACTICE_KINDS)[number];

export function isSgPracticeKind(value: unknown): value is SgPracticeKind {
  return (SG_PRACTICE_KINDS as readonly unknown[]).includes(value);
}

/** The house rules a question is graded by: the two that change these drills. */
export interface SgPracticeRules {
  readonly minTai: 1 | 2 | 3;
  readonly limit: 5 | 10;
}

export const SG_PRACTICE_DEFAULT_RULES: SgPracticeRules = Object.freeze({
  minTai: DEFAULT_OPTIONS.minTai,
  limit: DEFAULT_OPTIONS.limit,
});

/** Throws on a rule Singapore does not offer. */
export function checkSgPracticeRules(rules: SgPracticeRules): void {
  checkSingaporeOptions({ minTai: rules.minTai, limit: rules.limit });
}

export interface SgPracticeMeld {
  readonly kind: MeldState["kind"];
  readonly tiles: readonly string[];
  /** False for a concealed kong (set out, but still concealed). */
  readonly exposed: boolean;
}

export interface SgPracticeElement {
  readonly id: string;
  readonly name: string;
  readonly tai: number;
  readonly limit?: true;
  readonly howWon?: true;
  readonly rule: string;
}

export interface SgPracticeScore {
  readonly tai: number;
  readonly raw: number;
  readonly base: number;
  readonly limit: boolean;
  readonly cap: number;
  readonly handId: string;
  readonly handName: string;
  readonly elements: readonly SgPracticeElement[];
}

export interface SgPracticeQuestion {
  readonly style: "singapore";
  readonly kind: SgPracticeKind;
  /** What the tiles were built to show; the missed list counts these. */
  readonly topic: string;
  readonly rules: SgPracticeRules;
  /** The concealed tiles shown (the app sorts them): fourteen less the melds, or thirteen less them for `wait`. */
  readonly tiles: readonly string[];
  readonly melds: readonly SgPracticeMeld[];
  /** Flowers, seasons and animals set out. */
  readonly bonus: readonly string[];
  readonly seatWind: Wind;
  readonly prevailingWind: Wind;
  readonly selfDrawn: boolean;
  /** The discarder's seat wind on a discard win; null on a self-draw. */
  readonly from: Wind | null;
  /** The tile the hand is won with (`tai`, `pay`); null for `wait`. */
  readonly winningTile: string | null;
  /** Four choices: `none` or a tai count for `tai`, tile keys for `wait`, amounts for `pay`. */
  readonly options: readonly { readonly id: string; readonly label: string }[];
  /** The one right choice. */
  readonly correct: readonly string[];
  /** The win as the engine scores it; null when the tiles are no win. For `wait`, the right tile's win. */
  readonly score: SgPracticeScore | null;
  /** The concealed tiles grouped as sets and a pair, the melds aside; null for no such grouping. */
  readonly groups: readonly (readonly string[])[] | null;
  /** `wait`: every winning tile and its tai, and the tiles that complete the shape but score no tai. */
  readonly wins: readonly { readonly tile: string; readonly tai: number }[];
  readonly shapeOnly: readonly string[];
  /** `pay`: whose payment is asked (a seat wind, or null for the winner's whole collection), and every payment. */
  readonly pay: {
    readonly payer: Wind | null;
    readonly unit: number;
    readonly payments: readonly { readonly from: Wind; readonly points: number }[];
  } | null;
  /**
   * The same question under the club defaults (1 tai minimum, 5-tai limit),
   * only where the answer differs there; null when the rules are the defaults
   * or change nothing here.
   */
  readonly underDefaults: {
    readonly tai?: number | null;
    readonly wins?: readonly string[];
    readonly amount?: number;
  } | null;
}

/* ------------------------------------------------------------ tiles */

const SUITS = ["b", "c", "o"] as const;
const DRAGON_KEYS = ["dR", "dG", "dW"];
const WIND_KEYS = WINDS.map((wind) => `w${wind}`);
const HONOUR_KEYS = [...WIND_KEYS, ...DRAGON_KEYS];
const TERMINAL_KEYS = SUITS.flatMap((suit) => [`${suit}1`, `${suit}9`]);
const THIRTEEN = [...TERMINAL_KEYS, ...HONOUR_KEYS];
const BONUS_KEYS = ["f1", "f2", "f3", "f4", "s1", "s2", "s3", "s4", "a1", "a2", "a3", "a4"];

const isSuit = (key: string): boolean => /^[bco][1-9]$/.test(key);
const pick = <T>(rng: Rng, items: readonly T[]): T => items[rng.int(items.length)]!;

interface Group {
  readonly kind: "chow" | "pung";
  readonly tiles: readonly string[];
}

/** Counts of tiles used so far, so no tile is used more than four times. */
class Pool {
  private readonly counts = new Map<string, number>();
  left(key: string): number {
    return 4 - (this.counts.get(key) ?? 0);
  }
  take(keys: readonly string[]): boolean {
    const need = new Map<string, number>();
    for (const key of keys) need.set(key, (need.get(key) ?? 0) + 1);
    for (const [key, count] of need) if (this.left(key) < count) return false;
    for (const [key, count] of need) this.counts.set(key, (this.counts.get(key) ?? 0) + count);
    return true;
  }
}

const chow = (suit: string, start: number): Group => ({ kind: "chow", tiles: [1, 2, 3].map((step) => `${suit}${start + step - 1}`) });
const pung = (key: string): Group => ({ kind: "pung", tiles: [key, key, key] });

/** A set drawn by `make` that the pool can still give, or null after a few tries. */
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

/** What a hand is built to show. Each fills four sets and a pair, or the fourteen of a special hand. */
export const SG_PRACTICE_THEMES = [
  "sequence",
  "chows",
  "triplets",
  "half-flush",
  "full-flush",
  "dragons",
  "winds",
  "scholars",
  "blessings",
  "terminals",
  "limit",
  "no-tai",
] as const;
export type SgPracticeTheme = (typeof SG_PRACTICE_THEMES)[number];

interface Built {
  readonly sets: readonly Group[];
  readonly pair: string;
  /** A special hand's fourteen, instead of sets and a pair. */
  readonly special?: readonly string[];
  /** Whether bonus tiles may be dealt to the hand. */
  readonly bonus: boolean;
}

interface Seats {
  readonly seatWind: Wind;
  readonly prevailing: Wind;
}

const anyChow = (rng: Rng, suit?: string) => () => chow(suit ?? pick(rng, SUITS), 1 + rng.int(7));
const anySuitTile = (rng: Rng, suit?: string) => () => `${suit ?? pick(rng, SUITS)}${1 + rng.int(9)}`;
/** A wind that scores nothing for this seat in this round. */
const plainWinds = (seats: Seats) => WIND_KEYS.filter((key) => key !== `w${seats.seatWind}` && key !== `w${seats.prevailing}`);

function build(theme: SgPracticeTheme, rng: Rng, pool: Pool, seats: Seats): Built | null {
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
  let pair: string | null = null;
  switch (theme) {
    case "sequence":
    case "chows": {
      if (!add(anyChow(rng), 4)) return null;
      const plain = plainWinds(seats);
      pair = drawPair(pool, () => (rng.next() < 0.2 ? pick(rng, plain) : anySuitTile(rng)()));
      return pair === null ? null : { sets, pair, bonus: theme === "chows" || rng.next() < 0.25 };
    }
    case "triplets": {
      if (!add(() => pung(rng.next() < 0.15 ? pick(rng, HONOUR_KEYS) : anySuitTile(rng)()), 4)) return null;
      pair = drawPair(pool, anySuitTile(rng));
      break;
    }
    case "half-flush": {
      const honours = 1 + rng.int(2);
      if (!add(() => pung(pick(rng, HONOUR_KEYS)), honours)) return null;
      if (!add(() => (rng.next() < 0.6 ? anyChow(rng, suit)() : pung(anySuitTile(rng, suit)())), 4 - honours)) return null;
      pair = drawPair(pool, rng.next() < 0.3 ? () => pick(rng, HONOUR_KEYS) : anySuitTile(rng, suit));
      break;
    }
    case "full-flush": {
      if (!add(() => (rng.next() < 0.65 ? anyChow(rng, suit)() : pung(anySuitTile(rng, suit)())), 4)) return null;
      pair = drawPair(pool, anySuitTile(rng, suit));
      break;
    }
    case "dragons": {
      const dragons = 1 + (rng.next() < 0.3 ? 1 : 0);
      if (!add(() => pung(pick(rng, DRAGON_KEYS)), dragons)) return null;
      if (!add(() => (rng.next() < 0.75 ? anyChow(rng)() : pung(anySuitTile(rng)())), 4 - dragons)) return null;
      pair = drawPair(pool, anySuitTile(rng));
      break;
    }
    case "winds": {
      const valued = [`w${seats.seatWind}`, `w${seats.prevailing}`];
      if (!add(() => pung(rng.next() < 0.8 ? pick(rng, valued) : pick(rng, WIND_KEYS)))) return null;
      if (!add(() => (rng.next() < 0.75 ? anyChow(rng)() : pung(anySuitTile(rng)())), 3)) return null;
      pair = drawPair(pool, rng.next() < 0.3 ? () => pick(rng, WIND_KEYS) : anySuitTile(rng));
      break;
    }
    case "scholars": {
      const order = rng.shuffle(DRAGON_KEYS);
      if (!add(() => pung(order[0]!)) || !add(() => pung(order[1]!))) return null;
      if (rng.next() < 0.25) {
        if (!add(() => pung(order[2]!))) return null; // all three: Three Great Scholars
        pair = drawPair(pool, anySuitTile(rng));
        if (!add(anyChow(rng))) return null;
      } else {
        pair = drawPair(pool, () => order[2]!);
        if (!add(() => (rng.next() < 0.7 ? anyChow(rng)() : pung(anySuitTile(rng)())), 2)) return null;
      }
      break;
    }
    case "blessings": {
      const order = rng.shuffle(WIND_KEYS);
      if (!add(() => pung(order[0]!)) || !add(() => pung(order[1]!)) || !add(() => pung(order[2]!))) return null;
      if (rng.next() < 0.2) {
        if (!add(() => pung(order[3]!))) return null; // all four: Four Great Blessings
        pair = drawPair(pool, rng.next() < 0.5 ? anySuitTile(rng, suit) : () => pick(rng, DRAGON_KEYS));
      } else {
        pair = drawPair(pool, () => order[3]!);
        if (!add(() => (rng.next() < 0.5 ? anyChow(rng, suit)() : pung(anySuitTile(rng, suit)())))) return null;
      }
      break;
    }
    case "terminals": {
      const honours = rng.next() < 0.8;
      if (!add(() => pung(pick(rng, TERMINAL_KEYS)), honours ? 3 : 4)) return null;
      if (honours && !add(() => pung(pick(rng, HONOUR_KEYS)))) return null;
      pair = drawPair(pool, () => pick(rng, honours && rng.next() < 0.5 ? HONOUR_KEYS : TERMINAL_KEYS));
      break;
    }
    case "limit": {
      const which = rng.int(4);
      if (which === 0) {
        // Thirteen Wonders.
        const extra = pick(rng, THIRTEEN);
        const special = [...THIRTEEN, extra];
        return pool.take(special) ? { sets: [], pair: extra, special, bonus: rng.next() < 0.3 } : null;
      }
      if (which === 1) {
        // Nine Gates.
        const special = [1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 1 + rng.int(9)].map((rank) => `${suit}${rank}`);
        return pool.take(special) ? { sets: [], pair: "", special, bonus: rng.next() < 0.3 } : null;
      }
      if (which === 2) {
        // All Honours.
        if (!add(() => pung(pick(rng, HONOUR_KEYS)), 4)) return null;
        pair = drawPair(pool, () => pick(rng, HONOUR_KEYS));
        break;
      }
      // Full Flush Triplets.
      if (!add(() => pung(anySuitTile(rng, suit)()), 4)) return null;
      pair = drawPair(pool, anySuitTile(rng, suit));
      break;
    }
    case "no-tai": {
      // Chows and pungs in several suits, nothing of value: four sets and a pair, but no tai.
      const plain = plainWinds(seats);
      if (!add(() => (rng.next() < 0.6 ? anyChow(rng)() : pung(rng.next() < 0.1 ? pick(rng, plain) : anySuitTile(rng)())), 4)) return null;
      pair = drawPair(pool, anySuitTile(rng));
      return pair === null ? null : { sets, pair, bonus: rng.next() < 0.5 };
    }
  }
  return pair === null ? null : { sets, pair, bonus: rng.next() < 0.5 };
}

/* ------------------------------------------------------------ the deal */

interface Deal {
  readonly theme: SgPracticeTheme;
  readonly seatWind: Wind;
  readonly prevailing: Wind;
  /** Fourteen, the melds aside. */
  readonly concealed: readonly string[];
  readonly melds: readonly SgPracticeMeld[];
  readonly bonus: readonly string[];
  readonly selfDrawn: boolean;
  /** The discarder, as a seat of the board (the player is always seat E). */
  readonly from: Seat | null;
  readonly winningTile: string;
  /** Discards for every seat: real tiles, so nobody wins an Earthly Hand by having none. */
  readonly discards: Readonly<Record<Seat, readonly string[]>>;
}

const PLAYER: Seat = "E";

/** The dealer that gives the player (seat E) this seat wind. */
function dealerFor(seatWind: Wind): Seat {
  const offset = WINDS.indexOf(seatWind);
  return SEATS[(SEATS.length - offset) % SEATS.length]!;
}

function deal(theme: SgPracticeTheme, rng: Rng, allowKongs: boolean): Deal | null {
  const seats: Seats = { seatWind: pick(rng, WINDS), prevailing: pick(rng, WINDS) };
  const pool = new Pool();
  const built = build(theme, rng, pool, seats);
  if (built === null) return null;

  // Some sets go out as melds: pungs (now and then as kongs) and chows.
  const melds: SgPracticeMeld[] = [];
  const concealedSets: Group[] = [];
  const special = built.special !== undefined;
  const expose = special ? 0 : rng.next() < 0.5 ? 0 : 1 + rng.int(2);
  for (const [index, set] of rng.shuffle(built.sets).entries()) {
    if (index < expose) {
      if (set.kind === "pung" && allowKongs && rng.next() < 0.25 && pool.take([set.tiles[0]!])) {
        melds.push({ kind: "kong", tiles: [...set.tiles, set.tiles[0]!], exposed: rng.next() < 0.6 });
      } else {
        melds.push({ kind: set.kind, tiles: set.tiles, exposed: true });
      }
    } else concealedSets.push(set);
  }
  const concealed = special ? [...built.special!] : [...concealedSets.flatMap((set) => set.tiles), built.pair, built.pair];

  const bonus = built.bonus ? rng.shuffle(BONUS_KEYS).slice(0, 1 + rng.int(3)) : [];
  // A self-drawn win on a concealed hand, sometimes; a discard win otherwise.
  const selfDrawn = rng.next() < 0.4;
  const from = selfDrawn ? null : pick(rng, SEATS.filter((seat) => seat !== PLAYER));
  const winningTile = pick(rng, concealed);

  // A few discards each, from what the wall still holds.
  const free = PLAY_TILE_KEYS.flatMap((key) => Array.from({ length: Math.max(0, pool.left(key)) }, () => key));
  const spare = rng.shuffle(free);
  const discards = Object.fromEntries(SEATS.map((seat, index) => [seat, spare.slice(index * 3, index * 3 + 3)])) as Record<Seat, string[]>;
  return { theme, seatWind: seats.seatWind, prevailing: seats.prevailing, concealed, melds, bonus, selfDrawn, from, winningTile, discards };
}

function boardOf(deal: Deal, concealed: readonly string[], rules: SgPracticeRules): GameState {
  const bonus = (prefix: string) => deal.bonus.filter((key) => key.startsWith(prefix)).join(" ");
  const animals = bonus("a");
  return board(
    Object.fromEntries(
      SEATS.map((seat) => [
        seat,
        seat === PLAYER
          ? {
              hand: concealed.join(" "),
              melds: deal.melds.map((meld) => ({ kind: meld.kind, tiles: meld.tiles.join(" "), exposed: meld.exposed })),
              flowers: bonus("f"),
              seasons: bonus("s"),
              ...(animals.length === 0 ? {} : { animals }),
              discards: deal.discards[seat].join(" "),
            }
          : { discards: deal.discards[seat].join(" ") },
      ]),
    ),
    {
      dealer: dealerFor(deal.seatWind),
      prevailingWind: deal.prevailing,
      quiet: true,
      styleOptions: { minTai: rules.minTai, limit: rules.limit },
    },
  );
}

function scoreOf(deal: Deal, concealed: readonly string[], tile: string, selfDrawn: boolean, rules: SgPracticeRules): TaiScore | null {
  return scoreWin(boardOf(deal, concealed, rules), PLAYER, { concealed, winningTile: tile, selfDrawn });
}

function practiceScore(score: TaiScore, rules: SgPracticeRules): SgPracticeScore {
  return {
    tai: score.tai,
    raw: score.raw,
    base: score.base,
    limit: score.limit,
    cap: rules.limit,
    handId: score.handId,
    handName: score.handName,
    elements: score.elements.map((element) => ({ ...element })),
  };
}

/** The concealed tiles as sets and a pair (or as dealt, for a special hand). */
function groupsOf(concealed: readonly string[], melds: readonly SgPracticeMeld[]): string[][] | null {
  const split = decomposeConcealed(concealed, 4 - melds.length)[0];
  if (split === undefined) return null;
  return [...split.sets.map((set) => [...set.tiles]), [split.pair, split.pair]];
}

const sameRules = (a: SgPracticeRules, b: SgPracticeRules) => a.minTai === b.minTai && a.limit === b.limit;

/** How many times a tile is held, concealed or in a meld. */
function heldOf(concealed: readonly string[], melds: readonly SgPracticeMeld[], key: string): number {
  return [...concealed, ...melds.flatMap((meld) => meld.tiles)].filter((tile) => tile === key).length;
}

/* ------------------------------------------------------------ questions */

/**
 * A question of `kind`, the same for the same seed and rules. `focus` names
 * themes the player has missed: about half the time the hand is built from one.
 */
export function sgPracticeQuestion(
  seed: string,
  kind: SgPracticeKind,
  rules: SgPracticeRules = SG_PRACTICE_DEFAULT_RULES,
  focus: readonly string[] = [],
): SgPracticeQuestion {
  checkSgPracticeRules(rules);
  const rng = createRng(`sg-practice/${kind}/${seed}`);
  const missed = SG_PRACTICE_THEMES.filter((theme) => focus.includes(theme));
  const themes = THEMES_FOR[kind];
  const fromMissed = missed.filter((theme) => themes.includes(theme));
  // Decided once, so a hand dealt again keeps to a missed theme.
  const useMissed = fromMissed.length > 0 && rng.next() < 0.5;
  for (let attempt = 0; ; attempt += 1) {
    const theme = useMissed && attempt < 40 ? pick(rng, fromMissed) : pick(rng, themes);
    const dealt = deal(theme, rng, kind !== "wait");
    if (dealt === null) continue;
    const question =
      kind === "tai" ? taiQuestion(dealt, rules, rng, attempt) : kind === "wait" ? waitQuestion(dealt, rules, rng) : payQuestion(dealt, rules, rng);
    if (question !== null) return question;
  }
}

/** The themes each drill draws from: payments need a win, so no `no-tai` there. */
const THEMES_FOR: Readonly<Record<SgPracticeKind, readonly SgPracticeTheme[]>> = {
  tai: [...SG_PRACTICE_THEMES, "no-tai", "chows", "dragons", "winds"],
  wait: SG_PRACTICE_THEMES.filter((theme) => theme !== "limit"),
  pay: SG_PRACTICE_THEMES.filter((theme) => theme !== "no-tai"),
};

function common(dealt: Deal, kind: SgPracticeKind, rules: SgPracticeRules) {
  return {
    style: "singapore" as const,
    kind,
    topic: dealt.theme,
    rules,
    melds: dealt.melds,
    bonus: dealt.bonus,
    seatWind: dealt.seatWind,
    prevailingWind: dealt.prevailing,
    selfDrawn: dealt.selfDrawn,
    from: dealt.from === null ? null : seatWindOfBoard(dealt, dealt.from),
  };
}

function seatWindOfBoard(dealt: Deal, seat: Seat): Wind {
  return seatWindOf({ dealer: dealerFor(dealt.seatWind) } as GameState, seat);
}

const taiLabel = (value: string, cap: number): string =>
  value === "none" ? "No win" : Number(value) === cap ? `${value} tai (limit)` : `${value} tai`;

function taiQuestion(dealt: Deal, rules: SgPracticeRules, rng: Rng, attempt: number): SgPracticeQuestion | null {
  const score = scoreOf(dealt, dealt.concealed, dealt.winningTile, dealt.selfDrawn, rules);
  // A mix: about one question in seven is no win, and limit hands do not crowd out the counting.
  if (attempt < 30) {
    if (score === null && dealt.theme !== "no-tai") return null;
    if (score !== null && score.limit && dealt.theme !== "limit" && rng.next() < 0.6) return null;
  }
  const answer = score === null ? "none" : String(score.tai);
  const values = ["none", ...Array.from({ length: rules.limit }, (_, index) => String(index + 1))];
  const at = values.indexOf(answer);
  // Choices near the answer first: a tai either side, then no win, then the rest.
  const near = rng.shuffle(values.filter((value, index) => value !== answer && Math.abs(index - at) <= 2));
  const rest = rng.shuffle(values.filter((value) => value !== answer && !near.includes(value)));
  const decoys = [...near, ...rest].slice(0, 3);
  const options = rng.shuffle([answer, ...decoys]).map((id) => ({ id, label: taiLabel(id, rules.limit) }));
  let underDefaults: SgPracticeQuestion["underDefaults"] = null;
  if (!sameRules(rules, SG_PRACTICE_DEFAULT_RULES)) {
    const plain = scoreOf(dealt, dealt.concealed, dealt.winningTile, dealt.selfDrawn, SG_PRACTICE_DEFAULT_RULES);
    if ((plain?.tai ?? null) !== (score?.tai ?? null)) underDefaults = { tai: plain?.tai ?? null };
  }
  return {
    ...common(dealt, "tai", rules),
    tiles: dealt.concealed,
    winningTile: dealt.winningTile,
    options,
    correct: [answer],
    score: score === null ? null : practiceScore(score, rules),
    groups: groupsOf(dealt.concealed, dealt.melds),
    wins: [],
    shapeOnly: [],
    pay: null,
    underDefaults,
  };
}

/** Every tile that wins the thirteen, with its tai, and those that only complete the shape. */
function waitsFor(dealt: Deal, thirteen: readonly string[], rules: SgPracticeRules) {
  const wins: { tile: string; tai: number }[] = [];
  const shapeOnly: string[] = [];
  for (const key of PLAY_TILE_KEYS) {
    if (heldOf(thirteen, dealt.melds, key) >= 4) continue;
    const fourteen = [...thirteen, key];
    const score = scoreOf(dealt, fourteen, key, dealt.selfDrawn, rules);
    if (score !== null) wins.push({ tile: key, tai: score.tai });
    else if (decomposeConcealed(fourteen, 4 - dealt.melds.length).length > 0 || isThirteenWonders(fourteen, [])) shapeOnly.push(key);
  }
  return { wins, shapeOnly };
}

function waitQuestion(dealt: Deal, rules: SgPracticeRules, rng: Rng): SgPracticeQuestion | null {
  const at = dealt.concealed.indexOf(dealt.winningTile);
  const thirteen = dealt.concealed.filter((_, index) => index !== at);
  const { wins, shapeOnly } = waitsFor(dealt, thirteen, rules);
  if (wins.length === 0 || wins.length > 4) return null;
  const winning = new Set(wins.map((win) => win.tile));
  const answer = winning.has(dealt.winningTile) ? dealt.winningTile : pick(rng, [...winning]);
  const usable = (key: string) => !winning.has(key) && heldOf(thirteen, dealt.melds, key) < 4;
  // Tiles that complete the shape but score nothing first: the Singapore trap. Then tiles a rank or two away.
  const traps = rng.shuffle(shapeOnly.filter(usable)).slice(0, 2);
  const near = new Set<string>();
  for (const key of thirteen) {
    if (isSuit(key)) {
      const rank = Number(key[1]);
      for (const step of [-2, -1, 1, 2]) if (rank + step >= 1 && rank + step <= 9) near.add(`${key[0]}${rank + step}`);
    } else near.add(key);
  }
  const close = rng.shuffle([...near].filter((key) => usable(key) && !traps.includes(key)));
  const rest = rng.shuffle(PLAY_TILE_KEYS.filter((key) => usable(key) && !traps.includes(key) && !near.has(key)));
  const decoys = [...traps, ...close, ...rest].slice(0, 3);
  const options = rng.shuffle([answer, ...decoys]).map((key) => ({ id: key, label: key }));
  const right = scoreOf(dealt, [...thirteen, answer], answer, dealt.selfDrawn, rules)!;
  let underDefaults: SgPracticeQuestion["underDefaults"] = null;
  if (!sameRules(rules, SG_PRACTICE_DEFAULT_RULES)) {
    const plain = waitsFor(dealt, thirteen, SG_PRACTICE_DEFAULT_RULES).wins.map((win) => win.tile);
    if (plain.join() !== [...winning].join()) underDefaults = { wins: plain };
  }
  return {
    ...common(dealt, "wait", rules),
    tiles: thirteen,
    winningTile: null,
    options,
    correct: [answer],
    score: practiceScore(right, rules),
    groups: groupsOf([...thirteen, answer], dealt.melds),
    wins,
    shapeOnly: shapeOnly.filter((key) => decoys.includes(key)),
    pay: null,
    underDefaults,
  };
}

/** What `payer` pays the winner (null: what the winner collects in all). */
function amountOf(entries: readonly { from: Seat; points: number | null }[], payer: Seat | null): number {
  return entries.filter((entry) => payer === null || entry.from === payer).reduce((sum, entry) => sum + (entry.points ?? 0), 0);
}

function entriesFor(dealt: Deal, score: TaiScore, rules: SgPracticeRules) {
  const state = boardOf(dealt, dealt.concealed, rules);
  return winEntries(state, PLAYER, dealt.from, dealt.selfDrawn, score, null);
}

function payQuestion(dealt: Deal, rules: SgPracticeRules, rng: Rng): SgPracticeQuestion | null {
  const score = scoreOf(dealt, dealt.concealed, dealt.winningTile, dealt.selfDrawn, rules);
  if (score === null) return null;
  const entries = entriesFor(dealt, score, rules);
  const losers = SEATS.filter((seat) => seat !== PLAYER);
  // Ask the shooter, another loser, or the winner's whole collection.
  const roll = rng.next();
  const payer: Seat | null =
    roll < 0.3 ? null : dealt.from !== null && roll < 0.65 ? dealt.from : pick(rng, losers.filter((seat) => seat !== dealt.from));
  const answer = amountOf(entries, payer);
  const unit = unitFor(score.tai, rules.limit);
  // The slips a player makes: no shooter double, no self-draw double, a tai off, one share for the whole.
  const slips = [unit, unit * 2, unit * 4, unit * 6, unit / 2, unit * 3, unit * 8, answer * 2, answer / 2, answer + unit]
    .filter((value) => Number.isInteger(value) && value > 0 && value !== answer);
  const decoys = rng.shuffle([...new Set(slips)]).slice(0, 3);
  if (decoys.length < 3) return null;
  const options = rng.shuffle([answer, ...decoys]).map((value) => ({ id: String(value), label: String(value) }));
  let underDefaults: SgPracticeQuestion["underDefaults"] = null;
  if (!sameRules(rules, SG_PRACTICE_DEFAULT_RULES)) {
    const plain = scoreOf(dealt, dealt.concealed, dealt.winningTile, dealt.selfDrawn, SG_PRACTICE_DEFAULT_RULES);
    const amount = plain === null ? 0 : amountOf(entriesFor(dealt, plain, SG_PRACTICE_DEFAULT_RULES), payer);
    if (amount !== answer) underDefaults = { tai: plain?.tai ?? null, amount };
  }
  return {
    ...common(dealt, "pay", rules),
    tiles: dealt.concealed,
    winningTile: dealt.winningTile,
    options,
    correct: [String(answer)],
    score: practiceScore(score, rules),
    groups: groupsOf(dealt.concealed, dealt.melds),
    wins: [],
    shapeOnly: [],
    pay: {
      payer: payer === null ? null : seatWindOfBoard(dealt, payer),
      unit,
      payments: entries.map((entry) => ({ from: seatWindOfBoard(dealt, entry.from), points: entry.points ?? 0 })),
    },
    underDefaults,
  };
}
