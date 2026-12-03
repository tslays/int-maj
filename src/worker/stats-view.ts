/**
 * The owner's view of the play statistics (`play-stats.ts`).
 *
 * `GET /api/stats?site=int-maj&days=30` answers the figures as JSON, read from
 * Workers Analytics Engine through Cloudflare's SQL API. Like the photo route
 * it opens only with a bearer token, either the owner's stats password
 * (`STATS_VIEW_TOKEN`) or the maintainer token (`REPORT_PHOTO_TOKEN`, which
 * sessions hold), and answers 404 to everything else; it needs the secret
 * `STATS_API_TOKEN` (a Cloudflare API token with Account Analytics: Read) and
 * the var `STATS_ACCOUNT_ID`.
 *
 * `GET /stats` is the page that shows them. It holds no data of its own: it
 * asks for the stats password once, keeps it in that browser, and calls the
 * route above.
 */

import { STATS_PAGE } from "./stats-page.ts";

export interface StatsViewEnv {
  readonly REPORT_PHOTO_TOKEN?: string;
  /** The owner's password for the stats page; a Worker secret. */
  readonly STATS_VIEW_TOKEN?: string;
  readonly STATS_API_TOKEN?: string;
  readonly STATS_ACCOUNT_ID?: string;
}

export const STATS_API_ROUTE = "/api/stats";
export const STATS_PAGE_ROUTE = "/stats";
/** The Analytics Engine dataset both sites write to (wrangler.jsonc). */
export const DATASET = "int_maj_play";
/** Analytics Engine keeps three months. */
const DAYS = [1, 7, 30, 90];
const SITE = /^[a-z0-9-]{1,30}$/;

const NOT_FOUND = (): Response => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function sameToken(given: string, expected: string): boolean {
  let diff = given.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) diff |= (given.charCodeAt(i) || 0) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** The SQL for each part of the answer; `site` and `days` are checked before they get here. */
export function statsQueries(site: string, days: number): Record<string, string> {
  const where = `blob2 = '${site}' AND timestamp > NOW() - INTERVAL '${days}' DAY`;
  const from = `FROM ${DATASET} WHERE ${where}`;
  return {
    totals: `SELECT blob1 AS event, SUM(_sample_interval) AS n, SUM(_sample_interval * double1) AS seconds, SUM(_sample_interval * double2) AS hands, SUM(IF(double1 > 0, _sample_interval, 0)) AS timed ${from} GROUP BY event`,
    days: `SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, blob1 AS event, SUM(_sample_interval) AS n, SUM(_sample_interval * double1) AS seconds ${from} GROUP BY day, event ORDER BY day`,
    countries: `SELECT blob3 AS country, blob1 AS event, SUM(_sample_interval) AS n, SUM(_sample_interval * double1) AS seconds ${from} GROUP BY country, event`,
    devices: `SELECT blob5 AS device, blob6 AS installed, SUM(_sample_interval) AS n ${from} AND blob1 = 'visit' GROUP BY device, installed`,
    results: `SELECT blob8 AS result, SUM(_sample_interval) AS n ${from} AND blob1 = 'hand' GROUP BY result`,
    visits: `SELECT index1 AS visit, MAX(_sample_interval) AS weight, SUM(double1) AS seconds, SUM(double3) AS games ${from} AND blob1 = 'time' GROUP BY visit LIMIT 20000`,
    course: `SELECT blob10 AS style, blob12 AS lesson, blob11 AS step, SUM(_sample_interval) AS n ${from} AND blob1 = 'course' GROUP BY style, lesson, step`,
  };
}

type Row = Record<string, string | number>;

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** How long visits last, in the buckets the page shows. */
export const VISIT_BUCKETS = [
  { label: "under 1 min", max: 60 },
  { label: "1-5 min", max: 300 },
  { label: "5-15 min", max: 900 },
  { label: "15-30 min", max: 1800 },
  { label: "30-60 min", max: 3600 },
  { label: "over 1 h", max: Infinity },
];

