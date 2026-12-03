import assert from "node:assert/strict";
import { describe, it } from "node:test";

import "../../../src/core/styles/index.ts";
import { newGame } from "../../../src/core/kernel/game/deal.ts";
import { apply } from "../../../src/core/kernel/game/reduce.ts";
import { isApplyError } from "../../../src/core/kernel/game/draft.ts";
import { replaySteps } from "../../../src/core/kernel/game/replay.ts";
import { decisionOf } from "../../../src/core/kernel/game/actions.ts";
import { viewFor } from "../../../src/core/kernel/game/view.ts";
import { styleFor } from "../../../src/core/kernel/style.ts";
import type { StackedDeal } from "../../../src/core/kernel/game/stack.ts";
import type { ReplayStep } from "../../../src/core/kernel/game/replay.ts";

const sorted = (keys: readonly string[]) => [...keys].sort();

const EAST = ["c2", "c3", "c4", "c6", "c6", "c6", "c9", "c9", "c9", "dR", "dR", "dR", "wE", "b5"];
const STACK: StackedDeal = {
  hands: { E: EAST, S: ["o1", "o1", "o1"] },
  draws: ["wN", "wW", "b9"],
  loose: ["o7", "o8"],
};

describe("a stacked deal", () => {
  it("deals the stacked hands and draws, and fills the rest from the shuffle", () => {
    const { state, events } = newGame("stack-1", { dealer: "E", stack: STACK });
    const east = state.players.find((player) => player.seat === "E")!;
    assert.deepEqual(sorted(east.hand), sorted(EAST));
    const south = state.players.find((player) => player.seat === "S")!;
    assert.equal(south.hand.filter((key) => key === "o1").length >= 3, true);
    assert.equal(south.hand.length, 13);
    assert.deepEqual(state.wall.tiles.slice(state.wall.front, state.wall.front + 3), ["wN", "wW", "b9"]);
    // The loose tiles come in the stacked order, whether a dealt bonus tile has already taken one or not.
    const taken = events.flatMap((event) => (event.type === "FlowerReplaced" ? [event.replacement] : []));
    assert.deepEqual([...taken, ...state.wall.loose].slice(0, 2), ["o7", "o8"]);
    // Every tile of the set is still there exactly once.
    const all = [...state.wall.tiles].sort();
    const plain = [...newGame("stack-1", { dealer: "E" }).state.wall.tiles].sort();
    assert.deepEqual(all, plain);
  });

  it("puts the stacked bonus tiles out and replaces them from the loose tiles", () => {
    const { state } = newGame("stack-2", { dealer: "E", stack: { hands: { E: ["f1", ...EAST.slice(0, 13)] }, loose: ["o4"] } });
    const east = state.players.find((player) => player.seat === "E")!;
    assert.deepEqual(east.flowers, ["f1"]);
    assert.ok(east.hand.includes("o4"));
    assert.equal(east.hand.length, 14);
  });

  it("is deterministic and replays from its seed", () => {
    const first = newGame("stack-3", { dealer: "E", stack: STACK });
    assert.deepEqual(first, newGame("stack-3", { dealer: "E", stack: STACK }));
    let state = first.state;
    const steps: ReplayStep[] = [];
    for (let step = 0; step < 40 && state.phase !== "finished"; step++) {
      const action = styleFor(state).bot(viewFor(state, state.turn), state.turn, "easy");
      assert.ok(action !== null);
      const applied = apply(state, action);
      assert.ok(!isApplyError(applied));
      steps.push(decisionOf(action));
      state = applied.state;
    }
    const replayed = replaySteps("stack-3", steps, { dealer: "E", stack: STACK });
    assert.deepEqual(replayed.state, state);
  });

  it("leaves the hands after it to the seed, as an ordinary deal would", () => {
    const stacked = newGame("stack-4", { dealer: "E", stack: STACK }).state;
    const plain = newGame("stack-4", { dealer: "E" }).state;
    assert.equal(stacked.rngSteps, plain.rngSteps);
  });

  it("is checked by the style", () => {
    assert.throws(() => newGame("x", { stack: STACK }), /fixed dealer/);
    assert.throws(() => newGame("x", { dealer: "E", stack: { hands: { S: [...EAST] } } }), /at most 13/);
    assert.throws(() => newGame("x", { dealer: "E", stack: { draws: ["c1", "c1", "c1", "c1", "c1"] } }), /too many c1/);
    assert.throws(() => newGame("x", { dealer: "E", stack: { draws: ["zz"] } }), /not a tile/);
    // Western's tournament table plays without bonus tiles; Singapore has its animals.
    assert.throws(() => newGame("x", { dealer: "E", tournament: true, stack: { draws: ["f1"] } }), /too many f1/);
    assert.doesNotThrow(() => newGame("x", { dealer: "E", style: "singapore", stack: { draws: ["a1"] } }));
  });
});
