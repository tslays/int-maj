/**
 * Riichi settlement on the real turn engine: the exhaustive draw (tenpai
 * payments, showing or hiding a ready hand, renchan and honba), nagashi
 * mangan, paying for all (pao), and the end of the game (tobi, agari yame,
 * the last round, the extension round, the final standings and the deposits
 * left on the table). Rule numbers are `rules/riichi/RULES.md`'s.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { legalActions, nextHand, scoresNow, type Action, type GameState, type Seat } from "../../../../src/core/game/index.ts";
import { gameOf } from "../../../../src/core/styles/riichi/hand-state.ts";
import type { Standing } from "../../../../src/core/styles/riichi/settle.ts";
import { board, play } from "./helpers.ts";

const discard = (seat: Seat, tile: string): Action => ({ type: "Discard", seat, tile });
const draw = (seat: Seat): Action => ({ type: "Draw", seat });
const ron = (seat: Seat): Action => ({ type: "Win", seat, kind: "on-discard" });
const tsumo = (seat: Seat): Action => ({ type: "Win", seat, kind: "self-drawn" });
const show = (seat: Seat, shown: boolean): Action => ({ type: "ShowTenpai", seat, show: shown });
const total = (state: GameState): number => Object.values(scoresNow(state)!).reduce((a, b) => a + b, 0) + (state.pot ?? 0);
const TOURNAMENT = { preset: "tournament" as const };

/** Points each seat gained (+) or lost (-) in the finished hand, deposits included. */
function moved(before: GameState, after: GameState): Record<Seat, number> {
  const was = scoresNow(before)!;
  const now = scoresNow(after)!;
  return { E: now.E - was.E, S: now.S - was.S, W: now.W - was.W, N: now.N - was.N };
}

const details = (state: GameState) => state.result!.details as {
  tenpai?: Seat[];
  nagashi?: Seat[];
  gameEnds?: boolean;
  final?: Standing[];
};

// Hands that are far from ready and hold nothing another seat could call.
const NOTEN_14 = "b1 b5 b9 c1 c5 o1 o9 wE wS wW dR dG o8 c6";
const NOTEN_13 = "b1 b9 c1 c9 o1 wE wS wW dR dG b5 c5 o5";
/** Ready on o5 / o8 with tanyao and pinfu. */
const READY = "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c4 c4";
/** Ready on the White Dragon alone. */
const READY_TANKI = "b2 b3 b4 c2 c3 c4 o2 o3 o4 b6 b7 b8 dW";

describe("Riichi: the exhaustive draw (J-060-J-062)", () => {
  const lastDiscard = (spec: { riichi?: Seat[]; pot?: number; honba?: number; s?: string; w?: string } = {}) =>
    play(
      board({
        seats: { E: { hand: NOTEN_14 }, S: { hand: spec.s ?? READY }, W: { hand: spec.w ?? READY_TANKI }, N: { hand: NOTEN_13 } },
        left: 0,
        riichi: spec.riichi ?? ["W"],
        pot: spec.pot ?? 1000,
        honba: spec.honba ?? 0,
        scores: { W: 24000 },
      }),
      discard("E", "c6"),
    );

  it("asks a ready seat not in riichi whether to show its hand; a seat in riichi shows it", () => {
    const state = lastDiscard();
    assert.equal(state.phase, "announce");
    assert.equal(state.turn, "S");
    assert.deepEqual(
      legalActions(state, "S").map((action) => JSON.stringify(action)).sort(),
      [show("S", false), show("S", true)].map((action) => JSON.stringify(action)).sort(),
    );
    assert.deepEqual(legalActions(state, "W"), []);
  });

  it("splits the 3,000 noten payment: two ready seats get 1,500 each", () => {
    const start = lastDiscard();
    const drawn = play(start, show("S", true));
    assert.equal(drawn.phase, "finished");
    assert.deepEqual(details(drawn).tenpai, ["S", "W"]);
    assert.deepEqual(moved(start, drawn), { E: -1500, S: 1500, W: 1500, N: -1500 });
    // The deposit stays on the table; the dealer was not ready, so the deal passes, with a honba.
    assert.equal(drawn.pot, 1000);
    assert.equal(drawn.result!.nextDealer, "S");
    const next = nextHand(drawn).state;
    assert.equal(gameOf(next).honba, 1);
    assert.equal(next.pot, 1000);
    assert.equal(total(next), 100000);
  });

  it("a hidden hand counts as not ready: one ready seat gets 1,000 from each", () => {
    const start = lastDiscard();
    const drawn = play(start, show("S", false));
    assert.deepEqual(details(drawn).tenpai, ["W"]);
    assert.deepEqual(moved(start, drawn), { E: -1000, S: -1000, W: 3000, N: -1000 });
  });

  it("nobody pays when nobody is ready; a ready dealer keeps the deal and the honba grows", () => {
    const none = lastDiscard({ riichi: [], s: NOTEN_13, w: NOTEN_13 });
    assert.equal(none.phase, "finished");
    assert.deepEqual(details(none).tenpai, []);
    assert.deepEqual(moved(none, none), { E: 0, S: 0, W: 0, N: 0 });
    assert.equal(none.ledger.filter((entry) => entry.kind === "riichi:tenpai").length, 0);

    const dealerReady = play(
      board({
        seats: { E: { hand: `${READY} c6` }, S: { hand: NOTEN_13 }, W: { hand: NOTEN_13 }, N: { hand: NOTEN_13 } },
        left: 0,
        honba: 2,
      }),
      discard("E", "c6"),
      show("E", true),
    );
    assert.equal(dealerReady.result!.nextDealer, "E");
    assert.equal(gameOf(nextHand(dealerReady).state).honba, 3);
  });
});

