/**
 * The table's API is a thin projection of the engine, so these tests pin the
 * contracts the 3D table depends on, calling `routeApi` exactly as the page
 * does in the browser:
 *   - the payload shape (view, legal actions, table, checker, outcome)
 *   - no opponent concealed hand ever appears in a payload
 *   - an illegal move returns the reducer's wording and changes nothing
 *   - a legal move advances the hand
 *   - the wait panel is exactly check.ts's own report for the same tiles
 */

import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import {
  apply,
  isApplyError,
  serialize,
  type Action,
} from "../../src/core/game/index.ts";
import { checkHand, type WaitReport } from "../../src/core/styles/western/check.ts";
import { tileKey } from "../../src/core/kernel/tiles.ts";
import { createApiContext, routeApi, type ApiContext } from "../../src/table/api.ts";
import { GameStore, type StatePayload, type WaitPanelEntry } from "../../src/table/session.ts";
import { viewFor } from "../../src/core/kernel/game/view.ts";
import { chooseSingaporeAction } from "../../src/core/styles/singapore/bot.ts";
import { singaporeHints } from "../../src/core/styles/singapore/hints.ts";
import { newGame } from "../../src/core/game/index.ts";
import { seedWithDealer, seedYouDeal } from "../helpers/seeds.ts";

interface ApiPayload extends StatePayload {
  readonly events: readonly string[];
}

interface ClosestHandPayload {
  readonly pattern: string;
  readonly name: string;
  readonly away: number;
  readonly need: readonly string[];
  readonly pages: { readonly illustrated: readonly number[]; readonly companion: readonly number[] };
}

interface ApiError {
  readonly error: string;
}

const TILE_KEY = /^(?:[bco][1-9]|w[ESWN]|d[RGW]|f[1-4]|s[1-4]|a[1-4])$/;

let store: GameStore;
let context: ApiContext;

before(() => {
  store = new GameStore({ defaultSeed: "api-test" });
  context = createApiContext(store);
});

/** One request, answered the way the page receives it: through JSON. */
function call<T>(method: string, path: string, body?: unknown): { status: number; body: T } {
  const url = new URL(path, "http://local.invalid");
  const answer = routeApi(context, { method, path: url.pathname, query: url.searchParams, body });
  assert.ok(answer !== null, `no route for ${path}`);
  return { status: answer.status, body: JSON.parse(JSON.stringify(answer.body)) as T };
}

async function post<T>(path: string, body: unknown): Promise<{ status: number; body: T }> {
  return call<T>("POST", path, body);
}

async function getState(game: string): Promise<ApiPayload> {
  const response = call<ApiPayload>("GET", `/api/state?game=${encodeURIComponent(game)}`);
  assert.equal(response.status, 200);
  return response.body;
}

/** The table answers one decision at a time: ask until it is the human's move. */
async function stepToHuman(game: string): Promise<ApiPayload> {
  for (let step = 0; step < 400; step++) {
    const payload = await getState(game);
    if (payload.view.phase === "finished" || payload.legalActions.length > 0) return payload;
    const response = await post<ApiPayload | { done: boolean }>("/api/step", { game });
    assert.equal(response.status, 200);
  }
  throw new Error("the table did not reach the human's move");
}

