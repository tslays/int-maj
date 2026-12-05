/**
 * The complete, JSON-serialisable state of one hand.
 *
 * Design rule: the state is the whole game. There are no closures, no live
 * objects, no clock and no ambient RNG. `deserialize(serialize(state))` is
 * the identity, and the next `apply` can run in a fresh process.
 *
 * Seats are fixed table positions E, S, W, N. The dealer is East for the
 * hand; the other seat winds rotate with the deal, which is why `seatWindOf`
 * is derived from the dealer rather than stored on each player.
 *
 * Wall layout (rules/RULES.md): `tiles` is the shuffled set. Ordinary draws
 * take `tiles[front++]`; replacements take `loose` (refilled from `back`).
 * The live wall is exhausted when `front > back`.
 *
 * Every field encodes a rule from rules/RULES.md:
 *   dealer / prevailingWind  round wind and dealer rotation
 *   wall.front / wall.back   live wall and loose pairs
 *   fishing                  announced state of needing one tile
 *   ledger                   payments that sum to zero
 *   eventSeq                 next event number for replay ordering
 */

import type { MeldKind } from "../hand.ts";
import type { ScoreItem, Tier } from "./result-types.ts";
import { styleFor, type StyleId } from "../style.ts";
import { WINDS, type Wind } from "../tiles.ts";
import type { ClaimKind } from "./actions.ts";

export const SEATS = ["E", "S", "W", "N"] as const;
export type Seat = (typeof SEATS)[number];

/** Whose decision the table is waiting for. */
export type Phase = "draw" | "discard" | "announce" | "claim" | "exchange" | "finished";

/** Settlement level agreed before play (I p. 24, R94). */
export type SettlementLevel = "beginner" | "intermediate" | "advanced";

export interface MeldState {
  readonly kind: MeldKind;
  /** Canonical tile keys, in the order the meld was formed. */
  readonly tiles: readonly string[];
  readonly exposed: boolean;
  /**
   * Riichi only: who threw the tile this set was called with, so the table can
   * lay the called tile sideways on that player's side. Absent for a concealed
   * set and in every other style.
   */
  readonly from?: Seat;
  /** Riichi only: the tile called (as thrown: a red five stays red); goes with `from`. */
  readonly called?: string;
  /** Riichi only: the fourth tile an added kan put on its pung (stacked on the called tile). */
  readonly added?: string;
}

export interface PlayerState {
  readonly seat: Seat;
  /** Concealed play tiles, canonical order. */
  readonly hand: readonly string[];
  readonly melds: readonly MeldState[];
  readonly flowers: readonly string[];
  readonly seasons: readonly string[];
  /** Animal bonus tiles set out (Singapore); absent when none. */
  readonly animals?: readonly string[];
  readonly discards: readonly string[];
  /**
   * Western: the four tiles of a Bouquet whose player took the bonus instead
   * of the doubles (Companion p. 63). They are turned face down and out of
   * play: they leave `flowers`/`seasons`, so they score nothing. Absent when
   * the player has collected none.
   */
  readonly collected?: readonly string[];
}

export interface ClaimRecord {
  readonly seat: Seat;
  readonly kind: ClaimKind;
  readonly tiles: readonly string[];
}

/**
 * An open claim window. Every eligible seat answers once; `claims` keeps the
 * answers so precedence can be resolved after the last response.
 */
export interface ClaimWindow {
  readonly discarder: Seat;
  readonly tile: string;
  readonly pending: readonly Seat[];
  readonly claims: readonly ClaimRecord[];
  /** A discard window by default; "kong" is a rob-the-kong window. */
  readonly kind?: "discard" | "kong";
  /** Present on a rob window: the kong that may be robbed (added to a pung, or concealed). */
  readonly kong?: {
    readonly seat: Seat;
    readonly tile: string;
    /** The pung the tile is added to; -1 for a concealed kong. */
    readonly meldIndex: number;
    /** A concealed kong (four in the hand), not an added one. */
    readonly concealed?: boolean;
  };
}

export interface FishingState {
  readonly seat: Seat;
  readonly wait: readonly string[];
  /** Tier of the hand the player announced for. */
  readonly tier: Tier;
  /** Printed fishing figure, or null when unknown. */
  readonly value?: number | null;
}

/** The two Bouquets: all four Seasons, or all four Flowers (Western). */
export type BouquetKind = "seasons" | "flowers";

