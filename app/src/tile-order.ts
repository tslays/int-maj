/** Hand order: characters, circles, bamboo, winds, dragons, then bonuses. Pure, so Node tests can load it. */
const SUIT_ORDER: Readonly<Record<string, number>> = { c: 0, o: 1, b: 2, w: 3, d: 4, f: 5, s: 6 };

export function tileOrder(key: string): number {
  const suit = SUIT_ORDER[key[0] ?? ""] ?? 7;
  const rank = "123456789ESWNRGW".indexOf(key[1] ?? "");
  return suit * 20 + rank;
}
