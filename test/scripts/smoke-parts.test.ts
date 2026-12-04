/**
 * The smoke test's parts (`scripts/smoke.ts --list`), which the `Changes` job
 * of `.github/workflows/test.yml` turns into the smoke matrix: the list must
 * parse, name every part once, give every style its boards and its games,
 * and the workflow must read it rather than list parts by hand.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { PLAYABLE_STYLES } from "../../src/core/kernel/style.ts";
import { SCENARIO_NAMES, SCENARIOS } from "../../src/table/scenarios.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

function listParts(): string[] {
  const run = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", join(ROOT, "scripts/smoke.ts"), "--list"], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout) as string[];
}

describe("smoke parts", () => {
  const parts = listParts();

  it("are a list of distinct plain names", () => {
    assert.ok(parts.length > 0);
    assert.equal(new Set(parts).size, parts.length, "no part twice");
    for (const part of parts) assert.match(part, /^[a-z0-9]+(-[a-z0-9]+)*$/, part);
  });

  it("give every style its games, and its boards when it has any", () => {
    for (const style of PLAYABLE_STYLES) {
      assert.ok(parts.some((part) => part.startsWith(`play-${style}-`)), `play-${style}-*`);
      const boards = SCENARIO_NAMES.some((name) => (SCENARIOS[name].style ?? "western") === style);
      assert.equal(parts.some((part) => part === `boards-${style}` || part.startsWith(`boards-${style}-`)), boards, `boards-${style}`);
    }
  });

  it("run alone when named, even when the name starts others", () => {
    // `--part course-western` once also ran `course-western-advanced-*` too.
    for (const part of parts) {
      const others = parts.filter((other) => other !== part && other.startsWith(`${part}-`));
      if (others.length === 0) continue;
      const run = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", join(ROOT, "scripts/smoke.ts"), "--part", part, "--dry-run"], { encoding: "utf8" });
      assert.equal(run.status, 0, run.stderr);
      assert.deepEqual(JSON.parse(run.stdout), [part], `--part ${part} runs only ${part}, not ${others.join(", ")}`);
    }
  });

  it("are what the workflow's smoke matrix runs", () => {
    const workflow = readFileSync(join(ROOT, ".github/workflows/test.yml"), "utf8");
    assert.match(workflow, /part: \$\{\{ fromJSON\(needs\.changes\.outputs\.parts\) \}\}/);
    assert.match(workflow, /scripts\/smoke\.ts --list/);
  });
});
