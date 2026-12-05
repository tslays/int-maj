#!/usr/bin/env node
/**
 * Build the landing page (https://www.mah-jong.workers.dev): a static folder,
 * served by its own Worker (`wrangler.site.jsonc`).
 *
 *   npm run build:site          # writes dist-site/
 *   node scripts/build-site.ts --out some/dir
 *
 * It copies `site/` as it is, and borrows the app's title font and icons
 * (with their licence notes) so the page and the game look the same without
 * keeping a second copy in the repository.
 *
 * The Singapore rule sheet is the newest `site/booklet/*-vN.N.pdf`. The build
 * gives it one stable link, `/singapore-rules` (a redirect in `_redirects`),
 * and fills its version and size into the page's `{{booklet-...}}` marks, so
 * publishing a new version is only: add the new PDF, delete the old one.
 * The Riichi rule sheet works the same way from `site/booklet-riichi/`, at
 * `/riichi-rules` (the app's Go deeper for Riichi), and fills its own
 * `{{riichi-booklet-...}}` marks into the page's Riichi card.
 */

import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");
const APP = join(ROOT, "app");

/** The app's files the page uses, kept at the same paths as in the app. */
export const BORROWED = [
  "assets/fonts/InterDisplay-BlackItalic.woff2",
  "assets/fonts/LICENSE.md",
  "assets/icons/icon.svg",
  "assets/icons/apple-touch-icon.png",
  "assets/icons/LICENSE.md",
  // The tiles that float around the hero screenshot (CC0, see the licence note).
  "assets/faces/riichi/dR.svg",
  "assets/faces/riichi/b1.svg",
  "assets/faces/riichi/o5.svg",
  "assets/faces/riichi/wE.svg",
  // The style cards' tile trios, the same as the start screen's (game-style.ts).
  "assets/faces/riichi/f1.svg",
  "assets/faces/riichi/s1.svg",
  "assets/faces/riichi/a1.svg",
  "assets/faces/riichi/a2.svg",
  "assets/faces/riichi/a3.svg",
  "assets/faces/riichi/b0.svg",
  "assets/faces/riichi/o0.svg",
  "assets/faces/riichi/c0.svg",
  "assets/faces/riichi/LICENSE.md",
] as const;

/** The one address people are given for the rule sheet; it always opens the newest PDF. */
export const BOOKLET_LINK = "/singapore-rules";
/** The Riichi rule sheet's address, and its folder in `site/`. */
export const RIICHI_BOOKLET_LINK = "/riichi-rules";
export const RIICHI_BOOKLET_DIR = "booklet-riichi";

export interface Booklet {
  /** The published path, `booklet/<name>-vN.N.pdf`. */
  readonly path: string;
  /** `1.4` */
  readonly version: string;
  /** `1.5 MB` */
  readonly size: string;
}

/** The newest rule sheet in `site/<folder>/` (by the version its file name ends in), or null if there is none. */
export async function newestBooklet(root: string = SITE, folder = "booklet"): Promise<Booklet | null> {
  let best: { name: string; major: number; minor: number } | null = null;
  const dir = join(root, folder);
  const names = await readdir(dir).catch(() => [] as string[]);
  for (const name of names) {
    const match = /-v(\d+)\.(\d+)\.pdf$/.exec(name);
    if (match === null) continue;
    const major = Number(match[1]);
    const minor = Number(match[2]);
    if (best === null || major > best.major || (major === best.major && minor > best.minor)) best = { name, major, minor };
  }
  if (best === null) return null;
  const bytes = (await stat(join(dir, best.name))).size;
  return { path: `${folder}/${best.name}`, version: `${best.major}.${best.minor}`, size: `${(bytes / 1e6).toFixed(1)} MB` };
}

function parseOut(argv: readonly string[]): string {
  const index = argv.indexOf("--out");
  if (index >= 0 && argv[index + 1] !== undefined) return resolve(argv[index + 1]!);
  return join(ROOT, "dist-site");
}

async function walk(dir: string, base = ""): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(join(dir, base), { withFileTypes: true })) {
    const path = base === "" ? entry.name : `${base}/${entry.name}`;
    if (entry.isDirectory()) files.push(...(await walk(dir, path)));
    else files.push(path);
  }
  return files;
}

export async function buildSite(outDir: string): Promise<string[]> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const written: string[] = [];
  for (const file of await walk(SITE)) {
    await mkdir(dirname(join(outDir, file)), { recursive: true });
    await cp(join(SITE, file), join(outDir, file));
    written.push(file);
  }
  for (const file of BORROWED) {
    await mkdir(dirname(join(outDir, file)), { recursive: true });
    await cp(join(APP, file), join(outDir, file));
    written.push(file);
  }
  await publishBooklet(outDir, written);
  return written.sort();
}

/** Fill the rule sheet's version and size into the page and write the redirect to its newest PDF. */
async function publishBooklet(outDir: string, written: string[]): Promise<void> {
  const page = join(outDir, "index.html");
  const html = await readFile(page, "utf8");
  const booklet = await newestBooklet();
  if (booklet === null) {
    if (/\{\{booklet-/.test(html)) throw new Error("index.html names the rule sheet, but site/booklet/ has no PDF ending in -vN.N.pdf");
    return;
  }
  const riichi = await newestBooklet(SITE, RIICHI_BOOKLET_DIR);
  let filled = html.replaceAll("{{booklet-version}}", booklet.version).replaceAll("{{booklet-size}}", booklet.size);
  if (riichi !== null) filled = filled.replaceAll("{{riichi-booklet-version}}", riichi.version).replaceAll("{{riichi-booklet-size}}", riichi.size);
  else if (/\{\{riichi-booklet-/.test(filled)) throw new Error("index.html names the Riichi rule sheet, but site/booklet-riichi/ has no PDF ending in -vN.N.pdf");
  await writeFile(page, filled);
  // A redirect, so the link never changes and a saved file keeps the name with its version.
  const redirect = (link: string, path: string) => `${link} /${path} 302\n${link}/ /${path} 302\n`;
  await writeFile(join(outDir, "_redirects"), redirect(BOOKLET_LINK, booklet.path) + (riichi === null ? "" : redirect(RIICHI_BOOKLET_LINK, riichi.path)));
  written.push("_redirects");
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = parseOut(process.argv.slice(2));
  const files = await buildSite(out);
  console.log(`Built the landing page: ${files.length} files into ${out}`);
}
