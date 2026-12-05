/**
 * The landing page (`site/`, https://www.mah-jong.workers.dev): its Play
 * buttons open the tester site, every file it names is in the build, it has
 * no browser tooltips (CLAUDE.md), and it names the books only by title. The
 * Singapore rule sheet has one stable link that opens the newest PDF.
 */

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { BOOKLET_LINK, buildSite, newestBooklet, RIICHI_BOOKLET_DIR, RIICHI_BOOKLET_LINK } from "../../scripts/build-site.ts";

const TESTERS = "https://int.mah-jong.workers.dev";

describe("the landing page", () => {
  let out = "";
  let page = "";
  let css = "";
  before(async () => {
    out = mkdtempSync(join(tmpdir(), "int-maj-site-"));
    await buildSite(out);
    page = readFileSync(join(out, "index.html"), "utf8");
    css = readFileSync(join(out, "site.css"), "utf8");
  });
  after(() => rmSync(out, { recursive: true, force: true }));

  it("has Play buttons, and each opens the tester site", () => {
    const plays = [...page.matchAll(/<a\b[^>]*\bdata-play\b[^>]*>/g)].map((match) => match[0]);
    assert.ok(plays.length >= 3, "a Play button at the top, in the hero and on the style cards");
    for (const tag of plays) assert.match(tag, new RegExp(`href="${TESTERS}"`), tag);
    assert.match(page, />Play now</);
  });

  it("makes every in-page link land somewhere", () => {
    const ids = new Set([...page.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    for (const [, id] of page.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(id!), `#${id} has no target`);
    assert.doesNotMatch(page, /\{\{/);
  });

  it("has every file it names in the build", () => {
    const refs = [
      ...page.matchAll(/\b(?:src|href|content)="([^"#:]+\.(?:webp|png|svg|css|woff2|pdf))"/g),
      ...page.matchAll(/srcset="([^"]+)"/g),
      ...css.matchAll(/url\("([^"]+)"\)/g),
    ].flatMap((match) => match[1]!.split(",").map((part) => part.trim().split(/\s+/)[0]!));
    assert.ok(refs.length > 10);
    for (const ref of refs) assert.ok(existsSync(join(out, ref)), `missing ${ref}`);
  });

  it("builds the Singapore alpha's tester page, which nothing on the public page links to", () => {
    const alpha = readFileSync(join(out, "alpha", "index.html"), "utf8");
    assert.match(alpha, /noindex/);
    for (const ref of alpha.matchAll(/\b(?:src|href)="\/([^"#:]+\.(?:css|svg|png))"/g)) {
      assert.ok(existsSync(join(out, ref[1]!)), `the tester page names a missing /${ref[1]}`);
    }
    assert.doesNotMatch(page, /href="\/?alpha/);
  });

  it("builds the Riichi alpha's tester page the same way, and the public page does not link to it", () => {
    const alpha = readFileSync(join(out, "alpha", "riichi", "index.html"), "utf8");
    assert.match(alpha, /noindex/);
    assert.match(alpha, /Riichi alpha/);
    for (const ref of alpha.matchAll(/\b(?:src|href)="\/([^"#:]+\.(?:css|svg|png))"/g)) {
      assert.ok(existsSync(join(out, ref[1]!)), `the Riichi tester page names a missing /${ref[1]}`);
    }
    assert.doesNotMatch(page, /alpha\/riichi/);
  });

  it("lists the sections in the top bar in the order the page shows them", () => {
    const nav = page.slice(page.indexOf('class="top-nav"'), page.indexOf("</nav>"));
    const order = [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]!);
    assert.ok(order.length >= 4);
    const at = order.map((id) => page.indexOf(`id="${id}"`));
    assert.deepEqual([...at].sort((a, b) => a - b), at, `top bar ${order.join(", ")} is out of page order`);
  });

  it("says what the common consensus rules aim for, beside the rule sheets", () => {
    const rules = page.slice(page.indexOf('id="rules"'), page.indexOf('id="features"'));
    assert.match(rules, /What the common consensus rules aim for/);
    assert.match(rules, /Casual, Tournament or Custom/);
    assert.match(rules, /href="singapore-rules"/);
    assert.match(rules, /href="riichi-rules"/);
  });

  it("shows no browser tooltip", () => {
    const text = page.replace(/<title>[^<]*<\/title>/, "");
    assert.doesNotMatch(text, /\stitle=["']/);
    assert.doesNotMatch(text, /<title[\s>]/);
  });

  it("names the books only by title", () => {
    assert.match(page, /<cite>The Game of Mah Jong Illustrated<\/cite>/);
    assert.match(page, /<cite>The Mah Jong Player's Companion<\/cite>/);
    // A page citation such as "p. 58" would invite quoting; the page has none.
    assert.doesNotMatch(page.replace(/<[^>]+>/g, " "), /\bpp?\.\s*\d/);
  });

  describe("the Singapore rule sheet", () => {
    it("is one PDF in site/booklet/, its file name ending in its version", async () => {
      const files = readdirSync(new URL("../../site/booklet/", import.meta.url));
      assert.deepEqual(files.filter((name) => name.endsWith(".pdf")).length, 1, "publish a new version by replacing the old PDF");
      assert.match(files[0]!, /^Singapore-Mahjong-Common-Consensus-Rules-v\d+\.\d+\.pdf$/);
      const booklet = await newestBooklet();
      assert.ok(booklet !== null);
      assert.ok(existsSync(join(out, booklet.path)), "the PDF is in the build");
      assert.match(booklet.path, new RegExp(`-v${booklet.version.replace(".", "\\.")}\\.pdf$`));
    });

    it("has a stable link that redirects to the newest PDF", async () => {
      const booklet = (await newestBooklet())!;
      const redirects = readFileSync(join(out, "_redirects"), "utf8");
      assert.match(redirects, new RegExp(`^${BOOKLET_LINK} /${booklet.path.replace(/\./g, "\\.")} 302$`, "m"));
      assert.match(redirects, new RegExp(`^${BOOKLET_LINK}/ /${booklet.path.replace(/\./g, "\\.")} 302$`, "m"));
      assert.equal(readFileSync(join(out, booklet.path)).subarray(0, 5).toString(), "%PDF-");
    });

    it("is linked from the Rules row and the footer, with its version filled in", async () => {
      const booklet = (await newestBooklet())!;
      const links = [...page.matchAll(/<a\b[^>]*\bhref="singapore-rules"[^>]*>/g)];
      assert.ok(links.length >= 2, "the Rules row and the footer");
      assert.match(page, /<a href="#rules">Rules \(PDF\)<\/a>/);
      assert.match(page, /id="rules"/);
      assert.doesNotMatch(page, /\{\{booklet-/);
      assert.match(page, new RegExp(`Version ${booklet.version.replace(".", "\\.")} · ${booklet.size}`));
    });

    it("says under which licence it is shared", () => {
      assert.match(page, /CC BY-NC 4\.0/);
    });
  });

  describe("the Riichi rule sheet", () => {
    it("has a card on the public page, with its version filled in and its link", async () => {
      const booklet = (await newestBooklet(undefined, RIICHI_BOOKLET_DIR))!;
      assert.match(page, /id="riichi"/);
      assert.match(page, /<a\b[^>]*\bhref="riichi-rules"[^>]*>/);
      assert.doesNotMatch(page, /\{\{riichi-booklet-/);
      assert.match(page, new RegExp(`Version ${booklet.version.replace(".", "\\.")} · ${booklet.size}`));
    });

    it("is one PDF in site/booklet-riichi/, with a stable link that redirects to it", async () => {
      const files = readdirSync(new URL(`../../site/${RIICHI_BOOKLET_DIR}/`, import.meta.url)).filter((name) => name.endsWith(".pdf"));
      assert.equal(files.length, 1, "publish a new version by replacing the old PDF");
      assert.match(files[0]!, /^Riichi-Mahjong-Common-Consensus-Rules-v\d+\.\d+\.pdf$/);
      const booklet = (await newestBooklet(undefined, RIICHI_BOOKLET_DIR))!;
      const redirects = readFileSync(join(out, "_redirects"), "utf8");
      assert.match(redirects, new RegExp(`^${RIICHI_BOOKLET_LINK} /${booklet.path.replace(/\./g, "\\.")} 302$`, "m"));
      assert.equal(readFileSync(join(out, booklet.path)).subarray(0, 5).toString(), "%PDF-");
    });
  });

  it("keeps the licence notes beside the borrowed font and icons", () => {
    assert.ok(existsSync(join(out, "assets/fonts/LICENSE.md")));
    assert.ok(existsSync(join(out, "assets/icons/LICENSE.md")));
  });
});