describe("Riichi: nagashi mangan (J-063, H-16)", () => {
  const seats = {
    E: { hand: NOTEN_14 },
    S: { hand: NOTEN_13, pond: "b1 wE dR c9" },
    W: { hand: READY },
    N: { hand: NOTEN_13, pond: "c5" },
  };

  it("pays a mangan by tsumo to a seat whose discards were all terminals and honours, none called, in place of noten payments", () => {
    const start = board({ seats, left: 0 });
    const drawn = play(start, discard("E", "c6"), show("W", true));
    assert.deepEqual(details(drawn).nagashi, ["S"]);
    // A non-dealer's mangan by tsumo: 4,000 from the dealer, 2,000 from each other seat; W's readiness pays nothing.
    assert.deepEqual(moved(start, drawn), { E: -4000, S: 8000, W: -2000, N: -2000 });
  });

  it("is not played in Tournament", () => {
    const start = board({ seats, left: 0, options: TOURNAMENT });
    const drawn = play(start, discard("E", "c6"), show("W", true));
    assert.deepEqual(details(drawn).nagashi, []);
    assert.deepEqual(moved(start, drawn), { E: -1000, S: -1000, W: 3000, N: -1000 });
  });
});

describe("Riichi: paying for all (pao, J-086, H-15)", () => {
  const start = () =>
    board({
      seats: {
        E: { hand: "b1 b5 b9 c1 c5 o1 o5 o9 c2 c6 o3 b7 b3 dW" },
        S: {
          hand: "dW dW b2 b3 b4 c5 c9",
          melds: [
            { kind: "pung", tiles: "dR dR dR" },
            { kind: "pung", tiles: "dG dG dG" },
          ],
        },
        W: { hand: "b1 b5 b9 c1 c5 o1 o5 o9 c2 c6 o3 b7 b3" },
        N: { hand: "b1 b5 b9 c1 c5 o1 o5 o9 c2 c6 o3 b7 b3" },
      },
      draws: "wN wE wS c5",
      honba: 1,
    });

  it("makes the seat that fed the third dragon pung pay all of a daisangen by tsumo, honba included", () => {
    const before = start();
    const won = play(
      before,
      discard("E", "dW"),
      { type: "Claim", seat: "S", kind: "pung", tiles: ["dW", "dW", "dW"] },
      discard("S", "c9"),
      draw("W"),
      discard("W", "wN"),
      draw("N"),
      discard("N", "wE"),
      draw("E"),
      discard("E", "wS"),
      draw("S"),
      tsumo("S"),
    );
    assert.equal(won.result!.kind, "win");
    // A non-dealer's yakuman is 32,000; one honba is 300.
    assert.deepEqual(moved(before, won), { E: -32300, S: 32300, W: 0, N: 0 });
  });
});

