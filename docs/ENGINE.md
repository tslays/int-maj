# Engine reference

`src/core/` is the rules engine: pure, deterministic TypeScript with no I/O,
no clock and no dependencies. Everything the app shows comes from it. The
rules it follows are `rules/RULES.md`; this page describes its code.

| Module | What it holds |
| --- | --- |
| `tiles.ts`, `rng.ts`, `wall.ts` | tile keys, the seeded RNG, the wall and the deal |
| `style.ts` | the styles (`western` only so far) and `styleOf(state)` |
| `hand.ts`, `shape.ts`, `decompose.ts` | hands, tile counts, standard decompositions |
| `patterns/` | the hand catalogue as data (`table.ts`), its predicates and types, and the sample hand each book pictures (`samples.ts`) |
| `match.ts`, `score.ts`, `fishing.ts` | matching a hand, ground score and doubles, fishing |
| `check.ts` | the table-side checker behind `npm run check` |
| `game/` | the turn engine: state, actions, events, legal moves, reducer, replay, bot, text (modules below) |

## Styles

A **style** is a whole family of mahjong rules with its own source material.
The engine plays one style, **Western**: the game of *The Game of Mah Jong
Illustrated* and its *Companion* (`rules/RULES.md`). The books' description of
"the Chinese game" is not part of it and is not implemented (owner ruling,
2026-11-23). Singapore, Hong Kong and other styles will follow, each with its
own rule documents.

- `src/core/kernel/style.ts` lists the styles (`STYLES`: Western, Singapore
  and Riichi; `PLAYABLE_STYLES` the ones a player may choose, below).
  `styleOf(state)` reads a game's style; a state without the optional
  `style` field is Western, so every earlier save stays a Western game.
  `newGame(seed, { style })` records it and refuses an unknown one.
- Say *style* for this, never *variant*: the catalogue already uses
  "variant" for a hand's second scoring (`variantOf`) and for the chows a
  discard can complete.
- The engine is split into a shared kernel and one module per style.
  `src/core/kernel/` holds tiles, RNG, wall, a hand and its shape, the
  style contract, and the turn engine's state, reducer, deal, draws,
  legality and view. `src/core/styles/western/` holds the Western patterns,
  matching, scoring, fishing, settlement, extras, hints and bots.
  `src/core/index.ts` and `src/core/game/index.ts` stay the public surface.
  Every restructuring step must leave `npm run golden` unchanged.

### The style contract

The kernel plays the shared turn (draw, discard, the claim window and its
precedence, kongs and the rob window, bonus replacement, dealing, rounds) and
asks the game's style for everything a rule family decides, through
`styleFor(state)` (`interface Style` in `src/core/kernel/style.ts`).

