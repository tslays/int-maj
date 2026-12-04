/**
 * Riichi Hints (`hints.ts`): the lines nearest to a seat, from its own view
 * only, with the han the line is sure of (rules/riichi/RULES.md J-052: a
 * hand needs a yaku, so every line names one).
 */

// Registers the styles: this module reads views from the turn engine.
import "../../../../src/core/styles/index.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { viewFor } from "../../../../src/core/kernel/game/view.ts";
import { riichiHints } from "../../../../src/core/styles/riichi/hints.ts";
import { board, deal } from "./helpers.ts";

const pon = (tiles: string) => ({ kind: "pung" as const, tiles });
const chow = (tiles: string) => ({ kind: "chow" as const, tiles });

describe("Riichi hints", () => {
  it("names riichi as the yaku of a closed hand one tile from ready, with its dora", () => {
    const state = board({ seats: { S: { hand: "c2 c3 c4 o5 o6 o7 b3 b4 b5 b6 b7 o9 o9" } }, turn: "E" });
    const hints = riichiHints(viewFor(state, "S"), 7);
    const plain = hints.find((hint) => hint.id === "plain");
    assert.ok(plain !== undefined, JSON.stringify(hints));
    assert.equal(plain.name, "Riichi");
    assert.equal(plain.entry, "riichi");
    assert.equal(plain.away, 1, "ready: one tile away");
    assert.ok(plain.han !== undefined && plain.han >= 1);
    assert.equal(plain.tai, 0);
    assert.ok(plain.need.includes("b8") && plain.need.includes("b5"), "the two-sided wait's tiles");
    assert.equal(hints[0]!.away, 1, "nearest first");
  });

  it("keeps naming riichi once the hand has declared it", () => {
    const state = board({ seats: { S: { hand: "c2 c3 c4 o5 o6 o7 b3 b4 b5 b6 b7 o9 o9" } }, riichi: ["S"], turn: "E" });
    const plain = riichiHints(viewFor(state, "S"), 7).find((hint) => hint.id === "plain");
    assert.equal(plain?.entry, "riichi");
    assert.equal(plain?.name, "Riichi");
  });

  it("says a complete hand on its own turn is complete", () => {
    const state = board({ seats: { E: { hand: "c2 c3 c4 o5 o6 o7 b3 b4 b5 b6 b7 b8 o9 o9" } }, drawn: "b8" });
    const hints = riichiHints(viewFor(state, "E"), 7);
    assert.equal(hints[0]!.away, 0, JSON.stringify(hints[0]));
  });

  it("offers an open hand only lines with a yaku: a value pung, not a plain hand", () => {
    const bare = board({ seats: { S: { hand: "c2 c3 c4 o5 o6 o7 b9 b9 b1 o1", melds: [chow("b1 b2 b3")] } }, turn: "E" });
    for (const hint of riichiHints(viewFor(bare, "S"), 7)) assert.notEqual(hint.id, "plain", "no yaku: no plain line");

    const dragons = board({ seats: { S: { hand: "c2 c3 c4 o5 o6 o7 b9 b9 b1 o1", melds: [pon("dR dR dR")] } }, turn: "E" });
    const plain = riichiHints(viewFor(dragons, "S"), 7).find((hint) => hint.id === "plain");
    assert.equal(plain?.entry, "chun");
    assert.equal(plain?.name, "Yakuhai: Red dragon");
  });

  it("prices the thirteen orphans as a yakuman", () => {
    const state = board({ seats: { S: { hand: "c1 c9 o1 o9 b1 b9 wE wS wW wN dR dG dG" } }, turn: "E" });
    const kokushi = riichiHints(viewFor(state, "S"), 7).find((hint) => hint.id === "kokushi");
    assert.ok(kokushi !== undefined);
    assert.equal(kokushi.limit, true);
    assert.equal(kokushi.han, 13);
    assert.equal(kokushi.away, 1);
    assert.deepEqual(kokushi.need, ["dW"]);
  });

  it("reads the seat's own view only, and keeps to the limit", () => {
    const a = deal({ hands: { S: "c2 c3 c4 o5 o6 o7 b3 b4 b5 b6 b7 o9 o9", W: "c1 c1 c1 c9 c9 c9 o1 o1 o1 b9 b9 b9 wE" } });
    const b = deal({ hands: { S: "c2 c3 c4 o5 o6 o7 b3 b4 b5 b6 b7 o9 o9", W: "dR dR dR dG dG dG dW dW dW wN wN wN wE" } });
    assert.deepEqual(riichiHints(viewFor(a, "S"), 3), riichiHints(viewFor(b, "S"), 3), "another seat's tiles change nothing");
    assert.ok(riichiHints(viewFor(a, "S"), 2).length <= 2);
    assert.deepEqual(riichiHints(viewFor(a, "S")), riichiHints(viewFor(a, "S")), "deterministic");
  });
});
