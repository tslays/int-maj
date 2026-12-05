/**
 * The dora sheet (Riichi): the dora indicators on the dead wall and the tile each one points to, large and upright, for a tap on
 * the dead wall (the indicators, or the replacement tiles beside them). The claims sheet carries the same strip
 * (`doraStrip`). It shows only what the table shows face up: the indicators turned so far. A tap anywhere closes it;
 * it follows the table while open (a kan turns a new indicator). Plain DOM over the canvas, in the claims sheet's look.
 */

import { barFacts, doraPairs, replacementsLeft } from "./riichi-facts.ts";
import { faceChip, onTable, state } from "./shared.ts";

let sheet: HTMLDivElement | null = null;
let open = false;
/** What the tap was on: it decides the line under the tiles. */
let focus: "indicators" | "rinshan" = "indicators";

/** The pairs of this table as a strip of chips: each indicator, an arrow, the dora it makes; null when the table has none (not Riichi). */
export function doraStrip(): HTMLElement | null {
  const payload = state.payload;
  const facts = payload === null ? null : barFacts(onTable());
  if (facts === null) return null;
  const strip = document.createElement("div");
  strip.className = "dora-strip";
  const pairs = doraPairs(facts.indicators);
  for (const pair of pairs) {
    const group = document.createElement("span");
    group.className = "dora-pair";
    const arrow = document.createElement("i");
    arrow.className = "dora-arrow";
    arrow.setAttribute("aria-hidden", "true");
    const indicator = faceChip(pair.indicator);
    indicator.classList.add("dora-indicator");
    group.append(indicator, arrow, faceChip(pair.dora));
    strip.append(group);
  }
  return strip;
}

function build(): HTMLDivElement {
  const element = document.createElement("div");
  element.className = "claims-sheet dora-sheet";
  element.hidden = true;
  element.innerHTML = '<div class="claims-panel dora-panel" role="dialog" aria-modal="true" aria-label="Dora"></div>';
  // Any tap closes it; only one that began on the sheet (the tap that opened it ends with a click on it too).
  let pressed = false;
  element.addEventListener("pointerdown", () => {
    pressed = true;
  });
  element.addEventListener("click", () => {
    if (pressed) closeDora();
    pressed = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && open) closeDora();
  });
  document.body.append(element);
  return element;
}

export const doraOpen = () => open;

/** Open the sheet; `on` is what was tapped on the dead wall. */
export function openDora(on: "indicators" | "rinshan"): void {
  if (state.payload === null || barFacts(onTable()) === null) return;
  sheet ??= build();
  focus = on;
  open = true;
  render();
  sheet.hidden = false;
  document.documentElement.classList.add("claims-on");
}

export function closeDora(): void {
  if (sheet === null || !open) return;
  open = false;
  sheet.hidden = true;
  document.documentElement.classList.remove("claims-on");
}

/** The table moved on: redraw an open sheet (a new hand closes it if it is no longer Riichi). */
export function refreshDora(): void {
  if (!open) return;
  if (state.payload === null || barFacts(onTable()) === null) closeDora();
  else render();
}

function render(): void {
  const facts = state.payload === null ? null : barFacts(onTable());
  if (sheet === null || facts === null) return;
  const panel = sheet.firstElementChild as HTMLElement;
  const strip = doraStrip();
  const left = replacementsLeft(facts.indicators);
  const note = document.createElement("p");
  note.className = "dora-note";
  const how = "The tile on the left is the indicator; the tile that comes after it, on the right, is the dora.";
  note.textContent =
    focus === "rinshan"
      ? `${left === 0 ? "No replacement tiles are left" : left === 1 ? "1 replacement tile is left" : `${left} replacement tiles are left`}. Each kan takes one and turns up a new indicator. ${how}`
      : `${how} Each kan turns up one more indicator.`;
  const title = document.createElement("h2");
  title.className = "dora-title";
  title.textContent = "Dora";
  panel.replaceChildren(title, ...(strip === null ? [] : [strip]), note);
}
