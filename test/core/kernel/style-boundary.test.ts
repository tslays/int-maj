/**
 * The kernel/style boundary (docs/ENGINE.md, "Styles"):
 *   - nothing in src/core/kernel/ imports a style's code; a style is reached
 *     only through `getStyle` / `styleFor`. Type-only imports of Western
 *     types (Tier, ScoreItem) are allowed until the types are generalised.
 *   - a module outside src/core that runs the turn engine without the public
 *     surface (src/core/game/index.ts or src/core/index.ts) imports
 *     src/core/styles/index.ts, so the styles are registered before play.
 */

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

import { getStyle } from "../../../src/core/kernel/style.ts";
import { westernStyle } from "../../../src/core/styles/index.ts";

const ROOT = new URL("../../../", import.meta.url).pathname;

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path));
    else if (path.endsWith(".ts")) out.push(path);
  }
  return out;
}

interface Import {
  readonly typeOnly: boolean;
  readonly specifier: string;
}

/** Static imports and re-exports, with whether each is type-only. */
function importsOf(source: string): Import[] {
  const found: Import[] = [];
  const pattern = /^\s*(import|export)\s+(type\s+)?(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gm;
  for (const match of source.matchAll(pattern)) {
    found.push({ typeOnly: match[2] !== undefined, specifier: match[3]! });
  }
  return found;
}

describe("kernel/style boundary", () => {
  it("the kernel has no value import from styles/", () => {
    const offenders: string[] = [];
    for (const file of filesUnder(join(ROOT, "src/core/kernel"))) {
      for (const entry of importsOf(readFileSync(file, "utf8"))) {
        if (!entry.typeOnly && entry.specifier.includes("/styles/")) {
          offenders.push(`${relative(ROOT, file)} -> ${entry.specifier}`);
        }
      }
    }
    assert.deepEqual(offenders, []);
  });

  it("the import scan sees value and type imports", () => {
    const sample = [
      'import { a } from "../../styles/western/x.ts";',
      'import type { B } from "../../styles/western/y.ts";',
      'import "../styles/index.ts";',
    ].join("\n");
    assert.deepEqual(importsOf(sample), [
      { typeOnly: false, specifier: "../../styles/western/x.ts" },
      { typeOnly: true, specifier: "../../styles/western/y.ts" },
      { typeOnly: false, specifier: "../styles/index.ts" },
    ]);
  });

  it("every entry point into the turn engine registers the styles", () => {
    const engine = /core\/kernel\/game\/(reduce|deal|legal|view|draws|replay)\.ts$/;
    const registers = /core\/(index|game\/index|styles\/index)\.ts$/;
    const missing: string[] = [];
    for (const dir of ["src", "bin", "scripts", "test"]) {
      for (const file of filesUnder(join(ROOT, dir))) {
        if (file.includes("/src/core/")) continue;
        const imports = importsOf(readFileSync(file, "utf8")).filter((entry) => !entry.typeOnly);
        if (!imports.some((entry) => engine.test(entry.specifier))) continue;
        if (!imports.some((entry) => registers.test(entry.specifier))) missing.push(relative(ROOT, file));
      }
    }
    assert.deepEqual(missing, []);
  });

  it("registers Western", () => {
    assert.equal(getStyle("western"), westernStyle);
    assert.equal(westernStyle.id, "western");
  });

  it("names the module to import when a style is not registered", () => {
    assert.throws(() => getStyle("singapore" as never), /not registered: import src\/core\/styles\/index\.ts/);
  });
});
