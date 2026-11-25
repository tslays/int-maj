/**
 * The closest-hands panel (top right), the hand sheet behind it and the
 * Hints toggle in the menu. The hand sheet also serves the index of all
 * hands (`handbook.ts`), and is where a hand is pinned: a pinned hand takes
 * the panel's first place, the next pin the second, and what the bots'
 * planner suggests fills the places left (`pins.ts`).
 */

import { bandOdds, bandRank, chanceBand, chanceWords, needGroups } from "./chance.ts";
import { familiar } from "./familiar.ts";
import { exposedBarred, exposedBarredNote, readingBarred } from "./goulash-bar.ts";
import { barredNote, nearerNote, versionNote } from "./nearer.ts";
import { hintStyle } from "./hint-style.ts";
import { bookPages, visibleSamples } from "./pages.ts";
import { createPins, MAX_PINS } from "./pins.ts";
import type { ClosestHand, ClosestPayload, HandDetail, HandReading, HandSample, PageRefs, PinnedHand, Tier } from "engine";
import { $, companionRules, faceChip, onTable, request, showToggle, state, storage } from "./shared.ts";

/* --------------------------------------------------------- closest hands */

const HINTS_KEY = "int-maj.hints";

function readHints(): boolean {
  try {
    return storage()?.getItem(HINTS_KEY) !== "off";
  } catch {
    return true;
  }
}

let hintsOn = readHints();
let hintsFor: string | null = null; // the tiles and pins the panel was last built for
let recorded: string | null = null; // the position whose discoveries were last counted as seen

const pins = createPins(storage());
const pinListeners: (() => void)[] = [];

/** The pinned hands of the game on the table; none before a game. */
function pinsNow(): string[] {
  return state.payload === null ? [] : pins.list(onTable().game);
}

/** Whether the closest-hands panel is on (the Hints toggle); read by the report. */
export function closestHandsOn(): boolean {
  return hintsOn;
}

/** The hands pinned to the panel for the game on the table, in pin order. */
export function pinnedHands(): string[] {
  return pinsNow();
}

export function isPinned(pattern: string): boolean {
  return state.payload !== null && pins.has(onTable().game, pattern);
}

/** Call `listener` whenever a hand is pinned or unpinned. */
export function onPinsChange(listener: () => void): void {
  pinListeners.push(listener);
}

const hintsListeners: ((on: boolean) => void)[] = [];
/** Call `listener(on)` whenever the Hints toggle is pressed. */
export function onHintsChange(listener: (on: boolean) => void): void {
  hintsListeners.push(listener);
}

/**
 * The panel, top right: your pinned hands, then the catalogue hands your
 * tiles are nearest to. Asked for when your own tiles or your pins change and
 * at each of your decisions (the tiles in sight change too), never on a bot's
 * beat alone. With Hints off only the pinned hands show: they are your choice.
 */
export async function refreshHints(force = false): Promise<void> {
  const panel = $("#closest");
  const mine = pinsNow();
  if (
    (!hintsOn && mine.length === 0) ||
    state.payload === null ||
    // The closest hands are the Western catalogue's.
    onTable().style !== "western" ||
    onTable().outcome !== null ||
    onTable().view.phase === "finished"
  ) {
    // A sheet opened from the panel goes with it; one opened from the index stays.
    if (!panel.hidden) closeHandDetail();
    panel.hidden = true;
    hintsFor = null;
    return;
  }
  // The panel is worked out when you have a decision to make (`force`), and
  // then stays as it is while the bots play: it changes once per decision,
  // not at every tile that passes. Only the first board of a game builds it
  // unasked.
  if (!force && hintsFor !== null && !panel.hidden) return;
  const player = onTable().view.player;
  const melds = player.melds.map((meld) => meld.tiles.join()).join("/");
  const key = `${onTable().game}|${player.hand.join()}|${melds}|${mine.join()}|${hintsOn}|${hintStyle.id}`;
  if (!force && key === hintsFor) return;
  // A new position: what the panel showed so far is what the arrows compare with.
  if (key !== hintsFor) {
    previousChance = shownChance;
    shownChance = new Map();
  }
  hintsFor = key;
  try {
    // The places the pins leave are the suggestions'.
    const room = Math.max(1, MAX_PINS - mine.length);
    // Only the styles that pick discoveries read what the player has met.
    const style = hintStyle.id === "likeliest" ? "" : `&style=${hintStyle.id}&seen=${encodeURIComponent(familiar.query())}`;
    const answer = await request<ClosestPayload>(
      `/api/closest?game=${encodeURIComponent(onTable().game)}&limit=${room}&pins=${encodeURIComponent(mine.join())}${style}`,
    );
    if (hintsFor !== key) return;
    // A discovery shown is one sighting more familiar, once per position.
    if (hintStyle.rotates && hintsOn && recorded !== key) {
      recorded = key;
      const found = answer.hands.slice(0, room).filter((hand) => hand.pick === "discover").map((hand) => hand.pattern);
      if (found.length > 0) familiar.recordShown(found);
    }
    if (!hintsOn && answer.pinned.length === 0) panel.hidden = true;
    else renderHints(hintsOn ? answer.hands.slice(0, room) : [], answer.pinned);
  } catch {
    panel.hidden = true;
  }
}

