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

  it("sends every set with whom it was called from, so the table can lay it by its shape", () => {
    const payload = statePayload({ ...buildScenario("ricalls"), id: "ricalls" });
    const sets = (seat: string) => payload.table.find((entry) => entry.seat === seat)!.melds.map((meld) => [meld.kind, meld.exposed, meld.from ?? null, meld.called ?? null, meld.added ?? null]);
    assert.deepEqual(sets("E"), [["pung", true, "W", "c3", null], ["chow", true, "N", "o4", null], ["kong", true, "S", "b7", "b7"], ["kong", false, null, null, null]]);
    // Every seat shows its sets, and a closed kan shows no source.
    for (const entry of payload.table) assert.ok(entry.melds.length >= 2, `${entry.seat} shows its sets`);
    assert.ok(payload.table.every((entry) => entry.melds.every((meld) => meld.exposed === (meld.from !== undefined))), "a set is called exactly when it has a source");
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

  it("says where the hand stands: the Riichi line, the wall, the tester's options, han in the Hands line and the points now", () => {
    const live = playedHand("ri-report-2");
    const text = buildReport(live, INFO);
    assert.match(text, /^Riichi: (East|South) \d, \d+ honba, \d+ in deposits on the table; dora indicators .+; quads \d; in riichi: .+; you: .+$/m);
    assert.match(text, /^Wall: \d+ tiles? left to draw$/m);
    assert.match(text, /^Your options now: none \(the hand is over\)$/m);
    assert.match(text, /^Hands: 1 dealer [ESWN]: (.+ \(\d+ (han|yakuman)\)|drawn \(.+\))$/m);
    assert.doesNotMatch(text, /\d+ tai/);
    assert.match(text, /^Scores: .*; points now E \d+, S \d+, W \d+, N \d+$/m);
  });

  it("prints the Riichi rules chosen in their resolved words, the point sticks and the waits setting", () => {
    const live = playedHand("ri-report-3");
    const settings = {
      botLevel: "medium", pace: "normal", hintStyle: "mixed", animations: true, sound: true, phoneDiscards: "large",
      tileNumbers: true, discards: "rows", hints: false, tips: true, sort: true, calls: true, look: "modern", pinned: [],
      rules: DEFAULT_HOUSE_RULES, waits: false, pointSticks: "coloured", nextStyle: "riichi", wallReserve: "gap",
    };
    const casual = buildReport(live, { ...INFO, settings: { ...settings, styleRules: { preset: "casual" }, styleRulesFor: "riichi" } });
    assert.match(casual, /^Settings: .*hints off, waits off, .*point sticks coloured, next game's style riichi, look modern$/m);
    assert.doesNotMatch(casual, /wall end/, "End of the wall is Singapore's setting");
    assert.match(casual, /^Rules chosen: preset casual, gameLength hanchan, .* \(in force in this game\)$/m);
    const tournament = buildReport(live, { ...INFO, settings: { ...settings, styleRules: { preset: "tournament" }, styleRulesFor: "riichi" } });
    assert.match(tournament, /^Rules chosen: preset tournament, .* \(starts with the next new game\)$/m);
    // Singapore's choices sent from a Riichi game say whose they are.
    const other = buildReport(live, { ...INFO, settings: { ...settings, styleRules: { minTai: 1, limit: 5, scale: "standard" } } });
    assert.match(other, /^Rules chosen for Singapore: minTai 1, limit 5, scale standard \(starts with the next new game of that style\)$/m);
  });
});
