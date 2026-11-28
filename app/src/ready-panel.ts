/**
 * The waits panel (`#waits`): what your hand is waiting on, as a ready hand
 * shows in riichi apps. One cell per tile: what it pays on top, the tile, the
 * copies you have not seen below; nothing else, so the box stays low. A tile
 * that completes the hand but wins nothing reads "No win" on top. It stands
 * just above your hand, over the tile you have lifted (the waits its throw
 * would leave), or over the middle of the row while you wait. The words come
 * from `ready.ts`.
 */

import { faceChip } from "./shared.ts";
import { readyHeading, type ReadyModel, type ReadyRow } from "./ready.ts";

let shown: string | null = null;

function span(className: string, text: string): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

function cell(row: ReadyRow): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "waits-tile";
  if (row.tag !== null) item.classList.add(`waits-${row.tag}`);
  if (row.left === 0) item.classList.add("waits-dead");
  item.append(span("waits-value", row.tag === "no-win" ? "No win" : (row.value ?? "")));
  const face = faceChip(row.tile);
  face.classList.add("waits-face");
  item.append(face);
  item.append(span("waits-left", `${row.left} left`));
  return item;
}

/** Spoken summary: the heading and each tile with its value, tag and copies left. */
function spoken(model: ReadyModel): string {
  const tiles = model.rows.map((row) => [row.tile, row.tag === "no-win" ? "no win" : row.value, row.note, `${row.left} left`].filter(Boolean).join(", "));
  return `${readyHeading(model)}: ${tiles.join("; ")}`;
}

/**
 * Show the panel for `model` centred over `anchor.x` (kept inside the
 * screen) and just above `anchor.top`, the tiles' top edge, or hide it (null model).
 */
export function renderReady(panel: HTMLElement, model: ReadyModel | null, anchor: { x: number; top: number } | null): void {
  if (model === null) {
    panel.hidden = true;
    panel.replaceChildren();
    shown = null;
    return;
  }
  const key = JSON.stringify(model);
  panel.hidden = false;
  if (key !== shown) {
    shown = key;
    panel.classList.toggle("waits-none", !model.wins);
    const list = document.createElement("ol");
    list.className = "waits-tiles";
    list.append(...model.rows.map(cell));
    panel.replaceChildren(list);
    panel.setAttribute("aria-label", spoken(model));
  }
  const width = panel.offsetWidth;
  const page = document.documentElement.clientWidth;
  const margin = 12;
  const centre = anchor?.x ?? page / 2;
  const left = Math.max(margin, Math.min(page - width - margin, centre - width / 2));
  panel.style.left = `${Math.round(left)}px`;
  panel.style.bottom = anchor === null ? "" : `${Math.round(window.innerHeight - anchor.top + 8)}px`;
}
