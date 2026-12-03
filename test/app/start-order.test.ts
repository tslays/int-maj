/**
 * Pick a style first, then learn it and set it up. The styles step asks one
 * thing: How to play and Settings wait for the pick, since each style has its
 * own guide and house rules. Before a pick `gameStyle.id` still reads Western
 * (the table's default), so the guide must not fall back on it, or a new
 * player would read the Goulash and fishing as everyone's rules.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../app/${path}`, import.meta.url), "utf8");
const css = read("styles.css");
const html = read("index.html");
const guide = read("src/guide.ts");

describe("start screen: the style comes first", () => {
  it("keeps How to play, All hands and Settings in the links row", () => {
    const links = html.slice(html.indexOf('<nav class="start-links"'), html.indexOf("</nav>", html.indexOf('<nav class="start-links"')));
    for (const id of ["start-guide", "start-hands", "start-settings"]) assert.match(links, new RegExp(`id="${id}"`));
  });

  it("hides that row on the styles step", () => {
    const block = css.slice(css.indexOf("/* The two steps (start-styles.ts)"), css.indexOf("display: none;", css.indexOf("/* The two steps")));
    assert.match(block, /#start\[data-step="styles"\] \.start-links/);
  });

  it("opens no guide before a style is picked", () => {
    assert.match(guide, /function styleInView\(\): string \| null/);
    assert.match(guide, /return gameStyle\.chosen \? gameStyle\.id : null;/);
    assert.match(guide, /if \(style === null\) return;\s*const guide = guideTabsFor\(style\);\s*if \(guide === null\) return;\s*build\(style, guide\);/);
  });

  it("gives every style its own guide and never falls back to another's", () => {
    assert.match(guide, /const GUIDES: Readonly<Record<GameStyleEntry\["id"\], readonly GuideTab\[\]>>/);
    assert.match(guide, /Object\.hasOwn\(GUIDES, style\) \? GUIDES\[style as GameStyleEntry\["id"\]\] : null/);
    assert.doesNotMatch(guide, /\? SINGAPORE_\w+ : WESTERN_\w+/);
  });

  it("keeps the guide's layout rules in the stylesheet: one picture height, no iOS text inflation", () => {
    const rule = css.slice(css.indexOf(".guide-card {"), css.indexOf("}", css.indexOf(".guide-card {")));
    assert.match(rule, /--guide-picture-h: \d+px;/);
    assert.match(rule, /text-size-adjust: 100%;/);
    assert.match(css, /min-height: var\(--guide-picture-h\);/);
  });

  it("keeps Learn & practice from iOS text inflation and a size down on a phone on its side", () => {
    const rule = css.slice(css.indexOf(".practice {"), css.indexOf("}", css.indexOf(".practice {")));
    assert.match(rule, /text-size-adjust: 100%;/);
    const at = css.indexOf("@media (max-height: 500px) {\n  .practice {");
    assert.ok(at > 0, "a max-height: 500px block for .practice");
    const block = css.slice(at, css.indexOf("\n}\n", at));
    assert.match(block, /\.practice-title \{\n\s+font-size: 18px;/);
    assert.match(block, /\.practice-option \{[^}]*font-size: 13px;/);
  });
});
