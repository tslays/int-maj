# Testing the Riichi alpha

The source of the tester page, https://www.mah-jong.workers.dev/alpha/riichi,
and of the WhatsApp messages for the Riichi alpha group (docs/RIICHI-ALPHA.md).
Do not edit `site/alpha/riichi/index.html` by hand: change this file or
`docs/alpha/riichi/RELEASES.md`, then run `npm run tester-guide`, which writes
the pages and the messages and checks them (`check: riichi-alpha.N OK`).

Each release, `/release riichi` (`.claude/skills/release/SKILL.md`) replaces
only the part between the `guide` markers (what to test this round, named
after the release) and the per-release WhatsApp message, and updates Known
limits when one is fixed. The rest stays from release to release. It is all
our own words for players: no code words, no rule numbers, no book text.

<!-- page:start -->

## Welcome {#welcome}

int-maj is a mahjong game for your phone: a 3D table, three bots that plan
their hands, and rooms for playing with friends. It has played Western and
Singapore mahjong so far. The **Riichi style**, Japanese mahjong with riichi,
dora and furiten, is new, and you are the first to play it.

This is the **alpha**: the game is complete, but it is new, so some things
will be wrong. We need you to play it the way you play at home and tell us
when something is off: a yaku that is missed or wrongly counted, a payment, a
tile you could not claim, a screen that is hard to read on your phone. The
alpha runs for about **two weeks**, with a new version every few days.

You do not need to know Riichi to help. If you are new to it, play **Learn &
practice** first: a short course takes you through the first hands.

## Install it {#install}

The alpha has its own address: **https://int-dev.mah-jong.workers.dev**.
Open it on your phone, then put it on your home screen:

- **iPhone:** open the link in **Safari**, tap **Share**, then **Add to Home
  Screen**, then **Add**.
- **Android:** open the link in **Chrome**, open the menu **⋮** and choose
  **Install app** (or **Add to Home screen**).

Then play from the new icon, with the phone turned sideways. The game
updates itself: close it and open it again to get a new version. Your saved
games belong to this alpha address, so keep using the same icon. If you
already have the game from the public address, this is a second icon: that
is fine.

**Already have int-maj on your home screen?** An old icon can keep showing
the old game even after you close and reopen it. Look at the label by the
Settings button: it must read **riichi-alpha.1** (or a later riichi-alpha
number). If it does not, delete the icon, open the alpha address in Safari
or Chrome and add it to your home screen again. Saved games on the old icon
are lost.

## Start a Riichi game {#start}

1. On the start screen, tap **Riichi mahjong** (if another style is already
   picked, tap **Change style** first).
2. Pick the bots' level: Easy, Medium or Hard.
3. Tap **Play Riichi vs bots**.

Your table's rules are in **Settings › Rules**. **Casual** is the default
and the one the courses teach: red fives, open tanyao and the common
big-hand extras. **Tournament** plays the strict European tournament rules.
**Custom** starts from either and has ten switches: game length, scoring
table, red fives, open tanyao, kiriage mangan, double yakuman, several rons,
abortive draws, nagashi mangan and ending early. A change starts with the
next new game. The rules sheet, with every rule in one place, is at
https://www.mah-jong.workers.dev/riichi-rules (tell us what is missing).

At the table: tap **Riichi** when your hand is one tile from winning and
closed, then tap the tile to throw. After that the game throws your drawn
tile for you, and only asks when you can win (**Tsumo** or **Ron**) or make a
concealed kan. **Settings › More › How to play** has a Riichi section, and
**Hints** shows the yaku your tiles are nearest to.

## Play with friends {#friends}

1. On the start screen, tap **Play with friends**, type your name and tap
   **New room**.
2. Under **Rules**, check that **Riichi** is picked (it follows the style you
   chose), then tap **Share link** (or read out the four-letter code).
3. Your friends open the link, or tap **Play with friends** and type the
   code. Bots play any empty seat, and the seat of anyone who drops out until
   they are back.

<!-- guide:start -->

## What to test in riichi-alpha.2 {#test}

1. Play a whole game on **Casual**. The bots now call less and play the last
   hand for their final place: do they play more like people? Tell us about
   any play that looks plainly silly.
