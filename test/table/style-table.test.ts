/**
 * The table layer's per-style facts (`src/table/style-table.ts`): every style
 * the engine knows has them, and they say what the two-way checks said.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { STYLES } from "../../src/core/kernel/style.ts";
import { DEFAULT_OPTIONS as SINGAPORE_DEFAULTS } from "../../src/core/styles/singapore/options.ts";
import { TABLE_STYLES } from "../../src/table/style-table.ts";

describe("the table's style registry", () => {
  it("has an entry for every style the engine knows, and no other", () => {
    assert.deepEqual(Object.keys(TABLE_STYLES).sort(), [...STYLES].sort());
  });

  it("keeps the facts the two-way checks had", () => {
    assert.equal(TABLE_STYLES.western.catalogue, true);
    assert.equal(TABLE_STYLES.western.animals, false);
    assert.equal(TABLE_STYLES.western.optionDefaults, null);
    assert.equal(TABLE_STYLES.singapore.catalogue, false);
    assert.equal(TABLE_STYLES.singapore.animals, true);
    // The report lists Singapore's house rules in the order of its defaults.
    assert.deepEqual(Object.keys(TABLE_STYLES.singapore.optionDefaults ?? {}), Object.keys(SINGAPORE_DEFAULTS));
  });
});
