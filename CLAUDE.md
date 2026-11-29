# CLAUDE.md — int-maj

International Mahjong: all your favourite mahjong styles in one place, on a 3D
table in the browser against three bots or friends. Today it plays one style,
**Western** mahjong, by the rules of *The Game of Mah Jong Illustrated*; that
is what "the rules" and "the books" mean below. Other styles (Singapore, Hong
Kong, ...) will come later, each with its own dedicated source material. Say
*style* for these, never *variant*; `src/core/kernel/style.ts` and `docs/ENGINE.md`
("Styles") hold the concept and the restructuring plan. Goal and phases: `docs/PLAN.md`.

## Rule authority — the owner-designated primary scan

Two printed sources form the rules framework, in this order:

1. ***The Game of Mah Jong Illustrated*** (primary, normative). It governs
   every rule, tile, deal, wall, replacement, turn, call, win, ground score,
   payment and exception, and it overrides every conflicting prior decision,
   transcription, test or document.
2. ***The Mah Jong Player's Companion*** (supplement). It extends the primary
   source with its larger special-hand catalogue and its tiers. **Owner ruling,
   2026-11-11:** for the special-hand catalogue (which hands exist, their
   composition, tier and fishing figure) the Companion governs wherever both
   books print a hand; everywhere else it applies only where the primary book
   is silent. A table can also play with the Companion's hands only
   (`rules/RULES.md` Part III §5), and then shows nothing from the Illustrated.

**The rule documents and book pages are not in this repository.** This
repository is public; everything that quotes or reproduces the books lives in
the private repository **`tslays/int-maj-rules`**, under the same `rules/`
layout, so every `rules/...` path in this repository's code, tests and docs
names a file there. It holds `rules/RULES.md`, `rules/SOURCE.md`,
`rules/AUDIT.md`, `rules/archive/` (with `ASSUMPTIONS.md`), `rules/tools/`,
and the page images and OCR text in `rules/pages/` (open-book spreads, see
`rules/pages/README.md` there). For day-to-day work the engine
(`src/core/`), its tests and `docs/ENGINE.md` hold the rules as built. When a
task turns on what a rule says, attach the private repository (`add_repo`
`tslays/int-maj-rules`) and clone it beside this one. A change to the rule
documents is a pull request there; the code change is a pull request here.
**Never copy book text, page images, OCR text or long quotations into this
repository**, its issues or its pull requests: cite by `[I p.N]`/`[C p.N]`
and the rule's `R-` number, and say it in your own words. The PDF masters are
the owner's offline backup; `scans/` paths in older documents name them.

`rules/RULES.md` is the single normative framework that records both, with a
provenance tag on every rule (`[I p.N]` primary, `[C p.N]` supplement,
`[A]` recorded assumption). `rules/SOURCE.md` holds the precedence and reading
protocol. Do not preserve a previous choice just because it was
owner-confirmed or already encoded.

Read the actual page, including diagrams, before making rule claims. OCR is a
navigation aid, not authority. Each page image costs a few thousand tokens:
find the page by its `[I p.N]`/`[C p.N]` tag or by searching the OCR text,
then open only that image, never the whole folder or the whole OCR file. Implement the source literally; do not
normalize an odd rule to another mahjong convention. If the source is unclear
or silent, record the exact page, evidence, uncertainty and the narrowest
assumption in `rules/archive/ASSUMPTIONS.md`; never quietly invent a rule.

**The book pages are the owner's copies of copyrighted books.** They live
only in the private `tslays/int-maj-rules`: never make that repository public,
never copy its pages or text into this one or into the app, never share them
elsewhere. This repository's code is all rights reserved (proprietary,
source-visible: public to be read, not reused); `NOTICE.md` lists what is not
covered (third-party art, the font, the sounds) and the names it uses.

## Existing rules and code

The rules reconciliation is complete for slices C1-C9: `rules/RULES.md` is
the normative framework, `rules/AUDIT.md` records the closed rows and the few
deliberately deferred table rulings, and the engine follows the framework.
Everything under `rules/archive/` is historical audit material, not
authority. The archive still holds the recorded assumptions for questions
both books leave open; read it for provenance, never as a rule source. All of
these are in `tslays/int-maj-rules`.

