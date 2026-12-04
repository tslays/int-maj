/** Hand order: characters, circles, bamboo, winds, dragons, then bonuses. Pure, so Node tests can load it. */
const SUIT_ORDER: Readonly<Record<string, number>> = { c: 0, o: 1, b: 2, w: 3, d: 4, f: 5, s: 6, a: 7 };

export function tileOrder(key: string): number {
  const suit = SUIT_ORDER[key[0] ?? ""] ?? 7;
  // A red five (b0, c0, o0, Riichi) sorts beside the plain five, just before it.
  const rank = key[1] === "0" ? 3.5 : "123456789ESWNRGW".indexOf(key[1] ?? "");
  return suit * 20 + rank;
}

/**
 * A seat's bonus tiles in the order they lie on the table: flowers, seasons,
 * then animals (Singapore; a Western seat has none).
 */
export function bonusTiles(entry: {
  readonly flowers: readonly string[];
  readonly seasons: readonly string[];
  readonly animals?: readonly string[];
}): string[] {
  return [...entry.flowers, ...entry.seasons, ...(entry.animals ?? [])].sort((a, b) => tileOrder(a) - tileOrder(b));
}
