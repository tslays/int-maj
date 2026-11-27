/**
 * The index of all hands: every hand of both books in one searchable list,
 * opened with "All hands" above the closest-hands panel.
 *
 * Filters are the headings the Companion's synopsis files the hands under
 * (`GET /api/hands`), the hand's value, and concealed or exposed play; the
 * search box matches words in a hand's name, composition and headings. While
 * a hand is being played each card also shows your chance of completing it
 * (`GET /api/closest?limit=`), and the list can be sorted by that.
 */

import { chanceBadge, chanceWords, isPinned, onPinsChange, openHandDetail, pinIcon, playWord, TIER_LABEL } from "./hints.ts";
import { bookPages } from "./pages.ts";
import { barredInGoulash, exposedBarred } from "./goulash-bar.ts";
import type { ClosestHand, ClosestPayload, HandDetail, HandGroup, HandIndexPayload, Tier } from "engine";
import { $, companionRules, faceChip, handSetInForce, request, state } from "./shared.ts";
import { focusSingaporeHand, searchSingapore, showSingaporeIndex, warmSingaporeIndex } from "./handbook-singapore.ts";
import { onSingaporeEntry } from "./hints-singapore.ts";

/** A hand of the index, with the words a search looks through. */
type IndexHand = HandDetail & { search: string };

let catalogue: { set: string; groups: readonly HandGroup[]; hands: IndexHand[] } | null = null; // the hands in play, fetched again when the hand set changes
let progress = new Map<string, ClosestHand>(); // pattern -> closest-hands entry, for the hand in play
const cards = new Map<string, HTMLButtonElement>(); // pattern -> its card, built once per catalogue and reused by every list
const FILTER_START = { text: "", group: "all", tier: "all", play: "all", book: "all", sort: "book" };
type Filter = typeof FILTER_START;
const filter: Filter = { ...FILTER_START };

const TIERS: readonly Tier[] = ["half", "limit", "middle", "double", "calculate"];
const TIER_SHORT: Readonly<Record<Tier, string>> = { half: "Half limit", limit: "Limit", middle: "Middle limit", double: "Double limit", calculate: "Calculated" };

/** Lower case, plain quotes and dashes, so "dragons tail" finds Dragon's Tail and "1-9" finds 1–9. */
function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’']/g, "")
    .replace(/[–—]/g, "-")
    .replace(/&/g, " and ");
}

function haystack(hand: HandDetail, groupsIn: readonly HandGroup[]): string {
  const groups = groupsIn.filter((group) => hand.groups.includes(group.id)).map((group) => group.name);
  return plain(
    [
      hand.name,
      hand.description,
      ...groups,
      TIER_LABEL[hand.concealedTier],
      hand.concealedPoints ?? "",
      hand.concealedOnly ? "concealed only" : "exposed or concealed",
      hand.requiresSelfDrawn ? "self-drawn wall" : "",
      bookPages(hand.pages, companionRules()),
    ].join(" "),
  );
}

/**
 * True when the hand is played concealed only at this table now: printed so,
 * or a Goulash bar leaves out its exposed scoring (Dragonfly, #295).
 */
function playsConcealed(hand: HandDetail): boolean {
  if (hand.concealedOnly) return true;
  const excluded = state.payload?.view?.excludedHands ?? [];
  const readings: readonly { concealedTier: Tier; exposedTier: Tier | null }[] =
    Array.isArray(hand.readings) && hand.readings.length > 0 ? hand.readings : [hand];
  return readings.every((reading) => exposedBarred(reading, excluded));
}

function matches(hand: IndexHand): boolean {
  if (filter.group !== "all" && !hand.groups.includes(filter.group)) return false;
  if (filter.tier !== "all" && hand.concealedTier !== filter.tier) return false;
  if (filter.play === "concealed" && !playsConcealed(hand)) return false;
  if (filter.play === "exposed" && playsConcealed(hand)) return false;
  if (filter.book === "illustrated" && hand.pages.illustrated.length === 0) return false;
  if (filter.book === "companion" && hand.pages.illustrated.length > 0) return false;
  const words = plain(filter.text).split(/\s+/).filter((word) => word.length > 0);
  return words.every((word) => hand.search.includes(word));
}

