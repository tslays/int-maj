# App reference

The app is a static site: a 3D table in the browser that plays international
mahjong against three bots, offline, saving after every move. It has three
layers, each only calling the one below:

```
app/src/      the 3D table: renders, animates, takes your taps
src/table/    the table service: games, bots, saves, the API the table calls
src/core/     the rules engine (see ENGINE.md)
```

## The table

`app/index.html` with `app/src/` is the app: a Three.js table (version 0.170,
vendored under `app/vendor/three/`, MIT) that plays against three bots.

The modules in `app/src/` are TypeScript, checked by `npm run typecheck`
under the same strict settings as the engine (Three.js through
`@types/three` 0.170, matching the vendored copy). The browser never sees a
type: `scripts/build.ts` strips them with Node's own stripper, as it does for
the engine, and writes `dist/src/*.js`. The app reaches the engine by the bare
name `"engine"`: the page's import map points it at the built
`engine/table/local.js`, and `tsconfig.json` at `src/table/local.ts`, which
also re-exports the payload types the table reads (`src/table/app-types.ts`).

```sh
npm run dev        # build, then serve dist/ on http://127.0.0.1:8091/
```

- `app/src/layout.ts` is the table geometry as plain numbers: walls, hands,
  the discard pinwheel and the meld lanes. By table custom each player's melds
  lie in their own wall's lane, starting in the table corner on their left -
  bonus tiles hard left, a space, then the melds in the order made - and grow
  to the right as the wall in front of them is used up (the wall never
  slides). The other seats' lanes are one row; yours, while the wall keeps it
  short, takes more rows, by what the table has room for:
  - *Above the camera line* (the hand strip's top edge): a second row beneath
    the first, in the felt left of your wall and no further than the full-size
    row reached; and, when the flowers and four melds still leave the tiles
    small, a third (0.52 -> 0.70 beside a full wall). The third reaches past
    your own fourth discard row, which runs to your right and never nears the
    lane's left end; its top row stops short of the left-hand seat's pond and
    keeps clear of that seat's wall.
  - *Below the camera line*: the felt between the lane and the rail, as far as
    your hand leaves it free. Every claim takes three tiles from your hand, so
    after one, two, three and four claims you hold 11, 8, 5 and 2 tiles on your
    turn (`handTiles`), and the hand's left end moves right. Where it ends
    along the lane's line depends on the screen, so the app measures it with
    its own cameras (`handLeftAtLane` in `camera.ts`, via `handLeftOf` in
    `stage.ts`) and passes it as `handLeft`: a row lying below the line must end
    before it. A landscape phone's hand reaches furthest (the table x it
    reaches is -20.3, -15.4, -10.4, -5.5 after one to four claims); a tablet's
    or desktop's reaches less (-12.4 ... -3.4 and -15.9 ... -4.3). Rows below
    the wall's front are no longer beside the wall, so only the hand stops them.
    The layout follows the hand you hold after that many claims, not the
    tiles in it this moment, so melds never shift with a draw or a discard;
    a resize or rotation lays it again.
  Each extra row (or lower row) only starts when it makes the tiles at least
  0.1 larger than fewer would. A group is never split across rows.
  `test/app/layout.test.ts` proves no meld
  touches a wall, a hand, a discard or another player's melds.
