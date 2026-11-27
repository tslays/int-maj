/**
 * The page's error log for problem reports (`app/src/diagnostics.ts`): it
 * keeps the latest few errors, each on one bounded line with when it came
 * and where, and it hears what the page does not catch.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { createErrorLog, watchErrors, MAX_CAUGHT } = await import("../../app/src/diagnostics.ts");

describe("the error log", () => {
  it("keeps the latest entries only, oldest first, with the seconds since the page opened", () => {
    let clock = 1000;
    const log = createErrorLog(() => clock, 0);
    for (let index = 0; index < MAX_CAUGHT + 3; index++) {
      clock += 1000;
      log.note("error", `failure ${index}`);
    }
    const entries = log.entries();
    assert.equal(entries.length, MAX_CAUGHT);
    assert.equal(entries[0], "error at 5s: failure 3");
    assert.equal(entries.at(-1), `error at ${MAX_CAUGHT + 4}s: failure ${MAX_CAUGHT + 2}`);
  });

  it("names where an Error was thrown, on one bounded line", () => {
    const log = createErrorLog(() => 0, 0);
    const error = new Error("boom\nsecond line");
    error.stack = "Error: boom\n    at play (https://int.example/app/main.js:12:34)\n    at other (x.js:1:2)";
    log.note("request /api/move", error);
    log.note("error", "x".repeat(500));
    const [first, second] = log.entries();
    assert.equal(first, "request /api/move at 0s: boom second line (at play (https://int.example/app/main.js:12:34))");
    assert.ok(second!.length <= 200 && !second!.includes("\n"));
  });

  it("hears uncaught errors and unhandled rejections", () => {
    const listeners = new Map<string, (event: unknown) => void>();
    const target = { addEventListener: (type: string, listener: (event: unknown) => void) => void listeners.set(type, listener) };
    const log = createErrorLog(() => 0, 0);
    watchErrors(target as never, log);
    listeners.get("error")!({ error: new Error("thrown"), message: "thrown" });
    listeners.get("error")!({ error: null, message: "", target: { tagName: "IMG" } });
    listeners.get("unhandledrejection")!({ reason: "lost" });
    assert.deepEqual(
      log.entries().map((entry) => entry.replace(/ \(at .*\)$/, "")),
      ["error at 0s: thrown", "error at 0s: a resource (img) failed to load", "unhandled at 0s: lost"],
    );
  });
});
