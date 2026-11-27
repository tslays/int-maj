/**
 * The index of all hands for Singapore (`hand-index.ts`) and the scoring
 * (`tai.ts`, `play.ts`) must not drift apart: every element id the scorer can
 * emit is listed, with the name, tai and limit the code gives it, and every
 * example hand scores the hand it stands for.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { INDEXED_IDS, SINGAPORE_HAND_GROUPS, SINGAPORE_HANDS, singaporeHandIndex } from "../../../../src/core/styles/singapore/hand-index.ts";
import { scoreWin, TAI_CAP, TAI_ELEMENTS } from "../../../../src/core/styles/singapore/tai.ts";
import { board, type SeatSetup } from "./helpers.ts";

const read = (name: string): string => readFileSync(new URL(`../../../../src/core/styles/singapore/${name}`, import.meta.url), "utf8");
const taiSource = read("tai.ts");
const playSource = read("play.ts");

/** Every way the sources put an element on a win: `{ id: "x", name: "N", tai: 1 ...}` and `LIMIT(cap, "x", "N", ...)`. */
function emitted(): { id: string; name: string | null; tai: number | null; limit: boolean }[] {
  const found: { id: string; name: string | null; tai: number | null; limit: boolean }[] = [];
  for (const match of taiSource.matchAll(/\{\s*id:\s*"([a-z-]+)",\s*name:\s*("[^"]*"|`[^`]*`)[^}]*?\btai:\s*(\d+)/g)) {
    found.push({ id: match[1]!, name: match[2]!.startsWith('"') ? match[2]!.slice(1, -1) : null, tai: Number(match[3]), limit: false });
  }
  for (const match of taiSource.matchAll(/LIMIT\(cap,\s*"([a-z-]+)",\s*"([^"]+)"/g)) {
    found.push({ id: match[1]!, name: match[2]!, tai: null, limit: true });
  }
  // The two flower limit hands, which play.ts settles itself (S-035).
  for (const match of playSource.matchAll(/limit\("([a-z-]+)",\s*"([^"]+)"\)/g)) {
    found.push({ id: match[1]!, name: match[2]!, tai: null, limit: true });
  }
  return found;
}

describe("the Singapore index of all hands", () => {
  it("the sources really are read: a known set of ids is found", () => {
    const ids = new Set(emitted().map((entry) => entry.id));
    for (const id of ["animal", "sequence", "pure-green", "thirteen-wonders", "kong-on-kong", "last-tile", "eight-flowers", "robbing-the-eighth"]) {
      assert.ok(ids.has(id), `${id} is found in the sources`);
    }
    assert.ok(ids.size >= 30, `${ids.size} ids found`);
  });

  it("lists every element id tai.ts can emit", () => {
    const listed = new Set(SINGAPORE_HANDS.map((hand) => hand.id));
    for (const entry of emitted()) assert.ok(listed.has(entry.id), `${entry.id} can be emitted but is not in the index`);
  });

  it("lists nothing the scorer cannot emit", () => {
    const real = new Set(emitted().map((entry) => entry.id));
    for (const hand of SINGAPORE_HANDS) assert.ok(real.has(hand.id), `${hand.id} is in the index but no code emits it`);
  });

  it("gives each element the name, tai and limit the code gives it", () => {
    const byId = new Map(TAI_ELEMENTS.map((element) => [element.id, element]));
    for (const entry of emitted()) {
      const element = byId.get(entry.id)!;
      if (entry.name !== null) assert.equal(element.name, entry.name, `${entry.id}: name`);
      if (entry.limit) {
        // Pure Green is 4 tai by default and the limit under H-6: its list entry is the default.
        if (!emitted().some((other) => other.id === entry.id && !other.limit)) assert.equal(element.limit, true, `${entry.id}: limit`);
      } else {
        assert.equal(element.tai, entry.tai, `${entry.id}: tai`);
        assert.equal(element.limit, undefined, `${entry.id}: not a limit hand`);
      }
    }
    for (const element of TAI_ELEMENTS.filter((entry) => entry.limit === true)) assert.equal(element.tai, TAI_CAP, `${element.id}: a limit hand is the cap`);
  });

  it("has a line and tiles for every element, filed under a heading, and nothing twice", () => {
    assert.deepEqual([...INDEXED_IDS].sort(), TAI_ELEMENTS.map((element) => element.id).sort());
    assert.equal(new Set(SINGAPORE_HANDS.map((hand) => hand.id)).size, SINGAPORE_HANDS.length);
    const headings = new Set(SINGAPORE_HAND_GROUPS.map((group) => group.id));
    for (const hand of SINGAPORE_HANDS) {
      assert.ok(headings.has(hand.group), `${hand.id}: heading`);
      assert.ok(hand.text.length > 10 && hand.text.length <= 220, `${hand.id}: a short line`);
      assert.ok(hand.example.length > 0 && hand.example.every((key) => /^(?:[bco][1-9]|w[ESWN]|d[RGW]|[fs][1-4]|a[1-4])$/.test(key)), `${hand.id}: tiles`);
    }
    // Every heading is used.
    for (const group of SINGAPORE_HAND_GROUPS) assert.ok(SINGAPORE_HANDS.some((hand) => hand.group === group.id), `${group.id} is empty`);
  });

  it("files limit hands under Limit hands and how-you-win elements under How you win", () => {
    for (const hand of SINGAPORE_HANDS) {
      if (hand.group === "limit") assert.equal(hand.limit, true, `${hand.id}`);
      if (hand.limit === true) assert.equal(hand.group, "limit", `${hand.id}`);
      if (hand.group === "won") assert.equal(hand.howWon, true, `${hand.id}`);
    }
  });

  it("is what the api serves", () => {
    assert.deepEqual(JSON.parse(JSON.stringify(singaporeHandIndex())), JSON.parse(JSON.stringify({ style: "singapore", groups: SINGAPORE_HAND_GROUPS, hands: SINGAPORE_HANDS })));
  });
});

/**
 * The winning tile (and the draw) that completes each example hand. A hand's
 * example is its 14 tiles then any bonus tiles it needs; scoring it on East's
 * seat in the East round must name the hand.
 */
const WINS: Readonly<Record<string, { tile: string; selfDrawn?: true }>> = {
  "lesser-sequence": { tile: "b1" },
  sequence: { tile: "b1" },
  triplets: { tile: "c9" },
  "half-flush": { tile: "b5" },
  "full-flush": { tile: "b9" },
  "mixed-terminals": { tile: "dR" },
  "pure-green": { tile: "dG" },
  "three-lesser-scholars": { tile: "c7" },
  "four-lesser-blessings": { tile: "b4" },
  "full-flush-sequence": { tile: "b5" },
  "full-flush-triplets": { tile: "b9" },
  "pure-terminals": { tile: "c9" },
  "all-honours": { tile: "wN" },
  "three-great-scholars": { tile: "c5" },
  "four-great-blessings": { tile: "b2" },
  "nine-gates": { tile: "b5" },
  "thirteen-wonders": { tile: "dW" },
  "hidden-treasure": { tile: "dR", selfDrawn: true },
  // East deals in these boards, so the dealer's own draw on the dealt tiles is the Heavenly Hand.
  heavenly: { tile: "dR", selfDrawn: true },
  "fully-concealed": { tile: "dR", selfDrawn: true },
};

describe("the example hands of the Singapore index", () => {
  for (const [id, win] of Object.entries(WINS)) {
    it(`${id}: its example scores it`, () => {
      const hand = SINGAPORE_HANDS.find((entry) => entry.id === id)!;
      const bonus = hand.example.filter((key) => /^[fsa][1-4]$/.test(key));
      const tiles = hand.example.filter((key) => !/^[fsa][1-4]$/.test(key));
      assert.equal(tiles.length, 14, "14 tiles");
      const setup: SeatSetup = {
        hand: tiles.join(" "),
        flowers: bonus.filter((key) => key[0] === "f").join(" "),
        seasons: bonus.filter((key) => key[0] === "s").join(" "),
      };
      const score = scoreWin(board({ E: setup }), "E", { concealed: tiles, winningTile: win.tile, selfDrawn: win.selfDrawn === true });
      assert.notEqual(score, null, "a winning hand");
      assert.ok(score!.elements.some((element) => element.id === id), `${id} among ${score!.elements.map((element) => element.id).join(", ")}`);
      if (hand.limit === true) assert.equal(score!.limit, true, "scores the limit");
    });
  }

  it("Eighteen Arhats: four kongs and a pair score the limit", () => {
    const hand = SINGAPORE_HANDS.find((entry) => entry.id === "eighteen-arhats")!;
    assert.equal(hand.example.length, 18);
    const kong = (key: string) => ({ kind: "kong" as const, tiles: `${key} ${key} ${key} ${key}`, exposed: true });
    const keys = ["b2", "c5", "o8", "dR"];
    assert.deepEqual(hand.example.slice(0, 16), keys.flatMap((key) => [key, key, key, key]));
    const state = board({ E: { hand: hand.example.slice(16).join(" "), melds: keys.map(kong) } });
    const score = scoreWin(state, "E", { concealed: hand.example.slice(16), winningTile: "b9", selfDrawn: false });
    assert.ok(score?.elements.some((element) => element.id === "eighteen-arhats"));
    assert.equal(score?.limit, true);
  });

  it("the bonus tiles of the bonus entries score as the line says", () => {
    const own = scoreWin(board({ E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9", flowers: "f1", seasons: "s1" } }), "E", {
      concealed: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9".split(" "),
      winningTile: "b1",
      selfDrawn: false,
    });
    assert.equal(own?.elements.filter((element) => element.id === "own-flower").length, 2, "both own flowers: 2 tai");
    const animals = scoreWin(board({ E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9", animals: "a1 a2 a3 a4" } }), "E", {
      concealed: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9".split(" "),
      winningTile: "b1",
      selfDrawn: false,
    });
    assert.equal(animals?.elements.filter((element) => element.id === "animal").length, 4);
    assert.equal(animals?.elements.some((element) => element.id === "all-animals"), true);
  });
});
