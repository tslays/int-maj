/**
 * The Riichi turn flow on the real engine (rules/riichi/RULES.md Part I in
 * tslays/int-maj-rules): riichi and its deposit, the riichi lock, ippatsu,
 * furiten, kuikae, robbing a quad, several rons, the abortive draws.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  apply,
  isApplyError,
  legalActions,
  nextHand,
  replayFrom,
  scoresNow,
  serialize,
  stepsFromEventLogAt,
  type Action,
  type Event,
  type GameState,
  type Seat,
} from "../../../../src/core/game/index.ts";
import { viewFor } from "../../../../src/core/kernel/game/view.ts";
import { tilesLeft } from "../../../../src/core/kernel/game/state.ts";
import { handOf } from "../../../../src/core/styles/riichi/hand-state.ts";
import { indicatorIndex } from "../../../../src/core/styles/riichi/tiles.ts";
import { board, deal, play } from "./helpers.ts";

const discard = (seat: Seat, tile: string): Action => ({ type: "Discard", seat, tile });
const draw = (seat: Seat): Action => ({ type: "Draw", seat });
const pass = (seat: Seat): Action => ({ type: "Pass", seat });
const ron = (seat: Seat): Action => ({ type: "Win", seat, kind: "on-discard" });
const tsumo = (seat: Seat): Action => ({ type: "Win", seat, kind: "self-drawn" });
const riichi = (seat: Seat, tile: string): Action => ({ type: "Riichi", seat, tile });
const has = (state: GameState, seat: Seat, action: Action): boolean =>
  legalActions(state, seat).some((legal) => JSON.stringify(legal) === JSON.stringify(action));
const yakuOf = (state: GameState): string[] =>
  ((state.result!.details as { wins: { yaku: { id: string }[] }[] }).wins[0]!.yaku).map((yaku) => yaku.id);
const total = (state: GameState): number => Object.values(scoresNow(state)!).reduce((a, b) => a + b, 0) + (state.pot ?? 0);

const TOURNAMENT = { preset: "tournament" as const };

/** East ready on o5 / o8 after throwing the North wind; the others hold nothing they can call. */
const RIICHI_DEAL = {
  options: TOURNAMENT,
  hands: {
    E: "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c9 c9 wN",
    S: "b1 b5 b9 c1 c5 o1 o5 o9 wE wS wW dR dG",
    W: "b1 b5 b9 c1 c5 o1 o5 o9 wE wS wW dR dW",
    N: "b1 b5 b9 c1 c5 o1 o5 o9 wE wS wW dG dW",
  },
};