describe("table API", () => {
  it("returns the seat view, legal actions, table, ledger and wait panel", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: seedYouDeal("api-shape") });
    assert.equal(created.status, 200);
    assert.ok(
      created.body.events.some((line) => line.startsWith("E is dealt 14 tiles")),
    );
    const payload = created.body;

    assert.equal(typeof payload.game, "string");
    assert.equal(payload.seat, "E");
    assert.equal(payload.seed, seedYouDeal("api-shape"));
    assert.equal(payload.view.seat, "E");
    assert.equal(payload.view.dealer, "E", "the deal is yours");
    assert.equal(payload.view.player.hand.length, 14);
    assert.equal(payload.view.opponents.length, 3);
    assert.equal(payload.wallRemaining, payload.view.wallRemaining);
    // The Wall counter (#204) shows every tile still to draw, the loose pair included.
    assert.equal(payload.wall.draws, payload.view.drawsLeft, "the Wall counter is the engine's draws-left count");
    assert.equal(payload.wall.draws, payload.wall.remaining + payload.wall.loose, "live wall plus loose pair");
    assert.ok(
      payload.legalActions.length > 0 &&
        payload.legalActions.every((action) => action.type === "Discard"),
      "your first move is a discard",
    );
    assert.equal(payload.table.length, 4);
    assert.deepEqual(
      payload.table.map((entry) => entry.seat),
      ["E", "S", "W", "N"],
    );
    for (const entry of payload.table) {
      assert.equal(typeof entry.wind, "string");
      assert.equal(typeof entry.handCount, "number");
      assert.ok(Array.isArray(entry.melds));
      assert.ok(Array.isArray(entry.discards));
      assert.ok(Array.isArray(entry.flowers));
      assert.ok(Array.isArray(entry.seasons));
    }
    assert.ok(Array.isArray(payload.ledger));
    assert.equal(payload.checker.size, 14);
    assert.ok(Array.isArray(payload.checker.matches));
    assert.equal(payload.outcome, null);
  });

  it("answers the closest hands for your own tiles, nearest first", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: "api-closest" });
    const game = created.body.game;
    const response = call<{ game: string; hands: ClosestHandPayload[] }>(
      "GET",
      `/api/closest?game=${encodeURIComponent(game)}`,
    );
    assert.equal(response.status, 200);
    assert.equal(response.body.game, game);
    const hands = response.body.hands;
    assert.ok(hands.length > 0 && hands.length <= 3);
    for (const [index, hand] of hands.entries()) {
      assert.equal(typeof hand.name, "string");
      assert.equal(hand.need.length, hand.away);
      assert.ok(hand.need.every((key) => TILE_KEY.test(key)));
      assert.ok(hand.pages.illustrated.length + hand.pages.companion.length > 0);
      if (index > 0) assert.ok(hands[index - 1]!.away <= hand.away);
    }
    assert.ok(hands.every((hand) => hand.away <= 6), "only hands within reach are named");

    assert.equal(call<ApiError>("GET", "/api/closest").status, 400);
    assert.equal(call<ApiError>("GET", "/api/closest?game=missing").status, 404);
  });

  it("picks the closest hands by hint style and says which are discoveries", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: "api-closest" });
    const game = encodeURIComponent(created.body.game);
    type Picked = ClosestHandPayload & { readonly pick: string };
    const likeliest = call<{ hands: Picked[] }>("GET", `/api/closest?game=${game}`).body.hands;
    assert.ok(likeliest.every((hand) => hand.pick === "likely"));
    const mixed = call<{ hands: Picked[] }>("GET", `/api/closest?game=${game}&style=mixed`);
    assert.equal(mixed.status, 200);
    assert.deepEqual(mixed.body.hands.slice(0, 2).map((hand) => hand.pattern), likeliest.slice(0, 2).map((hand) => hand.pattern));
    // The memory: a hand seen many times drops out of the discovery place; a malformed entry is ignored.
    const known = mixed.body.hands.find((hand) => hand.pick === "discover");
    if (known !== undefined) {
      const seen = `${known.pattern}:50,bad,x:-1,y:abc`;
      const again = call<{ hands: Picked[] }>("GET", `/api/closest?game=${game}&style=mixed&seen=${encodeURIComponent(seen)}`);
      assert.equal(again.status, 200);
      assert.ok(!again.body.hands.some((hand) => hand.pattern === known.pattern && hand.pick === "discover"));
    }
    assert.equal(call<ApiError>("GET", `/api/closest?game=${game}&style=sneaky`).status, 400);
  });

  it("lists more closest hands on request, and the whole catalogue for the index", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: "api-closest" });
    const game = encodeURIComponent(created.body.game);
    const three = call<{ hands: ClosestHandPayload[] }>("GET", `/api/closest?game=${game}`).body.hands;
    const all = call<{ hands: ClosestHandPayload[] }>("GET", `/api/closest?game=${game}&limit=100`).body.hands;
    assert.ok(all.length > three.length);
    assert.deepEqual(all.slice(0, three.length), three);

    const index = call<{ groups: { id: string; hands: string[] }[]; hands: { pattern: string; example: string[] }[] }>(
      "GET",
      "/api/hands",
    );
    assert.equal(index.status, 200);
    // 85 catalogue entries; Big Robert's two scorings share one card.
    assert.equal(index.body.hands.length, 84);
    assert.ok(index.body.groups.some((group) => group.id === "pairs" && group.hands.includes("knitting")));
    assert.ok(index.body.hands.every((hand) => hand.example.every((key) => TILE_KEY.test(key))));
  });

  it("reports pinned hands beside the suggestions, and leaves them out of those", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: "api-closest" });
    const game = encodeURIComponent(created.body.game);
    type Pinned = { pattern: string; name: string; hand: ClosestHandPayload | null };
    const plain = call<{ hands: ClosestHandPayload[]; pinned: Pinned[] }>("GET", `/api/closest?game=${game}`).body;
    assert.deepEqual(plain.pinned, []);

    const first = plain.hands[0]!.pattern;
    const answer = call<{ hands: ClosestHandPayload[]; pinned: Pinned[] }>(
      "GET",
      `/api/closest?game=${game}&limit=2&pins=${first},no-such-hand`,
    ).body;
    assert.deepEqual(
      answer.pinned.map((entry) => entry.pattern),
      [first],
      "an unknown hand is dropped",
    );
    assert.equal(answer.pinned[0]!.hand?.pattern, first);
    assert.equal(answer.hands.length, 2);
    assert.ok(answer.hands.every((hand) => hand.pattern !== first));
  });

  it("tells a player whether a hand is concealed only, and explains it", () => {
    const snake = call<Record<string, unknown>>("GET", "/api/hand?pattern=wriggly-snake");
    assert.equal(snake.status, 200);
    assert.equal(snake.body.concealedOnly, true);
    assert.equal(snake.body.exposedTier, null);
    assert.equal(snake.body.exposedPoints, null);
    assert.equal(snake.body.concealedPoints, 1000);
    assert.equal(typeof snake.body.description, "string");

    const open = call<Record<string, unknown>>("GET", "/api/hand?pattern=three-great-scholars");
    assert.equal(open.body.concealedOnly, false);
    assert.equal(open.body.exposedPoints, 1500);

    assert.equal(call<ApiError>("GET", "/api/hand").status, 400);
    assert.equal(call<ApiError>("GET", "/api/hand?pattern=nope").status, 404);
  });

  it("never puts another seat's concealed tiles in a payload", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: seedYouDeal("api-hidden") });
    const game = created.body.game;
    const discard = created.body.legalActions.find(
      (action) => action.type === "Discard",
    );
    assert.ok(discard !== undefined);
    const played = await post<ApiPayload>("/api/move", { game, action: discard });
    assert.equal(played.status, 200);

    const state = store.state(game);
    assert.ok(state !== undefined);
    const payload = await getState(game);

    const occurrences: { path: string; key: string }[] = [];
    const walk = (value: unknown, path: string): void => {
      if (typeof value === "string") {
        if (TILE_KEY.test(value)) occurrences.push({ path, key: value });
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((item, index) => walk(item, `${path}[${index}]`));
        return;
      }
      if (value !== null && typeof value === "object") {
        for (const [key, child] of Object.entries(value)) {
          walk(child, path.length === 0 ? key : `${path}.${key}`);
        }
      }
    };
    walk(payload, "");

    const allowed = [
      /^view\.player\./,
      /^view\.opponents\[\d+\]\.(melds|discards|flowers|seasons)(\.|\[|$)/,
      /^view\.lastDiscard\.tile$/,
      /^view\.lastDraw\.tile$/,
      /^view\.claimWindow\.tile$/,
      /^view\.fishing\[\d+\]\.wait(\[\d+\])?$/,
      /^view\.legalActions\[\d+\]\.(tile|tiles\[\d+\]|wait\[\d+\])$/,
      /^checker\./,
      /^table\[\d+\]\.(melds|discards|flowers|seasons)(\.|\[|$)/,
      /^outcome\.(winningTile|melds\[\d+\]\.tiles\[\d+\])$/,
    ];

    for (const opponent of state.players.filter((player) => player.seat !== "E")) {
      assert.ok(opponent.hand.length > 0);
      for (const key of opponent.hand) {
        for (const hit of occurrences.filter((entry) => entry.key === key)) {
          assert.ok(
            allowed.some((pattern) => pattern.test(hit.path)),
            `${opponent.seat} tile ${key} leaked at ${hit.path}`,
          );
        }
      }
    }

    for (const opponent of payload.view.opponents) {
      assert.equal("hand" in opponent, false);
    }
  });

  it("deals a Western game by default and refuses a style it does not know", async () => {
    const plain = await post<ApiPayload>("/api/new", { seed: "api-style" });
    assert.equal(plain.status, 200);
    assert.equal(plain.body.style, "western");
    assert.equal("style" in store.state(plain.body.game)!, false);
    const named = await post<ApiPayload>("/api/new", { seed: "api-style", style: "western" });
    assert.equal(named.body.style, "western");
    const unknown = await post<ApiError>("/api/new", { seed: "api-style", style: "chinese" });
    assert.equal(unknown.status, 400);
    assert.match(unknown.body.error, /style must be one of western/);
  });

  it("deals a Singapore game with the last tile konged (H-8), and refuses a value it does not offer", async () => {
    for (const lastTile of ["win-only", "kong"]) {
      const created = await post<ApiPayload>("/api/new", { seed: "api-sg-last", style: "singapore", styleOptions: { lastTile } });
      assert.equal(created.status, 200);
      assert.deepEqual(store.state(created.body.game)!.styleOptions, { lastTile });
      assert.deepEqual(created.body.view.styleOptions, { lastTile });
    }
    const refused = await post<ApiError>("/api/new", { seed: "api-sg-last", style: "singapore", styleOptions: { lastTile: "discard" } });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /lastTile cannot be discard/);
  });

  it("deals a Singapore game with its house rules, and refuses ones it does not offer", async () => {
    const styleOptions = { minTai: 2, limit: 10, scale: "half" };
    const created = await post<ApiPayload>("/api/new", { seed: "api-sg-rules", style: "singapore", styleOptions });
    assert.equal(created.status, 200);
    assert.deepEqual(store.state(created.body.game)!.styleOptions, styleOptions);
    assert.deepEqual(created.body.view.styleOptions, styleOptions);
    const plain = await post<ApiPayload>("/api/new", { seed: "api-sg-rules", style: "singapore" });
    assert.equal("styleOptions" in store.state(plain.body.game)!, false, "no options: the defaults, stored as nothing");
    // The retired starting-stack option, still sent by a page loaded before it went, is accepted and ignored.
    const legacy = await post<ApiPayload>("/api/new", { seed: "api-sg-rules", style: "singapore", styleOptions: { stack: 500 } });
    assert.equal(legacy.status, 200);
    for (const [body, error] of [
      [{ style: "singapore", styleOptions: { scale: "double" } }, /scale cannot be double/],
      [{ style: "singapore", styleOptions: { tai: 3 } }, /unknown Singapore option: tai/],
      [{ style: "singapore", styleOptions: [1] }, /styleOptions must be an object/],
      [{ styleOptions: { minTai: 2 } }, /a Western game takes no styleOptions/],
    ] as const) {
      const refused = await post<ApiError>("/api/new", { seed: "api-sg-rules", ...body });
      assert.equal(refused.status, 400);
      assert.match(refused.body.error, error);
    }
  });

  it("keeps a Singapore game's house rules through a save and a restore", async () => {
    const styleOptions = { minTai: 2, scale: "half" };
    const created = await post<ApiPayload>("/api/new", { seed: "api-sg-save", style: "singapore", styleOptions });
    const snapshot = JSON.parse(JSON.stringify(store.snapshot(created.body.game)));
    assert.deepEqual(snapshot.styleOptions, styleOptions);
    // Without the checkpoint the game is dealt again from its seed, with the same rules.
    const { handStart: _, ...fromSeed } = snapshot;
    for (const saved of [snapshot, fromSeed]) {
      const restored = store.restore(saved);
      assert.ok(!("error" in restored), "error" in restored ? restored.error : "");
      assert.deepEqual(restored.session.state.styleOptions, styleOptions);
    }
  });

  it("plays a Singapore game to the end of a hand, without the Western panels' data", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: "api-singapore", style: "singapore" });
    assert.equal(created.status, 200);
    assert.equal(created.body.style, "singapore");
    const game = created.body.game;
    const lines: string[] = [...created.body.events];
    let payload = created.body;
    for (let step = 0; step < 600 && payload.view.phase !== "finished"; step++) {
      // The Western helpers stay quiet: no wait panel, no fishing marks, no catalogue hands.
      assert.deepEqual(payload.checker, { size: null, errors: [] });
      assert.deepEqual(payload.fishingDiscards, []);
      for (const seat of payload.table) assert.ok(Array.isArray(seat.animals), `${seat.seat} has no animals list`);
      if (payload.legalActions.length > 0) {
        const closest = call<{ game: string; style: string; targets: { tai: number; away: number; chance: number }[]; hands?: unknown }>("GET", `/api/closest?game=${game}`);
        assert.equal(closest.status, 200);
        assert.equal(closest.body.style, "singapore");
        assert.equal(closest.body.hands, undefined, "the Western catalogue is not offered");
        assert.ok(closest.body.targets.length <= 3);
        for (const target of closest.body.targets) assert.ok(target.tai >= 1 && target.away >= 0 && target.chance >= 0 && target.chance <= 1);
        const action = chooseSingaporeAction(payload.view, payload.seat) ?? payload.legalActions[0]!;
        const moved = await post<ApiPayload>("/api/move", { game, action });
        assert.equal(moved.status, 200);
        lines.push(...moved.body.events);
      } else {
        const stepped = await post<ApiPayload & { done?: boolean }>("/api/step", { game });
        assert.equal(stepped.status, 200);
        lines.push(...(stepped.body.events ?? []));
      }
      payload = await getState(game);
    }
    assert.equal(payload.view.phase, "finished");
    const outcome = payload.outcome!;
    assert.ok(outcome !== null);
    assert.equal(outcome.patternDescription, null);
    assert.deepEqual(outcome.matches, []);
    if (outcome.kind === "win") assert.ok(Array.isArray((outcome.details as { elements?: unknown }).elements));
    assert.ok(!lines.some((line) => /null/.test(line)), lines.find((line) => /null/.test(line)));
  });

  it("answers /api/closest in a Singapore game with the seat's own scoring targets", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: "api-sg-hints", style: "singapore" });
    const game = created.body.game;
    const answer = call<{ game: string; style: string; targets: { id: string; name: string; tai: number; need: string[] }[] }>("GET", `/api/closest?game=${game}&limit=6`);
    assert.equal(answer.status, 200);
    assert.equal(answer.body.game, game);
    assert.equal(answer.body.style, "singapore");
    assert.ok(answer.body.targets.length > 0 && answer.body.targets.length <= 6);
    // The same targets the style computes from the seat's own view, and the limit is honoured.
    const view = viewFor(store.state(game)!, "E");
    assert.deepEqual(answer.body.targets, JSON.parse(JSON.stringify(singaporeHints(view, 6))));
    assert.equal(call<{ targets: unknown[] }>("GET", `/api/closest?game=${game}&limit=1`).body.targets.length, 1);
    // Another seat's concealed tiles are nowhere in it.
    const text = JSON.stringify(answer.body);
    assert.ok(!text.includes("hand"), "no hand in the answer");
    // The Western hint style is not read for a Singapore game, but it is still checked.
    assert.equal(call("GET", `/api/closest?game=${game}&style=bogus`).status, 400);
  });

  it("answers /api/closest for an online Singapore room from the view the phone remembered, and Western when the style is not Singapore", async () => {
    const { state } = newGame("api-sg-room", { style: "singapore" });
    const view = viewFor(state, "E");
    context.views.clear();
    context.viewStyles.clear();
    context.views.set("room:ABCD", view);
    const western = call<{ hands?: unknown[] }>("GET", "/api/closest?game=room:ABCD");
    assert.ok(Array.isArray(western.body.hands), "an unlabelled view is a Western one");
    context.viewStyles.set("room:ABCD", "singapore");
    const answer = call<{ style: string; targets: unknown[] }>("GET", "/api/closest?game=room:ABCD");
    assert.equal(answer.body.style, "singapore");
    assert.deepEqual(answer.body.targets, JSON.parse(JSON.stringify(singaporeHints(view))));
    context.views.clear();
    context.viewStyles.clear();
  });

  it("rejects an illegal move with the reducer's wording and changes nothing", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: "api-illegal" });
    const game = created.body.game;
    const beforeState = serialize(store.state(game)!);
    const beforePayload = await getState(game);

    const action: Action = { type: "Draw", seat: "E" };
    const expected = apply(store.state(game)!, action);
    assert.ok(isApplyError(expected));

    const response = await post<ApiError>("/api/move", { game, action });
    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: expected.error });
    assert.equal(serialize(store.state(game)!), beforeState);
    assert.deepEqual(await getState(game), beforePayload);
  });

  it("plays a bot move at the level asked for, and refuses an unknown level", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: seedYouDeal("api-level") });
    const game = created.body.game;
    const discard = created.body.legalActions.find((action) => action.type === "Discard");
    assert.ok(discard !== undefined);
    await post<ApiPayload>("/api/move", { game, action: discard });
    const before = serialize(store.state(game)!);

    const refused = await post<ApiError>("/api/step", { game, level: "expert" });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /level must be one of easy, medium, hard/);
    assert.equal(serialize(store.state(game)!), before, "a refused step changes nothing");

    for (const level of ["easy", "medium", "hard"]) {
      const stepped = await post<ApiPayload | { done: boolean }>("/api/step", { game, level });
      assert.equal(stepped.status, 200, level);
    }
  });

  it("applies a legal move and advances the hand", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: seedYouDeal("api-legal") });
    const game = created.body.game;
    const before = store.state(game)!;
    assert.equal(created.body.view.dealer, "E", "the deal is yours");
    assert.equal(created.body.view.player.hand.length, 14);

    const discard = created.body.legalActions.find(
      (action) => action.type === "Discard",
    );
    assert.ok(discard !== undefined);
    const played = await post<ApiPayload>("/api/move", { game, action: discard });
    assert.equal(played.status, 200);
    assert.ok(played.body.events.some((line) => line.includes("discards")));
    assert.equal(played.body.view.player.hand.length, 13);
    assert.ok(store.state(game)!.eventSeq > before.eventSeq);
    assert.deepEqual(
      played.body.legalActions,
      [],
      "after your discard the table answers; nothing is yours to do yet",
    );
    assert.notEqual(played.body.view.turn, "E");
  });

  it("plays a whole hand one decision at a time", () => {
    const store = new GameStore({ defaultSeed: "api-whole-hand" });
    let { session } = store.create("api-whole-hand");
    const id = session.id;
    let decisions = 0;
    let steps = 0;

    for (let guard = 0; guard < 4000 && session.state.phase !== "finished"; guard++) {
      const view = viewFor(session.state, session.seat);
      if (view.legalActions.length > 0) {
        const applied = store.move(id, view.legalActions[0]!);
        assert.ok(!("error" in applied));
        assert.ok("session" in applied);
        session = applied.session;
        decisions++;
        continue;
      }
      const before = session.steps.length;
      const stepped = store.step(id);
      assert.ok("session" in stepped, "the table always has an answer here");
      session = stepped.session;
      assert.equal(session.steps.length, before + 1, "a step applies exactly one action");
      steps++;
    }

    assert.equal(session.state.phase, "finished", "the hand plays to a result");
    assert.ok(decisions > 10, `the human made ${decisions} decisions`);
    assert.ok(steps > 30, `the table took ${steps} steps`);
  });

  it("undoes to the state before the decision it drops, bots included", () => {
    const store = new GameStore({ defaultSeed: "api-undo" });
    let { session } = store.create("api-undo");
    const id = session.id;
    const human = () => viewFor(session.state, session.seat).legalActions;
    const waitForHuman = () => {
      for (let guard = 0; guard < 200 && human().length === 0; guard++) {
        if (session.state.phase === "finished") return;
        const stepped = store.step(id);
        assert.ok("session" in stepped);
        session = stepped.session;
      }
    };
    const play = () => {
      const action = human()[0];
      assert.ok(action !== undefined);
      const applied = store.move(id, action);
      assert.ok("session" in applied);
      session = applied.session;
    };

    waitForHuman();
    play();
    waitForHuman();
    const before = serialize(session.state);
    play();
    waitForHuman();
    assert.notEqual(serialize(session.state), before);

    const undone = store.undo(id);
    assert.ok("session" in undone);
    assert.equal(serialize(undone.session.state), before);
  });

  it("answers one table action per step, never a round", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: seedYouDeal("api-step") });
    const game = created.body.game;
    assert.equal(created.body.view.dealer, "E", "the deal is yours");
    assert.ok(
      created.body.legalActions.every((action) => action.type === "Discard"),
      "your first move is a discard",
    );

    const first = created.body.legalActions.find(
      (action) => action.type === "Discard",
    );
    assert.ok(first !== undefined);
    const opened = await post<ApiPayload>("/api/move", { game, action: first });
    assert.equal(opened.status, 200);

    let throws = 0;
    for (let step = 0; step < 200; step++) {
      const response = await post<ApiPayload | { done: boolean }>("/api/step", { game });
      assert.equal(response.status, 200);
      if ("done" in response.body) break;
      const thrown = response.body.events.filter((line) => line.includes(" discards "));
      assert.ok(
        thrown.length <= 1,
        `one step threw ${thrown.length} discards: ${thrown.join(", ")}`,
      );
      throws += thrown.length;
    }

    assert.ok(throws >= 1, "the bots play their turns");
    const human = await getState(game);
    assert.ok(
      human.legalActions.length > 0 || human.view.phase === "finished",
      "the steps stop at the human's move",
    );
  });

  it("throws dice for East: a new game does not always deal to you", async () => {
    const dealers = new Set<string>();
    for (let index = 0; index < 60; index++) {
      const created = await post<ApiPayload>("/api/new", { seed: `api-dice-${index}` });
      const payload = created.body;
      dealers.add(payload.view.dealer);
      assert.equal(payload.seat, "E", "you keep your place at the bottom of the table");
      const winds = Object.fromEntries(payload.table.map((entry) => [entry.seat, entry.wind]));
      assert.equal(winds[payload.view.dealer], "E", "the dealer is East Wind");
      assert.equal(payload.table.filter((entry) => entry.dealer).length, 1);
      assert.equal(payload.table.find((entry) => entry.isYou)?.wind, winds.E);
      // The same seed gives the same throw: reloading a game never changes who is East.
      const again = await post<ApiPayload>("/api/new", { seed: `api-dice-${index}` });
      assert.equal(again.body.view.dealer, payload.view.dealer);
    }
    assert.deepEqual([...dealers].sort(), ["E", "N", "S", "W"], "every seat can be East");
  });

  it("hands the browser the dice that picked East, for the first hand only", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: seedWithDealer("api-dice-payload", "N") });
    const selection = created.body.seatSelection;
    assert.ok(selection !== null);
    assert.equal(selection.dealer, "N");
    const last = selection.throws.at(-1)!;
    const totals = (["E", "S", "W", "N"] as const).map((seat) => last[seat][0] + last[seat][1]);
    assert.equal(totals[3], Math.max(...totals), "the last throw made North East");
    assert.equal(totals.filter((total) => total === totals[3]).length, 1);
    assert.ok(!JSON.stringify(selection).includes("hand"), "only dice, nothing from a hand");

    const game = created.body.game;
    const human = await stepToHuman(game);
    assert.deepEqual(human.seatSelection, selection, "still there while the first hand is played");
  });

  it("lets a bot East open the hand, then hands the table to you", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: seedWithDealer("api-bot-east", "W") });
    const game = created.body.game;
    assert.equal(created.body.view.dealer, "W");
    assert.equal(created.body.view.player.hand.length, 13, "East's 14th tile is not yours");
    assert.equal(created.body.legalActions.length, 0, "the bot dealer throws first");
    const human = await stepToHuman(game);
    assert.ok(human.legalActions.length > 0 || human.view.phase === "finished");
    assert.equal(human.view.dealer, "W");
  });

  it("matches check.ts's wait report for the same 13 tiles", async () => {
    let payload: ApiPayload | null = null;
    for (let index = 0; index < 100 && payload === null; index++) {
      const created = await post<ApiPayload>("/api/new", { seed: `api-hand-${index}` });
      assert.equal(created.status, 200);
      const discard = created.body.legalActions.find(
        (action) => action.type === "Discard",
      );
      if (discard === undefined) continue;
      const played = await post<ApiPayload>("/api/move", {
        game: created.body.game,
        action: discard,
      });
      assert.equal(played.status, 200);
      const waiting = await getState(created.body.game);
      if (waiting.checker.size === 13) payload = waiting;
    }
    assert.ok(payload !== null, "no seed produced a 13-tile hand");

    const player = payload.view.player;
    const melds = player.melds.map((meld) => `(${meld.tiles.join(" ")})`);
    const input = [...melds, ...player.hand].join(" ");
    const expected = checkHand(input);
    if (expected.size !== 13) throw new Error("expected a 13-tile check");

    const checker = payload.checker;
    if (checker.size !== 13) throw new Error("expected a 13-tile checker");
    assert.equal(checker.waits.length, expected.waits.length);
    for (let index = 0; index < expected.waits.length; index++) {
      const actual: WaitPanelEntry | undefined = checker.waits[index];
      const wait: WaitReport = expected.waits[index]!;
      assert.ok(actual !== undefined);
      assert.equal(actual.tile, tileKey(wait.tile));
      assert.equal(actual.remaining, wait.remaining);
      assert.equal(actual.dead, wait.dead);
      assert.deepEqual(
        actual.matches.map((match) => match.id),
        wait.matches.map((match) => match.pattern.id),
      );
      assert.equal(actual.best?.id, wait.matches[0]?.pattern.id);
    }
  });
});

