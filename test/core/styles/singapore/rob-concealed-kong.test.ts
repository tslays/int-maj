/**
 * A Thirteen Wonders robs a concealed kong (S-042, S-086, S-097, S-102). The
 * kernel opens the same rob window as for an added kong when a seat qualifies
 * (`Style.robsConcealedKong`); Western has no such hand, so it never does.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  apply,
  describeEvent,
  isApplyError,
  replayFrom,
  serialize,
  stepsFromEventLogAt,
  legalActions,
  newGame,
  viewFor,
  type ApplyResult,
  type Event,
  type GameState,
  type Seat,
} from "../../../../src/core/game/index.ts";
import { westernStyle } from "../../../../src/core/styles/western/index.ts";
import { singaporeStyle } from "../../../../src/core/styles/singapore/index.ts";
import { board, type SeatSetup } from "./helpers.ts";

type Mutable = { -readonly [K in keyof GameState]: GameState[K] };

const ok = (result: ApplyResult): { state: GameState; events: readonly { type: string }[] } => {
  assert.ok(!isApplyError(result), isApplyError(result) ? result.error : "");
  return result;
};

/** East holds four wE (and a chow-ish rest): a concealed kong on its turn. */
const konger: SeatSetup = { hand: "wE wE wE wE b2 b3 b4 c2 c3 c4 o2 o3 o4 c5" };
const kongsOf = (tile: string): SeatSetup => ({ hand: `${tile} ${tile} ${tile} ${tile} b2 b3 b4 c2 c3 c4 o2 o3 o4 c5` });
// Twelve of the thirteen terminals and honours, a duplicate, and no wE: waiting on wE alone.
const wonders = (duplicate: string): SeatSetup => ({ hand: `b1 b9 c1 c9 o1 o9 wS wW wN dR dG dW ${duplicate}` });
const total = (state: GameState, to: Seat): number => state.ledger.filter((entry) => entry.to === to).reduce((sum, entry) => sum + entry.points!, 0);
const declare = (state: GameState, tile = "wE"): GameState => ok(apply(state, { type: "ConcealedKong", seat: "E", tile })).state;

describe("a concealed kong and the rob window (S-042)", () => {
  it("opens for a seat that would complete Thirteen Wonders with the tile", () => {
    const state = board({ E: konger, S: wonders("dR") });
    const { state: opened, events } = ok(apply(state, { type: "ConcealedKong", seat: "E", tile: "wE" }));
    assert.equal(opened.phase, "claim");
    assert.equal(opened.turn, "S");
    assert.equal(opened.claimWindow!.kind, "kong");
    assert.deepEqual(opened.claimWindow!.pending, ["S"]);
    assert.deepEqual(opened.claimWindow!.kong, { seat: "E", tile: "wE", meldIndex: -1, concealed: true });
    // Nothing is made or paid until the window closes.
    assert.equal(opened.players.find((player) => player.seat === "E")!.melds.length, 0);
    assert.deepEqual(opened.ledger, []);
    assert.ok(!events.some((event) => event.type === "KongDeclared"));
    assert.deepEqual(
      legalActions(opened, "S").map((action) => action.type),
      ["Claim", "Win", "Pass"],
    );
  });

  it("is asked in turn order after the konger, every qualifying seat", () => {
    const state = board({ E: konger, S: wonders("dR"), N: wonders("dG") });
    const opened = declare(state);
    assert.deepEqual(opened.claimWindow!.pending, ["S", "N"]);
    // S passes up the rob; N takes it.
    const afterPass = ok(apply(opened, { type: "Pass", seat: "S" })).state;
    assert.equal(afterPass.turn, "N");
    const { state: won } = ok(apply(afterPass, { type: "Win", seat: "N", kind: "on-discard" }));
    assert.equal(won.result!.winner, "N");
    assert.equal(won.result!.from, "E");
  });

  it("does not open for a seat that would win another way (only Thirteen Wonders robs)", () => {
    // Waits on b5 with a Sequence Hand: it could rob an added kong, not a concealed one.
    const ordinary: SeatSetup = { hand: "b3 b4 c1 c2 c3 c4 c5 c6 o1 o2 o3 c9 c9" };
    const state = board({ E: kongsOf("b5"), S: ordinary });
    const { state: after, events } = ok(apply(state, { type: "ConcealedKong", seat: "E", tile: "b5" }));
    assert.equal(after.claimWindow, null);
    assert.equal(after.phase, "discard");
    assert.ok(events.some((event) => event.type === "KongDeclared"));
    assert.ok(after.ledger.some((entry) => entry.kind === "singapore:kong"), "the kong is paid");
  });

  it("does not open when the kong tile is not the one Thirteen Wonders waits on", () => {
    // S waits on wE alone; a kong of c5 is of no use to it.
    const state = board({ E: kongsOf("c5"), S: wonders("dR") });
    const after = declare(state, "c5");
    assert.equal(after.claimWindow, null);
    assert.ok(after.players.find((player) => player.seat === "E")!.melds.some((meld) => meld.kind === "kong"));
  });

  it("does not open for a tile the seat is barred from (S-027, S-028)", () => {
    const state = board({ E: konger, S: wonders("dR") }) as Mutable;
    state.styleHand = { ...(state.styleHand as object), barred: { S: ["wE"] } } as unknown as GameState["styleHand"];
    assert.equal(declare(state).claimWindow, null);
  });

  it("does not open for a seat with a set out, which cannot be Thirteen Wonders", () => {
    const state = board({ E: konger, S: { hand: "b1 b9 c1 c9 o1 o9 wS wW wN dR", melds: [{ kind: "pung", tiles: "dG dG dG" }] } });
    assert.equal(declare(state).claimWindow, null);
  });

  it("is passed up: the kong is made, paid 4 by each (S-041), and the konger draws a replacement", () => {
    const state = board({ E: konger, S: wonders("dR") });
    const opened = declare(state);
    const { state: after, events } = ok(apply(opened, { type: "Pass", seat: "S" }));
    assert.equal(after.phase, "discard");
    assert.equal(after.turn, "E");
    assert.equal(after.claimWindow, null);
    assert.equal(after.players.find((player) => player.seat === "E")!.melds.at(-1)!.kind, "kong");
    assert.equal(total(after, "E"), 12);
    assert.ok(events.some((event) => event.type === "KongDeclared"));
    assert.ok(events.some((event) => event.type === "KongReplacementDrawn"));
  });
});

