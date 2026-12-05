/**
 * A fixed Riichi board: a real dealt game with the seats' tiles, melds and
 * ponds set as given, who is in riichi, the deposits and honba, and the next
 * tiles of the wall. The tests play rules on it, and Practice
 * (`src/table/practice-riichi.ts`) builds its questions on it, so furiten,
 * the scoring and the settlement run unchanged on chosen tiles. The tile
 * census is not kept: a question of one rule needs only the tiles it names.
 */

import { newGame } from "../../kernel/game/deal.ts";
import type { GameState, MeldState, Seat } from "../../kernel/game/state.ts";
import type { RiichiOptions } from "./options.ts";

const split = (spec: string): string[] => spec.trim().split(/\s+/).filter(Boolean);

export interface MeldSpec {
  readonly kind: MeldState["kind"];
  readonly tiles: string;
  /** Called from another player; false for a closed quad. Default true. */
  readonly exposed?: boolean;
  /** Whom the set was called from (the table lays the called tile on that side); `called` is the tile, default the first. */
  readonly from?: Seat;
  readonly called?: string;
  /** An added kan: the fourth tile put on the pung. */
  readonly added?: string;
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
 * the next tiles of the wall.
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
      melds: (seat?.melds ?? []).map((meld) => {
        const tiles = split(meld.tiles);
        return {
          kind: meld.kind,
          tiles,
          exposed: meld.exposed ?? true,
          ...(meld.from === undefined ? {} : { from: meld.from, called: meld.called ?? tiles[0]! }),
          ...(meld.added === undefined ? {} : { added: meld.added }),
        };
      }),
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
