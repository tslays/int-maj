/**
 * Which rules a new game against the bots is played by: Western (the books)
 * or Singapore (docs/ENGINE.md, "Styles"). Chosen on the start screen beside
 * Play vs bots and kept on the device; it is sent as `style` with the next
 * `/api/new`. A game keeps the style it was dealt in, so a change shows from
 * the next new game. Rooms are always Western for now.
 *
 * The screen calls the choice "Rules", never "Style": Settings, Style is the
 * look of the table.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const GAME_STYLE_KEY = "int-maj.game-style";

export interface GameStyleEntry {
  readonly id: "western" | "singapore";
  readonly label: string;
  /** The start screen's line above the title. */
  readonly kicker: string;
}

export const GAME_STYLES: readonly GameStyleEntry[] = [
  { id: "western", label: "Western", kicker: "Western mahjong · by the book" },
  { id: "singapore", label: "Singapore", kicker: "Singapore mahjong · tai and instant payments" },
];

export function createGameStyle({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(GAME_STYLE_KEY, storage);
  const find = (id: string | null) => GAME_STYLES.find((entry) => entry.id === id);
  // Nothing readable: Western, the table's default.
  let current = find(stored.read()) ?? GAME_STYLES[0]!;

  return {
    get id() {
      return current.id;
    },
    get entry(): GameStyleEntry {
      return current;
    },
    /** Choose a style by id and remember it; an unknown id changes nothing. */
    set(id: string): boolean {
      const next = find(id);
      if (next === undefined) return false;
      current = next;
      stored.write(next.id);
      return true;
    },
    /** Back to Western, the default. */
    reset(): boolean {
      return this.set("western");
    },
  };
}

export const gameStyle = createGameStyle();
