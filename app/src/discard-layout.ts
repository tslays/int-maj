/**
 * Discard layout (#122): each seat's discards in rows in front of it (the
 * default, easy to read on a phone), or one shared pile in the middle, the
 * way a real table plays, where nothing shows who threw what or when
 * (`pile.ts`). A preference kept on the device, like the sound and the pace;
 * safe with missing, refusing or garbled storage. It changes only how the
 * table looks, never the game.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const DISCARD_LAYOUT_KEY = "int-maj.discard-layout";
export const DISCARD_LAYOUTS = ["rows", "pile"] as const;
export type DiscardLayout = (typeof DISCARD_LAYOUTS)[number];

export function createDiscardLayout({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(DISCARD_LAYOUT_KEY, storage);
  let id: DiscardLayout = stored.read() === "pile" ? "pile" : "rows";
  const listeners: ((id: DiscardLayout) => void)[] = [];

  return {
    get id() {
      return id;
    },
    get pile() {
      return id === "pile";
    },
    /** Switch the layout and remember it; the table re-lays its discards at once. */
    set(value: string): void {
      if (!(DISCARD_LAYOUTS as readonly string[]).includes(value) || value === id) return;
      id = value as DiscardLayout;
      stored.write(id);
      for (const listener of listeners) listener(id);
    },
    /** Back to rows, the default. */
    reset(): void {
      this.set("rows");
    },
    onChange(listener: (id: DiscardLayout) => void): void {
      listeners.push(listener);
    },
  };
}

export const discardLayout = createDiscardLayout();
