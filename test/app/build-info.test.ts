/** The built page carries its version (the release tag's, else the development one) and a build id. */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import { alphaRelease, build, buildVersion, newestAlpha } from "../../scripts/build.ts";

/** Run `task` with these environment variables set (or removed, for undefined), then put them back. */
async function withEnv<T>(values: Record<string, string | undefined>, task: () => Promise<T>): Promise<T> {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  const set = (entries: Record<string, string | undefined>) => {
    for (const [key, value] of Object.entries(entries)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  set(values);
  try {
    return await task();
  } finally {
    set(saved);
  }
}

/** A build on a branch: CI itself may be running these tests on a tag. */
const BRANCH = { GITHUB_REF_TYPE: "branch", GITHUB_REF_NAME: "main" };

describe("build info", () => {
  const dirs: string[] = [];
  after(async () => {
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  });
  const outDir = async () => {
    const out = await mkdtemp(join(tmpdir(), "int-maj-build-"));
    dirs.push(out);
    return out;
  };

  it("exports the version, stage and id, and the page shows the label", async () => {
    const out = await outDir();
    const result = await withEnv({ ...BRANCH, GITHUB_SHA: "abcdef0123456789" }, () => build(out));
    assert.equal(result.buildId, "abcdef0");
    const pkg = JSON.parse(await readFile(join(process.cwd(), "package.json"), "utf8")) as { version: string };
    // Not a tag build, so the version is the newest alpha's, or package.json's development version before it.
    assert.equal(pkg.version, "0.1.0-dev");
    const version = buildVersion(BRANCH, pkg.version, await alphaRelease());
    const stage = version.split("-").slice(1).join("-");
    const info = (await import(pathToFileURL(join(out, "src", "build-info.js")).href)) as {
      BUILD: { version: string; stage: string; id: string };
      BUILD_LABEL: string;
    };
    assert.deepEqual({ ...info.BUILD }, { version, stage, id: "abcdef0" });
    assert.equal(info.BUILD_LABEL, `${stage} \u00b7 abcdef0`);
    const html = await readFile(join(out, "index.html"), "utf8");
    assert.match(html, /id="build-label"/);
    assert.match(html, /src\/build-info\.js/);
    assert.match(await readFile(join(out, "sw.js"), "utf8"), /src\/build-info\.js/);
  });

  it("takes a release build's version from its tag, never from package.json", () => {
    const tag = { GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "v0.1.0-alpha.3" };
    assert.equal(buildVersion(tag, "0.1.0-dev"), "0.1.0-alpha.3");
    assert.equal(buildVersion(BRANCH, "0.1.0-dev"), "0.1.0-dev");
    assert.equal(buildVersion({ GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "nightly" }, "0.1.0-dev"), "0.1.0-dev");
    assert.equal(buildVersion({}, "0.1.0-dev"), "0.1.0-dev");
  });

  it("labels an int-dev build with the newest Singapore alpha, and a + once more has merged", () => {
    assert.equal(buildVersion(BRANCH, "0.1.0-dev", { name: "sg-alpha.3", later: false }), "0.1.0-sg-alpha.3");
    assert.equal(buildVersion(BRANCH, "0.1.0-dev", { name: "sg-alpha.3", later: true }), "0.1.0-sg-alpha.3+");
    // The tester site's tag always wins.
    const tag = { GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "v0.1.0-beta.7" };
    assert.equal(buildVersion(tag, "0.1.0-dev", { name: "sg-alpha.3", later: true }), "0.1.0-beta.7");
  });

  it("reads the newest alpha from the first release heading", () => {
    assert.equal(newestAlpha("# Releases\n\n## sg-alpha.2 (29 November 2026)\n\n## sg-alpha.1 (26 November 2026)\n"), "sg-alpha.2");
    assert.equal(newestAlpha("# Releases\n\nNo release yet.\n"), null);
    assert.equal(newestAlpha("## riichi-alpha.3 (1 January 2027)\n", "riichi-alpha"), "riichi-alpha.3");
    assert.equal(newestAlpha("## riichi-alpha.3 (1 January 2027)\n"), null, "a track reads only its own releases");
  });

  it("tells from git whether commits came after the release's section", async () => {
    const repo = await outDir();
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], {
        cwd: repo,
        stdio: "ignore",
      });
    git("init", "-q");
    await mkdir(join(repo, "docs", "alpha"), { recursive: true });
    await writeFile(join(repo, "docs", "alpha", "RELEASES.md"), "# Releases\n");
    git("add", ".");
    git("commit", "-qm", "start");
    assert.equal(await alphaRelease(repo), null);
    await writeFile(join(repo, "docs", "alpha", "RELEASES.md"), "# Releases\n\n## sg-alpha.1 (26 November 2026)\n");
    git("commit", "-qam", "Release notes: sg-alpha.1");
    assert.deepEqual(await alphaRelease(repo), { name: "sg-alpha.1", later: false });
    await writeFile(join(repo, "other.txt"), "a fix\n");
    git("add", ".");
    git("commit", "-qm", "A fix");
    assert.deepEqual(await alphaRelease(repo), { name: "sg-alpha.1", later: true });
    // The running alpha (Riichi) wins the label once it has a release of its own.
    await mkdir(join(repo, "docs", "alpha", "riichi"), { recursive: true });
    await writeFile(join(repo, "docs", "alpha", "riichi", "RELEASES.md"), "# Releases\n\n## riichi-alpha.1 (5 December 2026)\n");
    git("add", ".");
    git("commit", "-qm", "Release notes: riichi-alpha.1");
    assert.deepEqual(await alphaRelease(repo), { name: "riichi-alpha.1", later: false });
  });

  it("stamps the tag's version into a release build", async () => {
    const out = await outDir();
    await withEnv({ GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "v0.1.0-alpha.3" }, () => build(out));
    const text = await readFile(join(out, "src", "build-info.js"), "utf8");
    assert.match(text, /"version":"0\.1\.0-alpha\.3","stage":"alpha\.3"/);
  });

  it("falls back to the content hash without GITHUB_SHA", async () => {
    const out = await outDir();
    const result = await withEnv({ GITHUB_SHA: undefined }, () => build(out));
    assert.equal(result.buildId, result.version.slice(0, 7));
  });
});
