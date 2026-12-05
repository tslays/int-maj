/**
 * How Riichi lays a called set (`app/src/meld-shape.ts`): the called tile
 * sideways at the left, middle or right to say whom it came from, a called
 * kan the same with four tiles, an added kan with its fourth tile stacked on
 * the sideways one, a closed kan with its ends face down.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { columnsOf, meldColumns, sideOf } from "../../app/src/meld-shape.ts";

/** A compact picture of columns: "[5]" sideways, "5" upright, "x" face down, "[5+5]" a sideways tile with its added tile. */
const picture = (columns: ReturnType<typeof meldColumns>): string =>
  columns.map((column) => (column.key === null ? "x" : column.over !== undefined ? `[${column.key}+${column.over}]` : column.turned ? `[${column.key}]` : column.key)).join(" ");

describe("which side a set was called from", () => {
  it("reads the seat before you as your left, across as across, and the seat after you as your right", () => {
    assert.equal(sideOf("S", "E"), "left");
    assert.equal(sideOf("E", "N"), "left");
    assert.equal(sideOf("E", "W"), "across");
    assert.equal(sideOf("E", "S"), "right");
    assert.equal(sideOf("N", "E"), "right");
  });
});

describe("the shape of a called set", () => {
  it("lays a chi with the called tile first, sideways, whatever its place in the run", () => {
    assert.equal(picture(meldColumns({ kind: "chow", tiles: ["o4", "o5", "o6"], called: "o5" }, "left")), "[o5] o4 o6");
    assert.equal(picture(meldColumns({ kind: "chow", tiles: ["o4", "o5", "o6"], called: "o6" }, "left")), "[o6] o4 o5");
    // A chi only ever comes from the left, so a stray side changes nothing.
    assert.equal(picture(meldColumns({ kind: "chow", tiles: ["o4", "o5", "o6"], called: "o4" }, "right")), "[o4] o5 o6");
  });

  it("lays a pon with the called tile left, middle or right by whom it came from", () => {
    const pon = { kind: "pung" as const, tiles: ["c3", "c3", "c3"], called: "c3" };
    assert.equal(picture(meldColumns(pon, "left")), "[c3] c3 c3");
    assert.equal(picture(meldColumns(pon, "across")), "c3 [c3] c3");
    assert.equal(picture(meldColumns(pon, "right")), "c3 c3 [c3]");
  });

  it("shows which five was called: a red five called sits sideways among plain ones", () => {
    const pon = { kind: "pung" as const, tiles: ["o0", "o5", "o5"], called: "o0" };
    assert.equal(picture(meldColumns(pon, "across")), "o5 [o0] o5");
  });

  it("lays a called kan with four tiles: the called one first, second (from across) or last", () => {
    const kan = { kind: "kong" as const, tiles: ["b7", "b7", "b7", "b7"], called: "b7" };
    assert.equal(picture(meldColumns(kan, "left")), "[b7] b7 b7 b7");
    assert.equal(picture(meldColumns(kan, "across")), "b7 [b7] b7 b7");
    assert.equal(picture(meldColumns(kan, "right")), "b7 b7 b7 [b7]");
  });

  it("stacks an added kan's fourth tile on the pon's sideways tile, on the side it was called from", () => {
    const added = { kind: "kong" as const, tiles: ["b7", "b7", "b7", "b0"], called: "b7", added: "b0" };
    assert.equal(picture(meldColumns(added, "left")), "[b7+b0] b7 b7");
    assert.equal(picture(meldColumns(added, "across")), "b7 [b7+b0] b7");
    assert.equal(picture(meldColumns(added, "right")), "b7 b7 [b7+b0]");
  });

  it("lays a closed kan with its two ends face down and its middle two up, a red five showing", () => {
    assert.equal(picture(meldColumns({ kind: "kong", tiles: ["dR", "dR", "dR", "dR"], exposed: false }, null)), "x dR dR x");
    assert.equal(picture(meldColumns({ kind: "kong", tiles: ["o5", "o5", "o5", "o0"], exposed: false }, null)), "x o0 o5 x");
  });

  it("reads a set's side from who threw the tile, and a set with no record as called from across (a chi from the left)", () => {
    assert.equal(picture(columnsOf({ kind: "pung", tiles: ["c3", "c3", "c3"], exposed: true, from: "W", called: "c3" }, "E")), "c3 [c3] c3");
    assert.equal(picture(columnsOf({ kind: "pung", tiles: ["c3", "c3", "c3"], exposed: true, from: "S", called: "c3" }, "E")), "c3 c3 [c3]");
    assert.equal(picture(columnsOf({ kind: "pung", tiles: ["c3", "c3", "c3"], exposed: true }, "E")), "c3 [c3] c3");
    assert.equal(picture(columnsOf({ kind: "chow", tiles: ["o4", "o5", "o6"], exposed: true }, "E")), "[o4] o5 o6");
    assert.equal(picture(columnsOf({ kind: "kong", tiles: ["dR", "dR", "dR", "dR"], exposed: false }, "E")), "x dR dR x");
  });
});
