/**
 * The waits panel in the state payload (`ready`, `readyAfter`,
 * src/table/session.ts): on the review boards built for it, for Western and
 * Singapore, and only ever for the session's own seat.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildScenario } from "../../src/table/scenarios.ts";
import { readyAfterFor, readyFor, statePayload } from "../../src/table/session.ts";

const payloadOf = (name: Parameters<typeof buildScenario>[0]) => statePayload({ ...buildScenario(name), id: "g" });

describe("waits in the state payload", () => {
  it("Western: a live wait between turns, and no preview off your turn", () => {
    const payload = payloadOf("wait");
    assert.deepEqual(payload.ready?.waits.map((wait) => wait.tile), ["b8"]);
    assert.deepEqual(payload.readyAfter, []);
  });

  it("Western: the throws that leave you waiting are the fishing throws", () => {
    const payload = payloadOf("fishthrow");
    assert.equal(payload.ready, null, "fourteen tiles");
    assert.deepEqual(
      payload.readyAfter.map((entry) => entry.tile),
      payload.fishingDiscards.map((entry) => entry.tile),
    );
    assert.ok(payload.readyAfter.length > 0);
  });

  it("Singapore: a wait with a tile that completes the shape for no tai", () => {
    const payload = payloadOf("sgready");
    const notes = payload.ready?.waits.map((wait) => wait.note);
    assert.ok(notes?.includes("under 1 tai"));
    assert.ok(payload.ready?.waits.some((wait) => wait.onDiscard?.value.kind === "tai"));
  });

  it("Singapore: every throw that leaves you waiting is previewed", () => {
    const payload = payloadOf("sgthrow");
    assert.ok(payload.readyAfter.length >= 2);
    for (const entry of payload.readyAfter) assert.ok(payload.view.player.hand.includes(entry.tile));
  });

  it("works out nothing for another seat's tiles", () => {
    const session = buildScenario("sgthrow");
    // Off their turn the other seats have no preview, and the session's seat is the only one sent.
    for (const seat of ["S", "W", "N"] as const) assert.deepEqual(readyAfterFor(session.state, seat), []);
    assert.equal(readyFor({ ...session.state, phase: "finished" }, session.seat), null);
  });
});
