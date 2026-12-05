/**
 * The closed alphas' tester pages and WhatsApp messages: one track per style
 * (`alpha-tracks.ts`; docs/SG-ALPHA.md, docs/RIICHI-ALPHA.md).
 *
 *   npm run tester-guide              # every track: its page and dist/alpha/.../*.txt
 *   npm run tester-guide -- --style riichi   # one track, and prints its release message
 *   npm run tester-guide -- --check   # writes nothing; fails if a page is out of date
 *
 * Singapore's page is https://www.mah-jong.workers.dev/alpha and Riichi's is
 * /alpha/riichi; each is rendered from its folder's
 * `TESTING.md` (between `<!-- page:start -->` and
 * `<!-- page:end -->`; its `<!-- guide -->` part is this round's "What to
 * test", which `/release` replaces) and `docs/alpha/RELEASES.md` (the
 * changelog, newest first). It is committed, so the landing page's build
 * copies it like any other file in `site/`; `test/scripts/tester-guide.test.ts`
 * fails when it no longer matches the docs. It carries `noindex` and nothing
 * links to it but the WhatsApp group.
 *
 * The three WhatsApp texts (welcome, this release, a mid-cycle
 * nudge) come from their `<!-- whatsapp-<name>:start -->` sections and are
 * written to `dist/alpha/whatsapp-<name>.txt`, never committed: one line
 * per paragraph, as WhatsApp keeps line breaks, and its own `*bold*`.
 *
 * Last it checks its own output and prints one line, `check: sg-alpha.N OK`:
 * the version agrees across the guide, RELEASES.md and the release message,
 * the page has every section, and no Markdown is left unrendered. It exits
 * non-zero on a problem. This revives the tester guide removed in #289,
 * without its PDF. A dev tool: nothing the game runs imports it, and it holds
 * no book text, only our own words.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

import { docsPath, SINGAPORE, trackNamed, TRACKS, type AlphaTrack } from "./alpha-tracks.ts";

const ROOT = resolve(import.meta.dirname, "..");
/** The Singapore track's page and address: the defaults of every function below. */
export const PAGE = SINGAPORE.page;

/** Where the testers play, and where the Singapore page lives. */
export const ALPHA_SITE = "https://int-dev.mah-jong.workers.dev";
export const ALPHA_PAGE = SINGAPORE.pageUrl;

/** The page's sections, by the `{#id}` their headings carry, in order. */
export const SECTIONS = ["welcome", "install", "start", "friends", "test", "report", "changes", "limits", "faq"] as const;

/** The WhatsApp messages, by the name of their section in TESTING.md. */
export const MESSAGES = ["welcome", "release", "nudge"] as const;

/** `sg-alpha.3`, or whichever the track names. */
function alphaName(track: AlphaTrack): RegExp {
  return new RegExp(`${track.prefix}\\.\\d+`);
}

export function between(text: string, name: string): string {
  const start = text.indexOf(`<!-- ${name}:start -->`);
  const end = text.indexOf(`<!-- ${name}:end -->`);
  if (start < 0 || end < start) throw new Error(`no ${name} section (<!-- ${name}:start --> ... <!-- ${name}:end -->)`);
  return text.slice(start + `<!-- ${name}:start -->`.length, end).trim();
}

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Bold, italics, code, `[links](https://...)` and bare https addresses inside one line. */
export function inline(text: string): string {
  const links: string[] = [];
  const keep = (html: string) => `\u0000${links.push(html) - 1}\u0000`;
  const marked = text
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (_m, label: string, url: string) => keep(`<a href="${escape(url)}">${escape(label)}</a>`))
    .replace(/https:\/\/[^\s)<*]+[^\s)<*.,;:]/g, (url) => keep(`<a href="${escape(url)}">${escape(url.replace(/^https:\/\//, ""))}</a>`));
  return escape(marked)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\u0000(\d+)\u0000/g, (_m, i: string) => links[Number(i)]!);
}

/**
 * The Markdown these docs use: headings (with `{#id}`), paragraphs, and
 * bulleted or numbered lists whose items may wrap onto indented lines.
 * HTML comments are notes for us and are dropped.
 */
