/** The Goulash bar's one mark (#393): the struck-out 500, its words, and what the result remembers. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { barredIcon, barredHandLine, BARRED_RULE, heldBarredLine, heldBarredWin, rememberBarredWin } = await import(
  "../../app/src/barred-mark.ts"
);
const { FLASH_WORDS } = await import("../../app/src/goulash-flash.ts");

describe("the struck-out 500 mark", () => {
  it("is a 500 with a stroke through it, hidden from screen readers, with no tooltip", () => {
    const icon = barredIcon();
    assert.match(icon, /^<svg class="barred-icon"/);
    assert.match(icon, />500<\/text>/);
    assert.match(icon, /<line /);
    assert.match(icon, /aria-hidden="true"/);
    assert.doesNotMatch(icon, /title/);
    assert.match(barredIcon("barred-icon barred-icon-big"), /class="barred-icon barred-icon-big"/);
  });

  it("names the hand and the scoring it leaves out, or nothing without a hand", () => {
    assert.equal(barredHandLine({}), null);
    assert.equal(
      barredHandLine({ hand: "Big Robert", worth: "Half limit · 500", scoringWhen: "when the three runs do not all use the same numbers" }),
      "Big Robert (Half limit · 500, when the three runs do not all use the same numbers) is barred in this Goulash: it can neither win nor fish.",
    );
    assert.match(barredHandLine({ hand: "Dragonfly", exposed: true })!, /^Dragonfly exposed pays half limit, so here it counts only concealed/);
  });

  it("explains the rule in the table's words, citing the page and the switch", () => {
    const text = BARRED_RULE.join(" ");
    assert.match(text, /half limit \(500\)/);
    assert.match(text, /Companion p\. 55/);
    assert.match(text, /limit version still counts/);
    assert.match(text, /Settings, House rules/);
  });

  it("the reminder says it plainly", () => {
    assert.equal(FLASH_WORDS.title, "No half-limit hands");
    assert.match(FLASH_WORDS.note, /500/);
  });
});

describe("the barred hand you held, for the result", () => {
  const robert = { name: "Big Robert", points: 500, scoringWhen: "when the three runs do not all use the same numbers" };

  it("is kept for the hand it was seen in, through views without one", () => {
    rememberBarredWin("g:3", null);
    assert.equal(heldBarredWin("g:3"), null);
    rememberBarredWin("g:3", robert);
    rememberBarredWin("g:3", undefined);
    assert.deepEqual(heldBarredWin("g:3"), robert);
    assert.equal(heldBarredWin("g:4"), null);
  });

  it("is forgotten when the next hand starts", () => {
    rememberBarredWin("g:5", robert);
    rememberBarredWin("g:6", null);
    assert.equal(heldBarredWin("g:5"), null);
    assert.equal(heldBarredWin("g:6"), null);
  });

  it("reads as one line on the result", () => {
    assert.equal(
      heldBarredLine(robert),
      "You held Big Robert (half limit, 500, when the three runs do not all use the same numbers): barred in this Goulash, so it could not win.",
    );
  });
});