## Project structure

```
app/          the 3D table: TypeScript modules, type-checked with the engine;
              scripts/build.ts strips their types (no bundler)
  index.html    the page; styles.css is its look
  src/          main (boot, loop, buttons), shared (state), input, hints,
                handbook (the index of all hands), result, menu, report (screens), board (state to tiles, with
                board-wall and board-hand), stage (renderer, camera, motion),
                tiles (tile models), layout (table geometry)
  assets/       tile faces and icons
  vendor/three/ Three.js 0.170
src/core/     the rules engine: pure and deterministic; index.ts and
              game/index.ts are its public surface (re-exports only)
  kernel/       shared by every style: tiles, rng, wall, hand, shape,
                decompose, style (the style list, the `Style` contract and
                its registry); never imports a style's code
    game/       the turn engine: reduce (apply), with deal, draws, legal,
                view and replay working on the draft copy (state, events,
                actions); asks the game's style through `styleFor(state)`;
                bot-level and bot-kit (counts, shanten, acceptance, odds:
                the tools every style's bot shares)
  styles/       index.ts registers every style with the kernel
    western/    the Western style: index.ts (`westernStyle`), patterns/
                (the catalogue), match, score, fishing, check, arrange
      game/     hands, settle, extras (fishing, Goulash, reshuffle, false
                Mah Jong), closest and odds (hints), describe, bot and
                bot/ (plan, targets)
    singapore/  the Singapore style (offered on the start screen): index.ts
                (`singaporeStyle`), options (house rules), hand-state, tai,
                play (claims, wins, settlement), payments (instant),
                liability (paying for all), bot and bot/ (plan, defence)
src/table/    the table service: sessions, bots, saving, `routeApi`
src/worker/   the Cloudflare Workers: files a problem report as a GitHub issue,
              hosts online rooms (room-object, in its own Worker), and keeps
              the anonymous play statistics (docs/ANALYTICS.md)
src/cli/      the console table
bin/          command-line entry points: check, play, replay
scripts/      build, preview, smoke test, the next release tag
              (release-prep; `--alpha` for the Singapore alpha), the alpha
              tester page (tester-guide) and art generators (scripts/art/)
site/         the landing page (www): one static page and its screenshots,
              built by scripts/build-site.ts into dist-site/
test/         core/ (kernel/, styles/western/), table/, cli/, app/, scripts/,
              site/, helpers/ - mirroring the source
docs/         PLAN, APP, ENGINE and ANALYTICS references; alpha/ holds the
              Singapore alpha's tester guide and releases (docs/SG-ALPHA.md)
```

Layers only call downwards: `app` -> `src/table` -> `src/core`; `src/worker`
(the server code: the Report button and online rooms) also sits on
`src/table`. The app talks
to the game only through `routeApi` (via `src/table/local.ts`) and receives
`viewFor` projections and per-seat event text, never a `GameState` and never
another seat's concealed tile. Put new code in the layer that owns it and its
test in the matching `test/` folder.

## Interim: local workflow (since 2026-11-28)

While GitHub access is limited, sessions run **locally** on the owner's Mac.
This section overrides every conflicting rule in "Workflow" below (cloud only,
finish pushed, autonomous delivery, auto-merge) until the owner ends it.

- **Clones:** `~/Documents/int-maj` and, for the rule documents,
  `~/Documents/int-maj-rules` (private; use it instead of `add_repo`).
- **Claude never pushes** and has no GitHub access. The owner pushes branches
  and opens pull requests from their own terminal or github.com. `main` on
  GitHub rejects direct pushes: push branches only, and leave the ruleset on.
- **Order for a change:**
  1. Work on a new `claude/...` branch; commit after `npm test` and
     `npm run typecheck` (plus `npm run smoke` for `app/` changes, and
     `npm run golden` after restructuring `src/core/`).
  2. For a visual change, `npm run build` and upload a preview, which leaves
     the live int-dev unchanged (the command CI uses; not yet tried locally):
     `npx --yes wrangler@4.158.0 versions upload --env dev --preview-alias <name>`
     gives `https://<name>-int-dev.mah-jong.workers.dev`.
  3. The owner checks it on their phone **before** it goes live: int-dev is a
     tester site.
  4. The owner pushes the branch and opens a pull request. If `Tests and build`
     runs and passes, the owner merges on github.com, which should deploy
     int-dev; afterwards bring local `main` in line with `origin/main`, first
     checking that no local-only work would be lost.
  5. If the checks do not run, leave the pull request open. On the owner's OK,
     merge into local `main`, and deploy only when they say so.
