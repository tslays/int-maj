/**
 * The moments of Riichi's core loop (`app/src/riichi-moments.ts`): who has just
 * declared, whether you are in riichi, and when riichi is on offer.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StatePayload } from "engine";
import { inRiichi, newDeclarations, riichiOffered } from "../../app/src/riichi-moments.ts";

function table(options: { riichi?: string[]; declaring?: string; discards?: number; melds?: boolean; hand?: number; game?: string; actions?: string[]; seat?: string } = {}): StatePayload {
  const seats = ["E", "S", "W", "N"];
  return {
    game: options.game ?? "g1",
    style: "riichi",
    seat: options.seat ?? "E",
    view: {
      handNumber: options.hand ?? 1,
      styleTable: {
        riichi: Object.fromEntries((options.riichi ?? []).map((seat) => [seat, { double: false, sideways: 0 }])),
        ...(options.declaring === undefined ? {} : { declaring: options.declaring }),
      },
    },
    legalActions: (options.actions ?? []).map((type) => ({ type })),
    table: seats.map((seat) => ({ seat, discards: Array(options.discards ?? 3).fill("c1"), melds: options.melds && seat === "W" ? [{}] : [] })),
  } as unknown as StatePayload;
}

describe("riichi moments", () => {
  it("sees a seat declare when its declaring discard appears, once", () => {
    const before = table({});
    const declaring = table({ declaring: "S" });
    assert.deepEqual(newDeclarations(before, declaring).map((item) => item.seat), ["S"]);
    // The declaration standing later is not a second moment.
    assert.deepEqual(newDeclarations(declaring, table({ riichi: ["S"] })), []);
    // Nor is a seat already in riichi.
    assert.deepEqual(newDeclarations(table({ riichi: ["S"] }), table({ riichi: ["S"], discards: 4 })), []);
  });

  it("names a declaration with the first discard and no calls a double riichi", () => {
    assert.equal(newDeclarations(table({ discards: 0 }), table({ declaring: "W", discards: 1 }))[0]!.double, true);
    assert.equal(newDeclarations(table({}), table({ declaring: "W", discards: 4 }))[0]!.double, false);
    assert.equal(newDeclarations(table({ discards: 0 }), table({ declaring: "W", discards: 1, melds: true }))[0]!.double, false);
  });

  it("celebrates nothing for a new hand, a resumed game or another game", () => {
    assert.deepEqual(newDeclarations(null, table({ riichi: ["S"] })), []);
    assert.deepEqual(newDeclarations(table({ hand: 1 }), table({ hand: 2, declaring: "S" })), []);
    assert.deepEqual(newDeclarations(table({ game: "a" }), table({ game: "b", declaring: "S" })), []);
  });

  it("knows when you are in riichi, and when riichi is on offer", () => {
    assert.equal(inRiichi(table({ riichi: ["E"] })), true);
    assert.equal(inRiichi(table({ declaring: "E" })), true);
    assert.equal(inRiichi(table({ riichi: ["S"] })), false);
    assert.equal(inRiichi(null), false);
    assert.equal(riichiOffered(table({ actions: ["Discard", "Riichi"] })), true);
    assert.equal(riichiOffered(table({ actions: ["Discard"] })), false);
  });
});
