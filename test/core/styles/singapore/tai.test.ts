/**
 * Singapore tai (rules/singapore/RULES.md Part II): each row of the summary
 * table, the minimum of 1 tai, the cap of 5, and the payment table (S-101).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { scoreWin, unitFor } from "../../../../src/core/styles/singapore/tai.ts";
import { board, type SeatSetup } from "./helpers.ts";

/**
 * East's tai winning `tile` (already in `hand`), on a discard unless `selfDrawn`.
 * West has discarded, so East's win is an ordinary one and not the Heavenly Hand (S-090).
 */
function tai(setup: SeatSetup, tile: string, selfDrawn = false, styleOptions?: Record<string, unknown>): number | null {
  const state = board({ E: setup, W: { discards: "c5" } }, styleOptions === undefined ? {} : { styleOptions });
  const hand = (setup.hand ?? "").trim().split(/\s+/);
  const score = scoreWin(state, "E", { concealed: hand, winningTile: tile, selfDrawn });
  return score === null ? null : score.tai;
}

function ids(setup: SeatSetup, tile: string, selfDrawn = false): string[] {
  const state = board({ E: setup, W: { discards: "c5" } });
  const hand = (setup.hand ?? "").trim().split(/\s+/);
  return scoreWin(state, "E", { concealed: hand, winningTile: tile, selfDrawn })?.elements.map((e) => e.id) ?? [];
}

