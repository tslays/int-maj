/**
 * What the Riichi bar says, as plain data (`riichi-bar.ts` draws it): the dora
 * indicators, the honba, the riichi deposits on the table, who is in riichi
 * and your own furiten. Pure, so Node tests can load it.
 */

import type { Seat, StatePayload } from "engine";

/** What Riichi's `styleTable` holds, as the bar reads it. */
interface RiichiTable {
  readonly honba?: number;
  readonly doraIndicators?: readonly string[];
  readonly riichi?: Readonly<Record<string, { readonly double?: boolean }>>;
  readonly furiten?: boolean;
}

/** Five indicators at most (the first and four kan dora): one tile each, face down until turned. */
export const MAX_INDICATORS = 5;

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
