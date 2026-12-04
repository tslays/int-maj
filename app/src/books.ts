/**
 * Go deeper: where a player who has learnt the basics reads on
 * (`docs/LEARNING.md`, "The player's journey"). Western plays by two books,
 * named here by full title, authors and ISBN exactly as their own title and
 * copyright pages print them (the private `tslays/int-maj-rules`,
 * `rules/pages/illustrated/p01-p02`, `rules/pages/companion/p02-p03`).
 * Plain text only: no covers, no quotations, no shop links.
 *
 * Singapore plays by the club rule sheet instead: one PDF, linked as it is
 * (`rule-sheet.ts`), with no copy of it in the app.
 *
 * Shown on the course's end card and at the foot of How to play's Rules tabs.
 */

import { RIICHI_RULES_URL, SINGAPORE_RULES_URL } from "./rule-sheet.ts";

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

/** A style that plays by a rule sheet: its link and the line that introduces it. */
export interface RuleSheet {
  readonly lede: string;
  readonly label: string;
  readonly url: string;
}

/** Each style's rule sheet, where it has one instead of books. */
export const RULE_SHEETS: Readonly<Record<string, RuleSheet>> = {
  singapore: {
    lede: "Every hand, its tai and every payment, with the house rules, in the club's rule sheet:",
    label: "Singapore rules (PDF)",
    url: SINGAPORE_RULES_URL,
  },
  riichi: {
    lede: "Every rule, yaku and payment, with the presets, in the club's rule sheet:",
    label: "Riichi rules (PDF)",
    url: RIICHI_RULES_URL,
  },
};

/** The Go deeper block for a style: its books as plain text, or its rule sheet; null for neither. */
export function goDeeper(style: string): HTMLElement | null {
  const books = Object.hasOwn(BOOKS, style) ? BOOKS[style]! : [];
  const sheet = Object.hasOwn(RULE_SHEETS, style) ? RULE_SHEETS[style]! : null;
  if (books.length === 0 && sheet === null) return null;
  const box = document.createElement("section");
  box.className = "go-deeper";
  const head = document.createElement("h3");
  head.textContent = "Go deeper";
  if (books.length === 0 && sheet !== null) {
    const lede = document.createElement("p");
    lede.textContent = sheet.lede;
    const link = document.createElement("a");
    link.className = "ghost guide-link";
    link.href = sheet.url;
    link.target = "_blank";
    link.rel = "noopener";
    const label = document.createElement("span");
    label.textContent = sheet.label;
    link.append(label);
    box.append(head, lede, link);
    return box;
  }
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
