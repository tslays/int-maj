/**
 * Web-table sessions: one game, one human seat, three bots.
 *
 * This module is the only place the server touches a `GameState`. Everything
 * it hands to the browser is built from `viewFor` plus the table-side checker
 * in `src/core/styles/western/check.ts`; a raw `GameState` never leaves the process. The
 * reducer stays the authority on legality: a human action is applied through
 * `apply`, and an illegal one returns the reducer's own wording with the
 * session untouched.
 *
 * The bots are driven by the same pure policy as the console table
 * (the style's bot over `viewFor`), so the web table introduces no new game
 * logic. Every action, human or bot, is recorded as a replay step; undo drops
 * the previous human decision and replays from the seed, exactly like
 * the console table (`src/cli/console.ts`).
 */

// Registers the styles: this module runs the turn engine directly.
import "../core/styles/index.ts";
import { checkHand, summarizeMatch, type MatchSummary } from "../core/styles/western/check.ts";
import { tileKey } from "../core/kernel/tiles.ts";
import { isReady, type ReadyView } from "../core/kernel/ready.ts";
import { DEFAULT_STYLE, getStyle, isStyleId, styleFor, styleOf, type HintTarget, type StyleId } from "../core/kernel/style.ts";
import { decisionOf, type Action } from "../core/kernel/game/actions.ts";
import { DEFAULT_BOT_LEVEL, type BotLevel } from "../core/kernel/game/bot-level.ts";
import { closestWithPins, handIndex, type ClosestHand, type HintOptions, type PinnedHand } from "../core/styles/western/game/closest.ts";
import type { Event } from "../core/kernel/game/events.ts";
import { isApplyError } from "../core/kernel/game/draft.ts";
import { ledgerTotals } from "../core/styles/western/game/settle.ts";
import { endsGame, newGame, nextHand } from "../core/kernel/game/deal.ts";
import { handTotals } from "../core/kernel/game/pot.ts";
import { apply } from "../core/kernel/game/reduce.ts";
import { replayFrom, replaySteps, type ReplayStep } from "../core/kernel/game/replay.ts";
import {
  deserialize,
  effectiveCount,
  SEATS,
  seatWindOf,
  type GameState,
  type DepositEntry,
  type LedgerEntry,
  type MeldState,
  type Seat,
} from "../core/kernel/game/state.ts";
import { viewFor, type GameView, type PlayerView } from "../core/kernel/game/view.ts";
import type { Wind } from "../core/kernel/tiles.ts";
import type { PageRefs, Tier } from "../core/styles/western/patterns/types.ts";
import type { ScoreItem } from "../core/styles/western/score.ts";
import { HAND_SET_EXCLUDED, HAND_SETS, PATTERNS, type HandSet } from "../core/styles/western/patterns/table.ts";
import {
  EAST_ONCE_PER_PLAYER,
  FISHING_NO_ONE_SUIT_DOUBLE,
  GOULASH_NO_HALF_LIMIT,
  NO_GOULASH_AFTER_DRAW,
  NO_SAME_SPECIAL_TWICE,
  buildHand,
  fishingDiscards,
  type FishingDiscard,
} from "../core/styles/western/game/hands.ts";
import { arrangeConcealed } from "../core/styles/western/arrange.ts";
import { TABLE_STYLES } from "./style-table.ts";

/**
 * Your fixed place at the table (the bottom of the screen). It is a position,
 * not a wind: the dice pick the dealer, and the winds follow from that.
 */
const SEAT: Seat = "E";

const PATTERN_NAMES: ReadonlyMap<string, string> = new Map(
  PATTERNS.map((pattern) => [pattern.id, pattern.name]),
);
const PATTERN_BY_ID: ReadonlyMap<string, (typeof PATTERNS)[number]> = new Map(
  PATTERNS.map((pattern) => [pattern.id, pattern]),
);

/**
 * The house rules a table can agree on. They are fixed for a hand at its
 * deal: a change asked for mid-hand takes effect with the next deal.
 */
export interface HouseRules {
  /** Which hands are in play: the Companion's, those it pictures, or the rare ones (our house rule). */
  readonly handSet: HandSet;
  /**
   * An optional rule: "No half-limit hands are permitted during a Goulash"
   * (C p. 55), off unless a table turns it on. A hand dealt before this
   * rule existed plays with the rule it was dealt under.
   */
  readonly goulashNoHalfLimit: boolean;
  /** An optional rule: a drawn hand is followed by an ordinary hand, not a Goulash (C p. 62). Off by default. */
  readonly noGoulashAfterDraw: boolean;
  /** An optional rule: a player may not win the next hand with the special hand they just won with (C p. 62). Off by default. */
  readonly noSameSpecialTwice: boolean;
  /** An optional rule: the deal passes after every hand, four hands a round (C p. 55). Off by default. */
  readonly eastOncePerPlayer: boolean;
  /** An optional rule: a fishing hand scores no one-suit doubles (C p. 55). Off by default. */
  readonly fishingNoOneSuitDouble: boolean;
}

export const DEFAULT_HOUSE_RULES: HouseRules = Object.freeze({
  handSet: "companion",
  goulashNoHalfLimit: false,
  noGoulashAfterDraw: false,
  noSameSpecialTwice: false,
  eastOncePerPlayer: false,
  fishingNoOneSuitDouble: false,
});

export function isHandSet(value: unknown): value is HandSet {
  return typeof value === "string" && (HAND_SETS as readonly string[]).includes(value);
}

/**
 * A hand set as a client names it. "all" was the first set (every hand either
 * book prints); the app now plays the Companion's hands, so it reads as that.
 */
export function readHandSet(value: unknown): HandSet | null {
  return value === "all" ? "companion" : isHandSet(value) ? value : null;
}

/** The engine's exclusion list for a set of house rules. */
export function excludedHandsFor(rules: HouseRules): readonly string[] {
  const tokens = [
    ...(rules.goulashNoHalfLimit ? [GOULASH_NO_HALF_LIMIT] : []),
    ...(rules.noGoulashAfterDraw ? [NO_GOULASH_AFTER_DRAW] : []),
    ...(rules.noSameSpecialTwice ? [NO_SAME_SPECIAL_TWICE] : []),
    ...(rules.eastOncePerPlayer ? [EAST_ONCE_PER_PLAYER] : []),
    ...(rules.fishingNoOneSuitDouble ? [FISHING_NO_ONE_SUIT_DOUBLE] : []),
  ];
  const hands = HAND_SET_EXCLUDED[rules.handSet];
  return tokens.length === 0 ? hands : [...hands, ...tokens];
}

