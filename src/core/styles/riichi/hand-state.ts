/**
 * Riichi's record of the hand in play, kept on the state as `styleHand` and
 * started afresh at each deal (`resetHand`), and its record of the game,
 * kept as `styleGame` and carried from hand to hand.
 */

import type { GameState, Seat } from "../../kernel/game/state.ts";
import type { Draft } from "../../kernel/game/draft.ts";

/** One tile of a seat's pond: every discard it made, the called ones too. */
export interface PondTile {
  readonly tile: string;
  /** Called by another player for a group (it left the pond). */
  readonly called?: true;
}

export interface RiichiSeat {
  /** Declared with the seat's first discard and no call before (J-045). */
  readonly double: boolean;
  /**
   * Where the sideways tile lies among the seat's discards on the table
   * (`PlayerState.discards`); null while it waits: the riichi discard was
   * called, so the seat's next discard is turned instead (J-040).
   */
  readonly sideways: number | null;
}

export interface RiichiHand {
  /** Seats in riichi (the deposit is paid). */
  readonly riichi: Partial<Record<Seat, RiichiSeat>>;
  /** A riichi declared whose discard has not stood yet (J-040). */
  readonly pending: { readonly seat: Seat; readonly double: boolean } | null;
  /** Riichi seats whose ippatsu is still possible (J-044). */
  readonly ippatsu: readonly Seat[];
  /** Every discard of each seat, in order (furiten J-051, nagashi J-082). */
  readonly pond: Readonly<Record<Seat, readonly PondTile[]>>;
  /** Calls made in the hand, closed quads included: the first go-round is broken by any (J-045, J-080, J-110). */
  readonly calls: number;
  /** The seat of each quad made this hand, in order (kan dora J-060, four quads J-080). */
  readonly quads: readonly Seat[];
  /**
   * Temporary furiten (J-051.2): the seat let a winning tile pass when its
   * pond had this many tiles; it lasts until the seat discards again.
   */
  readonly passed: Partial<Record<Seat, number>>;
  /** Riichi furiten (J-051.3): a riichi seat let a winning tile pass. */
  readonly riichiFuriten: readonly Seat[];
  /** No swap-calling (J-023): the kinds the seat may not throw this turn, after a call. */
  readonly kuikae: { readonly seat: Seat; readonly kinds: readonly string[] } | null;
  /** Liability (J-113): who fed the third dragon set or the fourth wind set. */
  readonly pao: Partial<Record<Seat, { readonly daisangen?: Seat; readonly daisuushii?: Seat }>>;
  /** At an exhaustive draw: the ready seats not in riichi still to say whether they show (J-081). */
  readonly asking: readonly Seat[] | null;
  /** At an exhaustive draw: the seats that showed a ready hand so far. */
  readonly shown: readonly Seat[];
}

const EMPTY_POND = { E: [], S: [], W: [], N: [] } as const;

export function emptyHand(): RiichiHand {
  return {
    riichi: {},
    pending: null,
    ippatsu: [],
    pond: EMPTY_POND,
    calls: 0,
    quads: [],
    passed: {},
    riichiFuriten: [],
    kuikae: null,
    pao: {},
    asking: null,
    shown: [],
  };
}

export function handOf(state: Pick<GameState, "styleHand">): RiichiHand {
  return { ...emptyHand(), ...(state.styleHand as Partial<RiichiHand> | undefined) };
}

export function updateHand(draft: Draft, change: (hand: RiichiHand) => Partial<RiichiHand>): void {
  const hand = handOf(draft as GameState);
  draft.styleHand = { ...hand, ...change(hand) } as unknown as Draft["styleHand"];
}

/** The game's record: honba counters (J-083). */
export interface RiichiGame {
  readonly honba: number;
}

export function gameOf(state: Pick<GameState, "styleGame">): RiichiGame {
  return { honba: 0, ...(state.styleGame as Partial<RiichiGame> | undefined) };
}
