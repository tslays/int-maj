# Balance: the easy special hands, and the "Rare" hand set

Status: **the Rare hand set is built, and offered on the redesigned Options
sheet (§7).** The owner wanted a
house rule that lets a player explore the special-hand catalogue without the
bots going out early on a handful of easy hands (2026-11-15), and decided on
2026-11-15: these five hands, the name "Rare" as the narrowest step of
"Hands in play", a redesigned Options sheet, and the two book readings in §5
settled first.

## 1. The question

Bots finish early with Crazy Chows, and Three Philosophers, Robin and Little
Robert feel far too easy. Which hands should a balancing house rule leave
out, and where should it stop?

## 2. First pass (owner's scratch analysis, superseded)

East committed to one special hand from the deal and played only for it, in
120 games per hand, against three Hard bots.

- **Run 1** (East aims with the engine's planner, `handTarget`) is invalid for
  most hands: the planner tracks only hands within `MAX_MISSING = 6` missing
  tiles (`src/core/styles/western/game/bot/plan.ts`), so most hands were never pursued.
  For the hands it did engage: Crazy Chows 67.5 %, Three Philosophers 42.5 %,
  Robin 33.3 %, Little Robert 27.5 %, Big Robert 10.0 %.
- **Run 2** (East discards towards the versions in `bot/targets.ts` and never
  melds): Crazy Chows 15.8 % [10.4, 23.4], Big Robert 5.8 %, Triple Knitting
  5.0 %, Robin 5.0 %, everything else 0-2.5 %. At 120 games most hands cannot
  be told apart.

Read with care:

- Crazy Chows is concealed only (`exposedTier: null`), so melding does not
  explain the gap between the two runs. The planner re-searches the whole
  catalogue every turn, while Run 2 used a fixed list of versions
  (`docs/HINT-ODDS.md` §10 found the same).
- The race figures recorded with it (others win about 70 %, about 35 % drawn)
  add up to more than 100 %, so one of them has another denominator.
- The direct measurement below replaces this pass.

## 3. What the bots win with (bot-only soak)

`node scripts/bot-soak.ts 500 4 --exclude=<ids>`: 500 first hands of fresh
games, all four seats played by the real bots, the same seeds `bots-0` ...
`bots-499` in every row, so the rows compare like for like. Measured on
2026-11-15 at `main` 79f78cb.

| Left out | Drawn | Wins | Most-won hands (share of wins) | Wall left at a win |
| --- | --- | --- | --- | --- |
| nothing | 35 % | 323 | Crazy Chows 34 %, Three Philosophers 10 %, Robin 10 %, Big Robert (mixed) 6.5 % | 30 tiles |
| the four (A) | 50 % | 248 | Big Robert (mixed) 18 %, Five Odd Honours 10 %, Windy Chow 10 %, Triple Knitting 9 % | 23 |
| **the five (A + B)** | **52 %** | **239** | Windy Chow 12 %, Five Odd Honours 11 %, Triple Knitting 11 %, Ordinary 9 %, All Pair 9 % | **21** |
| **Rare set** (Pictured less the five; 16 hands) | **56 %** | 222 | Windy Chow 13 %, Five Odd Honours 13 %, Triple Knitting 12 %, Big Robert (limit) 9 %, Ordinary 9 % | 21 |
| eight (A + B + C) | 64 % | 180 | All Pair 13 %, Ordinary 12 %, Wriggly Snake 9 %, Big Robert 9 % | 20 |

- A = `crazy-chows`, `three-philosophers`, `robin`, `little-robert`
- B = `big-robert-mixed` (displayed as "Big Robert", the half-limit version
  with different numbers in each suit; the limit hand `big-robert` stays in)
- C = `five-odd-honours`, `windy-chow`, `triple-knitting`
- The Rare row also leaves out the Pictured set's twelve (§6); measured
  2026-11-15 on the branch that added the set.

With nothing left out, 96 % of bot wins are special hands, and Crazy Chows
alone is a third of them. Bots make about 0.3 calls a hand, so Little Robert,
which is mostly built by claiming, shows up rarely (2 wins): it is in the cut
for what it does in human play, which the soak does not measure.

**Ordinary Mah Jong** won 10 of 323 hands (3 %) with nothing left out, and
20-22 in every cut row (8-12 %). The Western ordinary hand must be in one suit
with at most one chow, which a mixed deal rarely gives, and it scores by
calculation, far below the 500 of a half-limit hand. The bots plan by
expected points, so they seldom aim for it. It is the basic hand of Part I,
not a catalogue hand, and leaving it out would change the game itself.

## 4. Where to stop: the five

- **Four is not enough:** Big Robert (mixed) takes over as the bots' default,
  at nearly twice the next hand.
- **Five is the point** where no hand wins more than about 12 % and the top
  six are close together. Hands run longer (a win with about 21 tiles left,
  against 30), which is the room a player needs to build something unusual.
- **Eight goes too far:** two hands in three are drawn, and the spread of
  winning hands is no flatter than with five.

The five share one shape, which is the rule's principle: **each is built only
from chows, pungs or runs with free numbers, spread over mixed suits, with no
wind, dragon or number required.** The Western ordinary hand must be one
suit, so these hands work like the Chinese ordinary hand (R-018) paid at half
or full limit, and almost any deal is already halfway to one. Every hand left
in play needs particular honours, particular numbers or a single suit.

Caveats:

- Bots only. A human chasing a rare hand adds draws on top of the 52 %, and
  each drawn hand makes a Goulash more likely.
- 500 hands give about ±4 points on the drawn rate and a few points on each
  hand's share; the order of the top hands after the cut is not settled.
- Points per win were not measured.

## 5. Two book readings, settled from the page

Both were open in the engine's notes, but `rules/RULES.md` Part III §2 had
already settled them, and the page images agree (read 2026-11-15). Neither
changes the balance picture.

- **Three Philosophers** `[C p. 15]` prints "LIMIT (Concealed)  Fishing = 400",
  with a chow in each suit, a "Mixed Chow" of 4 Bamboo, 5 Circles,
  6 Characters, and "Pair any suit". The limit tier is the book's, not an
  assumption.
- **Crazy Chows** `[C p. 16]` prints "HALF LIMIT (Concealed)  Fishing = 200",
  four mixed chows and a "Mixed Pair" of 6 Bamboo and 6 Circles, fully
  visible. The engine's reading (the same number in two suits) is right.
  The page's chows run Circles-Bamboo-Characters and the Three Philosophers
  chow Bamboo-Circles-Characters, so a mixed chow's suit order is free.

The stale notes and the `provisional` flag on Crazy Chows are corrected in
`src/core/styles/western/patterns/table.ts`.

## 6. The Rare hand set

**Name and place.** "Rare", the fourth and narrowest step of "Hands in
play": Companion, Pictured, Rare (the All step went with the Illustrated
level, owner ruling 2026-12-02). Each step leaves out more than the one
before, so Rare also leaves out what Pictured does (the unpictured hands) and
plays 72 of the 84 hands.