/** The book's order under a heading, the catalogue's otherwise; or nearest to your tiles first. */
function ordered(hands: readonly IndexHand[]): IndexHand[] {
  const list = [...hands];
  const group = catalogue?.groups.find((entry) => entry.id === filter.group);
  if (group !== undefined) list.sort((a, b) => group.hands.indexOf(a.pattern) - group.hands.indexOf(b.pattern));
  if (filter.sort === "near") {
    const chance = (hand: HandDetail) => progress.get(hand.pattern)?.chance ?? -1;
    list.sort((a, b) => chance(b) - chance(a)); // stable: ties keep the book's order
  }
  return list;
}

/**
 * The value in a card's corner: the points of its one scoring, or both of a
 * hand with two, lowest first ("500/1,000"). The sheet says when each applies.
 */
function cornerValue(hand: HandDetail): string {
  if (hand.readings.length < 2) return hand.concealedPoints === null ? "Calculated" : hand.concealedPoints.toLocaleString("en");
  const points = hand.readings.map((reading) => reading.concealedPoints);
  if (points.includes(null)) return "Calculated";
  return (points as number[])
    .sort((a, b) => a - b)
    .map((value) => value.toLocaleString("en"))
    .join("/");
}

function card(hand: HandDetail): HTMLButtonElement {
  const cached = cards.get(hand.pattern);
  if (cached !== undefined) return cached;
  const item = document.createElement("button");
  item.type = "button";
  item.className = "index-card";
  item.dataset.pattern = hand.pattern;

  const head = document.createElement("span");
  head.className = "index-card-head";
  const name = document.createElement("strong");
  name.textContent = hand.name;
  const value = document.createElement("span");
  value.className = "index-value";
  value.textContent = cornerValue(hand);
  head.append(name, value);

  const tiles = document.createElement("span");
  tiles.className = "closest-need index-tiles";
  for (const key of hand.example) tiles.append(faceChip(key));

  const text = document.createElement("span");
  text.className = "index-text";
  text.textContent = hand.description;

  const foot = document.createElement("span");
  foot.className = "index-foot";
  const play = document.createElement("span");
  play.className = "index-play";
  play.textContent = playWord(playsConcealed(hand));
  foot.append(play);

  // Every card has the same rows; a hand with two scorings shows both in its corner, and its sheet lists each.
  item.append(head, tiles, text, foot);
  // The closest-hands entry is read when the card is tapped, so it is never stale.
  item.addEventListener("click", () => void openHandDetail(hand.pattern, progress.get(hand.pattern) ?? null));
  cards.set(hand.pattern, item);
  applyPins();
  return item;
}

/** Mark the cards of the hands pinned to the panel (and unmark the others). */
function applyPins(): void {
  for (const [pattern, item] of cards) {
    const pinned = isPinned(pattern);
    item.classList.toggle("is-pinned", pinned);
    let mark = item.querySelector<HTMLElement>(".index-pin");
    if (!pinned) {
      mark?.remove();
      continue;
    }
    if (mark === null) {
      mark = document.createElement("span");
      mark.className = "index-pin";
      mark.append(pinIcon(), "Pinned");
      item.querySelector(".index-play")!.after(mark);
    }
  }
}

/** Put (or take away) the chance badge on every card; the cards themselves are not rebuilt. */
function applyProgress(): void {
  for (const [pattern, item] of cards) {
    const mine = progress.get(pattern);
    let badge = item.querySelector<HTMLElement>(".index-away");
    if (mine === undefined) {
      badge?.remove();
      continue;
    }
    if (badge === null) {
      badge = document.createElement("span");
      badge.className = "index-away";
      item.querySelector(".index-foot")!.append(badge);
    }
    if (mine.away === 0) {
      badge.replaceChildren("Complete");
      badge.removeAttribute("aria-label");
    } else {
      badge.replaceChildren(chanceBadge(mine.chance));
      badge.setAttribute("aria-label", chanceWords(mine.chance));
    }
  }
}

/** Back to the start: every heading, value, play and book choice, the order and the search. */
function resetFilters(): void {
  Object.assign(filter, FILTER_START);
  $<HTMLInputElement>("#index-search").value = "";
  renderFilters();
  renderList();
}

/** The reset is off while the filters are already at their start. */
function syncReset(): void {
  resetButton.disabled = (Object.keys(FILTER_START) as (keyof Filter)[]).every((key) => filter[key] === FILTER_START[key]);
}

