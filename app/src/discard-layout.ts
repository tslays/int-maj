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
  // A style whose discards lie in ordered rows by its rules (Riichi) puts the choice away: rows, whatever was chosen.
  let locked = false;
  const listeners: ((id: DiscardLayout) => void)[] = [];

  return {
    get id(): DiscardLayout {
      return locked ? "rows" : id;
    },
    get pile() {
      return !locked && id === "pile";
    },
    /** True while the game's style allows rows only: Settings does not offer the pile. */
    get locked() {
      return locked;
    },
    /** Allow rows only (or the choice again); the table re-lays its discards when that changes the layout. */
    lock(value: boolean): void {
      if (value === locked) return;
      const before = this.id;
      locked = value;
      if (this.id !== before) for (const listener of listeners) listener(this.id);
    },
    /** Switch the layout and remember it; the table re-lays its discards at once. */
    set(value: string): void {
      if (!(DISCARD_LAYOUTS as readonly string[]).includes(value) || value === id) return;
      const before = this.id;
      id = value as DiscardLayout;
      stored.write(id);
      if (this.id !== before) for (const listener of listeners) listener(this.id);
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