describe("a robbed concealed kong settles as a Thirteen Wonders win (S-097, S-102)", () => {
  const robbed = (styleOptions?: Record<string, unknown>): GameState => {
    const state = board({ E: konger, S: wonders("dR") }, styleOptions === undefined ? {} : { styleOptions });
    return ok(apply(declare(state), { type: "Win", seat: "S", kind: "on-discard" })).state;
  };

  it("the robber wins the limit, and the kong is never made or paid", () => {
    const after = robbed();
    assert.equal(after.phase, "finished");
    assert.equal(after.result!.kind, "win");
    assert.equal(after.result!.winner, "S");
    assert.equal(after.result!.from, "E");
    assert.equal(after.result!.selfDrawn, false, "robbing the kong is a discard win (S-101)");
    assert.equal(after.result!.patternId, "thirteen-wonders");
    assert.ok(!after.ledger.some((entry) => entry.kind === "singapore:kong"), "no kong payment");
    const east = after.players.find((player) => player.seat === "E")!;
    assert.equal(east.melds.length, 0, "the kong is not declared");
    assert.deepEqual(east.hand.filter((key) => key === "wE"), ["wE", "wE", "wE"], "the robber took one of the four");
    const south = after.players.find((player) => player.seat === "S")!;
    assert.equal(south.hand.length, 14);
    assert.ok(south.hand.includes("wE"));
  });

  it("the Robbing the Kong tai (S-097) is listed, but the limit is the limit: it adds nothing", () => {
    const { details } = robbed().result!;
    const elements = (details as { elements: { id: string; tai: number }[]; tai: number; raw: number; limit: boolean });
    assert.ok(elements.elements.some((element) => element.id === "robbing-kong" && element.tai === 1));
    assert.ok(elements.elements.some((element) => element.id === "thirteen-wonders"));
    assert.equal(elements.tai, 5);
    assert.equal(elements.raw, 5, "1 + the limit is still the cap");
    assert.equal(elements.limit, true);
    assert.equal(robbed().result!.points, 5);
  });

  it("every loser pays 32 at the self-draw rate, the robbed player as one of them (S-102)", () => {
    const after = robbed();
    const wins = after.ledger.filter((entry) => entry.kind === "win");
    assert.deepEqual(
      wins.map((entry) => [entry.from, entry.to, entry.points]).sort(),
      [["E", "S", 32], ["N", "S", 32], ["W", "S", 32]],
    );
    assert.ok(wins.every((entry) => /self-draw rate/.test(entry.reason!)));
    assert.equal(total(after, "S"), 96);
  });

  it("is the same under the shooter-pays-all house rule and a cap of 10 (S-102 pays no one specially)", () => {
    const shooter = robbed({ whoPays: "shooter" });
    assert.deepEqual(shooter.ledger.map((entry) => [entry.from, entry.points]).sort(), [["E", 32], ["N", 32], ["W", 32]]);
    const tens = robbed({ limit: 10, minTai: 2 });
    assert.equal(tens.result!.points, 10);
    assert.deepEqual(tens.ledger.map((entry) => entry.points), [1024, 1024, 1024]);
  });
});

