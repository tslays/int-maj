/**
 * The waits panel (`#waits`): what your hand is waiting on, as a ready hand
 * shows in riichi apps. One cell per tile: what it pays on top, the tile, the
 * copies you have not seen below; nothing else, so the box stays low. A tile
 * that completes the hand but wins nothing reads "No win" on top. It stands
 * just above your hand, over the tile you have lifted (the waits its throw
 * would leave). A tile that only wins
 * when you draw it carries a small navy tab saying so; nothing is faded. The words come
 * from `ready.ts`.
 */

import { faceChip } from "./shared.ts";
import { readyHeading, type ReadyModel, type ReadyRow } from "./ready.ts";

let shown: string | null = null;

/** The tab over a tile that a discard cannot win with: for good, or until your next turn (Singapore S-027/S-028). */
const BADGE = { "self-draw": "self-draw only", barred: "self-draw for now" } as const;
const TSUMO_BADGE = { "self-draw": "tsumo only", barred: "tsumo for now" } as const;

function span(className: string, text: string): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

function cell(row: ReadyRow, tsumo: boolean): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "waits-tile";
  if (row.tag !== null) item.classList.add(`waits-${row.tag}`);
  if (row.left === 0) item.classList.add("waits-dead");
  // A tile that wins only from the wall says so in a tab on the box's top edge, as the Fishing button does:
  // waiting for someone to throw it would be waiting for nothing.
  if (row.tag === "self-draw" || row.tag === "barred") item.append(span("waits-badge", (tsumo ? TSUMO_BADGE : BADGE)[row.tag]));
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
 * screen) and just above `anchor.top`, or hide it (null model). It never
 * covers a button: where it would meet one of `avoid` (the action buttons and
 * their tabs), it rises above it.
 */
export function renderReady(
  panel: HTMLElement,
  model: ReadyModel | null,
  anchor: { x: number; top: number } | null,
  avoid: readonly HTMLElement[] = [],
): void {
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
    list.append(...model.rows.map((row) => cell(row, model.tsumo)));
    panel.replaceChildren(list);
    panel.setAttribute("aria-label", spoken(model));
  }
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  const page = document.documentElement.clientWidth;
  const margin = 12;
  const gap = 8;
  const centre = anchor?.x ?? page / 2;
  const left = Math.max(margin, Math.min(page - width - margin, centre - width / 2));
  // Bottom edge (page y): above the anchor, then above any button it would meet.
  let bottom = anchor === null ? window.innerHeight * 0.6 : anchor.top - gap;
  for (let pass = 0; pass < 4; pass++) {
    const hit = avoid
      .map((element) => element.getBoundingClientRect())
      .find((rect) => rect.width > 0 && left < rect.right && left + width > rect.left && bottom - height < rect.bottom && bottom > rect.top);
    if (hit === undefined) break;
    bottom = hit.top - gap;
  }
  panel.style.left = `${Math.round(left)}px`;
  panel.style.bottom = `${Math.round(window.innerHeight - bottom)}px`;
}