**Rule text:** `rules/RULES.md` Part III §5, set 4.

**Legitimacy.** It changes only which hands are available, for every seat
alike, which is what §5 already allows. No rule of play, tier, payment or
fishing figure changes. A bots-only version would make one seat's legal win
illegal, which is a rule of play; it is not offered.

**In the code:** `easyMixed` on the five patterns, `EASY_MIXED_HANDS` and
`HAND_SET_EXCLUDED.rare` in `src/core/styles/western/patterns/table.ts`; `houseRulesOf` reads
it back (`src/table/session.ts`), and the left-out list names the variant
"Big Robert (half limit)". Tests: `test/core/styles/western/house-rules.test.ts` (the
printed examples score nothing under Rare, and the hands are no wait, hint or
bot plan), `test/table/report.test.ts`, `test/table/api.test.ts`.

## 7. The Options sheet redesign

On a phone in landscape the old two-column sheet was taller than the screen,
and the house rules started below the fold. The sheet now has three tabs
(Game, Table, Rules), one height for all of them, and New game, Help and
Report under every tab.

- **Hands in play** is a filter of three steps, Companion, Pictured,
  Rare, each leaving out more, with a count of the hands that stay ("72 of 84
  hands", as the hand index counts them). The note names only what the chosen
  step adds, so Robin, already out of Pictured, is not named again under
  Rare. Rare's note says it is our own rule and why: the easy hands nearly
  any deal is halfway to are out, so the rarer ones are worth chasing.
- **Optional rules**: the Goulash switch (C p. 55), off by default. (The
  "Announce fishing to win" rule was removed on 2026-12-02: neither book
  requires it.)
- A rule changed mid-hand shows "Changes start next hand" in the header and
  an amber light on the Rules tab.

On a landscape phone the Rules tab scrolls a little when Rare is chosen;
Game and Table fit.

## 8. Still to measure (Western)

Rerun the soak with a seat that chases rare hands, to see the drawn rate a
player meets, and record points per win.

## 9. Singapore bots: Easy, Medium and Hard (2026-11-26)

The first Singapore bot was a greedy rule-of-thumb policy that never priced
tai and read none of the house rules; its three levels differed by a few
switches. `node scripts/bot-duel.ts 400 <a> <b> duel --style=singapore` (one
South seat at level a against three at level b; 25 % of the wins is no edge):

| Duel | Before: South's share of wins | Fed a winner |
| --- | --- | --- |
| Hard against three Easy | 27 % | 55 |
| Hard against three Medium | 27 % | 60 |
| Medium against three Easy | 26 % | 56 |

The levels were in effect one bot. The planner that replaced it
(`src/core/styles/singapore/bot/`, docs/ENGINE.md "Singapore") was tuned
against the old bot (one new seat against three old Hard), on seeds
`sw-*` / `pa-*` / `pb-*` / `pc-*`:

- **The race discount (`haste`)** is the setting that matters. At 0.7 the new
  Hard chased far tai lines and won 9 % of wins; at 0.5 34 %, at 0.35 46 %.
- **Defence** at full weight cost wins and did not cut feeding; at a quarter
  weight it fed least (28-37 in 300 hands against 38-44 with none) for the
  same points. Hard uses 0.25, Medium 0.1, Easy none.
- **Bonus tiles to come** are priced in: a plain hand with no tai yet still
  expects an animal or own flower, and the 4-tai Sequence Hand is worth that
  only while no bonus tile is likely.

Settings (`SKILLS` in `bot.ts`), and the check on fresh seeds `confirm-*`
(800 hands each):

| Level | Lines | haste | Defence | Noise | Duel | South's share | Fed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Easy | plain hand | 0.6 | 0 | 0.3 | | | |
| Medium | all | 0.5 | 0.1 | 0.2 | Medium v three Easy | 35 % | 118 |
| Hard | all | 0.35 | 0.25 | 0 | Hard v three Medium | 32 % | 117 |
| | | | | | Hard v three Easy | 47 % | 96 |

Against three old Hard bots the new Hard wins 46 % of wins, Medium 36 %,
Easy 22 % (Easy, which never defends, loses points: it feeds most). With the
house rules at their extremes it keeps its edge (250 hands each): minimum 2
tai 39 %, limit 10 38 %, shooter pays all 37 %.

Bot-only soak, `node scripts/bot-soak.ts 400 --style=singapore --level=<l>`:

| | Drawn | Calls a hand | Tai a win | Paid for all | Kongs a hand |
| --- | --- | --- | --- | --- | --- |
| Old bot | 20 % | 5.8 | 2.53 | 0 | 0.93 |
| Easy | 16 % | 7.3 | 1.90 | 10 | 0.57 |
| Medium | 9 % | 4.5 | 2.28 | 1 | 0.40 |
| Hard | 3 % | 4.0 | 2.24 | 1 | 0.34 |
| Hard, minimum 2, limit 10 | 11 % | 3.9 | 2.88 (no 1-tai wins) | 3 | 0.42 |

A decision takes about 1.5 ms. Still to measure: how the levels feel to a
human player; whether Hard should fold harder late in the hand against a
seat showing three sets.

## 10. Riichi bots: Easy, Medium and Hard (2026-12-04)

Phase E of the Riichi plan replaced the first Riichi bot (it threw for the
fewest steps from ready and the most tiles that help, never called and always
declared riichi) with a planner and a defence
(`src/core/styles/riichi/bot/`, docs/ENGINE.md "Riichi"). Every choice is
priced in expected points; a ready hand is scored exactly by the engine's
own scorer.

**How to measure.** A Riichi hand's points vary widely, so a plain duel of
2,000 hands cannot tell two close bots apart (the error is about ±100 points
a hand). `bot-duel --duplicate` plays each deal four times with the
challenger in every seat, so the luck of the deal cancels:
`node scripts/bot-duel.ts 1000 <a> <b> dup --style=riichi --duplicate`
(4,000 hands). Against identical bots it gives about -18 points a hand, the
riichi deposits left on the table at a draw. Points are the seat's change
with the deposits, not only the ledger.

**What the tuning found** (one new seat against three of the first bot,
2,000 hands, the seat rotating):

- **Speed first** is the setting that matters. Priced purely by expected
  points, the planner trades a step towards ready for dora, a yakuhai pair or
  a flush too often, and lost 387 points a hand to the first bot (16 % of
  the wins). Requiring a throw that leaves the hand a step further from ready
  to be worth a quarter more than the best (`speedFirst` 0.25) turned that
  into +255 (26 %); half and a whole cost a little again (+172, +133).
- **Defence** at full weight then added about 100 points a hand against the
  first bot, which declares riichi on every ready hand (+350, feeding 253
  wins instead of 345); 1.5 was no better. Against a Medium field the weight
  hardly matters (0.25 to 1 within the error).
- **Calls** and the riichi choice: shifting the call margin either way, or
  always declaring riichi, changed nothing measurable.
- **Ready at the draw** is priced (about 1,500 points for a ready hand at
  an exhaustive draw, J-081), so late in the hand the bot still plays for
  ready instead of throwing at random.

Settings (`SKILLS` in `bot.ts`) and the checks:

| Level | Lines | Speed first | Defence | Noise | Riichi |
| --- | --- | --- | --- | --- | --- |
| Easy | plain, seven pairs, kokushi | 0 | 0 | 0.25 | always |
| Medium | all | 0.12 | 0.5 | 0.1 | when worth more |
| Hard | all | 0.25 | 1 | 0 | when worth more |

| Duel (duplicate, 4,000 hands) | Share of wins | Fed | Points a hand |
| --- | --- | --- | --- |
| Hard against three Medium | 28 % | 560 | +40 |
| Medium against three Easy | 35 % | 405 | +976 |

| Against three of the first bot (2,000 hands) | Share of wins | Fed | Points a hand |
| --- | --- | --- | --- |
| Hard | 25 % | 253 | +350 |
| Medium | 20 % | 290 | -98 |
| Easy | 14 % | 394 | -902 |

Bot-only soak, `node scripts/bot-soak.ts 400 --style=riichi --level=<l>`,
rates per seat and hand as player statistics keep them (a strong human on
Tenhou: about 21 % wins, 12 % deal-ins, 19 % riichi, 33 % calls, 15 %
drawn hands):

| | Drawn | Win | Deal-in | Riichi | Call | A win pays |
| --- | --- | --- | --- | --- | --- | --- |
| First bot | 10 % | 23 % | 17 % | 45 % | 0 % | 6,842 |
| Easy | 24 % | 19 % | 14 % | 20 % | 56 % | 7,689 |
| Medium | 19 % | 20 % | 14 % | 22 % | 56 % | 7,338 |
| Hard | 13 % | 22 % | 15 % | 26 % | 49 % | 7,055 |

A decision takes about 2 ms.

### Calls and all last (2026-12-05)

Two known faults, both fixed for Hard and Medium. Easy is meant to call
freely and play for points, so it keeps its settings; only the value-pair
fix below reaches it.

**Calls.** The bots called on half their hands (strong players: a third).
Following each seat's first call to the end of the hand (Hard, 600 hands)
showed where: a pon of a dragon or a wind won a quarter to a third of the
hands that made it, but a chii or a pon of a suited tile made two or more
steps from ready won one hand in ten and lost about 1,000 points a hand.
Two causes in the planner:

- *Call reach.* An open line was priced as if every step after a call came
  almost twice as fast (a call off any of three players). It does not: a
  chii needs the left player's discard, opponents keep the tiles a hand
  needs, and an open hand folds badly. The reach is now a level setting
  (`callReach`): Easy 0.9 (as before), Medium 0.6, Hard 0.4. Hard swept at
  0.5, 0.4 and 0.3 against today's Hard: 42 %, 36 % and 35 % calls, all
  better on points; a flat cost per call or a margin per step from ready
  cut calls to a fifth and gained nothing.
- *A closed hand's value pair.* A closed hand counted a 55 % chance that its
  dragon or wind pair becomes a set, which is the chance with a pon. A hand
  that stays closed for riichi can only draw the third tile (about 25 %).
  Counting the pon there made staying closed look better than the pon
  itself, so with the lower reach Hard let the first dragon go.

**All last.** In the hand that may end the game (the last dealer of the
last round, or the extension round; the view now says so) the bots priced
only points. `bot/placement.ts` prices a win, a deal-in and a riichi
deposit in points of the final score: their points plus the uma and oka of
the place they lead to (J-091, H-9), the winner of a deal-in known, the size
of a hand spread around its estimate so a threshold is not a cliff; a win
also ends the chance that a seat behind passes this one. A ron that leaves
the seat where it stands may pass when its own draw would move it up (the
wait is furiten after, so what is left is priced by tsumo). Hard counts the
place fully, Medium half; the dealer plays on for points, as its game goes
on while it wins (with place pricing it lost 0.7 to 1.3 final points a
game).

How it was measured: a scratch harness that starts each game at South 4
from sampled standings (seven hands of typical results), the challenger in
each seat in turn against three of today's Hard, and compares the
challenger's final score (points and uma) game by game with the same
challenger playing all last for points: 8,000 games, about ±0.2 final
points of error. Place pricing gained **+0.17** a game (first place +0.7,
third and fourth about even). That is within the error: against bots that
ignore the place, a place-aware seat gains little. The change is in how a
seat plays at all last, which people notice: a deal-in that costs a place
weighs far more than its points, a win that moves the seat up far more than
one that does not, and last place lets a ron pass that leaves it last when
its own draw would move it up.

Settings now (`SKILLS` in `bot.ts`):

| Level | Lines | Speed first | Defence | Noise | Riichi | Call reach | Place at all last |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Easy | plain, seven pairs, kokushi | 0 | 0 | 0.25 | always | 0.9 | no |
| Medium | all | 0.12 | 0.5 | 0.1 | when worth more | 0.6 | half |
| Hard | all | 0.25 | 1 | 0 | when worth more | 0.4 | full (not as dealer) |

Bot-only soak, 400 hands, before and after:

| | Drawn | Win | Deal-in | Riichi | Call | A win pays |
| --- | --- | --- | --- | --- | --- | --- |
| Easy, before | 24 % | 19 % | 14 % | 20 % | 56 % | 7,689 |
| Easy, after | 27 % | 18 % | 14 % | 19 % | 57 % | 7,628 |
| Medium, before | 19 % | 20 % | 14 % | 22 % | 56 % | 7,338 |
| Medium, after | 15 % | 21 % | 15 % | 23 % | 49 % | 7,089 |
| Hard, before | 13 % | 22 % | 15 % | 26 % | 49 % | 7,055 |
| Hard, after | 13 % | 22 % | 14 % | 30 % | 38 % | 7,171 |

(Easy's row moves within the soak's noise; its settings did not change.)

| Duel (duplicate, 4,000 hands) | Before | After |
| --- | --- | --- |
| Hard against three Medium | 28 % of wins, +40 a hand | 28 % of wins, +134 a hand |
| Medium against three Easy | 35 % of wins, +976 a hand | 37 % of wins, +1,145 a hand |
| New Hard against three of today's Hard | | +69 a hand (identical bots: about -20) |

Still to measure: how the levels feel to a human player, and the price of
calls against people who read open hands. Hard now declares riichi on 30 %
of its hands (strong players: about 19 %), the other side of calling less;
its riichi choice was not tuned here.
