/**
 * Riichi's dead wall on the table (J-014): seven stacks from the break, the
 * replacement tiles in the first two, the dora indicator on the third stack's
 * top, each kan dora on the next. The app's tile positions must be exactly
 * the engine's tiles, whichever way the dice break the wall.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { RIICHI_DEAD_WALL, indicatorIndex } from "../../src/core/styles/riichi/tiles.ts";
import { DEAD_WALL_STACKS, deadWall, deadWallTile, riichiDrop, wallLook, wallPlan, wallReserve, wallStacksFor, wallStanding } from "../../app/src/layout.ts";

const everyBreak = function* () {
  for (let rel = 0; rel < 4; rel++) {
    for (let count = 2; count <= 12; count++) {
      yield { rel, count, plan: wallPlan(rel, count, wallStacksFor("riichi", 0), { lift: false }) };
    }
  }
};

describe("Riichi's dead wall", () => {
  it("is seven stacks, the last 14 tiles of the wall", () => {
    assert.equal(DEAD_WALL_STACKS * 2, RIICHI_DEAD_WALL);
    for (const { plan } of everyBreak()) assert.equal(plan.tiles.length, 136);
  });

  it("puts the engine's indicators on the third to seventh stack, each over its ura indicator", () => {
    for (const { rel, count, plan } of everyBreak()) {
      const where = deadWall(plan);
      const state = { wall: { tiles: new Array(136).fill("x") } } as never;
      for (let n = 0; n <= 4; n++) {
        assert.equal(deadWallTile(plan, indicatorIndex(state, n)), where.indicators[n], `indicator ${n}, wall ${rel}, break ${count}`);
        assert.equal(deadWallTile(plan, indicatorIndex(state, n, true)), where.ura[n], `ura ${n}, wall ${rel}, break ${count}`);
        // The indicator is the top of its stack (the first tile of the pair), the ura the one beneath.
        assert.equal(plan.tiles[where.indicators[n]!]!.level, 1);
        assert.equal(plan.tiles[where.ura[n]!]!.level, 0);
        assert.equal(plan.tiles[where.indicators[n]!]!.slot, plan.tiles[where.ura[n]!]!.slot);
      }
      // The four replacement tiles come off the end in the engine's order: 135, 134, 133, 132.
      assert.deepEqual(where.rinshan, [135, 134, 133, 132].map((tile) => deadWallTile(plan, tile)));
      // All 14 are the last 14 of the plan, once each.
      const all = new Set([...where.rinshan, ...where.indicators, ...where.ura]);
      assert.equal(all.size, 14);
      for (const index of all) assert.ok(index >= 122, `tile ${index} lies in the dead wall`);
    }
  });

  it("takes replacements in the order the wall gives its tail tiles up", () => {
    const { plan } = everyBreak().next().value!;
    const where = deadWall(plan);
    const gone = (count: number) => wallStanding(plan, 0, count).map((standing, index) => !standing && index >= 122);
    where.rinshan.forEach((index, at) => {
      const taken = gone(at + 1);
      assert.ok(taken[index], `replacement ${at + 1} is gone after ${at + 1}`);
      assert.equal(taken.filter(Boolean).length, at + 1);
    });
  });

  it("shows no loose pair on the wall", () => {
    for (const { plan } of everyBreak()) {
      assert.deepEqual(wallLook(plan, 53, 0, 0).markers, []);
      assert.equal(wallLook(plan, 53, 3, 0).goneTail, 3);
    }
  });

  it("sets the first replacement tile down beside the end stack once the first live stack is dealt", () => {
    for (const { plan } of everyBreak()) {
      const first = deadWall(plan).first;
      const whole = wallStanding(plan, 0, 0);
      assert.equal(riichiDrop(plan, whole), null, "it waits on its stack while the wall is whole");
      assert.equal(riichiDrop(plan, wallStanding(plan, 1, 0)), null, "and while half of the first live stack stands");
      const dealt = wallStanding(plan, 53, 0);
      const drop = riichiDrop(plan, dealt)!;
      const end = plan.tiles[first]!;
      assert.equal(drop.rel, end.rel, "beside the end stack, on its wall");
      assert.equal(drop.slot, end.slot + 1, "one stack beyond it, where the live wall began");
      assert.equal(riichiDrop(plan, wallStanding(plan, 53, 1)), null, "gone once used");
    }
  });

  it("keeps the dead wall at 14 tiles apart from the live wall as quads are made", () => {
    for (const { plan } of everyBreak()) {
      for (let quads = 0; quads <= 4; quads++) {
        const up = wallStanding(plan, 53, quads);
        const reserve = wallReserve(plan, up, 0, RIICHI_DEAD_WALL);
        assert.equal(reserve.tiles.size, RIICHI_DEAD_WALL);
        // Every reserved tile is a standing tile at the end of the wall.
        const standing = up.map((value, index) => (value ? index : -1)).filter((index) => index >= 0);
        assert.deepEqual([...reserve.tiles].sort((a, b) => a - b), standing.slice(-RIICHI_DEAD_WALL));
      }
    }
  });
});