The claim window asks the seats that could claim a discard strongest first,
in the order the claims are settled: a win, then a pung or kong, then a chow
(a chow that completes the hand is a win; a style's `claimRank` can rank a
hand higher), nearest after the discarder within a rank. It closes as soon
as a claim is made that no seat still waiting could beat, so a chow is never
offered when a pung takes the tile (#388). The view shows the waiting seats in
turn order, and another seat sees the turn stay with the discarder, so the
order of asking never tells who could pung or win. The rob window of a kong
is asked in turn order after the konger.

| Hook family | Hooks | Western | Singapore (rules/singapore/RULES.md) |
|---|---|---|---|
| Setup | `checkOptions`, `initialState`, `configureGame`, `tileSet`, `resetHand`, `afterDeal`, `beforeNextDeal` | limit, settlement level, Goulash flags; 144 tiles (136 tournament); a drawn hand repeats East once and starts a Goulash | 148 tiles with animals (S-001); house rules H-3-H-9 |
| Bonus tiles and kongs | `onBonusExposed(…, dealt)`, `onKong(…, kind, from)`, optional `kongWithoutReplacement` | no-ops: paid at the end of the hand; a kong always needs a replacement | instant payments: bites, flower sets, kongs, concealed (dealt) double (S-031-S-041); H-8 kong on the last tile (S-131) |
| Claims and winning | `claimOptions`, `completesAsChow`, `winsOnDiscard`, `robsConcealedKong`, `isWinningHand`, `waitsOf` | catalogue hands; chow from the right or to win; no hand robs a concealed kong | missed and sacred discards, Thirteen Wonders priority (S-026-S-028); minimum 1 tai (S-051); a Thirteen Wonders robs a concealed kong (S-042) |
| Settlement and progression | `finishWin`, `finishDrawn` (each sets `result.nextDealer`) | payments, fishing, settlement levels (R94) | tai to payment table, cap 5, shooter rule H-4, paying for all (S-100-S-114); a drawn hand passes the deal only after a kong (S-130) |
| Several wins, limits, game length (optional) | `severalWins` (`winners`, `finish`), `mayDiscard`, `mayKong`, `endsGame` | none: the nearest winner only; any tile may be thrown; the game ends after the North round | none, as Western |
| Extras | `afterDiscard`, `extraActions`, `heldActions`, `applyExtra`, `viewExtras` | fishing (announce phase), Goulash (exchange phase), reshuffle, false Mah Jong, the Bouquet choice (`heldActions` holds the table on it: while a Bouquet waits its seat may only decide, `GameState.bouquetPending`) | none planned |
| Advisory | `bot(view, seat, level)`, optional `hints(view, limit)` | the bot; hints are the catalogue's `closestHands`, not this hook | the bot; `hints` returns the scoring targets nearest to the seat (`HintTarget`: tai, tiles needed, chance) |
| Waits panel | `readyOf(state, seat, throwing?)` (`ReadyView`, `src/core/kernel/ready.ts`) | each tile that wins the 13 as a catalogue hand, scored as `finishWin` scores it, drawn and off a discard (`game/ready.ts`) | each tile that completes the shape, its tai drawn and off a discard; a tile that completes it for under the minimum tai, or is barred off a discard for now (S-027, S-028), carries a note (`ready.ts`) |

`readyOf` answers in style-neutral terms: per tile, the copies the seat has
not seen (`unseenFor`, from its own view), the win off a discard and drawn
(a hand name and id and a `WaitValue`: `tai` for Singapore, `points` for
Western, `han` for Riichi), and a note
for a tile that completes the shape but does not win. With `throwing` it is
the panel a throw would leave (`afterThrow`, plus what the style's rules
change on a throw). The table sends the throw preview per seat
(`readyAfter` in the state payload); docs/APP.md, "Waits panel".

Riichi (Phase C of the Riichi plan) needs four things neither style did;
each is an optional hook, so a style without it plays exactly as before and
`npm run golden` is unchanged:

- **Several wins** (`severalWins`, Riichi J-055, H-5). With the hook, the
  claim window asks every seat that could win even after one has claimed the
  win; when two or more claim it (on a discard or a robbed kong),
  `winners(state, from, tile, claimants)` picks them in turn order (all:
  double ron; the first: head bump) or returns `{ drawn }` (three rons
  abort), and `finish` settles a shared win, each winner already holding the
  tile; `HandResult.winners` lists them. A single winner still goes to
  `finishWin`. Without the hook the nearest seat wins and the window closes
  as soon as no seat still waiting can beat a claim made.
- **Discard and kong limits** (`mayDiscard`, `mayKong`, Riichi J-023, J-042,
  J-043): what `legalActions` offers and `apply` accepts. A style must not
  bar every tile in hand (a call that would do so is not offered).
- **Game length** (`endsGame`, Riichi J-010, J-090): asked for a finished
  hand only; absent, the game ends after the North round (R-032).
- **The pot and the running score** (`kernel/game/pot.ts`, Riichi J-011,
  J-040, J-085): `GameState.scores` is each seat's points before the hand
  for a style that plays from a stake; `GameState.pot` the points on the
  table that no seat owns, carried from hand to hand; `GameState.deposits`
  this hand's payments into and out of it (`payIntoPot`, `payOutOfPot`),
  cleared at each deal. The ledger stays seat to seat and sums to zero;
  `handTotals` adds the deposits to it and `scoresNow` to the score, and
  `nextHand` carries `scores` forward. `viewFor` shows all three (public)
  when present. Western and Singapore set none of them.

Rounds and the end of the game (`endsRound`, `endsGame`) stay in the kernel:
a round ends when the deal returns to the seat that opened it, which is true
of both styles. A style with its own game length decides the end with `endsGame` (above).

What the shared types leave room for:

- **Red fives** (Riichi J-003): `b0`, `c0`, `o0` (`redFive`,
  `RED_FIVE_KEYS`) are fives a style tells apart. `kindKey` reads one as
  the plain five (`b0` -> `b5`), and so do hand shapes, decomposition, meld
  checks and the bot kit's counts; `sortKeys` puts it after its suit's plain
  fives. In play a set keeps the exact tiles it is made of: a pung or a
  claimed kong takes the tiles its claim names (a style's `claimOptions`
  names a red five when it uses one), a concealed kong is offered once per
  kind (named by the plain key) and takes the four tiles held, an added kong
  names the tile it adds. A red five and a plain five are two different
  discards.
- **Tiles:** the bonus tiles are flowers, seasons and animals (`a1`-`a4`,
  `BonusTile`); a style's `tileSet` decides which it plays, and the Western set
  has no animals. An animal set out goes to `PlayerState.animals`.
- **Payments:** a style's own ledger kinds are named `<style>:<kind>`
  (`StyleLedgerKind`); an entry paid during play carries `during: true`. Every
  hand's ledger still sums to zero.
- **Results:** `HandResult.details` holds a style's own account of a hand (tai
  and their sources); the Western fields stay as they are. `Tier` and
  `ScoreItem` live in `kernel/game/result-types.ts` and Western re-exports them.
- **Options:** a style other than Western takes its table options as
  `NewGameOptions.styleOptions`, kept on the state as `styleOptions`; Western's
  options stay at the top level.

- **Wall end:** `Style.reservedTiles` is the number of tiles never drawn at
  the end of the wall (Western 0; Singapore 15, S-017). `tilesLeft` leaves
  them out, so a hand is drawn and kongs stop once only they remain.
- **View:** `viewFor` shows a seat's animals (`animals`, only when it has any).

`STYLES` lists every style the engine knows; `PLAYABLE_STYLES` the ones the API
and rooms accept (Western, Singapore and Riichi, which Phase F opened to
players as an alpha). `PlayableStyleId` keys the table's, the app's and the
smoke run's per-style maps, so a new style is a type error in each until it
has its entry. Riichi's drills have no route yet (the API answers 404
"Riichi has no practice drills yet"; Phase G); its hints and All hands do.

The kernel never imports a style's code: `src/core/styles/index.ts` registers
every style with `registerStyle`, the public surfaces import it, and any
other module that runs the turn engine imports it too.
`test/core/kernel/style-boundary.test.ts` enforces both, type imports
included.

