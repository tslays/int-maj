# Riichi alpha (riichi-alpha), from 5 December 2026

The Riichi style is closed to everyone but a group of testers, run the way the
Singapore alpha was (docs/SG-ALPHA.md): they play on **int-dev**
(https://int-dev.mah-jong.workers.dev), there are no tags, and the owner sends
the WhatsApp messages. Singapore itself is public now (`v0.2.0-beta.1`); its
page stays at `/alpha`, marked as over.

## What exists

- **Tooling for any style:** `scripts/alpha-tracks.ts` lists the alphas (name
  stem, docs folder, page, address). `tester-guide`, `release-prep --alpha
  [riichi]`, the build's int-dev label and the `/release` skill all read it,
  so a fourth style's alpha is one more entry and a docs folder.
- **Docs:** `docs/alpha/riichi/TESTING.md` (the page's source, this round's
  checklist, the three WhatsApp texts) and `docs/alpha/riichi/RELEASES.md`
  (`riichi-alpha.1`, covering `main` at `4a0353d`).
- **Tester page:** https://www.mah-jong.workers.dev/alpha/riichi
  (`site/alpha/riichi/`), `noindex`, linked from nowhere public.
- **Landing page:** a Riichi rule sheet card (the PDF, draft 0.3, at
  `/riichi-rules`), marked "closed testing"; no link to the alpha page.
- **In the app:** the Alpha badge on the Riichi start card, Settings › Rules
  (Casual, Tournament, Custom), rooms, both courses and seven drills, Hints,
  All hands, and tester reports with the full Riichi detail
  (`npm run replay -- report.txt`).

## Before the first message goes out

1. The owner merges the docs/landing PR; int-dev redeploys and its label reads
   `riichi-alpha.1`; the `Deploy landing page (www)` job publishes the page.
2. The owner plays one game on int-dev from the home-screen icon, and one room
   with two phones.
3. The 300-hand Riichi soak (`bot-soak.ts --style=riichi`) is green.
4. The owner makes the WhatsApp group, pins the welcome text, then sends the
   install message and `whatsapp-release.txt` (`npm run tester-guide -- --style
   riichi` writes them to `dist/alpha/riichi/`).

## During the alpha

Triage reports with `/issue`; `/release riichi` writes each new round
(`riichi-alpha.2`, ...). The alpha ends the way Singapore's did: the owner
tags a release, a normal PR drops the Alpha badge, and the page gets the
"the alpha is over" welcome.

## Known gaps, deliberately not in the alpha

Four players only (no three-player Riichi). No World Riichi Championship
preset. Bot tuning and a robbed-kong replay gap in the developers' game log
are open (docs/BALANCE.md).
