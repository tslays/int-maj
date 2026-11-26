/** The shared bot tools (src/core/kernel/game/bot-kit.ts): shanten, acceptance, odds. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  acceptance,
  completionChance,
  countsOf,
  KINDS,
  shanten,
  wondersShanten,
} from "../../../src/core/kernel/game/bot-kit.ts";

const hand = (spec: string) => countsOf(spec.split(" "));
const allUnseen = () => new Int8Array(KINDS).fill(4);

describe("bot kit: shanten", () => {
  it("is -1 for a complete hand, 0 for a ready one, more the further away", () => {
    assert.equal(shanten(hand("b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c1 dR dR"), 4), -1);
    assert.equal(shanten(hand("b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c1 dR"), 4), 0);
    assert.equal(shanten(hand("b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c2 dR"), 4), 1);
    // Nothing joins anything: the furthest a hand can be.
    assert.equal(shanten(hand("b1 b4 b7 c2 c5 c8 o3 o6 o9 wE wS wW wN"), 4), 8);
  });

  it("counts only the sets still needed beside the melds", () => {
    // One meld down: three sets and a pair from ten tiles.
    assert.equal(shanten(hand("b1 b2 b3 c4 c5 c6 o7 o8 o9 dR"), 3), 0);
  });

  it("measures an all-pungs line without chows, and an all-chows line without pungs", () => {
    const pungs = { chows: false, pungs: true };
    const chows = { chows: true, pungs: false };
    assert.equal(shanten(hand("b1 b1 b1 c2 c2 c2 o3 o3 dR dR wE wE b5"), 4, pungs), 1);
    // The b1 pung counts for nothing when only chows are allowed.
    assert.equal(shanten(hand("b1 b1 b1 c2 c3 c4 o3 o4 o5 b7 b8 b9 dR"), 4), 0);
    assert.ok(shanten(hand("b1 b1 b1 c2 c3 c4 o3 o4 o5 b7 b8 b9 dR"), 4, chows) > 0);
  });

  it("leaves out the tiles a line does not keep", () => {
    const counts = hand("b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c2 c3 dR");
    const bamboo = (index: number) => index < 9;
    assert.equal(shanten(counts, 4), 0);
    assert.equal(shanten(counts, 4, undefined, bamboo), 2);
  });

  it("measures Thirteen Wonders on its own", () => {
    assert.equal(wondersShanten(hand("b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW dW")), -1);
    assert.equal(wondersShanten(hand("b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dG")), 0);
    assert.equal(wondersShanten(hand("b2 b3 b4 c5 c6 c7 o2 o3 o4 b5 b6 b7 b8")), 13);
  });
});

describe("bot kit: acceptance and odds", () => {
  it("counts the unseen copies of every tile that brings the hand nearer", () => {
    // One tile from ready: c1, c2, c3 and dR each bring it nearer.
    const counts = hand("b1 b2 b3 b4 b5 b6 b7 b8 b9 c1 c1 c2 dR");
    const unseen = allUnseen();
    const all = acceptance(counts, unseen, (c) => shanten(c, 4));
    assert.ok(all > 0);
    unseen[countsOf(["dR"]).indexOf(1)] = 0;
    assert.ok(acceptance(counts, unseen, (c) => shanten(c, 4)) < all, "a tile all seen helps no more");
  });

  it("gives a binomial tail: certain with nothing to draw, impossible with too few draws", () => {
    assert.equal(completionChance(0, 0, 0), 1);
    assert.equal(completionChance(3, 2, 0.5), 0);
    const near = completionChance(1, 10, 0.1);
    assert.ok(Math.abs(near - (1 - 0.9 ** 10)) < 1e-9);
    assert.ok(completionChance(2, 10, 0.1) < near);
    assert.ok(completionChance(2, 20, 0.1) > completionChance(2, 10, 0.1));
  });
});
