/**
 * The index of all hands in a Singapore game: every element a win can show,
 * with its tai, a short line and example tiles. It fills the same panel as the
 * Western index (`handbook.ts` picks which to open) and is read-only: there is
 * no hand sheet and no pinning. Singapore Hints (`hints-singapore.ts`) link
 * here, to one entry (`focusSingaporeHand`). The list comes from `GET /api/hands?style=singapore`, built from
 * the elements the scorer can emit (`src/core/styles/singapore/hand-index.ts`).
 *
 * Filters are the kind of element (bonus tiles, sets of value, hands, limit
 * hands, how you win) and its value; the search box matches words in a name,
 * its line and its headings.
 */

import type { SingaporeHandIndexPayload } from "engine";
import { handLabel, handNames } from "./hand-names.ts";
import { sgRulesOf } from "./sg-rules.ts";
import { $, faceChip, request, state } from "./shared.ts";

type Hand = SingaporeHandIndexPayload["hands"][number];
type Group = SingaporeHandIndexPayload["groups"][number];
type Searchable = Hand & { search: string };

const FILTER_START = { text: "", group: "all", value: "all" };
type Filter = typeof FILTER_START;
const filter: Filter = { ...FILTER_START };

let catalogue: { groups: readonly Group[]; hands: Searchable[] } | null = null;
const cards = new Map<string, HTMLElement>();
// Cards are kept once built; a new choice of names builds them again.
handNames.onChange(() => {
  cards.clear();
  renderList();
});

/** Lower case, plain dashes, no accents: "full flush" finds Full Flush, "1-9" finds 1-9, "pinghu" finds pínghú. */
function plain(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[‘’']/g, "").replace(/[–—]/g, "-");
}

/** The cap this table plays with (5, or 10 under the house rule); 5 before a game is dealt. */
function cap(): number {
  const view = state.payload?.view as { styleOptions?: Readonly<Record<string, unknown>> } | undefined;
  return sgRulesOf(view?.styleOptions).limit;
}

/** "2 tai", or "Limit" for a hand that scores the cap by itself. */
function valueOf(hand: Hand): string {
  return hand.limit === true ? "Limit" : `${hand.tai} tai`;
}

/** The value filter's key: the tai, or "limit". */
function valueKey(hand: Hand): string {
  return hand.limit === true ? "limit" : String(hand.tai);
}

function matches(hand: Searchable): boolean {
  if (filter.group !== "all" && hand.group !== filter.group) return false;
  if (filter.value !== "all" && valueKey(hand) !== filter.value) return false;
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
  const shown = handNames.label(hand.id, hand.name);
  name.textContent = shown;
  const value = document.createElement("span");
  value.className = "index-value";
  value.textContent = valueOf(hand);
  head.append(name, value);

  const tiles = document.createElement("span");
  tiles.className = "closest-need index-tiles";
  for (const key of hand.example) tiles.append(faceChip(key));

  const text = document.createElement("span");
  text.className = "index-text";
  text.textContent = hand.text;

  const foot = document.createElement("span");
  foot.className = "index-foot";
  const counts = document.createElement("span");
  counts.className = "index-play";
  counts.textContent = hand.howWon === true ? "On top of another tai" : "Counts to the minimum";
  const rule = document.createElement("span");
  rule.className = "index-rule";
  rule.textContent = hand.rule;
  foot.append(counts, rule);

  // In pinyin or characters the English name stays under the heading, so the hand can still be matched with the rules.
  if (shown !== hand.name) {
    const english = document.createElement("span");
    english.className = "index-english";
    english.textContent = hand.name;
    item.append(head, english, tiles, text, foot);
  } else {
    item.append(head, tiles, text, foot);
  }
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
    empty.textContent = "No hand matches. Try fewer words or another filter.";
    const showAll = document.createElement("button");
    showAll.type = "button";
    showAll.className = "index-chip";
    showAll.textContent = "Show all hands";
    showAll.addEventListener("click", reset);
    list.replaceChildren(empty, showAll);
  } else {
    list.replaceChildren(...hands.map(card));
  }
  list.scrollTop = 0;
  resetButton.disabled = (Object.keys(FILTER_START) as (keyof Filter)[]).every((key) => filter[key] === FILTER_START[key]);
}

/** One titled set of choices; exactly one is on. */
function choices(title: string, key: "group" | "value", options: readonly (readonly [string, string, number])[]): HTMLElement {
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
  // The values that exist, lowest first, the limit last.
  const taiValues = [...new Set(hands.filter((hand) => hand.limit !== true).map((hand) => hand.tai))].sort((a, b) => a - b);
  const rail = $("#index-filters");
  const scroll = rail.scrollTop;
  rail.replaceChildren(
    resetButton,
    choices("Kind of hand", "group", [
      ["all", "All hands", hands.length],
      ...groups.map((group): [string, string, number] => [group.id, group.name, count((hand) => hand.group === group.id)]),
    ]),
    choices("Value", "value", [
      ["all", "Any value", hands.length],
      ...taiValues.map((tai): [string, string, number] => [String(tai), `${tai} tai`, count((hand) => !hand.limit && hand.tai === tai)]),
      ["limit", `Limit (${cap()} tai)`, count((hand) => hand.limit === true)],
    ]),
  );
  rail.scrollTop = scroll;
}

/** Fetch the index once; the hands are the same in every game. */
async function load(): Promise<void> {
  if (catalogue !== null) return;
  const answer = await request<SingaporeHandIndexPayload>("/api/hands?style=singapore");
  const names = new Map(answer.groups.map((group) => [group.id, group.name]));
  catalogue = {
    groups: answer.groups,
    hands: answer.hands.map((hand) => ({
      ...hand,
      // Whatever the name shown, a hand is found by its English name, its pinyin and its characters.
      search: plain([hand.name, handLabel(hand.id, hand.name, "characters"), handLabel(hand.id, hand.name, "pinyin"), hand.text, names.get(hand.group) ?? "", hand.limit === true ? "limit" : `${hand.tai} tai`, hand.rule].join(" ")),
    })),
  };
  cards.clear();
}

/** Build the index while the panel is still hidden, so the first tap on "All hands" has nothing left to do. */
export function warmSingaporeIndex(): void {
  void load().catch(() => {});
}

/** Fill the panel with Singapore's hands. Resolves false when the index could not be fetched. */
export async function showSingaporeIndex(): Promise<boolean> {
  try {
    await load();
  } catch {
    return false;
  }
  $<HTMLInputElement>("#index-search").placeholder = "Search: dragon, flush, limit…";
  $<HTMLInputElement>("#index-search").value = filter.text;
  renderFilters();
  renderList();
  return true;
}

/**
 * Show one entry: the filters are cleared so it is in the list, it is scrolled
 * into view and marked for a moment. Call after `showSingaporeIndex` resolved.
 */
export function focusSingaporeHand(id: string): void {
  reset();
  const item = cards.get(id);
  if (item === undefined) return;
  item.scrollIntoView({ block: "start" });
  item.classList.add("index-card-focus");
  setTimeout(() => item.classList.remove("index-card-focus"), 2400);
}

/** The search box was typed in. */
export function searchSingapore(text: string): void {
  filter.text = text;
  renderList();
}
