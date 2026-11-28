/**
 * The waits preview in the state payload (`readyAfter`, src/table/session.ts):
 * on your own turn, the waits each throw would leave, for Western and
 * Singapore, and only ever for the session's own seat.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildScenario } from "../../src/table/scenarios.ts";
import { readyAfterFor, statePayload } from "../../src/table/session.ts";

const payloadOf = (name: Parameters<typeof buildScenario>[0]) => statePayload({ ...buildScenario(name), id: "g" });

describe("waits preview in the state payload", () => {
  it("Western: the throws that leave you waiting are the fishing throws", () => {
    const payload = payloadOf("fishthrow");
    assert.deepEqual(
      payload.readyAfter.map((entry) => entry.tile),
      payload.fishingDiscards.map((entry) => entry.tile),
    );
    assert.ok(payload.readyAfter.length > 0);
  });

  it("Singapore: every throw that leaves you waiting is previewed", () => {
    const payload = payloadOf("sgthrow");
    assert.ok(payload.readyAfter.length >= 2);
    for (const entry of payload.readyAfter) assert.ok(payload.view.player.hand.includes(entry.tile));
  });

  it("previews nothing off your own turn", () => {
    // Waiting between turns: no throw to preview, and nothing is sent.
    assert.deepEqual(payloadOf("wait").readyAfter, []);
    const session = buildScenario("sgthrow");
    for (const seat of ["S", "W", "N"] as const) assert.deepEqual(readyAfterFor(session.state, seat), []);
  });
});