- **Manual int-dev deploy**, from a clean local `main`, in CI's order (rooms
  Worker first):
  `npm run build`, then
  `npx --yes wrangler@4.158.0 deploy -c wrangler.rooms.jsonc --env dev`, then
  `npx --yes wrangler@4.158.0 deploy --env dev`.
- **Never run `npm run deploy` for this:** it has no `--env dev`, so it
  publishes to the Western testers' site `int`. Releasing there is a separate,
  explicit decision by the owner.
- **Backups:** the `post-commit` and `post-merge` hooks in both clones run
  `~/bin/int-maj-backup.sh`, which writes a `git bundle --all` of each into
  iCloud Drive (`Z_GIT_BACKUP/bundles/`, one per day, last 14 kept).
  Uncommitted work is not in it. Hooks and script are not part of the
  repository, so set them up again after a fresh clone. Restore with
  `git clone <file>.bundle`.

## Workflow

The full workflow is `docs/WORKFLOW.md`. The rules every session follows:

- **Cloud only:** every session is a Claude cloud session in the `int-maj`
  environment, on a fresh clone of `main`; there is no local copy anywhere.
  Run `git pull` if the session has been open a while. Node 24 or later
  (`.nvmrc`) is required; the SessionStart hook in `.claude/settings.json`
  already put it first on PATH, and `npm test` refuses older ones.
- **Finish pushed:** a cloud container is discarded, so nothing finished may
  stay uncommitted or unpushed.
- **Always report the pull request:** every reply that mentions a pull request
  gives its number and full URL (`https://github.com/<owner>/<repo>/pull/<n>`),
  every time, including follow-ups and status updates, not only the first one.
  For a visual pull request, also give its preview link for testing
  (`https://pr-<number>-int-dev.mah-jong.workers.dev`), every time, and say
  whether it is live yet: it appears only after `Tests and build` passes and
  the preview job deploys it.
- Run `npm test` (under a minute) and `npm run typecheck` before every
  commit; Node only strips types, so the type check is the only thing that
  reads them. After restructuring `src/core/` (the kernel / style split),
  also run `npm run golden` (under two minutes): its recorded games and the
  saved-game fixtures in `test/core/kernel/golden-traces.test.ts` must pass
  unchanged. After changing anything under `app/`, also run `npm run smoke`
  (the built app in headless Chromium, a few minutes). `npm run dev` builds
  and serves the app; review boards
  (`/?state=turn|claim|wait|fishing|botfishing|announce|selfdraw|ron|win|special|limit|drawn|result|goulash|claims|sgresult|sgkong|sgbite|sgthrow`) and
  `/?phone` show a screen without playing to it.
