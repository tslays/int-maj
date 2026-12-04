/**
 * Styles: a style is a whole family of mahjong rules with its own source
 * material. Today there is one, `western`: the game of *The Game of Mah Jong
 * Illustrated* and its *Companion* (rules/RULES.md). Later styles (Singapore,
 * Hong Kong, ...) get their own id here, their own rule documents and their
 * own module (docs/ENGINE.md, "Styles").
 *
 * "Style" is the word for this everywhere. "Variant" is not: the catalogue
 * already uses it for a hand's second scoring (`variantOf`) and for the
 * different chows a discard can complete.
 *
 * A game state without a `style` field is a Western game: every state saved
 * before styles existed reads that way.
 */

import type { Tile } from "./tiles.ts";
import type { Action } from "./game/actions.ts";
import type { BouquetRef, ClaimRecord, GameState, Seat } from "./game/state.ts";
import type { ApplyError, Draft, Emit } from "./game/draft.ts";
import type { Event } from "./game/events.ts";
import type { NewGameOptions } from "./game/deal.ts";
import type { BarredWinView, GameView } from "./game/view.ts";
import type { BotLevel } from "./game/bot-level.ts";
import type { ReadyView } from "./ready.ts";

export const STYLES = ["western", "singapore", "riichi"] as const;
export type StyleId = (typeof STYLES)[number];

export const DEFAULT_STYLE: StyleId = "western";

/**
 * The styles a player may choose (the API and rooms accept only these). A
 * style joins once its engine and its table are both ready. The app's and
 * the table's per-style maps are keyed by these (`PlayableStyleId`), so
 * adding a style here makes the compiler list every map that still needs
 * its entry. Riichi joined with its table (Phase F of the Riichi plan), a
 * closed alpha: its start card says so.
 */
export const PLAYABLE_STYLES = ["western", "singapore", "riichi"] as const satisfies readonly StyleId[];
export type PlayableStyleId = (typeof PLAYABLE_STYLES)[number];

export function isPlayableStyle(value: unknown): value is PlayableStyleId {
  return typeof value === "string" && (PLAYABLE_STYLES as readonly string[]).includes(value);
}

export function isStyleId(value: unknown): value is StyleId {
  return typeof value === "string" && (STYLES as readonly string[]).includes(value);
}

/** The style a game is played in; absent means Western. */
export function styleOf(state: { readonly style?: StyleId }): StyleId {
  return state.style ?? DEFAULT_STYLE;
}

// ---------------------------------------------------------------------------
// The style contract. The kernel (deal, draws, reducer, legality, view) knows
// the shared mechanics of a turn; everything a rule family decides it asks
// the game's style through these hooks. Hooks are only what every planned
// style needs (Western today, Singapore next: rules/singapore/RULES.md in
// tslays/int-maj-rules). A style's own mechanics, such as Western fishing and
// the Goulash, live in its module behind the "extras" hooks.
//
// The kernel never imports a style's code: `src/core/styles/index.ts`
// registers every style, and the public surfaces (`src/core/index.ts`,
// `src/core/game/index.ts`) import it. Any entry point that reaches the turn
// engine some other way imports `src/core/styles/index.ts` itself.
// ---------------------------------------------------------------------------

/** What a style adds to a seat's view; shaped like the Western fields until the types step. */
export interface StyleViewExtras {
  readonly fishingDrawOnly: readonly string[];
  readonly goulash: { readonly stage: 0 | 1 | 2; readonly partner: Seat } | null;
  readonly excludedHands: readonly string[];
  readonly barredWin: BarredWinView | null;
  /** The Bouquet decision the table is waiting on (public: the tiles are face up); null when none. */
  readonly bouquetDecision: BouquetRef | null;
  /**
   * The style's own facts of the table as this seat may see them (Riichi:
   * the dora indicators, who is in riichi, the honba); absent for a style
   * with none. It goes to the view as `styleTable`.
   */
  readonly table?: Readonly<Record<string, unknown>>;
}

