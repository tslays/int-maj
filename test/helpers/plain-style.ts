/**
 * A plain test style for the kernel's own hooks (several wins, the pot, the
 * discard and kong limits, the game length, red fives), before any style that
 * uses them exists. It plays the bare shape: four sets and a pair win, a pung
 * or a kong may be claimed from anyone, no chows, and a win pays 1,000 from
 * the discarder (or from each other seat when drawn).
 *
 * `withStyle` registers it in place of Western for one test and puts Western
 * back afterwards, so `newGame` and the `fixture` helper deal with it.
 */

import "../../src/core/styles/index.ts";
import { registerStyle, type Style } from "../../src/core/kernel/style.ts";
import { westernStyle } from "../../src/core/styles/western/index.ts";
import { countsOf, shanten } from "../../src/core/kernel/game/bot-kit.ts";
import { countKind, tilesOfKind, type Draft } from "../../src/core/kernel/game/draft.ts";
import { SEATS, nextSeat, playerOf, type GameState, type HandResult, type Seat } from "../../src/core/kernel/game/state.ts";
import type { ClaimRecord } from "../../src/core/kernel/game/state.ts";

/** True when the seat's concealed tiles (with `extra`) and its sets make four sets and a pair. */
export function completes(state: GameState, seat: Seat, extra?: string): boolean {
  const player = playerOf(state, seat);
  const tiles = extra === undefined ? player.hand : [...player.hand, extra];
  return shanten(countsOf(tiles), 4 - player.melds.length) === -1;
}

function result(state: GameState, fields: Partial<HandResult>): Draft["result"] {
  return {
    kind: "win",
    winner: null,
    from: null,
    selfDrawn: false,
    patternId: null,
    patternName: null,
    tier: null,
    points: null,
    ground: null,
    doubles: null,
    raw: null,
    limit: 0,
    nextDealer: nextSeat(state.dealer),
    reason: "",
    ...fields,
  } as Draft["result"];
}

/** One win: 1,000 from the discarder, or from each other seat on a self-draw. */
function payWin(draft: Draft, seat: Seat, from: Seat | null): void {
  const payers = from === null ? SEATS.filter((other) => other !== seat) : [from];
  for (const payer of payers) draft.ledger.push({ from: payer, to: seat, points: 1000, reason: "win", kind: "win" });
}

export function plainStyle(overrides: Partial<Style> = {}): Style {
  const base: Style = {
    ...westernStyle,
    checkOptions: () => {},
    initialState: () => ({}),
    configureGame: () => {},
    reservedTiles: () => 0,
    resetHand: () => {},
    afterDeal: () => {},
    beforeNextDeal: () => {},
    onBonusExposed: () => {},
    onKong: () => {},
    onClaimed: () => {},
    onPass: () => {},
    claimRank: undefined,
    claimOptions(state, seat, tile, _discarder, source) {
      const options: ClaimRecord[] = [];
      if (completes(state, seat, tile)) options.push({ seat, kind: "mahjong", tiles: [tile] });
      if (source === "kong") return options;
      const hand = playerOf(state, seat).hand;
      if (countKind(hand, tile) >= 2) options.push({ seat, kind: "pung", tiles: [tile, ...tilesOfKind(hand, tile, 2)] });
      if (countKind(hand, tile) >= 3) options.push({ seat, kind: "kong", tiles: [tile, ...tilesOfKind(hand, tile, 3)] });
      return options;
    },
    completesAsChow: () => false,
    winsOnDiscard: (state, seat, tile) => completes(state, seat, tile),
    robsConcealedKong: () => false,
    isWinningHand: (state, seat) => completes(state, seat),
    waitsOf: () => [],
    readyOf: () => null,
    finishWin(draft, seat, from, selfDrawn, winningTile) {
      payWin(draft, seat, from);
      draft.phase = "finished";
      draft.result = result(draft as GameState, {
        winner: seat,
        from,
        selfDrawn,
        points: 1000,
        nextDealer: seat === draft.dealer ? draft.dealer : nextSeat(draft.dealer),
        reason: `won on ${winningTile}`,
      });
      return null;
    },
    finishDrawn(draft, reason) {
      draft.phase = "finished";
      draft.result = result(draft as GameState, { kind: "drawn", nextDealer: draft.dealer, reason });
    },
    afterDiscard: () => false,
    extraActions: () => [],
    heldActions: undefined,
    applyExtra: () => undefined,
    viewExtras: () => ({ fishingDrawOnly: [], goulash: null, excludedHands: [], barredWin: null, bouquetDecision: null }),
    bot: () => null,
    hints: undefined,
  };
  return { ...base, ...overrides };
}

/** The `severalWins` of a style where everyone who claims the win wins, recording the robbed kong. */
export const allWin: NonNullable<Style["severalWins"]> = {
  winners: (_state, _from, _tile, claimants) => claimants,
  finish(draft, winners, from, tile, _emit, robbedKong) {
    for (const seat of winners) payWin(draft, seat, from);
    draft.phase = "finished";
    draft.result = result(draft as GameState, {
      winner: winners[0]!,
      winners: [...winners],
      from,
      points: 1000,
      reason: `${winners.length} won on ${tile}${robbedKong ? ", robbing the kong" : ""}`,
    });
    return null;
  },
};

/** Run `body` with `style` registered in Western's place, then put Western back. */
export function withStyle<T>(style: Style, body: () => T): T {
  registerStyle(style);
  try {
    return body();
  } finally {
    registerStyle(westernStyle);
  }
}