2. Call a **Chii**, a **Pon** and a **Kan** (open, added and closed if you
   can). Do the sets lie the way they do at a real table: the claimed tile
   sideways, the added Kan stacked, the closed Kan with its ends face down?
3. Watch the **dora and red fives shine**. Is it too busy? Try
   Settings › Table › Dora shine, and tap the dead wall to see the dora.
4. Get **furiten** and tap the red tag on your hand. Does the card explain
   clearly why you cannot win on a discard?
5. Play lesson 1 of the beginner course. Are Chii, Pon, Kan, Ron and Tsumo
   explained well enough that you know them afterwards?
6. Read the new **rules booklet** at the rules page: is anything missing or
   wrong?

<!-- guide:end -->

## How to report {#report}

When something looks wrong, open **Settings › More › Report a problem** right
away, before you play on. Add one line on what you saw and up to three
photos (screenshots are best). Send it straight after you see the problem:
the report carries the game's moves, so we can replay exactly your hand.

Questions about the rules, and anything you would like to discuss, go to
the WhatsApp group. Bugs go to the Report button.

## What's new {#changes}

<!-- changelog -->

## Known limits {#limits}

- Four players only: there is no three-player Riichi.
- There is no separate World Riichi Championship rule set; Tournament is the
  European one.
- The bots are good but not strong yet: on Hard they should beat Easy, and
  we are still tuning them. If one makes a play that looks plainly silly,
  report it.

## Questions {#faq}

- **No sound?** On iPhone, the silent switch mutes the game too.
- **The screen looks wrong, or the game will not start:** close it fully and
  open it again. If that does not help, delete the icon and install it again
  from the alpha address. A saved game may be lost.
- **To start completely fresh:** **Settings › More › Reset all settings**, or
  clear the website's data in your phone's browser settings. That also
  deletes your saved game.
- **I only play Western or Singapore:** use the public address,
  https://int.mah-jong.workers.dev. The alpha address gets every change
  first, before it is ready.

<!-- page:end -->

## WhatsApp messages

Written to `dist/alpha/riichi/` by `npm run tester-guide`, never committed.
WhatsApp keeps every line break, so each paragraph is one line there;
`**bold**` here becomes its own `*bold*`.

<!-- whatsapp-welcome:start -->
**int-maj Riichi alpha**: we test the new Riichi (Japanese) mahjong style of int-maj before it goes public.

Everything you need is on this page: https://www.mah-jong.workers.dev/alpha/riichi

Install it from the page (if you already have int-maj on your home screen, add it again: the page explains why), play a few games, and tell us what feels wrong. New to Riichi? Start with Learn & practice in the game.

Bugs: Settings › More › Report a problem, in the game. Rule questions: here.

Thank you for testing!
<!-- whatsapp-welcome:end -->

<!-- whatsapp-release:start -->
**riichi-alpha.2 is out.**

**IMPORTANT, if you already have int-maj on your home screen:** that icon may keep showing the old game. Check the label by the Settings button: it must read **riichi-alpha.2**. If it does not, delete the icon, open https://int-dev.mah-jong.workers.dev in Safari (iPhone) or Chrome (Android) and add it to your home screen again. Your saved games are lost, but you get the newest version.

NEW: Dora and red fives shine (switch it off in Settings › Table), and the dora show when you tap the dead wall. A full Riichi rules booklet, version 1.0. A clearer furiten tag: tap it to see why you cannot win on a discard.

CHANGED: Riichi now speaks Japanese only: Chii, Pon, Kan, Ron, Tsumo. Called sets lie like at a real table, with the claimed tile sideways, the added Kan stacked and the closed Kan face down at its ends. The bots call less often and play the last hand for their final place.

FIXED: A Ron on a tile taken from a Kan now replays correctly.

What did change exactly, how to install, what to try, and how to report: https://www.mah-jong.workers.dev/alpha/riichi

See something wrong? Settings › More › **Report a problem**, straight away.
<!-- whatsapp-release:end -->

<!-- whatsapp-nudge:start -->
This week, please try **declaring riichi** a few times, and one **room with friends** in Riichi: Play with friends › New room › Rules › Riichi, then share the link. Anything odd? Settings › More › Report a problem. https://www.mah-jong.workers.dev/alpha/riichi
<!-- whatsapp-nudge:end -->
