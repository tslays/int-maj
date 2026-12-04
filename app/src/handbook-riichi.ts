/**
 * The index of all hands in a Riichi game: every yaku and yakuman, with its
 * han closed and open, a short line and example tiles, and what adds han
 * without being a yaku (dora, red fives, ura dora). It fills the same panel
 * as the Western index (`handbook.ts` picks which to open) and is read-only,
 * like Singapore's. Riichi Hints (`hints-targets.ts`) link here, to one
 * entry (`focusRiichiHand`). The list comes from `GET /api/hands?style=riichi`
 * for the rules of the game on the table, or the ones picked in Settings
 * from the start screen (`src/core/styles/riichi/hand-index.ts`).
 *
 * Filters are the han (1, 2, 3 and 6, yakuman, not a yaku) and whether an
 * open hand may score it; the search box matches the Japanese and English
 * names, the line and the heading.
 */

import type { RiichiHandIndexPayload } from "engine";
import { riichiOptionsOf, riichiRules } from "./riichi-rules.ts";
import { $, faceChip, request, state } from "./shared.ts";
import { openWords, yakuValue } from "./yaku-words.ts";

type Hand = RiichiHandIndexPayload["hands"][number];
type Group = RiichiHandIndexPayload["groups"][number];
type Searchable = Hand & { search: string };

const FILTER_START = { text: "", group: "all", open: "all" };
type Filter = typeof FILTER_START;
const filter: Filter = { ...FILTER_START };

let catalogue: { rules: string; groups: readonly Group[]; hands: Searchable[] } | null = null;
const cards = new Map<string, HTMLElement>();

