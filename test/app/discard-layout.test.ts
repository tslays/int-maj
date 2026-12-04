/**
 * The discard layout preference (`app/src/discard-layout.ts`): a style whose rules
 * lay discards in ordered rows (Riichi) locks it to rows without losing the
 * player's own choice for the other styles.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createDiscardLayout } from "../../app/src/discard-layout.ts";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("the discard layout lock", () => {
  it("shows rows while locked and gives the chosen pile back when unlocked", () => {
    const layout = createDiscardLayout({ storage: memory() });
    layout.set("pile");
    assert.equal(layout.pile, true);
    const seen: string[] = [];
    layout.onChange((id: string) => seen.push(id));
    layout.lock(true);
    assert.equal(layout.id, "rows");
    assert.equal(layout.pile, false);
    assert.equal(layout.locked, true);
    layout.set("rows");
    layout.set("pile");
    assert.equal(layout.id, "rows");
    layout.lock(false);
    assert.equal(layout.id, "pile");
    assert.deepEqual(seen, ["rows", "pile"]);
  });

  it("does not notify when the lock changes nothing", () => {
    const layout = createDiscardLayout({ storage: memory() });
    const seen: string[] = [];
    layout.onChange((id: string) => seen.push(id));
    layout.lock(true);
    layout.lock(false);
    assert.deepEqual(seen, []);
  });
});