describe("Singapore tai", () => {
  it("Sequence Hand: 4 tai on a two-sided wait, nothing on a closed wait (S-070, S-051)", () => {
    // 23 waiting on 1/4: two-sided.
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9" }, "b1"), 4);
    // 7_9 waiting on 8: a closed wait, no other tai: not a winning hand.
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o7 o8 o9 c9 c9" }, "o8"), null);
    // Self-drawn, any wait qualifies; with Fully Concealed (H-5) that is 4 + 1.
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o7 o8 o9 c9 c9" }, "o8", true), 5);
  });

  it("a pair of a value wind or a dragon is no Sequence Hand (S-070)", () => {
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 dR dR" }, "b1"), null);
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 wE wE" }, "b1"), null);
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 wN wN" }, "b1"), 4);
  });

  it("Lesser Sequence Hand: 1 tai with a bonus tile that scores nothing (S-071)", () => {
    assert.deepEqual(ids({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9", flowers: "f2" }, "b1"), ["lesser-sequence"]);
    // An own flower (East: 1) adds its tai.
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9", flowers: "f1" }, "b1"), 2);
  });

  it("dragons and winds of value (S-063, S-064)", () => {
    // East seat in the East round: a pong of East is 2; a dragon pong 1.
    assert.equal(tai({ hand: "wE wE wE dR dR dR b2 b3 b4 c5 c6 c7 o9 o9" }, "o9"), 3);
    assert.equal(tai({ hand: "wS wS wS b1 b2 b3 b2 b3 b4 c5 c6 c7 o9 o9" }, "o9"), null);
  });

  it("Triplets, Half Flush and Full Flush, and their limit combinations (S-072-S-076)", () => {
    assert.equal(tai({ hand: "b1 b1 b1 c4 c4 c4 o7 o7 o7 b5 b5 b5 c9 c9" }, "c9"), 2);
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 b7 b8 b9 wN wN wN b5 b5" }, "b5"), 2);
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 b7 b7 b7 b2 b3 b4 b9 b9" }, "b9"), 4);
    // All chows, a two-sided wait, no bonus tile: a Full Flush Sequence Hand is the limit.
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 b7 b8 b9 b2 b3 b4 b5 b5" }, "b5"), 5);
    assert.equal(tai({ hand: "b1 b1 b1 b3 b3 b3 b5 b5 b5 b7 b7 b7 b9 b9" }, "b9"), 5);
  });

  it("the scholars and blessings (S-080-S-083)", () => {
    assert.deepEqual(
      ids({ hand: "dR dR dR dG dG dG dW dW b2 b3 b4 c5 c6 c7" }, "c7"),
      ["dragon-pong", "dragon-pong", "three-lesser-scholars"],
    );
    assert.equal(tai({ hand: "dR dR dR dG dG dG dW dW dW b2 b3 b4 c5 c5" }, "c5"), 5);
    assert.equal(tai({ hand: "wE wE wE wS wS wS wW wW wW wN wN wN b2 b2" }, "b2"), 5);
  });

  it("Thirteen Wonders is the limit (S-086)", () => {
    assert.equal(tai({ hand: "b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW dW" }, "dW"), 5);
  });

  it("Heavenly Hand: the dealer's self-drawn win before any discard is the limit (S-090)", () => {
    // The closed-wait hand has no tai of its own (see below); on the deal it is the limit all the same.
    const hand = "b1 b2 b3 b4 b5 b6 c2 c3 c4 o7 o8 o9 dR dR";
    assert.equal(tai({ hand }, "o8", true), null);
    assert.equal(tai({ hand }, "o8", true, { fullyConcealed: false }), null);
    const state = board({ E: { hand } });
    const score = scoreWin(state, "E", { concealed: hand.split(" "), winningTile: "dR", selfDrawn: true });
    assert.equal(score?.tai, 5);
    assert.equal(score?.limit, true);
    assert.ok(score?.elements.some((element) => element.id === "heavenly" && element.rule === "S-090"));
    // A 10-tai limit (H-2) is the cap the Heavenly Hand scores.
    const high = board({ E: { hand } }, { styleOptions: { limit: 10 } });
    assert.equal(scoreWin(high, "E", { concealed: hand.split(" "), winningTile: "dR", selfDrawn: true })?.tai, 10);
  });

  it("no Heavenly Hand for a non-dealer, after a discard, or with a set out (S-090, S-091)", () => {
    const hand = "b1 b2 b3 b4 b5 b6 c2 c3 c4 o7 o8 o9 dR dR";
    const heavenly = (state: ReturnType<typeof board>, seat: "E" | "S"): boolean =>
      scoreWin(state, seat, { concealed: hand.split(" "), winningTile: "dR", selfDrawn: true })?.elements.some((e) => e.id === "heavenly") ?? false;
    // The dealer on a self-draw with nobody having discarded: yes.
    assert.equal(heavenly(board({ E: { hand } }), "E"), true);
    // The same tiles in South's hand are the Earthly Hand, not the Heavenly.
    const south = board({ S: { hand } });
    assert.equal(heavenly(south, "S"), false);
    assert.ok(scoreWin(south, "S", { concealed: hand.split(" "), winningTile: "dR", selfDrawn: true })?.elements.some((e) => e.id === "earthly"));
    // Once anyone has discarded, the dealer's win is an ordinary one.
    assert.equal(heavenly(board({ E: { hand }, W: { discards: "c5" } }), "E"), false);
    // With a set out (here a claim by someone else) it is no longer the dealt hand.
    assert.equal(heavenly(board({ E: { hand }, N: { melds: [{ kind: "pung", tiles: "o1 o1 o1" }] } }), "E"), false);
  });

  it("tai for how the hand was won never meet the minimum (S-052)", () => {
    // No tai of its own: a self-drawn, fully concealed chow hand with a closed wait and a dragon pair.
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o7 o8 o9 dR dR" }, "o8", true), null);
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o7 o8 o9 dR dR" }, "o8", true, { fullyConcealed: false }), null);
  });

  it("caps at 5 (S-100)", () => {
    // Full Flush 4 + Triplets 2 is the limit anyway; Half Flush 2 + Triplets 2 + East pong 2 = 6 -> 5.
    assert.equal(tai({ hand: "wE wE wE b1 b1 b1 b4 b4 b4 b7 b7 b7 b9 b9" }, "b9"), 5);
  });

  it("H-1: a 2-tai minimum rejects a 1-tai hand (S-051)", () => {
    const hand = { hand: "dR dR dR b1 b2 b3 c2 c3 c4 o6 o7 o8 c9 c9" };
    assert.equal(tai(hand, "b1"), 1);
    assert.equal(tai(hand, "b1", false, { minTai: 1 }), 1);
    assert.equal(tai(hand, "b1", false, { minTai: 2 }), null);
    // A hand with 2 or more tai of its own still wins.
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9" }, "b1", false, { minTai: 2 }), 4);
  });

  it("H-1: a 3-tai minimum rejects a 2-tai hand and accepts a 3-tai hand (S-051)", () => {
    const twoTai = { hand: "dR dR dR dG dG dG c2 c3 c4 o6 o7 o8 c9 c9" };
    assert.equal(tai(twoTai, "c2", false, { minTai: 2 }), 2);
    assert.equal(tai(twoTai, "c2", false, { minTai: 3 }), null);
    assert.equal(tai({ hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9" }, "b1", false, { minTai: 3 }), 4);
  });

  it("H-1: how-won tai still cannot meet a 2-tai minimum (S-052)", () => {
    // 1 tai from the dragon pong plus 1 for the win on a kong-free self-draw (Fully Concealed): 2 in all, but only 1 counts toward the minimum.
    const hand = { hand: "dR dR dR b1 b2 b3 c2 c3 c4 o6 o7 o8 c9 c9" };
    assert.equal(tai(hand, "b1", true, { minTai: 2 }), null);
  });

  it("H-2: a 10-tai limit lets the doubling continue (S-100)", () => {
    const hand = { hand: "wE wE wE b1 b1 b1 b4 b4 b4 b7 b7 b7 b9 b9" };
    assert.equal(tai(hand, "b9", false, { limit: 5 }), 5);
    assert.equal(tai(hand, "b9", false, { limit: 10 }), 6);
    // A limit hand scores the cap.
    assert.equal(tai({ hand: "wE wE wE wS wS wS wW wW wW dR dR dR wN wN" }, "wN", false, { limit: 10 }), 10);
    assert.equal(unitFor(6, 10), 32);
    assert.equal(unitFor(10, 10), 512);
    assert.equal(unitFor(10), 16);
  });

  it("H-9 is accepted and does not change a hand's tai (S-054, S-144)", () => {
    const hand = { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9" };
    assert.equal(tai(hand, "b1", false, { earlyDeclaration: "free" }), 4);
    assert.equal(tai(hand, "b1", false, { earlyDeclaration: "hidden" }), 4);
  });

  it("pays 2^(tai-1) per loser (S-101)", () => {
    assert.deepEqual([1, 2, 3, 4, 5].map((tai) => unitFor(tai)), [1, 2, 4, 8, 16]);
  });
});