export function markdown(source: string, shift = 0): string {
  const out: string[] = [];
  let paragraph: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;
  const flushParagraph = () => {
    if (paragraph.length > 0) out.push(`<p>${inline(paragraph.join(" "))}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list !== null) out.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (const raw of source.replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
    const line = raw.trimEnd();
    const heading = /^(#{1,4}) (.*?)(?: \{#([a-z-]+)\})?$/.exec(line);
    const item = /^(-|\d+\.) (.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1]!.length + shift;
      const id = heading[3] === undefined ? "" : ` id="${heading[3]}"`;
      out.push(`<h${level}${id}>${inline(heading[2]!)}</h${level}>`);
    } else if (item) {
      flushParagraph();
      const tag = item[1] === "-" ? "ul" : "ol";
      if (list !== null && list.tag !== tag) flushList();
      list ??= { tag, items: [] };
      list.items.push(item[2]!);
    } else if (line.trim() === "") {
      flushParagraph();
    } else if (list !== null && /^ {2,}/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else {
      flushList();
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  flushList();
  return out.join("\n");
}

export interface Release {
  /** `sg-alpha.2` */
  readonly name: string;
  /** The heading after `## `: `sg-alpha.2 (29 November 2026)` */
  readonly title: string;
  /** The short sha of the `main` commit it covers, from its `Commit:` line. */
  readonly commit: string | null;
  /** Its lists, without the `Commit:` line. */
  readonly body: string;
}

/** The `## sg-alpha.N` sections of RELEASES.md, newest first. */
export function releases(text: string, track: AlphaTrack = SINGAPORE): Release[] {
  const block = between(text, "releases");
  const found: Release[] = [];
  for (const part of block.split(/^(?=## )/m)) {
    const heading = /^## (.*)$/m.exec(part);
    const name = heading ? alphaName(track).exec(heading[1]!)?.[0] : undefined;
    if (heading === null || name === undefined) continue;
    const rest = part.slice(heading.index + heading[0].length);
    const commit = /^Commit: `?([0-9a-f]{7,40})`?\s*$/m.exec(rest)?.[1] ?? null;
    found.push({ name, title: heading[1]!.trim(), commit, body: rest.replace(/^Commit:.*$/m, "").trim() });
  }
  return found;
}

/** The release this round's guide is for, from its heading. */
export function guideVersion(testing: string, track: AlphaTrack = SINGAPORE): string | null {
  return alphaName(track).exec(between(testing, "guide"))?.[0] ?? null;
}

function changelog(list: readonly Release[], upcoming: string | null): string {
  if (list.length === 0) {
    return `<p>The first release${upcoming === null ? "" : `, <strong>${upcoming}</strong>,`} is on its way. Every release will be listed here, newest first.</p>`;
  }
  return list
    .map((release) => {
      // `**New**` becomes a small heading above its list.
      const body = release.body.replace(/^\*\*(New|Changed|Fixed)\*\*$/gm, "#### $1");
      return `<article class="release"><h3>${inline(release.title)}</h3>\n${markdown(body)}</article>`;
    })
    .join("\n");
}

/** The tester page, whole. */
export function renderPage(testing: string, releasesText: string, track: AlphaTrack = SINGAPORE): string {
  const page = between(testing, "page");
  const version = guideVersion(testing, track);
  const sections = markdown(page.replace("<!-- changelog -->", "\u0001CHANGELOG\u0001")).replace(
    /<p>\u0001CHANGELOG\u0001<\/p>/,
    changelog(releases(releasesText, track), version),
  );
  return `<!doctype html>
<!-- Generated by scripts/tester-guide.ts from docs/alpha/TESTING.md and docs/alpha/RELEASES.md; do not edit by hand. -->
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="#2a6d66" />
    <title>int-maj · ${track.style} alpha</title>
    <link rel="icon" href="/assets/icons/icon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png" />
    <link rel="stylesheet" href="/site.css" />
    <link rel="stylesheet" href="/alpha/alpha.css" />
  </head>
  <body class="alpha">
    <header class="top">
      <a class="brand" href="/" aria-label="int-maj">
        <img src="/assets/icons/icon.svg" alt="" width="32" height="32" />
        <span class="word" aria-hidden="true"><span class="anchor"><span class="tile"></span></span>&#x131;nt-maj</span>
      </a>
      <nav class="top-nav" aria-label="Sections">
        <a href="#install">Install</a>
        <a href="#test">What to test</a>
        <a href="#report">Report</a>
        <a href="#limits">Known limits</a>
      </nav>
      <a class="play play-small" href="${ALPHA_SITE}" data-play>Play</a>
    </header>

    <main class="guide">
      <p class="guide-kicker">${track.style} alpha${version === null ? "" : ` · ${version}`}</p>
${sections
  .split("\n")
  .map((line) => `      ${line}`)
  .join("\n")}
      <div class="cta cta-center">
        <a class="play" href="${ALPHA_SITE}" data-play>Play the alpha</a>
      </div>
    </main>

    <footer class="foot">
      <p>For the int-maj ${track.style} alpha group. Please don't share this page outside it.</p>
      <p>© the author of int-maj. Contact: <a href="mailto:int_maj@icloud.com">int_maj@icloud.com</a></p>
    </footer>
  </body>
</html>
`;
}

/** A WhatsApp message: one line per paragraph, and WhatsApp's own `*bold*`. */
export function whatsapp(text: string): string {
  return `${text
    .split(/\n\s*\n/)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .map((line) => line.trim())
        .join(" "),
    )
    .join("\n\n")
    .replace(/\*\*([^*]+)\*\*/g, "*$1*")}\n`;
}

export function messages(testing: string): Record<(typeof MESSAGES)[number], string> {
  return Object.fromEntries(MESSAGES.map((name) => [name, whatsapp(between(testing, `whatsapp-${name}`))])) as Record<
    (typeof MESSAGES)[number],
    string
  >;
}

/** What is wrong with this round's texts and page; empty when all is well. */
export function problems(testing: string, releasesText: string, html: string, track: AlphaTrack = SINGAPORE): string[] {
  const found: string[] = [];
  const first = `${track.prefix}.1`;
  const version = guideVersion(testing, track);
  const list = releases(releasesText, track);
  const newest = list[0]?.name ?? null;
  if (version === null) found.push(`the guide section names no ${track.prefix}.N`);
  else if (newest === null && version !== first) found.push(`no release in RELEASES.md yet, so the guide should be for ${first}, not ${version}`);
  else if (newest !== null && version !== newest) found.push(`the guide is for ${version} but the newest release in RELEASES.md is ${newest}`);
  for (const release of list) if (release.commit === null) found.push(`${release.name} in RELEASES.md has no Commit: line`);
  const text = messages(testing);
  if (version !== null && !text.release.includes(version)) found.push(`the release message does not name ${version}`);
  for (const name of ["welcome", "release"] as const) {
    if (!text[name].includes(track.pageUrl)) found.push(`the ${name} message does not link to ${track.pageUrl}`);
  }
  if (!text.release.includes(ALPHA_SITE)) found.push(`the release message does not give the alpha address ${ALPHA_SITE}`);
  for (const id of SECTIONS) if (!html.includes(` id="${id}"`)) found.push(`the page has no #${id} section`);
  if (!/<meta name="robots" content="noindex/.test(html)) found.push("the page is not noindex");
  const body = html.slice(html.indexOf("<body")).replace(/<!--[\s\S]*?-->/g, "");
  const words = body.replace(/<[^>]*>/g, " ");
  for (const [mark, what] of [
    ["**", "bold"],
    ["](", "link"],
    ["{#", "heading id"],
    ["\u0001", "changelog"],
  ] as const) {
    if (words.includes(mark)) found.push(`unrendered ${what} markup on the page`);
  }
  if (/&lt;!--/.test(body)) found.push("an HTML comment shows on the page");
  return found;
}

async function guide(track: AlphaTrack, check: boolean, show: boolean): Promise<boolean> {
  const testing = await readFile(docsPath(track, "TESTING.md"), "utf8");
  const releasesText = await readFile(docsPath(track, "RELEASES.md"), "utf8");
  const html = renderPage(testing, releasesText, track);
  const found = problems(testing, releasesText, html, track);
  const version = guideVersion(testing, track) ?? track.prefix;
  const released = releases(releasesText, track).some((release) => release.name === version);
  const out = join(ROOT, track.out);
  if (check) {
    const committed = await readFile(track.page, "utf8").catch(() => "");
    if (committed !== html) found.push(`${relative(ROOT, track.page)} is out of date: run npm run tester-guide`);
  } else {
    await mkdir(join(track.page, ".."), { recursive: true });
    await writeFile(track.page, html);
    await mkdir(out, { recursive: true });
    const text = messages(testing);
    for (const name of MESSAGES) await writeFile(join(out, `whatsapp-${name}.txt`), text[name]);
    console.log(`wrote ${relative(ROOT, track.page)} and ${MESSAGES.map((name) => `whatsapp-${name}.txt`).join(", ")} in ${relative(ROOT, out)}/`);
  }
  console.log(
    found.length === 0
      ? `check: ${version} OK${released ? "" : " (not released yet)"}`
      : `check: ${found.length} problem(s)\n- ${found.join("\n- ")}`,
  );
  if (!check && show) console.log(`\n--- WhatsApp: ${version} ---\n\n${messages(testing).release}`);
  return found.length === 0;
}

/** `--style riichi` does one track; with none, every track. */
async function main(): Promise<void> {
  const check = process.argv.includes("--check");
  const at = process.argv.indexOf("--style");
  const tracks = at < 0 ? TRACKS : [trackNamed(process.argv[at + 1] ?? "")];
  let ok = true;
  for (const track of tracks) {
    if (tracks.length > 1) console.log(`\n== ${track.style} alpha ==`);
    ok = (await guide(track, check, at >= 0)) && ok;
  }
  if (!ok) process.exitCode = 1;
}

if (import.meta.main) await main();
