/**
 * The public event log of a hand.
 *
 * Every event is a fact a spectator at the table could have written down:
 * the seat, the tile keys that were shown, and the printed reason. Events
 * never contain another player's concealed hand. A replay reads the log from
 * the top and rebuilds the same state from the seed alone.
 *
 * `seq` is the state's `eventSeq` value before the event was emitted, so a
 * log is strictly ordered and gaps are visible.
 *
 * The rule each event records:
 *   Dealt                 East 14, the others 13
 *   Drew                  an ordinary front draw
 *   FlowerReplaced        bonus tile, immediate loose replacement
 *   Discarded             a tile leaves the hand face up
 *   Promoted              a claim moves the turn to the claimant
 *   Claimed               pung/kong/chow or a winning chow
 *   KongDeclared          concealed or added kong
 *   KongReplacementDrawn  the loose (or Chinese dead-wall) tile
 *   KongRobbed            a kong declared and robbed before it stood: who claimed it
 *   FishingDeclared       the fish is shown; the wait is the fisher's alone
 *   FishingWithdrawn      the fish comes down: a throw left the hand waiting on nothing
 *   BouquetDecided        a Bouquet's player collects the bonus or keeps the doubles
 *   WinDeclared           mah jong, self-drawn or on the discard
 *   HandScored            the winning pattern and its points
 *   Payments              ledger entries; each names both sides and a reason
 *   DrawnHand             wall exhausted
 *   NextDeal              the next hand's dealer and hand number
 *   RiichiDeclared        Riichi: a seat declares riichi with its discard (J-040)
 *   RiichiStands          Riichi: the riichi discard stood; the deposit is paid
 *   DoraRevealed          Riichi: a dora indicator is turned face up (J-014, J-032)
 *   TenpaiShown           Riichi: at an exhaustive draw a seat shows a ready hand, or not (J-081)
 */

import type { MeldKind } from "../hand.ts";
import type { ScoreItem, Tier } from "./result-types.ts";
import type { BouquetDecision, ClaimKind } from "./actions.ts";
import type { BouquetKind, LedgerEntry, Seat } from "./state.ts";

export interface EventBase {
  readonly seq: number;
}

export interface DealtEvent extends EventBase {
  readonly type: "Dealt";
  readonly seat: Seat;
  readonly count: number;
}

export interface DrewEvent extends EventBase {
  readonly type: "Drew";
  readonly seat: Seat;
  readonly tile: string;
  /** Front = ordinary draw; back = replacement (p. 34 loose tiles). */
  readonly end: "front" | "loose";
  readonly replacement: boolean;
}

export interface FlowerReplacedEvent extends EventBase {
  readonly type: "FlowerReplaced";
  readonly seat: Seat;
  /** The flower or season just turned over. */
  readonly tile: string;
  /** The loose tile drawn to replace it. */
  readonly replacement: string;
}

export interface DiscardedEvent extends EventBase {
  readonly type: "Discarded";
  readonly seat: Seat;
  readonly tile: string;
}

export interface PromotedEvent extends EventBase {
  readonly type: "Promoted";
  readonly seat: Seat;
  readonly from: Seat;
  readonly kind: ClaimKind;
}

export interface ClaimedEvent extends EventBase {
  readonly type: "Claimed";
  readonly seat: Seat;
  readonly from: Seat;
  readonly kind: MeldKind;
  readonly tiles: readonly string[];
}

export interface KongDeclaredEvent extends EventBase {
  readonly type: "KongDeclared";
  readonly seat: Seat;
  readonly kind: "concealed" | "added";
  readonly tile: string;
}

/**
 * A kong was declared and robbed: it never stands, so no `KongDeclared`
 * follows. `seat` declared it; `by` are the seats that claimed the win on its
 * tile, in turn order after `seat` (the style then says who wins:
 * `WinDeclared` with `robbedKong`, or a drawn hand). Emitted once every seat
 * asked has answered, before the win, so a replay from the log can declare
 * the kong again and claim it.
 */
export interface KongRobbedEvent extends EventBase {
  readonly type: "KongRobbed";
  readonly seat: Seat;
  readonly kind: "concealed" | "added";
  readonly tile: string;
  readonly by: readonly Seat[];
}

export interface KongReplacementDrawnEvent extends EventBase {
  readonly type: "KongReplacementDrawn";
  readonly seat: Seat;
  readonly tile: string;
}

export interface FishingDeclaredEvent extends EventBase {
  readonly type: "FishingDeclared";
  readonly seat: Seat;
  readonly wait: readonly string[];
  readonly tier: Tier;
}

export interface FishingWithdrawnEvent extends EventBase {
  readonly type: "FishingWithdrawn";
  readonly seat: Seat;
}

