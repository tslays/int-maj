/**
 * The Singapore rule sheet: the club booklet as one PDF (© int-maj, CC BY-NC
 * 4.0), printed by `rules/tools/print-booklet.js` in the private
 * `tslays/int-maj-rules`, its hidden metadata stripped, and published as
 * `site/booklet/<name>-vN.N.pdf` with its version at the end of the file name.
 * The landing page gives the newest one a stable link, `/singapore-rules`
 * (`scripts/build-site.ts`), so the app always opens the current version.
 *
 * Linked from How to play (the "The whole rule sheet" card, and the foot of
 * the Rules tabs) and from the course's last card (`books.ts`, Go deeper).
 */
export const SINGAPORE_RULES_URL = "https://www.mah-jong.workers.dev/singapore-rules";

/**
 * The Riichi rule sheet: the club booklet of `rules/riichi/club` (draft 0.3,
 * © int-maj, CC BY-NC 4.0), published as `site/booklet-riichi/<name>-vN.N.pdf`
 * at the stable link `/riichi-rules` (owner, 2026-12-04). Linked from the
 * Riichi course's last card and the foot of How to play's Rules tabs (Go deeper).
 */
export const RIICHI_RULES_URL = "https://www.mah-jong.workers.dev/riichi-rules";
