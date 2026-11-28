/**
 * Show waits: whether the waits panel tells you what your hand is waiting on
 * (the tiles that win it, how many are left and what each one wins), and
 * previews it on a lifted tile. On by default; its own setting, apart from
 * Hints, because a player who wants no hand suggestions may still want to see
 * a ready hand, as riichi apps show it. Kept on the device, safe with missing,
 * refusing or garbled storage.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const SHOW_WAITS_KEY = "int-maj.waits";

export function createShowWaits({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(SHOW_WAITS_KEY, storage);
  let on = stored.read() !== "off";
  const listeners: ((on: boolean) => void)[] = [];

  return {
    get on() {
      return on;
    },
    /** Turn the panel on or off and remember it; the table follows at once. */
    set(value: boolean): void {
      on = Boolean(value);
      stored.write(on ? "on" : "off");
      for (const listener of listeners) listener(on);
    },
    /** Back to on, the default. */
    reset(): void {
      this.set(true);
    },
    onChange(listener: (on: boolean) => void): void {
      listeners.push(listener);
    },
  };
}

export const showWaits = createShowWaits();
