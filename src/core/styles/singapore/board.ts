/**
 * A fixed Singapore board: a real dealt game with the seats' tiles, melds,
 * bonus tiles and discards set as given. The tests score hands on it, and
 * Practice (`src/table/practice-singapore.ts`) builds its questions on it, so
 * `scoreWin`, `waitsOf` and the settlement run unchanged on chosen tiles.
 * With `quiet` it has no draw in progress and no replacement history, so a
 * self-draw on it is a plain draw from the wall.
 */

import { newGame } from "../../kernel/game/deal.ts";
import type { GameState, MeldState, Seat } from "../../kernel/game/state.ts";
import type { Wind } from "../../kernel/tiles.ts";
import { emptyHand } from "./hand-state.ts";

export interface SeatSetup {
  readonly hand?: string;
  readonly melds?: readonly { kind: MeldState["kind"]; tiles: string; exposed?: boolean }[];
  readonly flowers?: string;
  readonly seasons?: string;
  readonly animals?: string;
  readonly discards?: string;
}

export interface BoardOptions {
  readonly styleOptions?: Record<string, unknown>;
  readonly dealer?: Seat;
  readonly prevailingWind?: Wind;
  /** No draw in progress and no replacement history (Practice): a self-draw is a plain draw. */
  readonly quiet?: boolean;
}

const split = (spec: string | undefined): string[] => (spec ?? "").trim().split(/\s+/).filter(Boolean);

/** A Singapore game, East dealing in the East round unless told otherwise, with the seats set as given. */
export function board(seats: Partial<Record<Seat, SeatSetup>>, options: BoardOptions = {}): GameState {
  const start = newGame("sg-board", {
    style: "singapore",
    dealer: options.dealer ?? "E",
    ...(options.styleOptions === undefined ? {} : { styleOptions: options.styleOptions }),
  }).state;
  const state = JSON.parse(JSON.stringify(start)) as { -readonly [K in keyof GameState]: GameState[K] };
  state.players = state.players.map((player) => {
    const setup = seats[player.seat];
    if (setup === undefined) return { ...player, flowers: [], seasons: [], discards: [], animals: undefined };
    return {
      seat: player.seat,
      hand: split(setup.hand),
      melds: (setup.melds ?? []).map((meld) => ({ kind: meld.kind, tiles: split(meld.tiles), exposed: meld.exposed ?? true })),
      flowers: split(setup.flowers),
      seasons: split(setup.seasons),
      ...(setup.animals === undefined ? {} : { animals: split(setup.animals) }),
      discards: split(setup.discards),
    };
  }) as GameState["players"];
  state.ledger = [];
  if (options.prevailingWind !== undefined) state.prevailingWind = options.prevailingWind;
  if (options.quiet === true) {
    state.styleHand = { ...emptyHand() } as unknown as GameState["styleHand"];
    state.lastDraw = null;
  }
  return state as GameState;
}
