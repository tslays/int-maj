/** The Singapore bot (src/core/styles/singapore/bot.ts and bot/): legal whole games, and its policy. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  apply,
  isApplyError,
  newGame,
  nextHand,
  endsGame,
  viewFor,
  type Action,
  type GameState,
  type GameView,
} from "../../../../src/core/game/index.ts";
import { countsOf, KINDS } from "../../../../src/core/kernel/game/bot-kit.ts";
import { styleFor } from "../../../../src/core/kernel/style.ts";
import { singaporeStyle } from "../../../../src/core/styles/singapore/index.ts";
import { chooseSingaporeAction } from "../../../../src/core/styles/singapore/bot.ts";
import { linesOf, type PlanTable } from "../../../../src/core/styles/singapore/bot/plan.ts";
import { DEFAULT_OPTIONS } from "../../../../src/core/styles/singapore/options.ts";
import { board } from "./helpers.ts";

const discardOf = (action: Action | null): string | undefined => (action?.type === "Discard" ? action.tile : undefined);

/** East's view of a board, with a claim on `tile` from North (East's left) offered as given. */
function claimView(state: GameState, tile: string, claims: readonly Action[]): GameView {
  const view = viewFor(state, "E");
  return {
    ...view,
    phase: "claim",
    claimWindow: { discarder: "N", tile, pending: ["E"] },
    legalActions: [...claims, { type: "Pass", seat: "E" }],
  };
}

