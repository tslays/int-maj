/**
 * The console bot's contract: it acts only from the view's legal actions,
 * wins when it can, and is blind to the other three concealed hands.
 *
 * The self-play case is deliberately short: the soak test is the broad
 * exercise, while these cases pin the policy's observable promises.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  apply,
  isApplyError,
  legalActions,
  newGame,
  viewFor,
  type Action,
  type GameState,
} from "../../../../src/core/game/index.ts";
import { BOT_LEVELS, chooseAction, isBotLevel, situationFor, type BotLevel } from "../../../../src/core/styles/western/game/bot.ts";
import { completion, countsOf, indexOf, type Goal, type Odds } from "../../../../src/core/styles/western/game/bot/plan.ts";
import { fixture, play } from "../../../helpers/game-fixture.ts";
import { decisionOf } from "../../../../src/core/kernel/game/actions.ts";

/** A wall long enough that the bot still expects to draw for a while. */
const LONG_WALL: readonly string[] = Array.from(
  { length: 60 },
  (_, index) => ["c6", "o9", "dW", "c3", "o5", "wN"][index % 6]!,
);

function sameAction(a: Action, b: Action): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

describe("bot self-play", () => {
  for (const seed of ["bot-table-a", "bot-table-b"]) {
    it(`returns only legal actions for every decision (${seed})`, () => {
      let state = newGame(seed).state;
      let steps = 0;
      while (state.phase !== "finished" && steps < 500) {
        const seat = state.turn;
        const view = viewFor(state, seat);
        const action = chooseAction(view, seat);
        assert.notEqual(action, null, `${seat} had no action in ${view.phase}`);
        assert.ok(
          view.legalActions.some((candidate) => sameAction(candidate, action!)),
          `${seat} chose ${JSON.stringify(action)} outside legalActions`,
        );
        const result = apply(state, action!);
        assert.ok(!isApplyError(result), `${seed}: ${isApplyError(result) ? result.error : ""}`);
        if (isApplyError(result)) return;
        state = result.state;
        steps += 1;
      }
      assert.equal(state.phase, "finished", `${seed} did not terminate`);
    });
  }
});