/** The house rules a hand is being played under, read back from its state. */
export function houseRulesOf(state: GameState): HouseRules {
  const excluded = state.excludedHands ?? [];
  const has = (set: HandSet) => HAND_SET_EXCLUDED[set].every((id) => excluded.includes(id));
  return {
    handSet: has("rare") ? "rare" : has("companion-pictured") ? "companion-pictured" : "companion",
    goulashNoHalfLimit: excluded.includes(GOULASH_NO_HALF_LIMIT),
    noGoulashAfterDraw: excluded.includes(NO_GOULASH_AFTER_DRAW),
    noSameSpecialTwice: excluded.includes(NO_SAME_SPECIAL_TWICE),
    eastOncePerPlayer: excluded.includes(EAST_ONCE_PER_PLAYER),
    fishingNoOneSuitDouble: excluded.includes(FISHING_NO_ONE_SUIT_DOUBLE),
  };
}

const TIER_NAMES: Readonly<Record<string, string>> = { half: "half limit", limit: "limit", middle: "middle limit", double: "double limit" };

/**
 * A left-out hand's name. A scoring variant shares its card's name, so it is
 * told apart by its tier: "Big Robert (half limit)" while the limit Big Robert
 * stays in play.
 */
function leftOutName(id: string): string {
  const pattern = PATTERN_BY_ID.get(id);
  if (pattern === undefined) return id;
  if (pattern.variantOf === undefined) return pattern.name;
  return `${pattern.name} (${TIER_NAMES[pattern.tier] ?? pattern.tier})`;
}

/**
 * The house rules on offer: each hand set with the names of the hands it
 * leaves out and how many hands of the index (`total`) stay in play. A
 * hand with a scoring variant is one entry in the index, so the counts are
 * the index's, not the catalogue's.
 */
export function houseRulesPayload(): {
  readonly total: number;
  readonly handSets: readonly {
    readonly id: HandSet;
    readonly leftOut: readonly string[];
    readonly inPlay: number;
  }[];
} {
  return {
    total: handIndex([]).hands.length,
    handSets: HAND_SETS.map((id) => ({
      id,
      leftOut: HAND_SET_EXCLUDED[id].map(leftOutName),
      inPlay: handIndex(HAND_SET_EXCLUDED[id]).hands.length,
    })),
  };
}

export interface WebSession {
  readonly id: string;
  readonly seed: string | number;
  /** The exclusion list hand 1 was dealt with; a replay from the seed needs it. */
  readonly excludedAtStart?: readonly string[];
  /**
   * Who was East in hand 1. Absent means East, as every game and review
   * board was dealt before the dice.
   */
  readonly firstDealer?: Seat;
  /**
   * Hand 1 was dealt by the dice (I p. 18), which the seed decides. A replay
   * from the seed then leaves the dealer to the seed instead of fixing it.
   */
  readonly dealtByDice?: true;
  /** The human's fixed seat position; the dice decide which wind it holds. */
  readonly seat: Seat;
  readonly state: GameState;
  /** Every step needed to rebuild `state` from the seed, including NextHand. */
  readonly steps: readonly ReplayStep[];
  /** Indices in `steps` that the human chose, in order. */
  readonly humanSteps: readonly number[];
  readonly events: readonly Event[];
  /** The current hand as it was dealt: resume and undo replay from here. */
  readonly handStart: HandStart;
  /** What happened to the game's log besides play; a problem report prints it. */
  readonly history?: SessionHistory;
}

/**
 * The game's life outside its decisions: the build it was dealt on, and every
 * time the step log was rewritten (undo, retry, a hand restarted after an
 * update). A report needs these to tell whether its replay is the game the
 * tester saw; none of them changes play. Absent fields count as none.
 */
export interface SessionHistory {
  /** The app build the game was dealt on (`createLocalApi`'s build id). */
  readonly dealtBuild?: string;
  /** Hands that had to start again because a new version no longer replayed them. */
  readonly restarts?: number;
  readonly undos?: number;
  readonly retries?: number;
}

/** `history` with one counter raised by one. */
function counted(history: SessionHistory | undefined, key: "restarts" | "undos" | "retries"): SessionHistory {
  return { ...history, [key]: (history?.[key] ?? 0) + 1 };
}

function isSessionHistory(value: unknown): value is SessionHistory {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const count = (field: unknown) => field === undefined || (Number.isInteger(field) && (field as number) >= 0);
  return (
    (record.dealtBuild === undefined || typeof record.dealtBuild === "string") &&
    count(record.restarts) &&
    count(record.undos) &&
    count(record.retries)
  );
}

/**
 * A checkpoint at the deal of the current hand. Replaying a whole game from
 * its seed takes seconds once it is a few hands old; replaying one hand from
 * here takes milliseconds, and the full step log is still kept for reports.
 */
export interface HandStart {
  /** Index in `steps` of the first decision of this hand. */
  readonly step: number;
  /** Index in `events` of the first event after the deal. */
  readonly eventIndex: number;
  /** The state right after the deal. */
  readonly state: GameState;
  /** Each seat's score from the hands finished before this one. */
  readonly scoresBefore: Readonly<Record<Seat, number>>;
}

export const ZERO_SCORES: Readonly<Record<Seat, number>> = Object.freeze({ E: 0, S: 0, W: 0, N: 0 });

export interface SessionUpdate {
  readonly session: WebSession;
  /** Events produced by this request only. */
  readonly events: readonly Event[];
}

export interface WaitPanelEntry {
  readonly tile: string;
  readonly remaining: number;
  readonly dead: boolean;
  /** The tile completes the hand only when drawn, never off a discard. */
  readonly selfDrawnOnly: boolean;
  readonly matches: readonly MatchSummary[];
  readonly best: MatchSummary | null;
}

export type CheckerPayload =
  | { readonly size: 13; readonly waits: readonly WaitPanelEntry[] }
  | {
      readonly size: 14;
      readonly matches: readonly MatchSummary[];
      readonly best: MatchSummary | null;
      readonly concealed: boolean;
    }
  | { readonly size: null; readonly errors: readonly string[] };

