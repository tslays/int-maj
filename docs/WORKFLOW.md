# Workflow

How the project is worked on: entirely in Claude Code cloud sessions (from
claude.ai/code, the desktop app or the iPhone), in the `int-maj` cloud
environment. There is no local copy on any machine (since 2026-11-09).

## One source of truth

GitHub's `main` branch is the only copy of the project. Each cloud session
clones it fresh, works on its own `claude/...` branch and delivers through a
pull request:

```
 prompt -> cloud session (fresh clone) -> claude/... branch -> pull request
                                                                   |
                                   GitHub Actions: types, tests, build, preview
                                                  |                          |
                                                  | green: squash-merge      v run summary: preview link
                                                  v                            (pr-N-int-dev, never `int`)
        main -> tests, build -> Deploy dev (int-dev) -> https://int-dev.mah-jong.workers.dev
        tag v* -> tests, build -> Deploy testers (int) -> https://int.mah-jong.workers.dev
```

Two sites: **int-dev** is the development site (every green push to `main`,
plus a preview link per pull request); **int** is the tester site, which
changes only when a release tag is pushed.

Everything a session needs for the code is in this repository: the code, the
tests and the deploy (`.github/workflows/test.yml`). The rule framework
(`rules/RULES.md` and its audit), the book pages and their OCR text are in the
private repository `tslays/int-maj-rules`, under the same `rules/` paths; a
session attaches it (`add_repo`) only when a task turns on what a rule says.

