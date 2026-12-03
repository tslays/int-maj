# Singapore alpha releases

Every Singapore alpha release on int-dev, newest first. `/release` writes
each section (`.claude/skills/release/SKILL.md`); the build reads the newest
heading for the app's label (`scripts/build.ts`, `alphaRelease`), and
`npm run release-prep -- --alpha` reads its `Commit:` line, the `main`
commit the release covers, to list what merged since. The tester page's
"What's new" shows these sections (`npm run tester-guide`).

A section's shape: `## sg-alpha.N (day month year)`, a `Commit:` line with
the short sha, then `**New**`, `**Changed**` and `**Fixed**` lists, empty
ones left out. Each item says what a player sees and ends with its pull
request, `(#330)`, or the report and its fix, `(#340 → #342)`.

<!-- releases:start -->

## sg-alpha.6 (3 December 2026)

Commit: `44b5cc0`

**New**
- Learn & practice: a 10-minute course for each style, played on the real table (#405, #408)
- Learn & practice: an advanced course for each style, with 90-second lessons (#406, #410)
- How to play: what is different in each style (#420)
- Chips and sticks show their value as a number (#403)
- Bouquet choice: collect 1,000 from each player, or keep the three doubles (#401)

**Changed**
- Learn & practice: a clear menu of courses and drills, each drill on its own page (#421)
- How to play: rules in course order, plus a Using the app tab (#404)
- The Goulash lesson mentions an optional idea: no half-limit hands (#418)

**Fixed**
- Nobody can kong on the turn they claim a chow or a pung, bots included (#409)
- After a Goulash the deal always passes on, even when East wins it (#407)

## sg-alpha.5 (2 December 2026)

Commit: `c6db0f2`

**New**
- Singapore: a 3-tai minimum you can set in Settings (#398)

**Changed**
- Your own bites, sets and kongs show on your quarter of the table (#392)
- Singapore: internal rule numbers no longer show to players (#396)

**Fixed**
- The white dragon keeps its frame on the claim buttons, and the tile faces show at once (#397)

## sg-alpha.4 (29 November 2026)

Commit: `43bc6af`

**New**
- Claims: when a call is offered, the discard you would take glows with an arrow, and each Chow or Pung button rings that tile (#390)
- A problem report is kept if GitHub cannot take it straight away, and filed later (#383)

**Changed**
- A Chow is only offered when no Pung or win will take the tile (#388 → #389)
- Singapore hints: a one-tile Sequence Hand wait reads two tiles away, with no self-drawn figure (#387)
- The result card has a tidier, better balanced layout (#381)

**Fixed**
- Singapore hints: a one-tile Sequence Hand wait shows 0 tai, not 4 (#377, #378 → #385)
- A meld sound is no longer dropped after a long think (#390)

## sg-alpha.3 (28 November 2026)

Commit: `1168006`

**New**
- Waits: gold arrows mark the throws that leave you waiting; lift one to see the winning tiles, what each pays and how many are left. Settings › Game turns it off (#374)
- Singapore hand names can be Chinese, in pinyin or with characters (#369)
- The winning hand shows in one row on the result screen (#368)

**Changed**
- The result screen is a calmer card: Singapore shows tai, a share and who deals next; the details sit behind one button (#373)
- The start screen asks you to pick your mahjong first, then shows How to play and Settings (#366)
- The guide uses one text size throughout, including the table sketch (#363)

**Fixed**
- The Singapore flower wall stacks as high as the regular wall (#370 → #372)
- The end of the Singapore dead wall is marked, as on a real table, and the 15 tiles never drawn can be shown dimmed, set apart or not at all (#370 → #372)
- The guide's cards and picture strips are even, and its text stays steady on an iPhone in landscape (#367)
- Settings and Rules show no style's house rules until you pick a style (#364)

## sg-alpha.2 (27 November 2026)

Commit: `319a53f`

**New**
- Hints work in Singapore: they show the scoring hands nearest to your tiles, with their tai, the tiles you need and a chance (#359)
- All hands lists every tai and limit hand, with its tai, a line about it and example tiles (#355)
- The result screen says where the deal goes after a win, and when a round ends (#350 → #351)
- Practice for Singapore: count the tai, find the winning tile, work out who pays (#349)
- A drawn hand says why the deal passes or stays (#341 → #346)
- House rules: pick standard or half bite and kong payments (#343)

**Changed**
- You pay for all when your discard takes a near-cap display to the cap (#354)
- How to play shows only the style you play, with smaller cards (#348)

**Fixed**
- The start screen fits narrow phones, such as an iPhone with Display Zoom (#342)

## sg-alpha.1 (26 November 2026)

Commit: `babc945`

**New**
- Singapore mahjong: pick it and play a whole game against three bots (#314)
- The start screen asks which mahjong you play, and a chip at the table names it (#337)
- Animal tiles with their own faces: cat, mouse, rooster and centipede (#316)
- East throws three dice to break the wall (#320)
- Instant payments for bites, sets and kongs, with a call-out, a banner, fanfare and flying poker chips (#319, #323)
- The result screen shows the tai, who paid, and the hand's instant payments (#318)
- Bots play for tai, and Easy, Medium and Hard really differ (#326)
- Rooms with friends in Singapore rules (#330)
- How to play has a Singapore tab and first-game tips (#331)
- Your house rules in Settings › Rules: minimum tai, tai limit and starting stack (#332)
- An alpha label by the Settings button, and the tester page (#335)

**Changed**
- Singapore games start with 200 units; the rule sheet is on the landing page (#325)
- The won and lost numbers at the screen edges are gone from the result (#327)
- The game is now called International Mahjong (#303)

**Fixed**
- A page that does not fill the screen after a quick iPhone turn repairs itself (#333)
- No tile is left floating in the wall after a replacement (#328)

<!-- releases:end -->
