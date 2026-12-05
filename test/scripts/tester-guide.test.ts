/** `npm run tester-guide`: the Singapore alpha's tester page and WhatsApp messages (docs/alpha/). */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  ALPHA_PAGE,
  ALPHA_SITE,
  PAGE,
  guideVersion,
  inline,
  markdown,
  messages,
  problems,
  releases,
  renderPage,
  whatsapp,
} from "../../scripts/tester-guide.ts";
import { RIICHI, TRACKS, docsPath, trackOf } from "../../scripts/alpha-tracks.ts";

const testing = readFileSync(new URL("../../docs/alpha/TESTING.md", import.meta.url), "utf8");
const releasesText = readFileSync(new URL("../../docs/alpha/RELEASES.md", import.meta.url), "utf8");

const SAMPLE = `# Releases

<!-- releases:start -->

## sg-alpha.2 (29 November 2026)

Commit: \`abc1234\`

**Fixed**
- A bite pays the right player (#340 → #342)

## sg-alpha.1 (26 November 2026)

Commit: \`0123abc\`

**New**
- Singapore mahjong against three bots (#320)

<!-- releases:end -->
`;

describe("tester guide", () => {
  it("the committed page is what the docs render (run npm run tester-guide after editing them)", () => {
    assert.equal(readFileSync(PAGE, "utf8"), renderPage(testing, releasesText));
  });

  it("the docs pass their own check", () => {
    assert.deepEqual(problems(testing, releasesText, renderPage(testing, releasesText)), []);
  });

  it("the page is noindex, has every section, and plays on the alpha site", () => {
    const html = renderPage(testing, releasesText);
    assert.match(html, /<meta name="robots" content="noindex, nofollow" \/>/);
    for (const tag of html.match(/<a\b[^>]*\bdata-play\b[^>]*>/g) ?? []) assert.match(tag, new RegExp(`href="${ALPHA_SITE}"`));
    assert.doesNotMatch(html, /\stitle=/, "no browser tooltips (CLAUDE.md)");
  });

  it("reads the releases newest first, with their commits", () => {
    const list = releases(SAMPLE);
    assert.deepEqual(
      list.map((r) => [r.name, r.commit]),
      [
        ["sg-alpha.2", "abc1234"],
        ["sg-alpha.1", "0123abc"],
      ],
    );
    assert.doesNotMatch(list[0]!.body, /Commit/);
  });

  it("finds a guide that disagrees with the newest release", () => {
    // The real guide moves on with every release: pin this one to sg-alpha.1.
    const stale = testing.replace(/## What to test in sg-alpha\.\d+/, "## What to test in sg-alpha.1");
    const html = renderPage(stale, SAMPLE);
    assert.equal(guideVersion(stale), "sg-alpha.1");
    assert.match(problems(stale, SAMPLE, html).join("\n"), /guide is for sg-alpha\.1 but the newest release in RELEASES\.md is sg-alpha\.2/);
    // The changelog shows on the page, without the commits.
    assert.match(html, /<h3>sg-alpha\.2 \(29 November 2026\)<\/h3>/);
    assert.match(html, /<h4>Fixed<\/h4>/);
    assert.doesNotMatch(html, /abc1234/);
  });

  it("renders the Markdown the docs use", () => {
    assert.equal(
      markdown("## Install it {#install}\n\n1. Open **Safari**,\n   then Share.\n2. Add.\n\n- one\n- two"),
      '<h2 id="install">Install it</h2>\n<ol><li>Open <strong>Safari</strong>, then Share.</li><li>Add.</li></ol>\n<ul><li>one</li><li>two</li></ul>',
    );
    assert.equal(
      inline("Go to **https://int-dev.mah-jong.workers.dev**. Or [the rules](https://www.mah-jong.workers.dev/singapore-rules)."),
      'Go to <strong><a href="https://int-dev.mah-jong.workers.dev">int-dev.mah-jong.workers.dev</a></strong>. Or <a href="https://www.mah-jong.workers.dev/singapore-rules">the rules</a>.',
    );
  });

  it("writes WhatsApp text: one line per paragraph, its own bold, and the links", () => {
    assert.equal(whatsapp("**Hi** there,\nall.\n\nBye"), "*Hi* there, all.\n\nBye\n");
    const text = messages(testing);
    for (const name of ["welcome", "release"] as const) assert.ok(text[name].includes(ALPHA_PAGE), name);
    assert.ok(text.release.includes(ALPHA_SITE));
    assert.doesNotMatch(Object.values(text).join("\n"), /\*\*|<!--/);
  });

  describe("the Riichi alpha track", () => {
    const riichiTesting = readFileSync(docsPath(RIICHI, "TESTING.md"), "utf8");
    const riichiReleases = readFileSync(docsPath(RIICHI, "RELEASES.md"), "utf8");

    it("renders the committed page and passes its own check", () => {
      const html = renderPage(riichiTesting, riichiReleases, RIICHI);
      assert.equal(readFileSync(RIICHI.page, "utf8"), html);
      assert.deepEqual(problems(riichiTesting, riichiReleases, html, RIICHI), []);
      assert.match(html, /<title>int-maj · Riichi alpha<\/title>/);
      assert.match(html, /noindex/);
    });

    it("keeps the tracks apart: a release name belongs to one style", () => {
      assert.equal(trackOf("riichi-alpha.2"), RIICHI);
      assert.equal(trackOf("sg-alpha.2")?.id, "singapore");
      assert.equal(trackOf("beta.2"), null);
      assert.deepEqual(
        releases(riichiReleases, RIICHI).map((r) => r.name),
        ["riichi-alpha.2", "riichi-alpha.1"],
      );
      assert.deepEqual(releases(riichiReleases), [], "Singapore's reader ignores Riichi's sections");
      assert.equal(guideVersion(riichiTesting, RIICHI), "riichi-alpha.2");
      assert.equal(guideVersion(riichiTesting), null);
    });

    it("links its messages to its own page and the alpha address, with no rule ids or book text", () => {
      const text = messages(riichiTesting);
      for (const name of ["welcome", "release"] as const) assert.ok(text[name].includes(RIICHI.pageUrl), name);
      assert.ok(text.release.includes(ALPHA_SITE));
      const page = renderPage(riichiTesting, riichiReleases, RIICHI).replace(/<[^>]*>/g, " ");
      assert.doesNotMatch(page + Object.values(text).join("\n"), /\b[JHRS]-\d{2,3}\b/, "internal rule ids never reach players");
    });

    it("runs the running alpha first", () => {
      assert.equal(TRACKS[0], RIICHI);
    });
  });
});
