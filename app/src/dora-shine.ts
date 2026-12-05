/**
 * Dora shine (Settings, Table): whether Riichi's dora tiles carry a soft shine that sweeps across them now and then, in your
 * hand, the ponds and the melds, so they are known without reading the indicators. On by default; off leaves the plain
 * tiles (the indicators can always be read by tapping the dead wall or the claims sheet). A preference kept on the
 * device, like the tile numbers, and safe with missing, refusing or garbled storage. It changes only how the table looks.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const DORA_SHINE_KEY = "int-maj.dora-shine";

export function createDoraShine({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(DORA_SHINE_KEY, storage);
  let on = stored.read() !== "off";
  const listeners: ((on: boolean) => void)[] = [];

  return {
    get on() {
      return on;
    },
    /** Turn it on or off and remember it; the table follows at once. */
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

export const doraShine = createDoraShine();
