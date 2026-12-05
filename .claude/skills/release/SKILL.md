---
name: release
description: Release the next closed alpha on int-dev (riichi-alpha.N, or sg-alpha.N for Singapore) - check main, write the RELEASES.md section and this round's tester guide, regenerate the tester page, and hand the owner the WhatsApp message ready to copy. Only when the owner asks for a release. Western tester releases on `int` stay tag-only and do not use this skill.
argument-hint: "[riichi|singapore] [nudge]"
disable-model-invocation: true
---

# Release the next alpha

**Which alpha.** There is one track per style (`scripts/alpha-tracks.ts`).
`$ARGUMENTS` names it: `riichi` (the running alpha, and the default) or
`singapore` (over since its public launch; only to fix its page). Below,
"the alpha" means that track, and the names change with it:

| | Riichi | Singapore |
| --- | --- | --- |
| release | `riichi-alpha.N` | `sg-alpha.N` |
| docs | `docs/alpha/riichi/` | `docs/alpha/` |
| page | https://www.mah-jong.workers.dev/alpha/riichi | https://www.mah-jong.workers.dev/alpha |
| check | `npm run release-prep -- --alpha riichi` | `npm run release-prep -- --alpha` |
| render | `npm run tester-guide -- --style riichi` | `npm run tester-guide -- --style singapore` |
| WhatsApp texts | `dist/alpha/riichi/` | `dist/alpha/` |

Every `sg-alpha`, `docs/alpha/` and `/alpha` below reads as the track's own.
The label on int-dev follows the running alpha, Riichi (`scripts/build.ts`).
Player-facing text never shows an internal rule id (J-, S-, R-) or a code word.

The Singapore alpha (docs/SG-ALPHA.md) is played on **int-dev**
(https://int-dev.mah-jong.workers.dev), which deploys every green merge to
`main`. There are **no tags** in the alpha: a release is a docs pull request
that adds a `## sg-alpha.N` section to `docs/alpha/RELEASES.md`. Once it
merges, int-dev redeploys and the app's label reads `sg-alpha.N` (it reads
`sg-alpha.N+` once anything else merges after it; `scripts/build.ts`,
`alphaRelease`). The testers' page is https://www.mah-jong.workers.dev/alpha,
pinned in their WhatsApp group.

With `nudge` among the arguments, skip everything below except: update the
`whatsapp-nudge` section in `docs/alpha/TESTING.md` if the owner named what
to try, run `npm run tester-guide`, and send `dist/alpha/whatsapp-nudge.txt`
as in step 3. Commit only if TESTING.md changed (a docs PR, auto-merge).

## Keep it small

- Read only the newest section of `docs/alpha/RELEASES.md` and the `guide`
  part of `docs/alpha/TESTING.md`, never all of either.
- GitHub calls: the smallest `perPage` that answers the question, and only
  the `fields` you need (or `minimal_output`). Never fetch a PR's diff or
  files to learn what it did: its squash subject and body say it.
- `git log --oneline` with a range or `| head`; never a bare `git log`.
- Never open `site/alpha/index.html` to check it: `npm run tester-guide`
  checks its own output.

## 1. Check

1. `npm run release-prep -- --alpha`. It prints the last alpha and the commit
   it covers, the **next alpha**, the `main` commit this one covers (`covers`),
   and every commit merged since, with its PR number. Before the first
   alpha it lists everything since the last tester tag.
2. The labels of those PRs (`pull_request_read`, `fields` title, labels and
   body, one per PR, or `list_pull_requests` state closed with a small
   `perPage`): `enhancement` is New, `change` is Changed, `bug` is Fixed,
   `internal` is left out.
3. Open pull requests (`list_pull_requests`, state open, `perPage` 10): ask
   the owner whether any must go in first. Nothing else joins.
4. Open tester reports (`list_issues`, label `report`, state open,
   `perPage` 10) and those closed since the last alpha: each fixed one is
   credited (`#report → #fix`); say which remain open, and whether any is
   blocking.
5. CI on the `covers` commit (`actions_list`, workflow runs for `test.yml`,
   branch `main`, `perPage` 3): `Tests and build`, the three `Smoke` parts
   and `Deploy dev (int-dev)` must be green. Anything red: stop and report it.
   Before sg-alpha.1 and the release candidate, also say whether the nightly
   300-hand soak (Singapore included) was green, or ask the owner to run it
   (Actions › test › Run workflow on `main`).
