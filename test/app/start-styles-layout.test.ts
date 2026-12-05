/**
 * The styles step is one screen that never scrolls (`app/src/start-styles.ts`):
 * an accordion on a phone, three open cards side by side from 640px. The script
 * and the stylesheet must agree on that width, and the card must keep the two
 * buttons the script's clicks look for.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../app/${path}`, import.meta.url), "utf8");
const css = read("styles.css");
const code = read("src/start-styles.ts");

describe("start screen: the styles step fits one screen", () => {
  it("switches layout at the same width in the script and the stylesheet", () => {
    assert.match(code, /const GRID = "\(min-width: 640px\)";/);
    assert.match(css, /@media \(min-width: 640px\) \{\n  #start\[data-step="styles"\] \.start-inner/);
    assert.match(css, /@media \(max-width: 639px\) \{\n  #start\[data-step="styles"\] \.start-tiles/);
  });

  it("gives each card a head that opens it and a Choose button", () => {
    assert.match(code, /head\.className = "style-head";/);
    assert.match(code, /pick\.className = "style-pick";/);
    assert.match(code, /aria-expanded/);
  });

  it("opens the details by height, so the other cards slide, and never sets a title", () => {
    assert.match(css, /\.style-card\[data-open\] \.style-more \{\n  grid-template-rows: 1fr;/);
    assert.doesNotMatch(code, /\.title\s*=|setAttribute\("title"/);
  });
});