export const TIER_LABEL: Readonly<Record<Tier, string>> = {
  half: "Half limit",
  limit: "Limit",
  middle: "Middle limit",
  double: "Double limit",
  calculate: "Calculated score",
};

export function worth(tier: Tier, points: number | null): string {
  return points === null ? TIER_LABEL[tier] : `${TIER_LABEL[tier]} · ${points.toLocaleString("en")}`;
}

/** Each scoring of a hand, one line apiece: what it pays and when (`readings` from the hand index). */
export function readingList(readings: readonly HandReading[]): HTMLSpanElement {
  const list = document.createElement("span");
  list.className = "reading-list";
  for (const reading of readings) {
    const line = document.createElement("span");
    line.className = "reading-line";
    const value = document.createElement("strong");
    value.textContent = worth(reading.concealedTier, reading.concealedPoints);
    line.append(value, ` ${reading.scoringWhen}`);
    list.append(line);
  }
  return list;
}

/** The book's words for how a hand may be played: Concealed, or Exposed (melds may be called). */
export function playWord(concealedOnly: boolean): string {
  return concealedOnly ? "Concealed" : "Exposed";
}

/* ------------------------------------------------------------ the chance */

/**
 * The chance of completing a hand is shown as a band, never as a number: a
 * player gets the gist of what can still be built (and what to give up)
 * without fixing on percentages the estimate is not that precise about.
 */

export { chanceBand, chanceWords };

/**
 * The chance as a ring that fills clockwise from the top, in its band's
 * colour. The band's name is always written beside it, so colour is never
 * the only sign.
 */
export function chanceRing(chance: number): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", "chance-ring");
  svg.setAttribute("aria-hidden", "true");
  const radius = 6;
  const around = 2 * Math.PI * radius;
  const track = document.createElementNS(ns, "circle");
  track.setAttribute("class", "chance-track");
  const fill = document.createElementNS(ns, "circle");
  fill.setAttribute("class", "chance-fill");
  for (const circle of [track, fill]) {
    circle.setAttribute("cx", "8");
    circle.setAttribute("cy", "8");
    circle.setAttribute("r", String(radius));
  }
  const share = Math.max(0, Math.min(1, chance));
  // Anything above nothing shows at least a sliver, so "under 1%" is not an empty ring (a remote hand's ring is almost empty).
  const shown = share === 0 ? 0 : Math.max(share, 0.02);
  fill.setAttribute("stroke-dasharray", `${(shown * around).toFixed(2)} ${around.toFixed(2)}`);
  svg.classList.add(`chance-${chanceBand(share).id}`);
  svg.append(track, fill);
  return svg;
}

/**
 * The ring and the band's name together (the hand's sheet, the index), with an arrow when the hand moved
 * up or down a band since your previous decision (`trend`: bands moved).
 */
export function chanceBadge(chance: number, trend = 0): HTMLSpanElement {
  const badge = chanceMark(chance, trend);
  const band = document.createElement("span");
  band.className = "chance-band";
  band.textContent = chanceBand(chance).name;
  badge.insertBefore(band, badge.querySelector(".chance-trend"));
  return badge;
}

