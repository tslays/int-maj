/** Anonymous play statistics: what `POST /api/event` takes, and what it writes. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cleanEvent, handleEvent, type PlayStatsDataset } from "../../src/worker/play-stats.ts";

const ORIGIN = "https://int.example";
const VISIT = "0123456789abcdef";

function dataset(): PlayStatsDataset & { points: { indexes: string[]; blobs: string[]; doubles: number[] }[] } {
  const points: { indexes: string[]; blobs: string[]; doubles: number[] }[] = [];
  return { points, writeDataPoint: (point) => void points.push(point) };
}

function post(body: unknown, { origin = ORIGIN, method = "POST" } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (origin !== "") headers.origin = origin;
  const request = new Request(`${ORIGIN}/api/event`, {
    method,
    headers,
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
  Object.defineProperty(request, "cf", { value: { country: "DE", region: "Berlin" } });
  return request;
}

describe("play events", () => {
  it("writes one data point: the visit as the index, the place from Cloudflare, no address", async () => {
    const store = dataset();
    const event = { event: "hand", visit: VISIT, device: "touch", installed: "yes", mode: "bots", result: "you", build: "dev · abc1234", seconds: 312.4 };
    const response = await handleEvent(post(event), { PLAY_STATS: store, APP_SHORT_NAME: "int-dev" });
    assert.equal(response.status, 204);
    assert.deepEqual(store.points, [
      {
        indexes: [VISIT],
        blobs: ["hand", "int-dev", "DE", "Berlin", "touch", "yes", "bots", "you", "dev · abc1234", "", "", ""],
        doubles: [312, 0, 0],
      },
    ]);
  });

  it("keeps only the known values and clamps the numbers", () => {
    const clean = cleanEvent({
      event: "time",
      visit: VISIT,
      device: "fridge",
      mode: "<b>",
      result: "you",
      build: "x".repeat(80),
      style: "chinese",
      seconds: 10 ** 9,
      hands: -3,
      games: "7",
      email: "someone@example.com",
    });
    assert.deepEqual(clean, {
      event: "time",
      visit: VISIT,
      device: "",
      installed: "",
      mode: "",
      result: "you",
      build: "",
      style: "",
      step: "",
      lesson: "",
      seconds: 86_400,
      hands: 0,
      games: 0,
    });
  });

  it("keeps a course event's step and lesson, and nothing else's", () => {
    const course = cleanEvent({ event: "course", visit: VISIT, style: "western", step: "stop", lesson: "calls" });
    assert.deepEqual([course?.event, course?.step, course?.lesson, course?.style], ["course", "stop", "calls", "western"]);
    assert.equal(cleanEvent({ event: "course", visit: VISIT, step: "cheat", lesson: "<b>" })?.step, "");
    assert.equal(cleanEvent({ event: "course", visit: VISIT, lesson: "<b>" })?.lesson, "");
    assert.equal(cleanEvent({ event: "hand", visit: VISIT, step: "start", lesson: "calls" })?.lesson, "");
  });

  it("keeps a known style", () => {
    const clean = cleanEvent({ event: "hand", visit: VISIT, style: "western" });
    assert.equal(clean?.style, "western");
  });

  it("refuses what is not an event from the app", async () => {
    const store = dataset();
    const env = { PLAY_STATS: store };
    assert.equal((await handleEvent(post({ event: "visit", visit: VISIT }, { method: "GET" }), env)).status, 405);
    assert.equal((await handleEvent(post({ event: "visit", visit: VISIT }, { origin: "" }), env)).status, 403);
    assert.equal((await handleEvent(post({ event: "visit", visit: VISIT }, { origin: "https://evil.example" }), env)).status, 403);
    assert.equal((await handleEvent(post("{"), env)).status, 400);
    assert.equal((await handleEvent(post({ event: "click", visit: VISIT }), env)).status, 400);
    assert.equal((await handleEvent(post({ event: "visit", visit: "not-an-id" }), env)).status, 400);
    assert.equal((await handleEvent(post({ event: "visit", visit: VISIT, pad: "x".repeat(2000) }), env)).status, 413);
    assert.equal(store.points.length, 0);
  });

  it("keeps nothing, quietly, on a site without the dataset or over the rate limit", async () => {
    assert.equal((await handleEvent(post({ event: "visit", visit: VISIT }), {})).status, 204);
    const store = dataset();
    const limited = { PLAY_STATS: store, EVENT_LIMIT: { limit: async () => ({ success: false }) } };
    assert.equal((await handleEvent(post({ event: "visit", visit: VISIT }), limited)).status, 204);
    assert.equal(store.points.length, 0);
  });
});