/** The figures the page shows, from the rows of each query. */
export function summarize(rows: Partial<Record<string, Row[]>>, site: string, days: number): Record<string, unknown> {
  const of = (list: Row[] | undefined, event: string, key: string): number =>
    (list ?? []).filter((row) => row.event === event).reduce((sum, row) => sum + num(row[key]), 0);
  const totals = rows.totals;
  const visits = of(totals, "visit", "n");
  const playSeconds = of(totals, "time", "seconds");
  const finished = of(totals, "finish", "n");
  const byDay = new Map<string, { day: string; visits: number; games: number; hands: number; playSeconds: number }>();
  for (const row of rows.days ?? []) {
    const day = String(row.day).slice(0, 10);
    const entry = byDay.get(day) ?? { day, visits: 0, games: 0, hands: 0, playSeconds: 0 };
    if (row.event === "visit") entry.visits += num(row.n);
    if (row.event === "game") entry.games += num(row.n);
    if (row.event === "hand") entry.hands += num(row.n);
    if (row.event === "time") entry.playSeconds += num(row.seconds);
    byDay.set(day, entry);
  }
  const byCountry = new Map<string, { country: string; visits: number; games: number; playSeconds: number }>();
  for (const row of rows.countries ?? []) {
    const country = String(row.country) || "unknown";
    const entry = byCountry.get(country) ?? { country, visits: 0, games: 0, playSeconds: 0 };
    if (row.event === "visit") entry.visits += num(row.n);
    if (row.event === "game") entry.games += num(row.n);
    if (row.event === "time") entry.playSeconds += num(row.seconds);
    byCountry.set(country, entry);
  }
  const lengths = VISIT_BUCKETS.map((bucket) => ({ label: bucket.label, visits: 0 }));
  for (const row of rows.visits ?? []) {
    const index = VISIT_BUCKETS.findIndex((bucket) => num(row.seconds) < bucket.max);
    const bucket = lengths[index];
    if (bucket !== undefined) bucket.visits += num(row.weight) || 1;
  }
  return {
    site,
    days,
    totals: {
      visits,
      gamesStarted: of(totals, "game", "n"),
      gamesFinished: finished,
      hands: of(totals, "hand", "n"),
      playSeconds,
      averageVisitSeconds: visits > 0 ? playSeconds / visits : 0,
      // A game resumed from an earlier visit has no known length and is left out.
      averageFinishedGameSeconds: of(totals, "finish", "timed") > 0 ? of(totals, "finish", "seconds") / of(totals, "finish", "timed") : 0,
      averageHandsPerFinishedGame: finished > 0 ? of(totals, "finish", "hands") / finished : 0,
    },
    byDay: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byCountry: [...byCountry.values()].sort((a, b) => b.visits - a.visits || b.playSeconds - a.playSeconds),
    devices: (rows.devices ?? []).map((row) => ({ device: String(row.device) || "unknown", installed: String(row.installed) || "unknown", visits: num(row.n) })),
    results: (rows.results ?? []).map((row) => ({ result: String(row.result) || "unknown", hands: num(row.n) })),
    visitLengths: lengths,
    // The course: per lesson, how many started, finished and stopped before the end (the drop-off).
    course: courseRows(rows.course ?? []),
  };
}

function courseRows(rows: readonly Row[]) {
  const byLesson = new Map<string, { style: string; lesson: string; started: number; finished: number; stopped: number; completed: number }>();
  for (const row of rows) {
    const key = `${String(row.style)}/${String(row.lesson)}`;
    const entry = byLesson.get(key) ?? { style: String(row.style), lesson: String(row.lesson), started: 0, finished: 0, stopped: 0, completed: 0 };
    if (row.step === "start") entry.started += num(row.n);
    if (row.step === "finish") entry.finished += num(row.n);
    if (row.step === "stop") entry.stopped += num(row.n);
    if (row.step === "complete") entry.completed += num(row.n);
    byLesson.set(key, entry);
  }
  return [...byLesson.values()];
}

async function runQuery(env: StatsViewEnv, sql: string, send: typeof fetch): Promise<Row[]> {
  const response = await send(`https://api.cloudflare.com/client/v4/accounts/${env.STATS_ACCOUNT_ID}/analytics_engine/sql`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.STATS_API_TOKEN}`, "content-type": "text/plain" },
    body: sql,
  });
  const text = await response.text();
  if (!response.ok) {
    // Before the first event is written the dataset does not exist yet: no rows.
    if (/unknown table|does not exist|UNKNOWN_TABLE/i.test(text)) return [];
    throw new Error(`Analytics Engine answered ${response.status}: ${text.slice(0, 300)}`);
  }
  return ((JSON.parse(text) as { data?: Row[] }).data ?? []) as Row[];
}

export async function handleStats(request: Request, env: StatsViewEnv, send: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === STATS_PAGE_ROUTE) {
    if (request.method !== "GET") return NOT_FOUND();
    return new Response(STATS_PAGE, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex",
        "x-content-type-options": "nosniff",
      },
    });
  }
  const accepted = [env.STATS_VIEW_TOKEN, env.REPORT_PHOTO_TOKEN].filter((token): token is string => !!token);
  if (request.method !== "GET" || accepted.length === 0) return NOT_FOUND();
  const bearer = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  // Both are compared, so the answer takes as long whichever one matches.
  const matches = accepted.map((token) => sameToken(bearer, token));
  if (!matches.includes(true)) return NOT_FOUND();
  if (!env.STATS_API_TOKEN || !env.STATS_ACCOUNT_ID) return json(503, { error: "the STATS_API_TOKEN secret is not set on this site" });
  const site = url.searchParams.get("site") ?? "int-maj";
  const days = Number(url.searchParams.get("days") ?? "30");
  if (!SITE.test(site)) return json(400, { error: "unknown site" });
  if (!DAYS.includes(days)) return json(400, { error: `days is one of ${DAYS.join(", ")}` });
  try {
    const queries = Object.entries(statsQueries(site, days));
    const answers = await Promise.all(queries.map(([, sql]) => runQuery(env, sql, send)));
    const rows = Object.fromEntries(queries.map(([name], index) => [name, answers[index]]));
    return json(200, summarize(rows, site, days));
  } catch (error) {
    console.error(String(error));
    return json(502, { error: String(error instanceof Error ? error.message : error) });
  }
}