export type KongKind = "concealed" | "added" | "claimed";

/**
 * One scoring target in a hint, for a style with its own hints (Singapore in tai, Riichi in han):
 * what the seat could build, what it would pay, and what is still missing. Only lines that reach the
 * table's minimum tai are offered: a hand that cannot be declared is no target.
 * Worked out from the seat's own view alone, so it never shows another
 * seat's concealed tiles.
 */
export interface HintTarget {
  /** The style's id for the line of play ("half-flush", "triplets", ...). */
  readonly id: string;
  /** The line's name as the style's index of hands spells it. */
  readonly name: string;
  /** The id of this line's entry in the style's index of all hands, or null when it has none. */
  readonly entry: string | null;
  /** Tai the hand would score as it stands, rounded; the cap for a limit hand. 0 for a style that counts in han. */
  readonly tai: number;
  /**
   * A style that counts in han (Riichi): the han the line is sure of as the
   * hand stands (its yaku, the value sets held, the dora kept), in place of
   * `tai`; 13 for a yakuman. Absent for a style that counts in tai.
   */
  readonly han?: number;
  /** A limit hand: it pays the cap by itself. */
  readonly limit: boolean;
  /** Tiles still to collect; 0 means the hand in front of you is already complete in this line. */
  readonly away: number;
  /** Tiles that would bring the line nearer, one key per kind, most plentiful first. */
  readonly need: readonly string[];
  /** Copies of each key in `need` the seat has not seen (in the wall or an opponent's hand). */
  readonly unseen: Readonly<Record<string, number>>;
  /** The chance (0..1) of completing the line before the wall runs out, playing only for it from here. */
  readonly chance: number;
}

/** How a style plays two or more wins claimed on one tile (`Style.severalWins`). */
export interface SeveralWins {
  /**
   * The seats that win, given every seat that claimed the win on `tile`, in
   * turn order after `from` (the discarder, or the seat whose kong is
   * robbed): all of them (double ron), only the first (head bump), or
   * `{ drawn }` to end the hand drawn for that reason (three rons abort,
   * sanchahou), which `finishDrawn` then settles.
   */
  winners(state: GameState, from: Seat, tile: string, claimants: readonly Seat[]): readonly Seat[] | { readonly drawn: string };
  /**
   * Score and pay a win shared by two or more seats, in turn order after
   * `from`; each winner already holds the tile. Sets `result` (with
   * `winners` and `nextDealer`). A single winner goes to `finishWin`.
   */
  finish(
    draft: Draft,
    winners: readonly Seat[],
    from: Seat,
    tile: string,
    emit: Emit,
    robbedKong: boolean,
  ): ApplyError | null;
}

export interface Style {
  readonly id: StyleId;

  // Setup -------------------------------------------------------------------
  /** Refuses options the style cannot play (throws). */
  checkOptions(options: NewGameOptions): void;
  /** The style's own fields of a new game's state, in their stored order. */
  initialState(options: NewGameOptions): Record<string, unknown>;
  /** Fields set after the shared ones of a new game (house rules and the like). */
  configureGame(draft: Draft, options: NewGameOptions): void;
  /** Every tile the wall is built from, before shuffling. */
  tileSet(draft: Draft): Tile[];
  /**
   * Tiles at the end of the wall that are never drawn: the hand is drawn once
   * only these are left (Western 0; Singapore 15, S-017).
   */
  reservedTiles(state: GameState): number;
  /** Clear the style's per-hand fields before a deal. */
  resetHand(draft: Draft): void;
  /** After the deal and the opening bonus replacements. */
  afterDeal(draft: Draft, events: Event[], emit: Emit): void;
  /** Carry the finished hand into the next deal (before it is dealt). */
  beforeNextDeal(draft: Draft, finished: GameState): void;

