/**
 * Riichi fu, han and payments (rules/riichi/RULES.md J-120-J-133 in
 * tslays/int-maj-rules), with the check values of J-133 and the house rules
 * that change a hand's value (H-3, H-4, H-6).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { basePoints, payments } from "../../../../src/core/styles/riichi/score.ts";
import { resolveRules } from "../../../../src/core/styles/riichi/options.ts";
import { scoreText } from "./helpers.ts";

const CASUAL = resolveRules({ preset: "casual" });
const TOURNAMENT = resolveRules({ preset: "tournament" });

/** Ron and tsumo payments of `han` han and `fu` fu. */
function pay(han: number, fu: number, dealer: boolean, rules = CASUAL) {
  return payments(basePoints(han, fu, 0, rules).base, dealer);
}

describe("Riichi payments (J-130-J-133)", () => {
  it("meets the check values of J-133", () => {
    assert.equal(pay(1, 30, false).ron, 1000);
    assert.equal(pay(1, 30, true).ron, 1500);
    assert.deepEqual(pay(2, 20, false).tsumo, { dealer: 700, other: 400 });
    assert.equal(pay(2, 20, true).tsumo.other, 700);
    assert.equal(pay(3, 30, false).ron, 3900);
    assert.equal(pay(3, 30, true).ron, 5800);
    assert.equal(pay(4, 30, false).ron, 7700);
    assert.equal(pay(4, 30, true).ron, 11600);
    assert.equal(pay(2, 25, false).ron, 1600);
    assert.equal(pay(2, 25, true).ron, 2400);
    assert.deepEqual(pay(5, 30, false).tsumo, { dealer: 4000, other: 2000 });
    assert.equal(pay(5, 30, true).tsumo.other, 4000);
    assert.equal(payments(basePoints(0, 0, 1, CASUAL).base, false).ron, 32000);
    assert.equal(payments(basePoints(0, 0, 1, CASUAL).base, true).ron, 48000);
  });

  it("names the limits (J-131)", () => {
    assert.deepEqual(basePoints(3, 70, 0, CASUAL), { base: 2000, limit: "mangan" });
    assert.deepEqual(basePoints(6, 30, 0, CASUAL), { base: 3000, limit: "haneman" });
    assert.deepEqual(basePoints(8, 30, 0, CASUAL), { base: 4000, limit: "baiman" });
    assert.deepEqual(basePoints(11, 30, 0, CASUAL), { base: 6000, limit: "sanbaiman" });
    assert.deepEqual(basePoints(13, 30, 0, CASUAL), { base: 8000, limit: "counted yakuman" });
    assert.deepEqual(basePoints(0, 0, 2, CASUAL), { base: 16000, limit: "yakuman" });
  });

  it("caps 13 han at sanbaiman without counted yakuman (H-6, Tournament)", () => {
    assert.deepEqual(basePoints(13, 30, 0, TOURNAMENT), { base: 6000, limit: "sanbaiman" });
  });

  it("rounds 4 han 30 fu and 3 han 60 fu up to mangan only with kiriage (H-4)", () => {
    assert.equal(pay(4, 30, false).ron, 7700);
    assert.equal(pay(3, 60, false).ron, 7700);
    assert.equal(pay(4, 30, false, TOURNAMENT).ron, 8000);
    assert.equal(pay(3, 60, true, TOURNAMENT).ron, 12000);
    assert.equal(pay(4, 25, false, TOURNAMENT).ron, 6400);
  });
});

