# Learning journey

How a new player learns each style: a short course that teaches by doing, a
look-up reference, drills and just-in-time tips, all built on one topic list per
style. The owner approved this plan on 2026-12-02; it is delivered in five pull
requests (below), and all five are done. This file is the plan later
sessions work from.

## The four parts and their roles

| Part | What it is for | Where it lives |
| --- | --- | --- |
| **Course** | Teaches once, by doing, on a staged table. | Start screen, *Learn & practice* |
| **How to play** | The look-up reference, any time, also from the in-game menu. | `app/src/guide.ts` |
| **Drills** | Keep a skill sharp. | Practice, `app/src/practice.ts` |
| **First-game tips** | A nudge the first time something happens at the table. | `app/src/tips.ts` |

All four share **one topic list per style** (`app/src/topics.ts`). A topic is
one thing a player learns (the aim, the calls, fishing...). It belongs to the
beginner or the advanced course and names its How to play cards, the drills
that train it, the tips that touch it and, once the course exists, its lesson.

How they point at each other, once the course is built:

- A Rules card in How to play gets a **Try it (90 s)** button that opens its
  lesson.
- A lesson's card and drill stay reachable from How to play and Learn &
  practice; the end card itself offers only Back and Next lesson (owner,
  2026-12-03).
- Finishing a lesson marks that topic's tips as seen, so the table does not
  explain again what the player has just done.

## The player's journey

1. Pick a style on the start screen.
2. The first *Play vs bots* in a style shows one sheet, once per style:
   **Take the 10-minute course** or **I know how to play**.
3. The beginner course, then **Play your first game** against Easy bots.
4. During the first games, some tips gain a **Learn this (90 s)** link to an
   advanced lesson: the first Goulash, the first chance to fish, the first
   special hand.
5. After a few games, the *Learn & practice* card suggests the advanced course.
6. **Go deeper.** Western: the two books, by full title, author and ISBN, taken
   from the books' own pages in `tslays/int-maj-rules`, as plain text (no
   covers, quotations or shop links). Singapore: the rule sheet PDF (versioned
   file name, metadata stripped; `site/booklet/`).

Nothing ever opens by itself when the app starts.

## Start screen

- The Practice card becomes **Learn & practice**. It opens on a menu:
  *Learn* (the beginner course's card, then the advanced course's), then
  *Practice*, one card per drill with a line on what it asks. A drill opens
  on a page of its own, headed by its name, with the streak; Back (the
  button, Escape or the phone's back) returns to the menu (owner,
  2026-12-03: three drills above the courses and a question under them
  read as a muddle).
- Its small line reads "New? A 10-minute course, then drills" until the
  beginner course is done.
- A light checklist shows progress (for example *Beginner ✓, Advanced 3/8*). No
  badges, no points.

## The beginner course

About 8 to 10 minutes: 6 lessons of 60 to 90 seconds each.

- Every step is one sentence and one tap on the real table. A tap is
  required on a particular tile or button only for the move the step teaches
  (a throw, a call, a kong, Mah Jong); a wrong one gets a gentle nudge. A set
  to recognise (a pung, a chow, the winning tiles) is shown, raised and
  ringed, and any tap goes on, throwing nothing (owner, 2026-12-03: never
  make the learner tap things only to point them out). The hand is locked
  unless the step asks for a move made with its tiles (a throw, a kong, a
  Goulash pass) or is the free hand: while the coach asks for Next, waits
  for a button or the others play, a tap on the hand lifts nothing, the
  coach says "Tap Next to go on" (or what else to do) and Next pulses; the
  hint marks (the fish, the gold arrows of the throws that leave you
  waiting) stay off the hand but for the free hand, so the only arrow is
  the coach's (owner, 2026-12-03). No fail screens,
  timers or quizzes.
- Lessons can be skipped and resumed; progress dots show where you are.
- **Western:** the tiles; the aim (four sets and a pair); a turn; calls (pung
  from anyone, chow only from the player on your left, a kong and its
  replacement tile); winning, with a one-line teaser for fishing; a guided
  first hand against Easy bots.
