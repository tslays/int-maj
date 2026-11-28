/**
 * The waits panel's words (`app/src/ready.ts`, pure) and its setting
 * (`app/src/show-waits.ts`): what the panel says for each kind of wait, when
 * it shows at all, and the preview on a lifted tile.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ReadyView, StatePayload } from "../../src/table/app-types.ts";
import { callWait, readyHeading, readyModel, readyThrows, valueWords, waitNow, waitTab, widthOf } from "../../app/src/ready.ts";
import { createShowWaits, SHOW_WAITS_KEY } from "../../app/src/show-waits.ts";
import { stub } from "../helpers/stub.ts";

const SEQUENCE = { name: "Sequence Hand", id: "sequence", value: { kind: "tai", tai: 4, limit: false } } as const;
const SG_READY: ReadyView = {
  waits: [
    { tile: "b2", unseen: 3, onDiscard: SEQUENCE, selfDrawn: SEQUENCE, note: null },
    { tile: "b4", unseen: 0, onDiscard: null, selfDrawn: null, note: "under 1 tai" },
    { tile: "b5", unseen: 4, onDiscard: null, selfDrawn: SEQUENCE, note: "not off a discard until your next turn" },
  ],
};
const BURIED = { name: "Buried Treasure", id: "buried-treasure", value: { kind: "points", tier: "calculate", points: 1408 } } as const;
const GRAND = { name: "Grand Sequence", id: "grand-sequence", value: { kind: "points", tier: "half", points: 500 } } as const;
const WESTERN_READY: ReadyView = {
  waits: [
    { tile: "c1", unseen: 2, onDiscard: null, selfDrawn: BURIED, note: null },
    { tile: "dW", unseen: 1, onDiscard: GRAND, selfDrawn: BURIED, note: null },
  ],
};

function payload(style: string, ready: ReadyView | null, extra: Record<string, unknown> = {}) {
  return stub<StatePayload>({ style, seat: "E", view: { phase: "discard", turn: "S" }, ready, readyAfter: [], ...extra });
}

describe("waits panel words", () => {
  it("words each kind of value", () => {
    assert.equal(valueWords({ kind: "tai", tai: 2, limit: false }), "2 tai");
    assert.equal(valueWords({ kind: "tai", tai: 5, limit: true }), "Limit · 5 tai");
    assert.equal(valueWords({ kind: "points", tier: "calculate", points: 1408 }), "1,408");
    assert.equal(valueWords({ kind: "points", tier: "half", points: 500 }), "500");
    assert.equal(valueWords({ kind: "points", tier: "limit", points: null }), "Limit");
  });

  it("tags a win, a no-win, a self-draw-only and a barred tile", () => {
    const model = readyModel(payload("singapore", SG_READY), true, null, "english", SG_READY)!;
    assert.equal(model.mode, "choice");
    assert.deepEqual(
      model.rows.map((row) => [row.tile, row.tag, row.value, row.hand]),
      [
        ["b2", null, "4 tai", "Sequence Hand"],
        ["b4", "no-win", null, null],
        ["b5", "barred", "4 tai", "Sequence Hand"],
      ],
    );
    assert.equal(model.rows[1]!.note, "Under 1 tai");
    assert.equal(model.rows[2]!.note, "Not off a discard until your next turn");
    // Only winning tiles count towards what is left.
    assert.equal(model.total, 7);
    assert.equal(readyHeading(model), "Waiting · 7 left");
  });

  it("tells a tile barred until the next turn from one a discard never wins", () => {
    const under = { ...SG_READY.waits[2]!, note: "under 1 tai off a discard" };
    const model = readyModel(payload("singapore", null), true, null, "english", { waits: [under, SG_READY.waits[2]!] })!;
    assert.deepEqual(model.rows.map((row) => row.tag), ["self-draw", "barred"]);
  });

  it("says when a self-drawn win pays differently, and a draw-only hand", () => {
    const model = readyModel(payload("western", WESTERN_READY), true, null, "english", WESTERN_READY)!;
    assert.equal(model.rows[0]!.tag, "self-draw");
    assert.equal(model.rows[0]!.note, "Self-draw only");
    assert.equal(model.rows[1]!.value, "500");
    assert.equal(model.rows[1]!.note, "1,408 self-drawn");
  });

  it("names Singapore hands in the chosen names, Western ones in English", () => {
    const sg = readyModel(payload("singapore", SG_READY), true, null, "pinyin", SG_READY)!;
    assert.notEqual(sg.rows[0]!.hand, "Sequence Hand");
    const west = readyModel(payload("western", WESTERN_READY), true, null, "pinyin", WESTERN_READY)!;
    assert.equal(west.rows[1]!.hand, "Grand Sequence");
  });

  it("says when the hand only looks ready", () => {
    const model = readyModel(payload("singapore", null), true, null, "english", { waits: [SG_READY.waits[1]!] })!;
    assert.equal(model.wins, false);
    assert.equal(readyHeading(model), "Looks ready: no win");
  });

  it("shows nothing on its own between turns, with Show waits off, or the hand over", () => {
    assert.equal(readyModel(payload("singapore", SG_READY), true, null), null, "a wait alone shows nothing until a choice");
    assert.equal(readyModel(payload("singapore", SG_READY), false, null, "english", SG_READY), null);
    assert.equal(readyModel(stub<StatePayload>({ style: "western", view: { phase: "finished" }, ready: WESTERN_READY }), true, null), null);
    assert.equal(readyModel(null, true, null), null);
  });

  it("previews the lifted tile's throw, and only a throw that leaves you waiting", () => {
    const after = payload("western", null, { view: { phase: "discard", turn: "E" }, readyAfter: [{ tile: "o5", ready: WESTERN_READY }] });
    const model = readyModel(after, true, "o5")!;
    assert.equal(model.mode, "preview");
    assert.equal(model.throwing, "o5");
    assert.equal(readyHeading(model), "After this throw · 3 left");
    assert.equal(readyModel(after, true, "c9"), null);
    assert.deepEqual([...readyThrows(after, true)], ["o5"]);
    assert.deepEqual([...readyThrows(after, false)], []);
  });
});

describe("wait tabs on the choices", () => {
  it("compares the wait a choice leaves with the one you have", () => {
    const now = widthOf(SG_READY);
    assert.equal(now, 7, "the no-win tile does not count");
    assert.deepEqual(waitTab(SG_READY, now), { text: "wait 7", tone: "same" });
    assert.deepEqual(waitTab(WESTERN_READY, now), { text: "wait 3 \u25bc", tone: "fewer" });
    assert.deepEqual(waitTab({ waits: [{ ...SG_READY.waits[0]!, unseen: 9 }] }, now), { text: "wait 9 \u25b2", tone: "more" });
    assert.deepEqual(waitTab(null, now), { text: "no wait", tone: "none" });
    assert.deepEqual(waitTab({ waits: [SG_READY.waits[1]!] }, now), { text: "no wait", tone: "none" }, "a no-win wait is none");
  });

  it("finds a call's wait in the payload, and the wait you have now", () => {
    const chow = { type: "Claim", seat: "E", kind: "chow", tiles: ["b3", "b4", "b5"] } as const;
    const other = { type: "Claim", seat: "E", kind: "chow", tiles: ["b4", "b5", "b6"] } as const;
    const answer = payload("singapore", SG_READY, { readyAfterCalls: [{ call: chow, ready: WESTERN_READY, throw: "b4" }, { call: other, ready: null, throw: null }] });
    assert.equal(callWait(answer, chow), WESTERN_READY);
    assert.equal(callWait(answer, other), null);
    assert.equal(callWait(answer, { type: "Pass", seat: "E" }), undefined);
    assert.equal(waitNow(answer), 7);
    assert.equal(waitNow(payload("western", null, { readyAfter: [{ tile: "o5", ready: WESTERN_READY }] })), 3);
  });
});

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("Show waits setting", () => {
  it("is on by default, remembered, and tells the table", () => {
    const storage = memory();
    const waits = createShowWaits({ storage });
    assert.equal(waits.on, true);
    const heard: boolean[] = [];
    waits.onChange((on) => heard.push(on));
    waits.set(false);
    assert.equal(storage.getItem(SHOW_WAITS_KEY), "off");
    assert.equal(createShowWaits({ storage }).on, false);
    waits.reset();
    assert.equal(waits.on, true);
    assert.deepEqual(heard, [false, true]);
  });

  it("is on with no storage or a refusing one", () => {
    assert.equal(createShowWaits({ storage: null }).on, true);
    const refusing = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    const waits = createShowWaits({ storage: refusing });
    assert.equal(waits.on, true);
    waits.set(false);
    assert.equal(waits.on, false);
  });
});
