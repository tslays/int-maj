/**
 * The Riichi rules in Settings, Rules (`app/src/riichi-rules.ts`): Casual,
 * Tournament and Custom with its ten switches. The app writes the choices and
 * the two bases' values out itself, so this checks them against the engine's
 * (`src/core/styles/riichi/options.ts`), that the device keeps them, and that
 * a new game sends options the engine accepts.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkRiichiOptions, resolveRules, riichiChoices, SWITCHES } from "../../src/core/styles/riichi/options.ts";

const { BASE_SWITCHES, createRiichiRules, RIICHI_CHOICES, RIICHI_DEFAULT_RULES, RIICHI_RULES_KEY, SWITCH_KEYS, riichiOptionsOf, riichiRulesOf, sameRiichiRules, startPointsOf } = await import(
  "../../app/src/riichi-rules.ts"
);

function memory(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("Riichi rules (Settings, Rules)", () => {
  it("offers the engine's ten switches and choices", () => {
    assert.deepEqual([...SWITCH_KEYS].sort(), [...SWITCHES].sort());
    for (const key of SWITCH_KEYS) assert.deepEqual(RIICHI_CHOICES[key], riichiChoices(key), key);
  });

  it("writes each preset's values as the engine resolves them", () => {
    for (const base of ["casual", "tournament"] as const) {
      const resolved = resolveRules({ preset: base });
      for (const key of SWITCH_KEYS) assert.equal(BASE_SWITCHES[base][key], resolved[key], `${base} ${key}`);
      assert.equal(startPointsOf({ ...RIICHI_DEFAULT_RULES, switches: BASE_SWITCHES[base] }), resolved.startPoints, `${base}: the start`);
    }
  });

  it("plays Casual by default, kept on the device, and resets", () => {
    const store = memory();
    const rules = createRiichiRules({ storage: store });
    assert.equal(rules.isDefault, true);
    assert.deepEqual(rules.styleOptions(), { preset: "casual" });
    assert.equal(rules.setPreset("tournament"), true);
    assert.equal(rules.setPreset("wrc"), false, "a preset Riichi does not offer");
    assert.deepEqual(createRiichiRules({ storage: store }).styleOptions(), { preset: "tournament" }, "a reload agrees");
    assert.equal(rules.isDefault, false);
    rules.reset();
    assert.deepEqual(createRiichiRules({ storage: store }).styleOptions(), { preset: "casual" });
    assert.equal(store.data.has(RIICHI_RULES_KEY), true);
  });

  it("changes a switch only in Custom, and only to a value the engine offers", () => {
    const rules = createRiichiRules({ storage: memory() });
    assert.equal(rules.setSwitch("redFives", false), false, "Casual's switches are not changed in place");
    rules.setPreset("custom");
    assert.equal(rules.setSwitch("redFives", false), true);
    assert.equal(rules.setSwitch("severalRons", "head-bump"), true);
    assert.equal(rules.setSwitch("severalRons", "three"), false);
    assert.equal(rules.setSwitch("gameLength", "tonpuusen"), true);
    assert.equal(rules.rules.switches.redFives, false);
    assert.equal(rules.rules.switches.nagashi, true, "the rest stay Casual's");
    // Starting again from a base resets every switch to its values.
    assert.equal(rules.setBase("tournament"), true);
    assert.deepEqual(rules.rules.switches, BASE_SWITCHES.tournament);
    assert.equal(rules.setBase("custom"), false);
  });

  it("sends options the engine accepts, and reads them back", () => {
    const rules = createRiichiRules({ storage: memory() });
    rules.setPreset("custom");
    rules.setSwitch("kiriage", true);
    rules.setSwitch("earlyEnd", false);
    const wire = rules.styleOptions();
    checkRiichiOptions(wire);
    assert.deepEqual(riichiRulesOf(wire), rules.rules);
    const resolved = resolveRules(wire);
    assert.equal(resolved.kiriage, true);
    assert.equal(resolved.earlyEnd, false);
    for (const preset of [{ preset: "casual" }, { preset: "tournament" }] as const) checkRiichiOptions(preset);
  });

  it("reads a game's options as the rules it was dealt with, and compares rules by what they play", () => {
    assert.deepEqual(riichiRulesOf(undefined), RIICHI_DEFAULT_RULES);
    assert.deepEqual(riichiRulesOf({ preset: "tournament" }).switches, BASE_SWITCHES.tournament);
    assert.deepEqual(riichiRulesOf({ preset: "custom", base: "tournament", redFives: true }).switches, { ...BASE_SWITCHES.tournament, redFives: true });
    assert.deepEqual(riichiRulesOf({ preset: "casual", redFives: false }).switches, BASE_SWITCHES.casual, "a preset ignores stray switches");
    assert.equal(sameRiichiRules(riichiRulesOf({ preset: "casual" }), riichiRulesOf({ preset: "custom" })), true, "Custom with nothing changed plays Casual");
    assert.equal(sameRiichiRules(riichiRulesOf({ preset: "casual" }), riichiRulesOf({ preset: "tournament" })), false);
    assert.deepEqual(riichiOptionsOf(riichiRulesOf({ preset: "tournament" })), { preset: "tournament" });
  });

  it("survives garbled storage", () => {
    const rules = createRiichiRules({ storage: memory({ [RIICHI_RULES_KEY]: "{not json" }) });
    assert.deepEqual(rules.rules, RIICHI_DEFAULT_RULES);
  });
});
