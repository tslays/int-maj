/**
 * Hidden-information projection for one seat.
 *
 * A UI must never receive another player's concealed hand. The view gives the
 * viewer their own hand, every exposed meld, all discards, wall counts, whose
 * turn it is and the viewer's legal actions. Opponents are reduced to a hand
 * count. The claim window is shown without the claims already made, because a
 * pending claim is information the table has not been given yet.
 */

import type { Tier } from "./result-types.ts";
import type { Wind } from "../tiles.ts";
import type {
  DepositEntry,
  MeldState,
  Phase,
  Seat,
  BouquetRef,
  LedgerEntry,
  HandResult,
  GameState,
} from "./state.ts";
import type { Action } from "./actions.ts";
import { SEATS, seatIndex, tilesLeft, wallRemaining } from "./state.ts";
import { legalActions } from "./legal.ts";
import { styleFor } from "../style.ts";

export interface PlayerView {
  readonly seat: Seat;
  readonly hand: readonly string[];
  readonly melds: readonly MeldState[];
  readonly flowers: readonly string[];
  readonly seasons: readonly string[];
  /** Animal bonus tiles set out (Singapore); absent when none. */
  readonly animals?: readonly string[];
  readonly discards: readonly string[];
  /** A collected Bouquet's four tiles, turned face down and out of play (Western); absent when none. */
  readonly collected?: readonly string[];
}

export interface OpponentView {
  readonly seat: Seat;
  readonly handCount: number;
  readonly melds: readonly MeldState[];
  readonly flowers: readonly string[];
  readonly seasons: readonly string[];
  /** Animal bonus tiles set out (Singapore); absent when none. */
  readonly animals?: readonly string[];
  readonly discards: readonly string[];
  /** A collected Bouquet's four tiles, turned face down and out of play (Western); absent when none. */
  readonly collected?: readonly string[];
}

/**
 * A fishing declaration as one seat sees it. The table sees only that a seat
 * is fishing (the Companion's displayed fish, C p. 55); the wait and the
 * hand's tier stay with the fishing player.
 */
export interface FishingView {
  readonly seat: Seat;
  /** The viewer's own wait; empty for another seat. */
  readonly wait: readonly string[];
  /** The viewer's own fishing tier; null for another seat. */
  readonly tier: Tier | null;
}

export interface ClaimWindowView {
  readonly discarder: Seat;
  readonly tile: string;
  readonly pending: readonly Seat[];
}

/**
 * A complete hand of yours that only a house rule keeps from winning: in the
 * Western game, a half-limit hand in a Goulash that bars them (C p. 55, #393).
 * Your own view only; the table uses it to say why there is no Mah Jong.
 */
export interface BarredWinView {
  readonly pattern: string;
  readonly name: string;
  readonly tier: Tier;
  readonly points: number | null;
  readonly scoringWhen: string | null;
  readonly on: "self-drawn" | "discard";
}

export interface GameView {
  readonly seat: Seat;
  readonly handNumber: number;
  readonly dealer: Seat;
  readonly prevailingWind: Wind;
  readonly turn: Seat;
  readonly phase: Phase;
  readonly player: PlayerView;
  readonly opponents: readonly OpponentView[];
  readonly wallRemaining: number;
  /**
   * Loose tiles waiting at the end of the wall (they sit on top of it, in
   * sight of everyone). They replace kongs and bonus tiles; in the Western
   * game they are also drawn last (`drawsLeft`).
   */
  readonly looseRemaining: number;
  /** Tiles still to be drawn by anyone in turn: the wall, and the loose tiles in the Western game. */
  readonly drawsLeft: number;
  readonly lastDiscard: { readonly seat: Seat; readonly tile: string } | null;
  /** The viewer's own last drawn tile, for the just-drawn marker. */
  readonly lastDraw: {
    readonly seat: Seat;
    readonly tile: string;
    readonly end: "front" | "loose";
  } | null;
  readonly claimWindow: ClaimWindowView | null;
  readonly fishing: readonly FishingView[];
  readonly ledger: readonly LedgerEntry[];
  readonly result: HandResult | null;
  readonly legalActions: readonly Action[];
  readonly fishingTier: Tier | null;
  /**
   * While you may announce fishing: the tiles of your wait that win only when
   * you draw them yourself (a self-drawn-only hand such as Buried Treasure), so
   * the same tile discarded by another player is no win. Empty otherwise.
   */
  readonly fishingDrawOnly: readonly string[];
  /** During a Goulash: which of the three exchanges, and your partner in it. */
  readonly goulash: { readonly stage: 0 | 1 | 2; readonly partner: Seat } | null;
  /**
   * The last Goulash exchange this hand, and the tiles you received in it
   * (your own tiles only, in the order passed). Null before any exchange.
   */
  readonly goulashReceived: { readonly stage: 0 | 1 | 2; readonly tiles: readonly string[] } | null;
  /**
   * House rules: hands this hand is played without (public, the same for
   * every seat), by id or as a tier (`tierExclusion`, e.g. half limit in a
   * Goulash). Pass it to the matcher as `excluded`.
   */
  readonly excludedHands: readonly string[];
  /**
   * Your complete hand that a house rule bars from winning (#393); absent
   * otherwise, so a view without one is the same as before the field came.
   */
  readonly barredWin?: BarredWinView;
  /**
   * A Bouquet a seat has just formed and must decide on before play goes on
   * (Western, Companion p. 63). Public: the Bouquet's
   * tiles are on the table face up. Only that seat's `legalActions` hold the
   * choice. Absent when none waits, so a view without one is the same as before.
   */
  readonly bouquetDecision?: BouquetRef;
  /**
   * The style's house rules for this table (public, the same for every seat),
   * e.g. Singapore's minimum tai and limit; absent when the table plays them
   * all at their defaults.
   */
  readonly styleOptions?: Readonly<Record<string, unknown>>;
  /** Each seat's points before this hand, for a game with a running score (Riichi); absent otherwise. */
  readonly scores?: Readonly<Record<Seat, number>>;
  /** Points on the table that no seat owns (Riichi deposits); absent when the game never had any. */
  readonly pot?: number;
  /** This hand's payments into and out of the pot; absent when none. */
  readonly deposits?: readonly DepositEntry[];
  /**
   * The style's own facts of the table as this seat may see them
   * (`StyleViewExtras.table`; Riichi: dora indicators, riichi declarations,
   * honba, the seat's own furiten, whether the hand is all last); absent for a style with none.
   */
  readonly styleTable?: Readonly<Record<string, unknown>>;
}

