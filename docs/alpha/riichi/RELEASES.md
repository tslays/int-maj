# Riichi alpha releases

Every Riichi alpha release on int-dev, newest first. `/release riichi` writes
each section (`.claude/skills/release/SKILL.md`); the build reads the newest
heading for the app's label (`scripts/build.ts`, `alphaRelease`), and
`npm run release-prep -- --alpha riichi` reads its `Commit:` line, the `main`
commit the release covers, to list what merged since. The tester page's
"What's new" shows these sections (`npm run tester-guide`).

A section's shape: `## riichi-alpha.N (day month year)`, a `Commit:` line with
the short sha, then `**New**`, `**Changed**` and `**Fixed**` lists, empty
ones left out. Each item says what a player sees and ends with its pull
request, `(#434)`, or the report and its fix, `(#340 → #342)`.

<!-- releases:start -->

## riichi-alpha.1 (5 December 2026)

Commit: `4a0353d`

**New**
- Riichi mahjong: pick it on the start screen and play a whole game against three bots (#434, #436)
- Bots that plan for points and defend, on Easy, Medium and Hard (#435)
- Rules in Settings: Casual (the default), Tournament, or your own mix of ten switches (#436)
- Riichi, Tsumo and Ron, with a locked hand after riichi and the drawn tile thrown for you (#436, #445)
- Furiten shows as a small red tag on your hand (#436)
- A real dead wall: the replacement tiles and the dora indicators sit where they do at a real table (#443)
- Riichi moments: the stick lands in your slot, the declaring tile lies sideways, and every kan turns a new dora with a chime (#446, #451)
- Point sticks with real dots, classic or coloured, and the honba and riichi counters under Settings (#446, #448)
- Learn & practice: a six-lesson beginner course, an eight-lesson advanced course and seven drills (#440, #441, #442)
- Hints show the yaku in reach, and All hands lists every yaku (#437)
- Rooms with friends in Riichi rules (#436)

**Changed**
- The start screen shows all three styles at once, without scrolling (#439, #449)
- A short pulsing bar shows whose turn it is, in every style (#451, #452)

<!-- releases:end -->
