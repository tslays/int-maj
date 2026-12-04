# Singapore alpha (sg-alpha), 26 Nov – about 10 Dec 2026

The plan agreed with the owner on 2026-11-26. Each step below is one pull request; tick it here in the PR that does it.

## Context

The Singapore style is now on `main`, so it is live on int-dev. It got there in 28 PRs since the last tester tag (`v0.1.0-beta.6`, 22 Nov): the engine, bots, start-screen pick, result screen, instant payments and the 200-unit stack. Testers on `int` and the public landing page have not seen it yet. The owner has a WhatsApp group of alpha testers lined up. The owner wants three things: one onboarding pack so the owner never explains things one by one, a repeatable `/release` that hands the owner the WhatsApp message and updated tester docs each cycle, and a public launch of Singapore on the website in about two weeks.

The owner's decisions (2026-11-26):
- **Alpha site:** testers play on **int-dev** (`https://int-dev.mah-jong.workers.dev`). There are no tags in the alpha: `/release` keeps its own alpha number.
- **Multiplayer:** Singapore online rooms are in scope, in week 1.
- **Docs:** a **web page only**, pinned in the group. The WhatsApp messages link to it.
- **House rules:** the main ones are settable: minimum tai, the tai cap and the starting stack.

Already there and reused (not rebuilt): the Report a problem button, which files a `report` issue with photos and a replay; the `/issue` triage skill; `npm run replay`; PR-label release notes (`.github/release.yml`); `scripts/release-prep.ts`; the int-dev deploy on every green merge; PWA install and the install guide (`app/src/install.ts`); the Singapore rule sheet at `/singapore-rules`. The old `/release` skill and `scripts/tester-guide.ts` were deleted in #289 and #293, but they are in git history and get revived.

## Phase 1: gaps to close before alpha testers (days 1–5)

Each gap is one PR, following the normal workflow (`docs/WORKFLOW.md`). Order = priority.