/** The ring alone, with its arrow when the hand moved a band: the panel's row. */
function chanceMark(chance: number, trend = 0): HTMLSpanElement {
  const mark = document.createElement("span");
  mark.className = "chance";
  mark.append(chanceRing(chance));
  if (trend !== 0) {
    const arrow = document.createElement("span");
    arrow.className = trend > 0 ? "chance-trend chance-up" : "chance-trend chance-down";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = trend > 0 ? "\u25b2" : "\u25bc";
    mark.append(arrow);
  }
  return mark;
}

/**
 * Each hand's chance as the panel shows it now, and as it showed it at your
 * previous decision: the arrows compare the two, so drawing the same
 * position again (a pin, Hints on) keeps its arrows.
 */
let shownChance = new Map<string, number>();
let previousChance = new Map<string, number>();

/** How many bands `hand` moved since your previous decision. */
function trendOf(hand: ClosestHand): number {
  const key = `${state.payload?.game}|${hand.pattern}`;
  shownChance.set(key, hand.chance);
  const before = previousChance.get(key);
  return before === undefined ? 0 : bandRank(hand.chance) - bandRank(before);
}

/** A drawing pin: the mark of a pinned hand. */
export function pinIcon(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "play-icon pin-icon");
  svg.setAttribute("aria-hidden", "true");
  for (const d of ["M9 3h6l-1 6 3.5 3.5V14h-11v-1.5L10 9z", "M12 14v7"]) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** A small spark: the mark of a hand offered as an idea that may be new to the player. */
export function newIcon(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "play-icon new-icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z");
  svg.append(path);
  return svg;
}

/** One row of the panel: a hand, how far it is, and its icon. `hand` is null for a pinned hand out of reach. */
function hintRow(hand: ClosestHand | null, { name: label, pinned }: { name: string; pinned: boolean }) {
  const item = document.createElement("li");
  const row = document.createElement("button");
  row.type = "button";
  row.className = "closest-item";
  const away = hand === null;
  const trend = away ? 0 : trendOf(hand);
  const moved = trend === 0 ? "" : `, ${trend > 0 ? "up" : "down"} since your last move`;
  row.setAttribute(
    "aria-label",
    `${pinned ? "Pinned: " : ""}${label}${
      away
        ? ", out of reach: more than six tiles away, or no longer possible with the tiles in sight or your exposed melds"
        : `, ${hand.pick === "discover" ? "an idea that may be new to you, " : ""}${hand.away === 0 ? "complete" : chanceWords(hand.chance)}${moved}, ${hand.concealedOnly ? "concealed, no exposed melds" : "exposed melds allowed"}${hand.requiresSelfDrawn ? ", self-drawn only" : ""}${hand.nearer ? (hand.nearer.barred !== null ? ", a nearer version is barred" : ", a nearer version is out of tiles") : ""}`
    }. Tap for details.`,
  );
  // The chance leads the row as a ring alone, in its band's colour and filled
  // as far as the chance goes: the panel is too narrow for the band's name,
  // which the hand's sheet and a screen reader give.
  const name = document.createElement("span");
  name.className = "closest-name";
  if (!away && hand.away > 0) name.append(chanceMark(hand.chance, trend));
  if (pinned) name.append(pinIcon());
  if (!away && hand.pick === "discover") name.append(newIcon());
  name.append(label);
  const meta = document.createElement("span");
  meta.className = "closest-meta";
  const piece = (words: string, className?: string) => {
    const span = document.createElement("span");
    if (className) span.className = className;
    span.textContent = words;
    return span;
  };
  if (away) {
    meta.append(piece("Out of reach"));
  } else {
    // How it is played and what it pays; a complete hand says so first.
    if (hand.away === 0) meta.append(piece("Complete", "closest-done"), piece("\u00b7"));
    meta.append(
      piece(playWord(hand.concealedOnly)),
      piece("\u00b7"),
      ...(hand.requiresSelfDrawn ? [piece("Self-drawn"), piece("\u00b7")] : []),
      piece(hand.points === null ? "calculated" : hand.points.toLocaleString("en")),
    );
  }
  row.append(name, meta);
  return { item, row };
}

