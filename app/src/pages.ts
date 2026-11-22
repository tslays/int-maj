/**
 * Page citations, always with the book's name. The table cites two books
 * that number their pages independently - *The Game of Mah Jong Illustrated*
 * and *The Mah Jong Player's Companion* - so a bare "p. 38" would send a
 * player to the wrong book half the time. Pure words, no browser.
 */

const BOOKS: readonly (readonly ["illustrated" | "companion", string])[] = [
  ["illustrated", "Illustrated"],
  ["companion", "Companion"],
];

/** "Illustrated p. 38", "Companion pp. 10, 27". */
export function citePages(book: string, pages: readonly number[]): string {
  return `${book} ${pages.length > 1 ? "pp." : "p."} ${pages.join(", ")}`;
}

/**
 * Every book a hand is printed in, the primary book first:
 * "Illustrated p. 38 · Companion pp. 10, 27". Empty when there is no page.
 * A table playing with the Companion's hands only has no use for the other
 * book, so `companionOnly` leaves the Illustrated out.

 */
export function bookPages(
  pages: { illustrated?: readonly number[]; companion?: readonly number[] } | null | undefined,
  companionOnly = false,
): string {
  return BOOKS.filter(([key]) => !(companionOnly && key === "illustrated") && (pages?.[key]?.length ?? 0) > 0)
    .map(([key, name]) => citePages(name, pages?.[key] ?? []))
    .join(" · ");
}

/**
 * A hand's printed sample pictures, as a Companion-only table sees them: the
 * Illustrated book's pictures are dropped, and a picture both books print
 * keeps only its Companion source.

 */
export function visibleSamples<T extends { readonly sources: readonly { book: string; page: number }[] }>(
  samples: readonly T[],
  companionOnly: boolean,
): T[] {
  if (!companionOnly) return [...samples];
  const out: T[] = [];
  for (const sample of samples) {
    const sources = sample.sources.filter((source) => source.book.includes("Companion"));
    if (sources.length > 0) out.push({ ...sample, sources });
  }
  return out;
}
