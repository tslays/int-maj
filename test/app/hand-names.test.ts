/**
 * Hand names (`app/src/hand-names.ts`): Singapore's hands in English, pinyin or
 * characters. Every element the scorer can emit has a Chinese name or is
 * listed as English-only (so a new element cannot slip in unnamed), the labels
 * read as the club booklet prints them, the preference is English by default
 * and safe with missing, refusing or garbled storage, and the screens that
 * show a name (tai rows, payments, handbook search) follow it.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TAI_ELEMENTS } from "../../src/core/styles/singapore/tai.ts";

const { CHINESE_NAMES, ENGLISH_ONLY, HAND_NAMES_KEY, createHandNames, handLabel, winReason } = await import("../../app/src/hand-names.ts");
const { taiRows } = await import("../../app/src/result-singapore.ts");

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("hand names", () => {
  it("name every element the scorer can emit, or say it stays English", () => {
    for (const element of TAI_ELEMENTS) {
      const named = Object.hasOwn(CHINESE_NAMES, element.id);
      const english = ENGLISH_ONLY.includes(element.id);
      assert.ok(named !== english, `${element.id} needs a Chinese name, or a place in ENGLISH_ONLY (not both)`);
    }
    const ids = new Set(TAI_ELEMENTS.map((element) => element.id));
    for (const id of [...Object.keys(CHINESE_NAMES), ...ENGLISH_ONLY]) {
      assert.ok(id === "singapore" || ids.has(id), `${id} is not an element of tai.ts`);
    }
  });

  it("keeps every name well formed", () => {
    for (const [id, name] of Object.entries(CHINESE_NAMES) as [string, { han: string; py: string }][]) {
      assert.match(name.han, /^[一-鿿]+$/, `${id}: characters only`);
      assert.match(name.py, /^[a-zà-ÿāēīōūǎěǐǒǔǚǜ]+( [a-zà-ÿāēīōūǎěǐǒǔǚǜ]+)*$/, `${id}: lower-case pinyin, single spaces`);
    }
  });

  it("reads each mode as the booklet prints it", () => {
    assert.equal(handLabel("sequence", "Sequence Hand", "english"), "Sequence Hand");
    assert.equal(handLabel("sequence", "Sequence Hand", "pinyin"), "Pínghú");
    assert.equal(handLabel("sequence", "Sequence Hand", "characters"), "平胡 pínghú");
    assert.equal(handLabel("triplets", "Triplets Hand", "pinyin"), "Pèngpèng Hú");
    assert.equal(handLabel("lesser-sequence", "Lesser Sequence Hand", "characters"), "臭平胡 chòu pínghú");
    assert.equal(handLabel("full-flush-triplets", "Full Flush Triplets Hand", "characters"), "清一色碰碰胡 qīng yīsè pèngpèng hú");
    assert.equal(handLabel("singapore", "Winning hand", "characters"), "胡 hú");
  });

  it("leaves what has no Chinese name, and anything unknown, in English", () => {
    for (const id of ENGLISH_ONLY) {
      for (const mode of ["pinyin", "characters"] as const) assert.equal(handLabel(id, "Name", mode), "Name");
    }
    assert.equal(handLabel("no-such-hand", "Name", "characters"), "Name");
    assert.equal(handLabel(null, "Name", "pinyin"), "Name");
    assert.equal(handLabel("toString", "Name", "pinyin"), "Name", "not an inherited property");
  });

  it("is English by default and remembers a choice", () => {
    const store = memory();
    const names = createHandNames({ storage: store });
    assert.equal(names.id, "english");
    assert.equal(names.set("characters"), true);
    assert.equal(store.getItem(HAND_NAMES_KEY), "characters");
    assert.equal(createHandNames({ storage: store }).id, "characters");
    assert.equal(names.label("half-flush", "Half Flush"), "混一色 hùn yīsè");
    assert.equal(names.reset(), true);
    assert.equal(createHandNames({ storage: store }).id, "english");
  });

  it("ignores an unknown choice, and survives garbled, missing or refusing storage", () => {
    const names = createHandNames({ storage: memory() });
    assert.equal(names.set("klingon"), false);
    assert.equal(names.id, "english");
    assert.equal(createHandNames({ storage: memory({ [HAND_NAMES_KEY]: "maybe" }) }).id, "english");
    assert.equal(createHandNames({ storage: null }).id, "english");
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    const kept = createHandNames({ storage: refusing });
    assert.equal(kept.id, "english");
    kept.set("pinyin");
    assert.equal(kept.id, "pinyin", "the choice lasts until the page is closed");
  });

  it("tells its listeners", () => {
    const names = createHandNames({ storage: memory() });
    const seen: string[] = [];
    names.onChange((id: string) => seen.push(id));
    names.set("pinyin");
    names.reset();
    assert.deepEqual(seen, ["pinyin", "english"]);
  });

  it("puts the chosen name into the tai lines and keeps the tile names", () => {
    const details = {
      tai: 5,
      raw: 6,
      cap: 5,
      unit: 16,
      limit: false,
      elements: [
        { id: "animal", name: "Animal a1", tai: 1 },
        { id: "full-flush", name: "Full Flush", tai: 4 },
        { id: "fully-concealed", name: "Fully Concealed Hand", tai: 1, howWon: true as const },
      ],
    };
    assert.deepEqual(taiRows(details, "english").map((row: { what: string }) => row.what), ["Animal: Cat", "Full Flush", "Fully Concealed Hand"]);
    assert.deepEqual(taiRows(details, "pinyin").map((row: { what: string }) => row.what), ["Animal: Cat", "Qīng Yīsè", "Ménqīng"]);
    assert.deepEqual(taiRows(details, "characters").map((row: { what: string }) => row.what), ["Animal: Cat", "清一色 qīng yīsè", "门清 ménqīng"]);
  });

  it("translates the hand at the start of a payment and keeps the rest", () => {
    assert.equal(winReason("Sequence Hand, 4 tai (shooter)", "sequence", "Sequence Hand", "characters"), "平胡 pínghú, 4 tai (shooter)");
    assert.equal(winReason("Sequence Hand, 4 tai", "sequence", "Sequence Hand", "english"), "Sequence Hand, 4 tai");
    assert.equal(winReason("Cat + Mouse bite", "sequence", "Sequence Hand", "pinyin"), "Cat + Mouse bite", "other payments are left alone");
    assert.equal(winReason("Sequence Hand, 4 tai", "sequence", null, "pinyin"), "Sequence Hand, 4 tai");
  });
});
