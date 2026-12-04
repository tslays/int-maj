/**
 * Styles (src/core/kernel/style.ts): Western is the only style, and a game state
 * with no `style` field is a Western game, so every save made before styles
 * existed still reads as one.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { DEFAULT_STYLE, isPlayableStyle, isStyleId, PLAYABLE_STYLES, STYLES, styleOf } from "../../../src/core/kernel/style.ts";
import { deserialize, newGame, serialize, type GameState, type NewGameOptions } from "../../../src/core/game/index.ts";

describe("styles", () => {
  it("knows Western, Singapore and Riichi, and offers players the first two", () => {
    assert.deepEqual([...STYLES], ["western", "singapore", "riichi"]);
    assert.equal(DEFAULT_STYLE, "western");
    assert.ok(isStyleId("western"));
    assert.ok(isStyleId("singapore"));
    assert.ok(isStyleId("riichi"));
    for (const other of ["chinese", "", null, undefined, 1]) assert.ok(!isStyleId(other));
    // Riichi has its engine but no table yet (Phase F of the Riichi plan).
    assert.deepEqual([...PLAYABLE_STYLES], ["western", "singapore"]);
    assert.ok(isPlayableStyle("western"));
    assert.ok(isPlayableStyle("singapore"));
    assert.ok(!isPlayableStyle("riichi"));
    assert.ok(!isPlayableStyle("chinese"));
  });

  it("reads a game with no style field as Western, and leaves the field out", () => {
    const { state } = newGame("style-1");
    assert.equal("style" in state, false);
    assert.equal(styleOf(state), "western");
  });

  it("keeps an explicit style through a save and load", () => {
    const { state } = newGame("style-2", { style: "western" });
    assert.equal(state.style, "western");
    assert.equal(styleOf(deserialize(serialize(state))), "western");
  });

  it("keeps a style's own table options on the state, and none by default", () => {
    assert.equal("styleOptions" in newGame("style-4").state, false);
    const { state } = newGame("style-4", { styleOptions: { scale: "half" } });
    assert.deepEqual(state.styleOptions, { scale: "half" });
    assert.deepEqual(deserialize(serialize(state)).styleOptions, { scale: "half" });
  });

  it("refuses a style it does not know", () => {
    assert.throws(() => newGame("style-3", { style: "chinese" } as unknown as NewGameOptions), /unknown style/);
  });

  it("reads a v1 save from before styles as Western", () => {
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/save-v1.json", import.meta.url), "utf8")) as {
      snapshot: { handStart: { state: GameState } };
    };
    assert.equal("style" in fixture.snapshot.handStart.state, false);
    assert.equal(styleOf(fixture.snapshot.handStart.state), "western");
  });
});