- **Singapore:** the same frame, plus animals, the minimum tai and a one-line
  note that some payments are made at once.
- **Riichi:** the same frame, plus the red fives and the dead wall, the need
  for a yaku, and riichi declared and won by tsumo (Phase G, below).

## The advanced course

About 8 topic lessons of roughly 90 seconds. Each opens on its own and none is
ever locked.

- **Western:** fishing, special hands and their tiers, scoring, payments,
  Goulash, Bouquet, false Mah Jong, reading the table.
- **Singapore:** six lessons: tai and payment, instant payments: kongs,
  instant payments: bites and sets, paying for all, missed tiles, the end of the wall (PR 5 below).
- **Riichi:** eight lessons: yaku, dora, furiten, han and fu, payments and
  sticks, rounds, dealer and draws, big hands, reading the table (Phase G,
  PR 3 below).

Its end card, like every lesson's, has only Back and Next lesson (owner,
2026-12-03); a topic's drill stays in Learn & practice and How to play.

## How the advanced course is built (PR 3)

- **The lessons** are the style's `advanced` lessons, beside the beginner
  ones (`src/table/course-western-advanced.ts`, one per advanced topic, in
  the order fishing, special hands, scoring, payments, Goulash, Bouquet,
  false Mah Jong, reading the table). They run on the same frame: a stacked
  deal, scripted throws, the same steps, plus two moves a beginner never
  makes (a Goulash exchange and the Bouquet choice) and a table option (the
  Goulash lesson is dealt as a Goulash). `POST /api/course/start` takes
  `track: "advanced"`; every answer about the lesson carries `course.track`.
  Lines cite `rules/RULES.md` as `R-nnn`, `II-n` (a hand of Part II),
  `III-n` (a section of Part III) or `Cn` (a row of Part III §4);
  `test/table/course.test.ts` plays each through on the engine and checks
  the figures the scoring, special-hand and payment lessons say.
- **Never locked.** Learn & practice lists the eight under the beginner
  course, each ticked when done, with the checklist *Beginner ✓* (or
  *Beginner n/6*) and *Advanced n/8*. Before the beginner course is done the
  list only says "Best after the beginner course".
- **Ways in.** How to play's advanced cards have Try it (90 s). The beginner
  course's last card has a quieter "Advanced course" button (to Learn &
  practice). The first Goulash, the first chance to fish and the first
  special-hand win of a real game each show their first-game tip with
  "Learn this (90 s)": the lesson opens over the game and Back returns to it
  (a tip shows only while tips are on, so "No more tips" stops the links
  too). After three hands of a style played to a result
  (`course-progress.ts`, `READY_FOR_MORE`), the Learn & practice card's line
  reads "Ready for more? Advanced course" until every advanced lesson is
  done.
- **Review boards**: `/?course=western-advanced&lesson=1..8`.

## How the Singapore advanced course is built (PR 5)

- **The lessons** are data on the same frame
  (`src/table/course-singapore-advanced.ts`), six, in the order tai and
  payment, instant payments: kongs, instant payments: bites and sets,
  paying for all, missed tiles,
  the end of the wall. Every seat's hand and the draws that
  matter are stacked with no bonus tile among the bots', and every bot seat
  keeps a scripted throw while the lesson needs it, so it lets every call go
  by; each lesson is dealt at the default house rules. Lines cite
  `rules/singapore/RULES.md` as `S-nnn`; `test/table/course.test.ts`
  plays each through on the engine and checks what they say: the 4-tai Half
  Flush paid 16/8/8, the kong payments (4 concealed, 2 from a throw), the
  dealt bite (4) and the drawn one (2), the thrower of the third dragon
  paying the whole 3-tai win (16), and the South wind barred after a miss
  but won from the wall.
