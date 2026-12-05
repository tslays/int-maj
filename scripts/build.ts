#!/usr/bin/env node
/**
 * Build the offline table: a static folder that plays the whole game in the
 * browser, with no server behind it.
 *
 *   npm run build            # writes dist/
 *   node scripts/build.ts --out some/dir
 *
 * What it does, with no dependencies:
 *
 * 1. Walks the module graph from `src/table/local.ts` (the in-page API) and
 *    turns each TypeScript file into plain JavaScript with Node's own type
 *    stripper, rewriting `./x.ts` imports to `./x.js`. The engine is the same
 *    source the tests run; nothing is reimplemented for the browser.
 * 2. Strips the types from the 3D table (`app/src/*.ts`, the same way and with
 *    the same import rewriting as the engine), and copies its page, its
 *    library and its assets next to it, and adds the install metadata an
 *    iPhone needs for "Add to Home Screen".
 * 3. Lists every module the page loads as a `<link rel="modulepreload">` in
 *    its head (`modulePreloads`), so a first visit fetches the whole module
 *    graph at once instead of one level of imports at a time.
 * 4. Writes a service worker that pre-caches every file under a cache named
 *    after the content hash, so the installed app opens in airplane mode and
 *    a new deploy replaces the old files in one step.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { TRACKS, type AlphaTrack } from "./alpha-tracks.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const APP = join(ROOT, "app");
const ENTRY = join(SRC, "table", "local.ts");

/** Single files copied as they are; `index.html` is written by `writePage`. */
const APP_FILES = ["styles.css"] as const;

/** Folders of the app copied as they are, keeping their paths. */
const APP_DIRS = [
  { dir: "vendor/three", pattern: /\.(js|md)$|^LICENSE$/ },
  { dir: "assets/faces", pattern: /\.md$/ },
  // One folder per face set (Settings, Style); app/src/appearance.ts lists them.
  { dir: "assets/faces/riichi", pattern: /\.(svg|md)$/ },
  { dir: "assets/faces/riichi-dark", pattern: /\.(svg|md)$/ },
  { dir: "assets/faces/chinese", pattern: /\.(svg|md)$/ },
  { dir: "assets/icons", pattern: /\.(png|svg)$/ },
  { dir: "assets/fonts", pattern: /\.(woff2|md)$/ },
  { dir: "assets/sounds", pattern: /\.(mp3|md)$/ },
] as const;

/** Licence and notes travel with the files they cover, but are not cached. */
const isNote = (name: string) => name.endsWith(".md") || name === "LICENSE";

const APP_NAME = "int-maj";
// The home-screen name. The Worker writes each site's own name over it
// (APP_SHORT_NAME in wrangler.jsonc); this is what a build served without it shows.
const SHORT_NAME = "int-maj";
const THEME_COLOR = "#11191c";

const IMPORT_SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"']+?)\.ts\2/g;

export interface BuildResult {
  readonly outDir: string;
  readonly files: readonly string[];
  readonly version: string;
  /** Short id shown in the app: the commit when `GITHUB_SHA` is set, else the content hash. */
  readonly buildId: string;
  /** The modules the page lists as `modulepreload`, in load order. */
  readonly preloads: readonly string[];
}

function parseOut(argv: readonly string[]): string {
  const index = argv.indexOf("--out");
  if (index >= 0 && argv[index + 1] !== undefined) return resolve(argv[index + 1]!);
  return join(ROOT, "dist");
}

/** Strip one module's types and point its relative imports at `.js` files. */
function transpile(source: string): { code: string; imports: string[] } {
  const stripped = stripTypeScriptTypes(source, { mode: "strip" });
  const imports: string[] = [];
  const code = stripped.replace(IMPORT_SPECIFIER, (_match, lead: string, quote: string, path: string) => {
    imports.push(`${path}.ts`);
    return `${lead}${quote}${path}.js${quote}`;
  });
  return { code, imports };
}