- `app/src/pile.ts` is the other discard layout, the **centre pile** (Settings,
  Discards: Rows or Pile, a device preference `int-maj.discard-layout`,
  `discard-layout.ts`; #122; Riichi lays its discards in ordered rows by its
  rules, so `StyleUi.discardPile` is false there: the layout is locked to rows
  and Settings hides the row, the choice kept for the other styles). Every discard is thrown into one heap in the
  middle: it meets the felt in the lane just inside the thrower's wall
  (anywhere along it, so throws come in from the corners too) and
  slides in a straight line at the pile, stopping just short of the first
  tile it would touch (checked every 0.05 of a tile, so it never passes
  through one); the tiles it crashes into are knocked on along the throw,
  each until it meets another. Each throw aims at a spot in a disc that
  widens with the pile, and of a few seeded throws the one that ends nearest
  the table's centre is made, so gaps near the middle fill first and the heap
  grows as a disc, into the diagonals as much as towards the seats (aiming at
  the heap's own middle let it grow arms straight at the seat labels); nothing shows
  who threw a tile or when. It is deterministic from the hand's seed and the throw order
  (`pond` in the payload, built by `pondOf` from the hand's events, with
  claimed tiles marked `taken`: they leave the pile, the knocks they gave
  stay), so a reload or a review board settles the same pile;
  `createPile(seed).settle(pond)` reuses every earlier throw, so a new discard
  costs one throw. The board places each seat's discards where the pile says
  (`discardRest`), animates a throw as a hop well over the thrower's wall
  that drops almost straight onto the felt one run (`PILE.RUN`, the last
  stretch of the checked line) short of its place, then the slide in: the same flick every
  time, slowed evenly by the felt's friction, meeting the pile while still
  moving when its run is cut short (`flickIntoPile`); the knock comes as it
  arrives; a claimed tile lifts off before it flies,
  knocks the tiles it reaches as it arrives (`nudgePile`), turns the latest-discard plate
  with its tile, hides the seat pads and frames the zoomed view on the pile.
  With the pile the middle console is put away (`setConsoleShown`) and the
  table carries no labels: a badge under the menu (`round-badge.ts`) shows
  four captioned figures in a 2×2 block no wider than the menu buttons, Round (the prevailing wind), Hand, You (your own
  seat wind, coral when you deal, with a fish once you
  have shown one) and Wall (tiles left). A bot that has shown its fish has
  it in its claims lane, two tiles' room after its last meld, as a sprite
  that faces the camera (`reconcileMelds` in board.ts; review board
  `?state=botfishing`).
  `test/app/pile.test.ts` proves no two pile tiles overlap, no slide passes
  through a tile, none reaches the walls, hands or melds, and
  the pile is round (half its tiles in the diagonals).
- The wall is broken and drawn as *Illustrated* pp. 18-19 and p. 62 show: the
  dice (`breakFor`) name the wall and the stack counted from its right-hand
  end; that stack is lifted off. The wall is one ring read from the open end
  (`wallPlan`): ordinary draws leave its head, left of the break, the upper
  tile then the lower, then the next stack, round the table; replacements
  leave its tail, the dead wall's column touching the break and then the next
  one away from it, along the wall and round the corner. They meet, so no tile
  is left over, and stacks vanish where they stand; nothing slides. By the
  owner's rulings on presentation (issues #56 and #60; the book's detail
  diagram puts the loose tiles on the 2nd and 7th stack, same tiles, count
  and order) both loose tiles lie on the column touching the break, 4 high;
  after one replacement it is 3 high; after the second the plain two-tile
  column is lifted onto its neighbour away from the break, which is 4 high,
  and so on: the marker advances one column per two replacements, and only
  that column is ever 3 or 4 high (`wallLook` in `layout.ts`; see
  `rules/archive/ASSUMPTIONS.md`, "Wall draw animation"). A Singapore wall,
  broken between stacks, marks the end of its dead wall the same way, as its
  tables do (#370, the S-014 note): the stack touching the break is the loose
  pair, set on its neighbour 4 high. Its last 15 tiles, never drawn (S-017),
  show dimmed, set apart by a gap of 0.3 tile, or plain (Settings, Table, End
  of the wall; `markReserve` in `board-wall.ts`, `wallReserve` in
  `layout.ts`). The lane for melds
  ends at the highest wall slot still standing; `test/app/layout.test.ts`
  pins the order and proves no meld touches a wall.
- `app/src/tiles.ts` models a tile: a rounded front and a lacquered back in
  the Style colours, and the face printed on it with a large corner index
  (suits, winds and dragons; flowers and seasons print their own number) when the
  **Tile numbers** setting allows it: *All* (every tile), *Hand* (default:
  only the tiles of your own hand; discards, melds, walls and dora indicators
  stay plain, larger and clearer on a landscape phone) or *Off*
  (`app/src/tile-numbers.ts`, key `int-maj.tile-numbers`; an old stored "on"
  reads as All, "off" as Off, nothing stored as Hand). Each face is painted
  once for the hand and once for the rest (`faceId` in `tiles.ts`), the plain
  art alone where there is no number. The art
  stays centred on the tile either way, shrinking about its centre to leave
  the corner free; switching repaints every shared face texture in place. The
  flat chips in the handbook and results never print numbers. The art comes
  from the face set chosen in Settings › Style (below): one folder of 46 SVGs
  per set under `app/assets/faces/<set>/`, each with its own `LICENSE.md`
  (the index is `app/assets/faces/LICENSE.md`). Each set's paint rules sit in
  `FACE_SETS` (`appearance.ts`): whether the winds are repainted in black
  (the riichi art draws them blue), whether the table draws the white
  dragon's frame (the riichi art leaves it blank), and the corner index's
  ink; the index's halo is the front's colour. Faces are painted on a canvas
  300 wide at 1x, larger on big screens (`app/src/face-scale.ts`: by the
  screen's longest side in device pixels, about 1.5x on a retina laptop, 2x on
  4K, at most 2.5x and within the GPU's texture limit), so the art stays sharp
  on a television; a change of set or front repaints every texture in place,
  and an older paint that finishes late draws nothing. The flat chips are the
  SVGs themselves (`faceChip`/`dressFace` in `shared.ts`; every
  `img[data-face]` on the page follows a change of set).
- `app/src/stage.ts` holds the renderer, the felt, the centre console, the
  table camera (solved for any screen shape) and your hand's own long-lens
  pass, plus promise-based tweens with a timer fallback, so a hidden page
  never stalls the game. `app/src/camera.ts` does the framing: the hand strip
  is only as tall as the tile row needs (plus headroom for a lifted tile), and
  the table camera is solved down to the top of the standing hand tiles, so
  no screen is spent on felt between your melds and your hand.
- The pond zoom (`stage.ts` `setPondZoom`, `camera.ts` `fitPondCamera`): a tap
  on the table inside the walls swings the table camera straight above the
  ponds (your own pond still nearest you) and your hand slides off the bottom
  edge, so the discards have the whole screen; a tap anywhere swings back.
  The view frames the square `pondExtent` gives for the discards lying (never
  less than the three full rows). It works while the bots play; a tap with a
  hand tile lifted only puts the tile down. With `prefers-reduced-motion` the
  view changes at once. `test/app/view.test.ts` proves every discard is on
  screen and larger than in the table view.
- The claims sheet (`app/src/claims.ts`): a tap between a seat's wall and
  the rail, or near any of its laid-out tiles, opens a
  sheet over the table with every seat's flowers and seasons, then its
  exposed melds in the order made, as large upright 2D faces, one row per
  seat (right, across, left, then you), the tapped seat's row lit in the turn
  cyan. A concealed kong keeps its two end tiles face down, as on the table;
  copies of a lifted hand tile are gold-outlined. It follows the table while
  open (a new meld glows in once) and a tap anywhere closes it. Who a tap
  asks for is `layout.ts` `claimsSeatAt` (nearest laid-out tile, else the
  side of the table); `test/app/layout.test.ts` proves every meld tile asks
  for its own seat and no discard asks at all. In the hand strip's headroom
  only a tap near a tile counts, and never one on the hand's row.
- The round layers, on phones only (`app/src/board-round.ts`;
  `makeFaceLayer` in `tiles.ts`; `ROUND_LAYER`, `roundLayerZ` and
  `roundLayersWanted` in `layout.ts`): the tile another player has just
  thrown gets its face laid flat on top of it, twice its size, in the
  tile's own place, angle and orientation (a layer is a child of its tile).
  One at a time (alpha.7; the whole round at once was too distracting):
  each new throw takes the large face from the one before. It appears only
  once its tile has landed and settled, expanding out of the tile in 0.2 s,
  and the tile the player on your left throws, which no next throw
  replaces, clears by itself after as long as the two before it stayed up
  (measured, `layerHolds`, so it keeps the rhythm at any pace); your own
  throw clears it too. A claimed tile takes it with it. Going, a large
  face shrinks back into its tile in 0.26 s, where it matches the face
  exactly, and vanishes there. It has the cyan edge of the latest-discard plate it covers,
  and the gold marks for a selected tile go on a layer rather than the tile
  under it. With `prefers-reduced-motion` a layer appears at full size. A
  screen whose short side is at most 500 CSS pixels is a phone (every
  iPhone held sideways; the smallest iPad is 744), so tablets and computers
  keep the plain table. They show with **Phone discards** on Large (below);
  another choice hides the layer at once.
  `test/app/layout.test.ts` proves a layer lies above
  its tile's face, and a later one above an earlier one, at every size.
- Phone discards (`app/src/phone-discards.ts`, Settings › Table, shown only
  on a phone and kept on the device): one choice of three ways to follow the
  discards. **Large** (the default, a beginner's sweet spot: your hand stays
  on screen to sort and read while the bots play) is the large discard above
  with the view left alone. **Zoom** (opt-in) is auto zoom
  (`app/src/auto-zoom.ts`, `createAutoZoom`, applied in `main.ts` `apply`):
  once your throw's claim window has closed without a call (someone is about
  to draw) the table swings into the pond zoom; zooming at the throw itself
  would swing straight back when a bot calls the tile a beat later. It
  swings back to your hand for your turn and for a call offered to you
  (any choice shown) once the throw before it has landed and been seen from
  above for 0.9 s (`ZOOM_HOLD`, scaled by the pace), for a call anyone makes, for a new deal and at the
  end of a hand. After another player's call it goes down again once the
  caller has thrown and that window has closed; after your own call it
  waits for your throw; a Pass on an offered call goes down the same way.
  While the others only draw and throw the view stays as it is, so a tap
  still toggles it. **Off** is the plain table. It replaces the earlier
  Large discards switch: a stored "off" reads as Off, anything else as
  Large.
- The turn light (`stage.ts`, `updateConsole`): the console is painted in three
  layers (panel, light, lettering) so the light can move under the text. The
  seat whose turn it is has a short, solid bar of cyan (13 thick, 150 long)
  across its edge, set a fixed gap inward of its score and wind, in every style:
  bright enough to read at a glance on a landscape phone, and clear of Riichi's
  stick slot (`StyleUi.consoleSlots`, which lifts the score and so the bar with
  it). It swells gently (about every 2.6 s, in brightness and a little in
  length; drawn at roughly 16 frames a second only while lit and the page
  visible); when the turn passes it crossfades round the corner to the next
  seat in about a quarter of a second. With `prefers-reduced-motion` it does
  not swell and the old edge fades out as the new one fades in. Nothing else
  is animated. (Western and Singapore used a soft, wide glow before; the
  Riichi table's bar replaced it everywhere.) The console stays one shared
  painter: the only thing a style changes in it is the stick slots, a
  `StyleUi` fact; the honba and riichi counters live outside it
  (`counter-hud.ts`).
- Who threw what (`board.ts`, `layout.ts` `pondPad` / `latestPlate`): a faint
  pad tints each seat's pond (the dealer's in coral, as on the console) and the
  latest discard (the view's `lastDiscard`) lies on a soft cyan plate, the
  console light's colour. Both are still and flat on the felt;
  `test/app/layout.test.ts` proves the pads never touch and the plates stay
  clear of the console and other ponds.
- `app/src/board.ts` compares each game answer with the table and animates
  only the difference: throws, claims flying to the claimer, melds, draws and
  the shrinking wall. Two parts of the `Board` live in their own files and
  are installed on it: `board-wall.ts` (building and showing the wall) and
  `board-hand.ts` (your own hand: its tiles, layout, picking, lifting,
  dragging). Which tiles stay and in what order they lie is the pure
  `hand-plan.ts`: when one copy of a face leaves, the copy picked for a
  Goulash pass or thrown is the one that goes, and picks stand raised only
  while an exchange is offered (#210, #214). The page's CSS is `app/styles.css`.
- Sort (`app/src/sort-pref.ts`, #213) is a preference kept on the device, on by
  default, holding across hands and games. On, the hand lies in order with the
  drawn tile apart at the end. Off, the game never re-orders the hand by itself
  (not at the deal, not after a Goulash exchange, not on a draw): tiles keep
  their places and new ones join at the end. Dragging a tile sideways past a
  neighbour turns it off and says so in a toast (#269; a finger must travel
  further than a mouse before it counts); the Sort button toggles it, and
  turning it on sorts the hand at once.
  The problem report lists it in its Settings line.
- `app/src/main.ts` is the boot, the turn loop (bots one decision per beat,
  automatic draws and passes), the decision buttons and call-outs, and the
  wiring of the modules below. Its siblings, each a TypeScript module:
  `shared.ts` (the one mutable `state` - api, latest answer, busy, calls
  off - plus the board, storage, `request`, `toast`, `faceChip` and other
  small helpers), `input.ts` (hand input: tap, lift, drag, swipe-to-throw,
  the goulash picks), `keys.ts` with `keymap.ts` (playing from the keyboard
  with arrows, Enter or Space and Esc, read by where you are: ← → and Enter
  on the hand or, after ↑, on the action buttons; Esc passes; no key is shown
  on the table, and the guide's With a keyboard card (Using the app tab) and one first-game tip are where
  players learn them), `goulash.ts` (the small Goulash banner over the middle of the
  table during the three exchanges: which exchange, who your tiles go to, how
  many are picked; what a Goulash is lives in the first-game tip), `hints.ts` (closest-hands panel, the hand
  sheet with the book's own sample hand, and the Hints toggle; `hint-style.ts` and `familiar.ts` are its style and memory;
  `hints-targets.ts` is the panel and sheet of a style with its own targets (Singapore, Riichi), `sg-hints.ts` and `yaku-words.ts` their words, `chance-ring.ts` and `hint-tiles.ts` the pieces they share), `handbook.ts`
  (the index of all hands; `handbook-singapore.ts` and `handbook-riichi.ts` are Singapore's and Riichi's), `result.ts` (the result card and the final
  standings; one frame for every style, filled by the style's face, see below), `menu.ts`
  (the Calls and Sort buttons and closing the help sheet), `guide.ts`
  (Help: each style has its own guide in tabs of short cards, each with a
  picture made of tile faces, copies of the game's buttons or a small sketch.
  The tabs are built from the style's topic list (`topics.ts`, the list the
  learning journey shares, `docs/LEARNING.md`): the Rules tabs, Basics and
  Advanced, hold the beginner and then the advanced topics' cards in course
  order, and Using the app holds the helpers, menu, settings, saving, phone,
  report and tips. Singapore's Advanced tab links to the rule sheet,
  `/singapore-rules` on the landing page. `test/app/topics.test.ts` checks
  that every topic has a card and every Rules card belongs to one topic. It opens for the style on the table,
  or over the start screen the one picked there, and not at all before a style
  is picked, so no style's rules, the Goulash or fishing, read as everyone's.
  Every guide is laid out the same way, by `styles.css` and not by the guide:
  one text size, cards as wide as their neighbours, one fixed picture-strip
  height (`--guide-picture-h`), and on a phone on its side one column of
  identical rows; the guide card pins `text-size-adjust` because iOS Safari
  enlarges some text in landscape and not the rest. `GUIDES` is keyed by style
  id, so a new style does not compile until it has a guide, and it never falls
  back to another style's. A new guide is made from the existing cards and
  pictures (`tiles`, `act`, `ghost`, `row`, `stack`); a picture too wide for a
  card is drawn in rows by hand with `stack`, and only a picture that needs the
  whole row is `wide`. `npm run smoke` (`guideLayout`) opens the guide of every
  style the start screen offers at four screen sizes and fails on a second text
  size, unequal cards or picture strips, a picture overflowing its strip,
  sideways scrolling, or iOS text inflation), `tips.ts` (first-game tips: a note at the top of the
  table the first time each kind of decision comes up, and after the first
  result; at a Singapore table also what a hand needs, the instant payments
  and the end of the wall; each shows once per device, "No more tips" stops them, the guide's
  "Show tips again" brings them back, review boards show none; a lesson holds
  them while its coach speaks and marks its topic's tips seen when it ends),
  `course.ts` (the course on the real table, `docs/LEARNING.md`, the
  beginner course and the advanced one, `?course=western-advanced`; Singapore's
  beginner and advanced courses, `?course=singapore` and
  `?course=singapore-advanced`: a coach
  bubble at the top with the lesson, its progress dots, one sentence a step,
  Next, Skip and Leave; the tile the step asks for marked with a cyan arrow,
  the button it asks for lit and the others dimmed; a set to recognise
  raised and ringed while the coach names it, any tap going on; the hand
  locked unless the step asks for a move made with its tiles (a tap on it
  says what to do instead and Next pulses), and no hint marks on it but in
  the free hand; every move
  gated to the step, a wrong one shakes the bubble with a hint and a soft low "no" (`coachNo`), a right move gets a short rising "yes" (`coachYes`) and a finished lesson a longer fanfare (`lessonDone`); the end card has
  only Back and Next lesson, and after
  the last to "Play your first game" on Easy and Go deeper (`books.ts`:
  Western's two books as plain text, Singapore's club rule sheet PDF,
  `rule-sheet.ts`, the same versioned, metadata-stripped `site/booklet/` file
  the landing page links as `/singapore-rules`);
  progress per style in `course-progress.ts`; the first Play vs bots of a
  style with a course, no lesson done and no game of it played offers the
  course once), `start.ts`
  (the start screen over the dimmed table on every visit, in two steps,
  `start-styles.ts`: first "Which mahjong do you play?", a card per playable
  style made from `GAME_STYLES`, alphabetical by name (its defining tiles, name, defining idea, why it is fun, a
  three defining features, an Alpha badge while it is in testing), shown until the player
  picks one (nothing is picked for a new player, so there is no Play button
  yet) and again from Change style. The step never scrolls the page: upright on a phone the
  cards are an accordion (all three in view as slim rows; a tap opens one with its
  why, chips and a Choose button), from 640px wide they stand side by side, all open, and
  a tap on the card chooses; a small phone or one on its side trims the heading, then the
  second line of text; then the picked style's home, headed by
  its name and colour, with Continue when a
  game of your own is saved (naming its style), Play <style> vs bots or New <style> game (which asks first, naming both styles) with the bot level
  beside it, Play with friends, Learn & practice (a menu: Learn, the style's
  beginner and advanced courses, then Practice, a card per drill that opens
  the drill on its own page, Back returning to the menu; its line reads
  "New? A 10-minute course, then drills" until the course is done),
  and How to play, All hands and Settings
  (only on the home: the styles step asks one thing, since each style has its
  own guide and house rules); in a phone's or tablet's browser a "Play full screen" card under the
  choices, with Show me how (the install sheet), stays until the game is
  played from the Home Screen, and on the first visit the install sheet opens
  over it once by itself, with I'll do that later; shown upright on phones too, in one column (the table alone needs
  landscape); How to play marked on a first visit, seen once a style is picked; a review board or a
  `?seed=` link skips it, a room link opens the room sheet over it; the bots
  wait while it is up), `practice.ts` (Practice, from the start screen: Name
  the hand (fourteen tiles, four names), Winning tile (thirteen tiles, four
  tiles) and Best aim (a real deal, four hands, graded by the hint panel's own
  ranking), under the hand set chosen in Rules; after an answer the tiles
  grouped as the hand reads, every winning tile, or how near each aim is; a
  streak and the best streak, and the hands you missed (asked again sooner),
  kept on the device; the next question fetched while you read; See this hand
  opens the hand's sheet; Menu, Escape or the phone's back return to the start
  screen. Like the start screen it works upright. On a phone on its side (under 500px
  tall) its text and tiles are a size down, and it pins `text-size-adjust` as the guide does. With Singapore picked the
  same screen asks Singapore's drills, `practice-singapore.ts`: Count the tai
  (a finished win: its tai, or no win), Winning tile (thirteen tiles; a tile
  that completes the shape but scores no tai is no winning tile) and Pay the
  win (one player's payment, or the winner's whole collection), graded by
  the player's house rules (minimum tai, limit) and shown with the seat, the
  round, the bonus tiles, the melds and how the hand is won; a rules line says
  which rules grade it and marks a house rule as one, a note says so once for
  each set of house rules, and an answer the house rule changed says what the
  club rules would give; its own streak, best and missed list; no See this
  hand); with Riichi, Riichi's seven drills (`practice-riichi.ts`, see The Riichi table),
  graded by the Casual rules, `start-note.ts` (the
  Continue card's words, pure for Node tests), `options.ts` (the
  Settings sheet: four tabs of settings, Game (Bot level, Pace, Hint style, Singapore hand names, Show waits, Table animations), Table (Sound, Tile numbers, Phone discards Zoom, Large or Off on phones, Discards Rows or Pile, End of the wall Dim, Gap or Off: how the 15 tiles a Singapore hand never draws show, `wall-reserve.ts`, #370; not offered at a Riichi table, whose dead wall is always set apart by the gap), Style (the look, `style-options.ts`) and Rules (the house rules), each ending in its own reset, and a fifth tab, More,
  with How to play, Report a problem, Support, Install app, Licence and notices and Reset all settings; Main menu (Room while in a room) sits in the header, and not over the start screen) and `report.ts` (report a problem). Modules that need the loop (`input`,
  `result`, `menu`) get its functions from `main.ts` through an `installX`
  call, so imports never run in a circle.
- `app/src/standings.ts` ranks the seats by total score for the final standings
  shown after the last hand's result card; the result card also has a quiet
  "Play this hand again" link (`POST /api/retry`: same deal, scores from before
  the hand kept) (its button reads "Final standings",
  the standings carry "New game"). Seats with equal totals share a rank and a
  tie for first names every tied seat a winner: the book says only that the
  highest score wins the game (Illustrated p. 16) and gives no tie-break. The
  open standings are kept in storage, so a reload resumes them.
- `app/src/sticks.ts`, `app/src/throw.ts` and `app/src/exchange.ts` show the
  hand's payments as counter sticks thrown across the table over the result
  card: the Illustrated's Western counters (p. 23: 10 × 100, 8 × 500,
  7 × 1000, 1 × 4000) in the colours the Companion dyes them (p. 55: yellow,
  green, blue, red). `sticks.ts` (pure, tested) shows a payment in the fewest
  sticks and plans the exchange from the ledger, one phase per kind of
  payment. `throw.ts` (pure, tested) is a small top-down physics model: each
  stick is thrown from the payer's side of the screen (you at the bottom,
  across at the top, left and right) towards the receiver's, arcs, lands,
  hops, skids, knocks into the others and bounces off the screen's edges until
  it rests. `exchange.ts` draws it, counts the card's numbers as each stick
  lands (a light wooden `stick` sound) and fades them after a few seconds once
  they lie still; no won/lost numbers sit at the screen's edges (owner ruling
  2026-11-26: they distracted), the result card's rows hold the details. The rows always
  end on the table's totals; a tap, a key or a reduced-motion setting skips
  straight there, and Settings › Table animations › Skip leaves the throw out. Each payment line under a seat also carries its sticks.
  A Singapore table pays in units with poker chips instead (`CHIPS`: white 1,
  red 5, blue 10, black 50, owner's choice 2026-11-25): the same throw with
  round chips that spin flat and land with a clay `chip` click. Its instant
  payments already flew during the hand, so the result card throws only the
  settlement and the rows start with what was paid during the hand.
- The result card is one frame for every style, filled by that style's face
  (`app/src/result-face.ts`: `westernFace`; `singaporeFace` in
  `result-singapore.ts`; pure, tested in `test/app/result-face.test.ts`). At a
  glance it shows only what a player of that style reads first: the hand's
  name and tiles (the winning tile raised and ringed in gold), one big figure
  (Western: the hand's points, with ground score × doubles under it;
  Singapore: the tai, with the size of a share), chips for where the figure
  came from (Western: the doubles; Singapore: every tai element with its
  tile), a short line over the seats on how it was paid, and small badges
  (Singapore: who deals next, a new round). After a drawn Singapore hand a
  highlighted line says why the deal moves or stays (a kong was made or not,
  S-130). Everything else (the itemised sheet, the book's wording of the
  hand and its pages, rounding, payments during the hand) is
  behind one button (Score sheet; Tai and payments), and the sheet takes the
  summary's place, so the card keeps its size (owner, 2026-11-28: the old card
  was busy, tiny text and hidden menus). A new style adds its own face.
- `app/src/settlement.ts` words the result card's account of the points from
  the ledger (every entry is tagged with its kind in `src/core/kernel/game/state.ts`).
  The card shows only the result: each seat's change in green or red and its
  total, which fits a phone held sideways without scrolling (checked down to
  667x375). Tapping a seat opens its payments ("Pays South 1,200") each with
  the reason (winning hand, East's double, fishing, careless discard,
  penalties; or why nothing moved on a drawn hand). Pure, so it is tested in
  `test/app/settlement.test.ts` on real engine hands.

- `app/src/sound.ts` is the sound, synthesised live with Web Audio: no audio
  files, so nothing to license, ship or cache. See "Sound" below.

Tap a tile to lift it and tap it again to discard; or hold it and swipe up (a mouse can drag it up the same way) and let go to throw it onto the table: it swells once the swipe is far enough, and sliding back down cancels. Tap a second tile while one is lifted and the lift moves to it (so touch can compare discard options like hovering with a mouse); drag a tile along the hand and it trades places with every tile it passes, so you can arrange the hand your own way (it stays arranged for the hand). Arranging, and lifting a tile to look at it, works at any time, the bots' turns included (issue #99); only a throw needs your turn, so a tile swiped up or clicked on the bots' turns just settles back into the hand. A mouse hover lifts a tile on the bots' turns too and gold-marks its copies in the ponds and melds, so you can weigh your discards early; the bots' moves (their throws, draws and claims) neither lower that tile nor wipe its marks (a new copy in the pond is marked as it lands), and a claim window leaves it up. It stays up when your own turn comes and your new tile arrives, ready to throw with a click or a second tap. It goes down only when you move off it, tap it again with nothing to throw (touch), throw something, or the Goulash exchange starts. In the exchange a tap picks a tile to pass (up to three are raised together) and a sideways drag still arranges the hand; when an exchange is done, the tiles it brought in carry a steady teal mark (`board.markReceived`, distinct from the breathing gold of a marked copy): a slim ring on the tile's ivory border and a faint tint, so neither the art nor the corner number is covered until the next exchange replaces them or the first tile of the hand is thrown (#119). Claims, kongs, fishing,
Mah Jong, reshuffle and the Goulash exchange appear as buttons when the engine
offers them. The table is landscape only.

The panel at the top right lists the closest hands: up to three catalogue
hands you are likeliest to complete, likeliest first. A row gives the hand's
name, led by your chance of completing it, then how it is played (Concealed
or Exposed), and last what it pays. The chance is never a number: a small
ring that fills clockwise and brightens in one warm colour, dim to bright -
in the panel the ring alone, before the name (the band's name does not fit a
phone's panel; the sheet, the index and a screen reader say it) - in five
bands: Likely (50 % and up), Possible (25), Unlikely (10), Long shot (2) and
Remote (under 2 %, less than 1 in 50); or "Complete". The words describe the tiles, never the
choice: no red or green, no grade, since a long shot, even a remote one, at a limit hand is a
fair play and what is likely changes from one turn to the next. A small
arrow in the same quiet tone marks a hand that moved a band since your
previous decision. The panel is worked out once per
decision (your turn to discard, a claim offered to you) and stays put while
the bots play. The chance is worked out from what you can see only
(`src/core/styles/western/game/odds.ts`, `docs/HINT-ODDS.md`): it is the chance of finishing
the hand before the wall runs out if you play only for it from now on: a
building chance, not a winning chance (another player going out first is not
counted), so a player learns what their tiles can make and finds hands they
would not have tried; the guide and the hand's sheet say so. It is asked for at
each of your decisions, and hides on the result card. The menu's Hints button
turns it off (remembered on the device).

**Hint style.** Settings > Game > Hint style (`app/src/hint-style.ts`, kept on
the device) says which hands the panel picks: *Likeliest* (the hands most
likely to be built), *Mixed* (the default: the two likeliest and one idea the
player may not have thought of) or *Discovery* (only such ideas). An idea
carries a small spark and a screen-reader note, and the title reads "Closest
and new hands"; its ring is the same honest building chance as any other
(`pick` and `HintStyle` in `closest.ts`, `docs/HINT-ODDS.md` §13). Mixed and
Discovery also send what the player has met (`app/src/familiar.ts`: ideas
shown, hands built, halved with every new game) as `seen`, so the ideas
rotate; Likeliest sends and reads nothing.

**Pinning.** A hand's sheet (from the panel or from All hands) has a pin
button, an icon at the top right beside the close cross (gold and filled while
pinned; a fourth pin is refused with a one-line message). A pinned hand takes the panel's first place, the next pin the
second, a third pin the third; what the planner suggests fills the places the
pins leave (`GET /api/closest?pins=a,b,c`, `closestWithPins` in
`src/core/styles/western/game/closest.ts`). A pinned row carries a pin mark and gives your
chance of completing the hand, or "Out of reach" when it is more than six away
or can no longer be made (the copies are in sight, or an exposed meld rules
out a concealed-only hand). Unpinning gives the place back: the pins behind it
move up and the suggestions return. At most three hands can be pinned (the
panel shows three in all, for a phone's sake); the fourth is refused until one
is unpinned. Pins belong to the game (`app/src/pins.ts`, kept on the device):
they survive a reload and the next hand, and a new game starts with none. With
Hints off the panel shows only the pinned hands, since a pin is the player's
own choice. The cards in All hands carry a "Pinned" mark.

The panel is deliberately small and quiet (176px, muted colours, no tile
chips) so it never competes with the table, even on a phone. Each row is the
hand's name and one line in the books' own words and order: how it is played
("Concealed" when any exposed meld rules the hand out, as for most special
hands; "Exposed" when exposed melds are allowed), the chance ring and its
band, and last its value.
No icons: the Illustrated prints "Concealed" or "Exposed" under each hand and
the Companion prints "LIMIT (Concealed) HALF LIMIT (Exposed)", so players
already know the words. Tapping a row opens the hand's sheet
(`GET /api/hand`), laid out to fit a phone's height without scrolling (600px
wide, one column): the name with the pin and the close cross at the right; one
row of chips - the play chip (the word "Concealed" or "Exposed"; tapping it opens the explanation of what it means for calling
discards and self-drawn wins, which a player needs once), "Self-drawn only",
your chance of completing it (the ring and its band, or "Complete") when you have the hand in play
and, last, what it pays (one value, or concealed and exposed when they
differ); the book's sample hand first, in its own dashed panel headed "Sample hand from the
book" (or "Sample hands from the books"), each picture followed below by a pill
for the book and page (and its version), so two books read title, 1st hand,
1st source, 2nd hand, 2nd source; the hand's composition below it; then,
set apart by a soft gold edge, "Tiles you still need" with the tiles to
collect, so the book's tiles and yours are never confused. Where another tile
completes the hand just as well, it follows the chip after "or" (a 4 beside the
1 that would make the pair); where a needed tile is one you already hold, a
line says the hand wants one more (a pair beside a run cannot use the run's own
tile; tester report #147). Close it with the cross, the backdrop or Escape.

Above the panel, **All hands** opens the index of every catalogue hand
(`app/src/handbook.ts`, `GET /api/hands`), so nobody has to reach for either
book. It stays there with Hints off. Every card has the same rows: the hand's
name and value, an example in tiles, its composition and the concealed/exposed
icon. A hand with two scorings shows both values in its corner (Big Robert:
`500/1,000`, lowest first). Tapping a card opens the same hand sheet, which
also lists the example, the page in each book, and each scoring with when it
applies. The rail on the left filters by:

- **Kind of hand**: the headings of the Companion's "Full synopsis of special
  hands" (C pp. 56-61) - Runs, Chows, Pairs, Pungs & Kongs, Winds, Dragons,
  All Honours, Winds &/or Dragons with Suits, One/Two/Three Suits and the
  Bamboo, Circle and Character suits - with the hands in the book's order. A
  hand the book files under several headings is under each. The transcription
  is `src/core/styles/western/patterns/reference.ts`. Every hand has a heading
  (the three hands only the Illustrated prints are not played). A hand with two scorings (Big Robert: limit or half limit by its
  numbers) is one card, whose corner gives both values; its sheet has a line
  per scoring. The closest-hands panel reports it once, at the scoring it is
  nearest to.
- **The Goulash bar's mark (#393).** In a Goulash under "No half-limit hands"
  nothing is hidden: every hand keeps its place, strength and count, and what
  the bar leaves out is struck through in a muted red, a pill with its value
  crossed out (`barred-mark.ts`; the corner reads ~~500~~/1,000 for Big
  Robert). The sheet keeps the barred scoring as a red pill beside the ones in
  play, with one short line under the description; tapping the pill, the
  line's "Why?", the round badge's mark or a struck Mah Jong button opens
  `#barred-sheet`, which names the hand and gives the rule (C p. 55) and its
  switch. The closest-hands panel still offers only what can win (Big Robert
  at limit). Opened from the start screen, the index is the plain catalogue
  of every hand (`openIndex({ fromGame: false })`): no hand set of a game
  behind it, no bar and no chances; the sheets it opens show no bar either.
- **Value** (the concealed tier), **Play** (Concealed or Exposed)
  and **Book** (printed in the Illustrated book, or only in the Companion).

**Reset filters**, at the top of the rail, puts every choice, the order and
the search back to the start; it is dimmed while they are already there.

The search box matches every typed word against the name, composition,
headings, value and book of a hand ("dragon pairs", "1-9 wind"). While a hand
is being played, cards within reach of your tiles carry your chance of
completing them (`/api/closest?limit=100`; hands past the panel's few get a
quicker, coarser estimate), the sheet lists the tiles still needed with, under
each, how many copies you have not seen yet, and **Order** can sort the
likeliest hands first.

**Singapore Hints.** In a Singapore game the Hints button and the panel top right
(`#closest`) show the scoring targets nearest to your own tiles
(`app/src/hints-targets.ts`, `GET /api/closest?game=&limit=3`, answered as
`{ game, style, targets }` by the style's `hints` hook,
`src/core/styles/singapore/hints.ts`). A target is one of the bot's lines of
play (`bot/plan.ts`: the plain hand with its value tiles, Triplets, Sequence,
Half and Full Flush, Thirteen Wonders), priced through the planner's own
context so a hint and a bot never disagree. Each row shows a chance ring (a
band, never a number, with an arrow when it moved a band since your last
decision), the name, what it pays ("4 tai", or "Limit") and how many tiles away
it is, nearest first; only lines that reach the table's minimum tai are
offered, and a line whose every needed tile is in sight is left out. The tai
are those the hand holds (a pair of value tiles earns nothing yet; the
Sequence Hand shows 4 while you hold no bonus tile and the Lesser Sequence
Hand, 1, after). On your own turn (14 tiles) a line is measured after the
discard that suits it best. A row opens the hand sheet: what it pays, how far
it is, the chance band (its note opens on tap), how this line is counted, the
tiles that bring it nearer with how many of each are unseen, and **See it in
All hands**, which opens the index at that entry. It is worked out from your
own view only (never another seat's concealed tiles), and as in Western it is
built at your decisions and stays put while the bots play. There are no pins and
no hint styles (Settings, Game hides Hint style); Hints off hides the panel.

**Singapore hand names.** Settings > Game > Singapore hand names (shown only
while Singapore is the picked style; `app/src/hand-names.ts`, kept on the
device, English by default) says how the hands read: *English* (Sequence Hand),
*Pinyin* (Pínghú) or *Characters* (平胡 pínghú). It is a display preference,
never part of the game: each player at a table reads the hands their own way,
and the engine keeps its English names and element ids, so replays and saved
games are unchanged. The names are those of the club booklet v1.4, section 8
(`CHINESE_NAMES`, by element id; the two composed flush hands join two of its
names); the bonus tiles and the wind and dragon pongs have none there and stay
English (`ENGLISH_ONLY`). The tai lines and title of the result, its payments
(`winReason` swaps the leading hand name in the engine's words), the Singapore
hint rows and sheet, Practice and All hands follow it; in the Chinese modes All
hands keeps the English name under the heading, and its search finds a hand by
its English name, its pinyin (with or without tone marks) or its characters.
`--font` lists system Chinese faces after the Latin ones, so no font is bundled.
`test/app/hand-names.test.ts` fails when a scoring element has neither a Chinese
name nor a place in `ENGLISH_ONLY`.
`test/core/styles/singapore/hints.test.ts`, `test/table/api.test.ts` and
`test/app/sg-hints.test.ts` pin it, and a report says what the panel showed
(the Hints line, below).

In a Singapore game **All hands** opens the same panel with Singapore's own
index (`app/src/handbook-singapore.ts`, `GET /api/hands?style=singapore`): every
element a win can show, one card each, with its name, its value ("2 tai" or
"Limit"), example tiles, a line in our own words, whether it counts toward the
minimum or only on top of another tai (no internal rule numbers are shown to players). The rail filters by
**Kind of hand** (Bonus tiles, Sets of value, Hands, Limit hands, How you win)
and **Value** (the Limit chip names the cap in force, 5 or 10); the search matches
words in a name, its line, its heading, its value and its rule. A card opens
nothing: there is no hand sheet, no pinning and no chance badge; a hint's sheet
links to its entry (the list scrolls to it and marks it, `focusSingaporeHand`). The list is built from `TAI_ELEMENTS`, the elements `scoreWin` can
emit (`src/core/styles/singapore/tai.ts`), plus `hand-index.ts`, which adds the
heading, the line and the tiles; `test/core/styles/singapore/hand-index.test.ts`
reads the scorer's source and fails when an element id it can emit is not in
the index, or has another name, tai or limit, and it scores every example hand.

**Waits panel.** A hint at your throw, nothing more: on your own turn every
hand tile whose throw leaves you waiting carries a small down-arrow in the
brand gold (Western keeps its fish on those tiles while Hints are on), and
lifting one (hover or first tap) puts a box over it, above its raised top,
with the waits that throw would leave. Between turns, and on the call
buttons, nothing shows (owner, 2026-11-28: the table stays calm). The box
(`#waits`, `app/src/ready-panel.ts`, its words in `ready.ts`) is drawn like
the action buttons (slanted, silver, italic bold) and holds one cell per tile
that completes the hand: what it pays on top ("4 tai" in Singapore, the
points in Western), the tile, and below it how many copies you have not seen
(your hand, every meld and every discard; never another seat's concealed
tiles). A tile that completes the shape but wins nothing (Singapore: under
the minimum tai, riichi's "No Yaku") reads "No win" on top in orange; one
that wins only when drawn carries a small navy tab on the box's top edge,
"self-draw only" (a self-drawn-only hand, or one a discard leaves under the
minimum) or "self-draw for now" (barred off a discard until your next turn,
Singapore S-027/S-028), as the Fishing button says it. Nothing is faded; a
tile with none left says "0 left" in red. A lifted tile hides its own arrow,
the fish note gives way to the box, and the box never covers a button or a
tab: where it would meet one, it rises above it (`renderReady`'s `avoid`).
Settings > Game > Show waits (`show-waits.ts`, on by default, kept on the
device) turns box and arrows off; it is apart from Hints. The engine fills
it per style (`Style.readyOf`, docs/ENGINE.md), and the table sends it as
`readyAfter` in the state payload for your seat only, so online rooms get it
too. Review boards `/?state=fishthrow` and `sgthrow` (lift a marked tile).

The **Fishing** button shows the tiles you wait on. A tile that wins only when
you draw it yourself (a wait on a self-drawn-only hand such as Chow Chow,
whose every tile must come from the wall) is faded, with "self-draw only" after
the tiles, because the same tile thrown by another player is no win
(`GameView.fishingDrawOnly`, from `drawOnlyWaits` in `src/core/styles/western/game/hands.ts`;
tester report #147). An offer with such a wait also carries a small deep-navy
tab on the button's top edge that reads "self-draw only" ("faded: self-draw
only" when only some waits are, and only then are the tiles faded), so nobody
fishes for it by accident.

**The Bouquet choice** (Western, Companion p. 63). A player who forms a Bouquet,
all four Seasons or all four Flowers, must decide at once. The action bar then
holds two buttons and nothing else, like the Goulash exchange: **Collect 3,000**
("1,000 from each player") and **Keep** ("3 doubles if you win"). Collecting
puts one 1,000 counter from each other player on the ledger at once (kind
`bouquet`, in the result's totals and settlement words, `settlement.ts`) and
turns the four tiles face down in the seat's lane (`TableSeat.collected`,
drawn by `board.ts` as backs); they are out of play and score nothing more.
Keeping leaves them face up for their three doubles. A call-out over the seat
says which ("Bouquet! +3,000" or "Bouquet kept", `bouquet.ts`), and a
first-time tip explains the choice. A Bouquet dealt in the opening hand is
decided by its seat before East's first discard. A bot decides by its plan
(`chooseBouquet`: collect for a special hand, keep for an ordinary or one-suit
hand). Review board `/?state=bouquet`: East is dealt all four Seasons.

## Sound

`app/src/sound.ts` plays named cues (`sound.cue("clack", { delay, pan, far })`)
on the audio clock, so `board.ts` can ask for a clack when a throw starts and
have it land with the tile. The table has a rhythm you can follow with your eyes
shut:

| Cue | When | Character |
| --- | --- | --- |
| `draw` | a bot takes from the wall; your drawn tile slides in | soft, low brush and tap (centroid about 330 Hz) |
| `clack` | a discard lands (yours, then each bot's, panned to its side; the opposite seat is darker and quieter) | the base beat: a weighty plastic tile on smooth felt, a low round thump (centroid about 300 Hz, top end rolled off), nearly the same each time, never sharp; the chimes and ticks are the bright sounds, so the two kinds stay apart |
| `dice` | each throw of the opening: the seats' throw for East, East's throw for the wall | a recording of two real dice thrown, rattling and settling (the only sound that is not synthesised): four CC0 takes from freesound.org (`assets/sounds/`, provenance in its `LICENSE.md`), a different one each throw, played faster or slower so that it ends about when the dice do on screen; fetched at the first gesture and cached for offline play, silent if it cannot load |
| `meld` | a call's tiles drop together; a claimed discard arrives with its own clack | 3-4 clacks a hair apart |
| `tick` | a hand tile under the mouse, or your first tap on it (pitch follows its place in the hand); `swap` when a dragged tile trades places with one it passes | very quiet click |
| `lift` | the moment you throw a tile | short low pluck, before the clack |
| `alert` / `alertWin` | the game asks you to decide: chow, pung, kong, fishing, the Goulash exchange / Mah Jong is on offer | bright rising two- or three-note bell |
| `tenpai` | Riichi: your hand is ready and riichi is on offer | three climbing bells over a soft pad |
| `riichiArm` | Riichi: you chose to declare | a short rising charge |
| `riichiCall` / `riichiOther` | Riichi: you declare / another seat does | one soft taiko hit and two bells / a lighter hit and two low bells from its side |
| `riichiLand` | Riichi: the stick lands in its slot | a bright ring over the clack |
| `kan` / `doraTurn` | Riichi: a seat makes a kan / its new dora indicator turns up | a low knock and two soft bells from its side / a soft glassy run of three notes |
| `riichiWin` | Riichi: you win by Tsumo or Ron | two taiko hits, then the win fanfare |
| `notice`, `fishing` | an opponent calls / declares fishing | soft bell |
| `bite` / `biteOther` | Singapore: you collect an instant payment (bite, set, kong) / another seat does | bright rising fanfare with a shower of chips / a shorter, softer flourish from their side |
| `chip` | a poker chip landing on a pile (Singapore) | bright clay click and a small settle |
| `bonus` | an animal, or a flower of the seat's own number, set out | quick high sparkle |
| `deal`, `win`, `lose`, `drawn` | a new hand; the hand ends | tile rattle; clatter and a rising chime; clatter and falling notes; falling pair |
| `press` | any button | small tap |

Browsers play nothing until the page has had a gesture, so cues before your
first tap or key press are dropped. On iOS the page asks for the "ambient"
audio session (`navigator.audioSession.type`), so the game no longer shows a
speaker symbol in the Dynamic Island (issue #49); the price is that the phone's
silent switch mutes the game. After 5 seconds with no cue the audio context is
suspended (so iOS sees no audio activity) and the next cue resumes it; that cue
is scheduled at once and starts when the clock runs again. The Sound
switch in Settings turns all of it off (remembered on the device), and is the control for
desktop and Android, which have no silent switch. A hidden page is silent. `test/app/sound.test.ts`
checks the scheduling with a fake audio context; to hear a cue, render it with an
`OfflineAudioContext` through `createVoices` (it takes any context).

Two URL options help when testing:

| URL | Opens |
| --- | --- |
| `/?state=turn\|claim\|wait\|fishing\|announce\|selfdraw\|bouquet\|ron\|win\|special\|limit\|drawn\|result\|goulash\|claims\|sgresult\|sgkong\|sgbite\|sgthrow\|ritable\|riichi\|rilocked\|riclaim\|riron\|ritsumo\|rifuriten\|riresult\|ridouble\|ridraw\|ricalls` | one fixed review board, replayed from a seed (`claims` opens on the claims sheet) |
| `/?course=western&lesson=1..6` | that lesson of the course at its first step (`course.ts`), keeping no progress and sending no statistics |
| `/?course=western-advanced&lesson=1..8` | that lesson of the advanced course, the same way |
| `/?course=singapore&lesson=1..6` | that lesson of the Singapore beginner course, the same way |
| `/?course=singapore-advanced&lesson=1..6` | that lesson of the Singapore advanced course, the same way |
| `/?phone` | the table inside an iPhone-landscape frame, on any screen |
| `/?install=ios\|android\|ios-webview\|android-webview` | that install guide on the turn-your-phone screen, on any phone held upright |

`npm run smoke` (`scripts/smoke.ts`) opens every one of these boards in
headless Chromium, then plays a fresh game by touch: drag and sort, tap twice
to throw, hints and help, a few turns, and a reload that resumes the save. It
is the only test that runs `main.ts`, `input.ts`, `hints.ts` and `result.ts`.

## Western panels

Every game is played in a style (`payload.style`, docs/ENGINE.md "Styles"):
`western` or `singapore`. The start screen's first step, which mahjong
(`game-style.ts` and `start-styles.ts`, kept on the device; not "Style" alone,
as Settings, Style is the look; `gameStyle.chosen` is false until a pick)
sends `style` with the next `/api/new`, and with `/api/room/new` when
you open a room: a room plays one style for the whole game, shown in its
lobby (anyone seated may change it until the deal) and on the join sheet a
shared link opens (`?room=CODE&rules=singapore`).
`apply()` sets `html[data-game]` to the style on the table (the table no longer
names it: owner, 2026-12-05, the players know what they picked, and the space
is worth more), and `html[data-pick]` follows the start screen's pick; `html[data-catalogue]` and
`html[data-pick-catalogue]` say whether that style plays by the Western catalogue.

**Per-style registries.** No screen asks "is it Singapore?". The facts several
modules share (plays by the Western catalogue, names its hands, pays on the
spot, its score unit, its first-turn tip) are one entry per style in
`app/src/style-ui.ts` (`STYLE_UI`, read with `styleUi(id)`; an unknown id reads
as Western). Behaviour that differs by style in one module is a
`Record<StyleId, ...>` in that module: the result face and tip (`result.ts`,
`RESULT_STYLES`), the drills (`practice.ts`, `DRILLS`), the Rules tab panel and
the `styleOptions` sent with a new game or room (`options.ts`, `RULES_PANELS`),
the hints panel (`hints.ts`), the index of all hands (`handbook.ts`), first-game
tips (`tips.ts`), walls and the break (`layout.ts`) and counters (`sticks.ts`).
The table layer does the same: `src/table/style-table.ts` (`TABLE_STYLES`) and
the `/api/closest`, `/api/hands` and `/api/practice` answers in `api.ts`
(`STYLE_ROUTES`). A new style id in `STYLES` makes the compiler list every one
of these maps until it has its entry.

These modules show Western rules only:

- the catalogue and its help: `handbook.ts`, `nearer.ts`, `pins.ts`,
  `chance.ts`, `hints.ts`, `hint-style.ts`, and `practice.ts`'s Western
  drills (Singapore's are `practice-singapore.ts`)
- fishing: `fishing-marks.ts`
- the Goulash: `goulash.ts`, `goulash-bar.ts`, `received.ts`
- scoring and payment: `breakdown.ts`, `settlement.ts`, `standings.ts`,
  `sticks.ts`, `exchange.ts` (the Illustrated's counter values)
- the house-rule options of the start screen (`options.ts`)

In a Singapore game CSS hides the Goulash bar and the fishing note
(`html[data-catalogue="false"]`); while Singapore is picked the start screen
leaves out All hands (`html[data-pick-catalogue="false"]`). All hands is shown in a Singapore game,
with its own list (the paragraph after Singapore Hints below), and so are the Hints button,
the panel and the hint sheet, with Singapore's own content. The table sends
no Western wait checker or fishing marks for it (the waits panel is every
style's), and the result screen
shows the hand's tai instead of the Western points (`singaporeFace` in
`result-singapore.ts`: the tai and a share at a glance, each tai element as a
chip with the tile it names, how the win was paid and who deals next; the
cap, who paid for all, the full payout sentences with their rules and the
bites, sets and kongs paid during the hand behind "Tai and payments"; those
payments stand in a drawn hand too and show at a glance there; review board
`/?state=sgresult`). During the hand each instant payment is
celebrated, because instant payments are what make the style (owner,
2026-11-25): `instant-notice.ts` reads the ledger entries an answer added
(one notice per event; a seat that has already paid towards one starts the
next, so Kong on Kong is two), `celebrate.ts` shows them and `chip-flight.ts`
pays them. Yours gets a gold banner on your own quarter, just above your hand
(headed "You"; "BITE!", "SET!" or "KONG!", the tiles that made it, the money
counting up, who paid), a burst of sparks and chips,
a warm glow and the `bite` fanfare; another seat's gets a smaller bubble over
their seat (headed with their name, a tail pointing at their edge of the table, and what you paid towards it) and `biteOther`. Either way each
payer's share flies as chips from their seat to a small pile at the
receiver's, which fades into the score (not with Table animations › Skip or
reduced motion). An animal, or a flower of the seat's own number, set out
drops into the lane with a bounce and gets a word ("Cat!", "Own flower!") and
the `bonus` sparkle; one that completes a bite is celebrated with the bite.
None of it plays on an undo or a resumed hand. Review boards `/?state=sgbite`
(your draw completes a bite) and `/?state=sgkong`. Scores
start at 200 units a seat (S-104: two 50s, five 10s, six 5s and twenty 1s), not the Western 16,000;
the engine and saved games hold only the units won or lost, and `startingPoints` in `sticks.ts` adds the 200. The walls are 19, 18, 19 and 18 stacks from
the dealer (S-013, `wallStacksFor` in `layout.ts`), 148 tiles. East throws three dice
for the break, counted round from the dealer as in the Western game, and the
wall breaks between two stacks with nothing lifted (S-014, `breakStyle`): the
total's stacks from the wall's right end are the dead-wall end, where the
replacements come from; animals lie
after the flowers and seasons (`bonusTiles` in `tile-order.ts`).

`stats.ts` sends the style with each game, hand and finish
(docs/ANALYTICS.md).

## The Riichi table

Riichi is the third style (`riichi`, an **alpha**: its start card carries an
"Alpha" badge, like Singapore's did; the engine is docs/ENGINE.md, the rules
are `rules/riichi/RULES.md` in tslays/int-maj-rules). It plays against bots and
in rooms. Its Learn & practice has the beginner course (six lessons), the
advanced course (eight) and seven drills (`practice-riichi.ts`,
`practice-riichi-words.ts`; Winning tile, Has it a yaku?, Count the hand, Pay
the win, Furiten or not?, Safe tile, Name the yaku), graded by the engine
under the Casual rules: docs/LEARNING.md.

- **Settings, Rules** (`riichi-rules.ts`, `riichi-panel.ts`, `#rules-riichi`):
  three presets, **Casual** (the default), **Tournament** and **Custom**. Custom
  starts from Casual or Tournament and shows ten switches in three groups:
  Table (game length, scoring table), Hands (red fives, open tanyao, kiriage
  mangan, double yakuman) and Events (several rons, abortive draws, nagashi
  mangan, ending early). Kept on the device and sent as `styleOptions` with
  each new game and room; the game keeps them for all its hands, so a change
  shows from the next new game. `test/app/riichi-rules.test.ts` checks the
  app's copy of the choices and the two presets against the engine's.
- **Nothing over the top of the table.** The honba and the riichi sticks on
  the table are two counters, each a point stick and "×N": a 100 stick for the
  honba and a 1,000 stick for the riichi sticks, always the white classic
  sticks (the coloured set's dark blue could not be read at that size), always
  shown and dimmed at none, on a small plate under the menu, apart from the
  console so that its middle keeps only the round and the wall count at a size
  a landscape phone can read (`counter-hud.ts`, the plate `#riichi-counters`). There is
  no separate tally over the table (the owner did not want one); who is in riichi is the stick lying in that seat's
  slot, with a soft glow that stays lit (`board-sticks.ts`); your furiten is a
  small red tag at the left end of your hand (`riichi-furiten.ts`, facts in
  `riichi-facts.ts`, read from the view's `styleTable` and `pot`). The dora
  indicators are turned up on the dead wall (below).
- **The riichi moments** (`riichi-moments.ts` reads them from the answers,
  `riichi-show.ts` draws them, the sounds are in `sound.ts`; test:
  `test/app/riichi-moments.test.ts`). Your hand is ready and riichi is on offer:
  the `tenpai` chime and the Riichi button breathes gold. You tap Riichi: the
  `riichiArm` charge while you pick the tile (the arrows mark the tiles; there
  is no glow round the screen). The declaring tile lands sideways, then the
  `riichiCall` (one soft taiko hit and two bells) and a small red bubble over
  your seat with RIICHI! (DOUBLE RIICHI! for a first-go-round declaration);
  a bot's is `riichiOther` and the same bubble over its seat. A moment later
  the stick arcs into its slot (`riichiLand` ring over the clack), which is
  what shows you are in riichi (owner, 2026-12-05: the red band, the flush and
  the red edge were too much). **A kan** (any kind: concealed, claimed or added
  to a pung; `newKans`) is a gold bubble ("KAN!") over its maker with the
  `kan` cue (a low knock and two soft bells, from its side), and as the new
  dora indicator turns up on the dead wall the `doraTurn` chime, a ring of
  light on that wall tile (`board-wall.ts` `indicatorGlow`) and a small card
  with the tile ("New dora") beside it, so every seat notices both; quieter
  than the old riichi effect. Tsumo or Ron (yours: `riichiWin`, two hits and the
  win fanfare, in a gold band; another seat's in a gold bubble, with `lose`).
  Reduced motion keeps the words and drops the bursts and the flush. It is shown only for play as it happens, never for a resumed or
  replayed hand.
- **The dead wall** (`board-wall.ts`, geometry in `layout.ts` `deadWall`,
  `riichiDrop`; `test/app/riichi-wall.test.ts`): the last 14 tiles of the wall,
  seven stacks running from the break, always set apart from the live wall by
  the reserve's gap (whatever the Settings choice for the wall's end: Riichi
  never dims it), and the wall shows no loose pair. The first two stacks from
  the break hold the four replacement tiles, the third shows the first dora
  indicator face up on top of its ura indicator, and each kan dora turns the
  top tile of the next stack. Once the break is open (the first live stack is
  dealt) the first replacement tile, the top of the end stack, is set down on
  the table beside the wall, so it stands single-high (the traditional
  staircase). Both moves animate: the tile lifts, slides over and sets down;
  an indicator flips end over end. Each quad lets the live wall give up its
  last tile to the dead wall, so the gap moves one tile along.
- **The riichi stick and the sideways tile** (`board-sticks.ts`, `layout.ts`
  `STICK_SLOT`, `discardPlace`; `test/app/layout.test.ts`): the Riichi console
  is painted with a recessed slot along each seat's edge, and a seat that is in
  riichi has its 1,000 stick lying in its slot (always the classic ivory stick with one red dot, whichever look the table pays with: the blue one could not be told from the dark slot). It comes in
  from the seat's hand over the table once the declaring discard has stood,
  lands with a clack and a bounce, and a ring of light spreads across the
  console. The declaring tile lies a quarter turn in its row (as it does on a
  real table): the tiles after it in that row move on by `SIDEWAYS_EXTRA`, the
  latest-discard plate follows it, and in the centre pile it is thrown a
  quarter turn off (`PondThrow.sideways`). Which discard it is comes from
  `sidewaysAt` in `riichi-facts.ts`: the last one while the declaration has not
  stood, the engine's index after. The old red plate is gone. In the centre
  pile the console is put away, so no stick shows there.
- **Called sets lie by their shape** (`meld-shape.ts`, `meld-dom.ts`, `layout.ts`
  `MeldShape`; the `StyleUi.calledMelds` flag, so only Riichi): the called tile
  lies sideways at the left, in the middle or at the right of the set to say
  whom it came from (the player on your left, across, on your right); a chi
  always comes from the left; a called kan has four tiles, the sideways one
  second when it came from across; an added kan stacks its fourth tile beside
  the pon's sideways tile; a closed kan has its two end tiles face down. The
  engine records it on the set (`MeldState.from`, `called`, `added`, Riichi
  only, set in the style's `onClaimed` and `onKong`), and one function lays
  every place that shows sets: the 3D lanes, the claims sheet, the result card
  (the closed hand first, then the sets, all one tile size) and the drills. A
  sideways tile keeps the row's near edge; an added kan's pair is deeper than a
  tile is long, so rows make room for it and, against the rail, its tiles stay
  small enough to clear the seat's standing hand. Review board
  `/?state=ricalls` shows every kind of call on all four seats.
- **After riichi nothing needs pressing** (`riichi-lock.ts`): the drawn tile is
  thrown for you after a beat unless a win (Tsumo, Ron) or a concealed kong is
  on offer; then "Throw drawn tile" is the button to decline with. Lessons keep
  their own pace.
- **Declaring riichi:** the **Riichi** button (with the tiles that may be
  thrown), then the tile to throw; the button then reads "Tap the tile to
  throw" and a second tap takes it back. Keys: Riichi, ↓ to the hand, ← → and
  Enter. In riichi your hand is locked: the one throw is the drawn tile ("Throw
  drawn tile"), or Tsumo. **Nine terminals** (the abort) and **Show hand** or
  **Don't show** (a ready hand at an exhausted wall) are buttons too. A win
  says **Tsumo** from your own draw and **Ron** on a discard, never "Mah Jong".
- **Riichi discards** cannot lie sideways in the fixed six-per-row ponds, so a
  red plate lies under the tile a seat declared riichi with
  (`Board.markRiichi`).
- **Red fives** (`b0`, `c0`, `o0`) have no art of their own: the plain five is
  drawn with a red tint (`tiles.ts` on the table, `.chip-red` on chips), and a
  red five sorts just before the plain five (`tile-order.ts`).
- **Counters (tenbou):** marked with dots, as the real sticks are, and never
  with a number (`tenbou.ts` holds the patterns, `tenbou-dom.ts` draws the flat
  sticks, `board-sticks.ts` the 3D one; `test/app/riichi-ui.test.ts`). Settings,
  Table, **Point sticks** picks the look (`tenbou-look.ts`, a device preference;
  *Coloured* is the default): *Classic* is the ivory set, 100 (eight black dots, two columns of four),
  1,000 (one red dot), 5,000 (five red dots, two-one-two) and 10,000 (seven red
  dots, a larger one in the middle, between two large dark dots at the ends),
  with no 500 (a payment of 500 is five 100s). *Coloured* is the club set: red
  10,000, yellow 5,000 (orange dots), blue 1,000, a green 500 and the white
  classic stick for the 100, the others with white dots. The look changes which
  sticks exist (`TENBOU_CLASSIC`, `TENBOU_COLOURED`, `counterSet(style, look)` in
  `sticks.ts`) and how they look thrown across the result card and under each
  payment (the stick in the console slot and the counters are always classic). A payment is a picture; the scores come from the
  engine's running score (`view.scores`) plus the ledger and the riichi deposits
  (`scores()` in `shared.ts`, `handTotals` in `kernel/game/pot.ts`).
- **Riichi, Skip and the arrows:** when riichi is on offer the bar has the
  Riichi button and a grey Skip beside it (Dama: not this time; both go and you
  throw as usual). Once Riichi is chosen no button is shown at all while the tile
  is picked: the gold edge says so, the arrows stay on the tiles that can
  declare, and Escape, or a tap on a tile that cannot declare, takes riichi back
  and the buttons return. While gold arrows mark tiles in the hand, the choice
  buttons stand above them (`html.has-marks`), so no button hides an arrow.
- **The result card** (`result-riichi.ts`): the points the winner took as the
  figure, han and fu or the limit under it, a chip for each yaku, dora, red
  five and ura dora, who paid whom, the dora and ura indicators and every
  winner's score behind the sheet. A double ron shows both hands; a drawn hand
  shows the ready hands that were shown; the end of a game shows the
  standings with uma and oka (`details.final`).
- **Review boards** `/?state=ritable|riichi|rilocked|riclaim|riron|ritsumo|rifuriten|riresult|ridouble|ridraw|ricalls`.
  The smoke run plays them (`BOARD_CHECKS` in `scripts/smoke.ts`), and a Riichi
  game (`play-riichi-game`) covers the start card, Settings and the table.
- **Hints** (`hints-targets.ts`, words in `yaku-words.ts`): the panel is
  headed "Yaku in reach" and each row is a line of play named by its yaku
  (Riichi for a closed hand, a value pung for an open one, Tanyao, Honitsu,
  Chiitoitsu...), with the han it is sure of now ("3 han", "Yakuman"), how
  far it is and the chance band; the sheet says what it is worth, how the
  line is counted, the tiles that bring it nearer and links to its entry in
  All hands (`src/core/styles/riichi/hints.ts`).
- **All hands** (`handbook-riichi.ts`): every yaku and yakuman with its
  Japanese and English names, its han (the value in the corner; "Open: 1
  han" or "Closed hand only" at the foot), a line and example tiles, and a
  *Not a yaku* group (dora, red fives, ura dora, nagashi mangan). Filters:
  the han and whether an open hand may score it. It shows the rules of the
  game on the table (open tanyao, double yakuman forms and the rest follow
  the preset). The start screen's All hands stays Western's alone.
- **The waits panel** works as in the other styles: the han and fu (or the
  limit) a wait wins, by ron and by tsumo, "No yaku" and furiten noted
  (`src/core/styles/riichi/ready.ts`).

## The table service

The table never holds a `GameState`. It calls `routeApi` (`src/table/api.ts`)
in the page through `src/table/local.ts`, and every answer is built from
`viewFor(state, seat)`: your own hand, the public melds, discards and bonus
tiles of the other seats, and their hand counts only.

**Who is East.** You always sit at the bottom of the table, but a new game does
not deal to you: the four seats throw two dice each and the highest total is
East (*Illustrated* p. 18, R-026), the throw seeded by the game's seed so a
reload or a replay gets the same East. Your wind follows from where East sits
(West sits opposite East, South to its right). When a bot is East it discards
first, and the table runs the bots up to your move. A saved game or problem
report records the first dealer, and `dealtByDice` so a replay from the seed
throws the same dice; a save from before the dice has neither and was dealt
to East.

**The opening of a hand** (`app/src/ceremony.ts`, `opening.ts`) shows what the
book does before play, quickly: on a new game the four seats throw two dice in
turn and the highest total is East (a tie is thrown again; the table sends every
throw in `seatSelection`); then East throws two dice for the wall to break
(*Illustrated* p. 18-19, rules 5-6; `breakFor` in `layout.ts`, which also gives
the two dice), the break stack lifts, and the tiles are dealt in rounds of four.
Every later hand repeats the last two steps. It follows the Pace setting (the dice's tumbling and their sound too): about two seconds a hand at Faster, three at Normal and four at Slower (`OPENING_SPEED` in `opening.ts`),
and a tap, Escape or Enter skips what is left; the hand it ends on is always the
engine's. **Settings, Table animations: Show / Skip** turns all of it off for
players who want to go straight to play (kept on the device), and the counter
sticks thrown over the result card with it; a resumed game and
the review boards never show it. `?seed=<text>` pins the first game's seed, for
tests and bug reports. Presentation only: the engine's draws do not depend on it.

| Route | Body / query | Returns |
| --- | --- | --- |
| `GET /api/state` | `game=<id>` | the view, legal actions, wall count, per-seat table, ledger, wait panel, result and `scoresBefore` |
| `GET /api/closest` | `game=<id>` | the catalogue hands your tiles are nearest to (`closestHands`), at most three; `limit=<n>` raises that to at most 100 |
| `GET /api/hand` | `pattern=<id>` | one catalogue hand's conditions: composition, concealed-only, self-drawn, concealed and open value, its example, book headings and the page in each book (`handDetail`) |
| `GET /api/hands` | - | the whole catalogue for the index: every hand as above, and the book's headings with their hands in book order (`handIndex`) |
| `GET /api/practice` | `seed=<s>&kind=name\|wait\|aim&set=<hand set>&focus=<ids>` | one practice question (`src/table/practice.ts`): fourteen tiles of a hand (its example, often with the suits swapped) and four hand names; or thirteen of them and four tiles; or thirteen dealt tiles and four hands to aim for. Gives the one right choice, the hand and its grouping, any other hands the tiles make, every winning tile, and for `aim` how the hint panel rates each choice. Built and graded by `checkHand` and `closestHands`; `focus` hands (ones the player missed) are asked about half the time. With `style=singapore`: `kind=tai\|wait\|pay&minTai=1\|2&limit=5\|10&focus=<themes>` (`src/table/practice-singapore.ts`): a generated hand with its seat and round winds, bonus tiles, melds and how it is won, four choices and the one right one, graded by `scoreWin` and the settlement's `winEntries` under those house rules; the engine's tai breakdown, every winning tile and the tiles that only complete the shape, or every payment; and `underDefaults`, what the club rules would give where it differs |
| `GET /api/scenario` | `state=<name>` | one fixed review board and its events |
| `POST /api/new` | `{ "seed": "..." }` | a new game and its first state |
| `GET /api/course` | `style=western` or `singapore` | the style's course: its lessons in order and its advanced lessons (`src/table/course.ts`); 404 for a style with none yet |
| `POST /api/course/start` | `{ "style": "western", "lesson": 0, "track"?: "advanced" }` | that lesson dealt (a stacked deal, you at East) with `course`, the step in hand; every answer about its game carries `course`, `/api/move` takes only the move the step asks for (or a draw, or the Pass of a window it has no use for), `/api/step` waits while a Next or a set shown is in hand and plays the others at Easy (and their scripted throws), and undo, retry and next refuse |
| `POST /api/course/next` | `{ "game": "..." }` | the coach's Next, or any tap while a set is shown |
| `POST /api/move` | `{ "game": "...", "action": {...} }` | the new state plus `events` as text lines |
| `POST /api/step` | `{ "game": "...", "level"?: "easy" \| "medium" \| "hard" }` | the next single bot decision at that level (hard when absent; the app always sends one), or `{ "done": true }` |
| `POST /api/undo` | `{ "game": "..." }` | the state before your previous decision in this hand |
| `POST /api/retry` | `{ "game": "..." }` | the current hand dealt again: same wall and tiles, scores from before it kept |
| `POST /api/next` | `{ "game": "..." }` | the next hand after a finished one |

An illegal move answers 400 with the reducer's own wording and changes
nothing. `test/table/api.test.ts` walks live payloads and asserts every opponent
tile appears only under a public path.

## Offline, saving and installing

The app is a static site: no server, no account, three bots on the device.

```sh
npm run build      # writes dist/ (about 250 files, no dependencies)
npm run preview    # serves dist/ on http://127.0.0.1:8091/ like a web host
npm run preview -- --lan   # also reachable from a phone on the same Wi-Fi
```

`scripts/build.ts` follows the imports of `src/table/local.ts` and turns each
TypeScript file into plain JavaScript with Node's own type stripper, so the
browser runs the same engine, bots and API routes as the tests. It strips the
3D table's modules the same way and copies its library and the tile faces
beside them.

- **Preloading.** The page lists every module it loads, app, engine and
  Three.js, as a `<link rel="modulepreload">` right after its import map
  (`modulePreloads` in the build, which follows the static imports from the
  page's own scripts). Without them a first visit learns of each module only
  once the one importing it has arrived, a round trip per level of imports;
  with them the browser asks for all of them at once. A module the page
  imports that the build did not write stops the build.
- **Load timing.** `window.mahjong.timing()` in the console (and the
  `int-maj:faces` and `int-maj:first-frame` entries in the browser's
  performance timeline) says when the table was first drawn and how long
  the 46 tile faces took to fetch, decode and paint into their textures.
  `npm run smoke` prints it for a cold load. It is there to decide whether
  the faces are worth packing into one texture atlas at build time.

- **Saving.** After every move the game is written to `localStorage` as its
  seed, its decisions and a checkpoint at the start of the current hand. A
  reload, a closed tab or iOS evicting the page resumes the same hand;
  resuming replays only the current hand. If a new version can no longer
  replay that hand (the engine or the bots changed), the hand starts again
  from its checkpoint, the scores of the finished hands are kept, and a
  toast says so.
- **Screen guard.** Turn an iPhone sideways too soon after the home-screen
  app opens and iOS can keep the portrait status-bar band: the page sits under a
  dark strip, not full screen, and no event says so. `app/src/screen-guard.ts`
  measures instead, after every rotate, resize or resume, at ten moments over
  the next six seconds, and every two seconds in between: the body must sit at
  the window's corner and be the window's size, a home-screen iPhone held
  sideways must have a window as tall as the display's short side, and the page
  must be neither scrolled nor panned. On a mismatch it tries, one per look,
  a re-fit, a forced layout, then a brief change of the viewport meta (at most
  three times); if the last look is still wrong and the start screen is open
  it reloads once (never twice in a minute; the game resumes from its save). The
  keyboard, a pinch zoom and the `?phone` frame are left alone. The judgement is
  pure and tested in `test/app/screen-guard.test.ts`.

- **Offline.** A generated service worker pre-caches every file under a cache
  named after the build's content hash. Once opened, the app starts in
  airplane mode; a new deploy replaces the cache and reloads the page once,
  which resumes the saved hand.
- **Version label.** The menu shows `<stage> · <id>` small under the
  buttons: `alpha.3 · <id>` on the tester site, `dev · <id>` everywhere else.
  A release build takes its version from its tag (`v0.1.0-alpha.3` gives
  `0.1.0-alpha.3`), so nothing is bumped by hand; other builds take
  `package.json`'s `0.1.0-dev`. The id is the short commit (`GITHUB_SHA`, as
  in CI) or else the content hash. `src/build-info.js` exports `BUILD`
  (`version`, `stage`, `id`) and `BUILD_LABEL`; import it to put the build in
  a problem report. Unbuilt, the label reads `dev · local`.
- **Settings and house rules.** The menu's Settings button opens a sheet with
  five tabs. Game, Table, Style and Rules hold only settings, and each ends the
  same way: a quiet reset for that tab alone (Reset game settings, Reset table
  settings, Reset style, Reset rules), disabled while the tab already
  shows its defaults; it does not ask, as it loses little. More lists, as
  rows, everything that is not a setting: How to play, Report a problem,
  Support int-maj, Install app (when the device can) and Licence and notices
  (their sheets open on top of it), then Reset all settings. The way out sits
  in the header beside the close: Main menu at your own table, Room in an
  online one, nothing over the start screen. There is no footer. Reset all settings asks first, then puts every
  stored preference (level, pace, hint style, Singapore hand names, animations, sound, tile numbers, large discards, discard layout,
  Sort, the look) and the house rules back to their defaults. New game is on the start screen, which asks
  "Start over?" when a game is in progress. It reopens on the last
  tab used while the page is open, and keeps one height so a tab never jumps. The Bot level is a device preference too (`int-maj.level`, `app/src/level.ts`, Medium by default): it is sent as `level` with every `/api/step`, so it takes effect with the bots' next move; the decision is recorded as a step, so undo, Play again and a saved game never depend on it. Pace is a device preference (`int-maj.pace`, `app/src/pace.ts`): `pace.scale(ms)` multiplies every bot beat, call-out hold, tile animation and animation-timed sound delay (Normal 1, Slower 1.5, Faster 0.6); ambient and camera animations stay fixed, and the engine never sees it. A house rule is a preference kept on the device
  (`int-maj:house-rules`); `houseRules()` in `options.ts` is sent with every
  `/api/new` and `/api/next`, and the table fixes a hand's rules at its deal
  (`GameState.excludedHands`), so a change made mid-hand shows "Changes start
  next hand" at the top of the Rules tab and an amber light on the tab until then.
  The Rules tab shows one style's house rules (`rulesStyle()` in `options.ts`):
  the style of the game on the table, or over the start screen the style
  picked there. A line above each setting tab says whose it is
  (`scopeLine()`): Rules is that style's only ("Only for Western mahjong.
  Each mahjong has its own rules and options."), the others are "The same for every
  mahjong you play."; neither lists the other styles, so it scales as styles
  are added, and neither says "style", which the Style tab uses for the look.
  More has none. Singapore's are the minimum tai (H-1: 1, 2 or 3), the tai limit
  (H-2: 5 or 10) and the instant-payment scale (H-3: standard or half),
  defaults from the club booklet v1.4 (1, 5, standard). They are kept on
  the device (`int-maj:sg-house-rules`, `app/src/sg-rules.ts`) and sent as
  `styleOptions` with a Singapore `/api/new`, and in a room by the phone that
  starts the game (with its Western house rules, in the `configure` before
  `start`); `Style.checkOptions` refuses a value Singapore does not offer (it ignores the retired `stack` option).
  A Singapore game keeps them for all its hands and its saved game
  (`SessionSnapshot.styleOptions`), so a change shows "Changes start with the
  next new game" while a Singapore game dealt with others is on the table.
  The scores add the style's fixed starting stack (`startingPoints(style)`: 200 u in
  Singapore, S-104, not a house rule); the other Singapore house rules (H-4 to H-9)
  stay at their defaults for now.
  Every payload carries the rules in force (`houseRules`), `/api/house-rules`
  names the hands each hand set leaves out and counts the hands it keeps (as
  the hand index counts them), and a problem report carries the rules so it
    replays. The app plays the Companion over the Illustrated (owner ruling
  2026-12-02), so there is no switch between the books. The Rules tab has our
  one house rule, which hands are in play: a filter of three steps that each
  leave out more (Companion, Pictured, and our own Rare, which drops the easy
  mixed-suit hands, `docs/BALANCE.md`); the note under it names only what the
  chosen step adds. Under "Optional rules" are the rules the books print as
  options, each a switch, off by default, each with its book page in the small
  text: "No half-limit hands in a Goulash" (C p. 55), "No Goulash after a drawn
  hand" (C p. 62), "No same special hand twice in a row" (C p. 62), "East once
  per player" (C p. 55) and "No one-suit double when fishing" (C p. 55). Each
  rides in `excludedHands` as a `rule:` token (`hands.ts`: `GOULASH_NO_HALF_LIMIT`
  and its four siblings), is a boolean of `HouseRules` (`src/table/session.ts`)
  and is saved on the device with the other rules (`RULES_VERSION`; a save
  that lacks a switch leaves it off). The special-hand bar is per seat:
  `exclusionsOf(state, seat)` adds the pattern in `state.lastSpecialWin`
  for the seat that won with it, so the view, the hints and the bots see it
  and no other seat does. The three hands only the Illustrated
  prints (Buried Treasure, All Kong, Mixed Pung) are not played. A
  seat that has shown the fish carries a small fish beside its wind on the
  middle console (`drawFish` in `stage.ts`). A Goulash hand carries GOULASH on an amber
  ribbon on the console, dark letters unlike any score; under the half-limit bar the round badge also
  carries the struck-out 500 mark, and as such a Goulash is dealt a short
  "No half-limit hands" banner holds a moment and shrinks into the word
  (`goulash-flash.ts`). When your own tiles make a hand only the bar keeps
  from winning, the view says so (`barredWin`, `barredWinOf` in `hands.ts`):
  a struck "Mah Jong" button explains instead of winning, and the result
  names the hand if the deal ends while you held it. For the hand set and the optional
  rules, see `rules/RULES.md` Part III §5. Hand values are the Companion's in every set. The hand
  sheet, the hints and the result card name both books' pages
  (`pages.ts`), and the payment explanations keep their Illustrated page
  citations (owner ruling 2026-12-02).
- **Style.** Settings › Style changes only the look, never the game. Six
  curated swatch rows each make a device preference (`app/src/appearance.ts`):
  the felt (`int-maj.felt`), the tile backs (`int-maj.tile-back`), the tile
  faces (`int-maj.tile-faces`: Riichi, the default; Riichi Dark, light ink for
  a dark front; Classic Chinese, Cangjie6's traditional set), the fronts
  (`int-maj.tile-front`), the room's rail, floor and page background
  (`int-maj.room`), and the buttons' accent colours (`int-maj.accent`). Each
  front has a `ground`, light or dark, and only the fronts that suit the
  faces' ink are offered (`frontsFor`); choosing faces that need the other
  ground moves the front to the first that suits, and a stored mismatch is
  mended at load. The riichi sets have no flowers or seasons of their own, so
  theirs are Cangjie6's, recoloured to the set's inks
  (`scripts/art/cangjie-faces.py`). The themes Modern (riichi on ivory, the
  defaults), Midnight (Riichi Dark on an obsidian front: the dark theme),
  Sakura and Casino (both Classic Chinese) set all six at once; any single
  change afterwards reads as Custom.
  **Reset style**, at the foot of the tab, puts the look alone back to Modern
  and leaves every other setting (it rests, disabled, while the look is
  Modern); Reset all settings, under More, resets the look along with the rest.
  `appearance-apply.ts` paints them: the felt canvas, rail, floor and bounce
  light through `setTableLook` in `stage.ts`, every tile through the shared
  materials (`setTileLook` in `tiles.ts`), and the CSS tokens `--tile-back`,
  `--tile-front`, `--page-bg`, `--rail`, `--felt-1..3`, `--gold-*`, `--blue-*`,
  `--silver-*` and `--face-frame` (the white dragon chip's frame), which the
  2D chips, buttons and the tab's preview read.
- **Report a problem.** The Report a problem row in Settings › More opens a sheet of that title with an optional one-line note and a
  Send button (accessible name "Send report"; the keyboard's return key sends
  too). `app/src/report.ts` posts the text to `api/report` on its own site,
  and the Worker in front of the static files (`src/worker/`, the only server
  code) files it as an issue labelled `report` in this repository, titled
  with the note and the build; the sheet answers "Sent as report #N". The
  issue holds the text in a code block, so save that block as `report.txt` to
  replay it. `npm run replay` prints the developers' game log
  (`src/table/game-log.ts`, with `game-log-riichi.ts`): every decision
  numbered (`#412`), the tester's marked `(you)`, a header at each deal and
  each hand's settlement, a win passed up, an added kong's rob window, and
  for Riichi each seat's waits and furiten as they change, who could or could
  not ron each discard and why (furiten, no yaku), rinshan and kan dora, and
  the yaku, han, fu, dora, ura, red fives, honba and deposits of each win.
  The report's own header says where the hand stands when it was sent: the
  wall, the tester's options, and for Riichi the round, honba, deposits, dora,
  who is in riichi and the tester's waits and furiten. A game too long for an issue (about nine hands) has its replay
  block gzipped and base64-encoded by the Worker (`src/worker/pack.ts`);
  `npm run replay` unpacks it. The endpoint takes only a same-origin post of
  one well-formed report of at most 300 000 characters, five a minute per
  address, and needs the Worker secret `REPORT_GITHUB_TOKEN`
  (`docs/WORKFLOW.md`, "Problem reports"). The sheet may carry up to
  three photos (`MAX_PHOTOS`, `app/src/photo.ts`). Each is drawn at most 1024
  pixels on its longer side and re-encoded as a JPEG, which drops its location
  and camera details. The Worker checks that each is a JPEG of at most 1 MB
  (`src/worker/photo.ts`), checks all of them before it keeps any, keeps each
  in the private R2 bucket `int-maj` under its own random key (`REPORT_PHOTOS`),
  and the issue names only those keys, in order. The photos are sent in the
  same post as the report, as a `photos` list; if one cannot be stored, the
  ones already stored are removed and nothing is filed. When GitHub cannot
  take the report (no token, a revoked one, an outage), the Worker keeps it
  with its photos and files it later (`docs/WORKFLOW.md`, "Problem reports"),
  and the sheet says it was sent. The share fallback sends the text only. When
  the post fails (offline, or a site that can neither file nor keep it, as
  under `npm run dev`) the sheet says so and offers
  "Share it instead": `navigator.share` (the iOS share sheet) or, where that
  is missing or fails, the clipboard with a toast.

  A phone's keyboard covers the page instead of resizing it, most of it in
  landscape, so the sheet is kept on `window.visualViewport` (the part still
  in sight) and aligned to its top, with the note and Send side by side;
  under 240px of visible height it drops its small print. It also opens over
  the turn-your-phone screen, so a report can be typed in portrait.

  `src/table/report.ts` builds the text (`LocalApi.report`), so `app/` only
  collects the note and delivers. The text:

  ```
  int-maj problem report
  Version: 0.1.0-alpha.3
  Build: <build id>
  User agent: <navigator.userAgent>
  Hand: <n> (<phase>)
  Screen: <this device's game | online room <code>, your seat <S> hand <n> (<phase>) <wind> round dealer <S> | Practice, <style>, drill <kind> | review board <state>>[, open: <panels>][ - the replay below is this device's own game, not this screen]
  Table: <wind> round, dealer <S>, you sit at seat E with the <wind> wind
  Scores: E <+n> (you), S <n>, W <n>, N <n> (<points | units; every stack started at 200>, since the start of the game)
  Hands: <none finished yet | <hand> dealer <S>: <seat won self-drawn|on <S>, <pattern> (<score>) | drawn>; ... the latest eight>
  Goulash: <no (this hand is not a Goulash) | yes, half-limit hands barred|allowed in this hand>
  House rules: hand set <set>, half-limit hands in a Goulash <barred|allowed>, Goulash after a drawn hand <barred|allowed>, same special hand twice in a row <barred|allowed>, East once per player <on|off>, one-suit double when fishing <barred|allowed>
  Decisions: <all steps> (yours: <human steps>)
  Integrity: dealt on build <id> (<this build|an earlier build>) | unknown, hands restarted after an update <n>, undos <n>, retries <n>
  Settings: bot level <easy|medium|hard>, pace <slower|normal|faster>, hint style <likeliest|mixed|discovery> (Western) or hand names <english|pinyin|characters> (Singapore), animations <on|off>, sound <on|off>, large discards <on|off>, tile numbers <on|off>, discards <rows|pile>, hints <on|off>, tips <on|off>, sort <on|off>, look <theme | felt <id>, backs <id>, fronts <id>, room <id>, buttons <id>>
  Pinned hands: <none | the pinned hands, at most three>      (Western; Singapore prints the Hints line below instead)
  Hints: <off | on, showing nothing | on, showing <target> (<n> tai, <n> away), ...>      (Singapore)
  Rules chosen: hand set <set>, half-limit hands in a Goulash <barred|allowed>, Goulash after a drawn hand <barred|allowed>, same special hand twice in a row <barred|allowed>, East once per player <on|off>, one-suit double when fishing <barred|allowed> (<in force in this hand|change starts next hand>)
  Device: screen <w>x<h> at <ratio>x, <portrait|landscape>, <installed app|browser tab>, language <tag>
  Errors: <none | the latest five the page caught, " | " between them>
  Note: <one line, 280 characters at most, or (none)>

  -----BEGIN REPLAY-----
  {"format":"int-maj-report/1","seed":...,"dealer":"E","steps":[...],"humanSteps":[...]}
  -----END REPLAY-----
  ```

  A game in another style than Western swaps the Goulash and House rules
  lines for `Style: Singapore` and `House rules: scale standard, ...,
  earlyDeclaration hidden` (every Singapore house rule in force, H-1 to H-9,
  by its `SingaporeOptions` key), and its Rules chosen line is that style's
  Settings › Rules panel (`minTai 1, limit 5, scale standard (in force in this
  game | starts with the next new game)`). Its replay block adds `"style":"singapore"` and, when the game
  was dealt with house rules other than the defaults, `"styleOptions"`; a
  block without `style` is Western, so every older report still replays. The
  issue title then reads `Report: <note> [Singapore <version> <build>]`.

  The lines between Hand and Decisions say where the report was sent from and
  where the table stands, so a report about the deal, the winds or the score
  reads without a replay. The tester always sits at seat E (the bottom of the
  screen); the dice decide that seat's wind, which the Table line names. The
  Hands line comes from the game's events: a game restored from storage holds
  its current hand's only, so the line then starts there. Integrity says
  whether the step log is the game as played: the build it was dealt on
  (`createLocalApi(storage, { build })`, kept in the save as `history`), and
  how often undo, retry or an update (a hand restarted on resume) rewrote it.
  Device and Errors come from the page (`app/src/diagnostics.ts` keeps the
  latest uncaught errors, unhandled rejections and refused table requests in
  memory only). Sent from an online room or Practice with no game on the
  device, the report still goes: `Hand: none (no game on this device)`, and an
  empty replay block marked `"noGame":true`.

  The JSON is the seed, the first dealer and every decision in order, bots
  included, as `ReplayStep`s (public actions: discards, claims, wins). It
  carries no `GameState`, checkpoint or tile lists; the seed deals the wall, so
  replay rebuilds the hands, which is all a replayable report must hold.
  `npm run replay -- report.txt` replays a pasted report (`replayReport` in
  code) to the same state.
- **Install.** Safari > Share > Add to Home Screen (Android: browser menu >
  Add to Home screen) gives a full-screen app with its own icon
  (`app/assets/icons/`). Service workers need https, so install from the
  deployed site, not from a `--lan` address.
- **Install guide.** On a phone or tablet the game is meant to be played full
  screen, so their browsers (iPhone, iPad, Android) get a "Play full screen"
  card on the start screen (`app/src/install.ts`). It is dashed,
  as a passing step, says it goes away once you play from the Home Screen,
  and cannot be dismissed. The first time the start screen shows on such a
  device, the install sheet opens over it by itself, once (`int-maj.install-asked`
  in `localStorage`), with an extra I'll do that later button; most players tap
  straight into a game, and in the browser the table looks small. Its Show me
  how and Install app in Settings › More open the same sheet without that button.
  After the first finished hand against the bots it opens once more, before the
  next deal (`int-maj.install-asked-again`). The sheet says how much more room
  full screen gives on this screen (measured, shown from 10%), points an iPhone
  or iPad at Safari's bar (down on an upright iPhone, up otherwise; a guess, as
  a page cannot see where the bar is), and inside another app's browser offers
  Open in Safari/Chrome (`x-safari-https:` / an Android intent link) and Copy
  link. Its steps: Share steps on iOS, a one-tap Install button on
  Android once the browser offers it (`beforeinstallprompt`) and the menu
  steps until then, and "open in Safari/Chrome" inside another app's browser.
  A computer, with the browser's own full screen and room enough, gets no
  card; an installed copy sees none of it. "Turn your phone sideways" only asks to
  turn (and, after a moment, how to switch off the orientation lock).
- **Loading screen.** Until `main.ts` has booted, the page shows one bobbing
  tile on the page colour (`html.booting`, set in the page head, lifted when
  boot ends or after ten seconds), so the turn-your-phone screen never
  flashes up before the start screen.

## Deploying

The app is live at **https://int.mah-jong.workers.dev** (Cloudflare
Workers static assets; `wrangler.jsonc` names the folder and the account).

**Automatically:** every push to `main` whose tests and build pass is
published by the `Deploy to Cloudflare` job in `.github/workflows/test.yml`.
It needs the repository secret `CLOUDFLARE_API_TOKEN` (a Cloudflare API token
from the "Edit Cloudflare Workers" template); without it the job skips with a
notice. So any session - a laptop or a cloud session from a phone - publishes
just by pushing, and installed copies update on their next launch.

The token, its renewal and the rest of the workflow: `docs/WORKFLOW.md`.

**By hand**, from a machine logged in with `npx wrangler login`:

```sh
npm run deploy       # npm test, npm run build, then upload dist/
```

Only `dist/` is uploaded; the rule documents and book pages are not in this
repository at all (they are in the private `tslays/int-maj-rules`), and
`test/table/offline.test.ts` checks that no rule document or page image is
ever shipped.
