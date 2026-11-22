/**
 * Phone discards: how a phone helps you follow the discards, one choice of
 * three (on phones only; tablets and computers keep the plain table).
 *
 * - `large` (the default): large discards. The latest discard shows its face
 *   at twice the size, and the view stays where you put it, so your hand is
 *   always there to sort and read (`board-round.ts`).
 * - `zoom`: auto zoom. Your throw swings the table into the top-down view of
 *   the ponds, and your hand comes back when the table needs you
 *   (`auto-zoom.ts`).
 * - `off`: neither; the plain table, as on a tablet.
 *
 * A preference kept on the device, safe with missing, refusing or garbled
 * storage. It replaces the earlier Large discards switch: a player who had
 * turned that off keeps it off; everyone else keeps large discards.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const PHONE_DISCARDS_KEY = "int-maj.phone-discards";
/** The earlier Large discards switch ("on" or "off"), read once to carry the choice over. */
export const LARGE_DISCARDS_KEY = "int-maj.large-discards";
export const PHONE_DISCARDS = ["large", "zoom", "off"] as const;
export type PhoneDiscards = (typeof PHONE_DISCARDS)[number];
const DEFAULT: PhoneDiscards = "large";
const isPhoneDiscards = (value: string | null): value is PhoneDiscards => (PHONE_DISCARDS as readonly (string | null)[]).includes(value);

export function createPhoneDiscards({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(PHONE_DISCARDS_KEY, storage);
  const read = stored.read();
  const earlier = storedString(LARGE_DISCARDS_KEY, storage).read();
  let id: PhoneDiscards = isPhoneDiscards(read) ? read : earlier === "off" ? "off" : DEFAULT;
  const listeners: ((id: PhoneDiscards) => void)[] = [];

  return {
    get id() {
      return id;
    },
    /** Large discards: the latest discard's face at twice the size. */
    get large() {
      return id === "large";
    },
    /** Auto zoom: the top-down view after your throw, your hand back when you are needed. */
    get zoom() {
      return id === "zoom";
    },
    /** Pick one and remember it; the table follows at once. */
    set(value: string): void {
      if (!isPhoneDiscards(value) || value === id) return;
      id = value;
      stored.write(id);
      for (const listener of listeners) listener(id);
    },
    /** Back to large discards, the default. */
    reset(): void {
      this.set(DEFAULT);
    },
    onChange(listener: (id: PhoneDiscards) => void): void {
      listeners.push(listener);
    },
  };
}

export const phoneDiscards = createPhoneDiscards();
