/**
 * The Companion's Bouquet choice (rules/RULES.md Part III §4, row C3; reading
 * in rules/archive/ASSUMPTIONS.md, "The Companion over the Illustrated"): a
 * player who forms a Bouquet must decide at once, and cannot change it,
 * between the bonus from each other player and the three doubles.
 *
 *   collect  each other player pays 1000 at once (I p. 32, R-072); the four
 *            tiles are turned face down and score nothing more
 *   keep     the Bouquet scores its three doubles at the end of the hand
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BOT_LEVELS,
  BOUQUET_BONUS,
  apply,
  chooseAction,
  buildHand,
  describeForSeat,
  isApplyError,
  ledgerTotals,
  legalActions,
  newGame,
  replayEventLog,
  serialize,
  viewFor,
  type Action,
  type BotLevel,
  type Event,
  type GameState,
  type Seat,
} from "../../../../src/core/game/index.ts";
import { fixture, play, playError } from "../../../helpers/game-fixture.ts";

const OTHERS = {
  S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
  W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
  N: "b7 b8 b9 c7 c8 c9 o1 o2 o3 wE wS wW wN",
};
// One suit: a Western ordinary hand is four sets and a pair of a single suit (with honours).
const EAST = "b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5";
const WALL: readonly string[] = Array.from({ length: 40 }, (_, index) => ["c6", "o7", "dW", "c3"][index % 4]!);

/** `seat` holds three Seasons and draws the fourth: the Bouquet is formed on the draw. */
function formedOnDraw(seat: Seat = "E", extra: Parameters<typeof fixture>[0] = {}): GameState {
  const hands: Record<Seat, string> = { E: EAST, ...OTHERS };
  const state = fixture({
    dealer: "E",
    hands: { ...hands, [seat]: seat === "E" ? EAST : "b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b9" },
    seasons: { [seat]: "s1 s2 s3" },
    wall: ["s4", ...WALL],
    // The replacement is East's pair tile, so East's hand stands complete.
    loose: ["b5", "c8"],
    phase: "draw",
    turn: seat,
    ...extra,
  });
  return play(state, { type: "Draw", seat }).state;
}

const choice = (seat: Seat, bouquet: "seasons" | "flowers", pick: "collect" | "keep"): Action => ({
  type: "BouquetChoice",
  seat,
  bouquet,
  choice: pick,
});

describe("a Bouquet formed is decided at once (C p. 63)", () => {
  it("holds the table on the player's choice: collect or keep, nothing else", () => {
    const state = formedOnDraw("E");
    assert.deepEqual(state.bouquetPending, [{ seat: "E", bouquet: "seasons" }]);
    assert.equal(state.turn, "E");
    assert.equal(state.players[0]!.seasons.length, 4);
    assert.deepEqual(legalActions(state, "E"), [choice("E", "seasons", "collect"), choice("E", "seasons", "keep")]);
    for (const other of ["S", "W", "N"] as const) assert.deepEqual(legalActions(state, other), []);
    // A discard (or a win) cannot come first.
    playError(state, { type: "Discard", seat: "E", tile: EAST.split(" ")[0]! }, /decided first/);
  });

  it("is offered whenever a Bouquet is formed, of Flowers as of Seasons", () => {
    const state = play(
      fixture({
        hands: { E: EAST, ...OTHERS },
        flowers: { E: "f1 f2 f3" },
        wall: ["f4", ...WALL],
        loose: ["c9", "c8"],
        phase: "draw",
        turn: "E",
      }),
      { type: "Draw", seat: "E" },
    ).state;
    assert.deepEqual(state.bouquetPending, [{ seat: "E", bouquet: "flowers" }]);
    assert.deepEqual(
      legalActions(state, "E").map((action) => action.type),
      ["BouquetChoice", "BouquetChoice"],
    );
  });

  it("is not offered for three of a kind, or for animals and the other kind's tiles", () => {
    const state = play(
      fixture({
        hands: { E: EAST, ...OTHERS },
        seasons: { E: "s1 s2 s3" },
        flowers: { E: "f1" },
        wall: ["f2", ...WALL],
        loose: ["c9", "c8"],
        phase: "draw",
        turn: "E",
      }),
      { type: "Draw", seat: "E" },
    ).state;
    assert.equal(state.bouquetPending, undefined);
    assert.ok(legalActions(state, "E").some((action) => action.type === "Discard"));
  });

  it("rejects an answer from another seat, for the other Bouquet, or when none waits", () => {
    const state = formedOnDraw("E");
    playError(state, choice("S", "seasons", "collect"), /not your Bouquet/);
    playError(state, choice("E", "flowers", "collect"), /Bouquet to decide/);
    const settled = play(state, choice("E", "seasons", "keep")).state;
    playError(settled, choice("E", "seasons", "collect"), /no Bouquet is waiting/);
  });
});