export interface BouquetDecidedEvent extends EventBase {
  readonly type: "BouquetDecided";
  readonly seat: Seat;
  readonly bouquet: BouquetKind;
  readonly choice: BouquetDecision;
}

export interface WinDeclaredEvent extends EventBase {
  readonly type: "WinDeclared";
  readonly seat: Seat;
  /** Discarder, or null for a self-drawn win. */
  readonly from: Seat | null;
  readonly selfDrawn: boolean;
  readonly tile: string;
  readonly patternId: string;
  /** The Western tier; null in a style that scores otherwise (`HandResult.details`). */
  readonly tier: Tier | null;
  readonly points: number | null;
  /** What `points` counts when `tier` is null: "tai" when absent (Singapore), "han" (Riichi). */
  readonly unit?: string;
  /** The win robbed `from`'s kong of `tile` (after a `KongRobbed`); absent otherwise. */
  readonly robbedKong?: true;
}

export interface HandScoredEvent extends EventBase {
  readonly type: "HandScored";
  readonly seat: Seat;
  readonly patternId: string;
  readonly patternName: string;
  /** The Western tier; null in a style that scores otherwise. */
  readonly tier: Tier | null;
  /** Highest matching tier only; null for a Calculate hand. */
  readonly points: number | null;
  /** What `points` counts when `tier` is null: "tai" when absent (Singapore), "han" (Riichi). */
  readonly unit?: string;
  /** Calculated hand: ground, doubles, raw total and the limit used. */
  readonly ground?: number | null;
  readonly doubles?: number | null;
  readonly raw?: number | null;
  readonly items?: readonly ScoreItem[] | null;
  readonly limit?: number;
  readonly matches: readonly string[];
}

export interface PaymentsEvent extends EventBase {
  readonly type: "Payments";
  readonly entries: readonly LedgerEntry[];
}

export interface GoulashExchangedEvent extends EventBase {
  readonly type: "GoulashExchanged";
  readonly stage: 0 | 1 | 2;
  readonly a: { readonly seat: Seat; readonly tiles: readonly string[] };
  readonly b: { readonly seat: Seat; readonly tiles: readonly string[] };
}

export interface ReshuffledEvent extends EventBase {
  readonly type: "Reshuffled";
  readonly seat: Seat;
  readonly hand: number;
}

export interface DrawnHandEvent extends EventBase {
  readonly type: "DrawnHand";
  readonly reason: string;
  /** The dealer keeps the deal after a drawn hand (p. 34). */
  readonly dealer: Seat;
  /** The seat whose declaration ended the hand (Riichi's nine terminals, J-070). */
  readonly declaredBy?: Seat;
}

export interface NextDealEvent extends EventBase {
  readonly type: "NextDeal";
  readonly dealer: Seat;
  readonly hand: number;
  /** Present when a house rule changed with this deal: the new list. */
  readonly excludedHands?: readonly string[];
}

export interface RiichiDeclaredEvent extends EventBase {
  readonly type: "RiichiDeclared";
  readonly seat: Seat;
  /** The discard turned sideways. */
  readonly tile: string;
  /** Declared with the seat's very first discard and no call before (J-045). */
  readonly double: boolean;
}

export interface RiichiStandsEvent extends EventBase {
  readonly type: "RiichiStands";
  readonly seat: Seat;
  /** The deposit put on the table. */
  readonly deposit: number;
}

export interface DoraRevealedEvent extends EventBase {
  readonly type: "DoraRevealed";
  /** The indicator turned face up; the dora is the tile after it. */
  readonly indicator: string;
  /** 0 for the first indicator, then one per quad. */
  readonly index: number;
}

export interface TenpaiShownEvent extends EventBase {
  readonly type: "TenpaiShown";
  readonly seat: Seat;
  /** True when the seat shows a ready hand (its tiles are then public). */
  readonly tenpai: boolean;
  /** The hand shown; empty when the seat is not ready or keeps it hidden. */
  readonly hand: readonly string[];
  /** The seat was asked and chose (a ready seat not in riichi); absent when the table knew. */
  readonly asked?: true;
}

export type Event =
  | DealtEvent
  | DrewEvent
  | FlowerReplacedEvent
  | DiscardedEvent
  | PromotedEvent
  | ClaimedEvent
  | KongDeclaredEvent
  | KongReplacementDrawnEvent
  | KongRobbedEvent
  | FishingDeclaredEvent
  | FishingWithdrawnEvent
  | BouquetDecidedEvent
  | WinDeclaredEvent
  | HandScoredEvent
  | PaymentsEvent
  | GoulashExchangedEvent
  | ReshuffledEvent
  | DrawnHandEvent
  | NextDealEvent
  | RiichiDeclaredEvent
  | RiichiStandsEvent
  | DoraRevealedEvent
  | TenpaiShownEvent;

export type EventType = Event["type"];
