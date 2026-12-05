/**
 * Riichi speaks Japanese: a player at the Riichi table never reads the Chinese
 * names of the calls (Chow, Pung, Kong, Pong, Zimo) or the Western "Mah Jong"
 * for a win; they are Chii, Pon, Kan, Tsumo and Ron. This reads the words
 * written for Riichi players (string literals of the Riichi-only source files,
 * the Riichi parts of the shared guide and tips, the tester page and guide) and
 * fails on any of the Chinese terms. Whole-string internal ids (`"chow"`,
 * `"pung"`, `"kong"`: the engine's meld kinds) are data and stay.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const ROOT = new URL("../../", import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, ROOT), "utf8");

/** Riichi-only source files: every string in them is for Riichi players (or internal). */
const RIICHI_FILES = [
  "src/core/styles/riichi/hand-index.ts",
  "src/core/styles/riichi/options.ts",
  "src/table/course-riichi.ts",
  "src/table/course-riichi-advanced.ts",
  "app/src/yaku-words.ts",
  "app/src/practice-riichi-words.ts",
  "app/src/riichi-panel.ts",
  "app/src/riichi-facts.ts",
  "app/src/riichi-show.ts",
  "app/src/riichi-moments.ts",
  "app/src/riichi-rules.ts",
  "app/src/handbook-riichi.ts",
  "app/src/result-riichi.ts",
];

const BANNED = /\b(chows?|pungs?|kongs?|pongs?|zimo|mah jong)\b/i;
/** Names of organisations and books that are not ours to rename. */
const ALLOWED = /European Mahjong Association|Mahjong Soul|Mahjong Time/g;

/** The text of every string or template literal, comments left out. */
function strings(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  return [...code.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => (m[1] ?? m[2] ?? ""));
}

function offences(texts: readonly string[]): string[] {
  return texts
    .filter((text) => !/^(chow|pung|kong|mahjong)$/.test(text))
    .map((text) => text.replace(ALLOWED, ""))
    .filter((text) => BANNED.test(text));
}

/** The part of a file between two markers. */
function between(source: string, from: string, to: string): string {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `markers ${from} ... ${to}`);
  return source.slice(start, end);
}

describe("Riichi uses the Japanese terms", () => {
  for (const file of RIICHI_FILES) {
    it(`${file} has no Chinese terms in its text`, () => {
      assert.deepEqual(offences(strings(read(file))), []);
    });
  }

  it("the Riichi guide cards and tips say Chii, Pon and Kan", () => {
    const guide = read("app/src/guide.ts");
    assert.deepEqual(offences(strings(between(guide, "/* --------------------------------------------------------- Riichi */", "tabsOf(RIICHI_TOPICS"))), []);
    assert.deepEqual(offences(strings(between(guide, "const RIICHI_TAKE", "/**\n * Every Riichi card"))), []);
    const tips = read("app/src/tips.ts");
    assert.deepEqual(offences(strings(between(tips, "function riichiTips", "\n}\n"))), []);
  });

  it("the call buttons and bubbles are Chii, Pon, Kan and Ron at a Riichi table", () => {
    const main = read("app/src/main.ts");
    assert.match(main, /RIICHI_CALL_WORD[^=]*= \{ pung: "Pon", kong: "Kan", chow: "Chii", mahjong: "Ron" \}/);
    assert.doesNotMatch(main, /button\("(Chow|Kong|Pung)"/, "call buttons take their word from callWord()");
  });

  it("the tester guide and page use them too", () => {
    for (const file of ["docs/alpha/riichi/TESTING.md", "docs/alpha/riichi/RELEASES.md", "site/alpha/riichi/index.html"]) {
      const text = read(file).replace(ALLOWED, "");
      assert.doesNotMatch(text, /\b(chows?|pungs?|kongs?|pongs?|zimo)\b/i, file);
    }
  });
});
