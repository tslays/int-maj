/**
 * The Singapore style: int-maj's own consensus ruleset
 * (rules/singapore/RULES.md in tslays/int-maj-rules, S-001-S-144, house rules
 * H-1-H-9 in `styleOptions`).
 *
 *   - 148 tiles: the 144 of the Western set and four animals (S-001-S-006)
 *   - the last 15 tiles are never drawn (S-017)
 *   - bites, flower sets and kongs are paid at once (S-031-S-041)
 *   - tai, a minimum of 1 (H-1: 2) and a cap of 5 (H-2: 10); payment doubles with each tai
 *     (Part II)
 *
 *   - paying for all (包) on high-risk displays and fresh tiles (S-110-S-114)
 *   - eight flowers and Robbing the Eighth (S-035)
 *
 * Not yet modelled: the paying-for-all cases measured in exposed tai, the
 * hidden eighth flower (S-036, which needs a held bonus tile), a Thirteen
 * Wonders robbing a concealed kong (S-042), the Heavenly Hand (S-090), and
 * kongs on the last tile (the H-8 option).
 */

import { animal, createTileSet } from "../../kernel/tiles.ts";
import type { Style } from "../../kernel/style.ts";
import { checkSingaporeOptions } from "./options.ts";
import { emptyHand } from "./hand-state.ts";
import { onBonusExposed, onKong } from "./payments.ts";
import { chooseSingaporeAction } from "./bot.ts";
import {
  afterDiscard,
  checkEightFlowers,
  claimOptions,
  claimRank,
  completesAsChow,
  finishDrawn,
  finishWin,
  isWinningHand,
  onClaimed,
  onPass,
  waitsOf,
  winsOnDiscard,
} from "./play.ts";

/** S-017: the last 15 tiles are never drawn. */
export const SINGAPORE_RESERVED_TILES = 15;

export const singaporeStyle: Style = {
  id: "singapore",

  checkOptions(options) {
    checkSingaporeOptions(options.styleOptions);
  },
  initialState: () => ({}),
  configureGame() {},
  tileSet: () => [...createTileSet(), animal(1), animal(2), animal(3), animal(4)],
  reservedTiles: () => SINGAPORE_RESERVED_TILES,
  resetHand(draft) {
    draft.styleHand = { ...emptyHand() } as unknown as typeof draft.styleHand;
  },
  afterDeal() {},
  beforeNextDeal() {},

  onBonusExposed(draft, seat, tile, dealt, emit) {
    onBonusExposed(draft, seat, tile, dealt, emit);
    checkEightFlowers(draft, seat, tile, emit);
  },
  onKong,
  onPass,
  onClaimed,

  claimOptions,
  claimRank,
  completesAsChow,
  winsOnDiscard,
  isWinningHand,
  waitsOf,

  finishWin,
  finishDrawn,

  afterDiscard,
  extraActions: () => [],
  applyExtra: () => undefined,
  viewExtras: () => ({ fishingDrawOnly: [], goulash: null, excludedHands: [], winNeedsFish: false }),

  bot: chooseSingaporeAction,
};
