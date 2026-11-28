/**
 * End of the wall (`app/src/wall-reserve.ts`, #370): dimmed by default,
 * remembered on the device, safe with missing, refusing or garbled storage,
 * and telling the table at once when it changes.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { createWallReserve, WALL_RESERVE_KEY } = await import("../../app/src/wall-reserve.ts");

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("end of the wall", () => {
  it("is dimmed by default and remembers gap and off", () => {
    const store = memory();
    const mark = createWallReserve({ storage: store });
    assert.equal(mark.id, "dim");
    for (const id of ["gap", "off", "dim"] as const) {
      mark.set(id);
      assert.equal(store.getItem(WALL_RESERVE_KEY), id);
      assert.equal(createWallReserve({ storage: store }).id, id);
    }
  });

  it("stays dimmed with a garbled value, no storage, or storage that refuses", () => {
    assert.equal(createWallReserve({ storage: memory({ [WALL_RESERVE_KEY]: "maybe" }) }).id, "dim");
    assert.equal(createWallReserve({ storage: null }).id, "dim");
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    const mark = createWallReserve({ storage: refusing });
    assert.equal(mark.id, "dim");
    mark.set("gap");
    assert.equal(mark.id, "gap");
  });

  it("tells its listeners of a change, ignores an unknown value, and resets to dim", () => {
    const mark = createWallReserve({ storage: memory() });
    const seen: string[] = [];
    mark.onChange((id) => seen.push(id));
    mark.set("gap");
    mark.set("gap");
    mark.set("sideways");
    mark.reset();
    assert.deepEqual(seen, ["gap", "dim"]);
  });
});
