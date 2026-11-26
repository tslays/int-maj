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
<!-- releases:end -->
