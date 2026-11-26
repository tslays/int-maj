import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { continueNote } from "../../app/src/start-note.ts";
import type { StatePayload } from "../../src/table/app-types.ts";
import { stub } from "../helpers/stub.ts";


describe("the Continue card", () => {
  it("names the style, the round, the hand and your points", () => {
    const payload = stub<StatePayload>({ seat: "S", view: { prevailingWind: "E", handNumber: 3 } });
    assert.equal(continueNote(payload, { E: 0, S: 16400, W: 0, N: 0 }), "Western · East round · hand 3 · 16,400 points");
    assert.equal(
      continueNote(stub<StatePayload>({ seat: "E", view: { prevailingWind: "N", handNumber: 12 } }), { E: 9500, S: 0, W: 0, N: 0 }),
      "Western · North round · hand 12 · 9,500 points",
    );
  });

  it("counts units at a Singapore table", () => {
    const payload = stub<StatePayload>({ style: "singapore", seat: "W", view: { prevailingWind: "S", handNumber: 7 } });
    assert.equal(continueNote(payload, { E: 0, S: 0, W: 212, N: 0 }), "Singapore · South round · hand 7 · 212 units");
    const western = stub<StatePayload>({ style: "western", seat: "E", view: { prevailingWind: "E", handNumber: 1 } });
    assert.equal(continueNote(western, { E: 16000, S: 0, W: 0, N: 0 }), "Western · East round · hand 1 · 16,000 points");
  });
});
