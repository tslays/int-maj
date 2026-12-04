/**
 * The Riichi table through the table layer: a game is dealt in Riichi with
 * its preset, a hand plays to a result the app can draw (every winner's hand,
 * the ready hands shown at a draw, the riichi deposits and the net change),
 * the Western and Singapore helpers refuse Riichi, and a problem report
 * names the preset and replays.
 */

// Registers the styles: this module runs the turn engine directly.
import "../../src/core/styles/index.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { viewFor } from "../../src/core/kernel/game/view.ts";
import { styleFor } from "../../src/core/kernel/style.ts";
import { createApiContext, routeApi } from "../../src/table/api.ts";
import { buildReport, parseReport, replayReport } from "../../src/table/report.ts";
import { buildScenario } from "../../src/table/scenarios.ts";
import { DEFAULT_HOUSE_RULES, GameStore, statePayload, type WebSession } from "../../src/table/session.ts";

const INFO = { version: "0.1.0-dev", build: "abc1234", userAgent: "TestAgent/1.0 (iPhone)" };

function api() {
  const store = new GameStore({ defaultSeed: "ri-table" });
  const ctx = createApiContext(store);
  return (method: string, path: string, body?: unknown) => {
    const url = new URL(path, "http://l.invalid");
    return routeApi(ctx, { method, path: url.pathname, query: url.searchParams, body })!;
  };
}

/** A Riichi hand played to its end, the human seat moved by the style's own bot. */
function playedHand(seed: string, styleOptions?: Record<string, unknown>): WebSession {
  const store = new GameStore();
  const { session } = store.create(seed, DEFAULT_HOUSE_RULES, "riichi", styleOptions);
  for (let guard = 0; guard < 4000; guard++) {
    const state = store.state(session.id)!;
    if (state.phase === "finished") return store.get(session.id)!;
    const view = viewFor(state, "E");
    if (view.legalActions.length > 0) {
      const moved = store.move(session.id, styleFor(state).bot(view, "E", "medium")!);
      assert.ok(!("error" in moved), JSON.stringify(moved));
    } else {
      assert.ok(!("error" in store.step(session.id)));
    }
  }
  throw new Error("the hand did not finish");
}

