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
const { createAutoZoom } = await import("../../app/src/auto-zoom.js");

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

type Meld = { kind: string; tiles: string[] };
type Seat = { seat: string; isYou: boolean; discards: string[]; melds: Meld[] };
const PUNG: Meld = { kind: "pung", tiles: ["B1", "B1", "B1"] };
function payload({ turn = "S", phase = "discard", mine = 0, others = 0, myMelds = [] as Meld[], theirMelds = [] as Meld[], legal = [] as { type: string }[], hand = 1, outcome = null as unknown } = {}) {
  const table: Seat[] = [
    { seat: "E", isYou: true, discards: Array(mine).fill("B1"), melds: myMelds },
    { seat: "S", isYou: false, discards: Array(others).fill("C1"), melds: theirMelds },
    { seat: "W", isYou: false, discards: [], melds: [] },
    { seat: "N", isYou: false, discards: [], melds: [] },
  ];
  return { game: "g", seat: "E", view: { turn, phase, handNumber: hand }, table, legalActions: legal, outcome };
}

/** The views a run of payloads gives, one per move after the first. */
function run(...payloads: ReturnType<typeof payload>[]) {
  const zoom = createAutoZoom();
  return payloads.slice(1).map((next, index) => zoom.step(payloads[index], next));
}

describe("auto zoom", () => {
  const yourThrow = payload({ turn: "E", mine: 0 });
  const window = payload({ turn: "E", phase: "claim", mine: 1 });

  it("looks down on the ponds once your throw's claim window closes without a call", () => {
    assert.deepEqual(run(yourThrow, window, payload({ turn: "S", phase: "draw", mine: 1 })), [null, "in"]);
  });

  it("shows another player's call of your throw, then the ponds once the caller has thrown", () => {
    const called = payload({ turn: "S", mine: 0, theirMelds: [PUNG] });
    const callerThrew = payload({ turn: "S", phase: "claim", mine: 0, others: 1, theirMelds: [PUNG] });
    const nextDraw = payload({ turn: "W", phase: "draw", mine: 0, others: 1, theirMelds: [PUNG] });
    assert.deepEqual(run(yourThrow, window, called, callerThrew, nextDraw), [null, "out", null, "in"]);
  });

  it("keeps your hand after your own call, until your throw", () => {
    const before = payload({ turn: "S", phase: "claim", others: 1 });
    const yourCall = payload({ turn: "E", phase: "discard", others: 0, myMelds: [PUNG] });
    const later = payload({ turn: "W", phase: "draw", mine: 0, others: 0, myMelds: [PUNG] });
    assert.deepEqual(run(before, yourCall, later), ["out", null]);
  });

  it("keeps your hand when your throw at once asks more of you", () => {
    const fishing = payload({ turn: "E", phase: "announce", mine: 1, legal: [{ type: "DeclareFishing" }, { type: "Pass" }] });
    assert.deepEqual(run(yourThrow, fishing), [null]);
  });

  it("leaves the view alone while the others draw and throw", () => {
    const zoom = createAutoZoom();
    assert.equal(zoom.step(payload({ turn: "S", mine: 1 }), payload({ turn: "S", mine: 1, others: 1, phase: "claim" })), null);
    assert.equal(zoom.step(payload({ turn: "S", mine: 1, others: 1, phase: "claim" }), payload({ turn: "W", mine: 1, others: 1, phase: "draw" })), null);
  });

  it("goes back to the ponds after you pass on an offered call", () => {
    const zoom = createAutoZoom();
    zoom.want();
    assert.equal(zoom.step(payload({ turn: "S", phase: "claim", others: 1 }), payload({ turn: "W", phase: "draw", others: 1 })), "in");
  });

  it("brings your hand back for your turn, once the throw before it has been seen", () => {
    assert.deepEqual(run(payload({ turn: "N", phase: "claim", mine: 1 }), payload({ turn: "E", phase: "draw", mine: 1 })), ["late"]);
  });

  it("brings your hand back for a new deal and the end of a hand", () => {
    const zoom = createAutoZoom();
    assert.equal(zoom.step(null, payload()), "out");
    assert.equal(zoom.step(payload({ mine: 2 }), payload({ hand: 2 })), "out");
    assert.equal(zoom.step(payload({ mine: 2 }), payload({ mine: 2, outcome: { kind: "win" } })), "out");
  });
});
