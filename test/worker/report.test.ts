/**
 * The report endpoint: a report posted by the app becomes one GitHub issue
 * that still replays, and nothing else gets through.
 */

// Registers the styles: this module runs the turn engine directly.
import "../../src/core/styles/index.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chooseAction } from "../../src/core/styles/western/game/bot.ts";
import { viewFor } from "../../src/core/kernel/game/view.ts";
import { buildReport, parseReport, replayReport } from "../../src/table/report.ts";
import { GameStore } from "../../src/table/session.ts";
import { PACKED_BEGIN, packReport, unpackReport } from "../../src/worker/pack.ts";
import { MAX_PHOTO, MAX_PHOTOS } from "../../src/worker/photo.ts";
import { handlePhotoRead } from "../../src/worker/photo-read.ts";
import { MAX_REPORT, fileQueuedReports, handleReport, issueFor, type ReportEnv } from "../../src/worker/report.ts";

const INFO = { version: "0.1.0-alpha.4", build: "abc1234", userAgent: "TestAgent/1.0 (iPhone)" };
const ENV: ReportEnv = { REPORT_GITHUB_TOKEN: "token-1", REPORT_REPO: "owner/repo" };
const URL_ = "https://int.example/api/report";

/* One hand played out by the bots, reported with different notes. */
const store = new GameStore();
const id = store.create("worker-1").session.id;
for (;;) {
  const state = store.state(id)!;
  if (state.phase === "finished") break;
  const view = viewFor(state, "E");
  const moved = view.legalActions.length > 0 ? store.move(id, chooseAction(view, "E")!) : store.step(id);
  assert.ok(!("error" in moved));
}

function playedReport(note?: string): { text: string } {
  return { text: buildReport(store.get(id)!, { ...INFO, note }) };
}

function post(report: unknown, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { origin: "https://int.example", "content-type": "application/json", ...headers },
    body: JSON.stringify({ report }),
  });
}

/** A stand-in for GitHub that records what it was sent. */
function github(statuses: readonly number[] = [201]) {
  const calls: { url: string; init: RequestInit; body: { title: string; body: string; labels: string[] } }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, init, body: JSON.parse(init.body as string) });
    const status = statuses[calls.length - 1] ?? 201;
    return new Response(JSON.stringify(status === 201 ? { number: 42 } : { message: "no" }), { status });
  }) as unknown as typeof fetch;
  return { calls, send };
}

