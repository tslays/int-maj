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
2), the tai limit (5 or 10) and the starting stack. A change starts with the
next new game. **Settings › More › How to play** has a Singapore section,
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

## What to test in sg-alpha.1 {#test}

1. Install the game from the alpha address, pick **Singapore** on the start
   screen and play one whole game against the bots, to the final scores.
2. Watch the instant payments: a bite, a set of animals or flowers, and a
   kong should each pay at once. Tell us if one pays the wrong amount or not
   at all.
3. Check the tai on the result screen against what you would count at home.
4. Change the house rules (for example 2 tai minimum and a 10-tai limit) and
   play another game.
5. Play one room with at least one friend, in Singapore rules.
6. Read **How to play › Singapore**. Is anything unclear or different from
   how you play?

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

These are known and on the list; no need to report them.

- Paying for all is only charged for the risky discards. The cases counted
  by how many tai a player has exposed are not in yet.
- The hidden eighth flower, a Thirteen Wonders that robs a concealed kong,
  and the Heavenly Hand are not in yet.
- A kong on the very last tile of the wall is not offered yet.
- The Hints button and the index of all hands are for Western games only;
  they are hidden in a Singapore game.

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

<!-- whatsapp-install:start -->
Welcome to the int-maj Singapore alpha! 🀄

Open https://int-dev.mah-jong.workers.dev on your phone and add it to your home screen (iPhone: Safari › Share › Add to Home Screen; Android: Chrome › ⋮ › Install app). Then play from the icon, phone sideways.

**Your first task:** on the start screen, under Which mahjong do you play?, tap **Singapore** and play one game against the bots to the end.

The whole guide: https://www.mah-jong.workers.dev/alpha
<!-- whatsapp-install:end -->

<!-- whatsapp-release:start -->
**sg-alpha.1 is out.** The first Singapore alpha: the start screen asks which mahjong you play, then the full Singapore game against three bots, instant payments for bites, sets and kongs, your own house rules in Settings › Rules, and Singapore rooms with friends.

Close the game and open it again: the small label by the Settings button reads **sg-alpha.1**.

What to try this round, and how to report: https://www.mah-jong.workers.dev/alpha

See something wrong? Settings › More › **Report a problem**, straight away.
<!-- whatsapp-release:end -->

<!-- whatsapp-nudge:start -->
This week, please try a **room with friends** in Singapore rules: Play with friends › New room › Rules › Singapore, then share the link. Anything odd? Settings › More › Report a problem. https://www.mah-jong.workers.dev/alpha
<!-- whatsapp-nudge:end -->
