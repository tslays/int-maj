/**
 * The guide behind Help: a few tabs of short cards, each with a picture (real
 * tile faces, copies of the game's own buttons, a sketch of the table) and a
 * line or two of text, in place of one long page. Built on first open.
 *
 * Each style has its own guide (`guideTabsFor`), opened for the style in
 * view; a player never reads one style's rules in the other's guide.
 *
 * The tabs come from the style's topic list (`topics.ts`, `docs/LEARNING.md`):
 * the Rules tabs, Basics and Advanced, hold the beginner and then the
 * advanced topics' cards in course order, and Using the app holds the rest.
 * Every card has its id there; a card is defined here once, by that id.
 *
 * The Western guide stays within `rules/RULES.md`: the aim is R-016 and R-019
 * (*Illustrated* p. 5, p. 14, p. 62), the pair R-021 (p. 15), the deal R-101
 * and the engine's next dealer (styles/western/game/settle.ts). The Singapore
 * guide stays within `rules/singapore/RULES.md` at its default house rules,
 * in our own words: the aim S-050, S-051; tai S-060-S-064, S-100, S-101;
 * bonus tiles S-030, S-060, S-061; instant payments S-031-S-033, S-040-S-042;
 * missed discards S-027, S-028; paying for all S-110-S-113; the dead wall
 * S-017; the next dealer S-121, S-130.
 *
 * Layout: every card is as wide as its neighbours and its picture strip is
 * one fixed height (`--guide-picture-h`), so the titles line up; a picture
 * that would not fit a card's width is drawn in rows by hand (`stack`), not
 * left to wrap. Only a card whose picture needs the whole row (the keyboard
 * table; a hand of fourteen tiles, which the Western aim shows) is `wide`. On a
 * phone on its side the cards become one column of identical rows. The guide
 * card pins `text-size-adjust`, or iOS enlarges some of its text and not the
 * rest. A guide for a new style needs no layout work of its own: use the
 * cards, `tiles`, `act`, `ghost`, `row` and `stack`, and `npm run smoke`
 * (`guideLayout`) fails if a card, a picture or a text size comes out unlike
 * its neighbours.
 */

import { tipsReset } from "./tips.ts";
import { gameStyle, type GameStyleEntry } from "./game-style.ts";
import { $, $maybe, faceChip, state } from "./shared.ts";
import { chanceBadge } from "./hints.ts";
import { KEY_NOTES, SHORTCUTS } from "./keymap.ts";
import {
  COURSE_LESSONS,
  courseCards,
  RIICHI_TOPICS,
  SINGAPORE_TOPICS,
  TOPICS,
  WESTERN_TOPICS,
  type RiichiCard,
  type SingaporeCard,
  type StyleTopics,
  type WesternCard,
} from "./topics.ts";
import { goDeeper } from "./books.ts";
import { SINGAPORE_RULES_URL } from "./rule-sheet.ts";

/* --------------------------------------------------------- pictures */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Tile faces in groups: `tiles([["c2","c3","c4"], ["wE","wE"]])`, an optional label under each. */
function tiles(groups: readonly (readonly string[])[], labels: readonly string[] = []): HTMLElement {
  const row = el("div", "guide-tiles");
  groups.forEach((keys, index) => {
    const group = el("span", "guide-group");
    const faces = el("span", "guide-faces");
    for (const key of keys) faces.append(faceChip(key));
    group.append(faces);
    const label = labels[index];
    if (label) group.append(el("small", "", label));
    row.append(group);
  });
  return row;
}

/** A copy of one of the game's action buttons, inert. */
function act(label: string, kind: string, keys: readonly string[] = []): HTMLElement {
  const button = el("span", `act act-${kind} guide-act`);
  button.setAttribute("aria-hidden", "true");
  if (label) button.append(el("span", "", label));
  if (keys.length > 0) {
    const row = el("span", "act-tiles");
    for (const key of keys) row.append(faceChip(key));
    button.append(row);
  }
  return button;
}

/** A copy of a menu button, inert; `on` lights its status light. */
function ghost(label: string, on?: boolean): HTMLElement {
  const button = el("span", `ghost guide-ghost${on ? " on" : ""}`);
  if (on !== undefined) button.setAttribute("aria-pressed", String(on));
  button.setAttribute("aria-hidden", "true");
  button.append(el("span", "", label));
  return button;
}

/** A row of pictures side by side. */
function row(...items: Node[]): HTMLElement {
  const box = el("div", "guide-row");
  box.append(...items);
  return box;
}

/** Pictures one above the other, each centred: for a picture that must break where we choose, not where it overflows. */
function stack(...items: Node[]): HTMLElement {
  const box = el("div", "guide-stack");
  box.append(...items);
  return box;
}

/**
 * The table from above: you at the bottom, the bots round it, the panel in the
 * middle. The shapes are drawn (scaled with the card); the words are real text
 * laid over them by percentage, so they keep the guide's one text size.
 */
function tableSketch(): HTMLElement {
  const box = el("div", "guide-sketch");
  box.innerHTML = `
    <svg viewBox="0 0 220 140" aria-hidden="true">
      <rect x="40" y="20" width="140" height="112" rx="10" fill="#1f6b5c" stroke="#0e3f36" stroke-width="2"/>
      <rect x="74" y="56" width="72" height="40" rx="4" fill="#11191c"/>
      <rect x="66" y="28" width="88" height="5" rx="1" fill="#8ccbea"/>
      <rect x="48" y="44" width="5" height="62" rx="1" fill="#8ccbea"/>
      <rect x="167" y="44" width="5" height="62" rx="1" fill="#8ccbea"/>
      <rect x="66" y="112" width="88" height="5" rx="1" fill="#8ccbea"/>
      <g fill="#f8f6f0">
        <rect x="58" y="122" width="8" height="12" rx="1.5"/><rect x="68" y="122" width="8" height="12" rx="1.5"/>
        <rect x="78" y="122" width="8" height="12" rx="1.5"/><rect x="88" y="122" width="8" height="12" rx="1.5"/>
        <rect x="98" y="122" width="8" height="12" rx="1.5"/><rect x="108" y="122" width="8" height="12" rx="1.5"/>
        <rect x="118" y="122" width="8" height="12" rx="1.5"/><rect x="128" y="122" width="8" height="12" rx="1.5"/>
        <rect x="138" y="122" width="8" height="12" rx="1.5"/><rect x="148" y="122" width="8" height="12" rx="1.5"/>
      </g>
      <path d="M183 127 L162 127" stroke="#ffe08a" stroke-width="1.5" fill="none"/>
    </svg>`;
  // Each word's centre in the drawing's own units (220 by 140).
  const words: readonly [string, number, number, string][] = [
    ["Bot", 110, 8, ""],
    ["Bot", 20, 79, ""],
    ["Bot", 200, 79, ""],
    ["EAST 1", 110, 68, "guide-sketch-wind"],
    ["87", 110, 84, "guide-sketch-count"],
    ["You", 202, 130, "guide-sketch-you"],
  ];
  for (const [text, x, y, kind] of words) {
    const word = el("span", `guide-sketch-word ${kind}`.trim(), text);
    word.style.left = `${(x / 220) * 100}%`;
    word.style.top = `${(y / 140) * 100}%`;
    box.append(word);
  }
  return box;
}