function renderList(): void {
  if (catalogue === null) return;
  // In a Goulash with the half-limit rule on, the hands the bar leaves out are not listed (as in the hints).
  const excluded = state.payload?.view?.excludedHands ?? [];
  const matching = ordered(catalogue.hands.filter(matches));
  const hands = matching.filter((hand) => !barredInGoulash(hand, excluded));
  // The barred hands stay in the list, last and marked, so a player looking for one learns why it is no wait.
  const barred = matching.filter((hand) => barredInGoulash(hand, excluded));
  const list = $("#index-list");
  const listed = catalogue.hands.filter((hand) => !barredInGoulash(hand, excluded)).length;
  $("#index-count").textContent = `${hands.length} of ${listed}`;
  if (hands.length === 0 && barred.length === 0) {
    const empty = document.createElement("p");
    empty.className = "index-empty";
    empty.textContent = "No hand matches. Try fewer words or another filter.";
    const showAll = document.createElement("button");
    showAll.type = "button";
    showAll.className = "index-chip";
    showAll.textContent = "Show all hands";
    showAll.addEventListener("click", resetFilters);
    list.replaceChildren(empty, showAll);
  } else {
    const cardOf = (hand: IndexHand, isBarred: boolean) => {
      const item = card(hand);
      item.classList.toggle("is-barred", isBarred);
      const foot = item.querySelector(".index-foot");
      let tag = item.querySelector<HTMLElement>(".index-barred");
      if (isBarred && tag === null) {
        tag = document.createElement("span");
        tag.className = "index-barred";
        tag.textContent = "Barred in this Goulash";
        foot?.append(tag);
      } else if (!isBarred) {
        tag?.remove();
      }
      return item;
    };
    list.replaceChildren(...hands.map((hand) => cardOf(hand, false)), ...barred.map((hand) => cardOf(hand, true)));
  }
  list.scrollTop = 0;
  syncReset();
}

const resetButton = document.createElement("button");
resetButton.type = "button";
resetButton.className = "index-chip index-reset";
resetButton.textContent = "Reset filters";
resetButton.addEventListener("click", resetFilters);

/** One titled set of choices; exactly one is on. */
function choices(
  title: string,
  key: Exclude<keyof Filter, "text">,
  options: readonly (readonly [string, string, number?])[],
): HTMLElement {
  const section = document.createElement("section");
  const heading = document.createElement("h3");
  heading.textContent = title;
  section.append(heading);
  for (const [value, label, count] of options) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "index-chip";
    chip.setAttribute("aria-pressed", String(filter[key] === value));
    const text = document.createElement("span");
    text.textContent = label;
    chip.append(text);
    if (count !== undefined) {
      const number = document.createElement("small");
      number.textContent = String(count);
      chip.append(number);
    }
    chip.addEventListener("click", () => {
      filter[key] = value;
      renderFilters();
      renderList();
    });
    section.append(chip);
  }
  return section;
}

function renderFilters(): void {
  if (catalogue === null) return;
  const excluded = state.payload?.view?.excludedHands ?? [];
  const listed = catalogue.hands.filter((hand) => !barredInGoulash(hand, excluded));
  const count = (test: (hand: IndexHand) => boolean) => listed.filter(test).length;
  const sections: HTMLElement[] = [];
  if (progress.size > 0) {
    sections.push(
      choices("Order", "sort", [
        ["book", "As in the book"],
        ["near", "Likeliest for my tiles"],
      ]),
    );
  }
  sections.push(
    choices("Kind of hand", "group", [
      ["all", "All hands", listed.length],
      ...catalogue.groups.map((group): [string, string, number] => [group.id, group.name, group.hands.length]),
    ]),
    choices("Value", "tier", [
      ["all", "Any value"],
      ...TIERS.map((tier): [string, string, number] => [tier, TIER_SHORT[tier], count((hand) => hand.concealedTier === tier)]),
    ]),
    choices("Play", "play", [
      ["all", "Either"],
      ["concealed", "Concealed", count((hand) => playsConcealed(hand))],
      ["exposed", "Exposed", count((hand) => !playsConcealed(hand))],
    ]),
    // The Companion sets know only one book, so there is nothing to filter by.
    ...(companionRules()
      ? []
      : [
          choices("Book", "book", [
            ["all", "Both books"],
            ["illustrated", "Illustrated", count((hand) => hand.pages.illustrated.length > 0)],
            ["companion", "Companion only", count((hand) => hand.pages.illustrated.length === 0)],
          ]),
        ]),
  );
  const rail = $("#index-filters");
  const scroll = rail.scrollTop;
  rail.replaceChildren(resetButton, ...sections);
  rail.scrollTop = scroll;
  syncReset();
}

