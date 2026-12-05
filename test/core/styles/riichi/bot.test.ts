/** The Riichi bot (src/core/styles/riichi/bot.ts and bot/): legal whole games, and its policy. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { apply, endsGame, isApplyError, newGame, nextHand, scoresNow, viewFor, type Action, type GameState, type GameView } from "../../../../src/core/game/index.ts";
import { BOT_LEVELS } from "../../../../src/core/kernel/game/bot-level.ts";
import { styleFor } from "../../../../src/core/kernel/style.ts";
import { riichiStyle } from "../../../../src/core/styles/riichi/index.ts";
import { chooseRiichiAction, riichiDiscardScores, riichiPlanTable } from "../../../../src/core/styles/riichi/bot.ts";
import { danger, waitChance, type Threat } from "../../../../src/core/styles/riichi/bot/defence.ts";
import { finishChance, handValue, readyValue } from "../../../../src/core/styles/riichi/bot/plan.ts";
import { stakesFor, type StakesInput } from "../../../../src/core/styles/riichi/bot/placement.ts";
import { resolveRules } from "../../../../src/core/styles/riichi/options.ts";
import { kindOf } from "../../../../src/core/styles/riichi/tiles.ts";
import { board, split } from "./helpers.ts";

const discardOf = (action: Action | null): string | undefined =>
  action?.type === "Discard" || action?.type === "Riichi" ? action.tile : undefined;

/** A view with its dora indicator set (the board's own comes from the seed). */
function withDora(view: GameView, indicator: string): GameView {
  return { ...view, styleTable: { ...(view.styleTable ?? {}), doraIndicators: [indicator] } };
}

/** East's view of a board, with claims on `tile` thrown by North (East's left) offered as given. */
function claimView(state: GameState, tile: string, claims: readonly Action[]): GameView {
  const view = viewFor(state, "E");
  return {
    ...view,
    phase: "claim",
    claimWindow: { discarder: "N", tile, pending: ["E"] },
    legalActions: [...claims, { type: "Pass", seat: "E" }],
  };
}

/** A threat as `threatsOf` makes it, for the defence's own tests. */
function riichiThreat(pond: string): Threat {
  return { seat: "S", ready: 1, riichi: true, loss: 5000, safe: new Set(split(pond).map(kindOf)), flushSuit: -1, simples: false };
}