/** A small icon in the game's blue line style. */
function icon(paths: string): HTMLElement {
  const box = el("div", "guide-icon");
  box.innerHTML = `<svg viewBox="0 0 48 48" fill="none" stroke="#8ccbea" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  return box;
}

/** One lifted tile among others, with the two taps that throw it. */
function throwPicture(): HTMLElement {
  const box = el("div", "guide-throw");
  const hand = el("div", "guide-faces");
  ["o2", "o3", "b5", "c7", "c8"].forEach((key, index) => {
    const chip = faceChip(key);
    if (index === 2) chip.classList.add("guide-lifted");
    hand.append(chip);
  });
  box.append(hand, el("small", "", "tap to lift · tap again to throw"));
  return box;
}

/** The closest-hands panel in small. */
function closestPicture(): HTMLElement {
  const box = el("div", "guide-panel");
  box.append(el("b", "guide-panel-head", "Closest hands"));
  for (const [name, chance, line] of [
    ["Crazy Chows", 0.66, " · Concealed · 500"],
    ["Robin", 0.27, " · Concealed · 500"],
  ] as const) {
    const item = el("div", "guide-panel-row");
    const meta = el("small", "");
    meta.append(chanceBadge(chance), line);
    item.append(el("span", "", name), meta);
    box.append(item);
  }
  return box;
}

/** The five chance bands, best to lowest. */
function bandsPicture(): HTMLElement {
  const box = el("div", "guide-bands");
  for (const chance of [0.6, 0.3, 0.1, 0.04, 0.01]) box.append(chanceBadge(chance));
  return box;
}

/** The 15 tiles at the end of the wall that are never drawn: two rows, as the wall stands. */
function deadWallPicture(): HTMLElement {
  const box = el("div", "guide-throw");
  const wall = el("div", "guide-dead-wall");
  for (const count of [8, 7]) {
    const line = el("span", "guide-faces");
    for (let i = 0; i < count; i += 1) line.append(faceChip(null));
    wall.append(line);
  }
  box.append(wall, el("small", "", "15 tiles · never drawn"));
  return box;
}

/** The Singapore rule sheet (PDF), on the landing page, in a new tab (`rule-sheet.ts`). */
function rulesLink(): HTMLElement {
  const link = el("a", "ghost guide-link");
  link.href = SINGAPORE_RULES_URL;
  link.target = "_blank";
  link.rel = "noopener";
  link.append(el("span", "", "Singapore rules (PDF)"));
  return link;
}

/** Every key, one row each (the "With a keyboard" card). */
function keyTable(): HTMLElement {
  const list = el("dl", "guide-keys");
  for (const [keys, does] of SHORTCUTS) {
    const term = el("dt");
    for (const key of keys.split(/ +/)) {
      if (key === "or" || key === "–") term.append(` ${key} `);
      else term.append(el("kbd", "", key));
    }
    list.append(term, el("dd", "", does));
  }
  return list;
}

/**
 * A device with a mouse or trackpad, where a keyboard is likely; a phone or
 * tablet never sees the "With a keyboard" card.
 */
const hasKeyboard = () => window.matchMedia("(any-hover: hover) and (any-pointer: fine)").matches;

/* --------------------------------------------------------- the content */

/** One card of the guide: its title, text and picture; `when` shows it only where it holds. */
interface GuideCard {
  title: string;
  text: string;
  wide?: boolean;
  when?: () => boolean;
  picture: () => Node;
}

/** A card as a tab shows it, with its id from the topic list (`guide-<id>` on the page, and `openGuide(id)`). */
interface ShownCard extends GuideCard {
  id: string;
}

/** One tab: its name and its cards. */
interface GuideTab {
  name: string;
  cards: ShownCard[];
}

/* Cards both styles share, word for word. */

const SETS: GuideCard = {
  title: "The sets",
  text: "A pung is three alike, a kong four alike, a chow a run of three in one suit.",
  picture: () =>
    tiles(
      [
        ["o5", "o5", "o5"],
        ["b7", "b7", "b7", "b7"],
        ["c3", "c4", "c5"],
      ],
      ["pung", "kong", "chow"],
    ),
};

const TABLE: GuideCard = {
  title: "The table",
  text: "You sit at the bottom, three bots round the table. The middle panel shows the hand, the tiles left and every score; the dealer's wind is coral.",
  picture: tableSketch,
};

const TURN: GuideCard = {
  title: "A turn",
  text: "The game draws your tile for you; then you throw one away. Anything you have no choice in happens by itself.",
  picture: () =>
    row(
      icon('<rect x="6" y="10" width="14" height="20" rx="2"/><path d="M24 20h14M33 15l5 5-5 5"/><rect x="28" y="30" width="14" height="14" rx="2" opacity=".5"/>'),
      el("span", "guide-step", "draw · throw"),
    ),
};

/* Cards of the old "Your turn" tab, both styles. */

const THROW: GuideCard = {
  title: "Throw a tile",
  text: "Tap a tile to lift it, tap again to throw it. Or hold it and swipe up. With a mouse, one click throws.",
  picture: throwPicture,
};

const ARRANGE: GuideCard = {
  title: "Arrange your hand",
  text: "Drag a tile sideways, any time. That turns Sort off until you tap Sort again.",
  picture: () => row(icon('<path d="M8 24h32M14 18l-6 6 6 6M34 18l6 6-6 6"/>'), ghost("Sort", true)),
};

const DISCARDS: GuideCard = {
  title: "Study the discards",
  text: "Tap the middle of the table to see every seat's discards large. Tap again to go back.",
  picture: () => icon('<circle cx="21" cy="21" r="11"/><path d="M29 29l11 11"/><path d="M17 21h8M21 17v8"/>'),
};

const KEYBOARD: GuideCard = {
  title: "With a keyboard",
  text: KEY_NOTES.join(" "),
  picture: keyTable,
  wide: true,
  when: hasKeyboard,
};

const TAKE: GuideCard = {
  title: "Take a discard",
  text: "Buttons appear above your hand, with a chime, only when you have a choice. Each button shows the set the tile just thrown would make. When it fits more than one run, each run has its own Chow button.",
  picture: () => row(act("Pung", "claim", ["o4", "o4", "o4"]), act("Chow", "claim", ["o2", "o3", "o4"]), act("Chow", "claim", ["o3", "o4", "o5"])),
};

const LET_GO: GuideCard = {
  title: "Let it go",
  text: "Pass lets the tile go by. Turn Calls off in the menu and you are only asked about Mah Jong.",
  picture: () => row(act("Pass", "pass"), ghost("Calls", false)),
};

const MAH_JONG: GuideCard = {
  title: "Mah Jong",
  text: "Your hand is complete: declare the win, from the wall or on a discard.",
  picture: () => act("Mah Jong", "win"),
};

const FRIENDS: GuideCard = {
  title: "Play with friends",
  text: "Start a room and share its code or link; up to four people, each on their own phone. Bots play the empty seats.",
  picture: () => row(act("New room", "win"), el("span", "guide-search", "Code")),
};

const TABLE_SETTINGS: GuideCard = {
  title: "Table settings",
  text: "Settings, Table: sound, tile numbers, large discards, discards in Rows or a Pile, and the end of the wall. Game: pace, animations and the bots' level.",
  picture: () => row(ghost("Rows", true), ghost("Pile")),
};

const LOOK: GuideCard = {
  title: "Style",
  text: "Settings, Style: a theme (Modern, Midnight, Sakura, Casino) or your own felt, tiles and colours.",
  picture: () => row(ghost("Modern", true), ghost("Midnight"), ghost("Sakura")),
};

const SAVING: GuideCard = {
  title: "Saving",
  text: "The game saves after every move, on this device only, and picks up where you left off.",
  picture: () => icon('<path d="M10 8h22l6 6v26H10z"/><path d="M16 8v10h14V8M16 40V28h16v12"/>'),
};

const PHONE: GuideCard = {
  title: "On your phone",
  text: "Play with the phone on its side. Add it to the home screen and it runs full screen and offline.",
  picture: () => icon('<rect x="6" y="14" width="36" height="20" rx="4"/><path d="M36 21v6"/>'),
};

const REPORT: GuideCard = {
  title: "Report a problem",
  text: "Settings, More, Report a problem: add a line if you like and Send. No name or account.",
  picture: () => icon('<path d="M10 10h28v20H22l-8 7v-7h-4z"/><path d="M24 15v7M24 26v.5"/>'),
};

const TIPS: GuideCard = {
  title: "First-game tips",
  text: "Short tips pop up the first time something new happens at the table.",
  picture: () => {
    const button = el("button", "ghost guide-tips", undefined);
    button.type = "button";
    button.append(el("span", "", "Show tips again"));
    button.addEventListener("click", () => {
      tipsReset();
      button.firstElementChild!.textContent = "Tips are back";
      button.disabled = true;
    });
    return button;
  },
};

/* --------------------------------------------------------- Western */

/** Every Western card, by its id in the topic list (`WESTERN_TOPICS`), which orders them into tabs. */
const WESTERN_CARDS: Readonly<Record<WesternCard, GuideCard>> = {
  "differ-scoring": {
    title: "Scored in points",
    text: "Hands are scored in points: a ground score for your sets, pairs and bonuses, then each double doubles it. The score is settled once the hand ends.",
    picture: () => row(el("span", "guide-step", "46 × 2 = 92")),
  },
  "differ-payments": {
    title: "Paid at the end",
    text: "Nothing is paid during the hand. The three others pay the winner once it ends; East pays and collects double.",
    picture: () => row(el("span", "guide-step", "East pays ×2")),
  },
  "differ-fishing": {
    title: "Fishing",
    text: "A tile from winning can be fished for: announce it, or keep it quiet. An announced seat shows a small fish.",
    picture: () => row(act("Fishing", "claim", ["c3", "c6"]), act("Don't announce", "pass")),
  },
  tiles: {
    title: "The tiles",
    text: "Three suits, bamboos, circles and characters, run from 1 to 9, four of each. Winds and dragons are the honours. Flowers and seasons are bonus tiles: put beside your hand and replaced at once.",
    picture: () =>
      tiles(
        [
          ["b5", "o5", "c5"],
          ["wE", "dR"],
          ["f1", "s1"],
        ],
        ["suits", "honours", "bonus"],
      ),
  },
  aim: {
    title: "The aim",
    text: "Be first to complete 14 tiles: four sets and a pair, or a special hand. In an ordinary hand the suit tiles are all one suit; winds and dragons may join, and only one set may be a chow.",
    picture: () =>
      tiles(
        [
          ["c2", "c3", "c4"],
          ["c6", "c6", "c6"],
          ["c9", "c9", "c9"],
          ["dR", "dR", "dR"],
          ["wE", "wE"],
        ],
        ["chow", "pung", "pung", "pung", "pair"],
      ),
    wide: true,
  },
  sets: SETS,
  table: TABLE,
  turn: TURN,
  throw: THROW,
  reshuffle: {
    title: "Reshuffle",
    text: "On your first turn, ask for a new deal when it gives you nothing to build on.",
    picture: () => act("Reshuffle", "pass"),
  },
  take: TAKE,
  "let-go": LET_GO,
  kong: {
    title: "Kong",
    text: "Four alike in your hand, or the fourth tile to a pung you have shown: declare a kong.",
    picture: () => act("Kong", "claim", ["b7"]),
  },
  mahjong: MAH_JONG,
  deal: {
    title: "Who deals next",
    text: "East keeps the deal after winning. A drawn hand is dealt again by East once; otherwise the deal and the winds move on to the next seat.",
    picture: () => row(el("span", "guide-step", "East → South → West → North")),
  },
  fishing: {
    title: "Fishing",
    text: "One tile from winning: announce it, or keep it quiet. The tiles shown are the ones you wait on; an announced seat shows a small fish. With Hints on, a fish above a tile means throwing it leaves you fishing.",
    picture: () => row(act("Fishing", "claim", ["c3", "c6"]), act("Don't announce", "pass")),
  },
  special: {
    title: "Special hands",
    text: "Some hands are a set pattern instead of four sets and a pair, and score by tier: half limit 500, limit 1,000, middle 1,500, double 2,000. Most stay concealed but for the last tile. All hands lists them.",
    picture: () =>
      tiles(
        [
          ["c1", "c1"],
          ["c3", "c3"],
          ["c5", "c5"],
        ],
        ["pair", "pair", "pair"],
      ),
  },
  scoring: {
    title: "Scoring",
    text: "First the ground score: each pung or kong, a few pairs and bonuses, and 20 for going Mah Jong. Then each double doubles it: a dragon pung, your own wind, the round's wind. No hand scores above the limit, 1,000.",
    picture: () => row(el("span", "guide-step", "46 × 2 = 92")),
  },
  payments: {
    title: "Who pays",
    text: "The three others pay the winner, who pays nobody. East pays and collects double. Payments go to the nearest 100. Then the losers settle a shown fish among themselves.",
    picture: () => row(el("span", "guide-step", "East pays ×2")),
  },
  goulash: {
    title: "A Goulash",
    text: "A redeal with a pass of three tiles: tap three, then confirm. The tiles you receive are marked in teal; the table shows GOULASH.",
    picture: () => act("Pass 3 tiles", "claim"),
  },
  bouquet: {
    title: "Flowers and the Bouquet",
    text: "Each flower or season scores 4; the one of your wind's number is a double. All four flowers or all four seasons are a Bouquet: collect 1,000 from each player at once, or keep it for three doubles. You choose once.",
    picture: () => tiles([["f1", "f2", "f3", "f4"]], ["Bouquet"]),
  },
  "false-mahjong": {
    title: "False Mah Jong",
    text: "A wrong Mah Jong call costs nothing while nobody has shown their tiles; after that the caller pays each player half the limit. Here Mah Jong is offered only on a hand that wins.",
    picture: () => act("Mah Jong", "win"),
  },
  discards: DISCARDS,
  start: {
    title: "Start screen",
    text: "Continue a saved game, play vs bots or friends, Practice, All hands and Settings. Change style picks another mahjong; Menu, Main menu brings it back.",
    picture: () => row(act("Continue", "win"), act("Play", "claim")),
  },
  friends: FRIENDS,
  arrange: ARRANGE,
  keyboard: KEYBOARD,
  after: {
    title: "After a hand",
    text: "The result shows the winning hand and every seat's change; tap a seat to see who paid what. Play this hand again deals the same tiles.",
    picture: () => act("Next hand", "win"),
  },
  closest: {
    title: "Closest hands",
    text: "Top right: the hands your tiles could build, likeliest first. Tap one for its sheet; Hints in the menu shows or hides the panel.",
    picture: closestPicture,
  },
  ring: {
    title: "The ring",
    text: "How likely you are to build that hand, playing only for it until the wall runs out, from what you can see.",
    picture: bandsPicture,
  },
  arrows: {
    title: "Arrows and gone tiles",
    text: "An arrow: the hand moved a band since your last move. When a tile it needs is all gone, the panel shows the nearest version still open.",
    picture: () => row(el("span", "guide-arrow guide-up", "▲"), el("span", "guide-arrow guide-down", "▼")),
  },
  "hint-style": {
    title: "Hint style",
    text: "In Settings. Likeliest: the hands you are most likely to build. Mixed adds one fresh idea, marked with a spark. Discovery: only such ideas.",
    picture: () => row(ghost("Likeliest"), ghost("Mixed", true), ghost("Discovery")),
  },
  "all-hands": {
    title: "All hands",
    text: "Every hand in play, with the book's sample. Search by name or tiles (\"dragon pairs\", \"1-9\"); during a hand each card shows your chance.",
    picture: () => row(el("span", "guide-search", "All hands"), icon('<circle cx="21" cy="21" r="11"/><path d="M29 29l11 11"/>')),
  },
  practice: {
    title: "Practice",
    text: "On the start screen: name the hand, find the winning tile, or pick the best aim. Missed ones come back sooner.",
    picture: () => row(ghost("Name the hand", true), ghost("Winning tile"), ghost("Best aim")),
  },
  menu: {
    title: "The menu",
    text: "Calls, Sort and Hints switch on and off; a green light is on. Settings has everything else.",
    picture: () => row(ghost("Calls", true), ghost("Hints", true), ghost("Settings")),
  },
  "hands-in-play": {
    title: "Hands in play",
    text: "Settings, Rules: the Companion's hands, only those with a picture, or Rare. Below them the optional rules, each off unless your table agrees.",
    picture: () => row(ghost("Companion", true), ghost("Pictured"), ghost("Rare")),
  },
  "table-settings": TABLE_SETTINGS,
  look: LOOK,
  saving: SAVING,
  phone: PHONE,
  report: REPORT,
  tips: TIPS,
};

/* --------------------------------------------------------- Singapore */

/** Every Singapore card, by its id in the topic list (`SINGAPORE_TOPICS`), which orders them into tabs. */
const SINGAPORE_CARDS: Readonly<Record<SingaporeCard, GuideCard>> = {
  "instant-payment": {
    title: "Instant payment",
    text: "Bites, all four animals, a set of four flowers of one colour and kongs are an instant payment: each other player pays at once, win or lose.",
    picture: () => tiles([["a1", "a2"], ["b9", "b9", "b9", "b9"]], ["bite", "kong"]),
  },
  "minimum-tai": {
    title: "At least 1 tai",
    text: "A hand must have 1 tai to be declared. Tai come from bonus tiles, dragon and wind pungs, and the pattern of the hand.",
    picture: () => tiles([["dR", "dR", "dR"]], ["1 tai"]),
  },
  doubling: {
    title: "Each tai doubles",
    text: "Each tai doubles the payment, up to the limit of 5 tai. The thrower pays double.",
    picture: () => row(el("span", "guide-step", "1 · 2 · 4 · 8 · 16 units")),
  },
  tiles: {
    title: "The tiles",
    text: "148 tiles. Three suits, bamboos, circles and characters, run from 1 to 9, four of each. Winds and dragons are the honours. Eight flowers and four animals are bonus tiles, never part of a set.",
    picture: () =>
      tiles(
        [
          ["b5", "o5", "c5"],
          ["wE", "dR"],
          ["f1", "a1"],
        ],
        ["suits", "honours", "bonus"],
      ),
  },
  singapore: {
    title: "The aim",
    text: "Be first to complete four sets and a pair: any mix of suits, as many chows as you like. The hand must be worth at least 1 tai to win.",
    picture: () =>
      stack(
        tiles(
          [
            ["c2", "c3", "c4"],
            ["o6", "o7", "o8"],
          ],
          ["chow", "chow"],
        ),
        tiles(
          [
            ["b5", "b5", "b5"],
            ["dG", "dG", "dG"],
            ["wS", "wS"],
          ],
          ["pung", "1 tai", "pair"],
        ),
      ),
  },
  sets: SETS,
  table: TABLE,
  turn: TURN,
  throw: THROW,
  animals: {
    title: "Animals and flowers",
    text: "A bonus tile you draw is set out beside you and replaced from the end of the wall. Animals are 1 tai each; flowers 1-4 belong to East, South, West, North, and yours is 1 tai.",
    picture: () => tiles([["a1", "a2", "a3", "a4"], ["f1", "s1"]], ["animals", "East's flowers"]),
  },
  take: TAKE,
  "let-go": LET_GO,
  kong: {
    title: "Kong",
    text: "Four alike in your hand, or the fourth tile to a pung you have shown. A kong is an instant payment (Advanced). A tile added to a pung can be robbed by a player who wins on it.",
    picture: () => act("Kong", "claim", ["b7"]),
  },
  mahjong: MAH_JONG,
  deal: {
    title: "Who deals next",
    text: "The dealer keeps the deal after winning; any other win moves the deal and the winds to the next seat. A drawn hand is dealt again by the same dealer, unless a kong was made in it: then the deal and the winds move on.",
    picture: () => row(act("Kong", "claim", ["b7"]), el("span", "guide-step", "→ next dealer")),
  },
  tai: {
    title: "Tai",
    text: "Tai are doublings. A dragon pung, your seat's or the round's wind, each animal and your own flower: 1 tai each. One-suit, all-pung and special hands are worth more, up to the limit of 5 tai.",
    picture: () => tiles([["dR", "dR", "dR"], ["a1"], ["f1"]], ["1 tai", "1 tai", "1 tai · East"]),
  },
  "who-pays": {
    title: "Who pays",
    text: "At 1 tai, a discard win costs the thrower 2 units and the others 1 each; a win from the wall costs all three 2. Each tai more doubles it. Everyone starts with 200 units.",
    picture: () => row(el("span", "guide-step", "1 · 2 · 4 · 8 · 16 units")),
  },
  instant: {
    title: "Instant payments: kongs",
    text: "Make a kong and each of the other three pays you at once, win or lose: 2 units for a kong from a throw or a tile added to your shown pung, 4 for a concealed kong revealed. A robbed kong is not paid.",
    picture: () => tiles([["b9", "b9", "b9", "b9"]], ["kong"]),
  },
  bites: {
    title: "Instant payments: bites and sets",
    text: "Paid by each of the other three the moment it happens, win or lose: a bite (Cat and Mouse, Rooster and Centipede, or both your flowers) 2 units, 4 if it was dealt to you; all four animals, or four flowers of one colour, 4.",
    picture: () => tiles([["a1", "a2"], ["a3", "a4"], ["f1", "f2", "f3", "f4"]], ["bite", "bite", "set"]),
  },
  "pay-all": {
    title: "Paying for all",
    text: "Throw the tile that completes a dangerous display, such as the third dragon to a player showing two dragon pungs, and if that player wins you pay the whole win. With 5 or fewer tiles left, a tile nobody has seen yet is risky the same way.",
    picture: () => tiles([["dR", "dR", "dR"], ["dG", "dG", "dG"], ["dW"]], ["shown", "shown", "risky"]),
  },
  missed: {
    title: "Missed tiles",
    text: "Pass a tile you could have won on or punged, or throw it yourself, and you cannot take it from a discard until your next turn. Drawing it still wins.",
    picture: () => row(act("Pass", "pass"), act("Mah Jong", "win")),
  },
  "dead-wall": {
    title: "The end of the wall",
    text: "The last 15 tiles are never drawn, and the wall counter leaves them out. When only they are left, the hand is drawn.",
    picture: deadWallPicture,
  },
  "house-rules": {
    title: "House rules",
    text: "Some tables agree house rules of their own. They are not part of the official rules, which this game and its course follow: 1 tai to win. Settings, Rules changes them for your games against the bots.",
    picture: () => row(ghost("Settings"), el("span", "guide-step", "→ Rules")),
  },
  "rule-sheet": {
    title: "The whole rule sheet",
    text: "Every hand, its tai and every payment, with the house rules, in one PDF.",
    picture: rulesLink,
  },
  start: {
    title: "Start screen",
    text: "Continue a saved game, play vs bots or with friends, Practice and Settings. Change style picks another mahjong; Menu, Main menu brings it back.",
    picture: () => row(act("Continue", "win"), act("Play", "claim")),
  },
  friends: FRIENDS,
  arrange: ARRANGE,
  keyboard: KEYBOARD,
  after: {
    title: "After a hand",
    text: "The result shows the winning hand, its tai and every seat's change; tap a seat to see who paid what.",
    picture: () => act("Next hand", "win"),
  },
  practice: {
    title: "Practice",
    text: "On the start screen: count the tai, find the winning tile, or work out who pays what. It follows your house rules (Settings, Rules), says so, and tells you when the club rules would answer differently. Missed ones come back sooner.",
    picture: () => row(ghost("Count the tai", true), ghost("Winning tile"), ghost("Pay the win")),
  },
  menu: {
    title: "The menu",
    text: "Calls and Sort switch on and off; a green light is on. Settings has everything else.",
    picture: () => row(ghost("Calls", true), ghost("Sort", true), ghost("Settings")),
  },
  "table-settings": TABLE_SETTINGS,
  look: LOOK,
  saving: SAVING,
  phone: PHONE,
  report: REPORT,
  tips: TIPS,
};

/* --------------------------------------------------------- Riichi */

const RIICHI_TAKE: GuideCard = {
  title: "Take a discard",
  text: "Buttons appear above your hand, with a chime, only when you have a choice. Each button shows the set the tile just thrown would make. When it fits more than one run, each run has its own Chii button.",
  picture: () => row(act("Pon", "claim", ["o4", "o4", "o4"]), act("Chii", "claim", ["o2", "o3", "o4"]), act("Chii", "claim", ["o3", "o4", "o5"])),
};

/** The sets in Riichi's words: the terms are explained here once, then used everywhere. */
const RIICHI_SETS: GuideCard = {
  title: "The sets",
  text: "A pon is three alike, a kan four alike, a chii a run of three in one suit. Calling a discard to finish one is called pon or chii too.",
  picture: () =>
    tiles(
      [
        ["o5", "o5", "o5"],
        ["b7", "b7", "b7", "b7"],
        ["c3", "c4", "c5"],
      ],
      ["pon", "kan", "chii"],
    ),
};

/**
 * Every Riichi card, by its id in the topic list (`RIICHI_TOPICS`). Written in
 * our own words and kept to the Casual preset of `rules/riichi/RULES.md`
 * (tslays/int-maj-rules): the aim J-020, J-030; riichi J-040-J-045; furiten
 * J-051; dora J-060; ron and tsumo J-050; the draws J-080-J-082; the points
 * J-010, J-011, J-090.
 */
const RIICHI_CARDS: Readonly<Record<RiichiCard, GuideCard>> = {
  "differ-yaku": {
    title: "A yaku to win",
    text: "Four sets and a pair are not enough: the hand also needs a yaku, a scoring pattern such as riichi, all simples or a dragon pon. Without one you cannot win.",
    picture: () => tiles([["dR", "dR", "dR"]], ["a yaku"]),
  },
  "differ-riichi": {
    title: "Riichi",
    text: "One tile from winning with nothing called, you can bet 1,000 points and declare riichi. It is a yaku of its own, and from then on your hand is locked.",
    picture: () => row(act("Riichi", "claim")),
  },
  "differ-furiten": {
    title: "Furiten",
    text: "A tile you wait on that lies in your own discards stops you winning on anyone's throw. You can still win by drawing it yourself.",
    picture: () => row(el("span", "guide-step", "Furiten · Tsumo only")),
  },
  "differ-dora": {
    title: "Dora",
    text: "Tiles chosen by an indicator on the dead wall, and the red fives, add value to a winning hand. They never make it a winning hand on their own.",
    picture: () => tiles([["c3", "c4"]], ["indicator → dora"]),
  },
  "differ-points": {
    title: "Points every hand",
    text: "Everyone starts with 25,000 and pays at once after each win: the thrower pays it all, or on a tsumo the others share it. Highest at the end wins.",
    picture: () => row(el("span", "guide-step", "25,000 each")),
  },
  tiles: {
    title: "The tiles",
    text: "136 tiles: three suits, bamboos, circles and characters, 1 to 9 four times each, and the honours, four winds and three dragons. No flowers. In Casual one five of each suit is red, and counts as a dora.",
    picture: () =>
      tiles(
        [
          ["b5", "o0", "c5"],
          ["wE", "dR"],
        ],
        ["suits, red five", "honours"],
      ),
  },
  aim: {
    title: "The aim",
    text: "Complete 14 tiles: four sets and a pair, in any suits, or seven pairs, or the thirteen orphans. And the hand needs a yaku, a scoring pattern: a complete hand with none cannot win.",
    picture: () =>
      tiles(
        [
          ["c2", "c3", "c4"],
          ["o6", "o6", "o6"],
          ["b7", "b8", "b9"],
          ["dR", "dR", "dR"],
          ["wE", "wE"],
        ],
        ["chii", "pon", "chii", "pon", "pair"],
      ),
    wide: true,
  },
  sets: RIICHI_SETS,
  table: TABLE,
  turn: TURN,
  throw: THROW,
  take: RIICHI_TAKE,
  "let-go": LET_GO,
  kong: {
    title: "Kan",
    text: "Four alike: declare it from your hand or add the fourth tile to a pon. You draw a replacement and a new dora turns up. At most four kans a hand.",
    picture: () => act("Kan", "claim", ["b7"]),
  },
  yaku: {
    title: "Yaku",
    text: "Riichi, all simples (no 1s, 9s or honours), a dragon pon, your own wind or the round wind, seven pairs and many more. Dora add value but are never a yaku. Open hands have fewer to choose from.",
    picture: () => tiles([["dR", "dR", "dR"], ["wE", "wE", "wE"]], ["dragon pon", "round wind"]),
  },
  "ron-tsumo": {
    title: "Ron and Tsumo",
    text: "Ron wins on another player's discard, Tsumo on your own draw. More than one player may win on the same discard. Pass lets it go.",
    picture: () => row(act("Ron", "win"), act("Tsumo", "win")),
  },
  riichi: {
    title: "Riichi",
    text: "One tile from winning with a closed hand: tap Riichi, then the tile to throw. It costs a 1,000 deposit and turns the tile sideways. After that your hand is locked: you draw and throw the drawn tile, until you win. The winner of the hand takes the deposits.",
    picture: () => row(act("Riichi", "claim"), tiles([["c9"]], ["sideways"])),
  },
  furiten: {
    title: "Furiten",
    text: "You may not win on a discard, only by drawing, while a tile that would complete your hand lies in your own discards. Letting a winning tile pass has the same effect: until your next throw, or for good in Riichi. The table says Furiten when it holds: tap or hover the tag to see why and how it ends.",
    picture: () => row(el("span", "guide-step", "Furiten · Tsumo only")),
  },
  dora: {
    title: "Dora",
    text: "The indicator shows the dora: it is the next tile after it, a 9 turning to 1. Each dora in your hand, and each red five, adds a han. A hand won in Riichi also turns the ura indicators beneath.",
    picture: () => tiles([["b4", "b5"], ["wN", "wE"]], ["indicator → dora", "indicator → dora"]),
  },
  "han-fu": {
    title: "Han and fu",
    text: "Han come from the yaku and the dora; fu from how the hand is built and won, rounded up to tens. Each han doubles the value, up to mangan at 5 han and the limits above it.",
    picture: () => row(el("span", "guide-step", "1 han · 40 fu → 2,000")),
  },
  "big-hands": {
    title: "Big hands",
    text: "Seven different pairs (chiitoitsu) and the thirteen orphans, one of each 1, 9 and honour plus one more, are the two hands outside four sets and a pair. The orphans are a yakuman, the top value.",
    picture: () => tiles([["c1", "c9", "o1", "o9", "b1", "b9", "wE"]], ["thirteen orphans (part)"]),
  },
  reading: {
    title: "Reading the table",
    text: "After someone declares riichi, a tile in their own discards can never win for them: it is safe (genbutsu). Suji is a weaker guide: after a thrown 4, a 1 or 7 of that suit is less likely.",
    picture: () => row(el("span", "guide-step", "Their discards are safe")),
  },
  points: {
    title: "Points",
    text: "Everyone starts with 25,000. A hand's han and fu make its value; the dealer wins and pays more. A dealer who wins or draws ready deals again and a honba is added, worth 300 to the winner. The deposits on the table go to the winner.",
    picture: () => row(el("span", "guide-step", "han · fu → points")),
  },
  draws: {
    title: "Draws",
    text: "When the wall runs out the ready players share 3,000 from the others: you may show your hand or not. A few hands end at once, such as nine different terminals and honours on your first turn, four kans, four winds thrown, or four riichi.",
    picture: () => row(act("Show hand", "claim"), act("Don't show", "pass")),
  },
  start: {
    title: "Start screen",
    text: "Continue a saved game, play vs bots or with friends and Settings. Change style picks another mahjong; Menu, Main menu brings it back.",
    picture: () => row(act("Continue", "win"), act("Play", "claim")),
  },
  friends: FRIENDS,
  arrange: ARRANGE,
  keyboard: KEYBOARD,
  after: {
    title: "After a hand",
    text: "The result shows the winning hand with its yaku, han and fu, and every seat's change. A game ends after the South round, or at once if someone drops below zero.",
    picture: () => act("Next hand", "win"),
  },
  menu: {
    title: "The menu",
    text: "Calls and Sort switch on and off; a green light is on. Settings has everything else.",
    picture: () => row(ghost("Calls", true), ghost("Sort", true), ghost("Settings")),
  },
  presets: {
    title: "The rules: Casual or Tournament",
    text: "Settings, Rules: Casual is the default, Tournament follows the European tournament rules, and Custom starts from either and changes ten switches. A game keeps its rules; a change starts with the next new game.",
    picture: () => row(ghost("Casual", true), ghost("Tournament"), ghost("Custom")),
  },
  "table-settings": TABLE_SETTINGS,
  look: LOOK,
  saving: SAVING,
  phone: PHONE,
  report: REPORT,
  tips: TIPS,
};

/* --------------------------------------------------------- the tabs */

/** The tab names: the Rules tabs, in course order, then Using the app. */
export const TAB_NAMES = { beginner: "Basics", advanced: "Advanced", app: "Using the app" } as const;

/**
 * A style's tabs, built from its topic list: Basics (the beginner topics'
 * cards), Advanced (the advanced topics' cards), each topic after topic as
 * the courses teach them, and Using the app (the app cards).
 */
function tabsOf<Card extends string>(list: StyleTopics<Card>, cards: Readonly<Record<Card, GuideCard>>): GuideTab[] {
  const shown = (ids: readonly Card[]): ShownCard[] => ids.map((id) => ({ ...cards[id], id }));
  return [
    { name: TAB_NAMES.beginner, cards: shown([...list.differences.map((item) => item.card), ...courseCards(list, "beginner")]) },
    { name: TAB_NAMES.advanced, cards: shown(courseCards(list, "advanced")) },
    { name: TAB_NAMES.app, cards: shown(list.app) },
  ];
}

/**
 * Every style's own guide, never mixed. Keyed by the style's id, so a style
 * added to `GAME_STYLES` does not compile until its guide is written here: a
 * new style can never open another style's rules by falling back to them.
 * A new guide is built from the same cards and pictures (see "Layout" at the
 * top) and is checked at every screen size by `npm run smoke`.
 */
const GUIDES: Readonly<Record<GameStyleEntry["id"], readonly GuideTab[]>> = {
  western: tabsOf(WESTERN_TOPICS, WESTERN_CARDS),
  singapore: tabsOf(SINGAPORE_TOPICS, SINGAPORE_CARDS),
  riichi: tabsOf(RIICHI_TOPICS, RIICHI_CARDS),
};

/** The guide's tabs for a style, or none for a style that has no guide. */
export function guideTabsFor(style: string): readonly GuideTab[] | null {
  return Object.hasOwn(GUIDES, style) ? GUIDES[style as GameStyleEntry["id"]] : null;
}

/* --------------------------------------------------------- the sheet */

/** Opens a lesson of the style's course (`course.ts`); null leaves the course out. `lesson` null: where the player is. */
type OpenLesson = (style: string, lesson: string | null) => void;
let openLesson: OpenLesson | null = null;

/** `course.ts` hands the guide its way into the course. */
export function setGuideLessons(open: OpenLesson): void {
  openLesson = open;
}

/** The lesson of the topic a card belongs to, or null. */
function lessonOfCard(style: string, card: string): string | null {
  if (!Object.hasOwn(TOPICS, style)) return null;
  const list = TOPICS[style as GameStyleEntry["id"]];
  const difference = list.differences.find((item) => item.card === card);
  if (difference !== undefined) return difference.lesson;
  return list.topics.find((topic) => (topic.cards as readonly string[]).includes(card))?.lesson ?? null;
}

/** Close the guide (a lesson opened from it takes the screen). */
export function closeGuide(): void {
  $("#help-sheet").hidden = true;
}

let current = 0;
/** The tabs on show, and the style they were built for. */
let tabsInView: readonly GuideTab[] = GUIDES.western;
let builtFor: string | null = null;

/**
 * Bring the selected tab into view. On a phone the tab row is wider than the
 * card and scrolls sideways, so a tab reached by a click, by "Next" or by the
 * arrow keys would otherwise stay off the edge ("Using the app" in portrait). It is
 * centred as far as the row can scroll. Nothing to do while the sheet is hidden
 * (the row has no width then): `openGuide` calls this again once it shows.
 * The position is set directly, not animated: iOS Safari drops or cancels a
 * smooth `scrollTo` that a focus change or a re-layout follows, which is what
 * a tap on "Next" does.
 */
function revealTab(index: number): void {
  const row = $("#guide-tabs");
  const tab = row.children[index] as HTMLElement | undefined;
  if (tab === undefined || row.clientWidth === 0) return;
  const rowBox = row.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  const left = row.scrollLeft + (box.left - rowBox.left) - (rowBox.width - box.width) / 2;
  row.scrollLeft = Math.max(0, left);
}

function showTab(index: number): void {
  current = index;
  const tabs = $("#guide-tabs");
  [...tabs.children].forEach((tab, i) => {
    tab.setAttribute("aria-selected", String(i === index));
    (tab as HTMLElement).tabIndex = i === index ? 0 : -1;
  });
  revealTab(index);
  // Once the page has settled (the new cards laid out, a tab focused), as the first try can be undone.
  requestAnimationFrame(() => revealTab(current));
  const body = $("#guide-body");
  body.replaceChildren();
  const tab = tabsInView[index]!;
  const style = builtFor ?? "western";
  const lessons = COURSE_LESSONS[style as GameStyleEntry["id"]] ?? [];
  // The course first, ahead of the beginner cards.
  if (index === 0 && lessons.length > 0 && openLesson !== null) {
    const take = el("button", "guide-course");
    take.type = "button";
    take.append(el("b", "", "Take the course"), el("small", "", `${lessons.length} short lessons on the table, about 10 minutes`));
    take.addEventListener("click", () => openLesson?.(style, null));
    body.append(take);
  }
  const grid = el("div", "guide-grid");
  // A card with `when` shows only where it holds (the keyboard card: only with a mouse).
  for (const card of tab.cards.filter((item) => item.when === undefined || item.when())) {
    const box = el("section", `guide-card-item${card.wide ? " guide-wide" : ""}`);
    if (card.id) box.id = `guide-${card.id}`;
    const picture = el("div", "guide-picture");
    picture.append(card.picture());
    box.append(picture, el("h3", "", card.title), el("p", "", card.text));
    const lesson = lessonOfCard(style, card.id);
    if (lesson !== null && openLesson !== null) {
      const tryIt = el("button", "ghost guide-try");
      tryIt.type = "button";
      tryIt.dataset.lesson = lesson;
      tryIt.append(el("span", "", "Try it (90 s)"));
      tryIt.addEventListener("click", () => openLesson?.(style, lesson));
      box.append(tryIt);
    }
    grid.append(box);
  }
  body.append(grid);
  // The Rules tabs end with where to go deeper (Western: the two books).
  const deeper = index < tabsInView.length - 1 ? goDeeper(style) : null;
  if (deeper !== null) body.append(deeper);
  if (index < tabsInView.length - 1) {
    const next = el("button", "guide-next");
    next.type = "button";
    next.textContent = `Next: ${tabsInView[index + 1]!.name} ›`;
    next.addEventListener("click", () => {
      showTab(index + 1);
      (tabs.children[index + 1] as HTMLElement).focus({ preventScroll: true });
    });
    body.append(next);
  }
  // .guide-body is the element that scrolls; .guide-card is not.
  $("#guide-body").scrollTop = 0;
}

let keysBound = false;

/** The tab row for a style, built again whenever the style in view changes. */
function build(style: string, guide: readonly GuideTab[]): void {
  const tabs = $("#guide-tabs");
  if (builtFor === style) return;
  builtFor = style;
  tabsInView = guide;
  tabs.replaceChildren();
  tabsInView.forEach((tab, index) => {
    const button = el("button", "guide-tab", tab.name);
    button.type = "button";
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => showTab(index));
    tabs.append(button);
  });
  if (keysBound) return;
  keysBound = true;
  tabs.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    const index = (current + step + tabsInView.length) % tabsInView.length;
    showTab(index);
    (tabs.children[index] as HTMLElement).focus();
  });
}

/**
 * The style the guide is opened for: the game on the table, or on the start
 * screen the style chosen there. Null before any style is picked
 * (`gameStyle.id` still reads Western then, only as the table's default):
 * there is no guide to open, so no style's rules are taught as everyone's.
 */
function styleInView(): string | null {
  const start = $maybe("#start");
  const onTable = start !== null && !start.hidden ? undefined : state.payload?.style;
  if (onTable !== undefined) return onTable;
  return gameStyle.chosen ? gameStyle.id : null;
}

/**
 * Open the guide for the style in view, at the card whose `id` is given
 * ("keyboard", from the keyboard tip), scrolled into view. Without one (a
 * click handler passes its event) it opens at the first tab.
 */
export function openGuide(cardId?: unknown): void {
  const style = styleInView();
  if (style === null) return;
  const guide = guideTabsFor(style);
  if (guide === null) return;
  build(style, guide);
  const id = typeof cardId === "string" ? cardId : null;
  const at = id === null ? -1 : tabsInView.findIndex((tab) => tab.cards.some((card) => card.id === id));
  showTab(Math.max(0, at));
  $("#help-sheet").hidden = false;
  revealTab(current);
  $("#help-close").focus();
  if (at >= 0) $maybe(`#guide-${id}`)?.scrollIntoView({ block: "nearest" });
}
