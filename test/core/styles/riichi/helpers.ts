/**
 * Riichi test helpers: score a hand from text (`scoreText`), and deal a
 * Riichi game with chosen tiles (`deal`), on the real turn engine.
 */

import "../../../../src/core/styles/index.ts";
import { apply, isApplyError, newGame, type Action, type GameState, type Seat } from "../../../../src/core/game/index.ts";
import type { MeldState } from "../../../../src/core/kernel/game/state.ts";
import { resolveRules, type RiichiOptions } from "../../../../src/core/styles/riichi/options.ts";
import { scoreHand, type RiichiScore } from "../../../../src/core/styles/riichi/score.ts";
import type { WinSituation } from "../../../../src/core/styles/riichi/yaku.ts";
import { windIndex } from "../../../../src/core/styles/riichi/tiles.ts";

export const split = (spec: string): string[] => spec.trim().split(/\s+/).filter(Boolean);

export interface MeldSpec {
  readonly kind: MeldState["kind"];
  readonly tiles: string;
  /** Called from another player; false for a closed quad. Default true. */
  readonly exposed?: boolean;
}

export interface ScoreSpec {
  readonly melds?: readonly MeldSpec[];
  /** The winning tile; default the last tile of the concealed text. */
  readonly win?: string;
  readonly tsumo?: boolean;
  readonly dealer?: boolean;
  readonly seat?: "E" | "S" | "W" | "N";
  readonly round?: "E" | "S" | "W" | "N";
  readonly dora?: string;
  readonly ura?: string;
  readonly options?: RiichiOptions;
  readonly situation?: Partial<WinSituation>;
}

/** The score of the concealed tiles (the winning tile among them) as the spec wins them. */
export function scoreText(concealed: string, spec: ScoreSpec = {}): RiichiScore | null {
  const tiles = split(concealed);
  const situation: WinSituation = {
    selfDrawn: spec.tsumo ?? false,
    riichi: 0,
    ippatsu: false,
    chankan: false,
    rinshan: false,
    haitei: false,
    houtei: false,
    tenhou: false,
    chiihou: false,
    renhou: false,
    seatWind: windIndex(spec.seat ?? (spec.dealer === true ? "E" : "S")),
    roundWind: windIndex(spec.round ?? "E"),
    ...spec.situation,
  };
  return scoreHand({
    concealed: tiles,
    melds: (spec.melds ?? []).map((meld) => ({ kind: meld.kind, tiles: split(meld.tiles), exposed: meld.exposed ?? true })),
    winningTile: spec.win ?? tiles[tiles.length - 1]!,
    situation,
    dealer: spec.dealer ?? false,
    doraIndicators: split(spec.dora ?? ""),
    uraIndicators: split(spec.ura ?? ""),
    rules: resolveRules(spec.options),
  });
}

/** The ids of the yaku (or yakuman) a hand scores; null when it is no win. */
export function yakuIds(concealed: string, spec: ScoreSpec = {}): string[] | null {
  const score = scoreText(concealed, spec);
  return score === null ? null : score.yaku.map((yaku) => yaku.id);
}

export interface DealSpec {
  readonly hands?: Partial<Record<Seat, string>>;
  readonly draws?: string;
  readonly loose?: string;
  readonly options?: RiichiOptions;
  readonly dealer?: Seat;
  readonly seed?: string;
}

/** A Riichi game whose first hand is dealt as the spec says (a stacked deal), East dealing. */
export function deal(spec: DealSpec = {}): GameState {
  return newGame(spec.seed ?? "riichi-test", {
    style: "riichi",
    dealer: spec.dealer ?? "E",
    ...(spec.options === undefined ? {} : { styleOptions: spec.options as Record<string, unknown> }),
    stack: {
      hands: Object.fromEntries(Object.entries(spec.hands ?? {}).map(([seat, text]) => [seat, split(text!)])),
      draws: split(spec.draws ?? ""),
      loose: split(spec.loose ?? ""),
    },
  }).state;
}

