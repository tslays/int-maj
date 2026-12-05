/**
 * Tile numbers: whether tiles print a large rank (1-9), wind letter or dragon
 * letter (R, G, W) in their corner, for players who do not read the characters.
 * Three choices: "all" (every tile), "hand" (only the tiles of your own hand,
 * so the discards, melds and dora indicators stay clean and large, which reads
 * best on a landscape phone; the default) and "off". A preference kept on the
 * device, safe with missing, refusing or garbled storage.
 *
 * It used to be on or off: an old "on" is read as "all", an old "off" as "off"
 * (those players chose it), and nothing stored (never touched) is the new default.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const TILE_NUMBERS_KEY = "int-maj.tile-numbers";
export const TILE_NUMBER_MODES = ["all", "hand", "off"] as const;
export type TileNumberMode = (typeof TILE_NUMBER_MODES)[number];
export const DEFAULT_TILE_NUMBERS: TileNumberMode = "hand";

/** What a stored value means: the three words, the old "on" (all), anything else the default. */
export function readTileNumberMode(value: string | null): TileNumberMode {
  if (value === "on") return "all";
  return (TILE_NUMBER_MODES as readonly string[]).includes(value ?? "") ? (value as TileNumberMode) : DEFAULT_TILE_NUMBERS;
}

export function createTileNumbers({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(TILE_NUMBERS_KEY, storage);
  let mode = readTileNumberMode(stored.read());
  const listeners: ((mode: TileNumberMode) => void)[] = [];

  return {
    get mode(): TileNumberMode {
      return mode;
    },
    /** Whether a tile shows its number: `inHand` is true for the tiles of your own hand. */
    shows(inHand: boolean): boolean {
      return mode === "all" || (mode === "hand" && inHand);
    },
    /** Choose a mode and remember it; the table follows at once. Unknown words are ignored. */
    set(value: string): void {
      if (!(TILE_NUMBER_MODES as readonly string[]).includes(value) || value === mode) return;
      mode = value as TileNumberMode;
      stored.write(mode);
      for (const listener of listeners) listener(mode);
    },
    /** Back to the default, "hand". */
    reset(): void {
      this.set(DEFAULT_TILE_NUMBERS);
    },
    onChange(listener: (mode: TileNumberMode) => void): void {
      listeners.push(listener);
    },
  };
}

export const tileNumbers = createTileNumbers();
