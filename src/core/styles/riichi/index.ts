/**
 * The Riichi style: int-maj's own Riichi Common Consensus Rules
 * (rules/riichi/RULES.md in tslays/int-maj-rules, J-001-J-140, house rules
 * H-1-H-18 chosen through a preset in `styleOptions`, `options.ts`).
 *
 *   - 136 tiles, red fives in Casual (J-001, J-003, H-1); four players
 *   - the dead wall of 14 tiles, dora, kan dora and ura dora (J-014, J-060)
 *   - riichi, ippatsu, furiten, kuikae, at most four quads (Part I)
 *   - yaku and yakuman as data (`yaku.ts`), fu and the payment table
 *     (`score.ts`), the reading that pays most (J-056)
 *   - honba, riichi deposits, several rons (`severalWins`), exhaustive and
 *     abortive draws, nagashi mangan, liability (`settle.ts`)
 *   - a game of East and South (or East only), the extension round, tobi and
 *     agari yame (`endsGame`), oka and uma at the end (J-091)
 *   - players start at 25,000 (30,000 in Tournament): `GameState.scores`;
 *     the deposits lie in `GameState.pot`; the honba in `styleGame`
 *
 * Not modelled: the fouls of a real table (J-140): the app allows none.
 * Riichi is in `STYLES` and not in `PLAYABLE_STYLES` until its table is
 * built (Phase F of the Riichi plan).
 */

import type { Style } from "../../kernel/style.ts";
import { checkStackedDeal } from "../../kernel/game/stack.ts";
import { SEATS, playerOf, type GameState, type Seat } from "../../kernel/game/state.ts";
import { checkRiichiOptions, resolveRules, rulesOf, type RiichiOptions } from "./options.ts";
import { emptyHand, gameOf, handOf } from "./hand-state.ts";
import { RIICHI_DEAD_WALL, riichiTileSet } from "./tiles.ts";
import { chooseRiichiAction } from "./bot.ts";
import { readyOf } from "./ready.ts";
import { riichiHints } from "./hints.ts";
import {
  afterDeal,
  afterDiscard,
  applyExtra,
  claimOptions,
  completesAsChow,
  discardStands,
  extraActions,
  indicatorsNow,
  furitenReasons,
  isWinningHand,
  mayDiscard,
  mayKong,
  onClaimed,
  onKong,
  onPass,
  robsConcealedKong,
  waitsOf,
  winsOnDiscard,
} from "./play.ts";
import { beforeNextDeal, endsGame, finishDrawn, finishWin, isAllLast, severalWins } from "./settle.ts";

/** The seat's own furiten between turns: the flag, and why (`furitenWhy`: the discards that are waits, a passed tile, after riichi). */
function furitenFacts(state: GameState, seat: Seat): Record<string, unknown> {
  const why = playerOf(state, seat).hand.length % 3 === 1 ? furitenReasons(state, seat) : null;
  return why === null ? { furiten: false } : { furiten: true, furitenWhy: { ...why } };
}

/** What a seat sees of the Riichi table: public facts, and its own furiten. */
function tableFor(state: GameState, seat: Seat): Record<string, unknown> {
  const hand = handOf(state);
  return {
    honba: gameOf(state).honba,
    // Public: the order ties go by, and whether this hand may end the game (the bots play for place then).
    firstDealer: state.roundDealer ?? "E",
    allLast: isAllLast(state),
    doraIndicators: indicatorsNow(state),
    riichi: Object.fromEntries(Object.entries(hand.riichi).map(([who, entry]) => [who, { ...entry }])),
    ...(hand.pending === null ? {} : { declaring: hand.pending.seat }),
    ...furitenFacts(state, seat),
    ...(hand.asking === null ? {} : { asking: [...hand.asking] }),
  };
}

export const riichiStyle: Style = {
  id: "riichi",

  checkOptions(options) {
    checkRiichiOptions(options.styleOptions);
    checkStackedDeal(options.stack, riichiTileSet(resolveRules(options.styleOptions as RiichiOptions | undefined).redFives), options.dealer);
  },
  initialState(options) {
    const start = resolveRules(options.styleOptions as RiichiOptions | undefined).startPoints;
    return { scores: Object.fromEntries(SEATS.map((seat) => [seat, start])), styleGame: { honba: 0 } };
  },
  configureGame() {},
  tileSet: (draft) => riichiTileSet(rulesOf(draft as GameState).redFives),
  reservedTiles: () => RIICHI_DEAD_WALL,
  resetHand(draft) {
    draft.styleHand = { ...emptyHand() } as unknown as typeof draft.styleHand;
  },
  afterDeal,
  beforeNextDeal,

  onBonusExposed() {},
  onKong,
  onClaimed,
  onPass,
  discardStands,

  claimOptions,
  completesAsChow,
  mayDiscard,
  mayKong,
  winsOnDiscard,
  robsConcealedKong,
  isWinningHand,
  waitsOf,
  readyOf,
  severalWins,

  finishWin,
  finishDrawn,
  endsGame,

  afterDiscard,
  extraActions,
  applyExtra,
  viewExtras: (state, seat) => ({
    fishingDrawOnly: [],
    goulash: null,
    excludedHands: [],
    barredWin: null,
    bouquetDecision: null,
    table: tableFor(state, seat),
  }),

  bot: chooseRiichiAction,
  hints: riichiHints,
};