### Singapore

`src/core/styles/singapore/` plays rules/singapore/RULES.md (tslays/int-maj-rules):
148 tiles with four animals, the last 15 never drawn, instant payments for
bites, flower sets and kongs (`payments.ts`, ledger kinds `singapore:*` with
`during: true`), chow only from the left, missed and sacred discards barred to
win or pong until the seat's own next turn, Thirteen Wonders ahead of a nearer
winner (`play.ts`), tai with a minimum of 1 (H-1: 2) and a cap of 5 (H-2: 10) (`tai.ts`), the
payment table, the dealer keeping the deal on a win or a drawn hand without a
kong. House rules H-1-H-9 ride in `styleOptions`
(`options.ts`); the hand's
own record (payments made, kongs, barred tiles) in `styleHand`
(`hand-state.ts`). A win's tai breakdown is `HandResult.details`.

Paying for all (`liability.ts`, S-110-S-114, S-043): a discard that a
high-risk display wins on, or that completes the display before a self-draw,
a tile of value (a dragon, the prevailing wind, the seat wind; the double
wind is worth 2) that takes the player's exposed tai (`exposedTai` in
`tai.ts`: exposed pongs and kongs of value plus bonus tiles) to the cap, so
at 4 or 3 tai with a 5-tai cap and 9 or 8 with a 10-tai cap (under H-4 only
before a self-draw), and a fresh tile won on with 5 or fewer tiles left, make the discarder pay
the whole win; a fresh tile konged with 7 or fewer left pays the whole kong.
Eight flowers win at once, and seven win on the eighth (S-035); the kernel
lets `onBonusExposed` end the hand.

Bots (`bot.ts` and `bot/`, `Style.bot`): a planner from the seat's own view
that plays for tai. `bot/plan.ts` prices the hand's lines of play (any hand
with its value pongs and bonus tiles, triplets, sequence, half and full
flush in the main suit, Thirteen Wonders) by the kernel's shanten and
acceptance (`kernel/game/bot-kit.ts`), the draws left and what the tai pay
under the table's minimum and limit (read from `GameView.styleOptions`),
counting the bonus tiles still to come. `bot/defence.ts` prices a discard's
danger: how ready each opponent looks, how likely the tile is its winner,
the shooter's share, and paying for all (S-111, S-113). The policy always
wins and draws, declares every concealed or added kong, claims only when the
hand is worth more after the claim, and throws the tile whose loss, plus its
danger, costs least. Levels: Easy plays for the plain hand only, calls
freely, never defends and misjudges widely; Medium prices every line,
defends a little and misjudges a little; Hard prices every line, defends,
and never misjudges. Each seat has a temperament. The table, rooms and
scenarios ask `styleFor(state).bot`; `npm run bot-duel -- <hands>
<challenger> <field> <prefix> --style=singapore` and `node
scripts/bot-soak.ts <hands> --style=singapore [--level=...]
[--options='{...}']` measure it (docs/BALANCE.md, "Singapore bots").

No kong is made on a turn begun by claiming a chow or a pung: that turn drew
nothing (Singapore S-024 [O Q-41]; Western R-063, R-064). The claim marks the
seat (`claimedTurn`, cleared by its throw and by a new deal), and `legal.ts`
(`turnBeganWithClaim`) offers no concealed or added kong until it throws;
`apply` refuses one. A claimed kong's replacement is a draw, so that turn may
still kong.

A Thirteen Wonders can rob a concealed kong (S-042). An added kong opens the
rob window (`claimWindow.kind === "kong"`) for any seat that wins on the tile;
a concealed kong opens the same window only for the seats whose
`robsConcealedKong(state, seat, tile)` is true (the window's `kong.concealed` is
set, `meldIndex` is -1). Western says false, so its concealed kong never opens
one. Singapore says true for a seat with no set out that would complete Thirteen
Wonders with the tile and is not barred from it (S-027, S-028). A robbed kong is
never made, so `onKong` does not pay it; the win settles as any Thirteen Wonders
win, at the self-draw rate from every loser, the robbed player included (S-102).
Robbing the Kong (S-097, 1 tai) is listed with the hand, but the limit already
is the cap, so it adds nothing.
The last available tile (S-131) can only win, or with the H-8 option
(`lastTile: "kong"`, engine only: no Settings toggle) be konged: the optional
Style hook `kongWithoutReplacement` lets the kernel offer and apply a kong with
nothing left to draw; it is paid by `onKong`, takes no replacement, and the
hand ends drawn unless a player robs an added kong. Western has no such hook.
The Heavenly Hand (S-090) is in: the dealer holds 14 tiles and has
drawn nothing, so the turn engine's self-drawn win (which needs `lastDraw`)
would never offer it; the Singapore style offers and applies it itself
(`extraActions` / `applyExtra` in `play.ts`). The hidden eighth flower (S-036)
is not a gap: a bonus tile is always set out at once (S-030), so no hand can
hold one.

Singapore Hints (`src/core/styles/singapore/hints.ts`) are the same planner
as the bot, asked differently: `singaporeHints(view, limit)` prices the seat's
lines with `linesOf` (`bot/plan.ts`) in the context the bot builds
(`planningOf`), with `held: true` so a line shows the tai the hand holds, not
the ones it may grow, and a milder per-tile discount than a bot's racing
temperament (the planner counts a useful tile on every draw, so far lines would
otherwise read as sure). `linesOf(..., tiles)` also names the tiles that bring a line
nearer (`acceptedTiles` in `bot-kit.ts`); nothing else of the bot's logic is
copied. A line is a target only when it reaches the table's minimum tai and some
unseen tile can still bring it nearer. With 14 tiles a complete line stands and
the others are measured after the discard that brings each nearest (equal
discards pool their tiles). The hook reads a `GameView` only, so another seat's
concealed tiles cannot reach it (`test/core/styles/singapore/hints.test.ts`).
`/api/closest` asks `styleFor(state).hints` for any style but Western.