describe("Riichi bot", () => {
  it("is the Riichi style's bot", () => {
    const { state } = newGame("riichi-bot-0", { style: "riichi" });
    assert.equal(styleFor(state).bot, riichiStyle.bot);
  });

  it("plays whole East-only games at every level with legal moves, and the points stay on the table", () => {
    for (const [game, level] of BOT_LEVELS.entries()) {
      let state: GameState = newGame(`riichi-bot-${game}`, { style: "riichi", styleOptions: { preset: "custom", gameLength: "tonpuusen" } }).state;
      let hands = 0;
      let wins = 0;
      for (;;) {
        for (let step = 0; state.phase !== "finished"; step++) {
          assert.ok(step < 2000, "the hand did not finish");
          const actor = state.turn;
          const action = riichiStyle.bot(viewFor(state, actor), actor, level);
          assert.ok(action !== null, `${actor} had no action in ${state.phase}`);
          const result = apply(state, action);
          assert.ok(!isApplyError(result), isApplyError(result) ? `${level}: ${result.error}` : "");
          state = result.state;
        }
        hands += 1;
        if (state.result!.kind === "win") wins += 1;
        const total = Object.values(scoresNow(state)!).reduce((sum, points) => sum + points, 0) + (state.pot ?? 0);
        assert.equal(total, 100000);
        if (endsGame(state)) break;
        state = nextHand(state).state;
      }
      assert.ok(hands >= 4, `${level}: ${hands} hands`);
      assert.ok(wins > 0, `${level}: no hand was won in ${hands}`);
    }
  });

  it("decides the same way from the same view", () => {
    const view = viewFor(board({ seats: { E: { hand: "b1 b2 b3 c4 c5 c6 o7 o8 o9 wE wS dR dG dW" } } }), "E");
    for (const level of BOT_LEVELS) assert.deepEqual(chooseRiichiAction(view, "E", level), chooseRiichiAction(view, "E", level));
  });

  it("wins whenever a win is legal, by tsumo or by ron", () => {
    const view = viewFor(board({ seats: { E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o5 o6 o7 dW dW" } } }), "E");
    const tsumo: Action = { type: "Win", seat: "E", kind: "self-drawn" };
    const ron: Action = { type: "Claim", seat: "E", kind: "mahjong", tiles: ["dW"] };
    for (const level of BOT_LEVELS) {
      assert.deepEqual(chooseRiichiAction({ ...view, legalActions: [...view.legalActions, tsumo] }, "E", level), tsumo);
      assert.deepEqual(chooseRiichiAction({ ...view, phase: "claim", legalActions: [ron, { type: "Pass", seat: "E" }] }, "E", level), ron);
    }
  });

  it("shows a ready hand at an exhaustive draw (J-081)", () => {
    const view = viewFor(board({ seats: { E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o5 o6 o7 dW" } } }), "E");
    const asked: GameView = {
      ...view,
      phase: "announce",
      legalActions: [
        { type: "ShowTenpai", seat: "E", show: false },
        { type: "ShowTenpai", seat: "E", show: true },
      ],
    };
    for (const level of BOT_LEVELS) assert.deepEqual(chooseRiichiAction(asked, "E", level), { type: "ShowTenpai", seat: "E", show: true });
  });

  it("throws a lone honour before it breaks a shape", () => {
    const view = withDora(viewFor(board({ seats: { E: { hand: "b1 b2 b3 b5 b6 c3 c4 c7 c8 o2 o2 o5 o6 wN" } } }), "E"), "dG");
    for (const level of ["medium", "hard"] as const) assert.equal(discardOf(chooseRiichiAction(view, "E", level)), "wN");
  });

  it("keeps a dora and a red five over an equal plain tile", () => {
    // Two lone tiles, c9 and o9: o9 is the dora (indicator o8), so c9 goes.
    const view = withDora(viewFor(board({ seats: { E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o2 o3 c9 o9 wE" } } }), "E"), "o8");
    const scores = riichiDiscardScores(view, "hard");
    const score = (key: string) => scores.find((entry) => entry.key === key)!.score;
    assert.ok(score("c9") > score("o9"), "the dora is kept");
    const red = withDora(viewFor(board({ seats: { E: { hand: "b1 b2 b3 c2 c3 c4 o6 o7 o8 b0 c5 wE wE dG" } } }), "E"), "dG");
    const reds = riichiDiscardScores(red, "hard");
    assert.ok(reds.find((entry) => entry.key === "c5")!.score > reds.find((entry) => entry.key === "b0")!.score, "the red five is kept");
  });

  it("goes for the ready hand when one throw makes it", () => {
    const view = withDora(viewFor(board({ seats: { E: { hand: "b2 b3 b4 c3 c4 c5 o4 o5 o6 o7 o8 wW dG dG" } } }), "E"), "wN");
    for (const level of ["medium", "hard"] as const) assert.equal(discardOf(chooseRiichiAction(view, "E", level)), "wW");
  });

  it("declares riichi on a ready closed hand with no yaku of its own", () => {
    const state = board({ seats: { E: { hand: "b1 b2 b3 b7 b8 b9 c1 c2 c3 o2 o3 o4 o9 wN" } }, drawn: "wN" });
    const view = withDora(viewFor(state, "E"), "dG");
    assert.ok(view.legalActions.some((action) => action.type === "Riichi"));
    for (const level of ["medium", "hard"] as const) {
      const action = chooseRiichiAction(view, "E", level);
      assert.equal(action?.type, "Riichi", `${level}: ${JSON.stringify(action)}`);
    }
  });

  it("calls a pon of a dragon, a yaku for the open hand", () => {
    // Two shapes short of ready with a second pair: the pon makes it one short, and gives the yaku.
    const state = board({ seats: { E: { hand: "b2 b3 b4 c6 c7 o2 o4 o8 o8 dR dR wS wW" } }, turn: "N" });
    const pon: Action = { type: "Claim", seat: "E", kind: "pung", tiles: ["dR", "dR", "dR"] };
    for (const level of BOT_LEVELS) assert.deepEqual(chooseRiichiAction(claimView(state, "dR", [pon]), "E", level), pon, level);
  });

  it("lets a tile go when the call would leave an open hand with no yaku", () => {
    // No value tile, terminals held, open tanyao impossible: the pon leaves no yaku.
    const state = board({ seats: { E: { hand: "b1 b2 b3 c1 c9 c9 o5 o5 o7 o8 wS wW dG" } }, turn: "N" });
    const pon: Action = { type: "Claim", seat: "E", kind: "pung", tiles: ["o5", "o5", "o5"] };
    for (const level of BOT_LEVELS) assert.equal(chooseRiichiAction(claimView(state, "o5", [pon]), "E", level)?.type, "Pass", level);
  });

  it("lets a tile go that would only open a good closed hand", () => {
    // A closed hand one tile from ready: a chii gains nothing it does not already have.
    const state = board({ seats: { E: { hand: "b2 b3 b4 c3 c4 c5 o3 o4 o6 o7 o8 dW dW" } }, turn: "N" });
    const chii: Action = { type: "Claim", seat: "E", kind: "chow", tiles: ["o3", "o4", "o5"] };
    for (const level of ["medium", "hard"] as const) assert.equal(chooseRiichiAction(claimView(state, "o5", [chii]), "E", level)?.type, "Pass", level);
  });

  it("lets a suited tile go that would open a hand still far from ready; an easy bot calls it", () => {
    // Three steps from ready with loose honours: the chii only opens a cheap all-simples hand.
    const state = board({ seats: { E: { hand: "b4 b6 b7 c5 c7 c9 dW o3 o3 o7 o8 wN wS" } }, turn: "N", dealer: "S" });
    const chii: Action = { type: "Claim", seat: "E", kind: "chow", tiles: ["b4", "b5", "b6"] };
    for (const level of ["medium", "hard"] as const) assert.equal(chooseRiichiAction(claimView(state, "b5", [chii]), "E", level)?.type, "Pass", level);
    assert.deepEqual(chooseRiichiAction(claimView(state, "b5", [chii]), "E", "easy"), chii);
  });

  it("folds against a riichi with a poor hand: it throws a tile the riichi cannot win on", () => {
    const state = board({
      seats: {
        E: { hand: "b1 b4 b8 c2 c6 c9 o3 o7 wE wS wW dR dG o5" },
        S: { pond: "c5 o1 b9 wN o5 b3" },
      },
      riichi: ["S"],
      left: 40,
    });
    const view = withDora(viewFor(state, "E"), "dW");
    const action = chooseRiichiAction(view, "E", "hard");
    assert.equal(discardOf(action), "o5", JSON.stringify(action));
  });

  it("pushes a ready hand against a riichi", () => {
    const state = board({
      seats: {
        E: { hand: "b2 b3 b4 c3 c4 c5 o4 o5 o6 o7 o8 dG dG c6" },
        S: { pond: "c5 o1 b9 wN o2 b3" },
      },
      riichi: ["S"],
      left: 40,
    });
    // Neither c3 nor c6 is protected by the riichi's discards; either makes the hand ready on o3-o6-o9.
    const view = withDora(viewFor(state, "E"), "wN");
    assert.ok(["c3", "c6"].includes(discardOf(chooseRiichiAction(view, "E", "hard"))!));
  });

  it("an easy bot does not defend", () => {
    const state = board({
      seats: {
        E: { hand: "b1 b4 b8 c2 c6 c9 o3 o7 wE wS wW dR dG o5" },
        S: { pond: "c5 o1 b9 wN o5 b3" },
      },
      riichi: ["S"],
      left: 40,
    });
    const view = withDora(viewFor(state, "E"), "dW");
    // Hard throws the riichi's own o5; easy keeps o5 beside o3 and o7 and throws a lone tile.
    assert.equal(discardOf(chooseRiichiAction(view, "E", "hard")), "o5");
    assert.notEqual(discardOf(chooseRiichiAction(view, "E", "easy")), "o5");
  });
});

describe("Riichi bot defence", () => {
  /** Three unseen copies of every tile. */
  const unseen = (): Int8Array => new Int8Array(34).fill(3);

  it("finds no danger in a tile the riichi discarded (genbutsu)", () => {
    assert.equal(waitChance(kindOf("c5"), riichiThreat("c5"), unseen()), 0);
  });

  it("rates a middle tile with no suji about 12 %, the same tile between two suji about 3 %", () => {
    const open = waitChance(kindOf("o5"), riichiThreat(""), unseen());
    const both = waitChance(kindOf("o5"), riichiThreat("o2 o8"), unseen());
    const one = waitChance(kindOf("o5"), riichiThreat("o2"), unseen());
    assert.ok(open > 0.09 && open < 0.15, `no suji ${open}`);
    assert.ok(both > 0.015 && both < 0.05, `double suji ${both}`);
    assert.ok(one > both && one < open, `half suji ${one}`);
  });

  it("rates a suji terminal low, and a non-suji terminal below a non-suji middle tile", () => {
    const suji = waitChance(kindOf("b1"), riichiThreat("b4"), unseen());
    const bare = waitChance(kindOf("b1"), riichiThreat(""), unseen());
    assert.ok(suji < 0.025, `suji 1: ${suji}`);
    assert.ok(bare > suji && bare < waitChance(kindOf("b5"), riichiThreat(""), unseen()));
  });

  it("rates an honour by its copies in sight", () => {
    const seen = (copies: number) => {
      const counts = unseen();
      counts[kindOf("dR")] = 4 - copies;
      return waitChance(kindOf("dR"), riichiThreat(""), counts);
    };
    assert.ok(seen(0) > seen(1) && seen(1) > seen(2) && seen(2) > seen(3));
    assert.ok(seen(2) < 0.02, `two seen ${seen(2)}`);
    assert.ok(seen(3) < 0.005, `three seen ${seen(3)}`);
  });

  it("makes a tile beside a wall (kabe) safer: no two-sided wait can use the tiles in sight", () => {
    const counts = unseen();
    counts[kindOf("c7")] = 0;
    assert.ok(waitChance(kindOf("c9"), riichiThreat(""), counts) < waitChance(kindOf("c9"), riichiThreat(""), unseen()) / 2);
    assert.ok(waitChance(kindOf("c8"), riichiThreat(""), counts) < waitChance(kindOf("c8"), riichiThreat(""), unseen()) / 2);
  });

  it("weighs the danger by how ready the opponent looks and what its hand is worth", () => {
    const threat = riichiThreat("");
    const half = { ...threat, ready: 0.5 };
    assert.ok(Math.abs(danger(kindOf("o5"), [half], unseen()) * 2 - danger(kindOf("o5"), [threat], unseen())) < 1e-9);
  });
});

describe("Riichi bot planner", () => {
  it("finishes a nearer hand more often, and a wider one more often than a narrow one", () => {
    const at = (distance: number, accepted: number) => finishChance(distance, accepted, false, 110, 16, 0.04);
    assert.ok(at(0, 8) > at(1, 22) && at(1, 22) > at(2, 40) && at(2, 40) > at(3, 55));
    assert.ok(at(1, 30) > at(1, 12));
    assert.equal(finishChance(-1, 0, false, 110, 16, 0.04), 1);
  });

  it("prices a ready open hand with no yaku at nothing, and a ready riichi hand above it", () => {
    const state = board({ seats: { E: { hand: "b2 b3 b4 c6 c7 c8 o2 o2 o6 o7", melds: [{ kind: "pung", tiles: "c1 c1 c1" }] } } });
    const view = viewFor(state, "E");
    const table = riichiPlanTable(view);
    const open = readyValue(view.player.hand, view.player.melds, table, 0, new Set());
    assert.ok(open !== null && open.value === 0, "no yaku, no win");
    const closed = readyValue(split("b2 b3 b4 c6 c7 c8 o2 o2 o6 o7 c1 c1 c1"), [], table, 1, new Set());
    assert.ok(closed !== null && closed.value > 0);
  });

  it("counts a furiten wait by tsumo only", () => {
    const view = viewFor(board({ seats: { E: { hand: "b2 b3 b4 c6 c7 c8 o2 o2 o6 o7 c1 c1 c1" } } }), "E");
    const table = riichiPlanTable(view);
    const keys = view.player.hand;
    const clean = readyValue(keys, [], table, 1, new Set())!;
    const furiten = readyValue(keys, [], table, 1, new Set([kindOf("o5")]))!;
    assert.ok(furiten.value < clean.value);
    assert.ok(furiten.value > 0, "tsumo still wins");
  });

  it("values a hand nearer to ready above the same tiles further away", () => {
    const view = viewFor(board({ seats: { E: { hand: "b2 b3 b4 c6 c7 c8 o2 o2 o6 o7 c1 c1 c1" } } }), "E");
    const table = riichiPlanTable(view);
    const tune = { simple: false };
    const ready = handValue(split("b2 b3 b4 c6 c7 c8 o2 o2 o6 o7 c1 c1 c1"), [], table, tune, { thrown: new Set(), inRiichi: 0 });
    const one = handValue(split("b2 b3 b4 c6 c7 c8 o2 o2 o6 o9 c1 c1 c1"), [], table, tune, { thrown: new Set(), inRiichi: 0 });
    assert.ok(ready > one, `${ready} > ${one}`);
  });
});

describe("Riichi bot at all last", () => {
  const stakes = (scores: StakesInput["scores"], extra: Partial<StakesInput> = {}) =>
    stakesFor({ seat: "E", dealer: "N", firstDealer: "E", scores, pot: 0, honba: 0, rules: resolveRules(undefined), weight: 1, winChance: {}, ...extra });

  it("knows the hand that may end the game: the last dealer of the last round", () => {
    const allLast = (spec: Parameters<typeof board>[0]) => (viewFor(board(spec), "E").styleTable as { allLast: boolean }).allLast;
    assert.equal(allLast({ seats: {}, dealer: "N", firstDealer: "E" }), false, "East 4 of a full game");
    assert.equal(allLast({ seats: {}, dealer: "N", firstDealer: "E", prevailingWind: "S" }), true, "South 4");
    assert.equal(allLast({ seats: {}, dealer: "W", firstDealer: "E", prevailingWind: "S" }), false, "South 3");
    assert.equal(allLast({ seats: {}, dealer: "N", firstDealer: "E", options: { preset: "custom", gameLength: "tonpuusen" } }), true, "East 4 of an East-only game");
  });

  it("prices a win by the place it moves the seat to as well as its points", () => {
    // Third, 2,000 behind second: 3,900 moves it up whoever pays (uma -10 to +10); 1,000 only off second itself.
    const third = stakes({ E: 22000, S: 24000, W: 34000, N: 20000 });
    assert.equal(third.ron(3900, "N", true), 3900 + 20000);
    assert.equal(third.ron(1000, "W", true), 1000);
    assert.equal(third.ron(1000, "S", true), 1000 + 20000, "a tie goes by seat order from the first dealer");
    // Without the place (weight 0) a win is its points.
    assert.equal(stakes({ E: 22000, S: 24000, W: 34000, N: 20000 }, { weight: 0 }).ron(3900, "N", true), 3900);
  });

  it("prices a deal-in by the place it costs: dearer to the seat just behind than to the last", () => {
    const leader = stakes({ E: 36000, S: 31000, W: 18000, N: 15000 });
    const toSecond = leader.dealIn("S", 5000);
    const toLast = leader.dealIn("N", 5000);
    assert.ok(toSecond > 20000, `${toSecond}`);
    assert.ok(toSecond > toLast && toLast > 5000, `${toLast}`);
    // Last place with nobody in reach loses only the points.
    const last = stakes({ E: 5000, S: 30000, W: 33000, N: 32000 });
    assert.ok(Math.abs(last.dealIn("S", 3900) - 3900) < 1e-6);
  });

  it("counts a riichi deposit that drops the seat a place", () => {
    assert.equal(stakes({ E: 30500, S: 30000, W: 20000, N: 19500 }).deposit, 1000 + 30000);
    assert.equal(stakes({ E: 40000, S: 25000, W: 20000, N: 15000 }).deposit, 1000);
  });

  it("lets a ron pass that leaves it last when its own draw would move it up", () => {
    // Fourth by 3,000: a ron of 2,000 off first changes nothing; a tsumo (700/1,300) passes the dealer.
    const spec = (allLast: boolean): Parameters<typeof board>[0] => ({
      seats: { E: { hand: "b2 b3 b4 c3 c4 c5 o2 o3 o4 o6 o7 c8 c8" }, W: { pond: "wN b9 o5" } },
      dealer: "N",
      turn: "W",
      left: 40,
      scores: { E: 18000, S: 30000, W: 31000, N: 21000 },
      ...(allLast ? { prevailingWind: "S" as const, firstDealer: "E" as const } : {}),
    });
    const ron: Action = { type: "Claim", seat: "E", kind: "mahjong", tiles: ["o5", "o6", "o7"] };
    const offered = (allLast: boolean): GameView => ({
      ...viewFor(board(spec(allLast)), "E"),
      phase: "claim",
      claimWindow: { discarder: "W", tile: "o5", pending: ["E"] },
      legalActions: [ron, { type: "Pass", seat: "E" }],
    });
    assert.equal(chooseRiichiAction(offered(true), "E", "hard")?.type, "Pass");
    assert.deepEqual(chooseRiichiAction(offered(false), "E", "hard"), ron, "before all last it takes every win");
    assert.deepEqual(chooseRiichiAction(offered(true), "E", "easy"), ron, "an easy bot does not play for place");
  });
});
