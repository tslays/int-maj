/**
 * Your furiten, as one small tag beside your hand: while you are furiten you cannot win on a discard, only on your own draw,
 * and you should see why Ron is not offered. The tag is a button. Hover it (a mouse) or tap it (a finger, a key) and a card says
 * exactly why you are furiten now, what that means and how it ends (`furitenCard`, from the engine's facts). A tap on the tag
 * keeps the card open, a tap anywhere else or Escape closes it, and it follows the table while open. The honba and the riichi
 * deposits are on the console (`stage.ts`), who is in riichi is the stick in each seat's slot (`board-sticks.ts`), and the
 * dora indicators are turned up on the dead wall itself (`board-wall.ts`), so nothing else is put over the table. Other styles
 * leave the tag hidden.
 */

import type { StatePayload } from "engine";
import { furitenCard, type FuritenLine } from "./riichi-facts.ts";
import { $maybe, faceChip } from "./shared.ts";

let current: StatePayload | null = null;
let pinned = false;
let hovered = false;
let wired = false;

function line(parts: FuritenLine): HTMLParagraphElement {
  const element = document.createElement("p");
  for (const part of parts) {
    if (typeof part === "string") element.append(part);
    else {
      const chip = faceChip(part.tile);
      chip.classList.add("furiten-chip");
      element.append(chip);
    }
  }
  return element;
}

function section(label: string, lines: readonly (FuritenLine | string)[]): HTMLElement {
  const element = document.createElement("section");
  const heading = document.createElement("h3");
  heading.textContent = label;
  element.append(heading, ...lines.map((entry) => line(typeof entry === "string" ? [entry] : entry)));
  return element;
}

/** Draw the card for the payload (nothing when you are not furiten). */
function render(): void {
  const card = $maybe("#furiten-card");
  if (card === null) return;
  const facts = current === null || current.outcome !== null || current.view.phase === "finished" ? null : furitenCard(current);
  if (facts === null) {
    card.replaceChildren();
    return;
  }
  const title = document.createElement("h2");
  title.textContent = "Furiten";
  card.replaceChildren(title, section("Why", facts.why), section("What it means", [facts.means]), section("How it ends", facts.out));
}

/** Show or hide the card from the pinned and hovered state, and keep the tag's own state in step. */
function sync(): void {
  const tag = $maybe("#furiten-tag");
  const card = $maybe("#furiten-card");
  if (tag === null || card === null) return;
  const shown = !tag.hidden && (pinned || hovered) && card.childElementCount > 0;
  card.hidden = !shown;
  tag.setAttribute("aria-expanded", String(shown));
  tag.classList.toggle("open", shown);
}

function wire(tag: HTMLElement): void {
  if (wired) return;
  wired = true;
  // A mouse hovers; a finger (or a key) taps. A touch also fires mouse events after it, so only a real mouse counts here.
  tag.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    hovered = true;
    sync();
  });
  tag.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse") return;
    hovered = false;
    sync();
  });
  tag.addEventListener("click", () => {
    pinned = !pinned;
    sync();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!pinned) return;
    const target = event.target as Node | null;
    if (target !== null && (tag.contains(target) || $maybe("#furiten-card")?.contains(target))) return;
    pinned = false;
    sync();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !pinned) return;
    pinned = false;
    sync();
  });
}

/** Show the tag for this payload (hidden in another style's game and when you are not furiten); an open card is redrawn. */
export function showFuriten(payload: StatePayload | null): void {
  const tag = $maybe("#furiten-tag");
  if (tag === null) return;
  wire(tag);
  current = payload;
  // Not while the hand is over: the result card is what to read then.
  const over = payload !== null && (payload.outcome !== null || payload.view.phase === "finished");
  const facts = payload === null || over ? null : furitenCard(payload);
  tag.hidden = facts === null;
  if (facts === null) {
    pinned = false;
    hovered = false;
  }
  render();
  sync();
}