describe("the Riichi table", () => {
  it("deals a Riichi game with its preset and the running scores", () => {
    const call = api();
    const response = call("POST", "/api/new", { seed: "ri-new-1", style: "riichi", styleOptions: { preset: "tournament" } });
    assert.equal(response.status, 200);
    const payload = response.body as { style: string; wall: { size: number }; view: { scores: Record<string, number>; styleOptions: unknown } };
    assert.equal(payload.style, "riichi");
    assert.equal(payload.wall.size, 136);
    assert.deepEqual(payload.view.styleOptions, { preset: "tournament" });
    assert.deepEqual(payload.view.scores, { E: 30000, S: 30000, W: 30000, N: 30000 }, "the Tournament's 30,000 start");
  });

  it("answers Hints in han and All hands by the table's rules, and the drills", () => {
    const call = api();
    const { body } = call("POST", "/api/new", { seed: "ri-new-2", style: "riichi" });
    const game = (body as { game: string }).game;
    const hints = call("GET", `/api/closest?game=${game}&limit=3`);
    assert.equal(hints.status, 200);
    const targets = (hints.body as { style: string; targets: { han?: number; tai: number }[] }).targets;
    assert.ok(targets.length > 0 && targets.length <= 3);
    for (const target of targets) assert.ok(target.han !== undefined && target.han >= 1 && target.tai === 0, JSON.stringify(target));

    const casual = call("GET", "/api/hands?style=riichi").body as { preset: string; hands: { id: string; open: number | null; double: string | null }[] };
    assert.equal(casual.preset, "casual");
    assert.equal(casual.hands.find((hand) => hand.id === "tanyao")?.open, 1, "open tanyao (H-2)");
    assert.ok(casual.hands.find((hand) => hand.id === "kokushi")?.double, "Casual's double forms (H-6)");
    const custom = encodeURIComponent(JSON.stringify({ preset: "custom", openTanyao: false, doubleYakuman: false }));
    const home = call("GET", `/api/hands?style=riichi&rules=${custom}`).body as typeof casual;
    assert.equal(home.hands.find((hand) => hand.id === "tanyao")?.open, null);
    assert.equal(home.hands.find((hand) => hand.id === "kokushi")?.double, null);
    assert.equal(call("GET", `/api/hands?style=riichi&rules=${encodeURIComponent('{"preset":"nope"}')}`).status, 400);

    const practice = call("GET", "/api/practice?style=riichi&kind=wait&seed=t1");
    assert.equal(practice.status, 200);
    assert.equal((practice.body as { kind?: string }).kind, "wait");
    assert.equal(call("GET", "/api/practice?style=riichi&kind=tai&seed=t1").status, 400, "a Singapore drill is no Riichi drill");
    assert.equal(call("GET", "/api/practice?style=riichi&kind=wait").status, 400, "a seed is needed");
  });

  it("sends every winner's hand of a double ron, and the net change with the deposits", () => {
    const session = buildScenario("ridouble");
    const outcome = statePayload({ ...session, id: "ridouble" }).outcome!;
    assert.ok((outcome.winners?.length ?? 0) > 1);
    assert.deepEqual([...(outcome.hands ?? [])].map((hand) => hand.seat).sort(), [...(outcome.winners ?? [])].sort());
    for (const hand of outcome.hands ?? []) {
      assert.ok(hand.tiles.length > 0);
      assert.ok(hand.winningTile !== null);
    }
    assert.equal(Object.values(outcome.totals).reduce((sum, points) => sum + points, 0), 0, "points only change hands");
  });

  it("sends the ready hands shown at a drawn hand", () => {
    const outcome = statePayload({ ...buildScenario("ridraw"), id: "ridraw" }).outcome!;
    assert.equal(outcome.kind, "drawn");
    const ready = (outcome.details as { tenpai: string[] }).tenpai;
    assert.ok(ready.length > 0);
    for (const hand of outcome.hands ?? []) assert.ok(ready.includes(hand.seat), "only ready hands are shown");
  });

  it("counts a win's riichi deposits in its totals", () => {
    const session = buildScenario("riresult");
    const payload = statePayload({ ...session, id: "riresult" });
    const outcome = payload.outcome!;
    assert.equal(Object.values(outcome.totals).reduce((sum, points) => sum + points, 0), 0);
    const winner = outcome.winner!;
    const ledgerGain = outcome.ledger.filter((entry) => entry.to === winner).reduce((sum, entry) => sum + (entry.points ?? 0), 0);
    assert.equal(outcome.totals[winner], ledgerGain + (outcome.deposits ?? []).filter((entry) => entry.seat === winner && entry.direction === "out").reduce((sum, entry) => sum + entry.points, 0) - (outcome.deposits ?? []).filter((entry) => entry.seat === winner && entry.direction === "in").reduce((sum, entry) => sum + entry.points, 0));
  });
});

describe("problem report, Riichi", () => {
  it("names the style and the preset it was dealt with, and replays to the identical state", () => {
    const live = playedHand("ri-report-1", { preset: "tournament" });
    const text = buildReport(live, INFO);
    assert.match(text, /^Style: Riichi$/m);
    assert.match(text, /^House rules: .*preset tournament/m);
    assert.doesNotMatch(text, /^(Goulash|Rules chosen):/m);
    const parsed = parseReport(text);
    assert.ok(!("error" in parsed));
    assert.equal(parsed.style, "riichi");
    const replayed = replayReport(parsed);
    assert.deepEqual(replayed.state, live.state);
    assert.deepEqual(replayed.events, live.events);
  });
});