export interface OutcomePattern {
  readonly id: string;
  readonly name: string;
}

export interface OutcomePayload {
  readonly kind: "win" | "drawn";
  readonly winner: Seat | null;
  readonly from: Seat | null;
  readonly selfDrawn: boolean;
  readonly patternId: string | null;
  readonly patternName: string | null;
  readonly tier: Tier | null;
  readonly points: number | null;
  readonly ground: number | null;
  readonly doubles: number | null;
  readonly raw: number | null;
  /** The score sheet behind ground and doubles; null for a printed tier or a drawn hand. */
  readonly items: readonly ScoreItem[] | null;
  readonly limit: number;
  readonly reason: string;
  /** The tile that completed the hand, as shown on the table. */
  readonly winningTile: string | null;
  /**
   * The winner's concealed tiles, only when the viewer is the winner.
   * Another seat's concealed hand is never part of any payload.
   */
  readonly hand: readonly string[] | null;
  /**
   * The winner's concealed tiles as the groups of the winning combination
   * (a mixed chow stays one group), or null when it has none to show, such as
   * seven pairs: then `hand` is shown as one sorted row.
   */
  readonly arrangement: readonly (readonly string[])[] | null;
  /** Public melds of the winner, or null for a drawn hand. */
  readonly melds: readonly MeldState[] | null;
  /** Public concealed-hand count of the winner. */
  readonly handCount: number;
  readonly matches: readonly OutcomePattern[];
  /**
   * The printed requirement of the winning combination, in the book's words,
   * so the result screen can explain the hand instead of only naming it.
   */
  readonly patternDescription: string | null;
  /** The book pages the combination is printed on, by book; null without one. */
  readonly patternPages: PageRefs | null;
  readonly ledger: readonly LedgerEntry[];
  /** Ledger entries whose reason names a fishing settlement. */
  readonly fishing: readonly LedgerEntry[];
  readonly totals: Readonly<Record<Seat, number>>;
  readonly unknown: number;
  /** This hand finished the North round, so it finished the game (R-032). */
  readonly gameOver: boolean;
  /**
   * The style's own account of the hand (`HandResult.details`): for
   * Singapore the tai elements, the cap and who paid for all. Absent in a
   * Western game.
   */
  readonly details?: Readonly<Record<string, unknown>>;
  /**
   * Hands the result shows besides the winner's `hand`: every other winner of
   * a discard won on by several (`winners`), or the ready hands shown at an
   * exhaustive draw (Riichi). All public once the hand is over. Absent when none.
   */
  readonly hands?: readonly OutcomeHand[];
  /** Every seat that won, in turn order after the discarder, when several did (Riichi). */
  readonly winners?: readonly Seat[];
  /** The points paid into and out of the pot this hand, for a style with one (Riichi deposits). */
  readonly deposits?: readonly DepositEntry[];
}

/** One seat's tiles at the end of a hand. */
export interface OutcomeHand {
  readonly seat: Seat;
  readonly tiles: readonly string[];
  readonly melds: readonly MeldState[];
  /** The tile that completed it; null for a ready hand shown at a draw. */
  readonly winningTile: string | null;
}

export interface PondEntry {
  readonly seat: Seat;
  readonly tile: string;
  readonly taken: boolean;
}

/**
 * The hand's discards in throw order, from its events. A claim, or a win on
 * a discard, takes the discard just thrown off the table; any draw, kong or
 * reshuffle in between closes that chance (a win by robbing a kong takes a
 * kong's tile, not a discard).
 */
export function pondOf(session: WebSession): PondEntry[] {
  let pond: { seat: Seat; tile: string; taken: boolean }[] = [];
  let open: number | null = null;
  for (const event of session.events.slice(session.handStart.eventIndex)) {
    switch (event.type) {
      case "Discarded":
        pond.push({ seat: event.seat, tile: event.tile, taken: false });
        open = pond.length - 1;
        break;
      case "Claimed":
      case "WinDeclared":
        if (open !== null && event.from !== null && pond[open]!.seat === event.from) pond[open]!.taken = true;
        open = null;
        break;
      case "Reshuffled":
        pond = [];
        open = null;
        break;
      case "Drew":
      case "KongDeclared":
      case "KongRobbed":
      case "KongReplacementDrawn":
        open = null;
        break;
      default:
        break;
    }
  }
  return pond;
}

export interface TableSeat {
  readonly seat: Seat;
  readonly wind: Wind;
  readonly dealer: boolean;
  readonly isYou: boolean;
  readonly handCount: number;
  readonly melds: readonly MeldState[];
  readonly discards: readonly string[];
  readonly flowers: readonly string[];
  readonly seasons: readonly string[];
  /** Animal tiles set out (Singapore only; absent in a Western game). */
  readonly animals?: readonly string[];
  /** A collected Bouquet's four tiles, lying face down and out of play (Western); absent when none. */
  readonly collected?: readonly string[];
}

export interface StatePayload {
  readonly game: string;
  /** The style this game is played in (docs/ENGINE.md, "Styles"). */
  readonly style: StyleId;
  readonly seat: Seat;
  readonly seed: string | number;
  readonly view: GameView;
  readonly legalActions: readonly Action[];
  readonly wallRemaining: number;
  readonly ledger: readonly LedgerEntry[];
  readonly table: readonly TableSeat[];
  /**
   * This hand's discards in the order they were thrown, every seat's together
   * (public: each was thrown face up). `taken` marks one claimed off the
   * table. The centre pile (#122) settles from this; `table[].discards` stay
   * each seat's own list.
   */
  readonly pond: readonly PondEntry[];
  /**
   * What is left of the wall. Counts only - the faces stay hidden: the live
   * wall (ordinary draws) and the loose pair lifted at the break.
   */
  readonly wall: {
    readonly remaining: number;
    readonly loose: number;
    /** Tiles taken so far from the open end (the deal and ordinary draws). */
    readonly front: number;
    /** Tiles in the whole set this hand: 144, or 136 at a tournament (no bonus tiles). */
    readonly size: number;
    /**
     * Tiles still to be drawn by anyone: the live wall plus the loose pair (I p. 21: a hand is drawn only once the wall is
     * used up, loose pair and all). The table's Wall counter shows this figure.
     */
    readonly draws: number;
  };
  readonly checker: CheckerPayload;
  /**
   * On your discard turn, before you have shown the fish: each tile in your
   * hand whose discard would leave you fishing, and the hand it would be for
   * (`fishingDiscards`); the table marks them while Hints are on. Empty
   * otherwise. Here rather than in `viewFor`, which the bots read every step:
   * it tries each discard in turn, so it costs about a tenth of a second.
   */
  readonly fishingDiscards: readonly FishingDiscard[];
  /**
   * On your discard turn: for each kind of tile in your hand whose throw
   * leaves you waiting, the panel that throw would leave (the preview on a
   * lifted tile). Empty otherwise.
   */
  readonly readyAfter: readonly { readonly tile: string; readonly ready: ReadyView }[];
  readonly outcome: OutcomePayload | null;
  /**
   * Each seat's running score from the hands finished before this one. The
   * current hand's ledger is on `view.ledger`; the two together are the
   * scorecard, so a resumed game keeps its scores.
   */
  readonly scoresBefore: Readonly<Record<Seat, number>>;
  /** The house rules this hand is played under. */
  readonly houseRules: HouseRules;
  /**
   * The dice that picked East, for the opening of a game dealt by them: every
   * throw (a tie is thrown again), each seat's two dice, oldest first. Public
   * information. Null after the first hand, and for a game with no throw on
   * record (one saved before the dice, or a review board).
   */
  readonly seatSelection: SeatSelectionPayload | null;
}

