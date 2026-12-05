/**
 * The closed alphas, one per style (docs/SG-ALPHA.md, docs/RIICHI-ALPHA.md).
 *
 * Each track has its own release numbers (`sg-alpha.N`, `riichi-alpha.N`), its
 * own docs (`TESTING.md` and `RELEASES.md`), its own tester page and its own
 * WhatsApp group. The tools (`tester-guide.ts`, `release-prep.ts`,
 * `build.ts`) read this list, so a new style's alpha is one more entry.
 * A dev tool: nothing the game runs imports it.
 */

import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");

export interface AlphaTrack {
  readonly id: "singapore" | "riichi";
  /** The release name's stem: `sg-alpha` gives `sg-alpha.3`. */
  readonly prefix: string;
  /** How the style is named to players: `Singapore`. */
  readonly style: string;
  /** Its docs folder, relative to the repository: `TESTING.md` and `RELEASES.md` live there. */
  readonly docs: string;
  /** The committed tester page, absolute. */
  readonly page: string;
  /** Where `dist/` gets its WhatsApp texts, relative to the repository. */
  readonly out: string;
  /** The tester page's public address. */
  readonly pageUrl: string;
  /** False once the alpha is over (the page stays up, saying so). */
  readonly running: boolean;
}

export const SINGAPORE: AlphaTrack = {
  id: "singapore",
  prefix: "sg-alpha",
  style: "Singapore",
  docs: "docs/alpha",
  page: join(ROOT, "site", "alpha", "index.html"),
  out: "dist/alpha",
  pageUrl: "https://www.mah-jong.workers.dev/alpha",
  running: false,
};

export const RIICHI: AlphaTrack = {
  id: "riichi",
  prefix: "riichi-alpha",
  style: "Riichi",
  docs: "docs/alpha/riichi",
  page: join(ROOT, "site", "alpha", "riichi", "index.html"),
  out: "dist/alpha/riichi",
  pageUrl: "https://www.mah-jong.workers.dev/alpha/riichi",
  running: true,
};

/** The running alpha first: the app's label on int-dev follows the first track that has a release. */
export const TRACKS: readonly AlphaTrack[] = [RIICHI, SINGAPORE];

/** The track a `--style` argument names. */
export function trackNamed(id: string): AlphaTrack {
  const found = TRACKS.find((track) => track.id === id);
  if (found === undefined) throw new Error(`no alpha for style "${id}" (${TRACKS.map((track) => track.id).join(", ")})`);
  return found;
}

/** The track a release name belongs to (`riichi-alpha.2` is Riichi's). */
export function trackOf(release: string): AlphaTrack | null {
  return TRACKS.find((track) => new RegExp(`^${track.prefix}\\.\\d+$`).test(release)) ?? null;
}

export function docsPath(track: AlphaTrack, file: "TESTING.md" | "RELEASES.md"): string {
  return join(ROOT, track.docs, file);
}