describe("hidden information in the event log", () => {
  /** Ask the table for decisions until the human must act, collecting every log line. */
  async function runToHuman(game: string, lines: string[]): Promise<ApiPayload> {
    for (let step = 0; step < 400; step++) {
      const payload = await getState(game);
      if (payload.view.phase === "finished" || payload.legalActions.length > 0) return payload;
      const answer = await post<ApiPayload | { done: boolean }>("/api/step", { game });
      assert.equal(answer.status, 200);
      if ("events" in answer.body) lines.push(...answer.body.events);
    }
    throw new Error("the table did not reach the human's move");
  }

  it("never names another seat's drawn or replacement tile", async () => {
    const created = await post<ApiPayload>("/api/new", { seed: "api-log-draws" });
    const game = created.body.game;
    const lines: string[] = [];
    let payload = created.body;
    for (let turn = 0; turn < 12 && payload.outcome === null; turn++) {
      const discard = payload.legalActions.find((action) => action.type === "Discard");
      if (discard === undefined) {
        const pass = payload.legalActions.find((action) => action.type === "Pass") ?? payload.legalActions[0]!;
        const moved = await post<ApiPayload>("/api/move", { game, action: pass });
        lines.push(...moved.body.events);
      } else {
        const moved = await post<ApiPayload>("/api/move", { game, action: discard });
        lines.push(...moved.body.events);
      }
      payload = await runToHuman(game, lines);
      if (payload.view.lastDraw !== null) {
        assert.equal(payload.view.lastDraw.seat, "E", "only your own draw is in the view");
      }
    }
    const opponentDraws = lines.filter((line) => /^[SWN] draws /.test(line));
    assert.ok(opponentDraws.length > 0, "the bots drew");
    for (const line of opponentDraws) {
      assert.match(line, /^[SWN] draws a tile( from the loose tiles)?$/, line);
    }
    for (const line of lines.filter((text) => /^[SWN] sets aside /.test(text))) {
      assert.match(line, /and draws a replacement$/, line);
    }
  });

  it("plays a Goulash through all three exchanges, showing only your own tiles", async () => {
    const drawn = call<ApiPayload>("GET", "/api/scenario?state=drawn").body;
    assert.equal(drawn.outcome?.kind, "drawn");
    const game = drawn.game;
    const dealt = await post<ApiPayload>("/api/next", { game });
    assert.equal(dealt.status, 200);
    assert.equal(dealt.body.view.phase, "exchange", "a drawn Western hand is followed by a Goulash");

    const lines: string[] = [];
    let payload = dealt.body;
    let exchanges = 0;
    for (let guard = 0; guard < 20 && payload.view.phase === "exchange"; guard++) {
      payload = await runToHuman(game, lines);
      if (payload.view.phase !== "exchange") break;
      const pick = payload.legalActions.find((action) => action.type === "GoulashExchange");
      assert.ok(pick !== undefined, "you are offered three tiles to pass");
      // R-100: opposite first, then the right, then the left.
      assert.deepEqual(payload.view.goulash, { stage: exchanges, partner: ["W", "S", "N"][exchanges] });
      const moved = await post<ApiPayload>("/api/move", { game, action: pick });
      assert.equal(moved.status, 200, JSON.stringify(moved.body));
      lines.push(...moved.body.events);
      exchanges += 1;
      payload = moved.body;
    }
    payload = await runToHuman(game, lines);
    assert.equal(exchanges, 3, "you pass tiles three times");
    assert.notEqual(payload.view.phase, "exchange", "play starts after the third exchange");

    const goulash = lines.filter((line) => line.startsWith("Goulash"));
    assert.equal(goulash.length, 6, "two pairings in each of three exchanges");
    for (const line of goulash) {
      assert.match(
        line,
        /^Goulash [123]: (you give \S+ \S+ \S+ to [SWN] and receive \S+ \S+ \S+|[ESWN] and [ESWN] exchange three tiles)$/,
        line,
      );
    }
  });
});