export interface SeatSelectionPayload {
  readonly throws: readonly Readonly<Record<Seat, readonly [number, number]>>[];
  readonly dealer: Seat;
}

function seatSelectionOf(state: GameState): SeatSelectionPayload | null {
  const selection = state.seatSelection;
  if (state.handNumber !== 1 || selection === undefined || selection.throws === undefined) return null;
  return { throws: selection.throws, dealer: selection.dealer };
}

/** A style's own house rules (`GameState.styleOptions`, e.g. Singapore's minimum tai); absent means its defaults. */
export type StyleOptions = Readonly<Record<string, unknown>>;

/**
 * `newGame`'s style options: left out for Western, so its states keep no
 * `style` field, and its games take no style options (the Western house rules
 * are `HouseRules`). Empty options are left out too.
 */
function styleOption(style: StyleId, styleOptions?: StyleOptions): { readonly style?: StyleId; readonly styleOptions?: StyleOptions } {
  if (style === DEFAULT_STYLE) return {};
  return styleOptions === undefined || Object.keys(styleOptions).length === 0 ? { style } : { style, styleOptions: { ...styleOptions } };
}

/**
 * A style's house rules as a client sent them, checked by the style itself
 * (`Style.checkOptions`): the options, or what is wrong with them. Western has
 * none (its house rules are `HouseRules`).
 */