The `int-maj` cloud environment (personal, linked to this repository) allows
the package registries and the live sites, so a session can confirm a deploy.
It needs no setup script: the game has no dependencies, and the SessionStart
hook picks Node 24 and installs the dev-only tools (the type checker and the
smoke test's browser driver; the container already has a Chromium for it).

## A session, start to finish

1. **Start:** `git pull` before changing anything, so you work on what the
   last session pushed. Node must be 24 or later (`.nvmrc` names it; `npm
   test` stops with a clear message on an older Node). Cloud containers
   default to Node 22 but ship 24: the SessionStart hook
   (`.claude/hooks/session-start.sh`) puts the `.nvmrc` Node first on PATH
   for the whole session and runs `npm ci` if the dev tools are missing, so
   nothing needs doing by hand.
2. **Work:** one task per session. Two sessions may run at once only if they
   do not change the same files.
3. **Check:** `npm test` and `npm run typecheck` pass. After a change under
   `app/`, `npm run smoke` passes too (the built app in headless Chromium, a
   few minutes). For anything visible, look at it with `npm run dev` - review
   boards (`/?state=...`) and `/?phone` help.
4. **Finish:** commit with a descriptive message and push. Never leave
   finished work uncommitted on one device while continuing on another.

## Autonomous delivery loop

The owner has authorized this in advance; a session does it without asking
and does not stop at "pushed to a branch". A cloud session works on the branch
it is given (`claude/...`), so delivery is a pull request:

1. `npm test` and `npm run typecheck` pass locally (the hook has already
   picked Node 24 and installed the type checker).
2. Commit, push the branch, open a pull request into `main`. Fill in
   `.github/pull_request_template.md` and delete the sections that do not
   apply (no `Closes #` without an issue, no Preview line for a non-visual
   change, no Rules section without a rule change). Once the pull request
   number is known, edit its body so the Preview line carries the real link.
   The squash-merge message stays the title plus two or three lines, not the
   template. The pull request gets
   a preview link (`pr-<number>-int-dev...workers.dev`), shown in the run
   summary of its `Preview (PR link)` job, not as a comment.
   Every reply to the owner names the pull request by number and full URL
   (`https://github.com/<owner>/<repo>/pull/<number>`), each time it comes up.
   For a visual change, also give the preview link
   (`https://pr-<number>-int-dev.mah-jong.workers.dev`) for testing, each time,
   and whether it is live yet.
3. Then the route depends on the kind of change:
   - **Non-visual** (engine, rules, docs, tests, CI): enable auto-merge
     (GitHub MCP `enable_pr_auto_merge`, squash) and end the session. Do not
     poll for CI or the deploy. If auto-merge cannot be enabled (repository
     setting off), fall back to watching `Tests and build` and squash-merging
     it when green, as below.
   - **Rule documents** (a pull request in `tslays/int-maj-rules`, such as an
     owner ruling written into `rules/RULES.md`): that repository has no CI,
     so squash-merge it right after opening it; do not leave it for the
     owner (owner ruling 2026-11-22).
   - **Visual** (anything the player sees or hears): report the preview link
     and leave the pull request open. The owner looks at it on their phone
     and sends corrections into the same session; merge only when the owner
     says so.
   - **Release to testers:** the owner creates a GitHub release on a `main`
     commit whose CI is green, typing a new tag `v*` and letting GitHub
     generate the release notes from the merged pull requests, whenever
     enough has merged. There is no release session, no release-notes pull
     request, no PDF and no WhatsApp message: since the public beta, fixes
     ship as soon as they are ready. Those notes are the pull request titles,
     so a title says what a player sees, not code words, grouped by label
     (`.github/release.yml`): every pull request gets exactly one of
     `enhancement` (New), `change` (Changed), `bug` (Fixed) or `internal`
     (docs, CI, tests, workflow: left out of the notes). The required check
     `Release-notes label` (`.github/workflows/labels.yml`) adds the label
     itself when a pull request opens without one, taking it from the
     description's `Label (release notes):` line when that names exactly
     one; otherwise it stays red, and auto-merge waits, until a pull request
     has exactly one. Sessions
     cannot push tags (the push gets a 403); asked for the next tag, a session
     gives it (`npm run release-prep` prints it with the `main` commit) and the
     owner pushes it. Nothing is bumped first: the build reads its version
     from the tag (`scripts/build.ts`), and `package.json` stays at
     `0.1.0-dev`. The tag's own run repeats the tests, the build and
     the three smoke parts; `Deploy testers (int)` waits for all of them, so a red
     commit never reaches testers. In the release form, tick **Set as a
     pre-release** while the version is alpha, beta or rc, so GitHub does not
     show it as the stable latest release. The 300-hand soak runs only by
     hand: after a large engine change, run it (Actions › test › Run
     workflow on `main`) before tagging.
   - **Closed alphas (one per style, `scripts/alpha-tracks.ts`):** the
     closed-group flow, for that style's alpha group only (Riichi,
     `riichi-alpha`, running: docs/RIICHI-ALPHA.md; Singapore, `sg-alpha`,
     over: docs/SG-ALPHA.md). They play on int-dev, so there is no tag: when
     the owner asks, `/release riichi` (`.claude/skills/release/SKILL.md`)
     checks `main` (`npm run release-prep -- --alpha riichi`), writes the
     `## riichi-alpha.N` section of `docs/alpha/riichi/RELEASES.md` and the
     round's guide in `docs/alpha/riichi/TESTING.md`, regenerates the tester
     page https://www.mah-jong.workers.dev/alpha/riichi
     (`npm run tester-guide`, which also writes the WhatsApp messages to
     `dist/alpha/riichi/`) and opens it as a docs pull request. Once it
     merges, int-dev's label reads `riichi-alpha.N` (`riichi-alpha.N+` after
     later merges), and the session hands the owner the WhatsApp message.
     Western releases on `int` stay tag-only.
   - **Keep `main` tester-safe during the alpha:** int-dev is a tester site
     while the alpha runs, and every green merge reaches the testers within
     minutes. A visual pull request merges only once the owner has looked
     at its preview (the rule above), and nothing half-finished merges
     unless no player can reach it. If a merge breaks int-dev, roll it back
     (see "Rolling back") and fix forward.