describe("the hand index under a hand set", () => {
  it("lists every hand by default and leaves a set's hands out", () => {
    const all = call<{ hands: { pattern: string }[]; groups: { hands: string[] }[] }>("GET", "/api/hands");
    assert.equal(all.status, 200);
    const ids = (answer: typeof all.body) => answer.hands.map((hand) => hand.pattern);
    assert.ok(!ids(all.body).includes("mixed-pung"), "not played");

    const companion = call<typeof all.body>("GET", "/api/hands?set=companion").body;
    assert.deepEqual(ids(companion), ids(all.body), "the Companion's hands are the default");
    assert.ok(ids(companion).includes("robin"));
    // "all", the first set, reads as the Companion's.
    assert.deepEqual(ids(call<typeof all.body>("GET", "/api/hands?set=all").body), ids(all.body));

    const pictured = call<typeof all.body>("GET", "/api/hands?set=companion-pictured").body;
    assert.equal(ids(pictured).length, ids(all.body).length - 9);
    assert.ok(!ids(pictured).includes("robin"));

    // Rare also drops the easy mixed-suit hands; the Big Robert card stays for its limit reading.
    const rare = call<typeof all.body>("GET", "/api/hands?set=rare").body;
    assert.ok(!ids(rare).includes("crazy-chows") && !ids(rare).includes("three-philosophers"));
    assert.ok(!ids(rare).includes("little-robert") && ids(rare).includes("big-robert"));
    assert.ok(ids(rare).length < ids(pictured).length);

    assert.equal(call<ApiError>("GET", "/api/hands?set=most").status, 400);
  });

  it("gives Singapore its own index, and refuses another style", () => {
    const answer = call<{
      style: string;
      groups: { id: string }[];
      hands: { id: string; group: string; tai: number; example: string[] }[];
    }>("GET", "/api/hands?style=singapore");
    assert.equal(answer.status, 200);
    assert.equal(answer.body.style, "singapore");
    assert.ok(answer.body.hands.length > 30);
    // Every hand is filed under a heading that is offered, and shows real tiles.
    const headings = new Set(answer.body.groups.map((group) => group.id));
    assert.ok(answer.body.hands.every((hand) => headings.has(hand.group)));
    assert.ok(answer.body.hands.every((hand) => hand.example.length > 0 && hand.example.every((key) => TILE_KEY.test(key))));
    assert.deepEqual(call("GET", "/api/hands?style=western").body, call("GET", "/api/hands").body);
    assert.equal(call<ApiError>("GET", "/api/hands?style=hongkong").status, 400);
  });
});