export function checkStyleOptions(style: StyleId, value: unknown): { readonly options: StyleOptions } | { readonly error: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { error: "styleOptions must be an object" };
  const options = value as StyleOptions;
  if (style === DEFAULT_STYLE) {
    return Object.keys(options).length === 0 ? { options } : { error: "a Western game takes no styleOptions" };
  }
  try {
    getStyle(style).checkOptions({ style, styleOptions: options });
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  return { options: { ...options } };
}

function startSession(id: string, seed: string | number, rules: HouseRules, style: StyleId, styleOptions?: StyleOptions): WebSession {
  // Who is East is thrown for with two dice per seat (I p. 18), seeded by the
  // game's seed. You always sit at the `SEAT` position; the dealer, and so
  // your wind, is whatever the dice made it. A bot East discards first.
  const excludedAtStart = excludedHandsFor(rules);
  const { state, events } = newGame(seed, { ...styleOption(style, styleOptions), excludedHands: excludedAtStart });
  return {
    id,
    seed,
    excludedAtStart,
    firstDealer: state.dealer,
    dealtByDice: true,
    seat: SEAT,
    state,
    steps: [],
    humanSteps: [],
    events: [...events],
    handStart: { step: 0, eventIndex: events.length, state, scoresBefore: ZERO_SCORES },
  };
}

/**
 * Exactly one bot decision, or null when the table is waiting on the human (or
 * the hand is over). The browser asks for these one at a time, from the beat
 * itself, so a payload never carries more than one throw: the table advances
 * at the pace it is shown, not a round ahead of it.
 *
 * Bots see only their own `viewFor` projection, so this cannot reveal a hand
 * to the client either: only their public events are appended.
 */
/**
 * A seat's decision chosen by someone other than its style's bot: a lesson's
 * scripted throws (`course.ts`). Null leaves the decision to the bot.
 */
export type SeatChoice = (view: GameView, seat: Seat, session: WebSession) => Action | null;

function botStep(
  session: WebSession,
  level: BotLevel,
  humans: readonly Seat[] = [session.seat],
  choose?: SeatChoice,
): SessionUpdate | null {
  if (session.state.phase === "finished") return null;
  if (humans.some((seat) => viewFor(session.state, seat).legalActions.length > 0)) return null;
  const actor = session.state.turn;
  const view = viewFor(session.state, actor);
  const action = choose?.(view, actor, session) ?? styleFor(session.state).bot(view, actor, level);
  if (action === null) return null;
  const result = apply(session.state, action);
  if (isApplyError(result)) {
    throw new Error(`bot ${actor} produced an illegal action: ${result.error}`);
  }
  return {
    session: {
      ...session,
      state: result.state,
      steps: [...session.steps, decisionOf(action)],
      events: [...session.events, ...result.events],
    },
    events: result.events,
  };
}

/** A step either moves the table, says it is the human's move, or fails. */
export type StepUpdate =
  | SessionUpdate
  | { readonly done: true }
  | { readonly error: string };

export function isDone(update: StepUpdate): update is { readonly done: true } {
  return "done" in update;
}

/**
 * The checker's input for one seat: exposed melds in parentheses, then the
 * concealed hand — the same string a player would type at the table.
 */
export function handCheck(player: PlayerView, excluded: readonly string[] = []) {
  const melds = player.melds.map((meld) => `(${meld.tiles.join(" ")})`);
  return checkHand([...melds, ...player.hand].join(" "), excluded);
}

function checkerFor(player: PlayerView, excluded: readonly string[]): CheckerPayload {
  const result = handCheck(player, excluded);
  if (result.size === 13) {
    return {
      size: 13,
      waits: result.waits.map((wait) => ({
        tile: tileKey(wait.tile),
        remaining: wait.remaining,
        dead: wait.dead,
        selfDrawnOnly: wait.selfDrawnOnly,
        matches: wait.matches.map(summarizeMatch),
        best: wait.matches[0] === undefined ? null : summarizeMatch(wait.matches[0]),
      })),
    };
  }
  if (result.size === 14) {
    return {
      size: 14,
      matches: result.matches.map(summarizeMatch),
      best: result.best === null ? null : summarizeMatch(result.best),
      concealed: result.concealed,
    };
  }
  return { size: null, errors: [...result.errors] };
}

function tableFor(state: GameState, view: GameView): TableSeat[] {
  return SEATS.map((seat) => {
    const wind = seatWindOf(state, seat);
    const dealer = seat === state.dealer;
    if (seat === view.seat) {
      return {
        seat,
        wind,
        dealer,
        isYou: true,
        handCount: view.player.hand.length,
        melds: view.player.melds,
        discards: view.player.discards,
        flowers: view.player.flowers,
        seasons: view.player.seasons,
        ...(view.player.collected === undefined ? {} : { collected: view.player.collected }),
        ...animalsOf(state, view.player.animals),
      };
    }
    const opponent = view.opponents.find((entry) => entry.seat === seat);
    if (opponent === undefined) throw new Error(`missing opponent view for ${seat}`);
    return {
      seat,
      wind,
      dealer,
      isYou: false,
      handCount: opponent.handCount,
      melds: opponent.melds,
      discards: opponent.discards,
      flowers: opponent.flowers,
      seasons: opponent.seasons,
      ...(opponent.collected === undefined ? {} : { collected: opponent.collected }),
      ...animalsOf(state, opponent.animals),
    };
  });
}

/** A seat's animals, only in a style that has them: a Western payload stays as it was. */
function animalsOf(state: GameState, animals: readonly string[] | undefined): { animals?: readonly string[] } {
  return TABLE_STYLES[styleOf(state)].animals ? { animals: animals ?? [] } : {};
}

function outcomeFor(session: WebSession, view: GameView): OutcomePayload | null {
  const state = session.state;
  if (state.phase !== "finished" || state.result === null) return null;
  const result = state.result;

  // Events accumulate across hands; the last NextDeal starts this one.
  const dealIndex = session.events.findLastIndex((event) => event.type === "NextDeal");
  const handEvents = session.events.slice(dealIndex + 1);
  const scored = [...handEvents].reverse().find((event) => event.type === "HandScored");
  const win = [...handEvents].reverse().find((event) => event.type === "WinDeclared");
  const totals = ledgerTotals(state);

  const isWinner = result.winner !== null && result.winner === view.seat;
  // The catalogue and its book pages are Western; another style's hand names come from its own result.
  const western = TABLE_STYLES[styleOf(state)].catalogue;
  let hand: readonly string[] | null = null;
  let melds: readonly MeldState[] | null = null;
  let arrangement: readonly (readonly string[])[] | null = null;
  let handCount = 0;
  if (result.winner !== null) {
    // The hand is over, so the winning tiles are public: the result screen
    // shows the combination that won, whoever held it.
    const winnerIndex = state.players.findIndex((entry) => entry.seat === result.winner);
    const winner = state.players[winnerIndex];
    hand = winner === undefined ? null : [...winner.hand];
    const pattern = western ? PATTERN_BY_ID.get(result.patternId ?? "") : undefined;
    const winning = pattern === undefined ? null : buildHand(state, result.winner, { selfDrawn: result.selfDrawn });
    if (pattern !== undefined && winning !== null) {
      arrangement = arrangeConcealed(winning, pattern);
      // Never show a grouping that has lost a tile: the sheet falls back to a sorted row.
      if (arrangement !== null && arrangement.flat().length !== winning.concealed.length) arrangement = null;
    }
    if (isWinner) {
      melds = view.player.melds;
      handCount = view.player.hand.length;
    } else {
      const opponent = view.opponents.find((entry) => entry.seat === result.winner);
      melds = opponent?.melds ?? null;
      handCount = opponent?.handCount ?? 0;
    }
  }

  return {
    kind: result.kind,
    winner: result.winner,
    from: result.from,
    selfDrawn: result.selfDrawn,
    patternId: result.patternId,
    patternName: result.patternName,
    tier: result.tier,
    points: result.points,
    ground: result.ground,
    doubles: result.doubles,
    raw: result.raw,
    items: result.items ?? null,
    limit: result.limit,
    reason: result.reason,
    gameOver: endsGame(state),
    winningTile: win?.type === "WinDeclared" ? win.tile : null,
    hand,
    arrangement,
    melds,
    handCount,
    matches:
      western && scored?.type === "HandScored"
        ? scored.matches.map((id) => ({ id, name: PATTERN_NAMES.get(id) ?? id }))
        : [],
    patternDescription: western ? (PATTERN_BY_ID.get(result.patternId ?? "")?.description ?? null) : null,
    patternPages: western ? (PATTERN_BY_ID.get(result.patternId ?? "")?.pages ?? null) : null,
    ledger: state.ledger,
    fishing: state.ledger.filter((entry) => entry.reason.startsWith("fishing")),
    // With the deposits of a style that has a pot (Riichi); the ledger's alone for the others.
    totals: handTotals(state),
    unknown: totals.unknown,
    ...(western || result.details === undefined ? {} : { details: result.details }),
    ...extraHands(state, result, handEvents),
    ...(state.deposits === undefined || state.deposits.length === 0 ? {} : { deposits: state.deposits.map((entry) => ({ ...entry })) }),
  };
}

/**
 * The hands a result shows besides the winner's own (`OutcomePayload.hands`):
 * all winners when several won on one discard, or the ready hands shown at an
 * exhaustive draw. Public once the hand is over.
 */
function extraHands(state: GameState, result: NonNullable<GameState["result"]>, events: readonly Event[]): { hands?: OutcomeHand[]; winners?: readonly Seat[] } {
  const holder = (seat: Seat) => state.players.find((entry) => entry.seat === seat);
  if (result.kind === "win" && result.winners !== undefined && result.winners.length > 1) {
    const tile = [...events].reverse().find((event) => event.type === "WinDeclared");
    const winningTile = tile?.type === "WinDeclared" ? tile.tile : null;
    const hands = result.winners.flatMap((seat) => {
      const player = holder(seat);
      return player === undefined ? [] : [{ seat, tiles: [...player.hand], melds: player.melds.map((meld) => ({ ...meld, tiles: [...meld.tiles] })), winningTile }];
    });
    return { hands, winners: [...result.winners] };
  }
  if (result.kind === "drawn") {
    const hands = events.flatMap((event) => {
      if (event.type !== "TenpaiShown" || !event.tenpai) return [];
      const player = holder(event.seat);
      return player === undefined ? [] : [{ seat: event.seat, tiles: [...event.hand], melds: player.melds.map((meld) => ({ ...meld, tiles: [...meld.tiles] })), winningTile: null }];
    });
    return hands.length === 0 ? {} : { hands };
  }
  return {};
}

/**
 * On the seat's discard turn: the panel each throw would leave, for the
 * throws that leave it waiting. `candidates` narrows the throws tried: Western
 * passes its fishing throws (`fishingDiscards`, already worked out for the
 * fish marks, and the same throws), so the dearest part is not done twice.
 */
export function readyAfterFor(
  state: GameState,
  seat: Seat,
  candidates?: readonly string[],
): { tile: string; ready: ReadyView }[] {
  if (state.phase !== "discard" || state.turn !== seat) return [];
  const player = state.players.find((entry) => entry.seat === seat);
  if (player === undefined || effectiveCount(player) !== 14) return [];
  const style = styleFor(state);
  const found: { tile: string; ready: ReadyView }[] = [];
  for (const tile of new Set(candidates ?? player.hand)) {
    const ready = style.readyOf(state, seat, tile);
    if (ready !== null && isReady(ready)) found.push({ tile, ready });
  }
  return found;
}

/** The complete browser-facing state: `viewFor` plus derived public tables. */
export function statePayload(session: WebSession): StatePayload {
  const view = viewFor(session.state, session.seat);
  // The wait panel and the fishing marks read the Western catalogue.
  const western = TABLE_STYLES[styleOf(session.state)].catalogue;
  const fishThrows = western ? fishingDiscards(session.state, session.seat) : [];
  // Once the fish is shown there are no fishing throws to go by: try every throw.
  const fishShown = session.state.fishing.some((entry) => entry.seat === session.seat);
  const westernThrows = western && !fishShown ? fishThrows.map((entry) => entry.tile) : undefined;
  return {
    game: session.id,
    style: styleOf(session.state),
    seat: session.seat,
    seed: session.seed,
    view,
    legalActions: [...view.legalActions],
    wallRemaining: view.wallRemaining,
    ledger: view.ledger,
    table: tableFor(session.state, view),
    pond: pondOf(session),
    wall: {
      remaining: view.wallRemaining,
      loose: session.state.wall.loose.length,
      front: session.state.wall.front,
      size: session.state.wall.tiles.length,
      draws: view.drawsLeft,
    },
    checker: western ? checkerFor(view.player, view.excludedHands) : { size: null, errors: [] },
    fishingDiscards: fishThrows,
    readyAfter: readyAfterFor(session.state, session.seat, westernThrows),
    outcome: outcomeFor(session, view),
    scoresBefore: session.handStart.scoresBefore,
    houseRules: houseRulesOf(session.state),
    seatSelection: seatSelectionOf(session.state),
  };
}

/**
 * The catalogue hands your tiles are nearest to, for the "closest hands"
 * helper, and how near each hand you pinned is (`pins`, in the order they were
 * pinned; `hands` leaves those out), chosen by the hint style (`options`). Built from your own `viewFor` projection
 * only, and on request rather than with every state, because planning costs a
 * few milliseconds. Empty once the hand is over.
 */
export function closestPayload(
  session: WebSession,
  limit?: number,
  pins: readonly string[] = [],
  options: HintOptions = {},
): { readonly game: string; readonly hands: readonly ClosestHand[]; readonly pinned: readonly PinnedHand[] } {
  return closestForView(session.id, viewFor(session.state, session.seat), limit, pins, options);
}

/**
 * The same from a seat's projection alone: an online room's phone has its
 * view but no game of its own to look the hands up in.
 */
export function closestForView(
  game: string,
  view: GameView,
  limit?: number,
  pins: readonly string[] = [],
  options: HintOptions = {},
): { readonly game: string; readonly hands: readonly ClosestHand[]; readonly pinned: readonly PinnedHand[] } {
  if (view.phase === "finished") return { game, hands: [], pinned: [] };
  return { game, ...closestWithPins(view, pins, limit, options) };
}

/** What `/api/closest` answers for a style whose hints are scoring targets (Singapore). */
export interface StyleHintsPayload {
  readonly game: string;
  readonly style: StyleId;
  readonly targets: readonly HintTarget[];
}

/**
 * The scoring targets nearest to the seat, for a style that offers them
 * (`Style.hints`), from the seat's own projection alone. Empty once the hand
 * is over, and for a style with none.
 */
export function targetsForView(game: string, style: StyleId, view: GameView, limit?: number): StyleHintsPayload {
  const hints = getStyle(style).hints;
  return { game, style, targets: view.phase === "finished" || hints === undefined ? [] : hints(view, limit) };
}

export interface GameStoreOptions {
  readonly defaultSeed?: string | number;
}

/**
 * Everything needed to rebuild a session: the seed and the decisions taken.
 * The whole game state is a pure function of these, so a saved game is a few
 * kilobytes of JSON and resumes exactly, bots included.
 */
export interface SessionSnapshot {
  readonly version: 1;
  /** The game's style; absent means Western (every game saved before styles). */
  readonly style?: StyleId;
  /** The style's house rules hand 1 was dealt with; absent means its defaults. */
  readonly styleOptions?: StyleOptions;
  readonly seed: string | number;
  readonly steps: readonly ReplayStep[];
  readonly humanSteps: readonly number[];
  /** The exclusion list hand 1 was dealt with (a house rule); absent means none. */
  readonly excludedHands?: readonly string[];
  /** Who was East in hand 1; absent means East (games saved before the dice). */
  readonly firstDealer?: Seat;
  /** Hand 1 was dealt by the dice; absent means it was dealt to `firstDealer`. */
  readonly dealtByDice?: true;
  /** The current hand's checkpoint; without it, restore replays from the seed. */
  readonly handStart?: {
    readonly step: number;
    readonly state: GameState;
    readonly scoresBefore: Readonly<Record<Seat, number>>;
  };
  /** The game's history (`WebSession.history`); absent in games saved before it. */
  readonly history?: SessionHistory;
}

export function isSessionSnapshot(value: unknown): value is SessionSnapshot {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record.version === 1 &&
    (record.style === undefined || isStyleId(record.style)) &&
    (record.styleOptions === undefined ||
      (typeof record.styleOptions === "object" && record.styleOptions !== null && !Array.isArray(record.styleOptions))) &&
    (typeof record.seed === "string" || typeof record.seed === "number") &&
    Array.isArray(record.steps) &&
    Array.isArray(record.humanSteps) &&
    record.humanSteps.every((index) => Number.isInteger(index)) &&
    (record.firstDealer === undefined || SEATS.includes(record.firstDealer as Seat)) &&
    (record.dealtByDice === undefined || record.dealtByDice === true) &&
    (record.excludedHands === undefined ||
      (Array.isArray(record.excludedHands) && record.excludedHands.every((id) => typeof id === "string"))) &&
    (record.handStart === undefined || isHandStartRecord(record.handStart, record.steps.length)) &&
    (record.history === undefined || isSessionHistory(record.history))
  );
}

