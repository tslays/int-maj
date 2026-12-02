/**
 * Go deeper: where a player who has learnt the basics reads on
 * (`docs/LEARNING.md`, "The player's journey"). Western plays by two books,
 * named here by full title, authors and ISBN exactly as their own title and
 * copyright pages print them (the private `tslays/int-maj-rules`,
 * `rules/pages/illustrated/p01-p02`, `rules/pages/companion/p02-p03`).
 * Plain text only: no covers, no quotations, no shop links.
 *
 * Shown on the course's end card and at the foot of How to play's Rules tabs.
 */

export interface Book {
  readonly title: string;
  readonly authors: string;
  readonly isbn: string;
}

/** Each style's books; a style with none shows no Go deeper. */
export const BOOKS: Readonly<Record<string, readonly Book[]>> = {
  western: [
    { title: "The Game of Mah Jong Illustrated", authors: "Patricia A. Thompson and Betty Maloney", isbn: "978-0-8641-7302-7" },
    { title: "The Mah Jong Player's Companion", authors: "Patricia A. Thompson and Betty Maloney", isbn: "978-0-8641-7891-6" },
  ],
};

/** The Go deeper block for a style: its books as plain text, or null. */
export function goDeeper(style: string): HTMLElement | null {
  const books = Object.hasOwn(BOOKS, style) ? BOOKS[style]! : [];
  if (books.length === 0) return null;
  const box = document.createElement("section");
  box.className = "go-deeper";
  const head = document.createElement("h3");
  head.textContent = "Go deeper";
  const lede = document.createElement("p");
  lede.textContent = "The game here plays by these two books, the Companion where the two differ:";
  const list = document.createElement("ul");
  for (const book of books) {
    const item = document.createElement("li");
    const title = document.createElement("i");
    title.textContent = book.title;
    item.append(title, `, ${book.authors}. ISBN ${book.isbn}`);
    list.append(item);
  }
  box.append(head, lede, list);
  return box;
}