### Riichi

`src/core/styles/riichi/` plays rules/riichi/RULES.md (tslays/int-maj-rules):
the 136 tiles with red fives where the table plays them (J-003), a 14-tile
dead wall (`reservedTiles`) whose indicators sit in stacks of two from the
far end, so the kernel's loose tiles are the four replacement tiles and no
indicator is ever drawn (`tiles.ts`, `indicatorIndex`). Its table options are
one of three presets (`options.ts`): **Casual** (the default: Tenhou with
the double yakuman of Mahjong Soul and Riichi City), **Tournament** (EMA
2025), and **Custom**, the ten switches (game length, scoring, red fives,
open tanyao, kiriage, double yakuman, several rons, abortive draws, nagashi,
early end) on a Casual or Tournament base. The house rules H-1-H-18 that are
not switches follow the base; `resolveRules` reads them all.

- **Hands** (`shape.ts`, `yaku.ts`, `score.ts`): every reading of a hand
  (sets and a pair, seven pairs, thirteen orphans), the yaku and yakuman as
  data tables with positive and negative tests, fu with the open-pinfu and
  closed-ron rules, han to base points with kiriage, the limits, counted
  yakuman and double yakuman by switch; the best reading wins (J-100-J-133,
  the worked score checks in `test/core/styles/riichi/score.test.ts`).
- **Play** (`play.ts`): riichi (`Riichi` action: a discard that also
  declares, the deposit taken once the discard stands, ippatsu, double
  riichi), the locked hand after riichi and the quads it may still make,
  furiten (own discards, a passed tile until the seat's next discard, for
  good in riichi), chii/pon/kan with kuikae, no call on the last tile,
  chankan (a closed quad only for thirteen orphans), kan dora turned at once,
  the four abortive draws (`NineTerminals` action), paying for all
  (daisangen, daisuushii), and several rons by the `severalWins` hook.
- **Settlement** (`settle.ts`): payments with honba and the deposits,
  the exhaustive draw (a ready seat not in riichi is asked in the
  announce phase whether to show its hand, `ShowTenpai`; noten payments;
  nagashi mangan), renchan, and the game's end (`endsGame`: tobi, agari
  yame, the last round, the extension round to the goal, oka and uma in
  `details.final`, deposits left to first place).
- **State:** the hand's record (riichi, ponds with called tiles, furiten,
  kuikae, quads, liability, the exhaustive draw's questions) is
  `styleHand` (`hand-state.ts`); the honba is `GameState.styleGame`, the
  one record a style keeps from hand to hand (`beforeNextDeal` sets it).
- **View:** `viewExtras` returns `table` (`GameView.styleTable`): the honba,
  the face-up dora indicators, who is in riichi, the seat's own furiten,
  whom the draw is asking, the first dealer (ties go by seat order from it)
  and whether the hand is all last (`isAllLast`: it may end the game). Riichi's waits are `WaitValue` kind `han` (han,
  fu, limit, yakuman, points).