describe("Riichi fu (J-120-J-122)", () => {
  it("scores pinfu 20 by tsumo and 30 by ron", () => {
    const hand = "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o7 c9 c9 o8";
    assert.equal(scoreText(hand, { tsumo: true })!.fu, 20);
    const ron = scoreText(hand, { situation: { riichi: 1 } })!;
    assert.equal(ron.fu, 30);
    assert.ok(ron.yaku.some((yaku) => yaku.id === "pinfu"));
  });

  it("counts a closed ron, wait, triplets and a value pair", () => {
    // 20 + 10 closed ron + 2 kanchan + 8 concealed triplet of terminals + 2 dragon pair = 42 -> 50.
    const score = scoreText("c1 c1 c1 b2 b4 o5 o6 o7 c4 c5 c6 dR dR b3", { situation: { riichi: 1 } })!;
    assert.equal(score.fu, 50);
  });

  it("counts a triplet completed by ron as open (J-122)", () => {
    // Shanpon on c1 / o9 by ron: c1 is an open triplet (4), o9 stays concealed (8).
    const ron = scoreText("c1 c1 o9 o9 o9 b2 b3 b4 c4 c5 c6 dR dR c1", { situation: { riichi: 1 } })!;
    // 20 + 10 + 4 + 8 + 2 (dragon pair) = 44 -> 50.
    assert.equal(ron.fu, 50);
    const tsumo = scoreText("c1 c1 o9 o9 o9 b2 b3 b4 c4 c5 c6 dR dR c1", { tsumo: true })!;
    // 20 + 2 tsumo + 8 + 8 + 2 = 40.
    assert.equal(tsumo.fu, 40);
  });

  it("scores quads: open 8/16, closed 16/32", () => {
    const open = scoreText("b2 b3 b4 c4 c5 c6 o6 o7 o8 c9 c9", { melds: [{ kind: "kong", tiles: "wN wN wN wN" }], win: "c9", tsumo: true, seat: "S" });
    // No yaku: no seat wind, North is nobody's here, open and no tanyao (wN).
    assert.equal(open, null);
    const closed = scoreText("b2 b3 b4 c4 c5 c6 o6 o7 o8 c9 c9", { melds: [{ kind: "kong", tiles: "wN wN wN wN", exposed: false }], win: "c9", tsumo: true });
    // 20 + 2 tsumo + 2 tanki + 32 = 56 -> 60.
    assert.equal(closed!.fu, 60);
  });

  it("makes an open hand with no other fu 30 fu", () => {
    const score = scoreText("b2 b3 b4 c4 c5 c6 o6 o7 c5 c5 o8", { melds: [{ kind: "chow", tiles: "o2 o3 o4" }] })!;
    assert.deepEqual(score.yaku.map((yaku) => yaku.id), ["tanyao"]);
    assert.equal(score.fu, 30);
  });

  it("scores a double-wind pair 4 fu in Casual and 2 in Tournament (H-3)", () => {
    // East pair for the East dealer in the East round, a concealed triplet of
    // terminals, a two-sided ron: 20 + 10 + 8 + 4 = 42 -> 50; with 2 fu, 40.
    const hand = "c1 c1 c1 b2 b3 c4 c5 c6 o6 o7 o8 wE wE b4";
    assert.equal(scoreText(hand, { dealer: true, situation: { riichi: 1 } })!.fu, 50);
    assert.equal(scoreText(hand, { dealer: true, situation: { riichi: 1 }, options: { preset: "tournament" } })!.fu, 40);
    // A seat wind that is not the round wind is 2 fu in both.
    assert.equal(scoreText(hand.replace(/wE/g, "wS"), { seat: "S", situation: { riichi: 1 } })!.fu, 40);
  });

  it("scores chiitoitsu 25 fu, 2 han", () => {
    const score = scoreText("b1 b1 c3 c3 o5 o5 o7 o7 wE wE dW dW c9 c9", { situation: { riichi: 1 } })!;
    assert.equal(score.fu, 25);
    assert.equal(score.han, 3);
    assert.equal(score.ron, 3200);
  });

  it("scores the reading that pays most (J-056)", () => {
    // c5 completes 4-5-6 in the middle (kanchan) or 5-6-7 at its end (two-sided): pinfu wins.
    const hand = "c4 c5 c5 c6 c6 c7 b6 b7 b8 o3 o4 o5 o9 o9";
    const score = scoreText(hand, { win: "c5", tsumo: true })!;
    assert.ok(score.yaku.some((yaku) => yaku.id === "pinfu"));
    assert.equal(score.fu, 20);
    assert.equal(score.han, 2);
  });
});

describe("Riichi dora (J-060, J-061)", () => {
  const hand = "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o7 c9 c9 o8";
  it("counts dora, red fives and, for riichi only, ura dora", () => {
    const plain = scoreText(hand, { situation: { riichi: 1 }, dora: "o2" })!;
    assert.equal(plain.dora, 1);
    const red = scoreText("b2 b3 b4 c0 c6 c7 o3 o4 o5 o6 o7 c9 c9 o8", { situation: { riichi: 1 }, dora: "c4" })!;
    assert.equal(red.dora, 1);
    assert.equal(red.red, 1);
    const ura = scoreText(hand, { situation: { riichi: 1 }, ura: "c8" })!;
    assert.equal(ura.ura, 2);
    const noRiichi = scoreText(hand, { tsumo: true, ura: "c8" })!;
    assert.equal(noRiichi.ura, 0);
  });

  it("counts a tile twice when two indicators point at it", () => {
    assert.equal(scoreText(hand, { situation: { riichi: 1 }, dora: "c8 c8" })!.dora, 4);
  });

  it("wraps 9 to 1, North to East and Red to White (J-015)", () => {
    assert.equal(scoreText("b1 b2 b3 c5 c6 c7 o3 o4 o5 o6 o7 c9 c9 o8", { situation: { riichi: 1 }, dora: "b9" })!.dora, 1);
    assert.equal(scoreText("b2 b3 b4 c5 c6 c7 o3 o4 o5 wE wE wE c9 c9", { situation: { riichi: 1 }, dora: "wN", win: "c9" })!.dora, 3);
    assert.equal(scoreText("b2 b3 b4 c5 c6 c7 o3 o4 o5 dW dW dW c9 c9", { situation: { riichi: 1 }, dora: "dR", win: "c9" })!.dora, 3);
  });

  it("are no yaku", () => {
    assert.equal(scoreText("b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o7 c9 c9", { melds: [], win: "c9", dora: "c8" }), null);
  });
});