1. **Done (this plan's PR).** **Reports know the style (blocker).** `src/table/report.ts` writes only Western lines: Goulash, the Western house rules, hint style. Add `Style: singapore` and the Singapore options in force (min tai, cap, stack, the other H-rules) to the report block and the issue title. Make sure `bin/replay.ts` replays a Singapore report, and add a test in `test/` with a recorded Singapore report. Update `.claude/skills/issue/SKILL.md` so its example names the style line.
2. **Done.** **Singapore online rooms.** `src/table/room.ts` already has `style?: StyleId` and `isPlayableStyle`. Wire the room creator's Rules choice through `src/worker/room-object.ts` and `rooms.ts`, and show the style in the lobby and on the join screen. Replace "rooms are always Western" in `docs/APP.md`. Also rename `describeEventFor`, which is imported from the Western style, and add a style-neutral path if Singapore events need one. Cover it with tests next to the existing room tests and with a smoke step.
3. **Done.** **Singapore house rules in Settings › Rules.** Today the Rules tab is hidden for Singapore (`html[data-game="singapore"]`) and `options.ts` is Western-only. Add a Singapore panel with the minimum tai (1/2), the cap (5/10) and the starting stack, kept per device and sent as style options with `/api/new` and room creation. The defaults are the booklet v1.4 values.
4. **Done.** **Help and first-game tips for Singapore.** `app/src/guide.ts` and `tips.ts` have no Singapore content. Add a Singapore help section: what tai are, the instant payments (bites, sets, kongs), animals and flowers, paying for all, and the 15-tile dead wall. Add 3–4 first-game tips, and link to the rule sheet (`/singapore-rules`) from Help. Write it in our own words and run the No book text check.
5. **Done.** **Alpha label on int-dev.** `scripts/build.ts` `buildVersion()` gives `0.1.0-dev` off a tag. Make a non-tag build read the newest alpha number from `docs/alpha/RELEASES.md` (written by `/release`, see phase 3). The label then reads `sg-alpha.3` (or `sg-alpha.3+` after later merges) plus the build id, and reports and the docs use the same number. The Alpha badge is on the Singapore style card on the start screen (the start screen redesign replaced the Rules toggle that #335 badged; `status` in `app/src/game-style.ts`, set to `null` at the public launch).
6. **Done.** **Keep main tester-safe during the alpha.** int-dev is now a tester site. Add one rule to `CLAUDE.md` and `WORKFLOW.md`: a visual PR merges only once the owner has looked at its preview (already the rule), and nothing half-finished merges behind no flag. Plus a note on how to roll int-dev back (Cloudflare › `int-dev` › Rollback).
7. **Done.** **Known gaps written down, not fixed.** List these in the tester page under Known limits: what `src/core/styles/singapore/index.ts` does not yet model (paying-for-all by exposed tai, the hidden eighth flower, a Thirteen Wonders robbing a concealed kong, the Heavenly Hand, kongs on the last tile), and that Hints and All hands are Western-only.

Gate for the first alpha release: 1–5 merged, `npm test`, `npm run typecheck` and `npm run smoke` green, plus a 300-hand Singapore soak (`npm run soak`) and a play-through on the owner's iPhone and in one 2-phone room.

## Phase 1b: known limits fixed before sg-alpha.2

The limits written down in step 7 (and the Known limits of the tester page), each one a PR that takes its line out of `docs/alpha/TESTING.md` when it lands. Tick it here in that PR.

- [x] **A. Heavenly Hand + hidden eighth.** The dealer's win on the dealt tiles scores the limit (S-090). The hidden eighth flower (S-036) is not built: a bonus tile is always set out at once (S-030), so no hand can hold one, and it is off the Known limits.
- [x] **B. Paying for all by exposed tai.** The cases counted by how many tai a player has exposed (S-110-S-114), not only the risky discards (#354).
- [x] **C. All hands for Singapore.** The index of all hands lists every tai element and limit hand the scorer can emit (`TAI_ELEMENTS` in `tai.ts`, shown by `hand-index.ts` and `handbook-singapore.ts`), with its tai, a line and example tiles, and opens from All hands in a Singapore game. A test fails when `tai.ts` can emit an id the index lacks. Hints stay hidden: that is F.
- [x] **D. H-8 kong on the last tile (engine only).** The option (H-8, S-131) to kong the last tile of the wall; the engine only, no screen for it.
- [x] **E. Thirteen Wonders robs a concealed kong.** S-042. A concealed kong opens the rob window when a seat would complete Thirteen Wonders with its tile (the Style hook `robsConcealedKong`; Western says false). The kong is not paid, and every loser, the robbed player included, pays the limit at the self-draw rate (S-102). The Robbing the Kong tai (S-097) is listed but adds nothing to a limit.
- [x] **F. Singapore Hints.** The Hints button, the panel and the hand sheet work in a Singapore game: the scoring targets nearest to your own tiles, each with its tai, the tiles still needed and a chance band, from the bot's planner (`bot/plan.ts`) through the style's `hints` hook and `GET /api/closest`. Each sheet links to its entry in All hands (C). The report block says whether Hints is on and what the panel showed. The last Singapore line is off the Known limits.

## Phase 2: the tester pack (days 4–6, a docs PR)

**Done** (with steps 5–7 and phase 3, in one PR): `docs/alpha/`, `scripts/tester-guide.ts`, `site/alpha/`. The page waits for the first `/release` to fill in its changelog.

**One web page:** `site/alpha/index.html` on the landing Worker, at `https://www.mah-jong.workers.dev/alpha`. It has no index link from the public page yet, plus `noindex`. Sections:
1. Welcome: what int-maj is, what the alpha is, what we need from you, for how long (2 weeks).
2. **Install it:** iPhone Safari › Share › Add to Home Screen; Android Chrome › Install. Then turn the phone sideways and play from the icon. Mention that the game updates itself when reopened. Note that this is the alpha address and that saved games stay on it.
3. **Start a Singapore game:** pick Singapore mahjong on the start screen, bot level, house rules in Settings › Rules. The rule sheet link.
4. **Play with friends:** create a room, share the code or link, bots fill empty seats.
5. **What to test this round:** a numbered checklist from this release's section, as below.
6. **How to report:** Settings › More › Report a problem. Add one line and up to three photos, and send it right after you see the problem, because the report carries the game's replay. Rule questions go to WhatsApp; bugs go to the Report button.
7. **What's new / changelog:** every alpha release, newest first.
8. **Known limits** (from 1.7), plus the FAQ: no audio on silent mode, reinstall steps, clearing data.

Source of truth: `docs/alpha/TESTING.md`, with a `<!-- guide -->` section per release, and `docs/alpha/RELEASES.md` for the changelog. A revived `scripts/tester-guide.ts` (from `846ca74^`, with the PDF part dropped) renders both into `site/alpha/index.html` and the WhatsApp text, and checks its own output (`check: sg-alpha.N OK`). A test lives in `test/scripts/`.

**WhatsApp texts** (written by the tool to `dist/alpha/`, not committed):
- *Welcome / group description* (pin it): 4 lines with the link to `/alpha`.
- *Install-day message:* the link, "add to home screen", the first task.
- *Per-release message:* the version, 3–4 highlights, thanks to whoever reported what was fixed, "Report a problem" reminder, and the link.
- *Mid-cycle nudge* (optional): "this week please try X".

## Phase 3: revive `/release` for the alpha (day 5)

**Done.** `.claude/skills/release/SKILL.md`, `npm run release-prep -- --alpha`, and the notes in `CLAUDE.md` and `WORKFLOW.md`. Owner-reviewed checks (open PRs, reports, CI) are GitHub calls in the skill, not in the script.

Restore `.claude/skills/release/SKILL.md` from `846ca74^` and adapt it to int-dev (no tags):
1. **Check:** `npm run release-prep -- --alpha` (a new mode in `scripts/release-prep.ts`) reads the last alpha number and its commit from `docs/alpha/RELEASES.md` and lists the merged PRs since then with their labels. It also checks open PRs, open `report` issues, CI green on the `main` commit (Tests and build, Smoke, Deploy dev), and runs No book text.
2. **Write:** a new `## sg-alpha.N` section in `docs/alpha/RELEASES.md` with the commit, New / Changed / Fixed taken from PR titles by label, and the reports credited (`#report → #fix`). Then the new guide section in `docs/alpha/TESTING.md`: what to test, and the known limits updated. Run `npm run tester-guide`, and the docs PR auto-merges.
3. **Hand over:** after the merge, int-dev redeploys and the label reads `sg-alpha.N`. Send the WhatsApp message with `SendUserFile` plus a single copyable code block, and give the `/alpha` link. There is no tag step.
4. `CLAUDE.md` and `WORKFLOW.md`: say the closed-group flow is back for the Singapore alpha. Western `int` releases stay tag-only, as now.

## Phase 4: the two-week cycle

| Day | What |
| --- | --- |
| 1–5 | Phase 1 gaps (PRs) |
| 4–6 | Tester page + `/release` revived |
| 6 | **`/release` → sg-alpha.1**: post the welcome + install messages, pin `/alpha` |
| 7–9 | Testers play; the owner runs `/issue` each evening; fixes go in as PRs (`bug` label) |
| 9 | **`/release` → sg-alpha.2** |
| 10–12 | Second wave; any bot or tai balance from reports (`docs/BALANCE.md`) |
| 12 | **`/release` → sg-alpha.3** (release candidate) |
| 13–14 | Launch prep (below) |

**Launched (4 December 2026, tag `v0.2.0-beta.1`):** the Alpha badge is off the Singapore card, the landing page names Singapore as playable, and `/alpha` tells testers the alpha is over and where to install the public game. Still to do after the tag, in an `internal` PR: retire the alpha tooling (the `sg-alpha.N` build label in `scripts/build.ts`, `scripts/tester-guide.ts` and its test, the alpha parts of `/release`, `CLAUDE.md` and `docs/WORKFLOW.md`), and new screenshots of a Singapore table for the landing page.

**Launch (public), around day 14 (the plan):** tag `v0.2.0` (or the next beta) on `main` so Singapore reaches `int`. Add Singapore to the landing page (`site/index.html`: screenshots, the Play button, the rule sheet link). Drop the Alpha badge. Remove `noindex` or retire `/alpha`. Tell testers to install from the public link. The exit criteria: no open `report` issue that is blocking, two release cycles without a crash report, and the owner has played rooms with the group.

## Critical files

- `src/table/report.ts`, `bin/replay.ts`, `.claude/skills/issue/SKILL.md`: style-aware reports
- `src/table/room.ts`, `src/worker/room-object.ts`, `src/worker/rooms.ts`, the app's room UI: Singapore rooms
- `app/src/options.ts`, `app/src/game-style.ts`, `src/core/styles/singapore/options.ts`: house rules
- `app/src/guide.ts`, `app/src/tips.ts`: help and tips
- `scripts/build.ts` (`buildVersion`), `scripts/release-prep.ts`: the alpha label and the alpha mode
- New: `docs/alpha/TESTING.md`, `docs/alpha/RELEASES.md`, `site/alpha/index.html`, `scripts/tester-guide.ts` (revived), `.claude/skills/release/SKILL.md` (revived)
- `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/APP.md`: the docs

## Verification

- Per PR: `npm test`, `npm run typecheck`, and `npm run smoke` for `app/` changes. Check the preview link on a phone.
- Reports: file a report from a Singapore game on a preview, then run `/issue` on it. The style line is present and `npm run replay` reproduces the hand.
- Rooms: two browsers (Playwright) join a Singapore room, play to a bite and to a result, and rejoin after a reload.
- `/release` dry run before sg-alpha.1: it produces the RELEASES section, the guide, `site/alpha/` and the WhatsApp text, and `npm run tester-guide` prints `check: sg-alpha.1 OK`. After the merge, int-dev shows the `sg-alpha.1` label.
- Soak: `npm run soak` (300 Singapore hands) green before each release.
