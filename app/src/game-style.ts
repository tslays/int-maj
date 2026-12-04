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
  /** What the style is about, in a few words. */
  readonly tagline: string;
  /** Who should pick it. */
  readonly pickIf: string;
  /** Two or three short facts, shown as chips on its card. */
  readonly facts: readonly string[];
  /** A style still being tested says so ("Alpha"); a finished one has none. */
  readonly status: string | null;
  /** Three tile faces that stand for the style (`data-face` keys). */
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
    tagline: "Special hands, doubles and the Goulash, by the book",
    pickIf: "You learnt from a boxed set and its rule book",
    facts: ["144 tiles", "Special hands", "Points"],
    status: null,
    emblem: ["wE", "dR", "f1"],
    accent: "#e5a12f",
  },
  {
    id: "singapore",
    label: "Singapore",
    name: "Singapore mahjong",
    kicker: "Singapore mahjong · tai and instant payments",
    tagline: "Tai, animals and instant payments",
    pickIf: "You play with family and friends in Singapore or Malaysia",
    facts: ["148 tiles", "4 animals", "Paid on the spot"],
    status: null,
    emblem: ["a1", "dG", "f2"],
    accent: "#ef6a55",
  },
  {
    id: "riichi",
    label: "Riichi",
    name: "Riichi mahjong",
    kicker: "Riichi mahjong · yaku, dora and riichi",
    tagline: "Riichi, dora and furiten",
    pickIf: "You play the Japanese game, online or at a club",
    facts: ["136 tiles", "Needs a yaku", "25,000 points"],
    status: "Alpha",
    emblem: ["dR", "o0", "wE"],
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
