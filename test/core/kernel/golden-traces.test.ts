/**
 * Golden traces: the safety net for the kernel / style refactor
 * (docs/ENGINE.md, "Styles").
 *
 * A fixed set of seeded games is played by the table bots (each style's `bot`
 * over each seat's own `viewFor`, as on the web table), three hands per game,
 * across the house rules that change the engine's path: the settlement
 * levels, tournament play and the Goulash, and a few Singapore games, each
 * seat played by its style's own bot. Each game's full event stream,
 * final ledger and hand results are hashed and compared with
 * `golden-traces.json`. (A random policy is cheaper, but its hands all
 * end drawn and never reach scoring, so it would prove little.)
 *
 * The bots take about a second a hand, so `npm test` plays only the QUICK
 * games. `npm run golden` plays them all; run it on every pull request that
 * restructures the engine. A refactor that is meant to change nothing must
 * leave every hash as it is. A pull request that changes play on purpose
 * regenerates the file and says so:
 *
 *   UPDATE_GOLDEN=1 npm run golden
 *
 * The same run also writes `fixtures/save-v1.json` and
 * `fixtures/room-v1.json`. Those are a saved offline game and an online room
 * as the app stores them today. Later code must keep restoring them to the
 * identical table, so players' saves survive every refactor. Only regenerate
 * the fixtures when the save format deliberately changes.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  apply,
  chooseAction,
  endsGame,
  isApplyError,
  newGame,
  nextHand,
  viewFor,
  type Event,
  type GameState,
  type HandResult,
  type NewGameOptions,
} from "../../../src/core/game/index.ts";
import { styleFor } from "../../../src/core/kernel/style.ts";
import { Room, type RoomSnapshot } from "../../../src/table/room.ts";
import { GameStore, statePayload, type SessionSnapshot, type StatePayload } from "../../../src/table/session.ts";

const UPDATE = process.env["UPDATE_GOLDEN"] === "1";
/** `npm run golden` (or an update) plays every game; `npm test` only QUICK. */
const ALL = UPDATE || process.env["GOLDEN_ALL"] === "1";
const QUICK = new Set(["standard-0", "goulash-0", "singapore-0"]);
const GOLDEN = new URL("./golden-traces.json", import.meta.url);
const SAVE_FIXTURE = new URL("./fixtures/save-v1.json", import.meta.url);
const ROOM_FIXTURE = new URL("./fixtures/room-v1.json", import.meta.url);

/** Hands per game; enough to rotate the dealer and settle a few hands. */
const HANDS = 3;

interface GoldenGame {
  readonly name: string;
  readonly seed: string;
  readonly options: NewGameOptions;
}

const GAMES: readonly GoldenGame[] = [
  ...[0, 1, 2, 3, 4, 5].map((n) => ({ name: `standard-${n}`, seed: `golden-standard-${n}`, options: {} })),
  ...[0, 1].map((n) => ({
    name: `beginner-${n}`,
    seed: `golden-beginner-${n}`,
    options: { settlement: "beginner" } as NewGameOptions,
  })),
  ...[0, 1].map((n) => ({
    name: `advanced-${n}`,
    seed: `golden-advanced-${n}`,
    options: { settlement: "advanced" } as NewGameOptions,
  })),
  ...[0, 1].map((n) => ({
    name: `tournament-${n}`,
    seed: `golden-tournament-${n}`,
    options: { tournament: true } as NewGameOptions,
  })),
  ...[0, 1, 2].map((n) => ({
    name: `goulash-${n}`,
    seed: `golden-goulash-${n}`,
    options: { goulash: true } as NewGameOptions,
  })),
  ...[0, 1, 2].map((n) => ({
    name: `singapore-${n}`,
    seed: `golden-singapore-${n}`,
    options: { style: "singapore" } as NewGameOptions,
  })),
];

interface Trace {
  readonly hash: string;
  readonly hands: number;
  /** A readable summary, so a changed hash shows roughly what changed. */
  readonly results: readonly string[];
}

function summary(result: HandResult): string {
  if (result.kind === "drawn") return `drawn${result.goulash === true ? " (goulash)" : ""}`;
  const how = result.selfDrawn ? "self-drawn" : `off ${result.from}`;
  return `${result.winner} ${result.patternId} ${how} ${result.points}`;
}

function play(game: GoldenGame): Trace {
  let { state, events: dealt } = newGame(game.seed, game.options);
  const events: Event[] = [...dealt];
  const results: HandResult[] = [];
  for (let hand = 0; hand < HANDS; hand++) {
    for (let step = 0; step < 4000 && state.phase !== "finished"; step++) {
      const actor = state.turn;
      const action = styleFor(state).bot(viewFor(state, actor), actor);
      assert.ok(action !== null, `${game.name}: ${actor} has no action in ${state.phase}`);
      const applied = apply(state, action);
      if (isApplyError(applied)) assert.fail(`${game.name}: ${applied.error}`);
      state = applied.state;
      events.push(...applied.events);
    }
    assert.equal(state.phase, "finished", `${game.name}: hand ${hand + 1} did not finish`);
    results.push(state.result!);
    if (hand === HANDS - 1 || endsGame(state)) break;
    const next = nextHand(state);
    state = next.state;
    events.push(...next.events);
  }
  const hash = createHash("sha256")
    .update(JSON.stringify({ events, ledger: (state as GameState).ledger, results }))
    .digest("hex");
  return { hash, hands: results.length, results: results.map(summary) };
}

