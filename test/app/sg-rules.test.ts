/**
 * The Singapore house rules in Settings, Rules (`app/src/sg-rules.ts`): the
 * minimum tai, the tai limit and the payment scale (H-3). Their choices and
 * defaults are the engine's own (the booklet's), they are kept on the device,
 * and a new game sends them as `styleOptions` the engine accepts.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { checkSingaporeOptions, DEFAULT_OPTIONS, singaporeChoices } from "../../src/core/styles/singapore/options.ts";

const { createSgRules, SG_CHOICES, SG_DEFAULT_RULES, SG_RULES_KEY, sgRulesOf } = await import("../../app/src/sg-rules.ts");

function memory(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const KEYS = ["minTai", "limit", "scale"] as const;

describe("Singapore house rules (Settings, Rules)", () => {
  it("offers the engine's choices, with the booklet's defaults", () => {
    for (const key of KEYS) {
      assert.deepEqual(SG_CHOICES[key], singaporeChoices(key), key);
      assert.equal(SG_DEFAULT_RULES[key], DEFAULT_OPTIONS[key], key);
    }
    assert.deepEqual(SG_DEFAULT_RULES, { minTai: 1, limit: 5, scale: "standard" });
  });

  it("keeps a choice on the device, refuses one Singapore does not offer, and resets", () => {
    const store = memory();
    const rules = createSgRules({ storage: store });
    assert.equal(rules.isDefault, true);
    assert.equal(rules.set("minTai", 2), true);
    assert.equal(rules.set("minTai", 3), true);
    assert.equal(rules.set("minTai", 4), false, "a minimum Singapore does not offer");
    assert.equal(rules.set("minTai", 2), true);
    assert.equal(rules.set("scale", "half"), true);
    assert.equal(rules.set("limit", 7), false);
    assert.equal(rules.set("scale", "double"), false, "a scale Singapore does not offer");
    assert.deepEqual(createSgRules({ storage: store }).rules, { minTai: 2, limit: 5, scale: "half" }, "a reload agrees");
    assert.equal(rules.isDefault, false);
    rules.reset();
    assert.deepEqual(createSgRules({ storage: store }).rules, SG_DEFAULT_RULES);
  });

  it("starts from the defaults on unreadable, odd or missing storage", () => {
    for (const saved of ["not json", "null", "[1]", '{"minTai":4,"limit":10}']) {
      const rules = createSgRules({ storage: memory({ [SG_RULES_KEY]: saved }) }).rules;
      assert.equal(rules.minTai, 1, saved);
      assert.equal(rules.scale, "standard", saved);
    }
    assert.equal(createSgRules({ storage: memory({ [SG_RULES_KEY]: '{"minTai":4,"limit":10}' }) }).rules.limit, 10);
    const refusing = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    const rules = createSgRules({ storage: refusing });
    assert.equal(rules.set("limit", 10), true, "the choice lasts until the page is closed");
    assert.equal(rules.rules.limit, 10);
    assert.deepEqual(createSgRules({ storage: null }).rules, SG_DEFAULT_RULES);
  });

  it("sends options the engine accepts, and reads a game's back", () => {
    const rules = createSgRules({ storage: memory() });
    rules.set("limit", 10);
    rules.set("scale", "half");
    assert.doesNotThrow(() => checkSingaporeOptions(rules.styleOptions()));
    assert.deepEqual(sgRulesOf(rules.styleOptions()), { minTai: 1, limit: 10, scale: "half" });
    assert.deepEqual(sgRulesOf(undefined), SG_DEFAULT_RULES);
    assert.deepEqual(sgRulesOf({ minTai: 2, stack: 1000 }), { minTai: 2, limit: 5, scale: "standard" }, "a saved stack is ignored");
  });

  it("are shown in the Rules tab, one style at a time, and no longer hidden in a Singapore game", () => {
    const html = readFileSync(new URL("../../app/index.html", import.meta.url), "utf8");
    const css = readFileSync(new URL("../../app/styles.css", import.meta.url), "utf8");
    const panel = html.slice(html.indexOf('id="panel-rules"'), html.indexOf("</section>", html.indexOf('id="panel-rules"')));
    for (const id of ["rules-singapore", "rules-western", "sg-min-tai", "sg-limit", "sg-scale", "sg-rules-pending"]) {
      assert.match(panel, new RegExp(`id="${id}"`), id);
    }
    for (const [id, key] of [["sg-min-tai", "minTai"], ["sg-limit", "limit"], ["sg-scale", "scale"]] as const) {
      const group = panel.slice(panel.indexOf(`id="${id}"`), panel.indexOf("</div>", panel.indexOf(`id="${id}"`)));
      assert.deepEqual([...group.matchAll(/data-sg-value="(\w+)"/g)].map((match) => match[1]), SG_CHOICES[key].map(String), id);
    }
    assert.doesNotMatch(html, /id="sg-stack"/, "no starting-stack choice");
    assert.doesNotMatch(css, /data-game="singapore"\] #tab-rules/);
  });
});