6. No book text: attach `tslays/int-maj-rules` (`add_repo`), clone it beside
   this checkout and run
   `python3 ../int-maj-rules/rules/tools/check-quotes.py . --github tslays/int-maj`.
   It must print no match. A match is book text in the code, docs, issues or
   pull requests: stop and report it; never paste the matched text anywhere.

## 2. Write the release

On the session's `claude/...` branch, restarted from `main`.

- **`docs/alpha/RELEASES.md`:** a new section at the top of the
  `releases` block, above the previous one:

  ```markdown
  ## sg-alpha.N (26 November 2026)

  Commit: `<the covers sha from release-prep>`

  **New**
  - Singapore rooms: play with friends in Singapore rules (#330)

  **Fixed**
  - A bite now pays the right player (#340 → #342)
  ```

  Today's date. `**New**`, `**Changed**`, `**Fixed**` from the labels, empty
  ones left out, `internal` PRs left out. Each item says what a player sees,
  in plain words (rewrite a PR title that uses code words), and ends with its
  PR, or the report and its fix. Only Singapore and shared changes matter to
  this group; a Western-only change may be left out.
- **`docs/alpha/TESTING.md`:** replace the part between `<!-- guide:start -->`
  and `<!-- guide:end -->` with this round's: the heading
  `## What to test in sg-alpha.N {#test}`, then a numbered list of 4 to 6
  things to try, starting with what changed in this release and what was
  fixed from reports. Update **Known limits** where one was fixed or found.
  Replace the `whatsapp-release` message in this shape (the owner's format;
  keep the wording of the fixed lines, fill in the rest from the new section):

  ```text
  sg-alpha.N is out.

  NEW: <the New items in one paragraph, plain words>

  CHANGED: <the Changed items in one paragraph>

  FIXED: <the Fixed items in one paragraph; a fixed report is named as a fix, never a tester>

  Already playing? Close the game and open it again at https://int-dev.mah-jong.workers.dev. The label by Settings reads sg-alpha.N.

  What did change exactly, how to install, what to try, and how to report: https://www.mah-jong.workers.dev/alpha

  See something wrong? Settings › More › **Report a problem**, straight away.
  ```

  Each of NEW, CHANGED and FIXED gets its own paragraph, and an empty one is
  left out, as in RELEASES.md. Never a tester's name unless the owner gives
  it. Leave the other sections alone unless something in them is no longer
  true.
- `npm run tester-guide`: it must print `check: sg-alpha.N OK`. Fix and rerun
  until it does. It rewrites `site/alpha/index.html`; commit that too.
- `npm test`, `npm run typecheck`, commit, push, open the pull request:
  title `Singapore alpha sg-alpha.N: <three highlights>`, label `internal`,
  body two or three lines. Docs only, so enable auto-merge (squash).
  Subscribe to its activity and wait for the merge; do not poll.

## 3. Hand over

After the merge: `git pull`, and check that `Deploy dev (int-dev)` and
`Deploy landing page (www)` ran green on the merge commit (`actions_list`,
`perPage` 3). Run `npm run tester-guide` once more from `main` (it must
still print OK), then send the owner the WhatsApp text with `SendUserFile`
(`dist/alpha/whatsapp-release.txt`; for sg-alpha.1 also
`whatsapp-welcome.txt` and `whatsapp-install.txt`) and reply in exactly this
shape, each message in its own code block so it copies with one tap:

````
**sg-alpha.N is live on int-dev.** The label reads `sg-alpha.N` (merge
`<short sha>`, PR <number and full URL>). Tester page:
https://www.mah-jong.workers.dev/alpha

**Send the group:**
```text
<contents of dist/alpha/whatsapp-release.txt>
```
````

For **sg-alpha.1** only, put two more blocks before it: the group
description to pin (`whatsapp-welcome.txt`) and the install-day message
(`whatsapp-install.txt`), and remind the owner to pin the `/alpha` link.

There is no tag and no GitHub release in the alpha. Always give the docs
PR's number and full URL.

## The public launch

Not this skill's job: when the owner says Singapore goes public (about two
weeks in, docs/SG-ALPHA.md "Launch"), the owner tags `v0.2.0` (or the next
beta) on `main` as for any tester release, and a normal PR drops the Alpha
badge and retires `/alpha`.
