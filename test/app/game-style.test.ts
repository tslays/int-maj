/**
 * Which mahjong a new game is dealt in (`app/src/game-style.ts`): nothing
 * chosen for a new player (Western meanwhile), the pick remembered on the
 * device and safe with missing or garbled storage. The table plays exactly
 * these styles, and each has what its start-screen card shows.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PLAYABLE_STYLES } from "../../src/core/kernel/style.ts";

const { createGameStyle, GAME_STYLES, GAME_STYLE_KEY, roomLink, rulesEntry, stylesByName } = await import("../../app/src/game-style.ts");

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

  it("has every style's card: name, line, who should pick it, facts, tiles and colour", () => {
    for (const entry of GAME_STYLES) {
      assert.match(entry.name, new RegExp(`^${entry.label} mahjong$`));
      assert.ok(entry.tagline.length > 0 && entry.pickIf.length > 0, entry.id);
      assert.ok(entry.facts.length >= 2 && entry.facts.length <= 3, entry.id);
      assert.equal(entry.emblem.length, 3, entry.id);
      assert.match(entry.accent, /^#[0-9a-f]{6}$/);
    }
    assert.equal(rulesEntry("singapore").status, null);
    assert.equal(rulesEntry("riichi").status, "Alpha");
  });

  it("lists the styles on the start screen alphabetically: Riichi, Singapore, Western", () => {
    assert.deepEqual(stylesByName().map((entry: { id: string }) => entry.id), ["riichi", "singapore", "western"]);
  });

  it("chooses nothing for a new player, then remembers the choice", () => {
    const store = memory();
    const style = createGameStyle({ storage: store });
    assert.equal(style.chosen, false);
    assert.equal(style.id, "western");
    assert.equal(style.set("singapore"), true);
    assert.equal(style.chosen, true);
    assert.equal(store.getItem(GAME_STYLE_KEY), "singapore");
    const again = createGameStyle({ storage: store });
    assert.equal(again.id, "singapore");
    assert.equal(again.chosen, true);
    style.reset();
    assert.equal(style.id, "western");
    assert.equal(style.chosen, false);
    assert.equal(createGameStyle({ storage: store }).chosen, false);
  });

  it("ignores an unknown id and a garbled saved value", () => {
    const style = createGameStyle({ storage: memory({ [GAME_STYLE_KEY]: "hong-kong" }) });
    assert.equal(style.id, "western");
    assert.equal(style.chosen, false);
    assert.equal(style.set("hong-kong"), false);
    assert.equal(style.id, "western");
    assert.equal(style.chosen, false);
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

describe("room rules", () => {
  it("names a room's style, and reads anything unknown as Western", () => {
    assert.equal(rulesEntry("singapore").label, "Singapore");
    assert.equal(rulesEntry(undefined).id, "western");
    assert.equal(rulesEntry("chinese").id, "western");
  });

  it("puts a non-Western style in the shared link, and leaves Western links as they were", () => {
    assert.equal(roomLink("https://x/", "K7QX", "singapore"), "https://x/?room=K7QX&rules=singapore");
    assert.equal(roomLink("https://x/", "K7QX", "western"), "https://x/?room=K7QX");
    assert.equal(roomLink("https://x/", "K7QX", undefined), "https://x/?room=K7QX");
  });
});