- **Kernel hooks it added:** `discardStands` (the discard was not won on:
  the riichi deposit, the pond's called mark, the abortive draws on a
  discard), `styleGame` and `styleTable` above, the `Riichi`,
  `NineTerminals` and `ShowTenpai` actions, and the `RiichiDeclared`,
  `RiichiStands`, `DoraRevealed` and `TenpaiShown` events
  (`stepsFromEvents` rebuilds the three actions from them, and a robbed
  quad from the kernel's `KongRobbed`). Western and Singapore set
  none of them, and `npm run golden` is unchanged.
- **Bot** (`bot.ts`, `bot/plan.ts`, `bot/defence.ts`): prices every choice
  in expected points from its own view. The planner measures lines of play
  (a riichi hand, tanyao, yakuhai, honitsu and chinitsu, toitoi, chiitoitsu,
  kokushi) by the kernel's shanten and acceptance, turns the distance into a
  chance of finishing before the hand ends (`finishChance`: a race of steps
  against a per-draw chance that someone else ends it), and pays it by the
  line's han and the dora it keeps. A ready hand is priced exactly: each
  winning tile scored by `scoreHand`, by ron and tsumo, so a hand with no
  yaku or a furiten wait is seen for what it is, and riichi is declared when
  it is worth more than staying quiet, the deposit counted. The defence
  rates each tile against each opponent: certain readiness in riichi,
  otherwise by calls and turn; no danger for its genbutsu (its discards,
  and every tile let pass since its riichi); the waits a tile could
  complete, weighed by the unseen tiles they need, so suji, kabe and seen
  honours come out safer; scaled to the deal-in rates riichi.wiki reports.
  The discard is the hand's value after it less its danger, so pushing and
  folding are one sum, with speed first: a throw that leaves the hand further
  from ready must be clearly worth more, and being ready at an exhaustive
  draw is priced too. Calls are taken when the hand is worth more after the
  call and its best discard (kuikae kept) than before; how much faster a
  call makes an open hand is a level's `callReach`, and a closed hand
  counts only on drawing its value pair's third tile, not on calling it. At
  all last `bot/placement.ts` prices a win, a deal-in and a riichi deposit
  in points of the final score: their points plus the uma and oka of the
  place they lead to (`stakesFor`), so first place guards its lead and a
  seat behind plays for the hand that moves it up, and may let a ron pass
  that leaves it where it stands. Easy chases value on the plain lines,
  calls freely, never defends, plays for points and slips; Medium calls
  less, defends half as hard, minds its place half as much and slips a
  little; Hard plays it all in full.
  `docs/BALANCE.md` ("Riichi bots") has the measurements.
- **Hints** (`hints.ts`): the bot's planner asked differently, as Singapore's
  are. `riichiHints(view, limit)` prices the seat's lines with `linesOf(...,
  true)` on the bot's own table (`riichiPlanTable`), each line naming its
  yaku (a closed plain hand's riichi, an open one's value pung; an open hand
  with neither has no plain line) and the han it is sure of now
  (`Line.sure`: the yaku, value sets held, dora kept; `HintTarget.han`, `tai`
  0), the thirteen orphans as a yakuman. With 14 tiles a complete line
  stands and the others are measured after their best discard. It reads a
  `GameView` only (`test/core/styles/riichi/hints.test.ts`).
- **Index of all hands** (`hand-index.ts`, `GET /api/hands?style=riichi&rules=`):
  every yaku and yakuman of `YAKU` and `YAKUMAN` with its han closed and
  open, an English name, a line and example tiles, and what adds han without
  being a yaku (dora, red fives, ura dora, nagashi mangan, renhou as a
  mangan). It follows the table's rules (`rules` is the game's
  `styleOptions` as JSON; Casual when absent): open tanyao, the double
  forms, renhou, red fives and nagashi. `hand-index.test.ts` checks it lists
  exactly what the scorer emits and scores every example hand.

`test/core/styles/riichi/soak.test.ts` plays whole games under each preset
and two Custom tables and checks the 136 tiles, the dead wall, the points on
the table, the ledger and both replays (`npm run soak` plays 30 games).

**Adding a style:** add its id to `STYLES`, write its rule documents in
tslays/int-maj-rules (`rules/<style>/`), implement `Style` in
`src/core/styles/<style>/index.ts`, register it in `src/core/styles/index.ts`,
and run the soak test against it.
  `docs/WORKFLOW.md` ("Hotfixes while the engine is being restructured")
  says how fixes reach testers meanwhile.

## Catalogue

The Illustrated catalogue is Part II of `rules/RULES.md`: 53 printed entries
(hands 1-51 plus All Kong and Mixed Pung). Part III adds the 35
Companion-only entries. The app plays the Companion over the Illustrated (owner
ruling 2026-12-02): the three hands only the Illustrated prints (Buried
Treasure, All Kong, Mixed Pung) are not in the table, and the Companion's
rules govern where it differs (`rules/RULES.md` Part III §4). Every table entry is classified in `rules/AUDIT.md`;
the historical 85-pattern count is no longer the catalogue authority.

## Chow claims

A chow is offered to the player on the discarder's right whenever they hold
the other two tiles, and to anyone else only when it wins (R-060, R-061).
Exposed sets already on the rack do not narrow the offer, in a Goulash
either: how many chows a hand may hold is checked on the finished hand (one in
Ordinary, Purity, Imperial Jade and Three Great Scholars; a whole run in
Dragon's Tail, Dragon's Gates, Dragon's Teeth and Red Lantern; none outside a
specialty hand in a Goulash). Report #285, owner ruling 2026-11-22;
`test/core/styles/western/chow-claims.test.ts`.

## Fishing

Fishing is the **state** of needing one tile, announced. It does not restrict
claims: a fishing player may still pung, chow or kong, and may take any discard
to win. `src/core/styles/western/fishing.ts` models the announcement and settlement
independent of the winner. The Illustrated figures are fractions of the limit:
half 200, limit 400, double 500; Companion-only middle hands use 600 and a
Companion double hand keeps its printed 800. An ordinary/Purity/All Honour
fishing hand scores its ground score without the 20 points for Mah Jong.
A fishing hand is paid by the other two losers as a difference between losing
hands, the winner paying nothing (I p. 21 #24, p. 24, p. 32; R-070). A drawn
hand pays no fishing at all.

### Optional rules that change the deal and the score

Four more `rule:` tokens in `excludedHands`, all off by default
(`src/core/styles/western/game/hands.ts`, `settle.ts`, `score.ts`):

- `NO_GOULASH_AFTER_DRAW` (C1, C p. 62): `finishDrawn` sets `result.goulash`
  false, so an ordinary hand is dealt, and East keeps the deal as after any
  drawn hand (I p. 22).
- `NO_SAME_SPECIAL_TWICE` (C2, C p. 62): `finishWin` records
  `state.lastSpecialWin` (seat and pattern) for a special hand and clears it for
  an ordinary win; `finishDrawn` clears it. `exclusionsOf(state, seat)` leaves
  that pattern out for that seat only, so it is no win, no wait, no fishing
  hand, no hint and no bot goal for it; another seat and ordinary Mah Jong are
  unaffected. This is separate from the tournament check on
  `recentSpecialHands` in `allowedPattern` (R-105), which counts two in a row
  for the whole table.
- `EAST_ONCE_PER_PLAYER` (C5, C p. 55): `result.nextDealer` is the next seat
  after every win and every drawn hand. A Goulash that follows a draw is
  still played by the same East (R-101) and then the deal passes; with C1 on
  too, the deal passes straight after the drawn hand.
- Whatever the rules, the deal passes after a Goulash: East plays it, then
  loses the deal even after winning it (R-101, I p. 21; C p. 64, "whatever
  the result of the goulash"), and after a drawn Goulash too.
- `FISHING_NO_ONE_SUIT_DOUBLE` (C6, C p. 55): the scorer's `noOneSuitDouble`
  option drops the (j) three doubles from a fishing hand's score (the fishing
  figure and the losing-hand settlement). A winning hand keeps (j).

### No fishing prompt in a Goulash (issue #200)

In a Goulash hand with the half-limit rule on (`GOULASH_NO_HALF_LIMIT`, the
default), half-limit hands are left out of the wait, the win and the fishing
offer (`exclusionsOf` in `hands.ts`). A player waiting on a half-limit hand
such as Knitting gets no fishing prompt, and the hints and All hands leave the
hand out too.

Treated as **working as designed, not a bug**. Report #200 (alpha.12) said
"Fishing for knitting but didn't get the prompt". Its house rules show the
rule on, but the Goulash status of hand 25 was never confirmed by replay, so
this is an assumption. If it comes up again:

1. Check the report's `Goulash:` line (added after alpha.13, #201). It says
   whether the hand was a Goulash and whether half-limit hands were barred.
2. If the hand was a Goulash with the bar on, the missing prompt is expected.
   Explain the house rule to the reporter.
3. If it was not a Goulash, or the bar was off, replay the report
   (`npm run replay -- report.txt`) and treat it as a real fishing bug.

A hand that is limit concealed but half limit exposed (Dragonfly, Sunrise and
ten more: every pattern with `exposedTier: "half"` above a higher `tier`) is
concealed only under the bar: once a meld is exposed it would score half limit,
which the bar leaves out. Report #295 called two pungs for Dragonfly because
the hints said "Exposed". The closest-hands entry now carries
`exposedBarred` and `concealedOnly: true` for such a hand, and its odds claim
only the winning tile. The hand's sheet and All hands say "Concealed", and
the sheet explains why (`exposedBarred` in `app/src/goulash-bar.ts`).
`test/core/styles/western/closest-goulash-exposed.test.ts` checks all twelve.

Older reports wrap the replay as `-----BEGIN REPLAY GZIP-----`, which the
replay CLI does not read. Decode the base64 and gunzip it to JSON, then wrap
the JSON in the plain `-----BEGIN REPLAY-----` markers before replaying.

## Table checker

Type a hand from the table and see what it is. Canonical keys are `b1..b9`,
`c1..c9`, `o1..o9`, `wE wS wW wN` and `dR dG dW`; aliases `E S W N`,
`r g w`, `red green white` and the flower/season keys `f1..f4 s1..s4` are
accepted too. Parentheses mark one **exposed** meld; flowers and seasons are
reported as bonuses and never count toward the 13/14.

```sh
npm run check -- "(b1 b1 b1) c1 c1 c1 o1 o1 o1 wE wE wS wW wN"
```

```
14 tiles: (b1 b1 b1) c1 c1 c1 o1 o1 o1 wE wE wS wW wN
* 500 half  Windy Ones (exposed)
```

Thirteen effective tiles list every tile that completes a catalogue hand,
best points first:

```sh
npm run check -- "dR dR dR dG dG dG dW dW dW b1 b2 b3 b5"
```

```
13 tiles: dR dR dR dG dG dG dW dW dW b1 b2 b3 b5
b5  x3 left  1000 limit  Three Great Scholars (concealed) / calculate  Ordinary Mah Jong (concealed)
```

A kong adds one physical tile but still counts as one set, so a hand with a
kong is 14 effective tiles at 15 physical. Waits show `dead` instead of a
remaining count when all four copies are already visible in the input.
`--json` prints the result for another program; `--all` gives each match its
own line for a wait. With no arguments the checker reads stdin.

## Turn engine

The turn engine (`src/core/kernel/game/` with the Western parts in
`src/core/styles/western/game/`, re-exported by `src/core/game/index.ts`) is
one pure, deterministic reducer:
`apply(state, action)` returns `{ state, events }`, or `{ error, state }` with
the input untouched when the move is illegal. `newGame(seed)` deals hand 1;
`nextHand(state)` deals the next one after a finished hand. No clock and no
`Math.random`: the state carries the seed, the RNG step count and the whole
wall, so `deserialize(serialize(state))` resumes in another process.

The reducer is six modules, each importing only the ones above it:

| Module | Holds |
| --- | --- |
| `draft.ts` | the mutable working copy `apply` changes, the result types, tile-key helpers |
| `hands.ts` | what a seat's tiles make: allowed patterns, complete hands, waits, fishing values, the claims a discard opens |
| `settle.ts` | ending a hand: the result, payments at each settlement level, penalties, `ledgerTotals` |
| `draws.ts` | taking tiles: the live end, the loose tiles, bonus replacement |
| `deal.ts` | `newGame`, `nextHand`, the deal itself, when a round and the game end |
| `stack.ts` | a stacked deal (`NewGameOptions.stack`, a lesson's chosen hands, draws and loose tiles): checked by each style's `checkOptions` against its tile set, laid into the shuffled wall for hand 1 only; the RNG is spent as in any deal, so later hands and the golden traces are unchanged |
| `reduce.ts` | `apply` and one handler per action; claim resolution; the Goulash exchange |

```ts
import { apply, deserialize, legalActions, newGame, serialize, viewFor } from "./src/core/index.ts";