  // Bonus tiles and kongs ---------------------------------------------------
  /** A bonus tile was set out; `dealt` when it came in the opening deal. */
  onBonusExposed(draft: Draft, seat: Seat, tile: string, dealt: boolean, emit: Emit): void;
  /** A kong was made (after the rob window, before its replacement draw). */
  onKong(draft: Draft, seat: Seat, tile: string, kind: KongKind, from: Seat | null, emit: Emit): void;
  /**
   * True when `seat` may kong `tile` although no tile is left to replace it
   * (Singapore's H-8 option, S-131). Such a kong is paid by `onKong` as usual,
   * takes no replacement, and ends the hand drawn unless a player robs it.
   * Absent: a kong always needs a replacement tile (Western).
   */
  kongWithoutReplacement?(state: GameState, seat: Seat, tile: string): boolean;

  /**
   * `seat` claimed `from`'s discard for a set (not a win), after the set is
   * on its rack. A hook may end the hand (`draft.phase = "finished"`) only
   * from `onBonusExposed`.
   */
  onClaimed(draft: Draft, seat: Seat, claim: ClaimRecord, from: Seat, tile: string, emit: Emit): void;
  /** `seat` let a discard (or a kong to rob) pass that it could have claimed. */
  onPass(draft: Draft, seat: Seat, tile: string, emit: Emit): void;
  /**
   * The discard `tile` of `discarder` stood: nobody won on it. It was left
   * (`claimedBy` null), or claimed for a set (after `onClaimed`). Called
   * before the next turn, so a style may end the hand here (Riichi: a riichi
   * is paid for once its discard stands, J-040; the abortive draws of four
   * winds, four riichi and four quads, J-080; a passed winning tile makes a
   * seat furiten, J-051). Absent: nothing happens.
   */
  discardStands?(draft: Draft, discarder: Seat, tile: string, claimedBy: Seat | null, emit: Emit): void;

  // Claims and winning ------------------------------------------------------
  /**
   * Overrides the shared precedence of a claim (win 3, pung/kong 2, chow 1;
   * then the nearest seat after the discarder). Undefined keeps it.
   */
  claimRank?(state: GameState, claim: ClaimRecord, discarder: Seat, tile: string): number | undefined;
  /** Every claim `seat` may make on `tile`, in one deterministic order. */
  claimOptions(state: GameState, seat: Seat, tile: string, discarder: Seat, source?: "discard" | "kong"): ClaimRecord[];
  /** True when claiming `chow` (holding `handKeys`, giving up `needed`) wins. */
  completesAsChow(
    state: GameState,
    seat: Seat,
    handKeys: readonly string[],
    chow: readonly string[],
    needed: readonly string[],
  ): boolean;
  /**
   * True when `seat` may throw `tile` now. Absent: any tile in hand. Riichi:
   * after riichi only the tile just drawn (J-042), and no swap-calling after
   * a call (kuikae, J-023). A style must leave the seat something to throw:
   * a call that would bar every tile in hand is not to be offered.
   */
  mayDiscard?(state: GameState, seat: Seat, tile: string): boolean;
  /**
   * True when `seat` may declare a concealed or added kong of `tile` now,
   * beyond what the wall and the turn allow. Absent: always (Riichi: after
   * riichi only a concealed kong that keeps the waits, J-043).
   */
  mayKong?(state: GameState, seat: Seat, tile: string, kind: "concealed" | "added"): boolean;
  /** True when `seat` may win on another player's `tile` (a discard or a robbed kong). */
  winsOnDiscard(state: GameState, seat: Seat, tile: string): boolean;
  /**
   * True when `seat` may rob a concealed kong of `tile` (it wins on it by a hand
   * the style lets rob one). An added kong is robbed by any `winsOnDiscard`; a
   * concealed kong opens the same rob window only when some seat says true here,
   * so a style with no such hand says false (Western). Singapore: a seat that
   * would complete Thirteen Wonders with the tile (S-042).
   */
  robsConcealedKong(state: GameState, seat: Seat, tile: string): boolean;
  /** True when the seat's 14 tiles, `winningTile` drawn last, are a win. */
  isWinningHand(state: GameState, seat: Seat, winningTile: string): boolean;
  /** Every tile that would complete the seat's 13 tiles. */
  waitsOf(state: GameState, seat: Seat): string[];
  /**
   * The waits panel for a seat holding 13 tiles: each tile that completes its
   * shape, its unseen copies, and what it wins off a discard and drawn; null
   * when the seat holds another count or nothing completes it. With
   * `throwing`, the seat holds 14 and the panel is the one that throw would
   * leave (the preview on a lifted tile). Only the seat's own tiles and what is
   * in sight to it go in (`ready.ts`).
   */
  readyOf(state: GameState, seat: Seat, throwing?: string): ReadyView | null;