/** How far your tiles are from each hand in reach; empty when no hand is being played. */
async function readProgress(): Promise<Map<string, ClosestHand>> {
  const payload = state.payload;
  if (payload === null || payload.outcome !== null || payload.view.phase === "finished") return new Map();
  try {
    const answer = await request<ClosestPayload>(`/api/closest?game=${encodeURIComponent(payload.game)}&limit=100`);
    return new Map(answer.hands.map((hand) => [hand.pattern, hand]));
  } catch {
    return new Map();
  }
}

/** Fetch the hands in play and build their cards, when the hand set has changed since they were. */
async function loadCatalogue(): Promise<void> {
  const set = handSetInForce();
  if (catalogue !== null && catalogue.set === set) return;
  const answer = await request<HandIndexPayload>(`/api/hands?set=${set}`);
  catalogue = { set, groups: answer.groups, hands: answer.hands.map((hand) => ({ ...hand, search: haystack(hand, answer.groups) })) };
  cards.clear();
  filter.group = "all";
  filter.book = "all";
  renderFilters();
  renderList();
}

/** A Singapore game on the table has its own index (`handbook-singapore.ts`); every other game has this one. */
function singaporeTable(): boolean {
  return document.documentElement.dataset.game === "singapore";
}

/** Build the index while the panel is still hidden, so the first tap on "All hands" has nothing left to do. */
export function warmIndex(): void {
  if (state.api === null) return;
  if (singaporeTable()) {
    warmSingaporeIndex();
    return;
  }
  void loadCatalogue().catch(() => {});
}

/** How close your tiles are, worked out after the panel is up: it costs a moment on a phone. */
async function refreshProgress(): Promise<void> {
  const fresh = await readProgress();
  if ($("#hand-index").hidden) return;
  progress = fresh;
  if (progress.size === 0) filter.sort = "book";
  applyProgress();
  renderFilters();
  if (filter.sort === "near") renderList();
}

export async function openIndex(): Promise<void> {
  if (state.api === null) return;
  if (singaporeTable()) {
    // Singapore's index is a plain list: no chances, no pins, no hand sheet.
    if (await showSingaporeIndex()) $("#hand-index").hidden = false;
    return;
  }
  try {
    await loadCatalogue();
  } catch {
    return;
  }
  $<HTMLInputElement>("#index-search").placeholder = "Search: dragon, 1-9, pairs, limit\u2026";
  $<HTMLInputElement>("#index-search").value = filter.text;
  if (progress.size === 0) filter.sort = "book";
  renderFilters();
  renderList();
  applyPins();
  $("#hand-index").hidden = false;
  // After the panel has painted.
  requestAnimationFrame(() => setTimeout(() => void refreshProgress(), 0));
}

function closeIndex(): void {
  $("#hand-index").hidden = true;
  $("#index-search").blur();
}

onPinsChange(applyPins);
// A Singapore hint's sheet links to its entry here.
onSingaporeEntry((entry) => {
  void openIndex().then(() => {
    if (!$("#hand-index").hidden) focusSingaporeHand(entry);
  });
});
$("#index-open").addEventListener("click", () => void openIndex());
$("#index-close").addEventListener("click", closeIndex);
$("#hand-index").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) closeIndex();
});
$("#index-search").addEventListener("input", (event) => {
  const text = (event.target as HTMLInputElement).value;
  if (singaporeTable()) {
    searchSingapore(text);
    return;
  }
  filter.text = text;
  renderList();
});
// Escape closes the hand sheet first (hints.js), the index only when no sheet is open.
window.addEventListener(
  "keydown",
  (event) => {
    if (event.key === "Escape" && !$("#hand-index").hidden && $("#hand-detail").hidden) closeIndex();
  },
  true,
);
