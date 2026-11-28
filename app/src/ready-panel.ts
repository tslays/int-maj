/**
 * The waits panel (`#waits`, bottom left above your hand): what your hand is
 * waiting on, as riichi apps show a ready hand. Each winning tile with how
 * many copies you have not seen and what it pays; a tile that completes the
 * hand but wins nothing carries an orange "No win" tag. A tap opens it to a
 * line per tile with the hand it makes. On your own turn, lifting a marked
 * tile shows the waits its throw would leave. The words come from `ready.ts`.
 */

import { faceChip } from "./shared.ts";
import { readyHeading, type ReadyModel, type ReadyRow } from "./ready.ts";

let open = false;
let shown: string | null = null;

const TAG_WORDS: Readonly<Record<NonNullable<ReadyRow["tag"]>, string>> = {
  "no-win": "No win",
  "self-draw": "Self-draw",
  barred: "Not now",
};

function span(className: string, text: string): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

function tileCell(row: ReadyRow): HTMLLIElement {
  const cell = document.createElement("li");
  cell.className = "waits-tile";
  if (row.tag !== null) cell.classList.add(`waits-${row.tag}`);
  if (row.left === 0) cell.classList.add("waits-dead");
  const face = faceChip(row.tile);
  face.classList.add("waits-face");
  cell.append(face);
  cell.append(span("waits-left", row.left === 0 ? "none left" : `${row.left} left`));
  if (row.tag !== null) cell.append(span("waits-tag", TAG_WORDS[row.tag]));
  else if (row.value !== null) cell.append(span("waits-value", row.value));
  return cell;
}

function lineOf(row: ReadyRow): HTMLLIElement {
  const line = document.createElement("li");
  line.className = "waits-line";
  if (row.tag !== null) line.classList.add(`waits-${row.tag}`);
  line.append(faceChip(row.tile));
  const words = document.createElement("span");
  words.className = "waits-words";
  const head = document.createElement("b");
  head.textContent = row.hand ?? "No win";
  words.append(head);
  const bits = [row.value, row.note, row.left === 0 ? "none left" : `${row.left} left`].filter((bit): bit is string => bit !== null);
  words.append(span("waits-small", bits.join(" · ")));
  line.append(words);
  return line;
}

/** Show the panel for `model`, or hide it (null). A tap opens or closes the lines. */
export function renderReady(panel: HTMLElement, model: ReadyModel | null): void {
  if (model === null) {
    panel.hidden = true;
    panel.replaceChildren();
    shown = null;
    return;
  }
  const key = JSON.stringify([model, open]);
  panel.hidden = false;
  if (key === shown) return;
  shown = key;
  panel.classList.toggle("waits-open", open);
  panel.classList.toggle("waits-preview", model.mode === "preview");
  panel.classList.toggle("waits-none", !model.wins);
  const heading = document.createElement("p");
  heading.className = "waits-title";
  heading.textContent = readyHeading(model);
  const list = document.createElement("ol");
  list.className = open ? "waits-lines" : "waits-tiles";
  list.append(...model.rows.map(open ? lineOf : tileCell));
  panel.replaceChildren(heading, list);
  panel.setAttribute("aria-expanded", String(open));
}

/** Wire the tap that opens and closes the panel; `redraw` shows it again. */
export function installReadyPanel(panel: HTMLElement, redraw: () => void): void {
  const toggle = () => {
    open = !open;
    redraw();
  };
  panel.addEventListener("click", toggle);
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    toggle();
  });
}
