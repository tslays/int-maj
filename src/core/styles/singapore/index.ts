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
 *   - paying for all (包) on high-risk displays, on a tile that takes the exposed
 *     tai to the cap, and on fresh tiles (S-110-S-114)
 *   - eight flowers and Robbing the Eighth (S-035)
 *   - the Heavenly Hand, a win on the dealt tiles (S-090; `play.ts` offers it)
 *   - the last available tile: it can only win, or with the H-8 option be konged
 *     (paid, no replacement; the Style hook `kongWithoutReplacement`, S-131)
 *   - a Thirteen Wonders robbing a concealed kong (the Style hook
 *     `robsConcealedKong`, S-042): the kong is not paid, and the robbed player pays
 *     at the self-draw rate (S-102)
 *
 * Not modelled, and not a gap: the hidden eighth flower (S-036). It needs a
 * player to hold a bonus tile, but a bonus tile is always set out at once
 * (S-030), so no hand can reach it; only a house rule that let players hold
 * one would.
 */

import { animal, createTileSet } from "../../kernel/tiles.ts";
import type { Style } from "../../kernel/style.ts";
import { checkStackedDeal } from "../../kernel/game/stack.ts";
import { checkSingaporeOptions } from "./options.ts";
import { emptyHand } from "./hand-state.ts";
import { onBonusExposed, onKong } from "./payments.ts";
import { chooseSingaporeAction } from "./bot.ts";
import { singaporeHints } from "./hints.ts";
import { readyOf } from "./ready.ts";
import {
  afterDiscard,
  applyExtra,
  checkEightFlowers,
  claimOptions,
  claimRank,
  completesAsChow,
  extraActions,
  finishDrawn,
  finishWin,
  isWinningHand,
  kongWithoutReplacement,
  onClaimed,
  onPass,
  robsConcealedKong,
  waitsOf,
  winsOnDiscard,
} from "./play.ts";

/** The Singapore set: the 144 tiles and the four animals. */
const singaporeTiles = () => [...createTileSet(), animal(1), animal(2), animal(3), animal(4)];

/** S-017: the last 15 tiles are never drawn. */
export const SINGAPORE_RESERVED_TILES = 15;

export const singaporeStyle: Style = {
  id: "singapore",

  checkOptions(options) {
    checkSingaporeOptions(options.styleOptions);
    checkStackedDeal(options.stack, singaporeTiles(), options.dealer);
  },
  initialState: () => ({}),
  configureGame() {},
  tileSet: () => singaporeTiles(),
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
  kongWithoutReplacement,
  onPass,
  onClaimed,

  claimOptions,
  claimRank,
  completesAsChow,
  winsOnDiscard,
  robsConcealedKong,
  isWinningHand,
  waitsOf,
  readyOf,

  finishWin,
  finishDrawn,

  afterDiscard,
  extraActions,
  applyExtra,
  viewExtras: () => ({ fishingDrawOnly: [], goulash: null, excludedHands: [], barredWin: null, bouquetDecision: null }),

  bot: chooseSingaporeAction,
  hints: singaporeHints,
};
