/**
 * Singapore play (rules/singapore/RULES.md Part I and §J-§M): instant
 * payments, missed and sacred discards, who pays a win, the drawn hand and
 * the dealer, and whole games played by a random policy.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  apply,
  draftOf,
  endsGame,
  isApplyError,
  legalActions,
  newGame,
  nextHand,
  type Draft,
  type Event,
  type GameState,
  type LedgerEntry,
} from "../../../../src/core/game/index.ts";
import { createRng } from "../../../../src/core/kernel/rng.ts";
import { onBonusExposed, onKong } from "../../../../src/core/styles/singapore/payments.ts";
import { claimOptions, finishDrawn, finishWin, onPass, afterDiscard } from "../../../../src/core/styles/singapore/play.ts";
import { updateHand } from "../../../../src/core/styles/singapore/hand-state.ts";
import { board } from "./helpers.ts";

const noEmit = (): void => {};
const paid = (draft: Draft): LedgerEntry[] => draft.ledger as LedgerEntry[];
const totalTo = (entries: readonly LedgerEntry[], seat: string): number =>
  entries.filter((entry) => entry.to === seat).reduce((sum, entry) => sum + entry.points!, 0);

describe("Singapore instant payments (S-031-S-041)", () => {
  it("a bite dealt in the opening tiles pays double; one completed later pays the exposed rate", () => {
    // The kernel sets each bonus tile out, then calls the hook.
    const setOut = (draft: Draft, tile: string, dealtTile: boolean): void => {
      (draft.players[0]!.animals ??= []).push(tile);
      onBonusExposed(draft, "E", tile, dealtTile, noEmit);
    };
    const dealt = draftOf(board({ E: {} }));
    setOut(dealt, "a1", true);
    setOut(dealt, "a2", true);
    assert.equal(paid(dealt).length, 3);
    assert.ok(paid(dealt).every((entry) => entry.points === 4 && entry.kind === "singapore:bite" && entry.during === true));

    const later = draftOf(board({ E: {} }));
    setOut(later, "a1", true);
    setOut(later, "a2", false);
    assert.deepEqual(paid(later).map((entry) => entry.points), [2, 2, 2]);
  });

  it("pays each event once, all four animals on top of both bites, and halves under H-3", () => {
    const draft = draftOf(board({ S: { animals: "a1 a2 a3 a4" } }));
    for (const tile of ["a1", "a2", "a3", "a4"]) onBonusExposed(draft, "S", tile, false, noEmit);
    onBonusExposed(draft, "S", "a4", false, noEmit);
    assert.equal(totalTo(paid(draft), "S"), 3 * (2 + 2 + 4));

    const half = draftOf(board({ S: { animals: "a1 a2" } }, { styleOptions: { scale: "half" } }));
    onBonusExposed(half, "S", "a2", false, noEmit);
    assert.deepEqual(paid(half).map((entry) => entry.points), [1, 1, 1]);
  });

  it("both own flowers are a bite; a colour set pays 4 (S-031, S-033)", () => {
    // East's flowers are number 1.
    const own = draftOf(board({ E: { flowers: "f1", seasons: "s1" } }));
    onBonusExposed(own, "E", "s1", false, noEmit);
    assert.equal(totalTo(paid(own), "E"), 6);
    const set = draftOf(board({ W: { flowers: "f1 f2 f3 f4" } }));
    onBonusExposed(set, "W", "f4", false, noEmit);
    assert.deepEqual(paid(set).map((entry) => [entry.kind, entry.points]), [["singapore:set", 4], ["singapore:set", 4], ["singapore:set", 4]]);
  });

  it("a revealed concealed kong pays 4, an exposed kong 2 (S-041)", () => {
    const draft = draftOf(board({}));
    onKong(draft, "N", "b5", "concealed", null, noEmit);
    onKong(draft, "E", "c5", "claimed", "S", noEmit);
    assert.equal(totalTo(paid(draft), "N"), 12);
    assert.equal(totalTo(paid(draft), "E"), 6);
  });
});

describe("Singapore claims (S-022, S-027, S-028)", () => {
  const ponger = { S: { hand: "b5 b5 c1 c2 c3 c4 c5 c6 o1 o2 o3 dR dG" } };

  it("chow only from the player on one's left", () => {
    const state = board({ S: { hand: "b3 b4 c1 c2 c3 c4 c5 c6 o1 o2 o3 dR dG" }, W: { hand: "b3 b4 c1 c2 c3 c4 c5 c6 o1 o2 o3 dR dG" } });
    assert.ok(claimOptions(state, "S", "b5", "E").some((option) => option.kind === "chow"));
    assert.ok(!claimOptions(state, "W", "b5", "E").some((option) => option.kind === "chow"));
  });

  it("a pong passed up bars the tile until the seat's own next turn", () => {
    const draft = draftOf(board(ponger));
    draft.claimWindow = { discarder: "E", tile: "b5", pending: ["S"], claims: [] };
    onPass(draft, "S", "b5", noEmit);
    draft.claimWindow = null;
    assert.ok(!claimOptions(draft as GameState, "S", "b5", "W").some((option) => option.kind === "pung"));
    draft.lastDiscard = { seat: "S", tile: "dG" };
    afterDiscard(draft, "S", [], noEmit);
    assert.ok(claimOptions(draft as GameState, "S", "b5", "W").some((option) => option.kind === "pung"));
    // ...and the tile it threw is now sacred to it.
    const state = draftOf(board({ S: { hand: "dG dG c1 c2 c3 c4 c5 c6 o1 o2 o3 b1 b2" } }));
    state.lastDiscard = { seat: "S", tile: "dG" };
    afterDiscard(state, "S", [], noEmit);
    assert.ok(!claimOptions(state as GameState, "S", "dG", "W").some((option) => option.kind === "pung"));
  });
});

describe("Singapore claim window: strongest claim asked first (S-026; #388)", () => {
  // East throws the tile; the seats are set as given.
  const throwing = (tile: string, seats: Parameters<typeof board>[0]): GameState => {
    const draft = draftOf(board({ E: { hand: `${tile} c1 c2 c3 c4 c5 c6 c7 c8 c9 o2 o3 o4 o5` }, ...seats }));
    draft.phase = "discard";
    draft.turn = "E";
    draft.lastDraw = null;
    draft.claimWindow = null;
    const thrown = apply(draft as GameState, { type: "Discard", seat: "E", tile });
    assert.ok(!isApplyError(thrown), isApplyError(thrown) ? thrown.error : "");
    return thrown.state;
  };
  const chower = { hand: "b3 b4 c1 c2 c3 c4 c5 c6 o1 o2 o3 dR dG" };
  const ponger = { hand: "b5 b5 c1 c2 c3 c4 c5 c6 o1 o2 o3 dR dG" };

  it("asks the pong first, and the chow is never offered when the pong takes the tile", () => {
    const state = throwing("b5", { S: chower, W: ponger });
    assert.deepEqual(state.claimWindow?.pending, ["W", "S"]);
    assert.deepEqual(legalActions(state, "S"), []);
    const ponged = apply(state, { type: "Claim", seat: "W", kind: "pung", tiles: ["b5", "b5", "b5"] });
    assert.ok(!isApplyError(ponged));
    assert.equal(ponged.state.phase, "discard");
    assert.equal(ponged.state.turn, "W");
  });

  it("offers the chow once the pong is passed up, and the pass still bars the tile (S-027)", () => {
    const state = throwing("b5", { S: chower, W: ponger });
    const passed = apply(state, { type: "Pass", seat: "W" });
    assert.ok(!isApplyError(passed));
    assert.equal(passed.state.turn, "S");
    assert.ok(legalActions(passed.state, "S").some((action) => action.type === "Claim" && action.kind === "chow"));
    assert.ok(!claimOptions(passed.state, "W", "b5", "N").some((option) => option.kind === "pung"));
  });

  it("asks a farther Thirteen Wonders ahead of a nearer pong", () => {
    const wonders = { hand: "b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW" };
    const state = throwing("b9", { S: { hand: "b9 b9 c1 c2 c3 c4 c5 c6 o1 o2 o3 dR dG" }, N: wonders });
    assert.deepEqual(state.claimWindow?.pending, ["N", "S"]);
    const won = apply(state, { type: "Claim", seat: "N", kind: "mahjong", tiles: ["b9"] });
    assert.ok(!isApplyError(won));
    assert.equal(won.state.result?.winner, "N");
  });
});

describe("Singapore settlement (S-101-S-103, S-121, S-130)", () => {
  // East wins b1 off South: a Sequence Hand, 4 tai, unit 8.
  const winner = { E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9" } };

  it("the shooter pays double, the others the unit", () => {
    const draft = draftOf(board(winner));
    assert.equal(finishWin(draft, "E", "S", false, "b1", noEmit), null);
    assert.deepEqual(paid(draft).map((entry) => [entry.from, entry.points]), [["S", 16], ["W", 8], ["N", 8]]);
    assert.equal(draft.result!.nextDealer, "E");
    assert.equal((draft.result!.details as { tai: number }).tai, 4);
  });

  it("the shooter pays for all under H-4", () => {
    const draft = draftOf(board(winner, { styleOptions: { whoPays: "shooter" } }));
    finishWin(draft, "E", "S", false, "b1", noEmit);
    assert.deepEqual(paid(draft).map((entry) => [entry.from, entry.points]), [["S", 32]]);
  });

  it("a self-draw is paid double by all; Thirteen Wonders at that rate however won", () => {
    const draft = draftOf(board({ S: { hand: "b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW dW" } }));
    finishWin(draft, "S", "W", false, "dW", noEmit);
    assert.deepEqual(paid(draft).map((entry) => entry.points), [32, 32, 32]);
    assert.equal(draft.result!.nextDealer, "S");
  });

  it("a drawn hand keeps the dealer, unless a kong was declared", () => {
    const quiet = draftOf(board({}));
    finishDrawn(quiet, "wall", noEmit);
    assert.equal(quiet.result!.nextDealer, "E");
    const kong = draftOf(board({}));
    updateHand(kong, () => ({ kongs: 1 }));
    finishDrawn(kong, "wall", noEmit);
    assert.equal(kong.result!.nextDealer, "S");
  });
});

describe("Singapore Heavenly Hand (S-090)", () => {
  // Four sets and a pair as dealt: only the dealer's own 14 tiles, no draw.
  const dealt = { E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o7 o8 o9 dR dR" } };
  const isWin = (action: { type: string; kind?: string }): boolean => action.type === "Win" && action.kind === "self-drawn";

  it("the dealer may declare a self-drawn win on the dealt tiles, though nothing was drawn", () => {
    const state = board(dealt);
    assert.equal(state.lastDraw, null);
    assert.equal(state.phase, "discard");
    assert.ok(legalActions(state, "E").some(isWin));
    // Only the dealer, and only the dealer's own turn.
    for (const seat of ["S", "W", "N"] as const) assert.ok(!legalActions(state, seat).some(isWin));
  });

  it("winning pays the limit from all three, and the dealer stays", () => {
    const result = apply(board(dealt), { type: "Win", seat: "E", kind: "self-drawn" });
    assert.ok(!isApplyError(result), isApplyError(result) ? result.error : "");
    const { state } = result;
    assert.equal(state.phase, "finished");
    assert.equal(state.result!.kind, "win");
    assert.equal(state.result!.winner, "E");
    assert.equal(state.result!.patternId, "heavenly");
    assert.equal(state.result!.points, 5);
    assert.equal(state.result!.selfDrawn, true);
    // A limit self-draw: 16, doubled to 32 by each of the others (as Thirteen Wonders above).
    assert.deepEqual(state.ledger.map((entry) => entry.points), [32, 32, 32]);
    assert.equal(state.result!.nextDealer, "E");
  });

  it("a dealt hand that does not win offers and accepts no win", () => {
    const state = board({ E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o7 o8 o9 dR dG" } });
    assert.ok(!legalActions(state, "E").some(isWin));
    assert.ok(isApplyError(apply(state, { type: "Win", seat: "E", kind: "self-drawn" })));
  });

  it("it is gone after the dealer's first discard: a winning 14 then needs a real draw", () => {
    const first = apply(board(dealt), { type: "Discard", seat: "E", tile: "dR" });
    assert.ok(!isApplyError(first));
    for (const seat of ["E", "S", "W", "N"] as const) assert.ok(!legalActions(first.state, seat).some(isWin));
    // Forcing the dealer's turn again with 14 winning tiles, nothing drawn: no win is offered.
    const again = draftOf(first.state);
    again.turn = "E";
    again.phase = "discard";
    again.players[0]!.hand = dealt.E.hand.split(" ");
    again.claimWindow = null;
    assert.ok(!legalActions(again as GameState, "E").some(isWin));
    assert.ok(isApplyError(apply(again as GameState, { type: "Win", seat: "E", kind: "self-drawn" })));
  });

  it("on a real deal the win is offered exactly when it is accepted", () => {
    const { state } = newGame("sg-heavenly-none", { style: "singapore" });
    const offered = legalActions(state, state.dealer).some(isWin);
    const win = apply(state, { type: "Win", seat: state.dealer, kind: "self-drawn" });
    assert.equal(!isApplyError(win), offered);
  });
});

describe("Singapore games", () => {
  it("deals 148 tiles, keeps 15 undrawn, and every hand's ledger sums to zero", () => {
    let hands = 0;
    let wins = 0;
    for (let game = 0; game < 6; game++) {
      let state: GameState = newGame(`sg-soak-${game}`, { style: "singapore" }).state;
      const rng = createRng(`sg-policy-${game}`);
      for (;;) {
        const events: Event[] = [];
        while (state.phase !== "finished") {
          const legal = legalActions(state, state.turn);
          assert.ok(legal.length > 0, `no action in ${state.phase}`);
          const choice = legal.find((action) => action.type === "Win") ?? legal[rng.int(legal.length)]!;
          const result = apply(state, choice);
          assert.ok(!isApplyError(result), isApplyError(result) ? result.error : "");
          state = result.state;
          events.push(...result.events);
        }
        hands += 1;
        assert.equal(state.wall.tiles.length, 148);
        const net = { E: 0, S: 0, W: 0, N: 0 };
        for (const entry of state.ledger) {
          net[entry.to] += entry.points!;
          net[entry.from] -= entry.points!;
        }
        assert.equal(net.E + net.S + net.W + net.N, 0);
        if (state.result!.kind === "drawn") {
          assert.equal(state.wall.back - state.wall.front + 1 + state.wall.loose.length, 15);
        } else {
          wins += 1;
        }
        if (endsGame(state)) break;
        state = nextHand(state).state;
      }
    }
    assert.ok(hands >= 6 * 16, `${hands} hands`);
    assert.ok(wins > 0);
  });
});
