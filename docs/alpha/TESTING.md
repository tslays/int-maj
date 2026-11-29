# Testing the Singapore alpha

The source of the tester page, https://www.mah-jong.workers.dev/alpha, and of
the WhatsApp messages for the Singapore alpha group (docs/SG-ALPHA.md). Do
not edit `site/alpha/index.html` by hand: change this file or
`docs/alpha/RELEASES.md`, then run `npm run tester-guide`, which writes the
page and the messages and checks them (`check: sg-alpha.N OK`).

Each release, `/release` (`.claude/skills/release/SKILL.md`) replaces only
the part between the `guide` markers (what to test this round, named after
the release) and the per-release WhatsApp message, and updates Known limits
when one is fixed. The rest stays from release to release. It is all our own
words for players: no code words, no book text.

<!-- page:start -->

## Welcome {#welcome}

int-maj is a mahjong game for your phone: a 3D table, three bots that plan
their hands, and rooms for playing with friends. It has played Western
mahjong so far; the **Singapore style** is new, and you are the first to
play it.

This is the **alpha**: the game is complete, but it is new, so some things
will be wrong. We need you to play it the way you play at home and tell us
when something is off: a tai count, a payment, a tile you could not claim,
a screen that looks broken. The alpha runs for about **two weeks**, with a
new version every few days. Then Singapore goes public.

## Install it {#install}

The alpha has its own address: **https://int-dev.mah-jong.workers.dev**.
Open it on your phone, then put it on your home screen:

- **iPhone:** open the link in **Safari**, tap **Share**, then **Add to Home
  Screen**, then **Add**.
- **Android:** open the link in **Chrome**, open the menu **⋮** and choose
  **Install app** (or **Add to Home screen**).

Then play from the new icon, with the phone turned sideways. The game
updates itself: close it and open it again to get a new version. Your saved
games belong to this alpha address, so keep using the same icon.

## Start a Singapore game {#start}

1. On the start screen, under **Which mahjong do you play?**, tap
   **Singapore** (if another style is already picked, tap **Change style**
   first).
2. Pick the bots' level: Easy, Medium or Hard.
3. Tap **Play Singapore vs bots**.

Your table's house rules are in **Settings › Rules**: the minimum tai (1 or
2), the tai limit (5 or 10) and standard or half payments for bites and
kongs. The starting stack is fixed at 200. A change starts with the next new
game. **Settings › More › How to play** has a Singapore section,
and the whole rule sheet is at https://www.mah-jong.workers.dev/singapore-rules.

## Play with friends {#friends}

1. On the start screen, tap **Play with friends**, type your name and tap
   **New room**.
2. Under **Rules**, check that **Singapore** is picked (it follows the style
   you chose), then tap **Share link** (or read out the four-letter code).
3. Your friends open the link, or tap **Play with friends** and type the
   code. Bots play any empty seat, and the seat of anyone who drops out until
   they are back.

<!-- guide:start -->

## What to test in sg-alpha.4 {#test}

1. Let a call come up on a discard. Does the discard you would take glow with
   an arrow, and does its Chow or Pung button ring it? After a long think, does
   the meld sound still play?
2. In Singapore, offer a Chow where a Pung or a win could take the same tile.
   Is the Chow offered only when nothing stronger can take it?
3. In Singapore, hold a hand waiting on one tile with a sequence. With hints on,
   does the hint read two tiles away, and show 0 tai, not 4?
4. Win a hand and read the result card: is it tidier, and does its layout sit
   well on your phone?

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

Nothing is on the list right now. If something looks like a gap to you,
report it.

## Questions {#faq}

- **No sound?** On iPhone, the silent switch mutes the game too.
- **The screen looks wrong, or the game will not start:** close it fully and
  open it again. If that does not help, delete the icon and install it again
  from the alpha address. A saved game may be lost.
- **To start completely fresh:** **Settings › More › Reset all settings**, or
  clear the website's data in your phone's browser settings. That also
  deletes your saved game.

<!-- page:end -->

## WhatsApp messages

Written to `dist/alpha/` by `npm run tester-guide`, never committed. WhatsApp
keeps every line break, so each paragraph is one line there; `**bold**` here
becomes its own `*bold*`.

<!-- whatsapp-welcome:start -->
**int-maj Singapore alpha**: we test the Singapore style of int-maj before it goes public.

Everything you need is on this page: https://www.mah-jong.workers.dev/alpha

Bugs: Settings › More › Report a problem, in the game. Rule questions: here.

Thank you for testing!
<!-- whatsapp-welcome:end -->

<!-- whatsapp-release:start -->
**sg-alpha.4 is out.**

NEW: when a call is offered, the discard you would take glows with an arrow, and its button rings it. A problem report that GitHub cannot take straight away is now kept and filed later.

CHANGED: a Chow is only offered when no Pung or win will take the tile. Singapore hints read a one-tile sequence wait two tiles away, with no self-drawn figure, and the result card has a tidier layout.

FIXED: Singapore hints show 0 tai, not 4, for a one-tile Sequence Hand wait, and the two reports about it are fixed. A meld sound is no longer dropped after a long think.

Already playing? Close the game and open it again at https://int-dev.mah-jong.workers.dev. The label by Settings reads **sg-alpha.4**.

What did change exactly, how to install, what to try, and how to report: https://www.mah-jong.workers.dev/alpha

See something wrong? Settings › More › **Report a problem**, straight away.
<!-- whatsapp-release:end -->

<!-- whatsapp-nudge:start -->
This week, please try a **room with friends** in Singapore rules: Play with friends › New room › Rules › Singapore, then share the link. Anything odd? Settings › More › Report a problem. https://www.mah-jong.workers.dev/alpha
<!-- whatsapp-nudge:end -->