/** A Bouquet a seat has formed and must decide on (Western, Companion p. 63). */
export interface BouquetRef {
  readonly seat: Seat;
  readonly bouquet: BouquetKind;
}

/** Why one seat pays another; the table shows each kind in plain words. */
export type LedgerKind =
  | "win" /* a loser pays the winner (I p. 21 #24) */
  | "careless" /* a careless discarder pays another loser's debt (I p. 22) */
  | "fishing" /* a fishing hand is paid by the other losers (I p. 21, 24, 32) */
  | "difference" /* advanced: the losers settle their losing hands (I p. 24) */
  | "goulash" /* the Goulash pool goes to the winner (I p. 21) */
  | "too-many-tiles" /* a player with too many tiles pays everyone (I p. 22) */
  | "false-mahjong" /* a false Mah Jong pays a half limit to each other player */
  | "bouquet" /* a Bouquet collected: each other player pays 1000 at once (I p. 32, C p. 63) */
  | StyleLedgerKind;

/**
 * A payment kind of a style's own, named `<style>:<kind>` (for example a
 * Singapore bite). The Western kinds above keep their bare names.
 */
export type StyleLedgerKind = `${StyleId}:${string}`;

export interface LedgerEntry {
  readonly from: Seat;
  readonly to: Seat;
  /** null means a Calculate figure the caller must supply. */
  readonly points: number | null;
  readonly reason: string;
  readonly kind: LedgerKind;
  /** East paid or received double on this payment (I p. 21 #24). */
  readonly doubled?: boolean;
  /** "careless": the loser whose debt `from` is also paying. */
  readonly covers?: Seat;
  /** "fishing": the tier of the hand `to` was fishing for. */
  readonly tier?: Tier;
  /**
   * Paid during play, when it happened (a style's instant payment), rather
   * than when the hand ended; absent for every Western payment.
   */
  readonly during?: true;
}

/**
 * A payment into or out of the pot: points on the table that no seat owns
 * until a style hands them out (Riichi: a riichi deposit goes in, J-040; the
 * next winner takes the pot, J-085). The ledger stays seat to seat and sums
 * to zero; the pot changes by what goes in less what comes out.
 */
export interface DepositEntry {
  readonly seat: Seat;
  /** "in": the seat puts points on the table; "out": it takes them from it. */
  readonly direction: "in" | "out";
  readonly points: number;
  readonly reason: string;
  readonly kind: LedgerKind;
}

