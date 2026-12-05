/**
 * Which point sticks a Riichi table pays with and shows (Settings, Table: Point
 * sticks): the coloured club set with its green 500 (the default), or the classic white set
 * (`tenbou.ts`, `sticks.ts`). A preference kept on the device, like the sound
 * and the pace; safe with missing, refusing or garbled storage. It changes only
 * how the table looks and which sticks a payment is shown in, never the game.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";
import type { TenbouLook } from "./tenbou.ts";

export const TENBOU_LOOK_KEY = "int-maj.tenbou-look";
export const TENBOU_LOOKS = ["classic", "coloured"] as const satisfies readonly TenbouLook[];

export function createTenbouLook({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(TENBOU_LOOK_KEY, storage);
  let id: TenbouLook = stored.read() === "classic" ? "classic" : "coloured";
  const listeners: ((id: TenbouLook) => void)[] = [];

  return {
    get id(): TenbouLook {
      return id;
    },
    /** Switch the look and remember it; the table shows its sticks again at once. */
    set(value: string): void {
      if (!(TENBOU_LOOKS as readonly string[]).includes(value) || value === id) return;
      id = value as TenbouLook;
      stored.write(id);
      for (const listener of listeners) listener(id);
    },
    /** Back to the coloured set, the default. */
    reset(): void {
      this.set("coloured");
    },
    onChange(listener: (id: TenbouLook) => void): void {
      listeners.push(listener);
    },
  };
}

export const tenbouLook = createTenbouLook();
