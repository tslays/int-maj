/**
 * The Singapore waits panel (`readyOf`, src/core/styles/singapore/ready.ts).
 *
 * With two chows out and b3 b3 b3 b4 o6 o7 o8 in hand, a 2 or 5 of bamboo
 * makes the Sequence Hand; a 4 completes the shape too (a pung of 3s and a
 * pair of 4s) but scores no tai, so it is listed as no win: the hand only
 * looks ready on it.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getStyle, isReady } from "../../../../src/core/index.ts";
import { board } from "./helpers.ts";

const MELDS = [
  { kind: "chow" as const, tiles: "c6 c7 c8" },
  { kind: "chow" as const, tiles: "c1 c2 c3" },
];
const singapore = getStyle("singapore");

describe("Singapore waits panel", () => {
  it("lists the winning tiles with their tai, and the tile that completes the shape for nothing", () => {
    const state = board({ E: { hand: "b3 b3 b3 b4 o6 o7 o8", melds: MELDS }, S: { discards: "b2" } });
    const ready = singapore.readyOf(state, "E");
    assert.ok(ready !== null && isReady(ready));
    assert.deepEqual(ready.waits.map((wait) => wait.tile), ["b2", "b4", "b5"]);
    const [two, four, five] = ready.waits;
    for (const win of [two!, five!]) {
      assert.equal(win.onDiscard?.id, "sequence");
      assert.equal(win.onDiscard?.value.kind, "tai");
      assert.equal(win.note, null);
    }
    assert.equal(four!.onDiscard, null);
    assert.equal(four!.selfDrawn, null);
    assert.equal(four!.note, "under 1 tai");
    // Copies in sight: one 2 lies on South's discards; E holds a 4.
    assert.deepEqual(ready.waits.map((wait) => wait.unseen), [3, 3, 4]);
  });

  it("previews a throw, and bars the thrown tile off a discard until the next turn (S-028)", () => {
    const state = board({ E: { hand: "b3 b3 b3 b4 b5 o6 o7 o8", melds: MELDS } });
    assert.equal(singapore.readyOf(state, "E"), null, "fourteen tiles wait on nothing");
    const after = singapore.readyOf(state, "E", "b5");
    assert.ok(after !== null);
    const five = after.waits.find((wait) => wait.tile === "b5")!;
    assert.equal(five.onDiscard, null);
    assert.notEqual(five.selfDrawn, null);
    assert.equal(five.note, "not off a discard until your next turn");
    assert.notEqual(after.waits.find((wait) => wait.tile === "b2")?.onDiscard, null);
  });

  it("is null for a hand that completes nothing", () => {
    const state = board({ E: { hand: "b1 b4 b7 c2 c5 c8 o3 o6 o9 wE wS wW dR" } });
    assert.equal(singapore.readyOf(state, "E"), null);
  });
});
