/**
 * The guide behind Help: a few tabs of short cards, each with a picture (real
 * tile faces, copies of the game's own buttons, a sketch of the table) and a
 * line or two of text, in place of one long page. Built on first open.
 *
 * Rule statements here stay within `rules/RULES.md`: the aim is R-016 and
 * R-019 (*Illustrated* p. 5, p. 14, p. 62), the pair R-021 (p. 15). The
 * Singapore tab stays within `rules/singapore/RULES.md` at its default house
 * rules, in our own words: the aim S-050, S-051; tai S-060-S-064, S-100,
 * S-101; bonus tiles S-030, S-060, S-061; instant payments S-031-S-033,
 * S-040-S-042; missed discards S-027, S-028; paying for all S-110-S-113; the
 * dead wall S-017, S-130.
 */

import { tipsReset } from "./tips.ts";
import { gameStyle } from "./game-style.ts";
import { $, $maybe, faceChip, state } from "./shared.ts";
import { chanceBadge } from "./hints.ts";
import { KEY_NOTES, SHORTCUTS } from "./keymap.ts";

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

/** The table from above: you at the bottom, the bots round it, the panel in the middle. */
function tableSketch(): HTMLElement {
  const box = el("div", "guide-sketch");
  box.innerHTML = `
    <svg viewBox="0 0 220 120" aria-hidden="true">
      <rect x="40" y="4" width="140" height="112" rx="10" fill="#1f6b5c" stroke="#0e3f36" stroke-width="2"/>
      <rect x="92" y="40" width="36" height="36" rx="4" fill="#11191c"/>
      <text x="110" y="56" fill="#8ccbea" font-size="7" text-anchor="middle" font-weight="700">EAST 1</text>
      <text x="110" y="68" fill="#e9e4d6" font-size="9" text-anchor="middle" font-weight="800">87</text>
      <rect x="66" y="12" width="88" height="5" rx="1" fill="#8ccbea"/>
      <rect x="48" y="28" width="5" height="62" rx="1" fill="#8ccbea"/>
      <rect x="167" y="28" width="5" height="62" rx="1" fill="#8ccbea"/>
      <rect x="66" y="96" width="88" height="5" rx="1" fill="#8ccbea"/>
      <g fill="#f8f6f0">
        <rect x="58" y="106" width="8" height="12" rx="1.5"/><rect x="68" y="106" width="8" height="12" rx="1.5"/>
        <rect x="78" y="106" width="8" height="12" rx="1.5"/><rect x="88" y="106" width="8" height="12" rx="1.5"/>
        <rect x="98" y="106" width="8" height="12" rx="1.5"/><rect x="108" y="106" width="8" height="12" rx="1.5"/>
        <rect x="118" y="106" width="8" height="12" rx="1.5"/><rect x="128" y="106" width="8" height="12" rx="1.5"/>
        <rect x="138" y="106" width="8" height="12" rx="1.5"/><rect x="148" y="106" width="8" height="12" rx="1.5"/>
      </g>
      <g font-size="9" font-weight="700" fill="#e9e4d6" text-anchor="middle">
        <text x="20" y="63">Bot</text><text x="200" y="63">Bot</text>
      </g>
      <text x="110" y="30" font-size="8" font-weight="700" fill="#e9e4d6" text-anchor="middle">Bot</text>
      <text x="200" y="114" font-size="9" font-weight="800" fill="#ffe08a" text-anchor="middle">You</text>
      <path d="M186 111 L162 111" stroke="#ffe08a" stroke-width="1.5" fill="none"/>
    </svg>`;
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

/** The Singapore rule sheet (PDF), on the landing page, in a new tab. */
export const SINGAPORE_RULES_URL = "https://www.mah-jong.workers.dev/singapore-rules";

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

/** Each tab: its name and cards; each card: a title, its text, and a picture. */
/** One card of the guide: its title, text and picture; `when` shows it only where it holds. */
interface GuideCard {
  id?: string;
  title: string;
  text: string;
  wide?: boolean;
  when?: () => boolean;
  picture: () => Node;
}

const TABS: { name: string; intro?: string; cards: GuideCard[] }[] = [
  {
    name: "Basics",
    cards: [
      {
        title: "The aim",
        text: "Be first to complete a hand of 14 tiles: four sets and a pair, or one of the special hands. In an ordinary hand the suit tiles are all one suit; winds and dragons may join, and only one set may be a chow.",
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
      {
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
      },
      {
        title: "The table",
        text: "You sit at the bottom, three bots round the table. The middle panel shows the hand, the tiles left in the wall and every score; the dealer's wind is coral.",
        picture: tableSketch,
      },
      {
        title: "A turn",
        text: "The game draws your tile for you; then you throw one away. Everything you have no choice in happens by itself.",
        picture: () =>
          row(
            icon(
              '<rect x="6" y="10" width="14" height="20" rx="2"/><path d="M24 20h14M33 15l5 5-5 5"/><rect x="28" y="30" width="14" height="14" rx="2" opacity=".5"/>',
            ),
            el("span", "guide-step", "draw · throw"),
          ),
      },
    ],
  },
  {
    name: "Your turn",
    cards: [
      {
        title: "Throw a tile",
        text: "Tap a tile to lift it, tap it again to throw it. Or hold it and swipe up; slide back down to cancel. With a mouse, one click throws.",
        picture: throwPicture,
      },
      {
        title: "Arrange your hand",
        text: "Drag a tile sideways, any time. That turns Sort off, and it stays off, in later hands too, until you tap Sort to put the hand back in order.",
        picture: () => row(icon('<path d="M8 24h32M14 18l-6 6 6 6M34 18l6 6-6 6"/>'), ghost("Sort", true)),
      },
      {
        title: "Study the discards",
        text: "Tap the middle of the table to see every seat's discards large, from above. Tap again to go back. The newest discard rests on a light plate.",
        picture: () => icon('<circle cx="21" cy="21" r="11"/><path d="M29 29l11 11"/><path d="M17 21h8M21 17v8"/>'),
      },
      {
        id: "keyboard",
        title: "With a keyboard",
        text: KEY_NOTES.join(" "),
        picture: keyTable,
        wide: true,
        when: hasKeyboard,
      },
    ],
  },
  {
    name: "Calls",
    intro: "Buttons appear above your hand, with a chime, only when you have a choice.",
    cards: [
      {
        title: "Take a discard",
        text: "Each button shows the set the tile just thrown would make. Pung or Chow takes it; when it fits more than one run, each run has its own Chow button.",
        picture: () => row(act("Pung", "claim", ["o4", "o4", "o4"]), act("Chow", "claim", ["o2", "o3", "o4"]), act("Chow", "claim", ["o3", "o4", "o5"])),
      },
      {
        title: "Let it go",
        text: "Pass lets the tile go by. Turn Calls off in the menu and you are only asked about Mah Jong.",
        picture: () => row(act("Pass", "pass"), ghost("Calls", false)),
      },
      {
        title: "Kong",
        text: "Four alike in your hand, or the fourth tile to a pung you have shown: declare a kong.",
        picture: () => act("Kong", "claim", ["b7"]),
      },
      {
        title: "Fishing",
        text: "One tile from winning: announce it, or keep it to yourself. The tiles shown are the ones you wait on. A seat that announced shows a small fish on the middle console; it comes down if a throw leaves the hand waiting on nothing. With the house rule Announce fishing to win, only an announced hand may go out. With Hints on, a small fish above a hand tile on your turn means throwing it leaves you fishing; lift it to see the hand's name.",
        picture: () => row(act("Fishing", "claim", ["c3", "c6"]), act("Don't announce", "pass")),
      },
      {
        title: "Mah Jong",
        text: "Your hand is complete: declare the win, from the wall or on a discard.",
        picture: () => act("Mah Jong", "win"),
      },
      {
        title: "A Goulash",
        text: "A redeal with a pass: the table shows GOULASH, and NO HALF LIMIT while those hands are barred. A chow cannot win there in Ordinary or Purity.",
        picture: () => act("Pass 3 tiles", "claim"),
      },
      {
        title: "Now and then",
        text: "Reshuffle: on your first turn, ask for a new deal when it gives you nothing to build on. Pass 3 tiles: in a Goulash (above), tap three tiles to pass on, then confirm; drag sideways to arrange the hand meanwhile. The tiles you receive are marked in teal.",
        picture: () => row(act("Reshuffle", "pass"), act("Pass 3 tiles", "claim")),
      },
    ],
  },
  {
    name: "Helpers",
    cards: [
      {
        title: "Closest hands",
        text: "Top right: the hands your tiles could build, likeliest first, often ones you would not have thought of. Tap one for its sheet; the pin keeps it in the panel. Hints in the menu shows or hides it.",
        picture: closestPicture,
      },
      {
        title: "The ring",
        text: "How likely you are to build that hand by playing only for it until the wall runs out. Worked out from what you can see, by playing the hand out up to two thousand times. Another player going out first is not counted.",
        picture: bandsPicture,
      },
      {
        title: "Arrows and gone tiles",
        text: "An arrow: the hand moved a band since your last move. If every copy of a tile it needs is in sight, the panel shows its nearest version still open; the sheet says why. Out of reach: more than six tiles away, or no longer possible.",
        picture: () => row(el("span", "guide-arrow guide-up", "\u25b2"), el("span", "guide-arrow guide-down", "\u25bc")),
      },
      {
        title: "Hint style",
        text: "In Settings. Likeliest: the hands you are most likely to build. Mixed: adds one idea you may not have thought of, marked with a spark. Discovery: only such ideas. The ring is truthful in every style.",
        picture: () => row(ghost("Likeliest"), ghost("Mixed", true), ghost("Discovery")),
      },
      {
        title: "All hands",
        text: "Start screen or Settings. Every hand in play, with the book's sample. Search by name or tiles (\"dragon pairs\", \"1-9\") and filter; during a hand each card says how likely your tiles are to build it, so you can explore hands you would not normally try.",
        picture: () =>
          row(
            el("span", "guide-search", "All hands"),
            icon('<circle cx="21" cy="21" r="11"/><path d="M29 29l11 11"/>'),
          ),
      },
      {
        title: "Practice",
        text: "On the start screen: name the hand, find the winning tile, or pick the best aim for a dealt hand. Your streak and the hands you missed are kept on this device; missed ones come back sooner.",
        picture: () => row(ghost("Name the hand", true), ghost("Winning tile"), ghost("Best aim")),
      },
      {
        title: "After a hand",
        text: "The result shows the winning hand and every seat's change; tap a seat to see who paid what, and why. Play this hand again deals the same tiles for another try and keeps the scores from before it.",
        picture: () => row(act("Next hand", "win")),
      },
    ],
  },
  {
    name: "Singapore",
    intro: "For a Singapore game: pick Singapore mahjong on the start screen (Change style if another is picked). The table plays as in the other tabs; what differs is below. Hints, Closest hands, All hands and Practice are for Western games only for now.",
    cards: [
      {
        id: "singapore",
        title: "The aim",
        text: "Four sets and a pair, any mix of suits, as many chows as you like. To win, the hand must be worth at least 1 tai (2 at a stricter table); a hand worth nothing cannot go out.",
        picture: () =>
          tiles(
            [
              ["c2", "c3", "c4"],
              ["o6", "o7", "o8"],
              ["b5", "b5", "b5"],
              ["dG", "dG", "dG"],
              ["wS", "wS"],
            ],
            ["chow", "chow", "pung", "1 tai", "pair"],
          ),
        wide: true,
      },
      {
        title: "Tai",
        text: "Tai are doublings. A dragon pung, a pung of your seat's wind or the round's, each animal and each flower of your number is 1 tai; one-suit hands, all-pung hands and the special hands are worth more. A hand counts at most 5 tai, the limit (10 at some tables).",
        picture: () => tiles([["dR", "dR", "dR"], ["a1"], ["f1"]], ["1 tai", "1 tai", "1 tai · East"]),
      },
      {
        title: "Who pays",
        text: "At 1 tai, a discard win costs the thrower 2 units and the other two 1 each; a win from the wall costs all three 2. Every tai more doubles it: at the 5-tai limit, 32 from the thrower and 16 from each of the others. Each player starts with 200 units, and nobody is knocked out.",
        picture: () => row(el("span", "guide-step", "1 · 2 · 4 · 8 · 16 units")),
      },
      {
        title: "Animals and flowers",
        text: "Bonus tiles: one you draw is set out beside you at once and replaced from the end of the wall. Animals are 1 tai each. Flowers 1 to 4 belong to East, South, West and North; yours is 1 tai, the others nothing.",
        picture: () => tiles([["a1", "a2", "a3", "a4"], ["f1", "s1"]], ["animals", "East's flowers"]),
      },
      {
        id: "instant",
        title: "Paid at once",
        text: "Some things are paid the moment they happen, by each of the other three, win or lose: a bite (Cat and Mouse, Rooster and Centipede, or both flowers of your number) 2 units, or 4 if it was in the tiles you were dealt; all four animals, or the four flowers of one colour, 4 units. A banner shows who paid what.",
        picture: () => tiles([["a1", "a2"], ["a3", "a4"], ["f1", "f2", "f3", "f4"]], ["bite", "bite", "set"]),
        wide: true,
      },
      {
        title: "Kongs",
        text: "Every kong is paid at once: 2 units from each player, 4 for one you held concealed. It is not paid again at the end. A fourth tile added to your pung can be robbed: a player who wins on that tile takes it.",
        picture: () => act("Kong", "claim", ["b7"]),
      },
      {
        title: "Missed tiles",
        text: "Let a tile go by that you could have won on or punged, and you cannot take that same tile from another discard, to win or to pung, until your own next turn; drawing it yourself still wins. The same holds for a tile you threw away yourself.",
        picture: () => row(act("Pass", "pass"), act("Mah Jong", "win")),
      },
      {
        id: "pay-all",
        title: "Paying for all",
        text: "Throw the tile that finishes a dangerous display, such as the third dragon to a player showing two dragon pungs or the fourth wind to one showing three, and if that player wins you pay the whole win alone. Late in the hand a tile nobody has seen yet is risky too: with 5 or fewer tiles left, one that wins a hand makes you pay it all; with 7 or fewer, one that is konged makes you pay the whole kong.",
        picture: () => tiles([["dR", "dR", "dR"], ["dG", "dG", "dG"], ["dW"]], ["shown", "shown", "risky"]),
        wide: true,
      },
      {
        title: "The end of the wall",
        text: "The last 15 tiles are never drawn, and the wall counter leaves them out. When only they are left and nobody has won, the hand is drawn: the same dealer deals again, unless someone made a kong in it.",
        picture: deadWallPicture,
      },
      {
        title: "House rules",
        text: "Settings, Rules: a hand needs at least 1 tai to win, or 2; the limit is 5 tai, or 10; each player starts with 200 units, or more. A change starts with your next new game. In a room, the player who starts the game brings their rules.",
        picture: () => row(ghost("1 tai", true), ghost("2 tai")),
      },
      {
        title: "The whole rule sheet",
        text: "Every hand, its tai and every payment, with the house rules, in the Singapore rule sheet (a PDF).",
        picture: rulesLink,
      },
    ],
  },
  {
    name: "More",
    cards: [
      {
        title: "Start screen",
        text: "Every visit opens it. First it asks which mahjong you play: each style is its own game, with its own rules. Then that style's home: Continue a saved game, Play vs bots at a level of your choice, Play with friends, Practice, and links to this guide, all hands and Settings. Change style picks another; the chip under the menu always names the style on the table. Menu, then Main menu, brings it back.",
        picture: () => row(act("Continue", "win"), act("Play", "claim")),
      },
      {
        title: "Play with friends",
        text: "Start a room and share its four-letter code or link; up to four people, each on their own phone. Empty seats, and seats of anyone who drops out, are played by bots. A timer pill shows the time left to move.",
        picture: () => row(act("New room", "win"), el("span", "guide-search", "Code")),
      },
      {
        title: "Hands in play",
        text: "Settings, Rules: All hands, the Companion's only, only the pictured ones, or Rare, which drops the easy hands. Two switches: no half-limit hands in a Goulash, and Announce fishing to win. Changes apply from the next deal.",
        picture: () => row(ghost("All", true), ghost("Companion"), ghost("Rare")),
      },
      {
        title: "Table settings",
        text: "Settings, Table: sound, tile numbers (a large rank, wind or dragon letter in each tile's corner, for those who don't read the characters; off gives clean tiles), large discards (the latest at twice the size), and discards in Rows, which show who threw what, or a Pile like a real table. Game has pace, table animations and the bots' level.",
        picture: () => row(ghost("Rows", true), ghost("Pile")),
      },
      {
        title: "Style",
        text: "Settings, Style: pick a theme, Modern, Midnight, Sakura or Casino, or mix your own table felt, tile backs, faces and fronts, room and button colours. The table changes at once; Reset style brings back Modern.",
        picture: () => row(ghost("Modern", true), ghost("Midnight"), ghost("Sakura")),
      },
      {
        title: "The menu",
        text: "Calls, Sort and Hints switch on and off; a green light is on. Settings has everything else, with a button to reset it all.",
        picture: () => row(ghost("Calls", true), ghost("Hints", true), ghost("Settings")),
      },
      {
        title: "Saving",
        text: "The game saves after every move, on this device only, and picks up where you left off.",
        picture: () => icon('<path d="M10 8h22l6 6v26H10z"/><path d="M16 8v10h14V8M16 40V28h16v12"/>'),
      },
      {
        title: "On your phone",
        text: "Play with the phone on its side. Add it to the home screen (iPhone: Share; Android: the browser menu) and it runs full screen and offline.",
        picture: () => icon('<rect x="6" y="14" width="36" height="20" rx="4"/><path d="M36 21v6"/>'),
      },
      {
        title: "Report a problem",
        text: "Settings, More, then Report a problem: add a line if you like and Send. It goes to the developers with the build, your device and this game's moves; no name or account.",
        picture: () => icon('<path d="M10 10h28v20H22l-8 7v-7h-4z"/><path d="M24 15v7M24 26v.5"/>'),
      },
      {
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
      },
    ],
  },
];

/* --------------------------------------------------------- the sheet */

let current = 0;

function showTab(index: number): void {
  current = index;
  const tabs = $("#guide-tabs");
  [...tabs.children].forEach((tab, i) => {
    tab.setAttribute("aria-selected", String(i === index));
    (tab as HTMLElement).tabIndex = i === index ? 0 : -1;
  });
  const body = $("#guide-body");
  body.replaceChildren();
  const tab = TABS[index]!;
  if (tab.intro) body.append(el("p", "guide-intro", tab.intro));
  const grid = el("div", "guide-grid");
  // A card with `when` shows only where it holds (the keyboard card: only with a mouse).
  for (const card of tab.cards.filter((item) => item.when === undefined || item.when())) {
    const box = el("section", `guide-card-item${card.wide ? " guide-wide" : ""}`);
    if (card.id) box.id = `guide-${card.id}`;
    const picture = el("div", "guide-picture");
    picture.append(card.picture());
    box.append(picture, el("h3", "", card.title), el("p", "", card.text));
    grid.append(box);
  }
  body.append(grid);
  if (index < TABS.length - 1) {
    const next = el("button", "guide-next");
    next.type = "button";
    next.textContent = `Next: ${TABS[index + 1]!.name} ›`;
    next.addEventListener("click", () => {
      showTab(index + 1);
      (tabs.children[index + 1] as HTMLElement).focus({ preventScroll: true });
    });
    body.append(next);
  }
  // .guide-body is the element that scrolls; .guide-card is not.
  $("#guide-body").scrollTop = 0;
}

function build(): void {
  const tabs = $("#guide-tabs");
  if (tabs.childElementCount > 0) return;
  TABS.forEach((tab, index) => {
    const button = el("button", "guide-tab", tab.name);
    button.type = "button";
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => showTab(index));
    tabs.append(button);
  });
  tabs.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    const index = (current + step + TABS.length) % TABS.length;
    showTab(index);
    (tabs.children[index] as HTMLElement).focus();
  });
}

/**
 * The rules the guide is opened for: the game on the table, or on the start
 * screen the Rules chosen there.
 */
function styleInView(): string {
  const start = $maybe("#start");
  if (start !== null && !start.hidden) return gameStyle.id;
  return state.payload?.style ?? gameStyle.id;
}

/**
 * Open the guide at the card whose `id` is given ("keyboard", from the
 * keyboard tip), scrolled into view. Without one (a click handler passes its
 * event) it opens at the first tab, or at the Singapore tab when Singapore is
 * the game being played or chosen.
 */
export function openGuide(cardId?: unknown): void {
  build();
  const id = typeof cardId === "string" ? cardId : styleInView() === "singapore" ? "singapore" : null;
  const at = id === null ? -1 : TABS.findIndex((tab) => tab.cards.some((card) => card.id === id));
  showTab(Math.max(0, at));
  $("#help-sheet").hidden = false;
  $("#help-close").focus();
  if (at >= 0) $maybe(`#guide-${id}`)?.scrollIntoView({ block: "nearest" });
}
