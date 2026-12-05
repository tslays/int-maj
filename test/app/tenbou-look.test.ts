/**
 * The point sticks preference (`app/src/tenbou-look.ts`): coloured by default,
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
  it("is coloured until the player chooses, and keeps the choice", () => {
    const storage = memory();
    const look = createTenbouLook({ storage });
    assert.equal(look.id, "coloured");
    const seen: string[] = [];
    look.onChange((id: string) => seen.push(id));
    look.set("classic");
    look.set("classic");
    assert.equal(look.id, "classic");
    assert.equal(createTenbouLook({ storage }).id, "classic");
    look.set("neon");
    assert.equal(look.id, "classic", "an unknown look is ignored");
    look.reset();
    assert.deepEqual(seen, ["classic", "coloured"]);
  });

  it("reads garbled storage as coloured", () => {
    assert.equal(createTenbouLook({ storage: memory({ "int-maj.tenbou-look": "???" }) }).id, "coloured");
  });
});
