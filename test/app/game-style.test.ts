/**
 * The rules a new game is dealt in (`app/src/game-style.ts`): Western by
 * default, Singapore on request, remembered on the device and safe with
 * missing or garbled storage. The table plays exactly these styles.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PLAYABLE_STYLES } from "../../src/core/kernel/style.ts";

const { createGameStyle, GAME_STYLES, GAME_STYLE_KEY } = await import("../../app/src/game-style.ts");

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("game style", () => {
  it("offers the styles the table plays, Western first", () => {
    assert.deepEqual(GAME_STYLES.map((entry: { id: string }) => entry.id), [...PLAYABLE_STYLES]);
  });

  it("starts at Western and remembers the choice", () => {
    const store = memory();
    const style = createGameStyle({ storage: store });
    assert.equal(style.id, "western");
    assert.equal(style.set("singapore"), true);
    assert.equal(store.getItem(GAME_STYLE_KEY), "singapore");
    assert.equal(createGameStyle({ storage: store }).id, "singapore");
    assert.equal(style.reset(), true);
    assert.equal(style.id, "western");
  });

  it("ignores an unknown id and a garbled saved value", () => {
    const style = createGameStyle({ storage: memory({ [GAME_STYLE_KEY]: "hong-kong" }) });
    assert.equal(style.id, "western");
    assert.equal(style.set("hong-kong"), false);
    assert.equal(style.id, "western");
  });

  it("works without storage", () => {
    const refusing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const style = createGameStyle({ storage: refusing });
    assert.equal(style.id, "western");
    assert.equal(style.set("singapore"), true);
    assert.equal(style.id, "singapore");
  });
});
