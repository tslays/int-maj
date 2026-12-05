/**
 * Dora shine and the dora strip (`app/src/dora-shine.ts`, `app/src/riichi-facts.ts`): the setting is on by default and
 * remembered; the tile an indicator points to agrees with the engine's rule for every tile.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PLAY_TILE_KEYS } from "../../src/core/kernel/tiles.ts";
import { doraAfter, keyOf } from "../../src/core/styles/riichi/tiles.ts";

const { createDoraShine, DORA_SHINE_KEY } = await import("../../app/src/dora-shine.ts");
const { doraKinds, doraOf, doraPairs, plainKind, replacementsLeft } = await import("../../app/src/riichi-facts.ts");

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("dora shine setting", () => {
  it("is on by default and remembers being turned off", () => {
    const store = memory();
    const shine = createDoraShine({ storage: store });
    assert.equal(shine.on, true);
    shine.set(false);
    assert.equal(store.getItem(DORA_SHINE_KEY), "off");
    assert.equal(createDoraShine({ storage: store }).on, false);
    shine.reset();
    assert.equal(createDoraShine({ storage: store }).on, true);
  });

  it("stays on with a garbled value or no storage, and tells the table when it changes", () => {
    assert.equal(createDoraShine({ storage: memory({ [DORA_SHINE_KEY]: "maybe" }) }).on, true);
    assert.equal(createDoraShine({ storage: null }).on, true);
    const shine = createDoraShine({ storage: memory() });
    const heard: boolean[] = [];
    shine.onChange((on: boolean) => heard.push(on));
    shine.set(false);
    shine.set(true);
    assert.deepEqual(heard, [false, true]);
  });
});

describe("the dora an indicator points to", () => {
  it("agrees with the engine for every tile", () => {
    for (const key of PLAY_TILE_KEYS) assert.equal(doraOf(key), keyOf(doraAfter(key)), `after ${key}`);
  });

  it("treats a red five as a five, and bonus tiles as nothing", () => {
    assert.equal(doraOf("c0"), "c6");
    assert.equal(doraOf("o9"), "o1");
    assert.equal(doraOf("dW"), "dG");
    assert.equal(doraOf("f1"), null);
    assert.equal(plainKind("b0"), "b5");
    assert.equal(plainKind("b4"), "b4");
  });

  it("lists each dora kind once, in the order the indicators turned", () => {
    assert.deepEqual(doraKinds(["o3", "wN", "o3"]), ["o4", "wE"]);
    assert.deepEqual(doraPairs(["c8"]), [{ indicator: "c8", dora: "c9" }]);
  });

  it("counts the replacement tiles left from the indicators turned", () => {
    assert.equal(replacementsLeft(["o3"]), 4);
    assert.equal(replacementsLeft(["o3", "b1", "c2"]), 2);
    assert.equal(replacementsLeft(["a", "b", "c", "d", "e"]), 0);
  });
});
