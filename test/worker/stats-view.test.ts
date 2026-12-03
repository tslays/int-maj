/** The owner's stats: the page, the token-guarded route, the queries and the summary. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DATASET, handleStats, statsQueries, summarize } from "../../src/worker/stats-view.ts";

const ENV = { REPORT_PHOTO_TOKEN: "secret-1", STATS_API_TOKEN: "cf-token", STATS_ACCOUNT_ID: "acct" };

function get(path: string, token = ""): Request {
  return new Request(`https://int.example${path}`, { headers: token === "" ? {} : { authorization: `Bearer ${token}` } });
}

describe("stats view", () => {
  it("serves the page to anyone: it holds no data", async () => {
    const response = await handleStats(get("/stats"), {});
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") ?? "", /text\/html/);
    const page = await response.text();
    assert.match(page, /<title>Play stats<\/title>/);
    assert.match(page, /\/api\/stats\?site=/);
    // The inline script is plain: no template placeholders were left in it.
    assert.doesNotMatch(page, /\$\{/);
  });

  it("answers 404 to the figures without the maintainer token", async () => {
    const never: typeof fetch = async () => assert.fail("must not query");
    assert.equal((await handleStats(get("/api/stats"), ENV, never)).status, 404);
    assert.equal((await handleStats(get("/api/stats", "wrong"), ENV, never)).status, 404);
    assert.equal((await handleStats(get("/api/stats", "secret-1"), { ...ENV, REPORT_PHOTO_TOKEN: undefined }, never)).status, 404);
  });

  it("opens with the owner's stats password as well as the maintainer token", async () => {
    const empty: typeof fetch = async () => new Response(JSON.stringify({ data: [] }));
    const env = { ...ENV, STATS_VIEW_TOKEN: "owner-pass" };
    assert.equal((await handleStats(get("/api/stats", "owner-pass"), env, empty)).status, 200);
    assert.equal((await handleStats(get("/api/stats", "secret-1"), env, empty)).status, 200);
    assert.equal((await handleStats(get("/api/stats", "owner-pass"), { ...env, REPORT_PHOTO_TOKEN: undefined }, empty)).status, 200);
    assert.equal((await handleStats(get("/api/stats", "nope"), env, empty)).status, 404);
  });

  it("checks the site and range before they reach the SQL", async () => {
    const never: typeof fetch = async () => assert.fail("must not query");
    assert.equal((await handleStats(get("/api/stats?site=x'%20OR%201=1", "secret-1"), ENV, never)).status, 400);
    assert.equal((await handleStats(get("/api/stats?days=365", "secret-1"), ENV, never)).status, 400);
    assert.equal((await handleStats(get("/api/stats", "secret-1"), { REPORT_PHOTO_TOKEN: "secret-1" }, never)).status, 503);
  });

  it("reads the dataset through the SQL API and sums the figures", async () => {
    const sent: { url: string; auth: string | null; sql: string }[] = [];
    const answers: Record<string, unknown[]> = {
      "GROUP BY event": [
        { event: "visit", n: "10", seconds: "0", hands: "0", timed: "0" },
        { event: "time", n: "14", seconds: "6000", hands: "30", timed: "14" },
        { event: "game", n: "4", seconds: "0", hands: "0", timed: "0" },
        { event: "hand", n: "30", seconds: "5000", hands: "0", timed: "30" },
        { event: "finish", n: "2", seconds: "1800", hands: "16", timed: "1" },
      ],
      "GROUP BY day": [
        { day: "2026-11-21 00:00:00", event: "visit", n: "4", seconds: "0" },
        { day: "2026-11-21 00:00:00", event: "time", n: "5", seconds: "2400" },
        { day: "2026-11-22 00:00:00", event: "visit", n: "6", seconds: "0" },
      ],
      "GROUP BY country": [
        { country: "DE", event: "visit", n: "7", seconds: "0" },
        { country: "GB", event: "visit", n: "3", seconds: "0" },
        { country: "DE", event: "time", n: "9", seconds: "5000" },
      ],
      "GROUP BY device": [{ device: "touch", installed: "yes", n: "6" }],
      "GROUP BY result": [{ result: "you", n: "12" }, { result: "other", n: "15" }, { result: "drawn", n: "3" }],
      "GROUP BY visit": [{ visit: "a", weight: "1", seconds: "30" }, { visit: "b", weight: "1", seconds: "1200" }],
      "GROUP BY style, lesson, step": [
        { style: "western", lesson: "tiles", step: "start", n: "5" },
        { style: "western", lesson: "tiles", step: "finish", n: "4" },
        { style: "western", lesson: "tiles", step: "stop", n: "1" },
      ],
    };
    const send: typeof fetch = async (input, init) => {
      const sql = String(init?.body);
      sent.push({ url: String(input), auth: new Headers(init?.headers).get("authorization"), sql });
      const key = Object.keys(answers).find((part) => sql.includes(part));
      return new Response(JSON.stringify({ data: key === undefined ? [] : answers[key] }));
    };
    const response = await handleStats(get("/api/stats?site=int-dev&days=7", "secret-1"), ENV, send);
    assert.equal(response.status, 200);
    const body = (await response.json()) as ReturnType<typeof summarize> & Record<string, any>;
    assert.equal(sent.length, 7);
    for (const call of sent) {
      assert.equal(call.url, "https://api.cloudflare.com/client/v4/accounts/acct/analytics_engine/sql");
      assert.equal(call.auth, "Bearer cf-token");
      assert.match(call.sql, new RegExp(`FROM ${DATASET} WHERE blob2 = 'int-dev' AND timestamp > NOW\\(\\) - INTERVAL '7' DAY`));
    }
    assert.deepEqual(body.totals, {
      visits: 10,
      gamesStarted: 4,
      gamesFinished: 2,
      hands: 30,
      playSeconds: 6000,
      averageVisitSeconds: 600,
      // Only the one finished game with a known length counts toward the average.
      averageFinishedGameSeconds: 1800,
      averageHandsPerFinishedGame: 8,
    });
    assert.deepEqual(body.byDay[0], { day: "2026-11-21", visits: 4, games: 0, hands: 0, playSeconds: 2400 });
    assert.deepEqual(body.course, [{ style: "western", lesson: "tiles", started: 5, finished: 4, stopped: 1, completed: 0 }]);
    assert.deepEqual(body.byCountry[0], { country: "DE", visits: 7, games: 0, playSeconds: 5000 });
    assert.equal(body.visitLengths.find((b: { label: string }) => b.label === "under 1 min").visits, 1);
    assert.equal(body.visitLengths.find((b: { label: string }) => b.label === "15-30 min").visits, 1);
  });

  it("reads an empty dataset (before the first event) as no rows", async () => {
    const send: typeof fetch = async () => new Response("UNKNOWN_TABLE: int_maj_play does not exist", { status: 422 });
    const response = await handleStats(get("/api/stats", "secret-1"), ENV, send);
    assert.equal(response.status, 200);
    assert.equal(((await response.json()) as { totals: { visits: number } }).totals.visits, 0);
  });

  it("builds one query per part, all on the one dataset", () => {
    const queries = statsQueries("int-maj", 30);
    assert.deepEqual(Object.keys(queries), ["totals", "days", "countries", "devices", "results", "visits", "course"]);
    for (const sql of Object.values(queries)) assert.match(sql, /FROM int_maj_play WHERE blob2 = 'int-maj'/);
  });
});