/** Every module reachable from the entry, as `src/`-relative `.js` outputs. */
async function buildEngine(outDir: string): Promise<string[]> {
  const written: string[] = [];
  const seen = new Set<string>();
  const queue = [ENTRY];
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!file.startsWith(SRC)) throw new Error(`import leaves src/: ${file}`);
    const { code, imports } = transpile(await readFile(file, "utf8"));
    if (/\bfrom\s*["']node:/.test(code)) {
      throw new Error(`${relative(ROOT, file)} imports a Node built-in; it cannot run in the browser`);
    }
    const target = join("engine", relative(SRC, file)).replace(/\.ts$/, ".js");
    await mkdir(dirname(join(outDir, target)), { recursive: true });
    await writeFile(join(outDir, target), code);
    written.push(target);
    for (const specifier of imports) queue.push(resolve(dirname(file), specifier));
  }
  return written;
}

/**
 * The 3D table's modules, `app/src/*.ts`, stripped to `src/*.js`. The app is
 * TypeScript throughout: a stray `.js` there would be shipped unchecked, so it
 * stops the build.
 */
async function buildApp(outDir: string): Promise<string[]> {
  const written: string[] = [];
  const dir = join(APP, "src");
  await mkdir(join(outDir, "src"), { recursive: true });
  for (const name of (await readdir(dir)).sort()) {
    if (name.endsWith(".js")) throw new Error(`app/src/${name} is JavaScript; the app is TypeScript (rename it to .ts)`);
    if (!name.endsWith(".ts")) continue;
    const { code } = transpile(await readFile(join(dir, name), "utf8"));
    const target = `src/${name.replace(/\.ts$/, ".js")}`;
    await writeFile(join(outDir, target), code);
    written.push(target);
  }
  return written;
}

async function copyApp(outDir: string): Promise<string[]> {
  const written: string[] = [];
  for (const name of APP_FILES) {
    await cp(join(APP, name), join(outDir, name));
    written.push(name);
  }
  for (const { dir, pattern } of APP_DIRS) {
    await mkdir(join(outDir, dir), { recursive: true });
    for (const name of await readdir(join(APP, dir))) {
      if (!pattern.test(name)) continue;
      await cp(join(APP, dir, name), join(outDir, dir, name));
      if (!isNote(name)) written.push(`${dir}/${name}`);
    }
  }
  return written;
}

const HEAD_EXTRAS = `
    <meta name="apple-mobile-web-app-title" content="${SHORT_NAME}" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black" />
    <link rel="manifest" href="manifest.webmanifest" />
    <link rel="icon" href="assets/icons/icon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="assets/icons/apple-touch-icon.png" />`;

/**
 * Register the worker, and reload once when a new deploy takes over. The game
 * is saved after every move, so the reload resumes the same hand.
 */
const SW_REGISTER = `
    <script>
      if ("serviceWorker" in navigator) {
        const hadController = navigator.serviceWorker.controller !== null;
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          if (hadController) location.reload();
        });
        navigator.serviceWorker.register("sw.js").catch(() => {});
      }
    </script>`;

/** Static imports and re-exports of a built module (dynamic `import()` loads later, by choice). */
const STATIC_IMPORT = /^\s*(?:import|export)\s+(?:[\w*\s{},$]*?\s+from\s*)?["']([^"']+)["']/gm;

/** The page's import map: bare names (`three`, `engine`) and the files they stand for. */
export function importMapOf(html: string): Record<string, string> {
  const block = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  if (block === null) return {};
  const map = JSON.parse(block[1]!) as { imports?: Record<string, string> };
  return map.imports ?? {};
}

/** The module scripts `index.html` runs: `src=` entries and the modules inline scripts import. */
export function pageEntries(html: string): string[] {
  const entries = [...html.matchAll(/<script type="module" src="([^"]+)"><\/script>/g)].map((match) => match[1]!);
  for (const inline of html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)) {
    for (const match of inline[1]!.matchAll(STATIC_IMPORT)) entries.push(match[1]!);
  }
  return entries.map((entry) => posix.normalize(entry));
}