function renderHints(hands: readonly ClosestHand[], pinned: readonly PinnedHand[]): void {
  const panel = $("#closest");
  const title = document.createElement("p");
  title.className = "closest-title";
  const ideas = hands.some((hand) => hand.pick === "discover");
  title.textContent =
    pinned.length === 0
      ? ideas ? "Closest and new hands" : "Closest hands"
      : hands.length === 0 ? "Pinned hands" : ideas ? "Pinned, closest and new" : "Pinned and closest";
  if (hands.length === 0 && pinned.length === 0) {
    const empty = document.createElement("p");
    empty.className = "closest-empty";
    empty.textContent = "Nothing within six tiles yet.";
    panel.replaceChildren(title, empty);
    panel.hidden = false;
    return;
  }
  const list = document.createElement("ol");
  const rows = [
    ...pinned.map((entry) => ({ pattern: entry.pattern, hand: entry.hand, name: entry.name, pinned: true })),
    ...hands.map((hand) => ({ pattern: hand.pattern, hand, name: hand.name, pinned: false })),
  ];
  for (const entry of rows) {
    const { item, row } = hintRow(entry.hand, entry);
    row.addEventListener("click", () => void openHandDetail(entry.pattern, entry.hand));
    item.append(row);
    list.append(item);
  }
  panel.replaceChildren(title, list);
  panel.hidden = false;
}

/* --------------------------------------------------------- hand detail */

function closeHandDetail(): void {
  const sheet = $("#hand-detail");
  if (sheet.hidden) return;
  sheet.hidden = true;
  sheet.replaceChildren();
}

/** A card the book prints in place of a tile, such as "Any tile paired". */
function anyChip(words: string): HTMLSpanElement {
  const chip = document.createElement("span");
  chip.className = "chip chip-any";
  chip.textContent = words;
  return chip;
}

/** One printed picture: the book's tiles in the book's order and grouping, with the pill of where it is printed below. */
function sampleFigure(sample: HandSample): HTMLElement {
  const figure = document.createElement("figure");
  figure.className = "detail-sample";
  const tiles = document.createElement("div");
  tiles.className = "sample-tiles";
  for (const group of sample.groups) {
    const set = document.createElement("span");
    set.className = "sample-group";
    for (const tile of group) set.append(typeof tile === "string" ? faceChip(tile) : anyChip(tile.any));
    tiles.append(set);
  }
  figure.append(tiles);
  for (const text of sample.notes) {
    const note = document.createElement("p");
    note.className = "sample-note";
    note.textContent = text;
    figure.append(note);
  }
  const caption = document.createElement("figcaption");
  for (const source of sample.sources) {
    const badge = document.createElement("span");
    badge.className = "sample-source";
    badge.textContent = `${source.book.includes("Companion") ? "Companion" : "Illustrated"} p. ${source.page}`;
    caption.append(badge);
  }
  if (sample.label !== null) caption.append(sample.label);
  figure.append(caption);
  return figure;
}

function sampleSection(samples: readonly HandSample[], pages: PageRefs, example: readonly string[]): HTMLElement {
  const companionOnly = companionRules();
  const wrap = document.createElement("section");
  wrap.className = "detail-book";
  const heading = document.createElement("h3");
  heading.textContent =
    samples.length === 0 ? "Example hand (not from a book)" : samples.length === 1 ? "Sample hand from the book" : "Sample hands from the books";
  wrap.append(heading);
  if (samples.length === 0) {
    const tiles = document.createElement("div");
    tiles.className = "sample-tiles";
    for (const key of example) tiles.append(faceChip(key));
    const none = document.createElement("p");
    none.className = "detail-muted";
    none.textContent = companionOnly
      ? `The Companion lists this hand (${bookPages(pages, true)}) without a picture.`
      : `The books list this hand (${bookPages(pages)}) without a picture.`;
    wrap.append(tiles, none);
    return wrap;
  }
  for (const sample of samples) wrap.append(sampleFigure(sample));
  return wrap;
}

