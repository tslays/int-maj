/**
 * The point sticks preference (`app/src/tenbou-look.ts`): classic by default,
 * remembered once chosen, and the table told when it changes.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createTenbouLook } from "../../app/src/tenbou-look.ts";

function memory(start: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(start));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("the point sticks setting", () => {
  it("is classic until the player chooses, and keeps the choice", () => {
    const storage = memory();
    const look = createTenbouLook({ storage });
    assert.equal(look.id, "classic");
    const seen: string[] = [];
    look.onChange((id: string) => seen.push(id));
    look.set("coloured");
    look.set("coloured");
    assert.equal(look.id, "coloured");
    assert.equal(createTenbouLook({ storage }).id, "coloured");
    look.set("neon");
    assert.equal(look.id, "coloured", "an unknown look is ignored");
    look.reset();
    assert.deepEqual(seen, ["coloured", "classic"]);
  });

  it("reads garbled storage as classic", () => {
    assert.equal(createTenbouLook({ storage: memory({ "int-maj.tenbou-look": "???" }) }).id, "classic");
  });
});