/**
 * Every module the page loads, in the order it meets them: the entries, then
 * what they import, breadth first. Paths are `outDir`-relative. A bare name
 * resolves through the import map; an import that names no built file stops
 * the build, so a preload can never point at nothing.
 */
export async function modulePreloads(outDir: string, entries: readonly string[], imports: Readonly<Record<string, string>>): Promise<string[]> {
  const resolveFrom = (from: string, specifier: string): string => {
    const mapped = imports[specifier];
    if (mapped !== undefined) return posix.normalize(mapped);
    if (specifier.startsWith("./") || specifier.startsWith("../")) return posix.join(posix.dirname(from), specifier);
    throw new Error(`${from} imports "${specifier}", which the import map does not name`);
  };
  const found: string[] = [];
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (found.includes(file)) continue;
    let code: string;
    try {
      code = await readFile(join(outDir, file), "utf8");
    } catch {
      throw new Error(`the page loads ${file}, which the build did not write`);
    }
    found.push(file);
    for (const match of code.matchAll(STATIC_IMPORT)) queue.push(resolveFrom(file, match[1]!));
  }
  return found;
}

async function writePage(outDir: string): Promise<string[]> {
  let html = await readFile(join(APP, "index.html"), "utf8");
  const replace = (from: string | RegExp, to: string) => {
    const next = html.replace(from, to);
    if (next === html) throw new Error(`index.html no longer contains ${String(from)}`);
    html = next;
  };
  replace(/<title>[^<]*<\/title>/, `<title>${APP_NAME}</title>${HEAD_EXTRAS}`);
  // After the import map: a preload before it would load the modules without it.
  const preloads = await modulePreloads(outDir, pageEntries(html), importMapOf(html));
  replace(
    /(<script type="importmap">[\s\S]*?<\/script>)/,
    `$1${preloads.map((file) => `\n    <link rel="modulepreload" href="${file}" />`).join("")}`,
  );
  replace(/<\/body>/, `${SW_REGISTER}\n  </body>`);
  await writeFile(join(outDir, "index.html"), html);
  return preloads;
}

