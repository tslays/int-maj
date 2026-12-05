/**
 * Several wins on one tile (`Style.severalWins`, docs/ENGINE.md): a style
 * may let two or three seats win on one discard or one robbed kong (Riichi
 * J-055, H-5), keep only the first (the head bump), or end the hand drawn
 * (three rons). Without the hook only the nearest seat wins, as in Western
 * and Singapore, and the window closes once nobody waiting can beat a claim.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  legalActions,
  replayFrom,
  serialize,
  stepsFromEventLogAt,
  stepsFromEvents,
  type Event,
  type GameState,
} from "../../../src/core/game/index.ts";
import { fixture, play } from "../../helpers/game-fixture.ts";
import { allWin, plainStyle, withStyle } from "../../helpers/plain-style.ts";

// S waits on b5 (b4 b6), W on b2 or b5 (b3 b4); N cannot use b5.
const S = "b1 b1 b1 c2 c3 c4 o6 o7 o8 dW dW b4 b6";
const W = "c1 c1 c1 c6 c7 c8 o1 o2 o3 dG dG b3 b4";
const N = "wE wE wS wS wW wW wN wN dR dR c9 o9 b9";
const E = "b5 b9 b9 c9 c9 o9 o4 o4 dR c5 c5 wN o5 o5";

const table = (hands: { N?: string } = {}): GameState =>
  fixture({ phase: "discard", turn: "E", hands: { E, S, W, N: hands.N ?? N } });

describe("several wins on one discard", () => {
  it("without the hook: only the nearest seat wins, and the next is never asked", () => {
    withStyle(plainStyle(), () => {
      const thrown = play(table(), { type: "Discard", seat: "E", tile: "b5" }).state;
      assert.equal(thrown.claimWindow?.pending.join(), "S,W");
      const won = play(thrown, { type: "Win", seat: "S", kind: "on-discard" }).state;
      assert.equal(won.phase, "finished");
      assert.equal(won.result?.winner, "S");
      assert.equal("winners" in won.result!, false);
      assert.ok(!won.players[2]!.hand.includes("b5"), "W never took the tile");
    });
  });

  it("all win: every seat that could win is asked, and both win", () => {
    withStyle(plainStyle({ severalWins: allWin }), () => {
      const thrown = play(table(), { type: "Discard", seat: "E", tile: "b5" }).state;
      const first = play(thrown, { type: "Win", seat: "S", kind: "on-discard" }).state;
      assert.equal(first.phase, "claim", "W may still win");
      assert.equal(first.turn, "W");
      assert.ok(legalActions(first, "W").some((action) => action.type === "Win"));
      const both = play(first, { type: "Win", seat: "W", kind: "on-discard" }).state;
      assert.equal(both.phase, "finished");
      assert.deepEqual(both.result?.winners, ["S", "W"]);
      assert.equal(both.result?.winner, "S");
      assert.equal(both.result?.reason, "2 won on b5");
      assert.ok(both.players[1]!.hand.includes("b5") && both.players[2]!.hand.includes("b5"), "each winner shows the tile");
      assert.ok(!both.players[0]!.discards.includes("b5"), "the discard left E's pool once");
      assert.deepEqual(
        both.ledger.map((entry) => `${entry.from}>${entry.to}`),
        ["E>S", "E>W"],
      );
    });
  });

  it("all win, but the second seat lets it pass: one winner, settled as a single win", () => {
    withStyle(plainStyle({ severalWins: allWin }), () => {
      const thrown = play(table(), { type: "Discard", seat: "E", tile: "b5" }).state;
      const first = play(thrown, { type: "Win", seat: "S", kind: "on-discard" }).state;
      const won = play(first, { type: "Pass", seat: "W" }).state;
      assert.equal(won.result?.winner, "S");
      assert.equal("winners" in won.result!, false);
    });
  });

  it("a seat that could only pung is not asked once a win is claimed", () => {
    withStyle(plainStyle({ severalWins: allWin }), () => {
      const hands = { N: "b5 b5 wE wE wS wS wW wW dR dR c9 o9 b9" };
      const start = fixture({ phase: "discard", turn: "E", hands: { E, S, W: "c1 c1 c1 c6 c7 c8 o1 o2 o3 dG dG b2 b3", N: hands.N } });
      const thrown = play(start, { type: "Discard", seat: "E", tile: "b5" }).state;
      assert.equal(thrown.claimWindow?.pending.join(), "S,N");
      const won = play(thrown, { type: "Win", seat: "S", kind: "on-discard" }).state;
      assert.equal(won.phase, "finished");
      assert.equal(won.result?.winner, "S");
    });
  });

  it("the head bump: the style keeps only the first winner", () => {
    const headBump = { ...allWin, winners: (_s: GameState, _f: unknown, _t: string, claimants: readonly ("E" | "S" | "W" | "N")[]) => claimants.slice(0, 1) };
    withStyle(plainStyle({ severalWins: headBump }), () => {
      const thrown = play(table(), { type: "Discard", seat: "E", tile: "b5" }).state;
      const first = play(thrown, { type: "Win", seat: "S", kind: "on-discard" }).state;
      const done = play(first, { type: "Win", seat: "W", kind: "on-discard" }).state;
      assert.equal(done.result?.winner, "S");
      assert.equal("winners" in done.result!, false);
      assert.ok(!done.players[2]!.hand.includes("b5"), "the bumped seat keeps its 13 tiles");
    });
  });

  it("the style may end the hand drawn instead (three rons)", () => {
    const abort = { ...allWin, winners: () => ({ drawn: "three players won on one discard" }) };
    withStyle(plainStyle({ severalWins: abort }), () => {
      const thrown = play(table(), { type: "Discard", seat: "E", tile: "b5" }).state;
      const first = play(thrown, { type: "Win", seat: "S", kind: "on-discard" }).state;
      const done = play(first, { type: "Win", seat: "W", kind: "on-discard" }).state;
      assert.equal(done.result?.kind, "drawn");
      assert.equal(done.result?.reason, "three players won on one discard");
      assert.ok(done.players[0]!.discards.includes("b5"), "the discard stays in the pool");
    });
  });

  it("refuses a winner the style picks from outside the claimants", () => {
    const wrong = { ...allWin, winners: () => ["N" as const] };
    withStyle(plainStyle({ severalWins: wrong }), () => {
      const thrown = play(table(), { type: "Discard", seat: "E", tile: "b5" }).state;
      const first = play(thrown, { type: "Win", seat: "S", kind: "on-discard" }).state;
      assert.throws(() => play(first, { type: "Win", seat: "W", kind: "on-discard" }), /must pick among the claimants/);
    });
  });
});

describe("several wins robbing one kong", () => {
  const konging = (): GameState =>
    fixture({
      phase: "discard",
      turn: "E",
      hands: { E: "b5 b9 b9 c9 c9 o9 o4 o4 dR c5 c5", S, W, N },
      melds: { E: [{ kind: "pung", tiles: ["b5", "b5", "b5"], exposed: true }] },
    });

  it("both robbers win, and the konger loses the tile once", () => {
    withStyle(plainStyle({ severalWins: allWin }), () => {
      const added = play(konging(), { type: "AddedKong", seat: "E", tile: "b5" }).state;
      assert.equal(added.claimWindow?.kind, "kong");
      const first = play(added, { type: "Win", seat: "S", kind: "on-discard" }).state;
      const both = play(first, { type: "Win", seat: "W", kind: "on-discard" }).state;
      assert.deepEqual(both.result?.winners, ["S", "W"]);
      assert.equal(both.result?.reason, "2 won on b5, robbing the kong");
      assert.ok(!both.players[0]!.hand.includes("b5"));
      assert.equal(both.players[0]!.melds[0]!.kind, "pung", "the kong was never made");
    });
  });

  it("without the hook the first robber in turn order wins alone", () => {
    withStyle(plainStyle(), () => {
      const added = play(konging(), { type: "AddedKong", seat: "E", tile: "b5" }).state;
      const first = play(added, { type: "Win", seat: "S", kind: "on-discard" }).state;
      const done = play(first, { type: "Win", seat: "W", kind: "on-discard" }).state;
      assert.equal(done.result?.winner, "S");
      assert.equal("winners" in done.result!, false);
    });
  });
});

describe("a robbed kong in the event log", () => {
  const konging = (): GameState =>
    fixture({
      phase: "discard",
      turn: "E",
      hands: { E: "b5 b9 b9 c9 c9 o9 o4 o4 dR c5 c5", S, W, N },
      melds: { E: [{ kind: "pung", tiles: ["b5", "b5", "b5"], exposed: true }] },
    });
  /** Plays `actions` from the konging table and returns its state and every event. */
  const record = (...actions: Parameters<typeof play>[1][]): { state: GameState; log: Event[] } => {
    let state = konging();
    const log: Event[] = [];
    for (const action of actions) {
      const done = play(state, action);
      state = done.state;
      log.push(...done.events);
    }
    return { state, log };
  };
  const rebuilt = (log: readonly Event[]): GameState => replayFrom(konging(), stepsFromEventLogAt(konging(), log)).state;

  it("names the konger, the tile and every robber, once all have answered", () => {
    withStyle(plainStyle({ severalWins: allWin }), () => {
      const { log } = record(
        { type: "AddedKong", seat: "E", tile: "b5" },
        { type: "Win", seat: "S", kind: "on-discard" },
        { type: "Win", seat: "W", kind: "on-discard" },
      );
      const robbed = log.filter((event) => event.type === "KongRobbed");
      assert.deepEqual(
        robbed.map(({ seq: _seq, ...event }) => event),
        [{ type: "KongRobbed", seat: "E", kind: "added", tile: "b5", by: ["S", "W"] }],
      );
      assert.ok(!log.some((event) => event.type === "KongDeclared"), "the kong never stood");
    });
  });

  it("rebuilds the kong and both robbers' claims", () => {
    withStyle(plainStyle({ severalWins: allWin }), () => {
      const { state, log } = record(
        { type: "AddedKong", seat: "E", tile: "b5" },
        { type: "Win", seat: "S", kind: "on-discard" },
        { type: "Win", seat: "W", kind: "on-discard" },
      );
      assert.deepEqual(stepsFromEvents(log), [
        { type: "AddedKong", seat: "E", tile: "b5" },
        { type: "Claim", seat: "S", kind: "mahjong", tiles: ["b5"] },
        { type: "Claim", seat: "W", kind: "mahjong", tiles: ["b5"] },
      ]);
      assert.equal(serialize(rebuilt(log)), serialize(state));
    });
  });

  it("passes a later seat that let the robbed kong go, which leaves no event", () => {
    withStyle(plainStyle({ severalWins: allWin }), () => {
      const { state, log } = record(
        { type: "AddedKong", seat: "E", tile: "b5" },
        { type: "Win", seat: "S", kind: "on-discard" },
        { type: "Pass", seat: "W" },
      );
      assert.equal(state.result?.winner, "S");
      assert.deepEqual(stepsFromEventLogAt(konging(), log).slice(-2), [
        { type: "Claim", seat: "S", kind: "mahjong", tiles: ["b5"] },
        { type: "Pass", seat: "W" },
      ]);
      assert.equal(serialize(rebuilt(log)), serialize(state));
    });
  });

  it("passes an earlier seat that let it go, and a robber the style did not let win still claimed", () => {
    withStyle(plainStyle(), () => {
      const passed = record({ type: "AddedKong", seat: "E", tile: "b5" }, { type: "Pass", seat: "S" }, { type: "Win", seat: "W", kind: "on-discard" });
      assert.equal(passed.state.result?.winner, "W");
      assert.equal(serialize(rebuilt(passed.log)), serialize(passed.state));
      // Without the hook only S wins; W's claim is still in the log, and replayed.
      const both = record({ type: "AddedKong", seat: "E", tile: "b5" }, { type: "Win", seat: "S", kind: "on-discard" }, { type: "Win", seat: "W", kind: "on-discard" });
      const robbed = both.log.find((event) => event.type === "KongRobbed");
      assert.deepEqual(robbed?.type === "KongRobbed" ? robbed.by : null, ["S", "W"]);
      assert.equal(serialize(rebuilt(both.log)), serialize(both.state));
    });
  });
});