export interface HandResult {
  readonly kind: "win" | "drawn";
  /** The winner; with several winners (`winners`), the first after the discarder. */
  readonly winner: Seat | null;
  /**
   * Every seat that won on the same discard or robbed kong, in turn order
   * after the discarder, when more than one did (`Style.severalWins`);
   * absent for a single winner.
   */
  readonly winners?: readonly Seat[];
  /** Discarder for an on-discard win, null otherwise. */
  readonly from: Seat | null;
  readonly selfDrawn: boolean;
  readonly patternId: string | null;
  readonly patternName: string | null;
  readonly tier: Tier | null;
  readonly points: number | null;
  /** Calculated hand: ground score before doubling; null for a printed tier. */
  readonly ground: number | null;
  /** Calculated hand: number of doubles; null for a printed tier. */
  readonly doubles: number | null;
  /** Calculated hand: ground x 2^doubles before the limit cap. */
  readonly raw: number | null;
  /** Calculated hand: each ground item and double behind ground and doubles. */
  readonly items?: readonly ScoreItem[] | null;
  /** The limit used for this hand. */
  readonly limit: number;
  /** Dealer of the next hand: repeats on a dealer win or a drawn hand. */
  readonly nextDealer: Seat;
  readonly reason: string;
  /** A drawn Western hand is followed by a Goulash. */
  readonly goulash?: boolean;
  /**
   * The style's own account of the hand (Singapore: tai and their sources),
   * shaped by that style; absent for Western, whose fields are above.
   */
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface GameState {
  readonly version: 1;
  readonly seed: string | number;
  /** Number of RNG `next()` calls consumed by the shuffle. */
  readonly rngSteps: number;
  readonly handNumber: number;
  readonly dealer: Seat;
  readonly prevailingWind: Wind;
  /** The game ends after the North round; no further hand may be dealt. */
  readonly gameOver?: boolean;
  /**
   * The seat that dealt the first hand of the current round. R-032: a round
   * ends once every seat has dealt as East Wind, so the
   * Wind of the Round advances when the deal passes back to this seat.
   * Absent on states saved before it existed; those read it as "E".
   */
  readonly roundDealer?: Seat;
  /** Agreed limit for ordinary-hand scoring (I p. 24, R93). */
  readonly limit?: number;
  /** R94: beginner pays the winner, intermediate also fishing, advanced all. */
  readonly settlement?: SettlementLevel;
  /** R105: tournament profile. */
  readonly tournament?: boolean;
  /** R105(7): selected special hands, at most fourteen. */
  readonly specialHands?: readonly string[];
  /**
   * House rule: hands this table plays without. They are no win, no wait and
   * no fishing hand for anyone; a hand that also makes another pattern scores
   * as that one. Set at the deal, so it never changes inside a hand.
   */
  readonly excludedHands?: readonly string[];
  /** R105(8): recent winning pattern ids, newest last. */
  readonly recentSpecialHands?: readonly string[];
  /**
   * The special hand the last hand was won with and by whom (kept only while
   * the optional rule "no same special hand twice in a row" is on, C2). A
   * drawn hand or an ordinary win clears it.
   */
  readonly lastSpecialWin?: { readonly seat: Seat; readonly patternId: string };
  /** R103: four blank jokers or four 2 Bamboos. */
  readonly goulashJokers?: "blank" | "two-bamboo";
  /** R104: each player's pool counter for the Goulash. */
  readonly goulashPool?: number;
  /** R100: 0 opposite, 1 East/South and West/North, 2 East/North and West/South. */
  readonly goulashStage?: 0 | 1 | 2;
  /** Picks already submitted in the current Goulash exchange. */
  readonly goulashPicks?: Partial<Record<Seat, readonly string[]>>;
  /**
   * The last Goulash exchange completed this hand, and the tiles each seat
   * received in it (#163). Kept so the table marks exactly what came in, not a
   * guess from the hand. Cleared at the deal.
   */
  readonly goulashLast?: {
    readonly stage: 0 | 1 | 2;
    readonly received: Partial<Record<Seat, readonly string[]>>;
  };
  /** A drawn hand repeats the dealer only once. */
  readonly drawRepeatUsed?: boolean;
  /** Ground bonus (d), I p. 24: the seat that claimed East's first discard. */
  readonly firstDiscardClaimedBy?: Seat;
  /**
   * Each seat's points before this hand, for a style that plays from a
   * starting stake (Riichi: 25,000 each, J-011). `nextHand` carries it
   * forward with the hand's ledger and deposits (`scoresNow`). Absent where
   * the table keeps the score (Western, Singapore).
   */
  readonly scores?: Readonly<Record<Seat, number>>;
  /**
   * Points on the table that no seat owns, carried from hand to hand (Riichi
   * deposits, J-047, J-085); `deposits` says how they came and went this
   * hand. Absent when the game has never had any.
   */
  readonly pot?: number;
  /** This hand's payments into and out of the pot, oldest first; cleared at each deal; absent when none. */
  readonly deposits?: readonly DepositEntry[];
  /** The style this game is played in (`styleOf`); absent means Western. */
  readonly style?: StyleId;
  /**
   * The table options of a style other than Western (Singapore's house
   * rules), as that style defines them. Western's own options stay at the
   * top level (`limit`, `settlement`, `goulash`, ...).
   */
  readonly styleOptions?: Readonly<Record<string, unknown>>;
  /**
   * A style's own record of the game, carried from hand to hand (Riichi: the
   * honba count, J-083); the style changes it in `beforeNextDeal`. Absent
   * for a style without one.
   */
  readonly styleGame?: Readonly<Record<string, unknown>>;
  /**
   * A style's own record of the hand in play (Singapore: instant payments
   * made, kongs declared, discards a seat may not claim), shaped by that
   * style and cleared by it at each deal; absent for Western.
   */
  readonly styleHand?: Readonly<Record<string, unknown>>;
  /**
   * Western Bouquets formed and not yet decided, oldest first. While any is
   * waiting, its seat must answer with `BouquetChoice` before anything else
   * is played (Companion p. 63: "must" decide at once). Cleared at each deal
   * and when the hand ends.
   */
  readonly bouquetPending?: readonly BouquetRef[];
  /** The seat whose turn it is once the Bouquet decisions made in the deal are answered. */
  readonly bouquetResume?: Seat;
  /** The next hand is a Goulash: no chow claims, no no-chow double. */
  readonly goulash?: boolean;
  /** Dice roll and East's chosen seat for the game, when the deal selected it. */
  readonly seatSelection?: {
    /** The throw that decided it: each seat's two-dice total. */
    readonly rolls: Readonly<Record<Seat, number>>;
    readonly dealer: Seat;
    /**
     * Every throw, oldest first, each seat's two dice. A tie for the highest
     * total is thrown again by all four (an assumption: the book is silent),
     * so the last entry is the throw that decided it. Absent in states saved
     * before the dice were shown.
     */
    readonly throws?: readonly Readonly<Record<Seat, readonly [number, number]>>[];
  };
  readonly players: readonly PlayerState[];
  readonly wall: {
    readonly tiles: readonly string[];
    /** First live tile at the open (dealing) end. */
    readonly front: number;
    /** Last live tile at the replacement end. */
    readonly back: number;
    /** The loose tiles lifted at the break; replacements come from here. */
    readonly loose: readonly string[];
  };
  readonly turn: Seat;
  readonly phase: Phase;
  readonly lastDiscard: { readonly seat: Seat; readonly tile: string } | null;
  readonly claimWindow: ClaimWindow | null;
  readonly fishing: readonly FishingState[];
  readonly ledger: readonly LedgerEntry[];
  readonly eventSeq: number;
  /**
   * The seat whose turn began by claiming a discard for a chow or a pung, until
   * it throws: it drew nothing, so it may make no kong this turn (`legal.ts`,
   * `turnBeganWithClaim`). Absent otherwise, and in games saved before it.
   */
  readonly claimedTurn?: Seat;
  /** The tile most recently drawn by `seat`, for a self-drawn win. */
  readonly lastDraw: {
    readonly seat: Seat;
    readonly tile: string;
    readonly end: "front" | "loose";
  } | null;
  readonly result: HandResult | null;
}

export function seatIndex(seat: Seat): number {
  const index = SEATS.indexOf(seat);
  if (index < 0) throw new Error(`Unknown seat: ${String(seat)}`);
  return index;
}

export function nextSeat(seat: Seat): Seat {
  return SEATS[(seatIndex(seat) + 1) % SEATS.length]!;
}

/** Seat wind: the dealer is East, the next seat South, and so on. */
export function seatWindOf(state: GameState, seat: Seat): Wind {
  const offset = (seatIndex(seat) - seatIndex(state.dealer) + SEATS.length) % SEATS.length;
  return WINDS[offset]!;
}

export function playerOf(state: GameState, seat: Seat): PlayerState {
  return state.players[seatIndex(seat)]!;
}

/** Live tiles between the two ends, inclusive of both. */
export function wallRemaining(state: GameState): number {
  return Math.max(0, state.wall.back - state.wall.front + 1);
}

/**
 * Tiles still to be drawn by anyone. The loose pair is part of the wall ("all
 * tiles have been drawn", I p. 21), so it counts and is drawn last.
 */
export function tilesLeft(state: GameState): number {
  return Math.max(0, wallRemaining(state) + state.wall.loose.length - styleFor(state).reservedTiles(state));
}

/** Effective tile count: physical tiles minus one per declared kong. */
export function effectiveCount(player: PlayerState): number {
  const physical =
    player.hand.length + player.melds.reduce((sum, meld) => sum + meld.tiles.length, 0);
  const kongs = player.melds.filter((meld) => meld.kind === "kong").length;
  return physical - kongs;
}

export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

/** Parse a serialised state. Throws only for a shape that is not a game. */
export function deserialize(json: string): GameState {
  const value: unknown = JSON.parse(json);
  if (typeof value !== "object" || value === null) {
    throw new Error("Not a serialised game state");
  }
  const record = value as Record<string, unknown>;
  if (record.version !== 1) throw new Error("Unsupported game state version");
  if (!Array.isArray(record.players) || record.players.length !== SEATS.length) {
    throw new Error("Game state must have four players");
  }
  if (typeof record.wall !== "object" || record.wall === null) {
    throw new Error("Game state is missing the wall");
  }
  if (typeof record.phase !== "string") throw new Error("Game state is missing a phase");
  if (typeof record.turn !== "string") throw new Error("Game state is missing a turn");
  return value as GameState;
}
