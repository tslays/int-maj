/**
 * Riichi's table options (`src/core/styles/riichi/options.ts`): the three
 * presets, Custom's switches on a base, and the options a game refuses.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { newGame, scoresNow } from "../../../../src/core/game/index.ts";
import "../../../../src/core/styles/index.ts";
import { checkRiichiOptions, resolveRules, riichiChoices, SWITCHES } from "../../../../src/core/styles/riichi/options.ts";

describe("Riichi options", () => {
  it("plays Casual when no preset is named", () => {
    const rules = resolveRules(undefined);
    assert.equal(rules.preset, "casual");
    assert.equal(rules.redFives, true);
    assert.equal(rules.doubleYakuman, true);
    assert.equal(rules.startPoints, 25000);
    assert.deepEqual(scoresNow(newGame("o", { style: "riichi" }).state), { E: 25000, S: 25000, W: 25000, N: 25000 });
  });

  it("plays Tournament as its own table: no red fives, kiriage, 30,000 to start", () => {
    const rules = resolveRules({ preset: "tournament" });
    assert.equal(rules.redFives, false);
    assert.equal(rules.kiriage, true);
    assert.equal(rules.severalRons, "all");
    assert.equal(rules.startPoints, 30000);
    const state = newGame("o", { style: "riichi", styleOptions: { preset: "tournament" } }).state;
    assert.equal(state.wall.tiles.filter((key) => key.endsWith("0")).length, 0);
  });

  it("lets Custom turn each of its ten switches on a base", () => {
    assert.equal(SWITCHES.length, 10);
    for (const key of SWITCHES) {
      for (const value of riichiChoices(key)) {
        const options = { preset: "custom" as const, [key]: value };
        checkRiichiOptions(options);
        assert.equal((resolveRules(options) as unknown as Record<string, unknown>)[key], value);
      }
    }
    const rules = resolveRules({ preset: "custom", base: "tournament", redFives: true });
    assert.equal(rules.redFives, true);
    assert.equal(rules.kiriage, true, "the rest comes from the base");
    // The scoring switch brings its start, goal, oka and uma with it.
    assert.equal(resolveRules({ preset: "custom", scoring: "tournament" }).startPoints, 30000);
  });

  it("refuses switches outside Custom, unknown options and values", () => {
    assert.throws(() => checkRiichiOptions({ preset: "casual", redFives: false }), /custom preset/);
    assert.throws(() => checkRiichiOptions({ preset: "tournament", base: "casual" }), /base/);
    assert.throws(() => checkRiichiOptions({ preset: "wrc" }), /preset/);
    assert.throws(() => checkRiichiOptions({ preset: "custom", sanma: true }), /unknown/);
    assert.throws(() => checkRiichiOptions({ preset: "custom", severalRons: "three" }), /cannot be/);
    assert.throws(() => newGame("o", { style: "riichi", styleOptions: { redFives: false } }));
  });
});