describe("Riichi: the end of the game (J-010, J-090, J-091, H-11-H-14, H-18)", () => {
  /** South 4 (North deals, East dealt first): East throws o8 to South's ready hand. */
  const allLast = (spec: { scores?: Partial<Record<Seat, number>>; options?: { preset: "tournament" }; dealer?: Seat; winner?: Seat; pot?: number } = {}) => {
    const winner = spec.winner ?? "S";
    const seats: Partial<Record<Seat, { hand: string }>> = { E: { hand: NOTEN_14 } };
    for (const seat of ["S", "W", "N"] as const) seats[seat] = { hand: seat === winner ? READY : NOTEN_13 };
    return board({
      seats,
      dealer: spec.dealer ?? "N",
      firstDealer: "E",
      turn: "E",
      prevailingWind: "S",
      ...(spec.scores === undefined ? {} : { scores: spec.scores }),
      ...(spec.options === undefined ? {} : { options: spec.options }),
      ...(spec.pot === undefined ? {} : { pot: spec.pot }),
    });
  };

  it("ends at once when a seat goes below zero (tobi), in Casual only", () => {
    const won = play(allLast({ dealer: "S", scores: { E: 1000, S: 49000 } }), discard("E", "o8"), ron("S"));
    assert.ok(scoresNow(won)!.E < 0);
    assert.equal(details(won).gameEnds, true);
  });

  it("ends at all last when the dealer wins and is first (agari yame), not when the dealer is behind", () => {
    const ahead = play(allLast({ winner: "N", scores: { N: 40000, E: 20000 } }), discard("E", "o8"), ron("N"));
    assert.equal(ahead.result!.nextDealer, "N");
    assert.equal(details(ahead).gameEnds, true);
    const behind = play(allLast({ winner: "N", scores: { N: 20000, E: 40000 } }), discard("E", "o8"), ron("N"));
    assert.equal(details(behind).gameEnds, false);
  });

  it("ends with South 4 once someone has 30,000; Casual plays the West round until someone does", () => {
    const reached = play(allLast({ scores: { W: 40000, E: 20000 } }), discard("E", "o8"), ron("S"));
    assert.equal(details(reached).gameEnds, true);
    const short = play(allLast(), discard("E", "o8"), ron("S"));
    assert.equal(details(short).gameEnds, false);
    const next = nextHand(short).state;
    assert.equal(next.prevailingWind, "W");
    const tournament = play(allLast({ options: TOURNAMENT }), discard("E", "o8"), ron("S"));
    assert.equal(details(tournament).gameEnds, true);
  });

  it("scores the final standings with oka and uma, and gives the deposits left to first place", () => {
    const start = board({
      seats: { E: { hand: NOTEN_14 }, S: { hand: NOTEN_13 }, W: { hand: NOTEN_13 }, N: { hand: NOTEN_13 } },
      dealer: "N",
      firstDealer: "E",
      turn: "E",
      prevailingWind: "S",
      left: 0,
      scores: { E: 20000, S: 30000, W: 33000, N: 15000 },
      pot: 2000,
    });
    // All last ends in an exhaustive draw, the dealer not ready: the game is over and nobody won the deposits.
    const drawn = play(start, discard("E", "c6"));
    assert.equal(details(drawn).gameEnds, true);
    assert.deepEqual(scoresNow(drawn), { E: 20000, S: 30000, W: 35000, N: 15000 });
    assert.equal(drawn.pot, 0);
    const final = details(drawn).final!;
    assert.deepEqual(final.map((standing) => standing.seat), ["W", "S", "E", "N"]);
    // Casual: goal 30,000, oka +20 to first, uma +20/+10/-10/-20.
    assert.deepEqual(final.map((standing) => standing.final), [5 + 20 + 20, 0 + 10, -10 - 10, -15 - 20]);
    assert.throws(() => nextHand(drawn), /the game is over/);
  });

});
