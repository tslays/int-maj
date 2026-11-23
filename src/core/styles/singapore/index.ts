/**
 * The Singapore style: int-maj's own consensus ruleset
 * (rules/singapore/RULES.md in tslays/int-maj-rules, S-001-S-144, house rules
 * H-1-H-6 in `styleOptions`).
 *
 *   - 148 tiles: the 144 of the Western set and four animals (S-001-S-006)
 *   - the last 15 tiles are never drawn (S-017)
 *   - bites, flower sets and kongs are paid at once (S-031-S-041)
 *   - tai, a minimum of 1 and a cap of 5; payment doubles with each tai
 *     (Part II)
 *
 * Not yet modelled: paying for all (包, S-110-S-114) and the fresh-tile rules,
 * eight flowers (S-035, S-036), a Thirteen Wonders robbing a concealed kong
 * (S-042), the Heavenly Hand (S-090), and kongs on the last tile (H-6 option).
 */

import { animal, createTileSet } from "../../kernel/tiles.ts";
import type { Style } from "../../kernel/style.ts";
import { checkSingaporeOptions } from "./options.ts";
import { emptyHand } from "./hand-state.ts";
import { onBonusExposed, onKong } from "./payments.ts";
import {
  afterDiscard,
  claimOptions,
  claimRank,
  completesAsChow,
  finishDrawn,
  finishWin,
  isWinningHand,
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

  onBonusExposed,
  onKong,
  onPass,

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
};
