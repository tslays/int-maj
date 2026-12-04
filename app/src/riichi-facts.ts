/**
 * What the Riichi bar says, as plain data (`riichi-bar.ts` draws it): the honba, the riichi deposits on the table, who is in riichi
 * and your own furiten. The dora indicators are in it too, for the wall to turn up. Pure, so Node tests can load it.
 */

import type { Seat, StatePayload } from "engine";

/** What Riichi's `styleTable` holds, as the bar reads it. */
interface RiichiTable {
  readonly honba?: number;
  readonly doraIndicators?: readonly string[];
  readonly riichi?: Readonly<Record<string, { readonly double?: boolean; readonly sideways?: number | null }>>;
  /** The seat whose riichi discard has not stood yet. */
  readonly declaring?: Seat;
  readonly furiten?: boolean;
}

/** The words for what the bar shows, pure so a test can read them. */
export function barFacts(payload: StatePayload): {
  indicators: readonly string[];
  honba: number;
  deposits: number;
  riichi: readonly Seat[];
  furiten: boolean;
} | null {
  if (payload.style !== "riichi") return null;
  const table = (payload.view.styleTable ?? {}) as RiichiTable;
  return {
    indicators: table.doraIndicators ?? [],
    honba: table.honba ?? 0,
    // The deposits are 1,000 each, and the pot holds only deposits.
    deposits: Math.floor((payload.view.pot ?? 0) / 1000),
    riichi: Object.keys(table.riichi ?? {}) as Seat[],
    furiten: table.furiten === true,
  };
}

/**
 * Which discard of each seat lies sideways (its index among the seat's
 * discards on the table): the tile a riichi was declared with. While the
 * declaration is still to stand (the tile may yet be won on) it is the seat's
 * last discard; once riichi stands it is the index the engine recorded, or
 * none yet when that tile was called away (the seat's next discard is turned
 * instead). Pure, so Node tests can load it.
 */
export function sidewaysAt(payload: StatePayload): Partial<Record<Seat, number>> {
  if (payload.style !== "riichi") return {};
  const table = (payload.view.styleTable ?? {}) as RiichiTable;
  const out: Partial<Record<Seat, number>> = {};
  for (const entry of payload.table) {
    const count = entry.discards.length;
    const stood = table.riichi?.[entry.seat]?.sideways;
    const at = table.declaring === entry.seat ? count - 1 : stood;
    if (typeof at === "number" && at >= 0 && at < count) out[entry.seat] = at;
  }
  return out;
}