4. Waiting for green by hand: `Tests and build` red means reproduce, fix, push
   again; never skip or disable a test to get green. Green and no unresolved
   review comments: squash-merge into `main` (one commit per pull request; no
   force-push, no history rewriting, no merging someone else's PR). GitHub
   then deletes the merged `claude/...` branch (repository setting
   "Automatically delete head branches"); the pull request keeps its history
   and can restore the branch.
5. The push to `main` runs `Deploy dev (int-dev)`; it never changes the tester
   site. Check it only when the task is about the deploy; if it fails, say so
   and why, and do not retry blindly.
6. Report what shipped. A session on `main` directly skips steps 2 and 4.

Owner settings this relies on: **Allow auto-merge** (Settings > General) and a
ruleset on `main` that requires the checks `Tests and build`, `Release-notes
label` and `No book text`. Without the first, sessions fall back to merging by
hand; without the second, auto-merge would merge at once without waiting for
them. The smoke parts are deliberately not required (see below).

Stop and ask only for: a failing check you cannot fix, merge conflicts that
need a product decision, or anything outside the ordinary (force-push,
deleting branches or history, changing the Cloudflare token or secrets).

## Going live

- **Development site, https://int-dev.mah-jong.workers.dev:** every push to
  `main` whose tests and build pass is deployed by `Deploy dev (int-dev)`,
  usually a few minutes after the push.
- **Pull-request previews:** every pull request from this repository that
  changes something a player sees gets
  `https://pr-<number>-int-dev.mah-jong.workers.dev` (the `Preview (PR link)`
  job uploads a version of `int-dev` and shows the link in its run summary,
  not as a comment, so no notification mail). A preview never touches `int`.
  "Something a player sees" is decided by the `Changes` job from the pull
  request's files: `app/`, `site/`, `src/worker/`, `src/table/course*.ts`
  (the course's lesson data: the coach's words, which the app shows),
  `wrangler*.jsonc`, `scripts/build.ts`, `scripts/build-site.ts` or
  `.github/actions/deploy/`.
  Any other pull request (docs, engine, tests, CI) shows the preview job as
  skipped, and the `Changes` run summary says why.
- **Tester site, https://int.mah-jong.workers.dev:** deployed by
  `Deploy testers (int)` only when a tag `v*` is pushed, or when the workflow
  is run by hand (`workflow_dispatch`) on a tag ref, which re-deploys or rolls
  back to that tag. Merges to `main` never move it. The URL stays `int`
  because installed home-screen apps and saved games belong to the address.
- **Landing page, https://www.mah-jong.workers.dev:** the static page in
  `site/` (built by `npm run build:site` into `dist-site/`), served by its own
  assets-only Worker `www` (`wrangler.site.jsonc`). `Deploy landing page (www)`
  publishes it on every green push to `main`; it only links to the tester
  site, so it needs no tag. The `Preview (PR link)` job also uploads it, as
  `https://pr-<number>-www.mah-jong.workers.dev`, shown in the same run summary. Cloudflare uploads versions only to a Worker that exists, so there is no
  landing page preview until the first `Deploy landing page (www)` run on `main`
  has created `www`; until then the summary says so and the job stays green.
  **The Singapore rule sheet** is the one PDF in `site/booklet/`, named after its
  version (`...-v1.4.pdf`). The build gives it one stable link,
  `https://www.mah-jong.workers.dev/singapore-rules` (a redirect to the newest
  PDF), and fills its version and size into the page, so players are given that
  link once and never a file. To publish a new version: print it in the private
  `tslays/int-maj-rules` (`rules/singapore/README.md`, "Publishing the booklet"),
  put the new PDF in `site/booklet/`, delete the old one, and open a pull request
  (label `internal`). `test/site/site.test.ts` fails if there is more than one PDF
  or the link would not resolve.
- One build per run: the `Tests and build` job type-checks, tests, builds
  `dist/` and uploads it; the deploy and preview jobs publish exactly that
  folder through `.github/actions/deploy`.
- The `Smoke (...)` jobs run `npm run smoke`
  beside it on every push to `main` and on release tags, and on a pull
  request only when it changes `app/`, `src/`, `scripts/build.ts`,
  `scripts/smoke.ts`, `scripts/preview.ts`, `package.json`,
  `package-lock.json` or `.nvmrc` (the `Changes` job; a change to the
  workflow files alone is exercised by the push to `main`), one part each
  (`npm run smoke -- --part <name>`; with no `--part`, every part in a row),
  so the parts run side by side instead of one long run. `scripts/smoke.ts`
  builds the parts and the `Changes` job reads them (`npm run smoke -- --list`)
  into the job matrix: the shared screens (`screens-*`), and per style its
  review boards (`boards-<style>`), its games (`play-<style>-<name>`) and its courses
  (`course-<course>`), boards and lessons cut into parts of a few minutes
  (`BOARDS_PER_PART`, `LESSONS_PER_PART`). A new style is a type error in
  `STYLE_SMOKE` until it has its entry; a new board or lesson joins its
  style's parts by itself. Nothing in the workflow changes.
  They are not required checks on pull requests (auto-merge does not wait
  for them, so the run on `main` is the one that catches a broken app); look
  at them after changing `app/`. On a tag, the tester deploy waits for every
  part. The Chromium download is cached per Playwright version.
- `No book text` (`.github/workflows/book-text.yml`) runs `check-quotes.py`
  from `tslays/int-maj-rules` on the code and docs of every pull request and
  push to `main`, and on the issues, pull requests and comments too weekly
  (Mondays) or when run by hand (Actions › book-text › Run workflow).
  It needs the secret `RULES_REPO_TOKEN` (a fine-grained token, contents read
  on `tslays/int-maj-rules` only); without it the job passes with a notice.
  Its log names where a match is, never the words.
- A failing test means nothing is published.
- Dependabot (`.github/dependabot.yml`) opens at most one pull request a
  month that moves the workflow's actions to their current versions; the
  owner merges it once its checks are green. npm packages are not included.
- A tag is the only way testers get a new build.
- Installed copies on phones update the next time they open.
- Sessions run autonomously and may merge their own finished, tested work into
  `main` (or open and merge a pull request) without asking first. The owner
  has given this permission in advance; it covers ordinary merges, which
  deploy to `int-dev` on green CI, and not force-pushes or rewriting shared history.
- `npm run deploy` publishes the tester site `int` by hand from a machine logged in with
  `npx wrangler login`; with no local copy it is not used.

### Hotfixes while the engine is being restructured

The engine is being split into a shared kernel and one module per style
(Western today; Singapore and others later, see `docs/ENGINE.md` "Styles").
Testers keep getting Western fixes the usual way throughout:

- **`main` stays releasable.** Every restructuring step changes no behaviour
  and proves it: `npm run golden` (the recorded games and saved-game
  fixtures in `test/core/kernel/golden-traces.test.ts`) must pass unchanged. A new
  style's code can live on `main` only while no player can reach it: no style
  picker and no default other than `western` until the owner says the style
  is ready.
- **Normal hotfix:** an ordinary pull request on `main`, then a tag on `main`
  as usual. The release also carries whatever restructuring merged since the
  last tag, which plays identically.
- **Emergency exit, only if `main` is ever not releasable:** the owner makes
  `release/<last tag>` from the last tag (sessions can push only their own
  `claude/...` branch). The fix lands on `main` first as a pull request, so it
  is never lost, and is then cherry-picked onto the release branch. The owner
  creates the release with its tag on that branch: `Deploy testers (int)`
  fires on any `v*` tag, whatever branch the commit is on.

### Rolling back

Running the `test` workflow by hand on an older tag (Actions › test › Run
workflow, pick the tag) re-deploys that release to the testers, but it
repeats the tests and the smoke first: about 5 minutes. In an emergency, roll
back at once in Cloudflare instead: Workers & Pages › `int` › Deployments ›
Rollback on the previous version (or `npx wrangler@4.158.0 rollback` with the
token). That brings back the earlier build without CI; the next tag or run by
hand deploys over it as usual. The rooms Worker (`int-rooms`) is separate: roll it back too
only if the bad release changed it.

**int-dev (the Singapore alpha site):** Cloudflare › Workers & Pages ›
`int-dev` › Deployments › Rollback on the last good version brings it back at
once. The next green merge to `main` deploys over it, so fix forward with a
pull request (or revert the bad one) before anything else merges. Its rooms
Worker (`int-rooms-dev`) rolls back the same way, only if the bad merge
changed it.

## What is not in the repository

| What | Where | Why |
| --- | --- | --- |
| The book PDFs | the owner's own offline backup | masters; sessions read the page images and OCR text in `tslays/int-maj-rules` |
| The rule framework, page images, OCR text | private `tslays/int-maj-rules` (`rules/...`) | they quote and reproduce copyrighted books; this repository is public |
| Saved games | each device's browser | a game belongs to the device it is played on |
| Anything a session must remember | `CLAUDE.md`, not Claude's memory | memory notes stay on one machine; a cloud session never sees them |
| `dist/`, `.wrangler/` | wherever they are built | generated; never committed |

## The Cloudflare token

The deploy job uses the repository secret `CLOUDFLARE_API_TOKEN`, a
Cloudflare API token from the "Edit Cloudflare Workers" template (Workers
permissions on the owner's account only). It expires on **2027-11-08**: the
deploy job then fails. Create a new token the same way, replace the secret
(GitHub > Settings > Secrets and variables > Actions), and re-run the job.
Never paste a token into a chat, a file or a screenshot; if one leaks, roll it
in Cloudflare and replace the secret.

## Problem reports

The app's Report button posts to `/api/report` on its own site, and the
Worker (`src/worker/`) files the report as an issue labelled `report` in this
repository. Sessions read those issues with the GitHub tools and replay them
with `npm run replay` (`docs/APP.md`, "Report a problem").

### Handling a wave of reports

Testers send reports in batches. The way that worked for alpha.7 (#118-#122):

1. **Triage first, in one session.** Read every new `report` issue: the note,
   the hand and the house rules. Check whether each is already fixed since the
   last tag (`git log v0.1.0-alpha.N..origin/main`). **Also fetch every photo**
   the issue names (up to 3 per issue, with `GET /api/report-photo/<key>`, see
   "Reading a photo back" below). Photos always come with triage: they show
   the problem the note describes, so a report is not sorted without them.
   `/issue N` (one report) or `/issue` (every open issue) runs this triage
   step by step (`.claude/skills/issue/SKILL.md`, with `photos.sh` to fetch
   and check the photos).
   Read the `Screen:` line first: a report sent from an online room or
   Practice carries this device's own game as its replay, not the one the
   tester saw. `Table:`, `Hands:` and `Integrity:` say where the table stood,
   how each hand ended and whether the replay at `main` is still the game as
   played (`docs/APP.md`, "Report a problem", has every line).
2. **Sort each report** as one of four: *as designed* (answer with the rule's
   page), *needs an owner ruling* (a rule the books leave open, or a design
   choice), *visual*, or *engine*. Ask the owner every ruling up front, in one
   go, before any code.
3. **Plan the wave** (plan mode): one step and one pull request per report, in
   order, non-visual and rule changes first, the largest layout change last.
   Other work may merge alongside it.
4. **One step at a time.** Restart the branch from `main`, build, test, open
   the pull request with `Closes #N`; a visual one waits for the owner's phone
   check and "merge". Draft the reply to the tester; post it only when the
   owner agrees.
5. **Release.** When the wave has merged and CI is green on `main`, the
   owner pushes the next tag. Answering a report, say which tag carries the
   fix, or that it is on `main` and goes out with the next tag.

The Worker needs a GitHub token, set up once by the owner:

1. GitHub > Settings > Developer settings > Fine-grained tokens > Generate
   new token. Repository access: only `tslays/int-maj`. Permissions:
   **Issues: Read and write**, nothing else.
2. Save it as the repository secret `REPORT_GITHUB_TOKEN` (GitHub > the
   repository > Settings > Secrets and variables > Actions).

Every deploy then hands it to the Worker it deploys (`int-dev` on the next
push to `main`, `int` on the next tag); pull-request previews use the one
`int-dev` holds. The token can only read and write this repository's issues.

**No report is lost when GitHub cannot take it** (no token yet, an expired or
revoked one, a GitHub outage). The Worker keeps the report, with its photos,
in the same private bucket under `pending/<site>/` (`REPORT_QUEUE` in
`wrangler.jsonc`: `int` or `int-dev`, so the two sites never file one twice),
and the app says it was sent. Every half hour the Worker's schedule
(`triggers` in `wrangler.jsonc`) files the queue, oldest first, as the issues
they would have been, each with a line saying when it was sent. When the token
expires: create a new one, replace the secret and re-run a deploy; the queue
empties within half an hour. Only if the bucket cannot keep it either does the
app say the report could not be sent and offer the share sheet. A queued entry
that cannot be read stays in the bucket and is logged by the Worker
(`src/worker/report.ts`, `fileQueuedReports`).

Reading a photo back (owner-set, once): `GET /api/report-photo/<key>` on a
site returns the photo named in a report issue, but only with the header
`Authorization: Bearer <token>`; anything else gets a 404. The token is the
repository secret `REPORT_PHOTO_TOKEN` (any long random string, for example
`openssl rand -hex 32`), which each deploy hands to its Worker like the
GitHub token. A session gets the same string through its environment's
network secrets for the host `int-dev.mah-jong.workers.dev`. To revoke it,
change the repository secret and redeploy.

Report photos are kept in the Cloudflare R2 bucket `int-maj`, bound to the
Worker as `REPORT_PHOTOS` in `wrangler.jsonc` (both the `int` and `int-dev`
environments). The bucket must stay private: no public access and no custom
domain on it. Photos are kept for 30 days: add a lifecycle rule to the bucket
in the Cloudflare dashboard (R2 > `int-maj` > Settings > Object lifecycle
rules) that expires objects 30 days after creation. Read a photo only from
that dashboard or with `wrangler r2`, using the keys named in the issue.

Every report issue names up to 3 photos, each by key (`Photo 1 of N, in the
private store (not public)`). Triage always reads them: each is fetched with
`GET /api/report-photo/<key>` on `int-dev.mah-jong.workers.dev` (the host a
session has the token for) and looked at before the report is sorted. Check
that the photo is the one the report describes; a repeated image across
different keys means the store is not returning the report's own photo, so
say so rather than sorting from the note alone. The `int` site uses the same
route and needs its own `REPORT_PHOTO_TOKEN`; a 404 from `int` is not proof
the photo is missing.

Play statistics (owner-set, once): `docs/ANALYTICS.md`. The repository
secret `STATS_API_TOKEN` (a Cloudflare token with Account Analytics: Read)
lets `/stats` and `GET /api/stats` read them; the latter opens with the
owner's password `STATS_VIEW_TOKEN` or the maintainer token of the photo route.

## Private material

This repository is public (2026-11). The owner's copies of the copyrighted
books, and the rule documents that quote them, live only in the private
`tslays/int-maj-rules`; they were moved there and removed from this
repository's history. Never copy book text, page images or OCR text back into
this repository, its issues or its pull requests. The build never ships rule
documents or images of pages (`test/table/offline.test.ts` checks it), and
the `No book text` check compares the repository and its GitHub text with the
books (see "Going live" above).
