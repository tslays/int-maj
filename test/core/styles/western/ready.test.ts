/**
 * The Western waits panel (`readyOf`, src/core/styles/western/game/ready.ts):
 * each tile that wins the 13 tiles, what it makes and pays drawn and off a
 * discard, and the copies the seat has not seen.
 *
 * 1-9 in characters, a spare 1 and 4 and two White Dragons wait on a 1 (only
 * Buried Treasure, which must be drawn, I p. 38) and on a White Dragon (Grand
 * Sequence too, which a discard completes): the hand of draw-only-wait.test.ts.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getStyle, isReady } from "../../../../src/core/index.ts";
import { fixture } from "../../../helpers/game-fixture.ts";

const OTHERS = {
  S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 dR dR dG dG",
  W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
  N: "c1 c2 c3 c4 c5 c6 o4 o5 o6 o7 o8 o9 dW",
};
const WALL = Array.from({ length: 40 }, (_, index) => ["c6", "o9", "dW", "c3", "o5", "wN"][index % 6]!);
const TESTER = "c4 c4 c4 c5 c5 c6 c6 c7 c7 c8 c8 c9 c9";
const western = getStyle("western");

describe("Western waits panel", () => {
  it("lists each winning tile with its hand, value and unseen copies", () => {
    const state = fixture({ hands: { E: TESTER, ...OTHERS }, wall: WALL, phase: "draw", turn: "S" });
    const ready = western.readyOf(state, "E");
    assert.ok(ready !== null && isReady(ready));
    assert.deepEqual(ready.waits.map((wait) => wait.tile), ["c4", "c7"]);
    const [four, seven] = ready.waits;
    // The 4 completes an ordinary hand, off a discard as well.
    assert.notEqual(four!.onDiscard, null);
    assert.notEqual(four!.selfDrawn, null);
    // The 7 completes only Chow Chow, every tile from the wall: no win off a discard.
    assert.equal(seven!.onDiscard, null);
    assert.equal(seven!.selfDrawn?.id, "chow-chow");
    assert.equal(seven!.note, null);
  });

  it("counts only the copies the seat can see, never another seat's concealed tiles", () => {
    const state = fixture({ hands: { E: TESTER, ...OTHERS }, wall: WALL, phase: "draw", turn: "S" });
    const ready = western.readyOf(state, "E")!;
    // E holds three 4s and two 7s; the 4s and 7s the others hold are out of sight.
    assert.deepEqual(ready.waits.map((wait) => wait.unseen), [1, 2]);
  });

  it("previews the waits a throw would leave on the seat's own turn", () => {
    const state = fixture({ hands: { E: `${TESTER} o5`, ...OTHERS }, wall: WALL, phase: "discard", turn: "E" });
    assert.equal(western.readyOf(state, "E"), null, "fourteen tiles wait on nothing");
    const after = western.readyOf(state, "E", "o5");
    assert.deepEqual(after?.waits.map((wait) => wait.tile), ["c4", "c7"]);
    // The thrown tile is in sight once it lies on the discards.
    assert.equal(western.readyOf(state, "E", "c9"), null, "throwing the 9 breaks the wait");
  });

  it("is null for a hand that waits on nothing", () => {
    const state = fixture({ hands: { E: "c1 c3 c5 c7 c9 o2 o4 o6 o8 b1 b5 b9 wE", ...OTHERS }, wall: WALL, phase: "draw", turn: "S" });
    assert.equal(western.readyOf(state, "E"), null);
  });
});