/**
 * The icon button, top right of a hand's sheet, that pins the hand to the
 * panel or unpins it. `null` before a game (pins belong to a game). A fourth
 * pin is not taken: the button stays but says so when tapped (`note`), and
 * unpinning one frees a place.
 */
function pinControl(pattern: string): { button: HTMLButtonElement; note: HTMLParagraphElement } | null {
  if (state.payload === null) return null;
  const game = onTable().game;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "pin-button";
  const note = document.createElement("p");
  note.className = "detail-muted pin-note";
  note.setAttribute("role", "status");
  note.hidden = true;
  const show = () => {
    const pinned = pins.has(game, pattern);
    const blocked = !pinned && pins.full(game);
    const words = pinned ? "Unpin from hints" : "Pin to hints";
    button.replaceChildren(pinIcon());
    button.setAttribute("aria-label", blocked ? `${words}: all ${MAX_PINS} pins are in use` : words);
    button.setAttribute("aria-pressed", String(pinned));
    button.classList.toggle("is-blocked", blocked);
    return blocked;
  };
  button.addEventListener("click", () => {
    if (show()) {
      note.textContent = `All ${MAX_PINS} pins are in use. Unpin a hand to pin this one.`;
      note.hidden = false;
      return;
    }
    note.hidden = true;
    pins.toggle(game, pattern);
    show();
    for (const listener of pinListeners) listener();
    void refreshHints(true);
  });
  show();
  return { button, note };
}

