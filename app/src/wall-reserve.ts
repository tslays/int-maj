/**
 * The end of the wall (#370): how the last tiles that are never drawn
 * (Singapore keeps 15, S-017) show on the wall. Dimmed (the default), set
 * apart by a small gap, or not marked at all, as on a real table. A
 * preference kept on the device, like the discard layout; safe with missing,
 * refusing or garbled storage. It changes only how the wall looks, and only
 * where a style keeps tiles back (Western keeps none).
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const WALL_RESERVE_KEY = "int-maj.wall-reserve";
export const WALL_RESERVE_MARKS = ["dim", "gap", "off"] as const;
export type WallReserveMark = (typeof WALL_RESERVE_MARKS)[number];

const isMark = (value: unknown): value is WallReserveMark => (WALL_RESERVE_MARKS as readonly unknown[]).includes(value);

export function createWallReserve({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(WALL_RESERVE_KEY, storage);
  const saved = stored.read();
  let id: WallReserveMark = isMark(saved) ? saved : "dim";
  const listeners: ((id: WallReserveMark) => void)[] = [];

  return {
    get id() {
      return id;
    },
    /** Switch the mark and remember it; the wall shows it at once. */
    set(value: string): void {
      if (!isMark(value) || value === id) return;
      id = value;
      stored.write(id);
      for (const listener of listeners) listener(id);
    },
    /** Back to dimmed, the default. */
    reset(): void {
      this.set("dim");
    },
    onChange(listener: (id: WallReserveMark) => void): void {
      listeners.push(listener);
    },
  };
}

export const wallReserve = createWallReserve();