describe("collect: the bonus from every other player, the tiles out of play", () => {
  const collected = () => play(formedOnDraw("E"), choice("E", "seasons", "collect"));

  it("pays 1000 from each other player at once, on the ledger and in a Payments event", () => {
    const { state, events } = collected();
    assert.equal(BOUQUET_BONUS, 1000);
    assert.deepEqual(
      state.ledger.map((entry) => [entry.from, entry.to, entry.points, entry.kind]),
      [
        ["S", "E", 1000, "bouquet"],
        ["W", "E", 1000, "bouquet"],
        ["N", "E", 1000, "bouquet"],
      ],
    );
    assert.ok(state.ledger.every((entry) => entry.doubled === undefined && entry.reason === "Bouquet of Seasons collected"));
    assert.deepEqual(
      events.map((event) => event.type),
      ["BouquetDecided", "Payments"],
    );
    assert.deepEqual(ledgerTotals(state).totals, { E: 3000, S: -1000, W: -1000, N: -1000 });
  });

  it("turns the four tiles face down: out of play, scoring nothing more", () => {
    const { state } = collected();
    const east = state.players[0]!;
    assert.deepEqual(east.seasons, []);
    assert.deepEqual(east.collected, ["s1", "s2", "s3", "s4"]);
    assert.deepEqual(buildHand(state, "E")!.seasons, []);
    // East goes on to win: no ground for the Seasons, no own-Season double, no Bouquet doubles.
    const won = play(state, { type: "Win", seat: "E", kind: "self-drawn" }).state;
    const ids = won.result!.items!.map((item) => item.id);
    assert.ok(!ids.includes("seasons"), "no ground points for the collected Seasons");
    assert.ok(!ids.includes("own-season") && !ids.includes("bouquet-seasons"), "no double for them");
    // The bonus stands beside the win: 3000 collected, then the winning hand's payments.
    const bonus = won.ledger.filter((entry) => entry.kind === "bouquet");
    assert.equal(bonus.length, 3);
    assert.ok(ledgerTotals(won).totals.E > 3000);
  });

  it("releases the table: the same seat goes on to discard", () => {
    const { state } = collected();
    assert.equal(state.bouquetPending, undefined);
    assert.equal(state.turn, "E");
    assert.ok(legalActions(state, "E").some((action) => action.type === "Discard"));
    assert.ok(!legalActions(state, "E").some((action) => action.type === "BouquetChoice"));
  });

  it("cannot be changed afterwards", () => {
    const { state } = collected();
    playError(state, choice("E", "seasons", "keep"), /no Bouquet is waiting/);
  });

  it("is public: the view shows the decision waiting, then the face-down tiles, never a hand", () => {
    const waiting = formedOnDraw("E");
    for (const seat of ["E", "S", "W", "N"] as const) {
      assert.deepEqual(viewFor(waiting, seat).bouquetDecision, { seat: "E", bouquet: "seasons" });
    }
    const { state } = collected();
    assert.equal(viewFor(state, "S").bouquetDecision, undefined);
    assert.deepEqual(viewFor(state, "S").opponents.find((entry) => entry.seat === "E")!.collected, ["s1", "s2", "s3", "s4"]);
    assert.deepEqual(viewFor(state, "E").player.collected, ["s1", "s2", "s3", "s4"]);
    assert.equal(viewFor(state, "S").player.collected, undefined);
  });

  it("reaches no other seat's concealed tiles", () => {
    const waiting = formedOnDraw("E");
    const south = viewFor(waiting, "S");
    const east = south.opponents.find((entry) => entry.seat === "E")!;
    assert.equal("hand" in east, false);
    assert.equal(east.handCount, 14);
    // Neither the view nor the event text of the decision names East's hand.
    const json = JSON.stringify(south);
    for (const tile of new Set(EAST.split(" "))) {
      assert.ok(!json.includes(`"${tile}"`) || south.player.hand.includes(tile) || south.opponents.some((o) => o.discards.includes(tile)), `${tile} leaked`);
    }
    const { events } = play(waiting, choice("E", "seasons", "collect"));
    for (const event of events) assert.ok(describeForSeat(event, "S").length > 0);
  });
});

