/**
 * Sort (#213): whether the game keeps your hand in order. A preference kept on
 * the device, like the sound and the pace, so it holds across hands and games.
 * With Sort off the game never re-orders the hand by itself: the tiles keep
 * the places you gave them and new ones join at the end. Dragging a tile past
 * a neighbour turns it off, and the table says so (a toast). On by default, and
 * safe with missing, refusing or garbled storage.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const SORT_KEY = "int-maj.sort";

export function createSortPref({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(SORT_KEY, storage);
  let on = stored.read() !== "off";
  const listeners: ((on: boolean, reason: string) => void)[] = [];

  return {
    get on() {
      return on;
    },
    /**
     * Turn Sort on or off and remember it. `reason` goes to the listeners:
     * "arranged" when your own drag turned it off, so the table can say so.
     */
    set(value: boolean, reason = "button"): void {
      const next = Boolean(value);
      if (next === on) return;
      on = next;
      stored.write(on ? "on" : "off");
      for (const listener of listeners) listener(on, reason);
    },
    /** Back to on, the default. */
    reset(): void {
      this.set(true);
    },
    onChange(listener: (on: boolean, reason: string) => void): void {
      listeners.push(listener);
    },
  };
}

export const sortPref = createSortPref();
