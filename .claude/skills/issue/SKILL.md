---
name: issue
description: Read and triage int-maj issues, above all the tester problem reports (label `report`) - read the report block, ALWAYS fetch and look at every photo it names from the private R2 store, replay the game, check whether it is already fixed, and sort it. `/issue 214` handles that one issue (several numbers allowed); `/issue` with no number handles every open issue.
argument-hint: "[issue number ...]"
---

# Read and triage issues

`$ARGUMENTS` says what to work on:

- **One or more numbers** (`214`, or `214 215`, or `#214`): only those
  issues, open or closed. Ignore every other issue.
- **Empty:** every issue that is **not closed**, report or not. List them
  with `mcp__github__list_issues` (`owner` `tslays`, `repo` `int-maj`,
  `state` `OPEN`, `perPage` 20, `fields` `["number","title","labels"]`).
  If `pageInfo.hasNextPage` is true, fetch the next page with `after`. Work
  through them oldest (smallest number) first.

This skill only **reads and reports**. Do not comment on, label, close or
edit an issue, and do not start fixing code, unless the owner asks for it
after reading your triage.

## The golden rule: photos are not optional

A report issue may name up to three photos. They are kept in a **private**
Cloudflare R2 bucket and never appear in the issue as images, only as keys.
The photo usually shows the problem better than the note does.

**You must fetch and open every photo an issue names before you say anything
about that issue.** Never sort a report "from the note alone", never write
"the photo is not accessible" without having run the script below, and never
skip photos to save time. If a photo cannot be fetched, the triage for that
issue says so in its first line and stops short of a verdict.

## Step 0: start clean

```bash
cd "$CLAUDE_PROJECT_DIR" && git pull --ff-only
```

If the session has a scratchpad directory, use it for every file below by
setting `ISSUE_DIR` to `<scratchpad>/issues`; otherwise the default
`/tmp/int-maj-issues` is fine. Never save photos or report files inside the
repository.

## Step 1: read the issue

For each issue number `N`:

1. `mcp__github__issue_read` with `method` `get`, `owner` `tslays`,
   `repo` `int-maj`, `issue_number` N.
2. `mcp__github__issue_read` with `method` `get_comments` (same ids,
   `perPage` 30). The owner often adds context or rulings in comments.

### What a report issue looks like

The title is `Report: <the tester's note> [<version> <build>]`. The body is,
in this order:

````
Sent with the app's Report button. To replay it, ...

```text
int-maj problem report
Version: 0.1.0-alpha.20          <- the release the tester ran
Build: 84202d6                   <- the commit it was built from
User agent: ...                  <- device: "iPad"/"iPhone"/"Macintosh"...
Hand: 13 (discard)               <- hand number and phase when sent
Screen: this device's game       <- WHERE the tester was (see below)
Table: South round, dealer W, you sit at seat E with the North wind
Scores: E +120 (you), S -40, ...  <- since the start of the game (Riichi adds
                                    "; points now E 24900, ...")
Hands: 11 dealer W: N won on E, ...; 12 dealer W: drawn (wall exhausted)
                                 <- latest 8; a drawn hand says why (Riichi:
                                    and who showed a ready hand); a double
                                    ron lists both wins joined by " + "
Wall: 42 tiles left to draw
Fishing: W on b3 (middle)        <- Western, only while someone fishes
Riichi: East 2, 1 honba, 2000 in deposits on the table; dora indicators
        b7 (dora b8); quads 0; in riichi: S (ippatsu open); you: waits on
        b3 b6, furiten (own discard b6 is a winning tile)   <- Riichi only
Your options now: discard (14 tiles), riichi b3 b6, win  <- what the
                                    tester's buttons could do right then
Goulash: no (...)                <- Western only; a Singapore or Riichi report
                                    has "Style: Singapore" / "Style: Riichi" here
House rules: hand set all, ...   <- the rules in force in this hand
                                    (Singapore: minTai, limit, ... H-1 to H-9;
                                    Riichi: the preset and its ten switches)
Decisions: 1870 (yours: 453)
Integrity: dealt on build 84202d6 (this build), hands restarted after an
           update 0, undos 2, retries 0
Settings: bot level medium, pace faster, ... sort off
Pinned hands: none               <- Western; a Singapore report has "Hints: on,
                                    showing half-flush (2 tai, 3 away), ..." here:
                                    the targets the panel showed (or "Hints: off")
Rules chosen: ...                <- for the NEXT hand/game; may differ
Device: screen 390x844 at 3x, portrait, installed app, language en-SG
Errors: none                     <- or the latest errors the page caught
Note: <the tester's own words: THE PROBLEM>

-----BEGIN REPLAY-----            (or -----BEGIN REPLAY GZIP----- for long
{ ...json... }                     games: base64 lines, unpacked by replay)
-----END REPLAY-----
```

