/**
 * The app's per-style registry (`app/src/style-ui.ts`): every style the engine
 * knows has its facts, and an unknown or missing id reads as Western, the
 * table's default, as the two-way checks it replaced did.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { STYLES } from "../../src/core/kernel/style.ts";
import { byStyle, knownStyle, STYLE_UI, styleUi } from "../../app/src/style-ui.ts";

describe("the app's style registry", () => {
  it("has an entry for every style the engine knows, and no other", () => {
    assert.deepEqual(Object.keys(STYLE_UI).sort(), [...STYLES].sort());
  });

  it("reads an unknown or missing id as Western", () => {
    assert.equal(knownStyle("singapore"), "singapore");
    assert.equal(knownStyle("mahjong"), null);
    assert.equal(knownStyle(undefined), null);
    assert.equal(knownStyle("toString"), null);
    assert.equal(styleUi(null), STYLE_UI.western);
    assert.equal(styleUi("mahjong"), STYLE_UI.western);
    assert.equal(byStyle({ western: 1, singapore: 2 }, "singapore"), 2);
    assert.equal(byStyle({ western: 1, singapore: 2 }, "other"), 1);
  });

  it("keeps the facts the two-way checks had", () => {
    // Only the Western game plays by the books' catalogue; only Singapore names its hands and pays on the spot.
    assert.deepEqual(
      Object.fromEntries(Object.entries(STYLE_UI).map(([id, ui]) => [id, [ui.catalogue, ui.handNames, ui.instantPayments, ui.unit, ui.firstTurnTip]])),
      { western: [true, false, false, "points", "throw"], singapore: [false, true, true, "units", "sg-aim"] },
    );
  });
});