describe("Riichi: declaring riichi (J-040-J-045)", () => {
  it("offers riichi with each throw that leaves a closed ready hand, and takes the deposit once the throw stands", () => {
    const start = deal(RIICHI_DEAL);
    assert.ok(has(start, "E", riichi("E", "wN")));
    assert.ok(!has(start, "E", riichi("E", "b2")), "b2 leaves the hand not ready");
    const after = play(start, riichi("E", "wN"));
    assert.equal(after.pot, 1000);
    assert.equal(scoresNow(after)!.E, 29000);
    assert.equal(total(after), 120000);
    const hand = handOf(after);
    assert.deepEqual(hand.riichi.E, { double: true, sideways: 0 });
    assert.deepEqual(hand.ippatsu, ["E"]);
  });

  it("wins with riichi and ippatsu on the next discard, and the winner takes the deposit back", () => {
    const start = deal({ ...RIICHI_DEAL, draws: "o8" });
    const won = play(start, riichi("E", "wN"), draw("S"), discard("S", "o8"), ron("E"));
    const yaku = yakuOf(won);
    for (const id of ["double-riichi", "ippatsu", "pinfu"]) assert.ok(yaku.includes(id), `${id} in ${yaku}`);
    assert.equal(won.pot, 0);
    assert.equal(total(won), 120000);
    assert.equal(won.result!.nextDealer, "E");
    // The ura indicators are turned for a riichi winner.
    assert.equal(((won.result!.details as { uraIndicators?: string[] }).uraIndicators ?? []).length, 1);
  });

  it("locks the hand: only the drawn tile is thrown; a passed winning tile makes the seat furiten for good, but it may still win by tsumo", () => {
    const start = deal({ ...RIICHI_DEAL, draws: "c2 o5 b6 dR o8 b7 c7 o8" });
    let state = play(start, riichi("E", "wN"), draw("S"), discard("S", "c2"), draw("W"), discard("W", "o5"));
    // East may win on o5; it lets it pass.
    assert.ok(has(state, "E", ron("E")));
    state = play(state, pass("E"), draw("N"), discard("N", "b6"), draw("E"));
    const throws = legalActions(state, "E").filter((action) => action.type === "Discard");
    assert.deepEqual(throws, [discard("E", "dR")]);
    assert.ok(!has(state, "E", riichi("E", "dR")));
    state = play(state, discard("E", "dR"), draw("S"), discard("S", "o8"));
    // Furiten: no claim window for East on o8.
    assert.equal(state.phase, "draw");
    assert.equal(state.turn, "W");
    state = play(state, draw("W"), discard("W", "b7"), draw("N"), discard("N", "c7"), draw("E"));
    assert.ok(has(state, "E", tsumo("E")));
    const won = play(state, tsumo("E"));
    assert.ok(yakuOf(won).includes("menzen-tsumo"));
    assert.ok(!yakuOf(won).includes("ippatsu"));
  });

  it("refuses riichi with too few tiles left or too few points (J-041, H-10)", () => {
    const seats = { E: { hand: "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c9 c9 wN" } };
    assert.ok(has(board({ seats, left: 4 }), "E", riichi("E", "wN")));
    assert.ok(!has(board({ seats, left: 3 }), "E", riichi("E", "wN")));
    assert.ok(has(board({ seats, left: 1, options: TOURNAMENT }), "E", riichi("E", "wN")));
    assert.ok(!has(board({ seats, scores: { E: 900 } }), "E", riichi("E", "wN")));
    assert.ok(has(board({ seats, scores: { E: 900 }, options: TOURNAMENT }), "E", riichi("E", "wN")));
  });

  it("refuses riichi with an open hand", () => {
    const state = board({ seats: { E: { hand: "b2 b3 b4 c6 c7 c8 o6 o7 c9 c9 wN", melds: [{ kind: "chow", tiles: "o2 o3 o4" }] } } });
    assert.ok(!legalActions(state, "E").some((action) => action.type === "Riichi"));
  });
});

describe("Riichi: furiten (J-050, J-051)", () => {
  /** North ready on o5 / o8 with tanyao, no riichi. */
  const deal1 = () =>
    deal({
      options: TOURNAMENT,
      hands: {
        E: "b1 b5 b9 c1 c5 o1 o9 wE wS wW wN dR dG o8",
        S: "b1 b5 b9 c1 c5 o1 o9 wE wS wW dR dG dW",
        W: "b1 b9 c1 c9 o1 o9 wE wS wW wN dW dW b7",
        N: "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c4 c4",
      },
      draws: "o5 c2 b8 o5",
    });

  it("a passed winning tile bars ron until the seat's own next discard", () => {
    let state = play(deal1(), discard("E", "o8"));
    assert.ok(has(state, "N", ron("N")));
    state = play(state, pass("N"), draw("S"), discard("S", "o5"));
    assert.equal(state.turn, "W", "no claim window for a furiten North");
    state = play(state, draw("W"), discard("W", "c2"), draw("N"), discard("N", "b8"), draw("E"), discard("E", "o5"));
    assert.ok(has(state, "N", ron("N")), "free again after its own discard");
    const won = play(state, ron("N"));
    assert.ok(yakuOf(won).includes("tanyao"));
  });

  it("a winning tile among the seat's own discards bars every ron on that wait", () => {
    const state = board({
      seats: {
        E: { hand: "b1 b5 b9 c1 c5 o1 o9 wE wS wW wN dR dG o5" },
        N: { hand: "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c4 c4", pond: "o8" },
      },
      options: TOURNAMENT,
    });
    const after = play(state, discard("E", "o5"));
    assert.notEqual(after.claimWindow?.pending[0], "N");
  });
});