Photo 1 of 2, in the private store (not public): `c80d5bc1-190d-44ac-9fd5-584cef6713f5`

Photo 2 of 2, in the private store (not public): `0b6f...`
````

Read these fields out and write them down before going further:

| Field | Where |
| --- | --- |
| Note | the `Note:` line. `(none)` means the tester wrote nothing: the photos are then the only description. |
| Version, Build | `Version:` and `Build:` lines |
| Device | from `User agent:` (iPhone, iPad, Mac, Android, Windows) |
| Style | the `Style:` line (`Singapore`, `Riichi`); no such line means Western. The issue title names it too: `[Riichi <version> <build>]`. Replay needs nothing extra: the replay block carries the style and its rules. |
| Now | `Wall:`, `Fishing:` (Western), `Riichi:` and `Your options now:`: the hand as it stood when Report was pressed. "Why could I not ron/riichi/call?" often reads straight off `Riichi:` (furiten, the tester's waits, swap-calling) and `Your options now:`. |
| Hand / phase | `Hand:` line |
| **Screen** | `Screen:` line. `this device's game` means the replay is what the tester saw. Anything else (an online room, Practice, a review board) ends in "the replay below is this device's own game, not this screen": **then the replay is NOT the reported game** (see the stop rule below). |
| Table | `Table:` line: the round (prevailing wind), the dealer, and the tester's seat and **wind** |
| Scores, Hands | `Scores:` (points, or Singapore units from a 200 stack) and `Hands:` (each finished hand: its dealer and how it ended). A question about the deal passing, the winds or a payment often reads straight off these two lines. |
| Integrity | `Integrity:` line: the build the game was dealt on, and how often an update, undo or retry rewrote the step log. `an earlier build` or a restart above 0 means the replay at `main` may differ from what the tester saw (Step 3). |
| House rules, Settings, Hints | their lines; a bug often turns on one of them. A Singapore report's `Hints:` line is what the panel showed, which the replay (the hand's end) cannot say. `Rules chosen` is what the tester picked for the next hand (Western) or the next new game (Singapore, Riichi; "Rules chosen for Singapore" means the choice is another style's): compare it with `House rules`, which is what was played. A Riichi report's Settings also name `point sticks` (classic or coloured) and every report `waits` (the Show waits toggle) and `next game's style`. |
| Device, Errors | `Device:` (screen size, pixel ratio, orientation, installed or browser tab) matters for visual reports. `Errors:` lists what the page caught; anything other than `none` is evidence in itself: quote it in the triage. |
| **Photo keys** | **every** line `Photo k of N, in the private store (not public): \`<key>\``. The key is the UUID between the backticks. Collect them **in order k = 1..N**. |

Reports filed before these lines existed have no Screen, Table, Scores,
Hands, Integrity, Device or Errors line: read them as before, and get the
table position from the replay instead.

**Seat is not wind.** The tester always sits at seat **E**, the bottom of the
screen. The dice decide which wind that seat holds, so "I am East" in a note
may mean the wind, not the seat; the `Table:` line names both. In the replay,
seat letters are seats; `next deal: hand N, dealer X` names the dealer's seat,
and the dealer holds the East wind.

**Stop rule.** If `Screen:` is not `this device's game`, do not sort the
report from its replay: it is a different game. Triage from the note, the
photos and the header (the room's code, seat, hand, round and dealer are on
the Screen line), say so in the `Replay:` line, and, for a room, ask the owner
whether the room's log is needed. `Hand: none (no game on this device)` means
the replay block is empty (`"noGame":true`).

Check the photo count: the number of keys you collected must equal the `N`
in "of N". If the body has no `Photo` line at all, the report has no photos;
say "no photos" in the triage. Do not look for photos anywhere else: only the
Report button stores them, and only these lines name them.

An issue **without** the `report` label (a normal issue the owner wrote) has
no report block; read its body and comments, and if it still has `Photo k of
N` lines, fetch them the same way.

## Step 2: fetch every photo (mandatory)

Run the helper with the issue number and **all** keys, in order:

```bash
ISSUE_DIR=<scratchpad>/issues "$CLAUDE_PROJECT_DIR"/.claude/skills/issue/photos.sh 259 c80d5bc1-190d-44ac-9fd5-584cef6713f5
```

With three photos, pass three keys:
`photos.sh 214 <key-1> <key-2> <key-3>`.

What it does: `GET https://int-dev.mah-jong.workers.dev/api/report-photo/<key>`
for each key. That Worker route reads the private R2 bucket `int-maj`. The
session's network proxy adds the secret bearer token for that host by
itself: **do not** add an `Authorization` header, look for a token, or ask
the owner for one. The script saves `photo-<k>.jpg`, checks each is a real
JPEG and that no two keys return the same image, and prints the paths.

Then **open every listed file with the Read tool** and look at it. Describe
in one or two sentences what each photo shows (which screen, which tiles,
which panel or button, what looks wrong) and how it relates to the note.

If the script prints `FAIL` or `RESULT: FAILED`:

| Message | Meaning and what to do |
| --- | --- |
| `not a photo key` | You passed something that is not the UUID. Re-read the `Photo` lines and pass only the text between the backticks. |
| `HTTP 404` | The key does not exist, the photo expired (they are kept 30 days), or the proxy sent no token. Run the script once more; if it is still 404, report it: "photo k could not be fetched (404)". Do **not** try the `int` site instead: it has its own token and its 404 proves nothing. |
| `HTTP 403`, `HTTP 000`, timeout, proxy error | The network blocked it. Report it with the exact message; the owner must fix the environment's network secret for `int-dev.mah-jong.workers.dev`. |
| `the same image as photo j` | The store returned the wrong photo. Report it; do not sort the issue from the note alone. |

Never fall back to `wrangler`, the Cloudflare dashboard or a public bucket
URL: the bucket has no public access by design.

## Step 3: replay the game (reports with a hand problem)

For a report about the rules, a score, a call, a hint or a bot move, replay
it. Save the text **between** the ` ```text ` fence and the closing ` ``` `
fence, exactly as it is (every base64 line, no added spaces), with the Write
tool to `<ISSUE_DIR>/N/report.txt`, then:

```bash
npm run replay -- <ISSUE_DIR>/N/report.txt > <ISSUE_DIR>/N/replay.txt 2>&1; tail -20 <ISSUE_DIR>/N/replay.txt
```

The replay is long (every draw and discard), so never print it whole: use
`tail`, or `grep -n` for a tile or word. It is the developers' game log
(`src/table/game-log.ts`):

- `== Hand N · ... ==` opens each deal (Riichi: `East 2 · 1 honba · 2000 in
  riichi deposits on the table · points ...`); `-- end of hand N: ...` closes
  it with the scoring (Riichi: each yaku with its han and `[J-...]` rule, dora,
  red fives, ura, han and fu, the limit, base and payment, the dora and ura
  indicators, deposits taken; Singapore: the tai elements with `[S-...]`;
  Western: ground and doubles of a calculated hand), each seat's change, the
  points now and the next dealer.
- Every line starts with its decision number (`#412`; `#-` for the first
  deal), so `grep -n "^#412 "` finds a moment, and the tester's own lines end
  `(you)`.
- Notes indented by three spaces say what the events cannot: `N may ron on
  o8`, `N waits on o5 but may not ron: furiten (...)` or `: no yaku`, `N waits
  on o5 o8, furiten (temporary ...)` as a seat's waits or furiten change, `E's
  kong of b3 may be robbed by W`, and `E could win here but chose ...` for a
  win passed up. Grep for `could win`, `may not ron`, `furiten`, `rinshan`,
  `kan dora`, `chankan`, `abortive` or `!!` (a decision that no longer
  replays: the log stops there). The tester sits at seat **E** (the
bottom of the screen); bots are S, W, N. Tiles are short codes (`src/core/kernel/tiles.ts`): `b1`-`b9`
Bamboo, `c1`-`c9` Characters, `o1`-`o9` Circles, `wE wS wW wN` winds,
`dR dG dW` dragons, `f1`-`f4` flowers, `s1`-`s4` seasons. If replay prints an error, first copy the block
again. If it still fails, and `Integrity:` says the game was dealt on an
earlier build or a hand was restarted after an update, replay it at the
report's build in a scratch worktree, never in the checkout:

```bash
git -C "$CLAUDE_PROJECT_DIR" worktree add --detach <ISSUE_DIR>/N/build <build>
(cd <ISSUE_DIR>/N/build && npm ci --silent && npm run replay -- ../report.txt > ../replay-at-build.txt 2>&1)
git -C "$CLAUDE_PROJECT_DIR" worktree remove --force <ISSUE_DIR>/N/build
```

Then say in the triage whether the problem shows at the build, at `main`, or
both (`Repro:` line).

A purely visual report (layout, overlap, a button, text cut off) does not
need a replay; the photo is the evidence.

## Step 4: is it already fixed?

The `Build:` line is the commit the tester ran. Compare it with `main`:

```bash
git log --oneline <build>..origin/main | head -40
git log --oneline --grep="#N" origin/main | head
```

Look for a commit whose subject matches the problem, or that names the
issue. Also check `closed_by_pull_requests` in the `get` result and any
linked pull request in the comments. If the build is unknown to git, say so.

When a fix is found, say which release carries it: `git tag --contains
<commit>` for the `int` releases (`v0.1.0-beta.N`), and
`docs/alpha/RELEASES.md` for the Singapore alpha (`sg-alpha.N`, which goes out
from `main`). A Version ending in `+` is a build after that release.

Also look for the same problem reported before, open or closed:

```bash
gh api -X GET search/issues -f q='repo:tslays/int-maj label:report <two or three key words>' --jq '.items[] | "\(.number) \(.state) \(.title)"' | head
```

Name any duplicate in the `Duplicates:` line, with how it was answered.

## Step 5: sort it

Put every issue in exactly one bucket (`docs/WORKFLOW.md`, "Handling a wave
of reports"):

- **as designed:** the game follows the rules; say which rule, by the
  authority of the report's **style**:
  - **Western:** the `R-` number and its `[I p.N]`/`[C p.N]` page
    (`rules/RULES.md`). When the answer turns on what a book says, read the
    page (CLAUDE.md "Rule authority").
  - **Riichi:** the `J-` number in `rules/riichi/RULES.md` (the single
    source for Riichi; the log prints a yaku's `[J-...]`), and the preset or
    switch in force from the `House rules:` line (Casual, Tournament, Custom;
    `H-` house rules in its Part III). Never quote a J- id to a tester.
  - **Singapore:** the `S-` number in `rules/singapore/RULES.md` (S-001 to
    S-144) with the source tags it cites (`[SGS p.N]`, `[CON ...]`). A house
    rule is `H-1` to `H-9` (Part III), and its value in force is on the
    `House rules:` line. For a contested point, the weighing is under its
    `Q-` number in `rules/singapore/RESEARCH.md`. The Western books do not
    govern Singapore, and Singapore's sources do not govern Western.

  Both live in `tslays/int-maj-rules`: attach it (`add_repo`) and clone it
  beside this one. Never paste book or source text into an issue, a reply or
  this repository.
- **needs an owner ruling:** the books leave it open, or it is a design
  choice.
- **visual:** what the player sees or hears is wrong.
- **engine:** the rules engine, scoring, hints or bots behave wrongly.
- **already fixed** (in addition to one of the above): name the commit/PR.

## Step 6: report back

One block per issue, in this shape (no extra headings, no long quotes of the
report):

```
### #259 Report: <short title>  (https://github.com/tslays/int-maj/issues/259)
- Tester: alpha.20 (84202d6), iPad Safari, Western, hand 13 discard, rules: all hands
- Table: <round, dealer, the tester's seat and wind; or "not in this report">
- Note: <the note, or "(none)">
- Photos: 1 of 1 fetched and viewed. Photo 1: <what it shows>.
- Replay: <one line: what the replay shows at the end, "not needed (visual)", or "not this game (Screen: ...)">
- Repro: <at main yes/no; at the build yes/no, when it was replayed there>
- Errors: <none, or the caught errors that bear on it>
- Already fixed: <no / yes, by <commit> (#PR), released in <tag or sg-alpha.N, or "main only">>
- Duplicates: <none / #N (state, how it was answered)>
- Sort: <as designed | needs an owner ruling | visual | engine>
- Why: <two or three sentences in your own words, with rule refs>
- Next step: <the fix you would make, or the question for the owner>
- Reply draft: <two or three plain sentences to the tester; never posted by this skill>
```

The `Photos:` line is required on every report. It reads `no photos`,
`k of N fetched and viewed`, or `photo k FAILED: <message>`.

With several issues, end with a short summary table (number, sort, next step)
and, if any need a ruling, the owner's questions together in one list, so
they can answer all at once before any code is written.

## Checklist before you answer

- [ ] Every issue in scope was read with `get` **and** `get_comments`.
- [ ] For every report, the number of photo keys equals "of N".
- [ ] `photos.sh` ran for every issue with photos, with all its keys.
- [ ] Every saved photo was opened with the Read tool and described.
- [ ] Any `FAIL` is reported as such, not hidden or guessed around.
- [ ] `Screen:` was checked: a report not from this device's game was not
      sorted from its replay.
- [ ] The rule cited is the report's style's (`R-` Western, `S-`/`H-`
      Singapore, `J-` Riichi).
- [ ] A fix found is named with the release that carries it.
- [ ] Nothing was posted to GitHub and no book text was quoted.
