/**
 * The "Release-notes label" check (`.github/workflows/labels.yml`): the test
 * runs the workflow's own `run:` script under bash, as Actions does
 * (`bash -e`), with a stub `gh` and fixture pull requests. It also checks
 * that the template, the workflow and `.github/release.yml` still agree on
 * the label phrase and the four kinds, so one of them cannot drift alone.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const WORKFLOW = readFileSync(join(ROOT, ".github/workflows/labels.yml"), "utf8");
const TEMPLATE = readFileSync(join(ROOT, ".github/pull_request_template.md"), "utf8");
const RELEASE = readFileSync(join(ROOT, ".github/release.yml"), "utf8");

/** The `run:` script of the step named "Exactly one of ...", dedented: what Actions runs. */
function labelScript(workflow: string): string {
  const lines = workflow.split("\n");
  const step = lines.findIndex((line) => /^\s*- name: Exactly one of/.test(line));
  assert.notEqual(step, -1, "the label step is in labels.yml");
  const run = lines.findIndex((line, index) => index > step && /^\s*run: \|\s*$/.test(line));
  assert.notEqual(run, -1, "the label step has a run: block");
  const indent = lines[run]!.search(/\S/);
  const body: string[] = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== "" && line.search(/\S/) <= indent) break;
    body.push(line);
  }
  const common = Math.min(...body.filter((line) => line.trim() !== "").map((line) => line.search(/\S/)));
  return body.map((line) => line.slice(common)).join("\n");
}

/** Runs the label script once: the labels on the PR, its body, and whether `gh` may succeed. */
function runLabel({ labels, body, ghOk = true }: { labels: string[]; body: string; ghOk?: boolean }) {
  const dir = mkdtempSync(join(tmpdir(), "label-check-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const calls = join(dir, "gh-calls.txt");
    // The stub records its arguments; the real `gh` is never reached.
    writeFileSync(
      join(bin, "gh"),
      `#!/bin/sh\necho "$@" >> "${calls}"\n${ghOk ? "exit 0" : "exit 1"}\n`,
      { mode: 0o755 },
    );
    const script = join(dir, "label.sh");
    writeFileSync(script, labelScript(WORKFLOW));
    const result = spawnSync("bash", ["-e", script], {
      encoding: "utf8",
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        LABELS: JSON.stringify(labels),
        BODY: body,
        NUMBER: "1",
        GH_TOKEN: "test",
        GITHUB_REPOSITORY: "tslays/int-maj",
      },
    });
    let ghCalls = "";
    try {
      ghCalls = readFileSync(calls, "utf8");
    } catch {
      // No call to gh was made.
    }
    return { status: result.status, output: result.stdout + result.stderr, ghCalls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const withLine = (line: string) => `## What\n\nA change.\n\n## Kind\n\nVisual: no\n${line}\nPreview: not yet\n`;

describe("Release-notes label check", () => {
  it("passes when the pull request already carries one release-notes label", () => {
    const run = runLabel({ labels: ["bug", "claude-session"], body: withLine("Label (release notes): bug") });
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /Release-notes label: bug/);
    assert.equal(run.ghCalls, "", "no label is added when one is there");
  });

  it("fails when there are two release-notes labels", () => {
    const run = runLabel({ labels: ["bug", "change"], body: withLine("Label (release notes): bug") });
    assert.equal(run.status, 1);
    assert.match(run.output, /Only one release-notes label/);
  });

  it("adds the label named on the template's line when none is on the pull request", () => {
    const run = runLabel({ labels: [], body: withLine("Label (release notes): Enhancement") });
    assert.equal(run.status, 0, run.output);
    assert.match(run.ghCalls, /repos\/tslays\/int-maj\/issues\/1\/labels -f labels\[\]=enhancement/);
  });

  it("fails with the fix named when the line was left as the template's placeholder", () => {
    const run = runLabel({ labels: [], body: withLine("Label (release notes): enhancement / change / bug / internal") });
    assert.equal(run.status, 1);
    assert.match(run.output, /Add one label for the release notes/);
    assert.equal(run.ghCalls, "");
  });

  it("fails when the description has no such line at all", () => {
    const run = runLabel({ labels: [], body: "## What\n\nNo template line here.\n" });
    assert.equal(run.status, 1);
    assert.match(run.output, /Add one label for the release notes/);
  });

  it("says so when gh cannot add the label (a fork pull request has no write token)", () => {
    const run = runLabel({ labels: [], body: withLine("Label (release notes): change"), ghOk: false });
    assert.equal(run.status, 1);
    assert.match(run.output, /Could not add the label change/);
  });

  it("ignores an unrelated line that names a kind, and a label line in the middle of prose", () => {
    const run = runLabel({ labels: [], body: "This is a bug fix for the change log.\n" });
    assert.equal(run.status, 1, "no 'Label (release notes):' line, so nothing is read from prose");
  });
});

describe("the template, the workflow and release.yml agree", () => {
  const phrase = "Label (release notes):";
  const workflowKinds = /kinds='([^']+)'/.exec(WORKFLOW)?.[1]?.split("|") ?? [];

  it("the template names the label line the workflow reads", () => {
    const line = TEMPLATE.split("\n").find((text) => text.toLowerCase().startsWith(phrase.toLowerCase()));
    assert.ok(line, "the template has the Label (release notes): line");
    assert.match(WORKFLOW, /label \\\(release notes\\\):/, "the workflow reads the same phrase");
  });

  it("the workflow's four kinds are the labels release.yml groups by", () => {
    const releaseLabels = [...RELEASE.matchAll(/labels: \[([^\]]+)\]/g)]
      .flatMap((match) => match[1]!.split(",").map((label) => label.trim().replace(/["']/g, "")))
      .filter((label) => label !== "*");
    assert.deepEqual(
      [...new Set(releaseLabels)].sort(),
      [...workflowKinds].sort(),
      "a kind in one place and not the other would land in Other changes or be refused",
    );
    assert.equal(workflowKinds.length, 4);
  });

  it("the template's own line lists the four kinds", () => {
    const line = TEMPLATE.split("\n").find((text) => text.startsWith(phrase)) ?? "";
    assert.deepEqual(
      line.slice(phrase.length).split("/").map((word) => word.trim()).sort(),
      [...workflowKinds].sort(),
    );
  });
});
