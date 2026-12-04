/**
 * Red fives (Riichi J-003): `b0`, `c0` and `o0` are fives a style tells apart.
 * A hand shape, a pair, a pung and a kong read them as fives; the turn engine
 * keeps the exact tiles a set is made from, so a red five stays red on the rack.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  RED_FIVE_KEYS,
  formatTile,
  isRedFiveKey,
  isSuitedKey,
  isTerminalKey,
  kindKey,
  parseTile,
  rankOfKey,
  redFive,
  sameKind,
  tileKey,
} from "../../../src/core/kernel/tiles.ts";
import { createHand, meld } from "../../../src/core/kernel/hand.ts";
import { normalizeHand } from "../../../src/core/kernel/shape.ts";
import { decomposeStandard } from "../../../src/core/kernel/decompose.ts";
import { countsOf, indexOf } from "../../../src/core/kernel/game/bot-kit.ts";
import { countKind, sortKeys, tilesOfKind } from "../../../src/core/kernel/game/draft.ts";
import { legalActions } from "../../../src/core/game/index.ts";
import { fixture, play } from "../../helpers/game-fixture.ts";
import { plainStyle, withStyle } from "../../helpers/plain-style.ts";

describe("red five keys", () => {
  it("parse to a red suited five and back", () => {
    assert.deepEqual(parseTile("b0"), { kind: "suited", suit: "bamboo", rank: 5, red: true });
    assert.deepEqual(redFive("circles"), parseTile("o0"));
    for (const key of ["b0", "c0", "o0"]) assert.equal(tileKey(parseTile(key)), key);
    assert.equal(tileKey(parseTile("b5")), "b5");
    assert.deepEqual([...RED_FIVE_KEYS], ["b0", "c0", "o0"]);
    assert.equal(formatTile(parseTile("c0")), "red 5 characters");
    assert.equal(formatTile(parseTile("c5")), "5 characters");
  });

  it("are suit tiles of rank 5, the kind of the plain five", () => {
    assert.ok(isRedFiveKey("o0") && !isRedFiveKey("o5"));
    assert.ok(isSuitedKey("o0") && !isTerminalKey("o0"));
    assert.equal(kindKey("o0"), "o5");
    assert.equal(kindKey("dR"), "dR");
    assert.ok(sameKind("b0", "b5") && !sameKind("b0", "c5"));
    assert.equal(rankOfKey("b0"), 5);
    assert.equal(rankOfKey("b7"), 7);
    assert.equal(rankOfKey("wE"), null);
    assert.throws(() => parseTile("w0"), /Bad tile key/);
  });

  it("sort right after the plain fives of their suit", () => {
    assert.deepEqual(sortKeys(["b6", "b0", "c5", "b5", "b4", "c0"]), ["b4", "b5", "b0", "b6", "c5", "c0"]);
  });

  it("count as fives in a hand shape, a set and the bot's counts", () => {
    const hand = createHand({
      concealed: "b0 b5 b5 c0 c6 c7 o2 o3 o4 wE wE",
      melds: [{ kind: "pung", tiles: "o5 o0 o5", exposed: true }],
    });
    const shape = normalizeHand(hand);
    assert.equal(shape.counts["b5"], 3);
    assert.equal(shape.counts["b0"], undefined);
    assert.equal(shape.suits.circles[5], 3);
    assert.equal(decomposeStandard(shape).length, 1);
    assert.throws(() => meld({ kind: "pung", tiles: "b0 b5 b6" }), /identical/);
    assert.throws(() => createHand({ concealed: "b0 b5 b5 b5 b5" }), /More than four copies of b5/);
    assert.equal(countsOf(["b0", "b5", "c0"])[indexOf("b5")], 2);
    assert.equal(indexOf("c0"), indexOf("c5"));
    assert.equal(countKind(["b0", "b5", "b6"], "b5"), 2);
    assert.deepEqual(tilesOfKind(["b0", "b5", "b5"], "b0", 2), ["b5", "b5"]);
  });
});

describe("red fives in play", () => {
  const others = { W: "c1 c1 c1 c6 c7 c8 o1 o2 o3 dG dW b2 b3", N: "wE wE wS wS wW wW wN wN dR dR c9 o9 b9" };

  it("a pung claimed with a red five keeps it, and the claim names it", () => {
    withStyle(plainStyle(), () => {
      const start = fixture({
        phase: "discard",
        turn: "E",
        hands: { E: "b5 b9 b9 c9 c9 o9 o4 o4 dR c5 c5 wN o5 o5", S: "b5 b0 c2 c3 c4 o6 o7 o8 dW dG wE c1 b1", ...others },
      });
      const thrown = play(start, { type: "Discard", seat: "E", tile: "b5" }).state;
      const pung = legalActions(thrown, "S").find((action) => action.type === "Claim" && action.kind === "pung");
      assert.deepEqual(pung?.type === "Claim" ? pung.tiles : null, ["b5", "b5", "b0"]);
      const claimed = play(thrown, pung!).state;
      assert.deepEqual(claimed.players[1]!.melds[0]!.tiles, ["b5", "b5", "b0"]);
      assert.equal(countKind(claimed.players[1]!.hand, "b5"), 0);
    });
  });

  it("one concealed kong per kind, made from the very tiles held", () => {
    withStyle(plainStyle(), () => {
      const start = fixture({
        phase: "discard",
        turn: "E",
        hands: { E: "b5 b5 b0 b5 b9 b9 c9 c9 o9 o4 o4 dR c5 c5", S: "b1 b1 b1 c2 c3 c4 o6 o7 o8 dW dW dG wE", ...others },
      });
      const kongs = legalActions(start, "E").filter((action) => action.type === "ConcealedKong");
      assert.deepEqual(kongs, [{ type: "ConcealedKong", seat: "E", tile: "b5" }]);
      const discards = legalActions(start, "E").filter((action) => action.type === "Discard").map((action) => (action.type === "Discard" ? action.tile : ""));
      assert.ok(discards.includes("b0") && discards.includes("b5"), "a red five and a plain five are two different throws");
      const konged = play(start, kongs[0]!).state;
      assert.deepEqual(konged.players[0]!.melds[0], { kind: "kong", tiles: ["b5", "b5", "b5", "b0"], exposed: false });
      assert.equal(countKind(konged.players[0]!.hand.filter((key) => key !== konged.lastDraw?.tile), "b5"), 0);
    });
  });

  it("an added kong names the red five it adds", () => {
    withStyle(plainStyle(), () => {
      const start = fixture({
        phase: "discard",
        turn: "E",
        hands: { E: "b0 b9 b9 c9 c9 o9 o4 o4 dR c5 c5", S: "b1 b1 b1 c2 c3 c4 o6 o7 o8 dW dW dG wE", ...others },
        melds: { E: [{ kind: "pung", tiles: ["b5", "b5", "b5"], exposed: true }] },
      });
      const added = legalActions(start, "E").filter((action) => action.type === "AddedKong");
      assert.deepEqual(added, [{ type: "AddedKong", seat: "E", tile: "b0" }]);
      const konged = play(start, added[0]!).state;
      assert.deepEqual(konged.players[0]!.melds[0]!.tiles, ["b5", "b5", "b5", "b0"]);
    });
  });
});