/** Lower case, plain dashes, no accents: "full flush" finds Chinitsu, "kokushi" finds Kokushi musou. */
function plain(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[‘’']/g, "").replace(/[–—]/g, "-");
}

/**
 * The rules the index is for, as `styleOptions` in JSON: the game on the
 * table's when it is a Riichi game and `inGame`, else the ones picked in
 * Settings (what the next game will be dealt with).
 */
function rulesNow(inGame: boolean): string {
  const payload = state.payload;
  if (inGame && payload !== null && payload.style === "riichi") {
    const view = payload.view as { styleOptions?: Readonly<Record<string, unknown>> };
    return JSON.stringify(view.styleOptions ?? { preset: "casual" });
  }
  return JSON.stringify(riichiOptionsOf(riichiRules.rules));
}

function matches(hand: Searchable): boolean {
  if (filter.group !== "all" && hand.group !== filter.group) return false;
  if (filter.open === "open" && hand.open === null) return false;
  if (filter.open === "closed" && hand.open !== null) return false;
  const words = plain(filter.text).split(/\s+/).filter((word) => word.length > 0);
  return words.every((word) => hand.search.includes(word));
}

function card(hand: Hand): HTMLElement {
  const cached = cards.get(hand.id);
  if (cached !== undefined) return cached;
  const item = document.createElement("div");
  item.className = "index-card index-card-plain";
  item.dataset.pattern = hand.id;

  const head = document.createElement("span");
  head.className = "index-card-head";
  const name = document.createElement("strong");
  name.textContent = hand.name;
  const value = document.createElement("span");
  value.className = "index-value";
  value.textContent = yakuValue(hand);
  head.append(name, value);

  // The English name under the heading, as the Singapore index shows it under a name in pinyin.
  const english = document.createElement("span");
  english.className = "index-english";
  english.textContent = hand.english;

  const tiles = document.createElement("span");
  tiles.className = "closest-need index-tiles";
  for (const key of hand.example) tiles.append(faceChip(key));

  const text = document.createElement("span");
  text.className = "index-text";
  text.textContent = hand.double === null ? hand.text : `${hand.text} ${hand.double}`;

  const foot = document.createElement("span");
  foot.className = "index-foot";
  const play = document.createElement("span");
  play.className = "index-play";
  play.textContent = hand.situation ? `${openWords(hand)} · won by how, not the tiles` : openWords(hand);
  foot.append(play);

  if (hand.english !== hand.name) item.append(head, english, tiles, text, foot);
  else item.append(head, tiles, text, foot);
  cards.set(hand.id, item);
  return item;
}

const resetButton = document.createElement("button");
resetButton.type = "button";
resetButton.className = "index-chip index-reset";
resetButton.textContent = "Reset filters";
resetButton.addEventListener("click", reset);

function reset(): void {
  Object.assign(filter, FILTER_START);
  $<HTMLInputElement>("#index-search").value = "";
  renderFilters();
  renderList();
}

function renderList(): void {
  if (catalogue === null) return;
  const hands = catalogue.hands.filter(matches);
  $("#index-count").textContent = `${hands.length} of ${catalogue.hands.length}`;
  const list = $("#index-list");
  if (hands.length === 0) {
    const empty = document.createElement("p");
    empty.className = "index-empty";
    empty.textContent = "No yaku matches. Try fewer words or another filter.";
    const showAll = document.createElement("button");
    showAll.type = "button";
    showAll.className = "index-chip";
    showAll.textContent = "Show all";
    showAll.addEventListener("click", reset);
    list.replaceChildren(empty, showAll);
  } else {
    list.replaceChildren(...hands.map(card));
  }
  list.scrollTop = 0;
  resetButton.disabled = (Object.keys(FILTER_START) as (keyof Filter)[]).every((key) => filter[key] === FILTER_START[key]);
}

/** One titled set of choices; exactly one is on. */
function choices(title: string, key: "group" | "open", options: readonly (readonly [string, string, number])[]): HTMLElement {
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
    const number = document.createElement("small");
    number.textContent = String(count);
    chip.append(text, number);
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
  const { groups, hands } = catalogue;
  const count = (test: (hand: Searchable) => boolean) => hands.filter(test).length;
  const rail = $("#index-filters");
  const scroll = rail.scrollTop;
  rail.replaceChildren(
    resetButton,
    choices("Value", "group", [
      ["all", "All", hands.length],
      ...groups.map((group): [string, string, number] => [group.id, group.name, count((hand) => hand.group === group.id)]),
    ]),
    choices("Open hand", "open", [
      ["all", "Either", hands.length],
      ["open", "Counts open too", count((hand) => hand.open !== null)],
      ["closed", "Closed hand only", count((hand) => hand.open === null)],
    ]),
  );
  rail.scrollTop = scroll;
}

/** Fetch the index for these rules; kept until the rules change. */
async function load(rules: string): Promise<void> {
  if (catalogue !== null && catalogue.rules === rules) return;
  const answer = await request<RiichiHandIndexPayload>(`/api/hands?style=riichi&rules=${encodeURIComponent(rules)}`);
  const names = new Map(answer.groups.map((group) => [group.id, group.name]));
  catalogue = {
    rules,
    groups: answer.groups,
    hands: answer.hands.map((hand) => ({
      ...hand,
      search: plain([hand.name, hand.english, hand.text, hand.double ?? "", names.get(hand.group) ?? "", yakuValue(hand)].join(" ")),
    })),
  };
  cards.clear();
}

/** Build the index while the panel is still hidden, so the first tap on "All hands" has nothing left to do. */
export function warmRiichiIndex(): void {
  void load(rulesNow(true)).catch(() => {});
}

/** Fill the panel with Riichi's yaku. Resolves false when the index could not be fetched. */
export async function showRiichiIndex(inGame = true): Promise<boolean> {
  try {
    await load(rulesNow(inGame));
  } catch {
    return false;
  }
  $<HTMLInputElement>("#index-search").placeholder = "Search: tanyao, flush, dragon…";
  $<HTMLInputElement>("#index-search").value = filter.text;
  renderFilters();
  renderList();
  return true;
}

/**
 * Show one entry: the filters are cleared so it is in the list, it is scrolled
 * into view and marked for a moment. Call after `showRiichiIndex` resolved.
 */
export function focusRiichiHand(id: string): void {
  reset();
  const item = cards.get(id);
  if (item === undefined) return;
  item.scrollIntoView({ block: "start" });
  item.classList.add("index-card-focus");
  setTimeout(() => item.classList.remove("index-card-focus"), 2400);
}

/** The search box was typed in. */
export function searchRiichi(text: string): void {
  filter.text = text;
  renderList();
}