describe("bot policy", () => {
  it("takes a self-drawn win when it is legal", () => {
    const state = fixture({
      hands: {
        E: "b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5 b5",
        S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
        W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
        N: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
      },
      wall: ["o1", "o2", "o3"],
      phase: "discard",
      turn: "E",
      lastDraw: { seat: "E", tile: "b5", end: "front" },
    });
    const view = viewFor(state, "E");
    assert.ok(view.legalActions.some((action) => action.type === "Win"));
    const action = chooseAction(view, "E");
    assert.equal(action?.type, "Win");
  });

  it("takes a mahjong claim when it completes on another seat's discard", () => {
    const state = fixture({
      hands: {
        E: "b1 b1 b1 c1 c2 c3 o1 o1 o1 o2 o3 o4 wE b5",
        S: "b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5",
        W: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
        N: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
      },
      wall: ["o1", "o2", "o3", "o4"],
      phase: "discard",
      turn: "E",
    });
    const discarded = play(state, { type: "Discard", seat: "E", tile: "b5" });
    assert.equal(discarded.state.phase, "claim");
    const view = viewFor(discarded.state, "S");
    assert.ok(view.legalActions.some((action) => action.type === "Win"));
    assert.equal(chooseAction(view, "S")?.type, "Win");
  });

  it("declares fishing when the engine offers it", () => {
    const state = fixture({
      hands: {
        E: "b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5",
        S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
        W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
        N: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
      },
      wall: ["o1", "o2", "o3"],
      phase: "announce",
      turn: "E",
    });
    const view = viewFor(state, "E");
    const fishing = view.legalActions.find((action) => action.type === "DeclareFishing");
    assert.notEqual(fishing, undefined);
    const action = chooseAction(view, "E");
    assert.equal(action?.type, "DeclareFishing");
  });

  it("names the hand being fished for on the offered announcement", () => {
    const state = fixture({
      hands: {
        E: "b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5",
        S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
        W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
        N: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
      },
      wall: ["o1", "o2", "o3"],
      phase: "announce",
      turn: "E",
    });
    const fishing = viewFor(state, "E").legalActions.find((action) => action.type === "DeclareFishing");
    assert.equal(fishing?.type === "DeclareFishing" ? typeof fishing.hand : null, "string");
    assert.ok(fishing?.type === "DeclareFishing" && fishing.hand !== "");
    // The recorded decision carries the wait only, never the display name.
    assert.ok(fishing !== undefined && !("hand" in decisionOf(fishing)));
  });

  it("lets a discard go rather than break a concealed special hand", () => {
    // South is one tile (the North wind) from Wriggly Snake, a concealed-only
    // limit hand. A pung of b5 would expose the hand and forfeit it.
    const state = fixture({
      hands: {
        E: "c1 c1 c1 c2 c3 c4 o1 o1 o1 o2 o3 o4 wE b5",
        S: "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW b5",
        W: "c7 c8 c9 c7 c8 c9 o2 o3 o4 dR dR dG dG",
        N: "c5 c6 c7 o5 o6 o7 o7 o8 o9 dW dW dG c2",
      },
      wall: LONG_WALL,
      phase: "discard",
      turn: "E",
    });
    const discarded = play(state, { type: "Discard", seat: "E", tile: "b5" });
    const view = viewFor(discarded.state, "S");
    assert.ok(view.legalActions.some((action) => action.type === "Claim" && action.kind === "pung"));
    assert.equal(chooseAction(view, "S")?.type, "Pass");
  });

  it("claims a pung that brings an exposed hand within one tile", () => {
    // South has already exposed red dragons; the pung of b2 leaves it
    // fishing for an all-bamboo ordinary hand.
    const state = fixture({
      hands: {
        E: "c1 c1 c1 c2 c3 c4 o1 o1 o1 o2 o3 o4 wN b2",
        S: "b2 b2 b5 b5 b7 b8 wE wE wE c9",
        W: "c7 c8 c9 c7 c8 c9 o2 o3 o4 dG dG dW dW",
        N: "c5 c6 c7 o5 o6 o7 o7 o8 o9 dW dG wS wS",
      },
      melds: { S: [{ kind: "pung", tiles: ["dR", "dR", "dR"], exposed: true }] },
      wall: LONG_WALL,
      phase: "discard",
      turn: "E",
    });
    const discarded = play(state, { type: "Discard", seat: "E", tile: "b2" });
    const view = viewFor(discarded.state, "S");
    const action = chooseAction(view, "S");
    assert.equal(action?.type, "Claim");
    assert.equal(action?.type === "Claim" ? action.kind : null, "pung");
  });

  it("keeps the tiles of a special hand it is close to", () => {
    // Nine bamboo in a run and three winds: East throws the stray character,
    // not a tile of the Wriggly Snake.
    const state = fixture({
      hands: {
        E: "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW c5 o7",
        S: "c1 c1 c1 c2 c3 c4 o1 o1 o1 o2 o3 o4 wN",
        W: "c7 c8 c9 c7 c8 c9 o2 o3 o4 dR dR dG dG",
        N: "c5 c6 c7 o5 o6 o7 o7 o8 o9 dW dW dG c2",
      },
      wall: LONG_WALL,
      phase: "discard",
      turn: "E",
    });
    const action = chooseAction(viewFor(state, "E"), "E");
    assert.equal(action?.type, "Discard");
    assert.ok(
      action?.type === "Discard" && (action.tile === "c5" || action.tile === "o7"),
      `discarded ${JSON.stringify(action)}`,
    );
  });

  it("does not feed a fishing player whose exposed sets show the suit it needs", () => {
    // South shows the fish and three exposed sets of characters, so a
    // character could be the tile it needs: East throws the circle instead.
    const state = fixture({
      hands: {
        E: "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW c5 o7",
        S: "c8 c8 wN wN",
        W: "c7 c8 c9 c7 c8 c9 o2 o3 o4 dR dR dG dG",
        N: "c5 c6 c7 o5 o6 o7 o7 o8 o9 dW dW dG c2",
      },
      melds: {
        S: [
          { kind: "pung", tiles: ["c1", "c1", "c1"], exposed: true },
          { kind: "pung", tiles: ["c3", "c3", "c3"], exposed: true },
          { kind: "chow", tiles: ["c4", "c5", "c6"], exposed: true },
        ],
      },
      wall: LONG_WALL,
      phase: "discard",
      turn: "E",
      fishing: [{ seat: "S", wait: ["c8", "wN"], tier: "calculate" }],
    });
    const view = viewFor(state, "E");
    assert.deepEqual(view.fishing, [{ seat: "S", wait: [], tier: null }], "the wait stays hidden");
    assert.deepEqual(chooseAction(view, "E"), { type: "Discard", seat: "E", tile: "o7" });
  });

  it("keeps an ordinary wait quiet while the wall is long", () => {
    // East waits on an all-bamboo ordinary hand early in the hand: showing
    // the fish would earn little and warn the table.
    const state = fixture({
      hands: {
        E: "b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5",
        S: "c1 c1 c1 c2 c3 c4 o1 o1 o1 o2 o3 o4 wN",
        W: "c7 c8 c9 c7 c8 c9 o2 o3 o4 dR dR dG dG",
        N: "c5 c6 c7 o5 o6 o7 o7 o8 o9 dW dW dG c2",
      },
      wall: LONG_WALL,
      phase: "announce",
      turn: "E",
    });
    const view = viewFor(state, "E");
    assert.ok(view.legalActions.some((action) => action.type === "DeclareFishing"));
    assert.equal(chooseAction(view, "E")?.type, "Pass");
  });

  it("is blind to the other seats' concealed tiles", () => {
    const shared = {
      hands: {
        E: "b1 b1 b1 c1 c2 c3 o1 o1 o1 o2 o3 o4 wE dG",
        W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
        N: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
      },
      wall: ["o1", "o2", "o3", "o4"],
      phase: "discard" as const,
      turn: "E" as const,
    };
    const first = fixture({
      ...shared,
      hands: { ...shared.hands, S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN" },
    });
    const second = fixture({
      ...shared,
      hands: { ...shared.hands, S: "b1 b2 b3 c1 c2 c3 o4 o5 o6 wW wW wW wE" },
    });

    assert.notDeepEqual(first.players, second.players);
    assert.deepEqual(viewFor(first, "E"), viewFor(second, "E"));
    assert.deepEqual(
      chooseAction(viewFor(first, "E"), "E"),
      chooseAction(viewFor(second, "E"), "E"),
    );
  });

  it("never discards a fixed fishing wait", () => {
    const state = fixture({
      hands: {
        E: "b1 b2 b3 b5 c1 c2 c4 c5 o1 o4 o7 wS dR dW",
        S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
        W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
        N: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
      },
      wall: ["o1", "o2", "o3"],
      phase: "discard",
      turn: "E",
      fishing: [{ seat: "E", wait: ["b5"], tier: "calculate" }],
    });
    const action = chooseAction(viewFor(state, "E"), "E");
    assert.equal(action?.type, "Discard");
    assert.notEqual(action?.type === "Discard" ? action.tile : "", "b5");
  });

  it("rejects a view for a different seat", () => {
    const state = fixture({ phase: "discard", turn: "E" });
    assert.throws(
      () => chooseAction(viewFor(state, "E"), "S"),
      /view for E, not S/,
    );
  });
});

describe("bot levels", () => {
  it("names easy, medium and hard, and nothing else", () => {
    assert.deepEqual([...BOT_LEVELS], ["easy", "medium", "hard"]);
    assert.ok(isBotLevel("medium"));
    assert.ok(!isBotLevel("expert"));
    assert.ok(!isBotLevel(undefined));
  });

  for (const level of ["easy", "medium"] as const) {
    it(`plays only legal actions to the end of a hand at ${level}`, () => {
      let state = newGame(`bot-level-${level}`).state;
      let steps = 0;
      while (state.phase !== "finished" && steps < 500) {
        const seat = state.turn;
        const view = viewFor(state, seat);
        const action = chooseAction(view, seat, level);
        assert.ok(
          action !== null && view.legalActions.some((candidate) => sameAction(candidate, action)),
          `${seat} chose ${JSON.stringify(action)} outside legalActions`,
        );
        const result = apply(state, action!);
        assert.ok(!isApplyError(result));
        if (isApplyError(result)) return;
        state = result.state;
        steps += 1;
      }
      assert.equal(state.phase, "finished");
    });
  }

  it("plays hard by default, and each level is deterministic", () => {
    // Follow a hard game and ask every level at each decision: the default
    // is hard, the same view gives the same action, and the weaker levels
    // decide differently more often the weaker they are.
    let state = newGame("bot-level-compare").state;
    const differs: Record<BotLevel, number> = { easy: 0, medium: 0, hard: 0 };
    let decisions = 0;
    while (state.phase !== "finished") {
      const seat = state.turn;
      const view = viewFor(state, seat);
      const hard = chooseAction(view, seat, "hard")!;
      assert.deepEqual(chooseAction(view, seat), hard);
      for (const level of BOT_LEVELS) {
        const action = chooseAction(view, seat, level);
        assert.deepEqual(chooseAction(view, seat, level), action, `${level} is not deterministic`);
        if (!sameAction(action!, hard)) differs[level] += 1;
      }
      if (view.legalActions.length > 1) decisions += 1;
      const result = apply(state, hard);
      assert.ok(!isApplyError(result));
      if (isApplyError(result)) return;
      state = result.state;
    }
    assert.equal(differs.hard, 0);
    assert.ok(differs.medium > 0, "medium never decided differently from hard");
    assert.ok(differs.easy > differs.medium, `easy ${differs.easy}, medium ${differs.medium} of ${decisions}`);
  });

  it("still takes a win at every level", () => {
    const state = fixture({
      hands: {
        E: "b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5 b5",
        S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
        W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
        N: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
      },
      wall: ["o1", "o2", "o3"],
      phase: "discard",
      turn: "E",
      lastDraw: { seat: "E", tile: "b5", end: "front" },
    });
    for (const level of BOT_LEVELS) assert.equal(chooseAction(viewFor(state, "E"), "E", level)?.type, "Win", level);
  });
});

describe("the race discount (haste)", () => {
  // Two missing tiles of one kind, every copy still unseen.
  const goal: Goal = {
    need: countsOf(["c5", "c5", "c5"]),
    keys: [indexOf("c5")],
    value: 100,
    selfDrawnOnly: false,
    pattern: "test",
  };
  const hand = countsOf(["c5"]);
  const odds = (haste: number): Odds => ({
    draw: 0.2,
    last: 0.6,
    draws: 10,
    unseen: countsOf(["c5", "c5", "c5"]),
    haste,
  });

  it("leaves the chance alone at 1 and scales it by haste per missing tile", () => {
    const plain = completion(goal, hand, odds(1));
    assert.ok(plain > 0 && plain < 1);
    assert.ok(Math.abs(completion(goal, hand, odds(0.55)) - plain * 0.55 ** 2) < 1e-12);
  });

  it("never discounts a hand that is already complete", () => {
    assert.equal(completion(goal, countsOf(["c5", "c5", "c5"]), odds(0.5)), 1);
  });

  it("is on for hard only", () => {
    const state = newGame("haste-levels").state;
    const view = viewFor(state, state.turn);
    assert.equal(situationFor(view, state.turn, "hard").haste, 0.55);
    assert.equal(situationFor(view, state.turn, "medium").haste, 1);
    assert.equal(situationFor(view, state.turn, "easy").haste, 1);
  });
});