describe("Riichi: calls (J-021-J-024)", () => {
  it("bars swap-calling after a chii: the called tile and the one beyond the other end (kuikae, J-023)", () => {
    const state = board({
      seats: {
        E: { hand: "b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW c4" },
        S: { hand: "c5 c6 c4 c7 c2 c3 b2 b3 b4 o2 o3 o4 b8" },
      },
      options: TOURNAMENT,
    });
    const called = play(state, discard("E", "c4"), { type: "Claim", seat: "S", kind: "chow", tiles: ["c4", "c5", "c6"] });
    const throws = legalActions(called, "S").flatMap((action) => (action.type === "Discard" ? [action.tile] : []));
    assert.ok(!throws.includes("c4"));
    assert.ok(!throws.includes("c7"));
    assert.ok(throws.includes("c2"));
  });

  it("allows no call on the last discard (J-024)", () => {
    const state = board({
      seats: { E: { hand: "b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW c4" }, S: { hand: "c5 c6 c4 c4 c2 c3 b2 b3 b4 o2 o3 o4 b8" } },
      left: 0,
      options: TOURNAMENT,
    });
    const after = play(state, discard("E", "c4"));
    // S could pon c4 any other time; the wall is empty, so the hand goes to the exhaustive draw.
    assert.equal(after.claimWindow, null);
    assert.notEqual(after.phase, "claim");
  });
});

describe("Riichi: quads (J-030-J-032, J-052)", () => {
  const chankanDeal = () =>
    deal({
      options: TOURNAMENT,
      hands: {
        E: "c3 b9 c1 c9 o9 wE wS wW wN dG dG dW dW b1",
        S: "c3 c3 b5 b6 b8 c5 c6 o2 o3 o5 wE wS dR",
        W: "c2 c4 b1 b2 b3 o6 o7 o8 o1 o1 o1 c6 c6",
        N: "b4 b4 c7 c8 o4 o4 wN wW wS wE dR dG dW",
      },
      draws: "b7 c1 o9 c3",
    });
  const kongActions = (): Action[] => [
    discard("E", "c3"),
    // W could take c3 as renhou (a mangan in Tournament, H-7) and lets it go.
    pass("W"),
    { type: "Claim", seat: "S", kind: "pung", tiles: ["c3", "c3", "c3"] },
    discard("S", "dR"),
    draw("W"),
    discard("W", "b7"),
    draw("N"),
    discard("N", "c1"),
    draw("E"),
    discard("E", "o9"),
    draw("S"),
    { type: "AddedKong", seat: "S", tile: "c3" },
  ];
  const toKong = (start: GameState): GameState => play(start, ...kongActions());

  it("lets a ready hand rob an added quad, chankan its only yaku, with no kan dora for it", () => {
    const state = toKong(chankanDeal());
    assert.equal(state.claimWindow?.kind, "kong");
    const won = play(state, ron("W"));
    assert.deepEqual(yakuOf(won), ["chankan"]);
    assert.equal((won.result!.details as { doraIndicators: string[] }).doraIndicators.length, 1);
  });

  it("logs the robbed quad, so the hand replays from its events alone", () => {
    let state = chankanDeal();
    const log: Event[] = [];
    for (const action of [...kongActions(), ron("W")]) {
      const result = apply(state, action);
      if (isApplyError(result)) throw new Error(result.error);
      state = result.state;
      log.push(...result.events);
    }
    const robbed = log.find((event) => event.type === "KongRobbed");
    assert.deepEqual(robbed?.type === "KongRobbed" ? [robbed.seat, robbed.kind, robbed.tile, robbed.by] : null, ["S", "added", "c3", ["W"]]);
    assert.ok(log.some((event) => event.type === "WinDeclared" && event.robbedKong === true));
    const rebuilt = replayFrom(chankanDeal(), stepsFromEventLogAt(chankanDeal(), log));
    assert.equal(serialize(rebuilt.state), serialize(state));
    assert.deepEqual(rebuilt.events, log);
  });

  it("turns a kan dora at once when the quad stands, and the seat that let it pass is furiten", () => {
    const state = play(toKong(chankanDeal()), pass("W"));
    assert.equal(handOf(state).quads.length, 1);
    assert.equal(state.lastDraw?.end, "loose");
    assert.equal(handOf(state).passed.W, 1);
  });

  it("keeps the dora indicators in tiles that are never drawn", () => {
    const state = deal();
    const last = state.wall.tiles.length - 1;
    assert.equal(indicatorIndex(state, 0), last - 4);
    assert.equal(indicatorIndex(state, 0, true), last - 5);
    assert.equal(indicatorIndex(state, 4, true), last - 13);
    assert.equal(tilesLeft(state), 136 - 53 - 14);
  });
});