async function writeManifest(outDir: string): Promise<void> {
  const manifest = {
    name: APP_NAME,
    short_name: SHORT_NAME,
    start_url: "./",
    scope: "./",
    display: "standalone",
    orientation: "landscape",
    background_color: THEME_COLOR,
    theme_color: THEME_COLOR,
    icons: [
      { src: "assets/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "assets/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "assets/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
  await writeFile(join(outDir, "manifest.webmanifest"), `${JSON.stringify(manifest, null, 2)}\n`);
}

async function hashFiles(outDir: string, files: readonly string[], extra: string): Promise<string> {
  const hash = createHash("sha256");
  // The worker's own code counts too: changing how it caches is a new version.
  hash.update(extra);
  for (const file of [...files].sort()) {
    hash.update(file);
    hash.update(await readFile(join(outDir, file)));
  }
  return hash.digest("hex").slice(0, 12);
}

/** The newest Singapore alpha release named in `docs/alpha/RELEASES.md`, and whether commits came after it. */
export interface AlphaRelease {
  /** `sg-alpha.3` */
  readonly name: string;
  /** True when this checkout has commits after the one that added that release's section. */
  readonly later: boolean;
}

/** The first `## sg-alpha.N` heading of `docs/alpha/RELEASES.md` (newest first), or null if there is none yet. */
export function newestAlpha(releases: string, prefix = "sg-alpha"): string | null {
  return new RegExp(`^## (${prefix}\\.\\d+)\\b`, "m").exec(releases)?.[1] ?? null;
}

/**
 * The alpha this checkout is (`/release` writes the section, docs/alpha/README.md).
 * `later` comes from git: the commits since the one that added the section. A
 * shallow clone or no git cannot tell, and then the label is the release's own.
 */
export async function alphaRelease(root: string = ROOT): Promise<AlphaRelease | null> {
  // The running alpha first (alpha-tracks.ts): the label follows the first track that has a release.
  for (const track of TRACKS) {
    const found = await trackRelease(root, track);
    if (found !== null) return found;
  }
  return null;
}

async function trackRelease(root: string, track: AlphaTrack): Promise<AlphaRelease | null> {
  const file = `${track.docs}/RELEASES.md`;
  const text = await readFile(join(root, file), "utf8").catch(() => "");
  const name = newestAlpha(text, track.prefix);
  if (name === null) return null;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    if (git("rev-parse", "--is-shallow-repository") === "true") return { name, later: false };
    const added = git("log", "-1", "--format=%H", `-S## ${name}`, "--", file);
    if (added === "") return { name, later: false };
    return { name, later: Number(git("rev-list", "--count", `${added}..HEAD`)) > 0 };
  } catch {
    return { name, later: false };
  }
}

/**
 * The version this build carries. A release build (CI on a tag `v*`) takes it
 * from the tag, so the tester site can never show a stale number. Every other
 * build (int-dev, where the Singapore alpha is played, and the previews) is
 * the newest alpha release, `0.1.0-sg-alpha.3`, with a `+` once more has merged
 * since it; before the first alpha, `package.json`'s development version.
 */
export function buildVersion(env: NodeJS.ProcessEnv, packageVersion: string, alpha: AlphaRelease | null = null): string {
  const tag = env.GITHUB_REF_TYPE === "tag" ? (env.GITHUB_REF_NAME ?? "") : "";
  if (/^v\d/.test(tag)) return tag.slice(1);
  if (alpha === null) return packageVersion;
  return `${packageVersion.split("-")[0]}-${alpha.name}${alpha.later ? "+" : ""}`;
}

/** The built `src/build-info.js` (from `app/src/build-info.ts`) with the real version and build id. */
async function writeBuildInfo(outDir: string, contentHash: string): Promise<string> {
  const pkg = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8")) as { version: string };
  const version = buildVersion(process.env, pkg.version, await alphaRelease());
  const id = process.env.GITHUB_SHA?.slice(0, 7) || contentHash.slice(0, 7);
  const stage = version.includes("-") ? version.split("-").slice(1).join("-") : version;
  const info = { version, stage, id };
  await writeFile(
    join(outDir, "src", "build-info.js"),
    `// Generated by scripts/build.ts.\nexport const BUILD = Object.freeze(${JSON.stringify(info)});\nexport const BUILD_LABEL = \`\${BUILD.stage} \u00b7 \${BUILD.id}\`;\n`,
  );
  return id;
}

function serviceWorker(version: string, files: readonly string[]): string {
  return `// Generated by scripts/build.ts. Cache-first: the app runs offline.
const CACHE = "int-maj-${version}";
const FILES = ${JSON.stringify(["./", ...files], null, 2)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // Bypass the HTTP cache: a new version must never store an old file.
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches
      .match(event.request, { ignoreSearch: true })
      .then((hit) => hit ?? fetch(event.request)),
  );
});
`;
}

export async function build(outDir: string): Promise<BuildResult> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const files = [
    ...(await buildApp(outDir)),
    ...(await copyApp(outDir)),
    ...(await buildEngine(outDir)),
  ];
  const preloads = await writePage(outDir);
  await writeManifest(outDir);
  files.push("index.html", "manifest.webmanifest");
  const version = await hashFiles(outDir, files, serviceWorker("", files));
  const buildId = await writeBuildInfo(outDir, version);
  await writeFile(join(outDir, "version.txt"), `${version}\n`);
  await writeFile(join(outDir, "sw.js"), serviceWorker(version, files));
  return { outDir, files, version, buildId, preloads };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = await build(parseOut(process.argv.slice(2)));
  console.log(
    `Built ${result.files.length} files into ${relative(process.cwd(), result.outDir) || "."} (version ${result.version}, build ${result.buildId}, ${result.preloads.length} modules preloaded)`,
  );
}
