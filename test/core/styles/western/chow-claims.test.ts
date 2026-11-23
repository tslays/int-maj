/**
 * Who may claim a chow, and how many chows a hand may hold (report #285;
 * owner ruling 2026-11-22).
 *
 * The claim follows R-060 and R-061 only: the player on the discarder's right
 * may chow, anyone else only to win. An exposed set already on the rack does
 * not take the right away. How many chows a hand may hold is a rule of the
 * finished hand, so the matcher decides it: one in an Ordinary hand (R-019),
 * one in Imperial Jade and Three Great Scholars, a whole run in Dragon's Tail
 * and Red Lantern (I pp. 47-48, 52; C p. 40), and none outside a specialty
 * hand in a Goulash (R-102).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type MeldState } from "../../../../src/core/game/index.ts";
import { claimOptions, handIsComplete } from "../../../../src/core/styles/western/game/hands.ts";
import { fixture } from "../../../helpers/game-fixture.ts";

const pung = (key: string): MeldState => ({ kind: "pung", tiles: [key, key, key], exposed: true });
const chow = (...tiles: string[]): MeldState => ({ kind: "chow", tiles, exposed: true });

const chowsOf = (options: ReturnType<typeof claimOptions>): string[][] =>
  options.filter((option) => option.kind === "chow").map((option) => [...option.tiles]);

describe("claiming a chow with a set already exposed (R-060, R-061)", () => {
  // The #285 position: East holds 1 and 3 Circles beside an exposed 3-4-5
  // Circles chow; North, on East's left, discards the 2 Circles.
  const position = {
    hands: { E: "o1 o3 o5 o6 o8 o9 b3 wE wS dR" },
    melds: { E: [chow("o3", "o4", "o5")] },
    phase: "claim",
  } as const;

  it("offers the right-hand player the chow (report #285)", () => {
    const state = fixture(position);
    assert.deepEqual(chowsOf(claimOptions(state, "E", "o2", "N")), [["o1", "o2", "o3"]]);
  });

  it("offers it after an exposed pung too", () => {
    const state = fixture({ ...position, melds: { E: [pung("o7")] } });
    assert.deepEqual(chowsOf(claimOptions(state, "E", "o2", "N")), [["o1", "o2", "o3"]]);
  });

  it("still offers a chow to any other player only to win", () => {
    const state = fixture(position);
    assert.deepEqual(chowsOf(claimOptions(state, "E", "o2", "W")), []);
  });

  it("offers the right-hand player the chow in a Goulash as well (R-102)", () => {
    const state = fixture({ ...position, goulash: true });
    assert.deepEqual(chowsOf(claimOptions(state, "E", "o2", "N")), [["o1", "o2", "o3"]]);
  });
});

describe("the finished hand decides how many chows it may hold", () => {
  const complete = (options: Parameters<typeof fixture>[0], tile: string) => {
    const score = handIsComplete(fixture({ phase: "discard", ...options }), "E", tile);
    return score?.winning === null || score === null
      ? null
      : { pattern: score.winning.pattern.id, tier: score.winning.tier };
  };

  it("lets an Ordinary hand hold one claimed chow (R-019)", () => {
    const result = complete(
      { hands: { E: "c4 c4 c4 c7 c7 c7 c9 c9 c9 dR dR" }, melds: { E: [chow("c1", "c2", "c3")] } },
      "dR",
    );
    assert.equal(result?.pattern, "ordinary-mahjong");
  });

  it("does not let an Ordinary hand hold two (R-019)", () => {
    const result = complete(
      {
        hands: { E: "c7 c7 c7 c9 c9 c9 dR dR" },
        melds: { E: [chow("c1", "c2", "c3"), chow("c4", "c5", "c6")] },
      },
      "dR",
    );
    assert.equal(result, null);
  });

  it("scores Dragon's Tail with its whole run claimed as chows at half limit (I p. 52)", () => {
    const result = complete(
      {
        hands: { E: "dR dR dR wW wW" },
        melds: { E: [chow("c1", "c2", "c3"), chow("c4", "c5", "c6"), chow("c7", "c8", "c9")] },
      },
      "wW",
    );
    assert.deepEqual(result, { pattern: "dragons-tail", tier: "half" });
  });

  it("keeps that Dragon's Tail in a Goulash: the chows are part of a specialty hand (R-102)", () => {
    const result = complete(
      {
        hands: { E: "dR dR dR wW wW" },
        melds: { E: [chow("c1", "c2", "c3"), chow("c4", "c5", "c6"), chow("c7", "c8", "c9")] },
        goulash: true,
      },
      "wW",
    );
    assert.deepEqual(result, { pattern: "dragons-tail", tier: "half" });
  });

  it("scores Red Lantern with claimed chows at limit (I p. 48; C p. 40)", () => {
    const result = complete(
      {
        dealer: "E",
        hands: { E: "dR dR dR wE wE wE c7 c7" },
        melds: { E: [chow("c1", "c2", "c3"), chow("c4", "c5", "c6")] },
      },
      "c7",
    );
    assert.deepEqual(result, { pattern: "red-lantern", tier: "limit" });
  });

  it("lets Imperial Jade take its one chow after the Green Dragons are punged (I p. 45)", () => {
    const result = complete(
      {
        hands: { E: "b6 b6 b6 b8 b8 b8 b2 b2" },
        melds: { E: [pung("dG"), chow("b2", "b3", "b4")] },
      },
      "b2",
    );
    assert.equal(result?.pattern, "imperial-jade");
  });

  it("lets Three Great Scholars take its one chow after the Dragon pungs (I p. 49)", () => {
    const result = complete(
      {
        hands: { E: "o9 o9" },
        melds: { E: [pung("dG"), pung("dR"), pung("dW"), chow("o3", "o4", "o5")] },
      },
      "o9",
    );
    assert.equal(result?.pattern, "three-great-scholars");
  });
});
