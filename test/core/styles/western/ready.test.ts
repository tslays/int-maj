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
const TESTER = "c1 c1 c2 c3 c4 c4 c5 c6 c7 c8 c9 dW dW";
const western = getStyle("western");

describe("Western waits panel", () => {
  it("lists each winning tile with its hand, value and unseen copies", () => {
    const state = fixture({ hands: { E: TESTER, ...OTHERS }, wall: WALL, phase: "draw", turn: "S" });
    const ready = western.readyOf(state, "E");
    assert.ok(ready !== null && isReady(ready));
    assert.deepEqual(ready.waits.map((wait) => wait.tile), ["c1", "dW"]);
    const [one, dragon] = ready.waits;
    // The 1 completes only Buried Treasure: no win off a discard.
    assert.equal(one!.onDiscard, null);
    assert.equal(one!.selfDrawn?.id, "buried-treasure");
    assert.equal(one!.selfDrawn?.value.kind, "points");
    // The White Dragon wins off a discard as well.
    assert.notEqual(dragon!.onDiscard, null);
    assert.notEqual(dragon!.selfDrawn, null);
    assert.equal(one!.note, null);
  });

  it("counts only the copies the seat can see, never another seat's concealed tiles", () => {
    const state = fixture({ hands: { E: TESTER, ...OTHERS }, wall: WALL, phase: "draw", turn: "S" });
    const ready = western.readyOf(state, "E")!;
    // E holds two of each; W and N hold a 1 and a White Dragon out of sight.
    assert.deepEqual(ready.waits.map((wait) => wait.unseen), [2, 2]);
  });

  it("previews the waits a throw would leave on the seat's own turn", () => {
    const state = fixture({ hands: { E: `${TESTER} o5`, ...OTHERS }, wall: WALL, phase: "discard", turn: "E" });
    assert.equal(western.readyOf(state, "E"), null, "fourteen tiles wait on nothing");
    const after = western.readyOf(state, "E", "o5");
    assert.deepEqual(after?.waits.map((wait) => wait.tile), ["c1", "dW"]);
    // The thrown tile is in sight once it lies on the discards.
    assert.equal(western.readyOf(state, "E", "c9"), null, "throwing the 9 breaks the wait");
  });

  it("is null for a hand that waits on nothing", () => {
    const state = fixture({ hands: { E: "c1 c3 c5 c7 c9 o2 o4 o6 o8 b1 b5 b9 wE", ...OTHERS }, wall: WALL, phase: "draw", turn: "S" });
    assert.equal(western.readyOf(state, "E"), null);
  });
});