function copyMelds(melds: readonly MeldState[]): MeldState[] {
  return melds.map((meld) => ({
    kind: meld.kind,
    tiles: [...meld.tiles],
    exposed: meld.exposed,
    // A Riichi set also says whom it was called from (public: the tile lies sideways on that side).
    ...(meld.from === undefined ? {} : { from: meld.from, called: meld.called! }),
    ...(meld.added === undefined ? {} : { added: meld.added }),
  }));
}

export function viewFor(state: GameState, seat: Seat): GameView {
  seatIndex(seat);
  const extras = styleFor(state).viewExtras(state, seat);
  const own = state.players[seatIndex(seat)]!;
  const opponents: OpponentView[] = [];
  for (const player of state.players) {
    if (player.seat === seat) continue;
    opponents.push({
      seat: player.seat,
      handCount: player.hand.length,
      melds: copyMelds(player.melds),
      flowers: [...player.flowers],
      seasons: [...player.seasons],
      ...(player.animals === undefined ? {} : { animals: [...player.animals] }),
      discards: [...player.discards],
      ...(player.collected === undefined || player.collected.length === 0 ? {} : { collected: [...player.collected] }),
    });
  }

  return {
    seat,
    handNumber: state.handNumber,
    dealer: state.dealer,
    prevailingWind: state.prevailingWind,
    // While a claim window is open, another seat sees the turn stay with the
    // discarder: who is being asked, and in what order, would tell who could
    // pung or win on the tile (#388).
    turn: state.phase === "claim" && state.claimWindow !== null && state.turn !== seat ? state.claimWindow.discarder : state.turn,
    phase: state.phase,
    player: {
      seat,
      hand: [...own.hand],
      melds: copyMelds(own.melds),
      flowers: [...own.flowers],
      seasons: [...own.seasons],
      ...(own.animals === undefined ? {} : { animals: [...own.animals] }),
      discards: [...own.discards],
      ...(own.collected === undefined || own.collected.length === 0 ? {} : { collected: [...own.collected] }),
    },
    opponents,
    wallRemaining: wallRemaining(state),
    looseRemaining: state.wall.loose.length,
    drawsLeft: tilesLeft(state),
    lastDiscard: state.lastDiscard === null ? null : { ...state.lastDiscard },
    // Only your own draw: another seat's drawn tile is concealed.
    lastDraw:
      state.lastDraw === null || state.lastDraw.seat !== seat ? null : { ...state.lastDraw },
    claimWindow:
      state.claimWindow === null
        ? null
        : {
            discarder: state.claimWindow.discarder,
            tile: state.claimWindow.tile,
            // In turn order after the discarder, not the order they are asked
            // in: that order would tell who could pung or win (#388).
            pending: turnOrder(state.claimWindow.discarder, state.claimWindow.pending),
          },
    fishing: state.fishing.map((entry) =>
      entry.seat === seat
        ? { seat: entry.seat, wait: [...entry.wait], tier: entry.tier }
        : { seat: entry.seat, wait: [], tier: null },
    ),
    ledger: state.ledger.map((entry) => ({ ...entry })),
    result: state.result === null ? null : { ...state.result },
    legalActions: legalActions(state, seat),
    fishingTier: state.fishing.find((entry) => entry.seat === seat)?.tier ?? null,
    fishingDrawOnly: [...extras.fishingDrawOnly],
    goulash: extras.goulash,
    goulashReceived:
      state.goulashLast === undefined
        ? null
        : { stage: state.goulashLast.stage, tiles: [...(state.goulashLast.received[seat] ?? [])] },
    excludedHands: [...extras.excludedHands],
    ...(extras.barredWin === null ? {} : { barredWin: { ...extras.barredWin } }),
    ...(extras.bouquetDecision === null ? {} : { bouquetDecision: { ...extras.bouquetDecision } }),
    ...(state.styleOptions === undefined ? {} : { styleOptions: { ...state.styleOptions } }),
    ...(state.scores === undefined ? {} : { scores: { ...state.scores } }),
    ...(state.pot === undefined ? {} : { pot: state.pot }),
    ...(state.deposits === undefined ? {} : { deposits: state.deposits.map((entry) => ({ ...entry })) }),
    ...(extras.table === undefined ? {} : { styleTable: structuredClone(extras.table) }),
  };
}

/** The seats in turn order after the discarder. */
function turnOrder(discarder: Seat, seats: readonly Seat[]): Seat[] {
  const distance = (seat: Seat): number => (seatIndex(seat) - seatIndex(discarder) + SEATS.length) % SEATS.length;
  return [...seats].sort((a, b) => distance(a) - distance(b));
}