function isHandStartRecord(value: unknown, stepCount: number): boolean {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  const scores = record.scoresBefore as Record<string, unknown> | undefined;
  return (
    Number.isInteger(record.step) &&
    (record.step as number) >= 0 &&
    (record.step as number) <= stepCount &&
    typeof record.state === "object" &&
    record.state !== null &&
    typeof scores === "object" &&
    scores !== null &&
    SEATS.every((seat) => typeof scores[seat] === "number")
  );
}

/**
 * In-memory games keyed by a short id. The store itself keeps nothing across a
 * restart; `snapshot` and `restore` let a caller (the offline build) save a
 * game elsewhere and pick it up again.
 */
export class GameStore {
  readonly defaultSeed: string | number;
  private readonly sessions = new Map<string, WebSession>();
  private nextId = 0;

  constructor(options: GameStoreOptions = {}) {
    this.defaultSeed = options.defaultSeed ?? "web";
  }

  create(
    seed: string | number = this.defaultSeed,
    rules: HouseRules = DEFAULT_HOUSE_RULES,
    style: StyleId = DEFAULT_STYLE,
    styleOptions?: StyleOptions,
  ): SessionUpdate {
    const id = `g${++this.nextId}`;
    const session = startSession(id, seed, rules, style, styleOptions);
    this.sessions.set(id, session);
    return { session, events: [...session.events] };
  }

