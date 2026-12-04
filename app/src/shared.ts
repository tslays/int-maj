/**
 * What the table's modules share: the DOM shorthand, the one piece of mutable
 * game state, the board, storage, the transport and a few small helpers.
 */

import type { LedgerEntry, LocalApi, Seat, TablePayload } from "engine";
import { appearance } from "./appearance.ts";
import { Board } from "./board.ts";
import { errorLog } from "./diagnostics.ts";
import { startingPoints } from "./sticks.ts";

export const SEATS: readonly Seat[] = ["E", "S", "W", "N"];
export const WIND_NAME: Readonly<Record<string, string>> = { E: "East", S: "South", W: "West", N: "North" };

/**
 * The page element `selector` names. The table's elements are in `index.html`
 * from the start, so a missing one is a broken page, not a case to handle.
 */
export function $<E extends HTMLElement = HTMLElement>(selector: string): E {
  const element = document.querySelector<E>(selector);
  if (element === null) throw new Error(`the page has no ${selector}`);
  return element;
}

/** The page element `selector` names, or null where a page may not have it. */
export function $maybe<E extends HTMLElement = HTMLElement>(selector: string): E | null {
  return document.querySelector<E>(selector);
}

/** The running game: the local api, the latest answer, and the loop's flags. */
export const state: {
  api: LocalApi | null;
  payload: TablePayload | null;
  busy: boolean;
  newGameWanted: boolean;
  callsOff: boolean;
  /** Playing in an online room (`online.ts`), not against the bots on this device. */
  online: boolean;
} = {
  api: null,
  payload: null,
  busy: false,
  /** New game was asked for while busy; the turn loop starts it when it stops. */
  newGameWanted: false,
  callsOff: false,
  online: false,
};
export const board = new Board();

/**
 * The answer on the table. Everything that reads it runs after the first one
 * arrived, so its absence is a bug, not a state.
 */
export function onTable(): TablePayload {
  if (state.payload === null) throw new Error("no game on the table yet");
  return state.payload;
}

/** How the table takes in an answer (`main.ts`): animated, or set down at once; `opening` plays a new hand's opening. */
export type ApplyAnswer = (next: TablePayload, options?: { animated?: boolean; opening?: boolean }) => Promise<unknown>;

export function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Ask the in-page table; `T` is the shape that path answers (`engine`'s payload types). */
export async function request<T = TablePayload>(path: string, body?: unknown): Promise<T> {
  if (state.api === null) throw new Error("the table is not ready");
  try {
    return (await state.api.request(path, body)) as T;
  } catch (error) {
    // A refused request is kept for the problem report; the query string is left out.
    errorLog.note(`request ${path.split("?")[0]}`, error);
    throw error;
  }
}

export function seatName(seat: Seat): string {
  const current = onTable();
  if (seat === current.seat) return "You";
  const entry = current.table.find((item) => item.seat === seat);
  return entry ? (WIND_NAME[entry.wind] ?? seat) : seat;
}

export function ledgerTotals(ledger: readonly LedgerEntry[]): Record<Seat, number> {
  const totals: Record<Seat, number> = { E: 0, S: 0, W: 0, N: 0 };
  for (const entry of ledger) {
    if (entry.points === null) continue;
    totals[entry.to] += entry.points;
    totals[entry.from] -= entry.points;
  }
  return totals;
}

export function scores(): Record<Seat, number> {
  const table = onTable();
  const current = ledgerTotals(table.view.ledger);
  const result = { E: 0, S: 0, W: 0, N: 0 } as Record<Seat, number>;
  // A style that plays from a running score (Riichi) sends it: the points before this hand,
  // and the riichi deposits paid in and taken out this hand join the ledger's change.
  const running = table.view.scores;
  if (running !== undefined) {
    for (const entry of table.view.deposits ?? []) current[entry.seat] += entry.direction === "in" ? -entry.points : entry.points;
    for (const seat of SEATS) result[seat] = running[seat] + current[seat];
    return result;
  }
  // The engine and saved games hold only what each seat has won or lost; the stack the style
  // starts from (the Western book's 16,000, Singapore's 200 u) is added here.
  const start = startingPoints(table.style);
  for (const seat of SEATS) result[seat] = start + (table.scoresBefore?.[seat] ?? 0) + current[seat];
  return result;
}

/** The picture of one face in the chosen face set (Settings, Style). */
export function faceUrl(key: string): string {
  return `assets/faces/${appearance.faces.id}/${redFiveBase(key, appearance.faces.swatch.redFives)}.svg`;
}

/**
 * A red five (b0, c0, o0: Riichi) has its own art in the Riichi sets; the other
 * set draws it from the plain five, tinted red (`.chip-red`, and in `tiles.ts` on the table).
 */
export const isRedFace = (key: string): boolean => /^[bco]0$/.test(key);
const redFiveBase = (key: string, own: boolean): string => (isRedFace(key) && !own ? `${key[0]}5` : key);

/**
 * Point a face picture at the chosen set: its `data-face` names the tile. A
 * set whose art leaves the white dragon blank gets the drawn frame instead.
 */
export function dressFace(image: HTMLImageElement): void {
  const key = image.dataset.face ?? "";
  image.src = faceUrl(key);
  image.parentElement?.classList.toggle("chip-white", key === "dW" && appearance.faces.swatch.frame !== null);
  image.parentElement?.classList.toggle("chip-red", isRedFace(key) && !appearance.faces.swatch.redFives);
}

/** Every face picture on the page follows a change of face set. */
appearance.faces.onChange(() => {
  for (const image of document.querySelectorAll<HTMLImageElement>("img[data-face]")) dressFace(image);
});

export function faceChip(key: string | null): HTMLSpanElement {
  const chip = document.createElement("span");
  chip.className = "chip";
  if (key === null) {
    chip.classList.add("chip-back");
    return chip;
  }
  const image = document.createElement("img");
  image.dataset.face = key;
  image.alt = key;
  chip.append(image);
  dressFace(image);
  return chip;
}

/** The hand set the hand on the table was dealt under (the Companion's hands before a game). */
export function handSetInForce(): string {
  return state.payload?.houseRules?.handSet ?? "companion";
}

/** `{ byHand: true }` puts it right above your hand, where a drag has your eyes (#269). */
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string, { byHand = false }: { byHand?: boolean } = {}): void {
  const element = $("#toast");
  element.classList.toggle("by-hand", byHand);
  element.textContent = text;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (element.hidden = true), 3200);
}

/* A menu toggle shows its state by its glow alone: lit = on, the label stays the word. */
export function showToggle(selector: string, on: boolean): void {
  const button = $(selector);
  button.classList.toggle("on", on);
  button.setAttribute("aria-pressed", String(on));
}
