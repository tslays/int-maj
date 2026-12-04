/**
 * Which mahjong a new game is played by: Western (the books) or Singapore
 * (docs/ENGINE.md, "Styles"). It is the start screen's first question
 * ("Which mahjong do you play?", `start-styles.ts`) and is kept on the
 * device; it is sent as `style` with the next `/api/new`. A game keeps the
 * style it was dealt in, so a change shows from the next new game. A new room
 * (Play with friends) starts with it too (`online.ts`).
 *
 * Nothing is picked for a new player: until a style is chosen (`chosen`) the
 * start screen shows the styles and no Play button, so nobody starts one
 * style's game thinking it is another's. `id` still reads Western then, the
 * table's default, for the code that needs some style.
 *
 * The screen calls the choice the mahjong style, or "Rules" in a room;
 * Settings, Style is the look of the table.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";
import type { StyleId } from "engine";

export const GAME_STYLE_KEY = "int-maj.game-style";

export interface GameStyleEntry {
  readonly id: StyleId;
  /** The short name: "Singapore". */
  readonly label: string;
  /** The full name, as the start screen heads it: "Singapore mahjong". */
  readonly name: string;
  /** The room sheet's line for a room in this style. */
  readonly kicker: string;
  /** What the style is about: its one defining idea, in a few words. */
  readonly tagline: string;
  /** Why it is fun to play and learn: the draw, in a sentence. */
  readonly why: string;
  /** Three of its defining features, shown as chips on its card. */
  readonly facts: readonly string[];
  /** A style still being tested says so ("Alpha"); a finished one has none. */
  readonly status: string | null;
  /** Three tile faces that only this style has or leans on (`data-face` keys): Riichi's red fives, Singapore's animals, Western's Bouquet and Dragon. */
  readonly emblem: readonly string[];
  /** The style's own colour: its card, badge and table chip. */
  readonly accent: string;
}

export const GAME_STYLES: readonly GameStyleEntry[] = [
  {
    id: "western",
    label: "Western",
    name: "Western mahjong",
    kicker: "Western mahjong · by the book",
    tagline: "Build one of the famous special hands",
    why: "Aim for a named hand, fish for the last tile, and pay out in doubles. A drawn game turns into a Goulash.",
    facts: ["Special hands", "Fishing", "Goulash"],
    status: null,
    emblem: ["f1", "dR", "s1"],
    accent: "#e5a12f",
  },
  {
    id: "singapore",
    label: "Singapore",
    name: "Singapore mahjong",
    kicker: "Singapore mahjong · tai and instant payments",
    tagline: "Bonus tiles that pay you on the spot",
    why: "Animal pairs, flower sets and kongs pay out the moment they happen, win or not. Fast, loud and social.",
    facts: ["Animal tiles", "Instant payments", "Tai"],
    status: null,
    emblem: ["a1", "a3", "a2"],
    accent: "#ef6a55",
  },
  {
    id: "riichi",
    label: "Riichi",
    name: "Riichi mahjong",
    kicker: "Riichi mahjong · yaku, dora and riichi",
    tagline: "Declare riichi, then bet it all on one tile",
    why: "Close your hand, call riichi, and wait. Red fives and dora can turn a small hand into a big one.",
    facts: ["Riichi", "Red fives and dora", "Furiten"],
    status: "Alpha",
    emblem: ["b0", "o0", "c0"],
    accent: "#3f9fd8",
  },
];

/** The start screen's order of the styles: alphabetical by name, so a new style takes its place. */
export function stylesByName(): GameStyleEntry[] {
  return [...GAME_STYLES].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/** A style id as the room sheet names it; anything unknown reads as Western. */
export function rulesEntry(id: string | null | undefined): GameStyleEntry {
  return GAME_STYLES.find((entry) => entry.id === id) ?? GAME_STYLES[0]!;
}

/** The link a room is shared by; it names the room's rules, except Western, the default. */
export function roomLink(base: string, code: string, style: string | null | undefined): string {
  const rules = rulesEntry(style).id;
  return `${base}?room=${code}${rules === "western" ? "" : `&rules=${rules}`}`;
}

export function createGameStyle({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(GAME_STYLE_KEY, storage);
  const find = (id: string | null) => GAME_STYLES.find((entry) => entry.id === id);
  const saved = find(stored.read());
  // Nothing readable: not chosen yet; Western, the table's default, meanwhile.
  let current = saved ?? GAME_STYLES[0]!;
  let chosen = saved !== undefined;

  return {
    get id() {
      return current.id;
    },
    get entry(): GameStyleEntry {
      return current;
    },
    /** True once the player has picked a style (on this device). */
    get chosen() {
      return chosen;
    },
    /** Choose a style by id and remember it; an unknown id changes nothing. */
    set(id: string): boolean {
      const next = find(id);
      if (next === undefined) return false;
      current = next;
      chosen = true;
      stored.write(next.id);
      return true;
    },
    /** Forget the choice: the start screen asks again; Western meanwhile. */
    reset(): void {
      current = GAME_STYLES[0]!;
      chosen = false;
      stored.write("");
    },
  };
}

export const gameStyle = createGameStyle();
