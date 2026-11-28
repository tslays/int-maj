/**
 * The Western style: the game of *The Game of Mah Jong Illustrated* and its
 * *Companion* (rules/RULES.md). The kernel plays it through `westernStyle`;
 * every hook is a function this module already had before styles existed.
 *
 *   - the 144-tile set (136 at a tournament, without the bonus tiles)
 *   - claim precedence win > pung/kong > chow; a chow comes from the
 *     discarder's right or completes the hand
 *   - fishing is the announced state of needing one tile; it does not
 *     restrict claims and has no dead-wait rule
 *   - payments: all three losers pay the winner, East pays/receives double,
 *     rounded to 100; fishing is paid the same way (R69-R71, R76)
 *   - settlement levels: beginner winner only, intermediate winner plus
 *     fishing, advanced all hands with pairwise loser differences (R94)
 *   - a drawn hand repeats East once and makes the next hand a Goulash with
 *     three chosen three-tile exchanges (R100-R104)
 */

import { createTileSet, isBonus } from "../../kernel/tiles.ts";
import type { Style } from "../../kernel/style.ts";
import { DEFAULT_LIMIT } from "./score.ts";
import { claimOptions, completesAsChow, handIsComplete, waitsOf, winsOnDiscard } from "./game/hands.ts";
import { finishDrawn, finishWin } from "./game/settle.ts";
import { readyOf } from "./game/ready.ts";
import { afterDiscard, applyExtra, extraActions, viewExtras } from "./game/extras.ts";
import { chooseAction } from "./game/bot.ts";

export const westernStyle: Style = {
  id: "western",

  checkOptions(options) {
    if (options.specialHands !== undefined && options.specialHands.length > 14) {
      throw new Error("at most fourteen special hands may be selected");
    }
  },

  initialState(options) {
    return {
      limit: options.tournament === true ? 1000 : (options.limit ?? DEFAULT_LIMIT),
      settlement: options.settlement ?? "intermediate",
      tournament: options.tournament === true,
      recentSpecialHands: [],
      goulash: options.goulash === true,
      goulashPool: options.goulashPool ?? 0,
      drawRepeatUsed: false,
    };
  },

  configureGame(draft, options) {
    if (options.specialHands !== undefined) draft.specialHands = [...options.specialHands];
    if (options.excludedHands !== undefined && options.excludedHands.length > 0) {
      draft.excludedHands = [...options.excludedHands];
    }
    if (options.goulashJokers !== undefined) draft.goulashJokers = options.goulashJokers;
  },

  tileSet(draft) {
    return draft.tournament === true ? createTileSet().filter((tile) => !isBonus(tile)) : createTileSet();
  },

  reservedTiles: () => 0,

  resetHand(draft) {
    draft.fishing = [];
    delete draft.fishOffered;
    delete draft.goulashLast;
  },

  afterDeal(draft) {
    if (draft.goulash === true) {
      draft.phase = "exchange";
      draft.turn = draft.dealer;
      draft.goulashStage = 0;
      draft.goulashPicks = {};
      draft.lastDraw = null;
    }
  },

  beforeNextDeal(draft, finished) {
    const result = finished.result!;
    // R-101: a drawn hand repeats East once.
    draft.drawRepeatUsed = result.kind === "drawn" && result.nextDealer === finished.dealer;
    draft.goulash = result.goulash === true;
  },

  // Western pays nothing during the hand: bonus tiles and kongs score at the end.
  onBonusExposed() {},
  onKong() {},
  onPass() {},
  onClaimed() {},

  claimOptions,
  completesAsChow,
  winsOnDiscard,
  // No Western hand robs a concealed kong (I p. 21: only an added kong is robbed).
  robsConcealedKong: () => false,
  isWinningHand: (state, seat, winningTile) => handIsComplete(state, seat, winningTile) !== null,
  waitsOf,
  readyOf,

  finishWin,
  finishDrawn,

  afterDiscard,
  extraActions,
  applyExtra,
  viewExtras,

  bot: chooseAction,
};