describe("Singapore bot", () => {
  it("is the Singapore style's bot", () => {
    const { state } = newGame("sg-bot-0", { style: "singapore" });
    assert.equal(styleFor(state).bot, singaporeStyle.bot);
  });

  it("plays whole games with legal moves, and wins most hands", () => {
    let hands = 0;
    let wins = 0;
    for (let game = 0; game < 3; game++) {
      let state: GameState = newGame(`sg-bot-${game}`, { style: "singapore" }).state;
      for (;;) {
        for (let step = 0; state.phase !== "finished"; step++) {
          assert.ok(step < 3000, "the hand did not finish");
          const actor = state.turn;
          const level = (["easy", "medium", "hard"] as const)[game]!;
          const action = singaporeStyle.bot(viewFor(state, actor), actor, level);
          assert.ok(action !== null, `${actor} had no action in ${state.phase}`);
          const result = apply(state, action);
          assert.ok(!isApplyError(result), isApplyError(result) ? result.error : "");
          state = result.state;
        }
        hands += 1;
        if (state.result!.kind === "win") wins += 1;
        const net = { E: 0, S: 0, W: 0, N: 0 };
        for (const entry of state.ledger) {
          net[entry.to] += entry.points!;
          net[entry.from] -= entry.points!;
        }
        assert.equal(net.E + net.S + net.W + net.N, 0);
        if (endsGame(state)) break;
        state = nextHand(state).state;
      }
    }
    assert.ok(wins / hands > 0.5, `${wins} wins in ${hands} hands`);
  });

  it("wins whenever a win is legal", () => {
    const view = viewFor(board({ E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o5 o6 o7 wN dW" } }), "E");
    const win: Action = { type: "Win", seat: "E", kind: "self-drawn" };
    for (const level of ["easy", "medium", "hard"] as const) {
      assert.deepEqual(chooseSingaporeAction({ ...view, legalActions: [...view.legalActions, win] }, "E", level), win);
    }
  });

  it("keeps a dragon pair and throws a tile that joins nothing", () => {
    const view = viewFor(board({ E: { hand: "dR dR b1 b2 b3 c4 c5 c6 o7 o8 o9 b5 c7 wN" } }), "E");
    for (const level of ["medium", "hard"] as const) {
      const tile = discardOf(chooseSingaporeAction(view, "E", level));
      assert.ok(tile !== "dR", `${level} broke the dragon pair`);
      // Medium misjudges a little (`slip`), so only Hard must find the very tile.
      if (level === "hard") assert.equal(tile, "wN", `${level} threw ${tile}`);
    }
  });

  it("never throws the third dragon to a player showing two dragon pongs (pays for all, S-111)", () => {
    const state = board({
      E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o5 o6 o7 wN dW" },
      W: {
        hand: "c7 c8 c9 o1 o1 o1 b9",
        melds: [
          { kind: "pung", tiles: "dR dR dR" },
          { kind: "pung", tiles: "dG dG dG" },
        ],
      },
    });
    const view = viewFor(state, "E");
    for (const level of ["medium", "hard"] as const) {
      assert.equal(discardOf(chooseSingaporeAction(view, "E", level)), "wN", level);
    }
  });

  it("with the wall nearly gone, throws a tile already seen rather than a fresh one (S-113, S-114)", () => {
    const state = board({
      E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o5 o6 o7 wS wN" },
      S: { hand: "c1 c1 c1 c5 c6 c7 o2 o3", melds: [{ kind: "pung", tiles: "b9 b9 b9" }, { kind: "chow", tiles: "o7 o8 o9" }], discards: "wN" },
      W: { hand: "b7 b8 b9 c8 c8 o4 o4 o4 dW dW", melds: [{ kind: "chow", tiles: "c1 c2 c3" }] },
    });
    const view = { ...viewFor(state, "E"), drawsLeft: 4 };
    assert.equal(discardOf(chooseSingaporeAction(view, "E", "hard")), "wN");
  });

  it("pongs a dragon, but lets a wind of no value go from a concealed hand", () => {
    const dragons = board({ E: { hand: "dR dR b1 b2 b3 c4 c5 c6 o7 o8 b5 c8 wN" } });
    const pongDragon: Action = { type: "Claim", seat: "E", kind: "pung", tiles: ["dR", "dR", "dR"] };
    assert.deepEqual(chooseSingaporeAction(claimView(dragons, "dR", [pongDragon]), "E", "hard"), pongDragon);

    const winds = board({ E: { hand: "wN wN b1 b2 b3 c4 c5 c6 o7 o8 o9 b5 b6" } });
    const pongWind: Action = { type: "Claim", seat: "E", kind: "pung", tiles: ["wN", "wN", "wN"] };
    assert.equal(chooseSingaporeAction(claimView(winds, "wN", [pongWind]), "E", "hard")?.type, "Pass");
  });

  it("decides from the seat's own view only", () => {
    const base = board({
      E: { hand: "dR dR b1 b2 b3 c4 c5 c6 o7 o8 o9 b5 c7 wN" },
      S: { hand: "b4 b4 b4 c1 c2 c3 o1 o2 o3 wE wE wS wS" },
    });
    const other = board({
      E: { hand: "dR dR b1 b2 b3 c4 c5 c6 o7 o8 o9 b5 c7 wN" },
      S: { hand: "o5 o5 o6 o6 c7 c8 c9 b6 b7 b8 dG dG dG" },
    });
    assert.deepEqual(viewFor(base, "E").opponents, viewFor(other, "E").opponents);
    for (const level of ["easy", "medium", "hard"] as const) {
      assert.deepEqual(chooseSingaporeAction(viewFor(base, "E"), "E", level), chooseSingaporeAction(viewFor(other, "E"), "E", level));
    }
  });

  it("is deterministic: the same view gives the same action", () => {
    const view = viewFor(board({ E: { hand: "dR dR b1 b2 b3 c4 c5 c6 o7 o8 o9 b5 c7 wN" } }), "E");
    for (const level of ["easy", "medium", "hard"] as const) {
      assert.deepEqual(chooseSingaporeAction(view, "E", level), chooseSingaporeAction(view, "E", level));
    }
  });
});

describe("Singapore bot planner", () => {
  const table = (options: Partial<typeof DEFAULT_OPTIONS> = {}): PlanTable => ({
    seatWind: "E",
    prevailingWind: "E",
    options: { ...DEFAULT_OPTIONS, ...options },
    unseen: new Int8Array(KINDS).fill(3),
    pool: 100,
    draws: 10,
    bonusChance: 0.1,
    taiBonusChance: 0.03,
  });
  const tune = { simple: false, haste: 0.5, greed: 1 };
  const plain = (spec: string) => ({ concealed: countsOf(spec.split(" ")), melds: [], bonusTai: 0, hasBonus: false });
  const base = (spec: string, options?: Partial<typeof DEFAULT_OPTIONS>) =>
    linesOf(plain(spec), table(options), tune).find((line) => line.id === "base")!;

  it("prices a hand with tai above the same shape without (S-063)", () => {
    // The same ready shape, waiting on the pair: a dragon pong scores, a pong of no value does not.
    const valued = base("dR dR dR b1 b2 b3 c4 c5 c6 o7 o8 o9 b5");
    const plainPong = base("wN wN wN b1 b2 b3 c4 c5 c6 o7 o8 o9 b5");
    assert.equal(valued.shanten, plainPong.shanten);
    assert.ok(valued.value > 2 * plainPong.value, `${valued.value} vs ${plainPong.value}`);
  });

  it("follows the table's minimum tai (H-1)", () => {
    const one = base("dR dR dR b1 b2 b3 c4 c5 c6 o7 o8 o9 b5");
    const two = base("dR dR dR b1 b2 b3 c4 c5 c6 o7 o8 o9 b5", { minTai: 2 });
    assert.ok(two.value < one.value / 2, "1 tai is short of a 2-tai minimum");
    const three = base("dR dR dR b1 b2 b3 c4 c5 c6 o7 o8 o9 b5", { minTai: 3 });
    assert.ok(three.value < two.value, "a 3-tai minimum is further off than a 2-tai one");
  });

  it("finds the flush and all-pungs lines in a hand that has them", () => {
    const lines = linesOf(plain("b1 b1 b1 b3 b3 b3 b5 b5 b5 b7 b7 b8 b9"), table(), tune);
    const ids = lines.map((line) => line.id);
    assert.ok(ids.includes("full-flush") && ids.includes("triplets"), ids.join(","));
    const flush = lines.find((line) => line.id === "full-flush")!;
    assert.ok(flush.value > lines.find((line) => line.id === "base")!.value);
  });
});