let { state, events } = newGame("table-7");
state = apply(state, { type: "Draw", seat: state.turn }).state;
const legal = legalActions(state, state.turn);
state = apply(state, legal.find((action) => action.type === "Discard")!).state;
const json = serialize(state); // resume from this alone
const resumed = deserialize(json);
const mine = viewFor(resumed, "E"); // own hand, public table, no other hands
```

Actions, one decision by one seat:

- `Draw` — take the front tile on your turn.
- `Discard` — put one tile from the hand face up; East discards first.
- `Claim` — `pung` / `kong` / `chow` / `mahjong` on the open discard, with the
  full meld in `tiles` so each chow variant is distinct.
- `DeclareFishing` — announce the wait when one tile from mah jong.
- `ConcealedKong` — four copies from your hand, replacement from the loose
  tiles.
- `AddedKong` — the fourth tile onto your own exposed or concealed pung.
- `Pass` — decline a claim or a fishing announcement.
- `BouquetChoice` — Western: `collect` or `keep` a Bouquet just formed (Companion
  p. 63), decided at once and final. Collect pays 1000 from each other player
  (ledger kind `bouquet`, a flat counter: East neither pays nor receives double)
  and moves the four tiles to `PlayerState.collected`, out of play, so they
  score nothing more; keep leaves them for the three doubles. Offered whenever
  a Bouquet is formed; `Style.heldActions` leaves every other seat, and every
  other action, with nothing to do until it is answered. A Bouquet dealt in the
  opening hand is decided before East's first discard.
- `Win` — `self-drawn`, or `on-discard` (sugar for the mahjong claim).

Events, the public log a replayer needs:

- `Dealt` — a seat's opening count (East 14, the others 13).
- `Drew` — an ordinary draw from the front of the live wall.
- `FlowerReplaced` — a bonus tile and its loose replacement.
- `Discarded` — the face-up tile.
- `Promoted` — a claim takes the turn from the discarder.
- `Claimed` — the winning pung/kong/chow after precedence.
- `KongDeclared` — a concealed or added kong.
- `KongReplacementDrawn` — the loose or dead-wall tile taken after a kong.
- `KongRobbed` — a kong declared and robbed before it stood: the konger, the
  tile, concealed or added, and every seat that claimed it (in turn order).
  No `KongDeclared` follows; each win it brings is a `WinDeclared` marked
  `robbedKong`.
- `FishingDeclared` — the announced wait and its printed value.
- `BouquetDecided` — a Bouquet's seat collected the bonus or kept the doubles
  (a collect is followed by its `Payments`).
- `WinDeclared` — the winner, the source tile, the pattern and the points.
- `HandScored` — the winning pattern and its computed points.
- `Payments` — ledger entries naming both sides and the reason.
- `DrawnHand` — wall exhausted; the dealer repeats at most once.
- `NextDeal` — the next hand's dealer and number.

`npm run replay -- examples/readme-hand.json` reads
`{ "seed": ..., "actions": [...] }` and prints the hand; `--events` replays
`{ "seed": ..., "events": [...] }` (with `"style"` for a game that is not
Western), and `--json` prints the final state, log
and totals. Stdin works too.

```sh
npm run replay -- examples/readme-hand.json
```

The replay prints the dealt counts, every draw/replacement/discard and the
final result; `--json` prints the state, event log and ledger totals.

Piecemeal construction from a seed:

```ts
let { state } = newGame("table-7");        // East 14, the others 13
state = apply(state, { type: "Discard", seat: state.dealer, tile: state.players[0].hand[0] }).state;
state = apply(state, { type: "Draw", seat: state.turn }).state;
state = apply(state, { type: "Draw", seat: state.turn }).state;
// after a discard, legalActions lists every claim and every chow variant
const claims = legalActions(state, "S").filter((action) => action.type === "Claim");
// when you are one tile from mah jong, the announce phase offers the fishing wait
const fish = legalActions(state, "E").find((action) => action.type === "DeclareFishing");
```

The state is the whole game: `serialize(state)` is the resume point, and
`apply` never mutates its argument. The event log is the replay contract:
`stepsFromEvents` rebuilds the action list (auto-passing seats that lost a
precedence race), `stepsFromEventLog(seed, log)` adds the passes of seats
that let a robbed kong go (a rob window waits for every seat it asked, and a
pass leaves no event), and `replayEventLog(seed, log)` regenerates the
identical state and byte-identical log. A log from before `KongRobbed`
existed replays up to its robbed kong; a problem report carries its
decisions, not its events, so every report replays whole.

## Playing at the console

The terminal session lives in `src/cli/console.ts`; `bin/play.ts` is its
readline loop.

`npm run play` seats you at one table position against three bots. The table is
built from `viewFor(state, seat)`, so you see your own numbered hand and only
the public melds, discards and bonus tiles of the other seats.

```sh
npm run play -- --seed table-7
npm run play -- --seat S --seed table-7
npm run play -- --bot --events --seed table-7   # watch four bots
```

`--seed <seed>` sets the deal, `--seat E|S|W|N` picks your seat, `--bot` hands
all four seats to the bot, and `--events` prints the reducer's event log as it
happens. At your decision: `d <n>` discards tile `n` from the numbered hand;
`p`/`c`/`k`/`m` claim pung/chow/kong/mahjong; `f` announces the fishing wait;
`space` passes; `u` undoes the previous decision by replaying
from the seed; `h` prints help; `q` quits. Anything else reprints the legal
options and changes nothing.

The console prints the numbered hand, the public table, the legal options and
the reducer events; the first turn is East's discard, with East holding 14.

The bot (`src/core/styles/western/game/bot.ts`) prices every decision with the hand planner
(`src/core/styles/western/game/bot/plan.ts`). For each hand it could still build - a special
hand from the generated target table `bot/targets.ts`, or an ordinary or
seven-pair hand assembled around its own tiles and priced by `scoreHand` - it
counts the missing tiles and the copies it has not seen, and estimates the
chance of collecting them in the draws left (the last tile may also be claimed
off a discard). A hand's value is that chance times what the hand pays, over
its best few targets. The bot then:

- wins when legal; shows the fish for a special hand, whose fishing figure is
  worth claiming, but keeps an ordinary wait quiet while the wall is long;
- calls a pung, kong or chow only when the hand is worth clearly more after
  the call, so it lets discards go when a call would forfeit a concealed hand;
- declares a kong when the replacement tile is worth more than a discard;
- discards the tile whose loss costs least, avoiding tiles an opponent's
  exposed sets show it needs (a careless discard, I p. 22), the more so when
  that opponent shows the fish.

Other seats see only that a player is fishing, never the wait (`viewFor`,
`describeForSeat`).

Each seat has a temperament (`temperamentOf`: steady, ambitious, quick,
careful) that scales its appetite for special hands, calls and caution. On top
of it, `chooseAction(view, seat, level)` takes a `BotLevel` (`easy`, `medium`,
`hard`; hard by default). Hard races: four seats share one wall, so it
discounts every hand by 0.55 per tile still missing (`Situation.haste`), chases
special hands at 0.6 of its ambition and calls a discard even when the hand is
worth up to 35 % less after it, so it goes out sooner (#120). Medium plays the
policy above without that race and halves the
defensive penalties and misjudges each discard by up to 30 % of the best
discard's value; Easy never defends, chases special hands at 0.6 of its
ambition, calls a discard even when the hand is worth up to 35 % less after
it, and misjudges discards by up to 80 %. The misjudgement is a hash of the
view and the tile, never a random source, so a level stays deterministic. In
120 bot-only hands (two seats at a level against two at Hard, same deals,
2026-11-12) the two seats netted +12,400 at Hard, -10,900 at Medium and
-39,800 at Easy. The racing Hard was chosen with `node scripts/bot-duel.ts
[hands] [challenger] [field] [seed-prefix]` (`npm run bot-duel`; South at one
level against three at another) and confirmed on fresh deals: one seat at the
new Hard against three at the old one won 157 of 800 hands to 134 and netted
+34,600 to the old Hard's -30,100 in the same seat (2026-11-13). The bot never sees another seat's hand. `node scripts/bot-targets.ts` regenerates the
target table from the catalogue fixtures; every target is re-checked against
its pattern in `test/core/styles/western/bot-targets.test.ts`.

`node scripts/bot-soak.ts [hands] [workers] [--exclude=id,...]` (`npm run bot-soak`) plays
bot-only hands, optionally with hands left out, seeded `bots-0`, `bots-1`, ..., and prints the drawn rate, the
hands won, calls and fishing per hand and the time per decision. On
2026-11-08, 400 hands: 35 % drawn (about 80 % before the planner), 98 % of
wins special hands, 1.1 calls and 1.2 fishing declarations per hand, about
9 ms per decision. Which hands the bots win with, and what leaving the easy
ones out does: `docs/BALANCE.md`.

The player's "closest hands" helper (`src/core/styles/western/game/closest.ts`):
`closestHands(view)` names the catalogue hands a seat is likeliest to
complete, with the missing tiles, and drops a version whose missing copies
are all in sight. It reads only that seat's `GameView`. Candidates are found
by distance (below); the nearest eight and every pinned hand then get their
chance from `src/core/styles/western/game/odds.ts`, which deals the tiles the seat cannot see
(the wall and the opponents' hands) at random many times and plays each deal
out: the seat plays only for the hand, re-planning among its versions, and
claims what the rules let the hand claim; opponents keep pairs and neighbours
and throw lone tiles; a dead discard never returns. The share of deals in
which the seat completes the hand is the chance, seeded from the view so one
view always gives one answer. `scripts/calibrate-odds.ts` measures it against
real games; `docs/HINT-ODDS.md` has the design and the results.

The distance it shows must be exact, so it does not come from the bots' sample
of hands. A hand declared as groups (`HandPattern.groups`: a partition into
"a mixed chow", "a pung of a dragon", "a pair of the own wind", ...; `match`
is derived from the same declaration for the hands that are only that, and
`predicates.ts` has `groupPattern` and `standardPattern` for the two forms) is
searched exactly by `src/core/styles/western/patterns/reach.ts`: the partition nearest to the
seat's tiles, pruned only by a tile budget, with declared melds as fixed
groups and only tiles that can still arrive. The other hands (a handful of
rigid ones, the wriggly and knitting families) use the bots' plan as before.
Sampling was the bug behind a player's report that Crazy Chows said "4 to go"
with one tile missing: the sample (`scripts/bot-targets.ts` stops at 160 hands
per pattern) held far fewer than the hand's versions, so the seat's own was
usually not in it. `test/core/styles/western/reach.test.ts` therefore compares the search with
brute force through every declared pattern's own matcher, and fails any
pattern whose sample reached the cap without declaring groups.