  get(id: string): WebSession | undefined {
    return this.sessions.get(id);
  }

  /**
   * Keep a session built outside `create` — a review scenario replayed from
   * its seed — under a fresh id, so the browser can read and play it exactly
   * like a dealt game.
   */
  adopt(session: Omit<WebSession, "id">): WebSession {
    const stored: WebSession = { ...session, id: `g${++this.nextId}` };
    this.sessions.set(stored.id, stored);
    return stored;
  }

  /** The seed and decisions of a session, for saving it outside the store. */
  snapshot(id: string): SessionSnapshot | undefined {
    const session = this.sessions.get(id);
    if (session === undefined) return undefined;
    const style = styleOf(session.state);
    const styleOptions = session.state.styleOptions;
    return {
      version: 1,
      ...(style === DEFAULT_STYLE ? {} : { style }),
      ...(styleOptions === undefined ? {} : { styleOptions: { ...styleOptions } }),
      seed: session.seed,
      steps: session.steps,
      humanSteps: session.humanSteps,
      ...(session.excludedAtStart === undefined || session.excludedAtStart.length === 0
        ? {}
        : { excludedHands: session.excludedAtStart }),
      ...(session.firstDealer === undefined ? {} : { firstDealer: session.firstDealer }),
      ...(session.dealtByDice === true ? { dealtByDice: true as const } : {}),
      handStart: {
        step: session.handStart.step,
        state: session.handStart.state,
        scoresBefore: session.handStart.scoresBefore,
      },
      ...(session.history === undefined ? {} : { history: session.history }),
    };
  }

  /** Record the build a game was dealt on; the report names it. */
  noteDealtBuild(id: string, build: string): void {
    const session = this.sessions.get(id);
    if (session === undefined) return;
    this.sessions.set(id, { ...session, history: { ...session.history, dealtBuild: build } });
  }

