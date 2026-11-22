/**
 * Phone discards (`app/src/phone-discards.js`) and auto zoom
 * (`app/src/auto-zoom.js`): one choice of three, Large by default, carried over
 * from the earlier Large discards switch, safe with any storage; and the moves
 * that swing the view down onto the ponds or back to your hand.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

// @ts-expect-error - a plain browser module without type declarations
const { createPhoneDiscards, PHONE_DISCARDS_KEY, LARGE_DISCARDS_KEY } = await import("../../app/src/phone-discards.js");
// @ts-expect-error - a plain browser module without type declarations
const { autoZoomStep } = await import("../../app/src/auto-zoom.js");

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("phone discards", () => {
  it("start on Large and remember the choice", () => {
    const store = memory();
    const pref = createPhoneDiscards({ storage: store });
    assert.equal(pref.id, "large");
    assert.equal(pref.large, true);
    assert.equal(pref.zoom, false);
    pref.set("zoom");
    assert.equal(store.getItem(PHONE_DISCARDS_KEY), "zoom");
    assert.equal(createPhoneDiscards({ storage: store }).zoom, true);
    pref.set("off");
    const off = createPhoneDiscards({ storage: store });
    assert.equal(off.zoom || off.large, false);
  });

  it("carry the earlier Large discards switch over", () => {
    assert.equal(createPhoneDiscards({ storage: memory({ [LARGE_DISCARDS_KEY]: "off" }) }).id, "off");
    assert.equal(createPhoneDiscards({ storage: memory({ [LARGE_DISCARDS_KEY]: "on" }) }).id, "large");
    assert.equal(createPhoneDiscards({ storage: memory({ [LARGE_DISCARDS_KEY]: "off", [PHONE_DISCARDS_KEY]: "zoom" }) }).id, "zoom");
  });

  it("stay on Large with a garbled value, no storage, or storage that refuses", () => {
    assert.equal(createPhoneDiscards({ storage: memory({ [PHONE_DISCARDS_KEY]: "maybe" }) }).id, "large");
    assert.equal(createPhoneDiscards({ storage: null }).id, "large");
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    const pref = createPhoneDiscards({ storage: refusing });
    pref.set("off");
    assert.equal(pref.id, "off", "the choice lasts for the page");
  });

  it("tell the table when the choice changes, and ignore unknown ones", () => {
    const pref = createPhoneDiscards({ storage: memory() });
    const seen: string[] = [];
    pref.onChange((id: string) => seen.push(id));
    pref.set("zoom");
    pref.set("zoom");
    pref.set("huge");
    pref.reset();
    assert.deepEqual(seen, ["zoom", "large"]);
  });
});

type Seat = { seat: string; isYou: boolean; discards: string[]; melds: { kind: string; tiles: string[] }[] };
function payload({ turn = "S", phase = "discard", mine = 0, others = 0, melds = [] as Seat["melds"], legal = [] as { type: string }[], hand = 1, outcome = null as unknown } = {}) {
  const table: Seat[] = [
    { seat: "E", isYou: true, discards: Array(mine).fill("B1"), melds },
    { seat: "S", isYou: false, discards: Array(others).fill("C1"), melds: [] },
    { seat: "W", isYou: false, discards: [], melds: [] },
    { seat: "N", isYou: false, discards: [], melds: [] },
  ];
  return { game: "g", seat: "E", view: { turn, phase, handNumber: hand }, table, legalActions: legal, outcome };
}

describe("auto zoom", () => {
  it("looks down on the ponds once your throw is down", () => {
    assert.equal(autoZoomStep(payload({ turn: "E", mine: 0 }), payload({ turn: "E", phase: "claim", mine: 1 })), "in");
  });

  it("keeps your hand when your throw at once asks more of you", () => {
    assert.equal(autoZoomStep(payload({ turn: "E" }), payload({ turn: "E", mine: 1, phase: "announce", legal: [{ type: "DeclareFishing" }, { type: "Pass" }] })), null);
  });

  it("leaves the view alone while the others draw and throw", () => {
    assert.equal(autoZoomStep(payload({ turn: "S", mine: 1 }), payload({ turn: "S", mine: 1, others: 1, phase: "claim" })), null);
  });

  it("brings your hand back for your turn", () => {
    assert.equal(autoZoomStep(payload({ turn: "N", phase: "claim", mine: 1 }), payload({ turn: "E", phase: "draw", mine: 1 })), "out");
  });

  it("brings your hand back for a call, anyone's", () => {
    const before = payload({ turn: "S", mine: 1, others: 1, phase: "claim" });
    const after = payload({ turn: "W", mine: 1, others: 0, melds: [{ kind: "pung", tiles: ["C1", "C1", "C1"] }] });
    assert.equal(autoZoomStep(before, after), "out");
  });

  it("brings your hand back for a new deal and the end of a hand", () => {
    assert.equal(autoZoomStep(null, payload()), "out");
    assert.equal(autoZoomStep(payload({ mine: 2 }), payload({ hand: 2 })), "out");
    assert.equal(autoZoomStep(payload({ mine: 2 }), payload({ mine: 2, outcome: { kind: "win" } })), "out");
  });
});
