/**
 * Everything a release needs to know from git, in one short block.
 *
 *   npm run release-prep [-- <version>]
 *   npm run release-prep -- --alpha [singapore|riichi]
 *
 * With no version it counts on in the last tag's stage (alpha.20 -> alpha.21);
 * `-- beta.1`, `-- rc.2` or `-- v0.1.0` (a final) name it, and it must come
 * later: alpha, beta, rc, final only move forward. It fetches `main` and the
 * tags, then prints: the last tester tag and its date, the next tag, the
 * `main` commit to tag, whether this checkout is clean and level with `main`,
 * and every commit since the last tag with its pull request number. The owner
 * types that tag into a GitHub release (docs/WORKFLOW.md). A dev tool: nothing
 * the game runs imports it.
 *
 * `--alpha` is the Singapore alpha on int-dev instead (docs/SG-ALPHA.md),
 * which has no tags: it reads the newest `## sg-alpha.N` and its `Commit:`
 * line from `docs/alpha/RELEASES.md` and prints the next alpha and every
 * commit merged since that commit (before the first alpha: since the last
 * tester tag). `/release` takes the labels, CI and reports from GitHub.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { docsPath, SINGAPORE, trackNamed, trackOf, type AlphaTrack } from "./alpha-tracks.ts";
import { releases } from "./tester-guide.ts";

const ROOT = resolve(import.meta.dirname, "..");

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

/** Release stages in order; a final release has no suffix (`v0.1.0`). */
const STAGES = ["alpha", "beta", "rc", "final"] as const;
type Stage = (typeof STAGES)[number];

export interface Tag {
  base: string;
  stage: Stage;
  /** The count within the stage; 0 for a final. */
  n: number;
}

/** `v0.1.0-beta.2` -> base `0.1.0`, beta, 2; `v0.1.0` -> base `0.1.0`, final. */
export function parseTag(tag: string): Tag {
  const match = /^v?(\d+\.\d+\.\d+)(?:-(alpha|beta|rc)\.(\d+))?$/.exec(tag);
  if (!match) throw new Error(`not a release tag (v0.1.0-alpha.N, -beta.N, -rc.N or v0.1.0): ${tag}`);
  return { base: match[1]!, stage: (match[2] as Stage | undefined) ?? "final", n: Number(match[3] ?? 0) };
}

export function formatTag(t: Tag): string {
  return t.stage === "final" ? `v${t.base}` : `v${t.base}-${t.stage}.${t.n}`;
}

/** What the app calls a version: `beta.2`, or `0.1.0` for a final. */
export function versionLabel(tag: string): string {
  const t = parseTag(tag);
  return t.stage === "final" ? t.base : `${t.stage}.${t.n}`;
}

function order(t: Tag): (number | string)[] {
  return [...t.base.split(".").map(Number), STAGES.indexOf(t.stage), t.n];
}

/** Is `a` a later release than `b`? Base version first, then stage, then count. */
export function isLater(a: Tag, b: Tag): boolean {
  const x = order(a);
  const y = order(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return (x[i] as number) > (y[i] as number);
  return false;
}

/**
 * The tag to release after `last`, from the argument to `npm run release-prep`:
 *   (nothing)    the next count in the same stage: alpha.20 -> alpha.21
 *   beta.1, rc.2 that version of the current base (it must come later)
 *   v0.1.0       a final release (also 0.1.0)
 *   v0.2.0-beta.1 a whole tag, to start a new base version
 * After a final there is no "next", so something must be named.
 */
export function resolveTag(last: string, arg?: string): string {
  const prev = parseTag(last);
  const given = (arg ?? "").trim();
  let next: Tag;
  if (given === "") {
    if (prev.stage === "final") throw new Error(`${last} is a final release: name the next version (v0.1.1, v0.2.0-alpha.1 ...)`);
    next = { ...prev, n: prev.n + 1 };
  } else if (/^(alpha|beta|rc)\.\d+$/.test(given)) {
    const [stage, n] = given.split(".") as [Stage, string];
    next = { base: prev.base, stage, n: Number(n) };
  } else if (/^(alpha|beta|rc)$/.test(given)) {
    throw new Error(`name the count too: ${given}.1, ${given}.2 ...`);
  } else {
    next = parseTag(given);
  }
  if (!isLater(next, prev)) {
    throw new Error(`${formatTag(next)} is not later than ${last}: a release only moves forward (alpha, beta, rc, final)`);
  }
  return formatTag(next);
}

/** `<hash> <subject>` lines -> hash, subject without its `(#N)`, and N. */
export function parseLog(log: string): { hash: string; subject: string; pr: number | null }[] {
  return log
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const space = line.indexOf(" ");
      const hash = line.slice(0, space);
      const full = line.slice(space + 1);
      const pr = /\s*\(#(\d+)\)$/.exec(full);
      return { hash, subject: pr ? full.slice(0, pr.index) : full, pr: pr ? Number(pr[1]) : null };
    });
}