  /**
   * Rebuild a saved session under a fresh id by replaying its steps through
   * the reducer, from the hand's checkpoint (or the seed when there is none).
   *
   * When the checkpoint is sound but the hand's steps no longer replay - a
   * new version of the engine or the bots plays the hand differently - the
   * hand starts again from its checkpoint (`restartedHand`), so the game and
   * its scores survive an update. A snapshot with nothing usable returns an
   * error and leaves the store unchanged.
   */
  restore(snapshot: SessionSnapshot): (SessionUpdate & { readonly restartedHand?: true }) | { readonly error: string } {
    let handStart: HandStart;
    let replayed;
    let steps = snapshot.steps;
    let humanSteps = snapshot.humanSteps;
    let restartedHand = false;
    try {
      if (snapshot.handStart !== undefined) {
        const firstStep = snapshot.handStart.step;
        const start = deserialize(JSON.stringify(snapshot.handStart.state));
        try {
          replayed = replayFrom(start, steps.slice(firstStep));
        } catch {
          replayed = { state: start, events: [] };
          steps = steps.slice(0, firstStep);
          humanSteps = humanSteps.filter((index) => index < firstStep);
          restartedHand = true;
        }
        handStart = {
          step: snapshot.handStart.step,
          eventIndex: 0,
          state: start,
          scoresBefore: { ...snapshot.handStart.scoresBefore },
        };
      } else {
        const options = {
          ...styleOption(snapshot.style ?? DEFAULT_STYLE, snapshot.styleOptions),
          ...(snapshot.dealtByDice === true ? {} : { dealer: snapshot.firstDealer ?? SEAT }),
          excludedHands: snapshot.excludedHands ?? [],
        };
        replayed = replaySteps(snapshot.seed, snapshot.steps, options);
        const start = newGame(snapshot.seed, options);
        handStart = {
          step: 0,
          eventIndex: start.events.length,
          state: start.state,
          scoresBefore: ZERO_SCORES,
        };
        if (snapshot.steps.some((step) => step.type === "NextHand")) {
          return { error: "a saved game without a checkpoint must be in its first hand" };
        }
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
    const id = `g${++this.nextId}`;
    const session: WebSession = {
      id,
      seed: snapshot.seed,
      excludedAtStart: snapshot.excludedHands ?? [],
      firstDealer: snapshot.firstDealer ?? SEAT,
      ...(snapshot.dealtByDice === true ? { dealtByDice: true as const } : {}),
      seat: SEAT,
      state: replayed.state,
      steps: [...steps],
      humanSteps: [...humanSteps],
      events: replayed.events,
      handStart,
      ...(restartedHand
        ? { history: counted(snapshot.history, "restarts") }
        : snapshot.history === undefined
          ? {}
          : { history: snapshot.history }),
    };
    this.sessions.set(id, session);
    const update = { session, events: [...session.events] };
    return restartedHand ? { ...update, restartedHand: true } : update;
  }

  /** Read-only inspection for tests; never serialised to a client. */
  state(id: string): GameState | undefined {
    return this.sessions.get(id)?.state;
  }

  /**
   * Apply a human decision. `seats` are the seats a human plays: the one
   * seat of a game against bots by default, several at an online room.
   */
  move(
    id: string,
    action: Action,
    seats: readonly Seat[] = [],
  ): SessionUpdate | { readonly error: string } {
    const session = this.sessions.get(id);
    if (session === undefined) return { error: `unknown game: ${id}` };
    if (action.seat !== session.seat && !seats.includes(action.seat)) {
      return { error: `not your turn: ${String(action.seat)}` };
    }
    const before = session.events.length;
    const result = apply(session.state, action);
    if (isApplyError(result)) return { error: result.error };
    const next: WebSession = {
      ...session,
      state: result.state,
      steps: [...session.steps, decisionOf(action)],
      humanSteps: [...session.humanSteps, session.steps.length],
      events: [...session.events, ...result.events],
    };
    this.sessions.set(id, next);
    return { session: next, events: next.events.slice(before) };
  }

  /**
   * The table's next decision. The browser calls this whenever the human has
   * nothing to do, so every throw arrives as its own payload and the beat the
   * player watches is the beat the game actually runs at.
   *
   * `level` is how well the bot plays this decision. It is a preference, not
   * a rule: the decision it makes is recorded as a step like any other, so a
   * replay, undo or saved game never needs to know the level.
   */
  step(id: string, level: BotLevel = DEFAULT_BOT_LEVEL, humans?: readonly Seat[], choose?: SeatChoice): StepUpdate {
    const session = this.sessions.get(id);
    if (session === undefined) return { error: `unknown game: ${id}` };
    const stepped = botStep(session, level, humans, choose);
    if (stepped === null) return { done: true };
    this.sessions.set(id, stepped.session);
    return stepped;
  }

  undo(id: string): SessionUpdate | { readonly error: string } {
    const session = this.sessions.get(id);
    if (session === undefined) return { error: `unknown game: ${id}` };
    const last = session.humanSteps.at(-1);
    // Undo stays inside the current hand: a finished hand has been paid.
    if (last === undefined || last < session.handStart.step) {
      return { error: "nothing to undo" };
    }
    const steps = session.steps.slice(0, last);
    const { handStart } = session;
    const replayed = replayFrom(handStart.state, steps.slice(handStart.step));
    const next: WebSession = {
      ...session,
      state: replayed.state,
      steps,
      humanSteps: session.humanSteps.slice(0, -1),
      events: [...session.events.slice(0, handStart.eventIndex), ...replayed.events],
      history: counted(session.history, "undos"),
    };
    this.sessions.set(id, next);
    return { session: next, events: [] };
  }

  /**
   * Play the current hand again from its deal: the same wall and the same
   * tiles, the decisions of this attempt dropped, the scores from before the
   * hand kept. It works in a finished hand too (that is its use), and in the
   * last hand of a game. The abandoned attempt leaves no trace in the step
   * log, so a report or a save replays only the attempt now being played.
   */
  retry(id: string): SessionUpdate | { readonly error: string } {
    const session = this.sessions.get(id);
    if (session === undefined) return { error: `unknown game: ${id}` };
    const { handStart } = session;
    const next: WebSession = {
      ...session,
      state: handStart.state,
      steps: session.steps.slice(0, handStart.step),
      humanSteps: session.humanSteps.filter((index) => index < handStart.step),
      events: session.events.slice(0, handStart.eventIndex),
      history: counted(session.history, "retries"),
    };
    this.sessions.set(id, next);
    return { session: next, events: [] };
  }

  /**
   * Deal the next hand. `rules` are the house rules the player has set now:
   * when they differ from the finished hand's, the new hand is dealt under
   * them and the step records the change, so a replay deals it the same way.
   */
  next(id: string, rules?: HouseRules): SessionUpdate | { readonly error: string } {
    const session = this.sessions.get(id);
    if (session === undefined) return { error: `unknown game: ${id}` };
    if (session.state.phase !== "finished") {
      return { error: "nextHand requires a finished hand" };
    }
    if (endsGame(session.state)) return { error: "the game is over" };
    const before = session.events.length;
    const current = session.state.excludedHands ?? [];
    const wanted = rules === undefined ? current : excludedHandsFor(rules);
    const changed = wanted.length !== current.length || wanted.some((hand) => !current.includes(hand));
    const dealt = nextHand(session.state, changed ? { excludedHands: wanted } : {});
    // The ledger and, for a style with a pot (Riichi), the deposits paid in and taken out.
    const finished = handTotals(session.state);
    const scores = { ...session.handStart.scoresBefore };
    for (const seat of SEATS) scores[seat] += finished[seat];
    const steps: ReplayStep[] = [
      ...session.steps,
      changed ? { type: "NextHand", excludedHands: [...wanted] } : { type: "NextHand" },
    ];
    const events = [...session.events, ...dealt.events];
    const next: WebSession = {
      ...session,
      state: dealt.state,
      steps,
      events,
      handStart: {
        step: steps.length,
        eventIndex: events.length,
        state: dealt.state,
        scoresBefore: scores,
      },
    };
    this.sessions.set(id, next);
    return { session: next, events: next.events.slice(before) };
  }
}
