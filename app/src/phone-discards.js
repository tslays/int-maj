/**
 * Phone discards: how a phone helps you follow the discards, one choice of
 * three (on phones only; tablets and computers keep the plain table).
 *
 * - `zoom` (the default): auto zoom. Your throw swings the table into the
 *   top-down view of the ponds, and your hand comes back when the table
 *   needs you (`auto-zoom.js`).
 * - `large`: large discards. The latest discard shows its face at twice the
 *   size, and the view stays where you put it (`board-round.js`).
 * - `off`: neither; the plain table, as on a tablet.
 *
 * A preference kept on the device, safe with missing, refusing or garbled
 * storage. It replaces the earlier Large discards switch: a player who had
 * turned that off keeps it off, one who had turned it back on keeps large
 * discards, and everyone else gets the new default.
 */

import { browserStorage, storedString } from "./prefs.js";

export const PHONE_DISCARDS_KEY = "int-maj.phone-discards";
/** The earlier Large discards switch ("on" or "off"), read once to carry the choice over. */
export const LARGE_DISCARDS_KEY = "int-maj.large-discards";
export const PHONE_DISCARDS = ["zoom", "large", "off"];
const DEFAULT = "zoom";

export function createPhoneDiscards({ storage = browserStorage } = {}) {
  const stored = storedString(PHONE_DISCARDS_KEY, storage);
  const read = stored.read();
  const earlier = storedString(LARGE_DISCARDS_KEY, storage).read();
  let id = PHONE_DISCARDS.includes(read) ? read : earlier === "off" ? "off" : earlier === "on" ? "large" : DEFAULT;
  const listeners = [];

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
    set(value) {
      if (!PHONE_DISCARDS.includes(value) || value === id) return;
      id = value;
      stored.write(id);
      for (const listener of listeners) listener(id);
    },
    /** Back to auto zoom, the default. */
    reset() {
      this.set(DEFAULT);
    },
    onChange(listener) {
      listeners.push(listener);
    },
  };
}

export const phoneDiscards = createPhoneDiscards();