/** The payload without its game id, which a restore deliberately renews. */
/**
 * The payload as the fixture recorded it: without the session id, and
 * without `style`, `ready`, `readyAfter` and `readyAfterCalls`, which payloads gained after the
 * fixture was made (a save from then is a Western game; the tests check that
 * separately).
 */
function comparable(payload: StatePayload): string {
  const { game: _game, style: _style, ready: _ready, readyAfter: _readyAfter, readyAfterCalls: _readyAfterCalls, ...rest } = payload;
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex");
}

interface SaveFixture {
  readonly note: string;
  readonly snapshot: SessionSnapshot;
  readonly payload: string;
}

interface RoomFixture {
  readonly note: string;
  readonly snapshot: RoomSnapshot;
  readonly payload: string;
}

/** A half-played offline game: the human seat and the bots play 60 decisions. */
function makeSave(): SaveFixture {
  const store = new GameStore();
  const { session } = store.create("golden-save");
  for (let count = 0; count < 60; count++) {
    const state = store.state(session.id)!;
    if (state.phase === "finished") break;
    const view = viewFor(state, "E");
    if (view.legalActions.length > 0) {
      const action = chooseAction(view, "E");
      assert.ok(action !== null);
      const moved = store.move(session.id, action);
      assert.ok(!("error" in moved));
    } else {
      const stepped = store.step(session.id);
      assert.ok(!("error" in stepped));
    }
  }
  const snapshot = store.snapshot(session.id)!;
  return {
    note: "A v1 offline save made before the kernel/style split; it must keep restoring to the same table.",
    snapshot: JSON.parse(JSON.stringify(snapshot)) as SessionSnapshot,
    payload: comparable(statePayload(store.get(session.id)!)),
  };
}

function makeRoom(save: SaveFixture): RoomFixture {
  const settings = new Room("GOLD").settings;
  const snapshot: RoomSnapshot = {
    version: 1,
    code: "GOLD",
    settings,
    players: { E: { name: "East", token: "golden-token-east" } },
    ready: ["E"],
    game: save.snapshot,
  };
  return {
    note: "A v1 online room snapshot made before the kernel/style split; it must keep restoring.",
    snapshot: JSON.parse(JSON.stringify(snapshot)) as RoomSnapshot,
    payload: save.payload,
  };
}

function writeJson(url: URL, value: unknown): void {
  writeFileSync(url, `${JSON.stringify(value, null, 2)}\n`);
}

describe("golden traces", () => {
  const played = GAMES.filter((game) => ALL || QUICK.has(game.name));
  const traces = Object.fromEntries(played.map((game) => [game.name, play(game)]));

  if (UPDATE) writeJson(GOLDEN, traces);

  it(`${ALL ? "every" : "each quick"} seeded game plays exactly as recorded`, () => {
    assert.ok(existsSync(GOLDEN), "golden-traces.json is missing; run UPDATE_GOLDEN=1 npm run golden");
    const golden = JSON.parse(readFileSync(GOLDEN, "utf8")) as Record<string, Trace>;
    assert.deepEqual(
      Object.keys(golden).sort(),
      GAMES.map((game) => game.name).sort(),
      "golden-traces.json records a different set of games",
    );
    for (const [name, trace] of Object.entries(traces)) {
      assert.deepEqual(trace, golden[name], `${name} changed`);
    }
  });

  it("the recorded games cover wins, drawn hands and several hands per game", () => {
    const golden = JSON.parse(readFileSync(GOLDEN, "utf8")) as Record<string, Trace>;
    const all = Object.values(golden).flatMap((trace) => trace.results);
    assert.ok(all.some((result) => result.startsWith("drawn")), "no drawn hand");
    assert.ok(all.some((result) => result.includes("self-drawn")), "no self-drawn win");
    assert.ok(all.some((result) => result.includes(" off ")), "no win on a discard");
    assert.ok(Object.values(golden).every((trace) => trace.hands >= 2), "a game ended after one hand");
  });
});

describe("saved games from before the split", () => {
  if (UPDATE) {
    const save = makeSave();
    writeJson(SAVE_FIXTURE, save);
    writeJson(ROOM_FIXTURE, makeRoom(save));
  }

  it("a v1 offline save restores to the identical table", () => {
    const fixture = JSON.parse(readFileSync(SAVE_FIXTURE, "utf8")) as SaveFixture;
    const restored = new GameStore().restore(fixture.snapshot);
    assert.ok(!("error" in restored), "error" in restored ? restored.error : "");
    assert.equal(statePayload(restored.session).style, "western");
    assert.equal(comparable(statePayload(restored.session)), fixture.payload);
  });

  it("a v1 room snapshot restores and its game resumes", () => {
    const fixture = JSON.parse(readFileSync(ROOM_FIXTURE, "utf8")) as RoomFixture;
    const room = Room.restore(fixture.snapshot);
    assert.ok(!("error" in room), "error" in room ? room.error : "");
    const again = room.snapshot();
    assert.ok(again.game !== null);
    const store = new GameStore();
    const restored = store.restore(again.game);
    assert.ok(!("error" in restored));
    assert.equal(statePayload(restored.session).style, "western");
    assert.equal(comparable(statePayload(restored.session)), fixture.payload);
  });
});
