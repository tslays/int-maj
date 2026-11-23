/**
 * A hand the books allow exposed at half limit is concealed only in a Goulash
 * with the half-limit bar (C p. 55): the closest-hands panel says so, and its
 * odds never count a called pung towards it. Tester report #295: Dragonfly
 * (limit concealed, half limit exposed) was shown as "Exposed", the tester
 * called two pungs for it, and the hand silently could no longer fish.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { closestHands, viewFor } from "../../../../src/core/game/index.ts";
import { handTarget } from "../../../../src/core/styles/western/game/closest.ts";
import { GOULASH_NO_HALF_LIMIT } from "../../../../src/core/styles/western/game/hands.ts";
import { EXAMPLES } from "../../../../src/core/styles/western/patterns/reference.ts";
import { PATTERNS } from "../../../../src/core/styles/western/patterns/table.ts";
import { fixture } from "../../../helpers/game-fixture.ts";

const OTHERS = {
  S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 dG dG dW dW",
  W: "b1 b2 b5 b6 c1 c2 c5 c6 c7 c3 wE wS wW",
  N: "c5 c6 c7 c8 c4 o7 o8 o9 b5 b6 b7 b8 b9",
};

const LONG_WALL: readonly string[] = Array.from(
  { length: 60 },
  (_, index) => ["c2", "o9", "dW", "c3", "o6", "wN"][index % 6]!,
);

// The tester's hand from #295 before any call: a pung of 4 bamboos, the 5 and
// 9 character pairs, the 5 circle pair, and two of the three dragons.
const DRAGONFLY = "b4 b4 b4 c5 c5 c9 c9 o5 o5 o8 dR dG c2";
const base = { hands: { E: DRAGONFLY, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" } as const;

function dragonfly(state: ReturnType<typeof fixture>) {
  const hand = closestHands(viewFor(state, "E"), 100).find((entry) => entry.pattern === "dragonfly");
  assert.ok(hand, "Dragonfly is in reach");
  return hand;
}

describe("a hand whose exposed scoring a Goulash bars", () => {
  it("is shown concealed only, and says the bar is why", () => {
    const state = fixture({ ...base, goulash: true, excludedHands: [GOULASH_NO_HALF_LIMIT] });
    const hand = dragonfly(state);
    assert.equal(hand.tier, "limit");
    assert.equal(hand.concealedOnly, true);
    assert.equal(hand.exposedBarred, "half");
    // The odds play it without calling a pung for it: only the winning tile may be claimed.
    assert.equal(handTarget(viewFor(state, "E"), "dragonfly")?.target.claims, "win");
  });

  it("stays open to exposed melds outside a Goulash", () => {
    const state = fixture(base);
    const hand = dragonfly(state);
    assert.equal(hand.concealedOnly, false);
    assert.equal(hand.exposedBarred, null);
    assert.equal(handTarget(viewFor(state, "E"), "dragonfly")?.target.claims, "any");
  });

  it("stays open in a Goulash played without the bar", () => {
    const hand = dragonfly(fixture({ ...base, goulash: true }));
    assert.equal(hand.concealedOnly, false);
    assert.equal(hand.exposedBarred, null);
  });

  it("keeps a printed concealed-only hand free of the marker", () => {
    const state = fixture({ ...base, goulash: true, excludedHands: [GOULASH_NO_HALF_LIMIT] });
    for (const hand of closestHands(viewFor(state, "E"), 100)) {
      if (hand.exposedBarred !== null) assert.equal(hand.concealedOnly, true, hand.pattern);
    }
  });

  // Every hand limit concealed and half limit exposed has the same trap: the 12 of them
  // (Dragon's Tail, Dragon's Gates, Golden Gates, Windy Ones and Nines, Red Waratah,
  // Lillypilly, Sunrise, Sunset, Dragonfly, Three Sisters, Seven Brothers).
  const ALL_WALL = Array.from({ length: 60 }, (_, index) => ["b1", "c1", "o1", "b9", "c9", "o9"][index % 6]!);
  const trapped = PATTERNS.filter((pattern) => pattern.exposedTier === "half" && pattern.tier !== "half");
  for (const pattern of trapped) {
    it(`marks ${pattern.name} concealed only one tile from its example`, () => {
      const hand = (EXAMPLES[pattern.id] ?? "").split(" ").filter((key) => key.length > 0).slice(0, 13);
      const state = fixture({ hands: { E: hand }, wall: ALL_WALL, phase: "draw", turn: "E", goulash: true, excludedHands: [GOULASH_NO_HALF_LIMIT] });
      const found = closestHands(viewFor(state, "E"), 100).find((entry) => entry.pattern === pattern.id);
      assert.ok(found, `${pattern.name} is in reach`);
      assert.equal(found.concealedOnly, true);
      assert.equal(found.exposedBarred, "half");
    });
  }

  it("covers every such hand in the catalogue", () => {
    assert.equal(trapped.length, 12);
  });
});
