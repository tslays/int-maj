/** Fixed Singapore boards for tests: a real dealt state with chosen tiles. */

import "../../../../src/core/styles/index.ts";
import { newGame, type GameState, type MeldState, type Seat } from "../../../../src/core/game/index.ts";

export interface SeatSetup {
  readonly hand?: string;
  readonly melds?: readonly { kind: MeldState["kind"]; tiles: string; exposed?: boolean }[];
  readonly flowers?: string;
  readonly seasons?: string;
  readonly animals?: string;
  readonly discards?: string;
}

const split = (spec: string | undefined): string[] => (spec ?? "").trim().split(/\s+/).filter(Boolean);

/** A Singapore game, East dealing in the East round, with the seats set as given. */
export function board(
  seats: Partial<Record<Seat, SeatSetup>>,
  options: { readonly styleOptions?: Record<string, unknown>; readonly dealer?: Seat } = {},
): GameState {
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
  return state as GameState;
}
