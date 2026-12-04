/**
 * The start screen's first question: which mahjong do you play?
 *
 * int-maj holds several styles of mahjong (`game-style.ts`), each a different
 * game. The start screen has two steps (`#start[data-step]`):
 * - `styles`: a card for each playable style: its defining idea, why it is fun,
 *   and its defining tiles. A new player sees this first and no Play button, so
 *   nobody deals one style's game thinking it is another's; Change style
 *   comes back here.
 * - `home`: the picked style's own screen. Its name and colour head it, and
 *   its play button names it ("Play Singapore vs bots").
 * The cards are made from `GAME_STYLES`, alphabetical by name, so a new
 * style needs no markup.
 */

import { courseProgress } from "./course-progress.ts";
import { gameStyle, rulesEntry, stylesByName, type GameStyleEntry } from "./game-style.ts";
import { $, faceChip, isRedFace } from "./shared.ts";
import { styleUi } from "./style-ui.ts";

/** True while the player looks at the styles again from a style's home. */
let browsing = false;

/** The style's three tiles, as small chips (decoration only). */
function emblem(entry: GameStyleEntry): HTMLSpanElement {
  const tiles = document.createElement("span");
  tiles.className = "style-tiles";
  tiles.setAttribute("aria-hidden", "true");
  for (const key of entry.emblem) {
    const chip = faceChip(key);
    chip.querySelector("img")?.setAttribute("alt", "");
    // Riichi's red fives glow, so they stand out as the style's own tiles.
    chip.classList.toggle("chip-glow", isRedFace(key));
    tiles.append(chip);
  }
  return tiles;
}

function badge(status: string | null): HTMLSpanElement | null {
  if (status === null) return null;
  const tag = document.createElement("span");
  tag.className = "style-badge";
  tag.textContent = status;
  return tag;
}

function card(entry: GameStyleEntry): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "style-card";
  button.dataset.style = entry.id;
  button.style.setProperty("--style-accent", entry.accent);
  const text = document.createElement("span");
  text.className = "style-card-text";
  const name = document.createElement("b");
  name.textContent = entry.name;
  const tag = badge(entry.status);
  if (tag !== null) name.append(" ", tag);
  const now = document.createElement("span");
  now.className = "style-now";
  now.textContent = "Your style";
  name.append(now);
  const line = document.createElement("small");
  line.className = "style-card-line";
  line.textContent = entry.tagline;
  const why = document.createElement("small");
  why.className = "style-card-why";
  why.textContent = entry.why;
  const facts = document.createElement("span");
  facts.className = "style-facts";
  for (const fact of entry.facts) {
    const item = document.createElement("span");
    item.textContent = fact;
    facts.append(item);
  }
  text.append(name, line, why, facts);
  button.append(emblem(entry), text);
  return button;
}

/** The styles step: one card per playable style, alphabetical by name. */
export function renderStyleCards(): void {
  $("#start-style-list").replaceChildren(...stylesByName().map(card));
}

/** Which step shows: the styles until one is picked or while changing, else the style's home. */
export function startStep(): "styles" | "home" {
  return !gameStyle.chosen || browsing ? "styles" : "home";
}

/**
 * Show the picked style everywhere the start screen names it: the step, the
 * home's heading and play button, the current card, and `html[data-pick]`
 * (CSS hides the Western-only cards while another style is picked).
 */
export function showPickedStyle(): void {
  const entry = gameStyle.entry;
  const root = document.documentElement;
  root.dataset.pick = entry.id;
  // CSS hides what only the Western catalogue offers (All hands) for a style without it.
  root.dataset.pickCatalogue = String(styleUi(entry.id).catalogue);
  // Learn & practice is hidden for a style that has none yet.
  root.dataset.pickPractice = String(styleUi(entry.id).practice);
  root.style.setProperty("--style-accent", entry.accent);
  const start = $("#start");
  start.dataset.step = startStep();
  for (const button of document.querySelectorAll<HTMLElement>("#start-style-list [data-style]")) {
    const current = gameStyle.chosen && button.dataset.style === entry.id;
    if (current) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
  // The home: the style's name, colour and line, and its play button.
  $("#start-style-tiles").replaceWith(Object.assign(emblem(entry), { id: "start-style-tiles" }));
  $("#start-style-name").textContent = entry.name;
  const kicker = $("#start-style-kicker");
  kicker.textContent = "Your style";
  const tag = badge(entry.status);
  if (tag !== null) kicker.append(" ", tag);
  $("#start-style-line").textContent = entry.tagline;
  $("#start-friends-note").textContent = `A ${entry.label} room, each on their own phone`;
  // After a few hands played, the advanced course; until then, and until its beginner course is done, a style with one leads with it.
  $("#start-practice-note").textContent = courseProgress.readyForMore(entry.id)
    ? "Ready for more? Advanced course"
    : courseProgress.has(entry.id) && !courseProgress.beginnerDone(entry.id)
      ? `New? A 10-minute course${styleUi(entry.id).drills ? ", then drills" : ""}`
      : styleUi(entry.id).practiceNote;
}

/** The play button's words for the picked style: "Play Singapore vs bots", or "New Singapore game" over a game in progress. */
export function playLabel(resumable: boolean): string {
  return resumable ? `New ${gameStyle.entry.label} game` : `Play ${gameStyle.entry.label} vs bots`;
}

/** The confirm before a new game ends the one in progress (whose style is `playing`). */
export function newGameAsk(playing: string | undefined): { question: string; ends: string } {
  return {
    question: `Start a new ${gameStyle.entry.label} game?`,
    ends: `Your ${rulesEntry(playing).label} game and its scores end.`,
  };
}

/** `onPicked` runs once a card is picked (the start screen then shows the style's home). */
export function installStyleCards(onPicked: () => void): void {
  renderStyleCards();
  $("#start-style-list").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-style]");
    if (button === null) return;
    gameStyle.set(button.dataset.style ?? "");
    browsing = false;
    showPickedStyle();
    onPicked();
  });
  $("#start-change").addEventListener("click", () => {
    browsing = true;
    showPickedStyle();
    // Focus for keyboard play only, as the start screen does (`start.ts`, focusForKeys).
    const current = document.querySelector<HTMLElement>("#start-style-list [aria-current]");
    if (!window.matchMedia("(pointer: coarse)").matches) current?.focus();
  });
}

/** Leave Change style without a new pick (the screen closing or reopening). */
export function stopBrowsing(): void {
  browsing = false;
}