describe("keep: the three doubles at the end, as before", () => {
  it("leaves the tiles in the hand and pays nothing", () => {
    const { state, events } = play(formedOnDraw("E"), choice("E", "seasons", "keep"));
    assert.deepEqual(state.ledger, []);
    assert.deepEqual(events.map((event) => event.type), ["BouquetDecided"]);
    assert.deepEqual(state.players[0]!.seasons, ["s1", "s2", "s3", "s4"]);
    assert.equal(state.players[0]!.collected, undefined);
    // East goes on to win: the Seasons score their ground and the Bouquet its three doubles.
    const won = play(state, { type: "Win", seat: "E", kind: "self-drawn" }).state;
    const items = won.result!.items!;
    assert.deepEqual(
      items.filter((item) => item.id === "bouquet-seasons").map((item) => item.amount),
      [3],
    );
    assert.ok(items.some((item) => item.id === "seasons" && item.amount === 16));
    assert.ok(won.ledger.every((entry) => entry.kind !== "bouquet"), "no bonus is paid for a kept Bouquet");
  });

  it("returns the turn so the player discards", () => {
    const { state } = play(formedOnDraw("E"), choice("E", "seasons", "keep"));
    assert.ok(legalActions(state, "E").some((action) => action.type === "Discard"));
  });
});

describe("the bonus is a flat counter: East neither pays nor receives double", () => {
  it("East collecting is paid 1000 by each, no more", () => {
    const { state } = play(formedOnDraw("E"), choice("E", "seasons", "collect"));
    assert.ok(state.ledger.every((entry) => entry.points === 1000));
  });

  it("another seat collecting is paid 1000 by East too (R-072: one counter each)", () => {
    const east = formedOnDraw("S", { dealer: "E" });
    // South drew it, so South decides; East pays the same 1000 as West and North.
    assert.equal(east.turn, "S");
    const { state } = play(east, choice("S", "seasons", "collect"));
    assert.deepEqual(
      state.ledger.map((entry) => [entry.from, entry.to, entry.points]),
      [
        ["E", "S", 1000],
        ["W", "S", 1000],
        ["N", "S", 1000],
      ],
    );
  });
});

describe("the hand ends under a waiting decision", () => {
  it("lapses when the wall runs out under the Bouquet, and pays nothing", () => {
    const state = play(
      fixture({
        hands: { E: EAST, ...OTHERS },
        seasons: { E: "s1 s2 s3" },
        wall: ["s4"],
        loose: [],
        phase: "draw",
        turn: "E",
      }),
      { type: "Draw", seat: "E" },
    ).state;
    assert.equal(state.phase, "finished");
    assert.equal(state.bouquetPending, undefined);
    assert.deepEqual(state.ledger, []);
  });
});

describe("a Bouquet dealt in the opening hand", () => {
  // Seeds from a scan of opening deals: South is dealt the four Seasons, East
  // has the first discard.
  const seed = "dealt-3040";
  const dealt = (): GameState => newGame(seed, { dealer: "E" }).state;

  it("is decided by the seat that holds it before East's first discard", () => {
    const state = dealt();
    assert.deepEqual(state.bouquetPending, [{ seat: "S", bouquet: "seasons" }]);
    assert.equal(state.turn, "S", "the table waits on South, not East");
    assert.deepEqual(legalActions(state, "E"), []);
    assert.equal(legalActions(state, "S").length, 2);
  });

  it("gives the turn back to East once South has decided", () => {
    const state = play(dealt(), choice("S", "seasons", "collect")).state;
    assert.equal(state.turn, "E");
    assert.equal(state.phase, "discard");
    assert.equal(state.bouquetResume, undefined);
    assert.ok(legalActions(state, "E").some((action) => action.type === "Discard"));
    assert.deepEqual(
      state.ledger.map((entry) => [entry.from, entry.to, entry.points]),
      [
        ["E", "S", 1000],
        ["W", "S", 1000],
        ["N", "S", 1000],
      ],
    );
  });

  it("is dealt the same way again, hand after hand", () => {
    const again = newGame(seed, { dealer: "E" }).state;
    assert.equal(serialize(again), serialize(dealt()));
  });
});

describe("a Bouquet in the log replays", () => {
  it("rebuilds the same state from the events of a played-out decision", () => {
    // A bot game from a seed whose play reaches a collected Bouquet (found by scanning).
    const seed = "bq-241";
    let state = newGame(seed, { dealer: "E" }).state;
    const log: Event[] = [...newGame(seed, { dealer: "E" }).events];
    let decided = false;
    for (let step = 0; step < 400 && !decided; step++) {
      const actor = state.turn;
      const action = legalActions(state, actor).find((candidate) => candidate.type === "BouquetChoice")
        ?? legalActions(state, actor).find((candidate) => candidate.type === "Draw")
        ?? legalActions(state, actor).find((candidate) => candidate.type === "Pass")
        ?? legalActions(state, actor).find((candidate) => candidate.type === "Discard")!;
      const result = apply(state, action);
      assert.ok(!isApplyError(result));
      if (isApplyError(result)) return;
      log.push(...result.events);
      state = result.state;
      decided = result.events.some((event) => event.type === "BouquetDecided");
    }
    assert.ok(decided, "the walk reaches a Bouquet");
    const replay = replayEventLog(seed, log, { dealer: "E" });
    assert.equal(serialize(replay.state), serialize(state));
    assert.deepEqual(replay.events, log);
  });
});

