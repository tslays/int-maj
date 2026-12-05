/**
 * Tile numbers (`app/src/tile-numbers.ts`): three choices (All, Hand by default, Off), remembered on
 * the device, safe with missing, refusing or garbled storage, and telling the
 * table at once when it changes.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { createTileNumbers, TILE_NUMBERS_KEY } = await import("../../app/src/tile-numbers.ts");

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("tile numbers", () => {
  it("default to the hand and remember each choice", () => {
    const store = memory();
    const tiles = createTileNumbers({ storage: store });
    assert.equal(tiles.mode, "hand");
    for (const mode of ["all", "off", "hand"]) {
      tiles.set(mode);
      assert.equal(store.getItem(TILE_NUMBERS_KEY), mode);
      assert.equal(createTileNumbers({ storage: store }).mode, mode);
    }
  });

  it("show on the hand only in Hand, everywhere in All, nowhere in Off", () => {
    const tiles = createTileNumbers({ storage: memory() });
    const shown = () => [tiles.shows(true), tiles.shows(false)];
    assert.deepEqual(shown(), [true, false]);
    tiles.set("all");
    assert.deepEqual(shown(), [true, true]);
    tiles.set("off");
    assert.deepEqual(shown(), [false, false]);
  });

  it("read what the old on/off setting stored", () => {
    assert.equal(createTileNumbers({ storage: memory({ [TILE_NUMBERS_KEY]: "on" }) }).mode, "all");
    assert.equal(createTileNumbers({ storage: memory({ [TILE_NUMBERS_KEY]: "off" }) }).mode, "off");
    assert.equal(createTileNumbers({ storage: memory() }).mode, "hand", "never touched: the new default");
  });

  it("fall back to Hand with a garbled value, no storage, or storage that refuses", () => {
    assert.equal(createTileNumbers({ storage: memory({ [TILE_NUMBERS_KEY]: "maybe" }) }).mode, "hand");
    assert.equal(createTileNumbers({ storage: null }).mode, "hand");
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    const tiles = createTileNumbers({ storage: refusing });
    assert.equal(tiles.mode, "hand");
    tiles.set("off");
    assert.equal(tiles.mode, "off", "the choice lasts for the page");
  });

  it("tell the table when it changes, and ignore unknown words", () => {
    const tiles = createTileNumbers({ storage: memory() });
    const heard: string[] = [];
    tiles.onChange((mode: string) => heard.push(mode));
    tiles.set("off");
    tiles.set("off");
    tiles.set("sideways");
    tiles.set("all");
    assert.deepEqual(heard, ["off", "all"]);
  });
});