describe("Riichi: whom a set was called from (for the table's layout of it)", () => {
  const quietDeal = () =>
    deal({
      options: TOURNAMENT,
      hands: {
        E: "c3 b9 c1 c9 o9 wE wS wW wN dG dG dW dW b1",
        S: "c3 c3 b5 b6 b8 c5 c6 o2 o3 o5 wE wS dR",
        // Nothing here waits on c3, so the added quad cannot be robbed.
        W: "c1 c4 b1 b2 b3 o6 o7 o8 o1 o1 o1 c6 c6",
        N: "b4 b4 c7 c8 o4 o4 wN wW wS wE dR dG dW",
      },
      draws: "b7 c1 o9 c3",
      loose: "b2",
    });

  it("remembers the seat and the tile of a pung, and the added tile when it grows into a quad; a closed quad has neither", () => {
    let state = play(quietDeal(), discard("E", "c3"), { type: "Claim", seat: "S", kind: "pung", tiles: ["c3", "c3", "c3"] });
    const pung = state.players.find((player) => player.seat === "S")!.melds.at(-1)!;
    assert.deepEqual([pung.kind, pung.from, pung.called, pung.added], ["pung", "E", "c3", undefined]);
    state = play(state, discard("S", "dR"), draw("W"), discard("W", "b7"), draw("N"), discard("N", "c1"), draw("E"), discard("E", "o9"), draw("S"), { type: "AddedKong", seat: "S", tile: "c3" });
    const quad = state.players.find((player) => player.seat === "S")!.melds.at(-1)!;
    assert.deepEqual([quad.kind, quad.from, quad.called, quad.added], ["kong", "E", "c3", "c3"]);
    // What the player sees of a seat carries the same facts.
    assert.deepEqual(viewFor(state, "E").opponents.find((entry) => entry.seat === "S")!.melds.at(-1), { kind: "kong", tiles: quad.tiles, exposed: true, from: "E", called: "c3", added: "c3" });
  });

  it("leaves a closed quad and every other style's sets as they were", () => {
    const quiet = board({ seats: { E: { hand: "c3 c3 c3 c3 b5 b6 b8 c5 c6 o2 o3 o5 wE wS" } }, turn: "E", drawn: "wS" });
    const done = play(quiet, { type: "ConcealedKong", seat: "E", tile: "c3" });
    const kong = done.players.find((player) => player.seat === "E")!.melds.at(-1)!;
    assert.deepEqual([kong.kind, kong.exposed, kong.from, kong.called, kong.added], ["kong", false, undefined, undefined, undefined]);
  });
});

