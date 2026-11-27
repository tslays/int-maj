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
    assert.match(guide, /if \(style === null\) return;\s*build\(style\);/);
  });
});