/** A small value chip: a muted label and the words. */
function factChip(label: string | null, words: string): HTMLSpanElement {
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
function withLeft(key: string, count: number, left: number | undefined): Node {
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

/**
 * The tiles still needed, one fan per kind (a chip per copy needed). Where another tile would do as well (a 4 where the
 * 1 completes a pair) it follows the chip after "or", each standing in for
 * one copy.
 */
function needChips(into: HTMLElement, progress: ClosestHand): void {
  const standIns = new Map((progress.instead ?? []).map((entry) => [entry.need, entry.or]));
  const unseen = progress.unseen ?? {};
  for (const { key, count, left } of needGroups(progress)) {
    const group = document.createElement("span");
    group.className = "need-pick";
    group.append(withLeft(key, count, left));
    const or = standIns.get(key);
    if (or !== undefined) {
      const word = document.createElement("span");
      word.className = "need-or";
      word.textContent = "or";
      group.append(word);
      for (const other of or) group.append(withLeft(other, 1, unseen[other]));
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", `${tileWords(key)} or ${or.map(tileWords).join(" or ")}`);
    }
    into.append(group);
  }
}

/**
 * When a needed tile is one the player already holds, say it is one more the
 * hand wants (the pair beside a run cannot use the run's own tile).
 */
function anotherNote(progress: ClosestHand): HTMLParagraphElement | null {
  const held = progress.another ?? [];
  if (held.length === 0) return null;
  const note = document.createElement("p");
  note.className = "detail-muted need-note";
  const names = held.map(tileWords);
  const list = names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  note.textContent = `You already hold the ${list}; this hand wants one more.`;
  return note;
}

/**
 * The sheet for one hand. `progress` is the hand's closest-hands entry (how
 * many tiles away, which ones), or null when the hand is out of reach or no
 * hand is being played.
 */
export async function openHandDetail(pattern: string, progress: ClosestHand | null = null): Promise<void> {
  let detail: HandDetail;
  try {
    detail = await request<HandDetail>(`/api/hand?pattern=${encodeURIComponent(pattern)}`);
  } catch {
    return;
  }
  const sheet = $("#hand-detail");
  const card = document.createElement("div");
  card.className = "detail-card hand-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", detail.name);

  // Top row: the name, then the pin and the close cross at the right.
  const close = document.createElement("button");
  close.type = "button";
  close.className = "detail-close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "\u00d7";
  close.addEventListener("click", closeHandDetail);
  const heading = document.createElement("h2");
  heading.textContent = detail.name;
  const actions = document.createElement("div");
  actions.className = "detail-actions";
  const pin = pinControl(pattern);
  if (pin !== null) actions.append(pin.button);
  actions.append(close);
  const head = document.createElement("div");
  head.className = "detail-head";
  head.append(heading, actions);

  // The chips each open a note, one at a time: opening one closes the others.
  const notes: { button: HTMLElement; note: HTMLElement }[] = [];
  const wireNote = (button: HTMLElement, note: HTMLElement) => {
    notes.push({ button, note });
    button.addEventListener("click", () => {
      const opening = note.hidden;
      for (const other of notes) {
        other.note.hidden = true;
        other.button.setAttribute("aria-expanded", "false");
      }
      note.hidden = !opening;
      button.setAttribute("aria-expanded", String(opening));
    });
  };

  // In a Goulash with the half-limit bar a scoring the bar leaves out is not offered (C p. 55): Big Robert pays only its limit.
  const excluded = state.payload?.view?.excludedHands ?? [];
  const inPlay = detail.readings.filter((reading) => !readingBarred(reading, excluded));
  const readings = inPlay.length > 0 ? inPlay : detail.readings;
  const barred = detail.readings.filter((reading) => !readings.includes(reading));
  const one = readings[0] ?? detail;
  // The bar can leave out only the exposed scoring (Dragonfly): the hand is then concealed only here (#295).
  const exposedOut = !detail.concealedOnly && readings.length > 0 && readings.every((reading) => exposedBarred(reading, excluded));
  const concealedOnly = detail.concealedOnly || exposedOut;

  // How it is played and what it pays, in one row of chips. The play chip
  // opens the long explanation, which a player needs once and then knows.
  const rule = document.createElement("button");
  rule.type = "button";
  rule.className = "detail-fact detail-rule";
  rule.setAttribute("aria-expanded", "false");
  rule.setAttribute("aria-controls", "hand-rule-note");
  const ruleChevron = document.createElement("span");
  ruleChevron.className = "rule-chevron";
  ruleChevron.setAttribute("aria-hidden", "true");
  rule.append(playWord(concealedOnly), ruleChevron);
  const ruleNote = document.createElement("p");
  ruleNote.className = "detail-note";
  ruleNote.id = "hand-rule-note";
  ruleNote.hidden = true;
  ruleNote.textContent =
    (concealedOnly
      ? "Build it entirely from your own tiles. Do not call Pung, Kong or Chow on a discard: " +
        "one exposed meld and this hand is gone. You may still win on a discard."
      : "You may call discards to make exposed melds and still win this hand, " +
        "though it pays less than playing it concealed.") +
    (detail.requiresSelfDrawn ? " Self-drawn: every tile, the winning one included, must come from the wall." : "");
  wireNote(rule, ruleNote);
  const facts = document.createElement("div");
  facts.className = "detail-facts";
  // A hand offered as an idea that may be new says so first, with the same
  // spark the panel's row carries, so the mark never has to be guessed at.
  let newNote: HTMLElement | null = null;
  let chanceNote: HTMLElement | null = null;
  if (progress?.pick === "discover") {
    const fresh = document.createElement("button");
    fresh.type = "button";
    fresh.className = "detail-fact detail-new";
    fresh.setAttribute("aria-expanded", "false");
    fresh.setAttribute("aria-controls", "hand-new-note");
    fresh.append(newIcon(), "New");
    const freshChevron = document.createElement("span");
    freshChevron.className = "rule-chevron";
    freshChevron.setAttribute("aria-hidden", "true");
    fresh.append(freshChevron);
    newNote = document.createElement("p");
    newNote.className = "detail-note";
    newNote.id = "hand-new-note";
    newNote.hidden = true;
    newNote.textContent =
      "The hints offer this as an idea that may be new to you: a hand you have not met much yet, " +
      "so you can learn what else is out there. How often that happens is your choice, under " +
      "Settings, Game, Hint style: Likeliest never offers new hands, Mixed offers one, Discovery offers only new ones.";
    wireNote(fresh, newNote);
    facts.append(fresh);
  }
  facts.append(rule);
  // How it is played, how far you are, and last what it pays: the panel's order.
  let selfNote: HTMLElement | null = null;
  if (detail.requiresSelfDrawn) {
    const self = document.createElement("button");
    self.type = "button";
    self.className = "detail-fact detail-self";
    self.setAttribute("aria-expanded", "false");
    self.setAttribute("aria-controls", "hand-self-note");
    const selfChevron = document.createElement("span");
    selfChevron.className = "rule-chevron";
    selfChevron.setAttribute("aria-hidden", "true");
    self.append("Self-drawn", selfChevron);
    selfNote = document.createElement("p");
    selfNote.className = "detail-note";
    selfNote.id = "hand-self-note";
    selfNote.hidden = true;
    selfNote.textContent =
      "This hand only counts if you win on a tile you draw yourself. Every tile of it, the winning one " +
      "included, must come from the wall, so you cannot win it on another player's discard.";
    wireNote(self, selfNote);
    facts.append(self);
  }
  if (progress !== null) {
    if (progress.away === 0) {
      const far = factChip(null, "Complete");
      far.classList.add("detail-done");
      facts.append(far);
    } else {
      // The band opens a note on what the chance means, like the play chip.
      const far = document.createElement("button");
      far.type = "button";
      far.className = "detail-fact detail-chance";
      far.setAttribute("aria-label", chanceWords(progress.chance));
      far.setAttribute("aria-expanded", "false");
      far.setAttribute("aria-controls", "hand-chance-note");
      const farChevron = document.createElement("span");
      farChevron.className = "rule-chevron";
      farChevron.setAttribute("aria-hidden", "true");
      far.append(chanceBadge(progress.chance), farChevron);
      chanceNote = document.createElement("p");
      chanceNote.className = "detail-note";
      chanceNote.id = "hand-chance-note";
      chanceNote.hidden = true;
      chanceNote.textContent =
        "How likely you are to complete this hand if you play only for it from now on. It is worked out " +
        "from what you can see: the rest of the hand is played out up to two thousand times, the tiles " +
        "you cannot see dealt at random, so every discard and exposed meld counts. It is a building chance, not a winning chance: another " +
        "player going out first is not counted. " + bandOdds(progress.chance) + " An arrow means it moved a band since your last move. " +
        "You can turn hints off from the menu's Hints button, and change which hands they suggest " +
        "under Settings, Game, Hint style.";
      wireNote(far, chanceNote);
      facts.append(far);
    }
  }
  const concealedWorth = worth(one.concealedTier, one.concealedPoints);
  const exposedWorth = concealedOnly || one.exposedTier === null ? null : worth(one.exposedTier, one.exposedPoints);
  // A hand with more than one scoring gets a "Pays" chip over the range; it opens each scoring and when it applies.
  const scorings = readings.length > 1;
  let paysNote: HTMLElement | null = null;
  if (scorings) {
    const values = readings.map((reading) => reading.concealedPoints);
    const known = values.filter((value): value is number => value !== null);
    const range = known.length < values.length
      ? "Varies"
      : `${Math.min(...known).toLocaleString("en")}\u2013${Math.max(...known).toLocaleString("en")}`;
    const pays = document.createElement("button");
    pays.type = "button";
    pays.className = "detail-fact detail-pays";
    pays.setAttribute("aria-expanded", "false");
    pays.setAttribute("aria-controls", "hand-pays-note");
    const paysLabel = document.createElement("small");
    paysLabel.textContent = "Pays";
    const paysChevron = document.createElement("span");
    paysChevron.className = "rule-chevron";
    paysChevron.setAttribute("aria-hidden", "true");
    pays.append(paysLabel, range, paysChevron);
    paysNote = document.createElement("div");
    paysNote.className = "detail-note";
    paysNote.id = "hand-pays-note";
    paysNote.hidden = true;
    paysNote.append(readingList(readings));
    wireNote(pays, paysNote);
    facts.append(pays);
  } else {
    if (exposedWorth === null || exposedWorth === concealedWorth) {
      // One value when the hand pays the same either way, or cannot be exposed.
      facts.append(factChip("Pays", concealedWorth));
    } else {
      facts.append(factChip("Concealed", concealedWorth), factChip("Exposed", exposedWorth));
    }
  }

  const lede = document.createElement("p");
  lede.className = "detail-lede";
  lede.textContent = detail.description;

  card.append(head);
  if (pin !== null) card.append(pin.note);
  card.append(facts, ...[newNote, selfNote, chanceNote, paysNote].filter((note) => note !== null), ruleNote);

  // First the book's sample hand, then what the hand is, below it. A
  // Companion-only table sees the Companion's pictures and pages alone.
  const samples = visibleSamples(detail.samples, companionRules());
  card.append(sampleSection(samples, detail.pages, detail.example), lede);
  if (inPlay.length === 0 && detail.readings.length > 0) {
    // Every scoring of this hand is half limit: the bar leaves the whole hand out.
    const bar = document.createElement("p");
    bar.className = "detail-muted detail-barred";
    bar.textContent = barredNote();
    card.append(bar);
  }
  if (exposedOut) {
    // Said in the open, not only behind the play chip: the panel showed this hand exposed before (#295).
    const bar = document.createElement("p");
    bar.className = "detail-muted detail-barred";
    bar.textContent = exposedBarredNote();
    card.append(bar);
  }
  if (barred.length > 0) {
    const bar = document.createElement("p");
    bar.className = "detail-muted detail-barred";
    bar.textContent =
      `Not in this Goulash: ${barred.map((reading) => `${worth(reading.concealedTier, reading.concealedPoints)} ${reading.scoringWhen ?? ""}`.trim()).join("; ")}. ` +
      "Half-limit hands are barred in a Goulash at this table (Companion p. 55).";
    card.append(bar);
  }

  // Then, clearly apart, your own hand: the tiles still needed to complete it.
  if (progress !== null) {
    const yours = document.createElement("section");
    yours.className = "detail-yours";
    const need = document.createElement("span");
    need.className = "closest-need detail-need";
    if (progress.away === 0) {
      need.textContent = "Complete: you can declare it.";
    } else {
      needChips(need, progress);
    }
    const heading = document.createElement("h3");
    heading.textContent = progress.away === 0 ? "Your hand" : "Tiles you still need";
    yours.append(heading, need);
    if (progress.away > 0) {
      // The long explanation waits behind the heading: tap it to read.
      const left = document.createElement("p");
      left.className = "detail-muted need-note";
      left.id = "hand-need-note";
      left.hidden = true;
      const more = document.createElement("button");
      more.type = "button";
      more.className = "need-more";
      more.setAttribute("aria-expanded", "false");
      more.setAttribute("aria-controls", "hand-need-note");
      const moreChevron = document.createElement("span");
      moreChevron.className = "rule-chevron";
      moreChevron.setAttribute("aria-hidden", "true");
      more.append(heading.textContent, moreChevron);
      heading.replaceChildren(more);
      more.addEventListener("click", () => {
        left.hidden = !left.hidden;
        more.setAttribute("aria-expanded", String(!left.hidden));
      });
      left.textContent =
        "The number under each tile: copies you have not seen yet, in the wall or another player's hand. Overlapping tiles are copies this hand needs more than once, all from that number. " +
        "The chance reads them, and every claim this hand may make. " +
        "It is the chance to build this hand by the end of the wall, not to win with it: another player going out first is not counted.";
      yours.append(left);
      const note = anotherNote(progress);
      if (note !== null) yours.append(note);
      // Which scoring these tiles are for, and a nearer version that is barred or out of tiles.
      for (const words of [versionNote(progress), nearerNote(progress, tileWords)]) {
        if (words === null) continue;
        const line = document.createElement("p");
        line.className = "detail-muted need-note need-version";
        line.textContent = words;
        yours.append(line);
      }
    }
    card.append(yours);
  }

  sheet.replaceChildren(card);
  sheet.hidden = false;
  close.focus();
}

$("#hand-detail").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) closeHandDetail();
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeHandDetail();
});

function showHintsButton(): void {
  showToggle("#hints", hintsOn);
}
showHintsButton();

$("#hints").addEventListener("click", () => {
  hintsOn = !hintsOn;
  try {
    storage()?.setItem(HINTS_KEY, hintsOn ? "on" : "off");
  } catch {
    // Private mode: the choice lasts for this visit.
  }
  showHintsButton();
  for (const listener of hintsListeners) listener(hintsOn);
  void refreshHints(true);
});