/** The alpha after `last` (`sg-alpha.2` -> `sg-alpha.3`); the first is `<prefix>.1`. */
export function nextAlpha(last: string | null, track: AlphaTrack = SINGAPORE): string {
  if (last === null) return `${track.prefix}.1`;
  const match = new RegExp(`^${track.prefix}\\.(\\d+)$`).exec(last);
  if (!match || trackOf(last) !== track) throw new Error(`not an alpha release (${track.prefix}.N): ${last}`);
  return `${track.prefix}.${Number(match[1]) + 1}`;
}

function commitLines(range: string): string[] {
  const commits = parseLog(git("log", "--format=%h %s", range));
  return [
    `prs        ${commits.flatMap((c) => (c.pr === null ? [] : [`#${c.pr}`])).join(" ") || "none"}`,
    `commits    ${commits.length} in ${range}:`,
    ...commits.map((c) => `  ${c.hash} ${c.pr === null ? "     " : `#${String(c.pr).padEnd(4)}`} ${c.subject}`),
  ];
}

function checkoutLine(): string {
  const dirty = git("status", "--porcelain") !== "";
  const behind = Number(git("rev-list", "--count", "HEAD..origin/main"));
  return `checkout   ${dirty ? "uncommitted changes" : "clean"}, ${behind === 0 ? "level with" : `${behind} behind`} origin/main`;
}

/**
 * Where an alpha's list of merged work starts: the newest alpha's commit, or,
 * before the first alpha, the last tester tag. Tags are looked up only then,
 * because a shallow clone (a cloud session) may not hold them.
 */
export function alphaSince(lastCommit: string | null, lastTag: () => string): { since: string; tag: string | null } {
  if (lastCommit !== null) return { since: lastCommit, tag: null };
  const tag = lastTag();
  return { since: tag, tag };
}

function alpha(track: AlphaTrack): void {
  const text = readFileSync(docsPath(track, "RELEASES.md"), "utf8");
  const last = releases(text, track)[0] ?? null;
  if (last !== null && last.commit === null) throw new Error(`${last.name} in ${track.docs}/RELEASES.md has no Commit: line`);
  const { since, tag } = alphaSince(last?.commit ?? null, () =>
    git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*.[0-9]*.[0-9]*", "origin/main"),
  );
  const lines = [
    last === null
      ? `last alpha none yet (since the last tester tag ${tag}, ${git("log", "-1", "--format=%cs", tag!)})`
      : `last alpha ${last.title}, covering ${last.commit}`,
    `next alpha ${nextAlpha(last?.name ?? null, track)}`,
    `covers     origin/main ${git("rev-parse", "--short", "origin/main")} (the Commit: line of the new section)`,
    checkoutLine(),
    ...commitLines(`${since}..origin/main`),
  ];
  console.log(lines.join("\n"));
}

function main(): void {
  const arg = process.argv[2];
  try {
    git("fetch", "--quiet", "--tags", "origin", "main");
  } catch {
    console.log("warning: git fetch failed; using what this clone already has");
  }
  if (arg === "--alpha") {
    // `--alpha` is Singapore's (as it was); `--alpha riichi` is another style's.
    alpha(trackNamed(process.argv[3] ?? "singapore"));
    return;
  }
  const last = git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*.[0-9]*.[0-9]*", "origin/main");
  const next = resolveTag(last, arg);
  const head = git("rev-parse", "--short", "origin/main");
  const dirty = git("status", "--porcelain") !== "";
  const behind = Number(git("rev-list", "--count", "HEAD..origin/main"));
  const commits = parseLog(git("log", "--format=%h %s", `${last}..origin/main`));
  const lines = [
    `last tag   ${last} (${git("log", "-1", "--format=%cs", last)})`,
    `next tag   ${next}`,
    `to tag     origin/main ${head}`,
    `checkout   ${dirty ? "uncommitted changes" : "clean"}, ${behind === 0 ? "level with" : `${behind} behind`} origin/main`,
    `prs        ${commits.flatMap((c) => (c.pr === null ? [] : [`#${c.pr}`])).join(" ") || "none"}`,
    `commits    ${commits.length} since ${last}:`,
    ...commits.map((c) => `  ${c.hash} ${c.pr === null ? "     " : `#${String(c.pr).padEnd(4)}`} ${c.subject}`),
  ];
  console.log(lines.join("\n"));
}

if (import.meta.main) main();