describe("the bots' Bouquet choice", () => {
  /** East holds `hand` (14 tiles) and the four Seasons, with the decision waiting. */
  const deciding = (hand: string): GameState => {
    const state = fixture({
      hands: { E: hand, ...OTHERS },
      seasons: { E: "s1 s2 s3 s4" },
      wall: WALL,
      phase: "discard",
      turn: "E",
    });
    return { ...state, bouquetPending: [{ seat: "E", bouquet: "seasons" }] } as GameState;
  };
  const botPick = (hand: string, level?: BotLevel) => chooseAction(viewFor(deciding(hand), "E"), "E", level);

  it("collects when its plan is a special hand: doubles are worthless there", () => {
    // Five Odd Honours is a printed half-limit hand, one tile from complete.
    for (const level of BOT_LEVELS) {
      const action = botPick("b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW wN dR", level);
      assert.equal(action?.type, "BouquetChoice");
      assert.equal(action?.type === "BouquetChoice" && action.choice, "collect", level);
    }
  });

  it("keeps the doubles when its plan is an ordinary or one-suit hand", () => {
    for (const level of BOT_LEVELS) {
      const action = botPick("b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5 b5", level);
      assert.equal(action?.type === "BouquetChoice" && action.choice, "keep", level);
    }
  });

  it("answers only from the view's legal actions, and only its own Bouquet", () => {
    const state = deciding("b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 b5 b5");
    assert.equal(chooseAction(viewFor(state, "S"), "S"), null, "no other seat has a move");
    const view = viewFor(state, "E");
    const action = chooseAction(view, "E")!;
    assert.ok(view.legalActions.some((candidate) => JSON.stringify(candidate) === JSON.stringify(action)));
    assert.ok(!isApplyError(apply(state, action)));
  });
});

describe("whole bot games through a Bouquet", () => {
  // Seeds from a scan: bq-241 forms a Bouquet mid-hand, the dealt-* seeds in
  // the opening deal (East's, and South's with East to discard first).
  for (const seed of ["bq-241", "dealt-1920", "dealt-3040"]) {
    it(`${seed}: plays to the end, keeps every tile and every point, and replays`, () => {
      const start = newGame(seed, { dealer: "E" });
      let state = start.state;
      const log: Event[] = [...start.events];
      for (let step = 0; step < 800 && state.phase !== "finished"; step++) {
        const actor = state.turn;
        const action = chooseAction(viewFor(state, actor), actor);
        assert.notEqual(action, null, `${seed}: ${actor} has no move in ${state.phase}`);
        const result = apply(state, action!);
        assert.ok(!isApplyError(result), `${seed}: ${isApplyError(result) ? result.error : ""}`);
        if (isApplyError(result)) return;
        log.push(...result.events);
        state = result.state;
        // Every tile is somewhere, collected Bouquets included.
        const held = state.players.reduce(
          (sum, player) =>
            sum + player.hand.length + player.flowers.length + player.seasons.length + (player.collected?.length ?? 0) +
            player.discards.length + player.melds.reduce((inMelds, meld) => inMelds + meld.tiles.length, 0),
          0,
        );
        assert.equal(held + (state.wall.back - state.wall.front + 1) + state.wall.loose.length, 144, `${seed} step ${step}`);
      }
      assert.equal(state.phase, "finished");
      assert.ok(log.some((event) => event.type === "BouquetDecided"), `${seed} reaches a Bouquet`);
      assert.equal(Object.values(ledgerTotals(state).totals).reduce((sum, points) => sum + points, 0), 0);
      // A drawn hand ends on a pass the log does not record, so the replay may stop
      // one claim window short: everything the Bouquet touches must still match.
      const replay = replayEventLog(seed, log, { dealer: "E" });
      assert.equal(JSON.stringify(replay.state.players), JSON.stringify(state.players));
      assert.equal(JSON.stringify(replay.state.ledger), JSON.stringify(state.ledger));
      assert.equal(JSON.stringify(replay.state.wall), JSON.stringify(state.wall));
    });
  }
});