describe("the bots take the rob", () => {
  it("a Singapore bot wins on a robbable concealed kong, at every level", () => {
    const opened = declare(board({ E: konger, S: wonders("dR") }));
    for (const level of ["easy", "medium", "hard"] as const) {
      assert.deepEqual(singaporeStyle.bot(viewFor(opened, "S"), "S", level), { type: "Win", seat: "S", kind: "on-discard" });
    }
  });

  it("a bot konger declares it, and a bot robber then wins: a whole hand through the table", () => {
    let state = board({ E: konger, S: wonders("dR") });
    for (let step = 0; step < 6 && state.phase !== "finished"; step++) {
      const seat = state.phase === "claim" ? state.claimWindow!.pending[0]! : state.turn;
      const action = singaporeStyle.bot(viewFor(state, seat), seat, "hard");
      assert.ok(action !== null);
      state = ok(apply(state, action)).state;
    }
    assert.equal(state.result?.kind, "win");
    assert.equal(state.result?.patternId, "thirteen-wonders");
    assert.equal(state.result?.winner, "S");
  });
});

describe("Western has no hand that robs a concealed kong (I p. 21)", () => {
  it("the hook is false, whatever the seat waits on", () => {
    const game = newGame("western-concealed-kong", {}).state;
    for (const seat of ["E", "S", "W", "N"] as const) assert.equal(westernStyle.robsConcealedKong(game, seat, "b5"), false);
  });

  it("a concealed kong opens no window although another seat waits on its tile", () => {
    const state = JSON.parse(JSON.stringify(newGame("western-concealed-kong", {}).state)) as Mutable;
    state.phase = "discard";
    state.turn = "E";
    state.lastDraw = null;
    state.claimWindow = null;
    const players = state.players as unknown as { seat: Seat; hand: string[]; melds: unknown[] }[];
    for (const player of players) {
      player.melds = [];
      if (player.seat === "E") player.hand = ["b5", "b5", "b5", "b5", "b2", "b3", "b4", "c2", "c3", "c4", "o2", "o3", "o4", "c5"];
      // S waits on b5 (and b2) with a chow: it would win on a discard of b5.
      else if (player.seat === "S") player.hand = ["b3", "b4", "c1", "c2", "c3", "c4", "c5", "c6", "o1", "o2", "o3", "c9", "c9"];
    }
    const { state: after } = ok(apply(state as GameState, { type: "ConcealedKong", seat: "E", tile: "b5" }));
    assert.equal(after.claimWindow, null);
    assert.equal(after.phase, "discard");
    assert.ok(after.players.find((player) => player.seat === "E")!.melds.some((meld) => meld.kind === "kong"));
  });
});

describe("a robbed concealed kong in the event log", () => {
  const table = (): GameState => board({ E: konger, S: wonders("dR"), N: wonders("dG") });
  const record = (...actions: Parameters<typeof apply>[1][]): { state: GameState; log: Event[] } => {
    let state = table();
    const log: Event[] = [];
    for (const action of actions) {
      const done = ok(apply(state, action));
      state = done.state;
      log.push(...(done.events as Event[]));
    }
    return { state, log };
  };

  it("says which concealed kong was robbed, by whom, and replays", () => {
    const { state, log } = record({ type: "ConcealedKong", seat: "E", tile: "wE" }, { type: "Pass", seat: "S" }, { type: "Win", seat: "N", kind: "on-discard" });
    assert.equal(describeEvent(log[0]!), "N robs E's concealed kong of wE");
    const win = log.find((event) => event.type === "WinDeclared");
    assert.equal(win?.type === "WinDeclared" && win.robbedKong, true);
    assert.equal(serialize(replayFrom(table(), stepsFromEventLogAt(table(), log)).state), serialize(state));
  });

  it("passes the seat after the robber, which says nothing when it lets the kong go", () => {
    const { state, log } = record({ type: "ConcealedKong", seat: "E", tile: "wE" }, { type: "Win", seat: "S", kind: "on-discard" }, { type: "Pass", seat: "N" });
    assert.equal(state.result!.winner, "S");
    const steps = stepsFromEventLogAt(table(), log);
    assert.deepEqual(steps, [
      { type: "ConcealedKong", seat: "E", tile: "wE" },
      { type: "Claim", seat: "S", kind: "mahjong", tiles: ["wE"] },
      { type: "Pass", seat: "N" },
    ]);
    assert.equal(serialize(replayFrom(table(), steps).state), serialize(state));
  });
});