describe("report endpoint", () => {
  it("files a report as an issue that replays", async () => {
    const { text } = playedReport("the bot skipped me");
    const hub = github();
    const response = await handleReport(post(text), ENV, hub.send);
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { ok: true, number: 42 });

    assert.equal(hub.calls.length, 1);
    const call = hub.calls[0]!;
    assert.equal(call.url, "https://api.github.com/repos/owner/repo/issues");
    assert.equal((call.init.headers as Record<string, string>).authorization, "Bearer token-1");
    assert.equal(call.body.title, "Report: the bot skipped me [0.1.0-alpha.4 abc1234]");
    assert.deepEqual(call.body.labels, ["report"]);

    const parsed = parseReport(call.body.body);
    assert.ok(!("error" in parsed));
    assert.deepEqual(replayReport(parsed).state, store.get(id)!.state);
  });

  it("keeps a note from mentioning anyone or leaving its code block", async () => {
    const { text } = playedReport("hi @someone ``` # big");
    const issue = await issueFor(text);
    assert.equal(issue.body.split("```").length, 3, "one opening and one closing fence");
    const inside = issue.body.split("```")[1]!;
    assert.match(inside, /Note: hi @someone ''' # big/);
  });

  it("packs a game too long for an issue, and it still replays", async () => {
    const { text } = playedReport();
    const issue = await issueFor(text, 1000);
    assert.ok(issue.body.length < text.length / 2, "packed, a long game fits an issue");
    assert.ok(issue.body.includes(PACKED_BEGIN));
    const parsed = parseReport(await unpackReport(issue.body));
    assert.ok(!("error" in parsed));
    assert.deepEqual(replayReport(parsed).state, store.get(id)!.state);
  });

  it("packs and unpacks to the same replay, and leaves other text alone", async () => {
    const { text } = playedReport();
    assert.deepEqual(parseReport(await unpackReport(await packReport(text))), parseReport(text));
    assert.equal(await unpackReport(text), text);
    assert.equal(await packReport("no replay here"), "no replay here");
  });

  it("files it without the label when the token may not label", async () => {
    const { text } = playedReport();
    const hub = github([422, 201]);
    const response = await handleReport(post(text), ENV, hub.send);
    assert.equal(response.status, 201);
    assert.deepEqual(hub.calls.map((call) => call.body.labels), [["report"], []]);
  });

  it("answers 502 when GitHub refuses or cannot be reached", async () => {
    const { text } = playedReport();
    assert.equal((await handleReport(post(text), ENV, github([401]).send)).status, 502);
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    assert.equal((await handleReport(post(text), ENV, down)).status, 502);
  });

  it("refuses everything that is not the app's report", async () => {
    const { text } = playedReport();
    const hub = github();
    const status = async (request: Request, env: ReportEnv = ENV) => (await handleReport(request, env, hub.send)).status;

    assert.equal(await status(new Request(URL_, { headers: { origin: "https://int.example" } })), 405);
    assert.equal(await status(post(text, { origin: "https://elsewhere.example" })), 403);
    assert.equal(await status(new Request(URL_, { method: "POST", body: JSON.stringify({ report: text }) })), 403);
    assert.equal(await status(post(text), { REPORT_REPO: "owner/repo" }), 503);
    assert.equal(await status(new Request(URL_, { method: "POST", headers: { origin: "https://int.example" }, body: "{" })), 400);
    assert.equal(await status(post(42)), 400);
    assert.equal(await status(post("please open an issue")), 400);
    assert.equal(await status(post("int-maj problem report\nno replay")), 400);
    assert.equal(await status(post(`prefix ${text}`)), 400);
    assert.equal(await status(post(text + " ".repeat(MAX_REPORT))), 413);
    assert.equal(hub.calls.length, 0, "nothing reached GitHub");
  });

  it("stops an address that sends too many", async () => {
    const { text } = playedReport();
    const hub = github();
    const keys: string[] = [];
    const env: ReportEnv = {
      ...ENV,
      REPORT_LIMIT: {
        limit: async ({ key }) => {
          keys.push(key);
          return { success: keys.length <= 1 };
        },
      },
    };
    const from = { "cf-connecting-ip": "203.0.113.9" };
    assert.equal((await handleReport(post(text, from), env, hub.send)).status, 201);
    assert.equal((await handleReport(post(text, from), env, hub.send)).status, 429);
    assert.deepEqual(keys, ["203.0.113.9", "203.0.113.9"]);
    assert.equal(hub.calls.length, 1);
  });
});

/* Up to three photos, kept in the private store. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A stand-in for the R2 bucket: what it was given, and what was removed. `failAfter` puts succeed, then fail. */
function photoStore(failAfter = Infinity) {
  const puts = new Map<string, Uint8Array>();
  const deletes: string[] = [];
  const store = {
    async put(key: string, bytes: Uint8Array<ArrayBuffer>) {
      if (puts.size >= failAfter) throw new Error("the bucket is full");
      puts.set(key, bytes);
      return undefined;
    },
    async delete(key: string) {
      deletes.push(key);
      return undefined;
    },
    async get() {
      return null;
    },
    async list() {
      return { objects: [] };
    },
  };
  return { store, puts, deletes };
}

/** A photo's bytes, starting with the JPEG marker, as the app sends them: base64. */
function jpegBase64(size = 64): string {
  const bytes = Buffer.alloc(size);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return bytes.toString("base64");
}

function postWith(body: Record<string, unknown>): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { origin: "https://int.example", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("report photos", () => {
  it("keeps one photo under a random key, and the issue names only that key", async () => {
    const { text } = playedReport("the table looked wrong");
    const hub = github();
    const photos = photoStore();
    const env = { ...ENV, REPORT_PHOTOS: photos.store };
    const response = await handleReport(postWith({ report: text, photos: [jpegBase64()] }), env, hub.send);

    assert.equal(response.status, 201);
    assert.equal(photos.puts.size, 1);
    const [key, bytes] = [...photos.puts.entries()][0]!;
    assert.match(key, UUID);
    assert.deepEqual([...bytes.slice(0, 3)], [0xff, 0xd8, 0xff]);
    const body = hub.calls[0]!.body.body;
    assert.ok(body.includes(`\`${key}\``), "the issue names the photo's key");
    assert.ok(!body.includes("data:image"), "the photo itself is not in the issue");
    assert.deepEqual(photos.deletes, []);
  });

  it("keeps all three photos under their own keys, and the issue names each one in order", async () => {
    const { text } = playedReport("three shots");
    const hub = github();
    const photos = photoStore();
    const response = await handleReport(
      postWith({ report: text, photos: [jpegBase64(64), jpegBase64(65), jpegBase64(66)] }),
      { ...ENV, REPORT_PHOTOS: photos.store },
      hub.send,
    );

    assert.equal(response.status, 201);
    assert.equal(MAX_PHOTOS, 3);
    assert.equal(photos.puts.size, 3);
    const keys = [...photos.puts.keys()];
    for (const key of keys) assert.match(key, UUID);
    assert.equal(new Set(keys).size, 3);
    const body = hub.calls[0]!.body.body;
    const lines = keys.map((key, index) => `Photo ${index + 1} of 3, in the private store (not public): \`${key}\``);
    for (const line of lines) assert.ok(body.includes(line), `the issue names ${line}`);
    assert.ok(body.indexOf(lines[0]!) < body.indexOf(lines[2]!), "the photos are listed in the order sent");
    assert.deepEqual(photos.deletes, []);
  });

  it("files a report without photos as before, with no photo line", async () => {
    const { text } = playedReport("no picture");
    const hub = github();
    const photos = photoStore();
    const response = await handleReport(post(text), { ...ENV, REPORT_PHOTOS: photos.store }, hub.send);
    assert.equal(response.status, 201);
    assert.equal(photos.puts.size, 0);
    assert.ok(!hub.calls[0]!.body.body.includes("private store"));
  });

  it("treats an empty list of photos as no photos", async () => {
    const { text } = playedReport("no picture");
    const hub = github();
    const photos = photoStore();
    const response = await handleReport(postWith({ report: text, photos: [] }), { ...ENV, REPORT_PHOTOS: photos.store }, hub.send);
    assert.equal(response.status, 201);
    assert.equal(photos.puts.size, 0);
  });

  it("refuses more than three photos, filing and keeping nothing", async () => {
    const { text } = playedReport();
    const hub = github();
    const photos = photoStore();
    const four = [jpegBase64(), jpegBase64(), jpegBase64(), jpegBase64()];
    const response = await handleReport(postWith({ report: text, photos: four }), { ...ENV, REPORT_PHOTOS: photos.store }, hub.send);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "a report takes at most 3 photos" });
    assert.equal(hub.calls.length, 0);
    assert.equal(photos.puts.size, 0);
  });

  it("refuses photos that are not a list", async () => {
    const { text } = playedReport();
    const hub = github();
    const photos = photoStore();
    const response = await handleReport(postWith({ report: text, photos: jpegBase64() }), { ...ENV, REPORT_PHOTOS: photos.store }, hub.send);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "the photos are not a list" });
    assert.equal(hub.calls.length, 0);
  });

  it("refuses the whole report when one photo is not a JPEG, keeping none of them", async () => {
    const { text } = playedReport();
    const hub = github();
    const photos = photoStore();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]).toString("base64");
    const response = await handleReport(
      postWith({ report: text, photos: [jpegBase64(), png, jpegBase64()] }),
      { ...ENV, REPORT_PHOTOS: photos.store },
      hub.send,
    );
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "the photo is not a JPEG" });
    assert.equal(hub.calls.length, 0);
    assert.equal(photos.puts.size, 0);
  });

  it("refuses a photo over the size cap", async () => {
    const { text } = playedReport();
    const hub = github();
    const photos = photoStore();
    const response = await handleReport(
      postWith({ report: text, photos: [jpegBase64(MAX_PHOTO + 1)] }),
      { ...ENV, REPORT_PHOTOS: photos.store },
      hub.send,
    );
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "the photo is too large" });
    assert.equal(hub.calls.length, 0);
  });

  it("refuses a photo that is not text", async () => {
    const { text } = playedReport();
    const hub = github();
    const response = await handleReport(postWith({ report: text, photos: [42] }), { ...ENV, REPORT_PHOTOS: photoStore().store }, hub.send);
    assert.equal(response.status, 400);
    assert.equal(hub.calls.length, 0);
  });

  it("says photos are not set up, and files nothing, when no store is bound", async () => {
    const { text } = playedReport();
    const hub = github();
    const response = await handleReport(postWith({ report: text, photos: [jpegBase64()] }), ENV, hub.send);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "photos are not set up on this site" });
    assert.equal(hub.calls.length, 0);
  });

  it("keeps nothing and files nothing when the first photo cannot be stored", async () => {
    const { text } = playedReport();
    const hub = github();
    const photos = photoStore(0);
    const response = await handleReport(postWith({ report: text, photos: [jpegBase64(), jpegBase64()] }), { ...ENV, REPORT_PHOTOS: photos.store }, hub.send);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "the photo could not be stored" });
    assert.equal(hub.calls.length, 0);
    assert.equal(photos.puts.size, 0);
  });

  it("removes the photos already stored when a later one cannot be stored", async () => {
    const { text } = playedReport();
    const hub = github();
    const photos = photoStore(2);
    const response = await handleReport(
      postWith({ report: text, photos: [jpegBase64(), jpegBase64(), jpegBase64()] }),
      { ...ENV, REPORT_PHOTOS: photos.store },
      hub.send,
    );
    assert.equal(response.status, 502);
    assert.equal(hub.calls.length, 0);
    assert.equal(photos.puts.size, 2);
    assert.deepEqual(photos.deletes.sort(), [...photos.puts.keys()].sort());
  });

  it("removes every stored photo when GitHub refuses the report", async () => {
    const { text } = playedReport();
    const hub = github([500]);
    const photos = photoStore();
    const response = await handleReport(
      postWith({ report: text, photos: [jpegBase64(), jpegBase64(), jpegBase64()] }),
      { ...ENV, REPORT_PHOTOS: photos.store },
      hub.send,
    );
    assert.equal(response.status, 502);
    assert.equal(photos.puts.size, 3);
    assert.deepEqual(photos.deletes.sort(), [...photos.puts.keys()].sort());
  });
});

/* A report GitHub cannot take waits in the site's queue and is filed later. */

/** A stand-in for the R2 bucket that keeps what it is given and gives it back. `failPuts` refuses every put. */
function memoryStore(failPuts = false) {
  const objects = new Map<string, Uint8Array<ArrayBuffer>>();
  const deletes: string[] = [];
  const store = {
    async put(key: string, bytes: Uint8Array<ArrayBuffer>) {
      if (failPuts) throw new Error("the bucket is full");
      objects.set(key, bytes);
      return undefined;
    },
    async delete(key: string) {
      deletes.push(key);
      objects.delete(key);
      return undefined;
    },
    async get(key: string) {
      const bytes = objects.get(key);
      return bytes === undefined ? null : { body: new Response(bytes).body!, httpMetadata: { contentType: "application/json" } };
    },
    async list({ prefix, limit = 1000 }: { prefix: string; limit?: number }) {
      return { objects: [...objects.keys()].filter((key) => key.startsWith(prefix)).slice(0, limit).map((key) => ({ key })) };
    },
  };
  const queued = (site: string) => [...objects.keys()].filter((key) => key.startsWith(`pending/${site}/`));
  return { store, objects, deletes, queued };
}

const DOWN = (async () => {
  throw new Error("offline");
}) as unknown as typeof fetch;

describe("report queue", () => {
  it("keeps a report GitHub refuses, with its photos, and tells the app it was received", async () => {
    const { text } = playedReport("kept for later");
    const bucket = memoryStore();
    const env: ReportEnv = { ...ENV, REPORT_PHOTOS: bucket.store, REPORT_QUEUE: "int-dev" };
    const response = await handleReport(postWith({ report: text, photos: [jpegBase64(), jpegBase64()] }), env, github([401]).send);
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { ok: true, number: null, queued: true });
    assert.deepEqual(bucket.deletes, [], "no photo is thrown away");
    assert.equal(bucket.queued("int-dev").length, 1);
    assert.match(bucket.queued("int-dev")[0]!, /^pending\/int-dev\/\d{4}-\d\d-\d\dT[\d:.]+Z-[0-9a-f-]{36}\.json$/);
    assert.equal(bucket.objects.size, 3, "two photos and the queued report");
  });

  it("files a queued report later as the issue it would have been, saying when it was sent", async () => {
    const { text } = playedReport("kept for later");
    const bucket = memoryStore();
    const env: ReportEnv = { ...ENV, REPORT_PHOTOS: bucket.store, REPORT_QUEUE: "int-dev" };
    await handleReport(postWith({ report: text, photos: [jpegBase64()] }), env, DOWN);
    const [photoKey] = [...bucket.objects.keys()].filter((key) => !key.startsWith("pending/"));

    const hub = github();
    assert.deepEqual(await fileQueuedReports(env, hub.send), { filed: 1, left: 0 });
    assert.equal(hub.calls.length, 1);
    const issue = hub.calls[0]!.body;
    assert.equal(issue.title, "Report: kept for later [0.1.0-alpha.4 abc1234]");
    assert.deepEqual(issue.labels, ["report"]);
    assert.match(issue.body, /^Sent on \d{4}-\d\d-\d\d \d\d:\d\d UTC and kept by the site/m);
    assert.ok(issue.body.includes(`Photo 1 of 1, in the private store (not public): \`${photoKey}\``));
    const parsed = parseReport(issue.body);
    assert.ok(!("error" in parsed));
    assert.deepEqual(replayReport(parsed).state, store.get(id)!.state);
    assert.deepEqual(bucket.queued("int-dev"), [], "filed reports leave the queue");
    assert.ok(bucket.objects.has(photoKey!), "the photo stays for the issue");
    assert.deepEqual(await fileQueuedReports(env, hub.send), { filed: 0, left: 0 });
  });

  it("queues a report when the site has no GitHub token at all", async () => {
    const { text } = playedReport();
    const bucket = memoryStore();
    const hub = github();
    const env: ReportEnv = { REPORT_REPO: "owner/repo", REPORT_PHOTOS: bucket.store, REPORT_QUEUE: "int" };
    const response = await handleReport(post(text), env, hub.send);
    assert.equal(response.status, 202);
    assert.equal(hub.calls.length, 0);
    assert.equal(bucket.queued("int").length, 1);
    assert.deepEqual(await fileQueuedReports(env, hub.send), { filed: 0, left: 0 }, "nothing to file with until the token is back");
    assert.equal(bucket.queued("int").length, 1);
  });

  it("files the oldest first and stops at the first one GitHub refuses", async () => {
    const bucket = memoryStore();
    const env: ReportEnv = { ...ENV, REPORT_PHOTOS: bucket.store, REPORT_QUEUE: "int" };
    // One minute apart: the queue is ordered by the time each was sent.
    let minute = 0;
    const clock = () => new Date(Date.UTC(2026, 10, 28, 14, minute++));
    for (const note of ["first", "second", "third"]) await handleReport(post(playedReport(note).text), env, DOWN, clock);
    const hub = github([201, 401]);
    assert.deepEqual(await fileQueuedReports(env, hub.send), { filed: 1, left: 2 });
    assert.equal(hub.calls.length, 2, "no third try once GitHub refused");
    assert.match(hub.calls[0]!.body.title, /^Report: first /);
    assert.equal(bucket.queued("int").length, 2);
    const later = github();
    assert.deepEqual(await fileQueuedReports(env, later.send), { filed: 2, left: 0 });
    assert.deepEqual(later.calls.map((call) => call.body.title.split(" ")[1]), ["second", "third"]);
  });

  it("keeps each site's queue to itself, so two sites never file one report twice", async () => {
    const bucket = memoryStore();
    const dev: ReportEnv = { ...ENV, REPORT_PHOTOS: bucket.store, REPORT_QUEUE: "int-dev" };
    await handleReport(post(playedReport().text), dev, DOWN);
    const hub = github();
    assert.deepEqual(await fileQueuedReports({ ...dev, REPORT_QUEUE: "int" }, hub.send), { filed: 0, left: 0 });
    assert.equal(hub.calls.length, 0);
    assert.deepEqual(await fileQueuedReports(dev, hub.send), { filed: 1, left: 0 });
  });

  it("skips an entry it cannot read, without blocking the reports after it", async () => {
    const bucket = memoryStore();
    const env: ReportEnv = { ...ENV, REPORT_PHOTOS: bucket.store, REPORT_QUEUE: "int" };
    bucket.objects.set("pending/int/0000-broken.json", new TextEncoder().encode("{"));
    await handleReport(post(playedReport().text), env, DOWN);
    const hub = github();
    assert.deepEqual(await fileQueuedReports(env, hub.send), { filed: 1, left: 1 });
    assert.deepEqual(bucket.queued("int"), ["pending/int/0000-broken.json"]);
  });

  it("answers 502 and keeps no photo when the report cannot be kept either", async () => {
    const { text } = playedReport();
    const bucket = memoryStore();
    const env: ReportEnv = { ...ENV, REPORT_PHOTOS: bucket.store, REPORT_QUEUE: "int" };
    // Photos go in first; only the queued report fails.
    let puts = 0;
    const flaky = { ...bucket.store, put: async (key: string, bytes: Uint8Array<ArrayBuffer>) => {
      if (++puts > 1) throw new Error("the bucket is full");
      return bucket.store.put(key, bytes);
    } };
    const response = await handleReport(postWith({ report: text, photos: [jpegBase64()] }), { ...env, REPORT_PHOTOS: flaky }, DOWN);
    assert.equal(response.status, 502);
    assert.equal(bucket.objects.size, 0, "the photo is removed again");
  });

  it("queues nothing on a site without a queue name, or with one that is not a plain name", async () => {
    const { text } = playedReport();
    for (const queue of [undefined, "", "../int", "INT"]) {
      const bucket = memoryStore();
      const env: ReportEnv = { ...ENV, REPORT_PHOTOS: bucket.store, REPORT_QUEUE: queue };
      assert.equal((await handleReport(post(text), env, DOWN)).status, 502);
      assert.equal(bucket.objects.size, 0);
    }
  });

  it("never serves a queued report through the photo route", async () => {
    const bucket = memoryStore();
    const env: ReportEnv = { ...ENV, REPORT_PHOTOS: bucket.store, REPORT_QUEUE: "int" };
    await handleReport(post(playedReport().text), env, DOWN);
    const [key] = bucket.queued("int");
    const read = await handlePhotoRead(
      new Request(`https://int.example/api/report-photo/${key}`, { headers: { authorization: "Bearer photo-token" } }),
      { REPORT_PHOTO_TOKEN: "photo-token", REPORT_PHOTOS: bucket.store },
    );
    assert.equal(read.status, 404);
  });
});