  /**
   * Several seats may win on one discard or one robbed kong (Riichi J-055,
   * H-5). Absent: only the nearest seat after the discarder wins (Western,
   * Singapore), and the claim window closes once a win is claimed that no
   * seat still waiting could beat. Present: every seat that could win is
   * asked, and when two or more claim the win the style decides.
   */
  readonly severalWins?: SeveralWins;

  // Settlement and progression ---------------------------------------------
  /** Score and pay a win; sets `result` (including `nextDealer`). */
  finishWin(
    draft: Draft,
    seat: Seat,
    from: Seat | null,
    selfDrawn: boolean,
    winningTile: string,
    emit: Emit,
    robbedKong?: boolean,
  ): ApplyError | null;
  /** End the hand without a winner; sets `result` (including `nextDealer`). */
  finishDrawn(draft: Draft, reason: string, emit: Emit): void;
  /**
   * True when the game ends with this finished hand (asked only once it has a
   * result). Absent: after the North round (R-032). Riichi: after the South
   * round or East only, a seat below zero, the leading dealer stopping at
   * all last, the extension round (J-010, J-090). The round wind advances as
   * ever (`endsRound`), so a style can read it and `scoresNow`.
   */
  endsGame?(state: GameState): boolean;

  // Extras: the style's own actions and phases ------------------------------
  /** After a discard: true when the style took the turn (no claim window yet). */
  afterDiscard(draft: Draft, seat: Seat, events: Event[], emit: Emit): boolean;
  /** Actions of the style's own, appended to the shared ones for this phase. */
  extraActions(state: GameState, seat: Seat): Action[];
  /**
   * A decision that must be answered before anything else is played (Western:
   * the choice on a Bouquet just formed). While one is waiting, this is all
   * `seat` may do: its actions for the seat that must answer, an empty list
   * for every other seat. Null when nothing is held. Absent: nothing ever is.
   */
  heldActions?(state: GameState, seat: Seat): Action[] | null;
  /** Apply a style action; undefined when the action is not the style's. */
  applyExtra(draft: Draft, action: Action, events: Event[], emit: Emit): ApplyError | null | undefined;
  /** The style's fields of a seat's view. */
  viewExtras(state: GameState, seat: Seat): StyleViewExtras;

  // Advisory ------------------------------------------------------------------
  /** The bot's choice for `seat`, from its own view only; null when it has no action. */
  bot(view: GameView, seat: Seat, level?: BotLevel): Action | null;
  /**
   * The scoring targets nearest to the seat, best first, from its own view
   * only (`limit` caps how many). Absent for a style whose hints are a
   * catalogue of named hands (Western: `closestHands`).
   */
  hints?(view: GameView, limit?: number): readonly HintTarget[];
}

const registry = new Map<StyleId, Style>();

/** Make a style playable. Called once per style by `src/core/styles/index.ts`. */
export function registerStyle(style: Style): void {
  registry.set(style.id, style);
}

/** The rules of style `id`. Throws if its module was never loaded. */
export function getStyle(id: StyleId): Style {
  const style = registry.get(id);
  if (style === undefined) {
    throw new Error(
      `style "${id}" is not registered: import src/core/styles/index.ts (or src/core/game/index.ts) before playing`,
    );
  }
  return style;
}

/** The rules a game is played by. */
export function styleFor(state: { readonly style?: StyleId }): Style {
  return getStyle(styleOf(state));
}
