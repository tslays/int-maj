/** The Goulash marker in the round badge: on for the whole Goulash hand, absent otherwise. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { goulashRow, isGoulashView } = await import("../../app/src/goulash-bar.ts");

describe("the round badge's Goulash marker", () => {
  it("is on during the exchanges and after them, off in an ordinary hand", () => {
    assert.equal(isGoulashView({ goulash: { stage: 1, partner: "S" }, goulashReceived: null }), true);
    assert.equal(isGoulashView({ goulash: null, goulashReceived: { stage: 2, tiles: [] } }), true);
    assert.equal(isGoulashView({ goulash: null, goulashReceived: null }), false);
    assert.equal(isGoulashView(undefined), false);
  });

  it("shows the struck-out 500 mark when half-limit hands are barred, and carries no tooltip", () => {
    assert.match(goulashRow(false), /Goulash<\/span>/);
    assert.doesNotMatch(goulashRow(false), /barred/);
    assert.match(goulashRow(true), /class="badge-barred"/);
    assert.match(goulashRow(true), /data-barred-why/);
    assert.match(goulashRow(true), /aria-label="No half-limit hands in this Goulash/);
    assert.match(goulashRow(true), />500<\/text>/);
    assert.doesNotMatch(goulashRow(true), /title/);
  });
});
