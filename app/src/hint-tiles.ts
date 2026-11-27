/**
 * Small pieces of the hand sheets that name tiles: a chip with a label, the
 * words for a tile, and a fan of tiles with how many copies are left unseen.
 * Shared by the Western sheet (`hints.ts`) and the Singapore one
 * (`hints-singapore.ts`).
 */

import { faceChip } from "./shared.ts";

/** A small value chip: a muted label and the words. */
export function factChip(label: string | null, words: string): HTMLSpanElement {
  const chip = document.createElement("span");
  chip.className = "detail-fact";
  if (label !== null) {
    const tag = document.createElement("small");
    tag.textContent = label;
    chip.append(tag);
  }
  chip.append(words);
  return chip;
}

/** The words for a tile key ("c1" is "1 character"), for a sentence about the player's own tiles. */
export function tileWords(key: string): string {
  const suit = ({ c: "character", o: "circle", b: "bamboo" } as Record<string, string>)[key[0] ?? ""];
  if (suit !== undefined) return `${key.slice(1)} ${suit}`;
  const wind = ({ E: "East wind", S: "South wind", W: "West wind", N: "North wind" } as Record<string, string>)[key[1] ?? ""];
  if (key[0] === "w" && wind !== undefined) return wind;
  const dragon = ({ R: "red dragon", G: "green dragon", W: "white dragon" } as Record<string, string>)[key[1] ?? ""];
  return key[0] === "d" && dragon !== undefined ? dragon : key;
}

/**
 * A needed tile with, under it, how many copies are still out of sight (in
 * the wall or another player's hand): the evidence behind the chance. When
 * the hand needs several copies the chips overlap in a small fan, so three
 * White Dragons over a single "4" show at a glance that you need three of
 * the four still unseen. A tile whose count is not known shows the chips alone.
 */
export function withLeft(key: string, count: number, left: number | undefined): Node {
  const fan = document.createElement("span");
  fan.className = "need-fan";
  for (let copy = 0; copy < count; copy++) fan.append(faceChip(key));
  if (left === undefined) return count > 1 ? fan : fan.firstChild!;
  const stack = document.createElement("span");
  stack.className = "need-tile";
  const note = document.createElement("span");
  note.className = "need-left";
  note.textContent = String(left);
  stack.append(fan, note);
  stack.setAttribute("aria-label", `${count > 1 ? `${count} ` : ""}${tileWords(key)}${count > 1 ? "s" : ""}, ${left} left`);
  stack.setAttribute("role", "img");
  return stack;
}