describe("Riichi: several rons (J-055, H-5)", () => {
  const seats = (third: boolean) => ({
    E: { hand: "c4 b1 b9 c1 c9 o1 o9 wE wS wW wN dR dR dG" },
    S: { hand: "b2 b3 b4 c5 c6 o2 o3 o4 o6 o7 o8 b6 b6" },
    W: { hand: "b2 b3 b4 c2 c3 o2 o3 o4 o6 o7 o8 b7 b7" },
    N: { hand: third ? "c4 c4 b6 b7 b8 o6 o7 o8 c6 c7 c8 b2 b2" : "b1 b9 c1 c9 o1 o9 wE wS wW wN dW dW dG" },
  });
  const all = (state: GameState, seatsWinning: Seat[]): GameState => {
    let current = state;
    for (const seat of seatsWinning) current = play(current, ron(seat));
    return current;
  };

  it("lets two win, and gives the deposits and honba to the first after the discarder (Casual)", () => {
    const state = board({ seats: seats(false), riichi: ["S", "W"], pot: 3000, honba: 1, scores: { S: 24000, W: 24000 } });
    const won = all(play(state, discard("E", "c4")), ["S", "W"]);
    assert.deepEqual(won.result!.winners, ["S", "W"]);
    const out = (won.deposits ?? []).filter((entry) => entry.direction === "out");
    assert.deepEqual(out.map((entry) => [entry.seat, entry.points]), [["S", 3000]]);
    const honba = won.ledger.filter((entry) => entry.kind === "riichi:honba");
    assert.deepEqual(honba.map((entry) => [entry.to, entry.points]), [["S", 300]]);
    assert.equal(won.result!.nextDealer, "S");
  });

  it("aborts on three rons in Casual", () => {
    const won = all(play(board({ seats: seats(true) }), discard("E", "c4")), ["S", "W", "N"]);
    assert.equal(won.result!.kind, "drawn");
    assert.equal(won.result!.reason, "three rons");
    assert.equal(won.result!.nextDealer, "E");
  });

  it("lets all three win in Tournament, each riichi winner taking back its own deposit and the honba", () => {
    const state = board({ seats: seats(true), options: TOURNAMENT, riichi: ["S", "W"], pot: 3000, honba: 1 });
    const won = all(play(state, discard("E", "c4")), ["S", "W", "N"]);
    assert.deepEqual(won.result!.winners, ["S", "W", "N"]);
    const out = (won.deposits ?? []).filter((entry) => entry.direction === "out").map((entry) => [entry.seat, entry.points]);
    assert.deepEqual(out, [["S", 1000], ["W", 1000], ["S", 1000]]);
    assert.equal(won.ledger.filter((entry) => entry.kind === "riichi:honba").length, 3);
  });

  it("lets only the first win with the head bump (Custom)", () => {
    const state = board({ seats: seats(true), options: { preset: "custom", severalRons: "head-bump" } });
    const won = all(play(state, discard("E", "c4")), ["S", "W", "N"]);
    assert.equal(won.result!.winner, "S");
    assert.equal(won.result!.winners, undefined);
  });
});

describe("Riichi: abortive draws (J-080, H-8)", () => {
  it("ends the hand on four winds, keeps the deal and adds a honba", () => {
    const start = deal({
      hands: {
        E: "wE b1 b9 c1 c9 o1 o9 wS wW wN dR dG dW b2",
        S: "wE b1 b9 c1 c9 o1 o9 wS wW wN dR dG b3",
        W: "wE b1 b9 c1 c9 o1 o9 wS wW wN dR dW b4",
        N: "wE b6 b8 c2 c3 o2 o3 o6 o7 wN b6 b8 c2",
      },
      draws: "c6 c7 c8",
    });
    const drawn = play(start, discard("E", "wE"), draw("S"), discard("S", "wE"), draw("W"), discard("W", "wE"), draw("N"), discard("N", "wE"));
    assert.equal(drawn.result!.kind, "drawn");
    assert.equal(drawn.result!.reason, "four winds");
    assert.equal(drawn.result!.nextDealer, "E");
    const next = nextHand(drawn).state;
    assert.equal(next.dealer, "E");
    assert.deepEqual(next.styleGame, { honba: 1 });
  });

  it("offers nine terminals on the first turn only in Casual", () => {
    const hands = { E: "b1 b9 c1 c9 o1 o9 wE wS wW b2 b3 b4 c5 c6" };
    const casual = deal({ hands: { E: "b1 b9 c1 c9 o1 o9 wE wS wW b2 b3 b4 c2 c6" } });
    assert.ok(has(casual, "E", { type: "NineTerminals", seat: "E" }));
    const drawn = play(casual, { type: "NineTerminals", seat: "E" });
    assert.equal(drawn.result!.reason, "nine terminals");
    assert.ok(!has(deal({ hands, options: TOURNAMENT }), "E", { type: "NineTerminals", seat: "E" }));
  });

  it("ends the hand when the fourth riichi stands", () => {
    const state = board({
      seats: { E: { hand: "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c9 c9 wN" } },
      riichi: ["S", "W", "N"],
      pot: 3000,
    });
    const drawn = play(state, riichi("E", "wN"));
    assert.equal(drawn.result!.reason, "four riichi");
    assert.equal(drawn.pot, 4000);
  });
});