- **The bite and the throw.** The plan's one topic did not match the rules:
  a bite is one of the instant payments of bonus tiles (S-031, section D of
  the rules), kongs are paid by section E, and what a throw costs is the
  payment table (the thrower pays double, S-101) and paying for all
  (S-110-S-114). So kongs and bites are a lesson each (*Instant payments:
  kongs*, on the card once called *Paid at once*, now about kongs; *Instant
  payments: bites and sets*, a new card and topic; named after the consensus
  rules' term, owner 2026-12-03), and the throw is taught in *Tai and payment* and *Paying for
  all*.
- **Never locked**, as for Western: Learn & practice lists the six, ticked
  when done, with *Advanced n/6*, and "Best after the beginner course" until
  that is done.
- **Ways in.** How to play's Advanced cards have Try it (90 s). The beginner
  course's last card has "Advanced course". "Learn this (90 s)" sits on the
  first-game tips it matches: the first instant payment (the kong lesson
  when a kong was paid first, else the bites and sets one), the end of the wall and
  the first result (tai and payment). "Ready for more?" after three
  Singapore hands played to a result.
- **No house rules.** The planned house-rules lesson was dropped (owner
  ruling below): the *House rules* card moved to Using the app, with the
  rule sheet's card, and says only that house rules exist, are not official
  and that the standard is 1 tai to win, changed in Settings.
- **Review boards**: `/?course=singapore-advanced&lesson=1..6`.

## Rules discipline

**Owner ruling, 2026-12-03: the courses teach the official rules only.**
House rules are not official rules and are no part of any course, beginner or
advanced, of any style: no lesson teaches a house-rule option or relies on
one, and no line cites one. A course teaches the standard (for Singapore, 1
tai to win, the 5-tai limit and the standard payments). How to play only
says that house rules exist, that they are not official, what the standard
is and that Settings changes them, in Using the app, with no Try it.

Every line of a lesson stays within `rules/RULES.md` (Western),
`rules/singapore/RULES.md` (Singapore) or `rules/riichi/RULES.md` (Riichi),
all in the private `tslays/int-maj-rules`, and cites the rule number in the
code. The rule numbers are ours alone: no player ever sees one, in a lesson
or anywhere else (owner, 2026-12-04), so they live in `cite` and the coach
never draws it. For Riichi the standard is the **Casual** preset, the
default: no lesson teaches a Tournament value or a Custom switch. Each line is
checked against the engine and the pages. Lessons drive the real engine, not
a separate tutorial path. No book text is copied here or into the app
(`CLAUDE.md`).

## The topic lists today

`app/src/topics.ts` holds the list of each style; `guide.ts` builds How to
play from it:

- **Basics**: the beginner topics' cards, topic after topic in course order.
- **Advanced**: the advanced topics' cards, the same way.
- **Using the app**: every other card (helpers, menu, settings, saving,
  phone, report, tips), listed once in the style's `app` list.

The card ids are typed from the list, so the guide does not compile with a card
missing or a card no tab shows. `test/app/topics.test.ts` checks that every
topic has a card, every Rules card belongs to exactly one topic, and the
drills and tips a topic names exist. A topic's `lesson` names its lesson
(Western's beginner topics since PR 2), or is `null`; `COURSE_LESSONS` lists
each style's course in order, and `test/app/course.test.ts` checks it against
the course the table plays.

Some planned lessons have no How to play card yet, and so no topic yet:

- Western: none since PR 3, which added the cards and topics of special
  hands, scoring, payments, the Bouquet and false Mah Jong with their
  lessons. (The tiles got its card and topic with its lesson in PR 2.)
- Singapore: none since PR 5, which split *Paid at once* into *Kongs paid
  at once* and a new *Bites and sets* card and topic (the bite and the
  throw, below). (The tiles got its card and topic with its lesson in PR 4;
  the topic holds the *Animals and flowers* card too.)

The pull request that writes such a lesson adds its card and its topic
together, so the rule "every topic has a card" keeps holding. The guided first
hand is a lesson that practises the beginner topics and needs no card of its
own. A topic may also have cards but no lesson of its own (Western's Reshuffle
sits in *A turn*).

## How the course is built (PR 2)

- **The deal.** `newGame` takes a stacked deal (`NewGameOptions.stack`,
  `src/core/kernel/game/stack.ts`): the tiles each named seat is dealt, the
  live wall's next draws and the loose tiles, declarative and checked by the
  style's `checkOptions` against its own tile set. The wall is shuffled from
  the seed as ever and the stacked tiles are laid in where the deal and the
  draws take them, so the hands after it and every golden trace are
  unchanged, and a lesson replays the same way every time.
- **The lessons** are data (`src/table/course-western.ts`, played by
  `src/table/course.ts`): a seed, the stack, the others' throws the lesson
  needs (a seat with a scripted throw left throws it and lets calls go by;
  after its last the Easy bot plays it), and the steps `{ say, expect, cite }`.
  `expect` is a Next, a set shown (`show`: its tiles go up together,
  ringed, while the coach names it, and any tap on the table, a tile, the
  bubble or Next goes on; hover and the keys lift nothing meanwhile), a move
  at the table (the one place a particular tile or button is required), or a
  free hand. They run on the same `apply`, `viewFor` and bots as the review boards,
  behind `routeApi` (`/api/course`, `/api/course/start`, `/api/course/next`;
  every answer about a lesson carries `course`, the step in hand).
  `test/table/course.test.ts` plays every lesson through on the engine.
- **The coach** (`app/src/course.ts`) is a bubble on the real table: the
  lesson and its progress dots, one sentence, Next, Skip and Leave; the tile
  or button asked for is marked, every move and tap is gated to the step, and
  a wrong one gets a nudge. The end card has only Back and Next lesson
  (owner, 2026-12-03: links to the card and drill there were too busy for a
  beginner; they stay in How to play and Learn & practice); after the last, "Play your first game" on Easy
  and the two books (`app/src/books.ts`). Progress is kept per style on the
  device (`app/src/course-progress.ts`); a finished lesson marks its topic's
  tips as seen. A Singapore course needs only its lesson data, its stacks
  checked by the Singapore style, and its ids in `COURSE_LESSONS`.
- **Review board**: `/?course=western&lesson=1..6` opens a lesson at its first
  step, keeping no progress and sending no statistics.

## How the Singapore beginner course is built (PR 4)

- **The lessons** are data on the same frame (`src/table/course-singapore.ts`):
  the tiles (the suits, the honours, a flower and an animal set out and
  replaced), the aim, a turn (a flower drawn and replaced), calls (pung,
  chow from the player before you, a concealed kong and its instant
  payment), winning with the minimum tai (a dragon pung's 1 tai, won on a
  discard: the thrower pays 2, the others 1 each) and a guided first hand
  against Easy bots, whose last line says that kongs and some bonus tiles
  are paid at once. Every seat's hand is stacked where it matters, with no
  bonus tile among the bots', so nothing is paid out in a lesson that does
  not teach it. Lines cite `rules/singapore/RULES.md` as `S-nnn`; every
  lesson is dealt at the default house rules whatever the player has set. `test/table/course.test.ts` plays each through
  on the engine and checks the bonus tiles, the kong payment, the tai and the
  payment the lessons state; the tap rule (a tap only for a move) covers
  every style's lessons.
- **Hooks**, as for Western: the Learn & practice line and checklist, the
  one-time offer on the first Singapore Play vs bots (a player who saw the
  Singapore first-turn tip before the course existed is not asked), "Play
  your first game" on Easy, Try it (90 s) on the Basics cards, tips marked
  seen and the course statistics.
- **Go deeper** is the club rule sheet (`app/src/rule-sheet.ts`): the existing
  link to the newest `site/booklet/*-vN.N.pdf` (printed by
  `rules/tools/print-booklet.js`, metadata stripped), shown on the last card
  and at the foot of How to play's Rules tabs.
- **Review boards**: `/?course=singapore&lesson=1..6`.

## How the Riichi beginner course is built (Phase G, PR 2)

- **The lessons** are data on the same frame (`src/table/course-riichi.ts`):
  the tiles (the suits, a red five, the honours, no flowers, the dead wall
  and its indicator), the aim (sets and a pair, and a yaku: the dragon pung),
  a turn (the pond in rows of six), calls (pung, chow from the player before
  you, no throwing back the tile taken, an open hand cannot declare riichi, a
  concealed kong and its second indicator), riichi and winning (riichi
  declared on the second throw, so it is not double riichi; one locked throw,
  so no ippatsu; a tsumo with a dragon pair, so no pinfu: riichi and menzen
  tsumo, 2 han, 1,000 from each and the stick back) and a guided first hand,
  whose last line points at dora and furiten. Every seat's hand is stacked
  where it matters: no bot near ready, no nine terminals, no four winds
  thrown. The dora indicator comes from the seed, picked so the winning hand
  holds no dora or ura dora. Lines cite `rules/riichi/RULES.md` as `J-nnn`;
  every lesson is dealt at Casual. `test/table/course.test.ts` plays each
  through and checks the second indicator, the yaku and the payment.
- **The Riichi move**: a step may ask for `Riichi` with its tile. The lit
  Riichi button arms the hand and the tile with the arrow declares it; a tap
  on the tile first gets "Tap Riichi first, then the tile with the arrow."
- **Hooks**, as for Singapore: the Learn & practice line (no "then drills"
  until Riichi had drills, PR 4; Practice's heading was hidden meanwhile), the
  one-time offer on the first Riichi Play vs bots, "Play your first game",
  Try it on the Basics cards and two What's different cards (a yaku to win,
  riichi). Go deeper, the advanced course and the drills follow in PRs 3
  and 4.
- **Review boards**: `/?course=riichi&lesson=1..6`.

## How the Riichi advanced course is built (Phase G, PR 3)

- **The lessons** are data on the same frame
  (`src/table/course-riichi-advanced.ts`), each one hand: yaku (pinfu, tanyao
  and menzen tsumo by tsumo, 3 han; which survive a call), dora (an
  indicator, a red five and an ura dora: a haneman), furiten (your own 5
  circle in your discards, no Ron on the next one, Tsumo still wins), han and
  fu (a white dragon pung won by Ron, 40 fu counted, 2,000), payments and
  sticks (South's riichi wins on your throw: 2,000 and its stick back; the
  tsumo split and honba in words), rounds, dealer and draws (the rounds, the
  dealer's repeat, the ready payment at the end of the wall, then Nine
  terminals ends your first hand), big hands (seven pairs by riichi and
  tsumo, 4 han 25 fu; the thirteen orphans and yakuman in words) and reading
  the table (West's riichi; you throw a tile West threw, genbutsu; suji in
  words, from riichi.wiki's defence pages). A bot's script may declare riichi
  (`riichi:<tile>` in `throws`). The dora indicators come from the seed,
  picked so the numbers each lesson states hold; `test/table/course.test.ts`
  checks every one against the engine.
- **Hooks**, as for the other styles: the advanced list in Learn & practice,
  three more What's different cards (furiten, dora, points every hand),
  "Learn this (90 s)" on the furiten tip, on a new tip for another player's
  riichi (Reading the table), on the first result (Han and fu) and on the
  first drawn hand (Rounds, dealer and draws), the finale's "Advanced
  course" and "Ready for more?".
- **Go deeper** is the club rule sheet, `rules/riichi/club` in
  tslays/int-maj-rules (draft 0.3, owner, 2026-12-04), published as
  `site/booklet-riichi/<name>-vN.N.pdf` at `/riichi-rules` on the landing
  page's Worker (`scripts/build-site.ts`).
- **Review boards**: `/?course=riichi-advanced&lesson=1..8`.

## The Riichi drills (Phase G, PR 4)

- **Seven drills** in Learn & practice, after the two courses, each
  `src/table/practice-riichi.ts` behind `GET /api/practice?style=riichi`:
  Winning tile (thirteen tiles in riichi; often more than one tile wins, and
  any of them is right), Has it a yaku? (a finished hand not in riichi: its
  yaku, or "No yaku: it can't win"; dragon pairs, guest-wind pungs and open
  hands with nothing set the traps), Count the hand (han and fu, or the limit,
  with the dora indicator, red fives and, in riichi, the ura indicator shown
  after), Pay the win (one player's payment or the winner's whole collection,
  with honba and riichi sticks), Furiten or not? (a ready hand, its pond and a
  discard: Ron, furiten, or no winning tile; every way furiten starts and ends
  is asked), Safe tile (an opponent's riichi: the one tile of yours in their
  pond; the reveal shows their waits, which choice would have dealt in and
  which was only suji) and Name the yaku (a finished hand and three
  lookalike yaku).
- **Graded by the engine**: a seeded generator builds hands from themes;
  `scoreHand`, the settlement's `winEntries`, `isFuriten` and
  `winsOnDiscard` on a real board (`src/core/styles/riichi/board.ts`) grade
  every answer. Every question is dealt and graded by **Casual**, as the
  courses teach; the rules line says so.
- **No rule numbers for players** (owner, 2026-12-04): the words live in
  `app/src/practice-riichi-words.ts`, and its test reads every prompt,
  verdict, note and choice of real questions for `J-`/`H-` ids or internal
  names.
- **Topics** name their drills (Riichi and winning: Winning tile and Has it a
  yaku?; Yaku and Big hands: Name the yaku; Dora and Han and fu: Count the
  hand; Payments: Pay the win; Furiten; Reading the table: Safe tile).

## Delivery

| PR | Scope |
| --- | --- |
| 1 | Groundwork: this file, the topic lists, How to play regrouped into Rules tabs (Basics, Advanced) and Using the app, and their test. |
| 2 | Western beginner: a deterministic stacked-deal option for `newGame` in `src/core` (pure; the golden traces unchanged), lesson data in `src/table/course*.ts` behind `routeApi`, `app/src/course.ts` with a coach bubble and input gating, the *Learn & practice* rename, the one-time sheet, the end card, and a review board `?course=western&lesson=N`. |
| 3 | Western advanced: eight topic lessons on the same frame, their five new cards and topics, the advanced list in Learn & practice, the tips' "Learn this (90 s)", the finale's "Advanced course" and "Ready for more?". |
| 4 | Singapore beginner: six lessons on the same frame, the tiles card and topic, the hooks, Go deeper to the rule sheet, review boards `?course=singapore&lesson=N`. |
| 5 | Singapore advanced: six topic lessons on the same frame, the *Bites and sets* card and topic, the hooks as for Western, review boards `?course=singapore-advanced&lesson=N`. |

All five steps are done.

## What's different in this style

For a player who knows another style. The courses already teach every
difference, so this adds no lesson, track or progress: each style has three to
five **What's different** cards, first in Basics, each with **Try it** opening
the existing lesson that teaches it (`Difference` in `app/src/topics.ts`:
`differences`, card and lesson).

- **Singapore:** instant payments (Instant payments: bites and sets), at least 1 tai (Winning),
  each tai doubles (Tai and payment).
- **Western:** scored in points (Scoring), paid at the end (Who pays,
  Payments), fishing (Fishing).
- **Riichi:** a yaku to win (The aim), riichi (Riichi and winning), furiten
  (Furiten), dora (Dora), points every hand (Payments and sticks).
- **Offer:** when the device has played or learnt another style
  (`courseProgress.knowsAnother`), the one-time sheet adds one line pointing
  at those cards. Nothing opens by itself.
- **Scaling:** a style adds its cards, its texts and its links to existing
  lessons; no course, track, progress or statistics. The cost per style is
  its rules document in `tslays/int-maj-rules`.
- **Checks:** `test/app/topics.test.ts` checks that each card links to a
  lesson of its style and is in the guide.

Course starts, finishes and the lesson where a player stops are counted in
the anonymous play statistics (`docs/ANALYTICS.md`).