/** Apply actions in order; throws on the first one the engine refuses. */
export function play(state: GameState, ...actions: Action[]): GameState {
  let current = state;
  for (const action of actions) {
    const result = apply(current, action);
    if (isApplyError(result)) throw new Error(`${JSON.stringify(action)}: ${result.error}`);
    current = result.state;
  }
  return current;
}

export interface BoardSeat {
  readonly hand?: string;
  readonly melds?: readonly MeldSpec[];
  /** The seat's discards so far, oldest first (none called). */
  readonly pond?: string;
}

export interface BoardSpec {
  readonly seats: Partial<Record<Seat, BoardSeat>>;
  readonly options?: RiichiOptions;
  readonly dealer?: Seat;
  /** Whose turn it is to discard (default the dealer). */
  readonly turn?: Seat;
  /** The tile the turn seat has just drawn (it is in its hand). */
  readonly drawn?: string;
  /** The live wall's next tiles, in the order they are drawn. */
  readonly draws?: string;
  /** Tiles left in the live wall (default as dealt). */
  readonly left?: number;
  readonly riichi?: readonly Seat[];
  readonly pot?: number;
  readonly honba?: number;
  readonly scores?: Partial<Record<Seat, number>>;
  readonly prevailingWind?: "E" | "S" | "W" | "N";
  /** The game's first dealer (default the dealer). */
  readonly firstDealer?: Seat;
}

/**
 * A Riichi table set as the spec says, on a real dealt game: the seats'
 * tiles, melds and discards, who is in riichi, the deposits and honba, and
 * the next tiles of the wall. The tile census is not kept: a test of one
 * rule needs only the tiles it names.
 */
export function board(spec: BoardSpec): GameState {
  const dealer = spec.dealer ?? "E";
  const start = newGame("riichi-board", {
    style: "riichi",
    dealer,
    ...(spec.options === undefined ? {} : { styleOptions: spec.options as Record<string, unknown> }),
  }).state;
  const state = structuredClone(start) as { -readonly [K in keyof GameState]: GameState[K] } & Record<string, unknown>;
  const ponds: Record<string, { tile: string }[]> = { E: [], S: [], W: [], N: [] };
  state.players = state.players.map((player) => {
    const seat = spec.seats[player.seat];
    const pond = split(seat?.pond ?? "");
    ponds[player.seat] = pond.map((tile) => ({ tile }));
    return {
      ...player,
      hand: split(seat?.hand ?? ""),
      melds: (seat?.melds ?? []).map((meld) => ({ kind: meld.kind, tiles: split(meld.tiles), exposed: meld.exposed ?? true })),
      discards: pond,
    };
  }) as GameState["players"];
  const turn = spec.turn ?? dealer;
  state.turn = turn;
  state.phase = "discard";
  state.lastDraw = spec.drawn === undefined ? null : { seat: turn, tile: spec.drawn, end: "front" };
  const wall = { ...state.wall, tiles: [...state.wall.tiles] };
  if (spec.left !== undefined) wall.front = wall.back + wall.loose.length + 1 - 14 - spec.left;
  split(spec.draws ?? "").forEach((tile, at) => (wall.tiles[wall.front + at] = tile));
  state.wall = wall;
  const riichi = Object.fromEntries((spec.riichi ?? []).map((seat) => [seat, { double: false, sideways: 0 }]));
  const calls = Object.values(spec.seats).some((seat) => (seat?.melds ?? []).some((meld) => meld.exposed !== false)) ? 1 : 0;
  state.styleHand = { ...(state.styleHand ?? {}), pond: ponds, riichi, calls } as GameState["styleHand"];
  if (spec.pot !== undefined) state.pot = spec.pot;
  if (spec.honba !== undefined) state.styleGame = { honba: spec.honba };
  if (spec.scores !== undefined) state.scores = { ...state.scores!, ...spec.scores };
  if (spec.prevailingWind !== undefined) state.prevailingWind = spec.prevailingWind;
  if (spec.firstDealer !== undefined) state.roundDealer = spec.firstDealer;
  return state as GameState;
}