- **Deliver autonomously** (owner-authorized, `docs/WORKFLOW.md` "Autonomous
  delivery loop"): on the session's `claude/...` branch, open a pull request
  (its preview link is in the `Preview (PR link)` run summary), then by kind
  of change:
  - *Non-visual* (engine, rules, docs, tests, CI): enable auto-merge (GitHub
    MCP `enable_pr_auto_merge`, squash) and end the session; do not poll for
    CI or deploy. If auto-merge cannot be enabled, wait for green and
    squash-merge as before.
  - *Rule documents* (a pull request in `tslays/int-maj-rules`, e.g. an owner
    ruling written down): that repository has no CI, so squash-merge it
    yourself straight after opening it (owner ruling 2026-11-22).
  - *Visual* (anything the player sees or hears): report the preview link and
    leave the PR open; the owner checks it on their phone and sends
    corrections into the same session. Merge only when the owner says so.
  - *Release to testers:* the owner creates a GitHub release with a new tag
    `v*` on a green `main` commit, with notes GitHub generates from the
    merged PRs; it is the only way testers get a new build. No hand-written
    notes, PDF or WhatsApp message (public beta: fixes ship as they are
    ready), so a PR title says what a player sees, and each PR gets one label
    for the notes (`.github/release.yml`): `enhancement`, `change`, `bug` or
    `internal`. Name it in the template's `Label (release notes):` line:
    the required check `Release-notes label` adds it from there when the PR
    opens without one, and fails only if no single label can be read.
    Sessions cannot push tags (403); asked for the next tag, give it from
    `npm run release-prep`. The build takes its version from the tag, so
    there is nothing to bump: `package.json` stays at `0.1.0-dev`.
  - *Singapore alpha (sg-alpha, until the public launch, docs/SG-ALPHA.md):*
    the closed-group flow is back for the Singapore testers only. They play
    on int-dev, with no tags: `/release` (`.claude/skills/release/SKILL.md`,
    only when the owner asks) writes the `## sg-alpha.N` section of
    `docs/alpha/RELEASES.md` and the round's guide in `docs/alpha/TESTING.md`,
    regenerates the tester page `site/alpha/` (`npm run tester-guide`) and
    hands the owner the WhatsApp message. The int-dev label then reads
    `sg-alpha.N` (`sg-alpha.N+` after later merges). Western releases on
    `int` stay tag-only, as above.
  - *Keep `main` tester-safe during the alpha:* int-dev is a tester site now,
    so every merge reaches the Singapore testers within minutes. A visual PR
    merges only once the owner has looked at its preview (as always), and
    nothing half-finished merges unless no player can reach it. If a merge
    breaks int-dev, roll it back at once in Cloudflare (Workers & Pages ›
    `int-dev` › Deployments › Rollback), then fix forward with a PR
    (`docs/WORKFLOW.md`, "Rolling back").
  Sites: green pushes to `main` deploy to https://int-dev.mah-jong.workers.dev
  (`Deploy dev (int-dev)`); testers are on https://int.mah-jong.workers.dev,
  which changes only on a `v*` tag (`Deploy testers (int)`). The landing page
  https://www.mah-jong.workers.dev (`site/`, `Deploy landing page (www)`)
  follows `main` and its Play button opens the tester site; a pull request
  that touches it gets `https://pr-<number>-www.mah-jong.workers.dev` too.
  This relies on
  owner settings "Allow auto-merge" and a `main` ruleset requiring
  `Tests and build`.
- **Keep tool output small:** `git log --oneline` with a range or `| head`;
  GitHub list calls with a small `perPage` and only the `fields` needed (or
  `minimal_output`); a squash-merge message is the PR title plus two or three
  lines, never a list of every intermediate step.
- The look is the game's own: Riichi City is the quality bar, but never copy
  another app's art, tiles, characters, sounds or distinctive look.
- **No browser tooltips.** Never set a `title` on an element, as an attribute
  or a property: the browser would pop its box up on hover. That includes an
  image's or an SVG's, and an SVG `<title>` element. `test/app/no-tooltips.test.ts`
  and the smoke run enforce it. Only a design that explicitly calls for a
  native tooltip may add one, and that exception is recorded here.

## Engineering invariants

- `src/core/**` stays pure: no I/O, clock, `Math.random` (use seeded RNG), or
  network; zero runtime dependencies. `src/table/**` is pure too, apart from
  the storage handle `local.ts` is given. The only packages are dev tools
  (`typescript`, `@types/node`, `playwright`); nothing the game runs may
  import one.
- Hand-pattern data stays declarative; matching logic stays generic rather
  than accumulating hand-specific `if` cases. Declared melds are fixed sets
  in every decomposition.
- The table's geometry lives in `app/src/layout.ts` as plain numbers, so
  `test/app/layout.test.ts` can prove that discards, walls, hands and melds
  never overlap; extend that test with any new table furniture.
- Keep positive and negative tests for implemented patterns. When a pattern or
  rule is corrected from the primary source, update its tests and citations
  too.
- Run the relevant test or scenario after behavioral changes; report honestly
  whether the tested tree includes uncommitted work.

## Interpretation discipline

The source is for the Western style; do not substitute another style's
rules, and never use the books' description of "the Chinese game" (owner
ruling 2026-11-23: not part of the Western game). Interface references may guide presentation only, never rule semantics.
