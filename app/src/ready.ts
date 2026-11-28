/**
 * The waits panel's content, worked out from the answer alone (pure, tested
 * on its own): what your hand waits on, how many of each tile you have not
 * seen, and what each wins, as `payload.ready` (13 tiles) or, on your own
 * turn, `payload.readyAfter` for the tile you have lifted (the preview). The
 * engine fills both per style (`Style.readyOf`); this only words them, so a
 * new style needs no change here beyond the words for its kind of value.
 */

import type { Action, ReadyView, ReadyWait, StatePayload, Tier, WaitValue, WaitWin } from "engine";
import { handLabel, type HandNamesId } from "./hand-names.ts";

export interface ReadyRow {
  readonly tile: string;
  /** Copies you have not seen. */
  readonly left: number;
  /** "4 tai", "500", "1,408": what the win pays, off a discard where it can be one; null for no win. */
  readonly value: string | null;
  /** The hand the tile makes, in the chosen names; null for no win. */
  readonly hand: string | null;
  /** The tag on the tile: no win at all, a win only when drawn, or barred off a discard for now. */
  readonly tag: "no-win" | "self-draw" | "barred" | null;
  /** What the tag means, or how a self-drawn win pays more; null when there is nothing to add. */
  readonly note: string | null;
}

export interface ReadyModel {
  /** "preview": the waits the lifted tile's throw would leave; "choice": those a button (Pass, a call) would leave. */
  readonly mode: "preview" | "choice";
  /** The lifted tile, in preview. */
  readonly throwing: string | null;
  readonly rows: readonly ReadyRow[];
  /** Copies left of all the tiles that win, unseen by you. */
  readonly total: number;
  /** Some tile wins (a panel of "No win" tiles alone says the hand only looks ready). */
  readonly wins: boolean;
}

const TIER_WORDS: Readonly<Record<Tier, string>> = {
  half: "Half limit",
  limit: "Limit",
  middle: "Middle limit",
  double: "Double limit",
  calculate: "Calculated",
};

/** What a win pays, in its style's words. */
export function valueWords(value: WaitValue): string {
  switch (value.kind) {
    case "tai":
      return value.limit ? `Limit · ${value.tai} tai` : `${value.tai} tai`;
    case "points":
      // Points as the hints panel shows them ("500"); a tier without a figure by its name.
      return value.points !== null ? value.points.toLocaleString("en") : TIER_WORDS[value.tier];
  }
}

function sameValue(a: WaitWin, b: WaitWin): boolean {
  return valueWords(a.value) === valueWords(b.value);
}

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function rowOf(wait: ReadyWait, name: (win: WaitWin) => string): ReadyRow {
  const { tile, unseen: left, onDiscard, selfDrawn, note } = wait;
  if (onDiscard === null && selfDrawn === null) {
    return { tile, left, value: null, hand: null, tag: "no-win", note: note === null ? null : capital(note) };
  }
  if (onDiscard === null) {
    const win = selfDrawn!;
    // Barred off a discard only until the next turn (Singapore S-027/S-028), or for good: a hand that
    // must be drawn, or one a discard leaves under the minimum.
    return note !== null && note.includes("next turn")
      ? { tile, left, value: valueWords(win.value), hand: name(win), tag: "barred", note: capital(note) }
      : { tile, left, value: valueWords(win.value), hand: name(win), tag: "self-draw", note: note === null ? "Self-draw only" : capital(note) };
  }
  const drawn = selfDrawn !== null && !sameValue(onDiscard, selfDrawn) ? `${valueWords(selfDrawn.value)} self-drawn` : null;
  return { tile, left, value: valueWords(onDiscard.value), hand: name(onDiscard), tag: null, note: drawn };
}

/**
 * The panel for the answer on the table, or null when there is nothing to
 * show. It shows only at a choice, never on its own between turns: `lifted`
 * is the hand tile you have lifted on your own turn (its throw's waits), and
 * `choice` the waits a button under the pointer would leave (Pass: the wait
 * you have; a call: `readyAfterCalls`). Show waits off or the hand over: null.
 */
export function readyModel(
  payload: StatePayload | null | undefined,
  on: boolean,
  lifted: string | null,
  names: HandNamesId = "english",
  choice: ReadyView | null = null,
): ReadyModel | null {
  if (!on || payload === null || payload === undefined) return null;
  if (payload.view.phase === "finished") return null;
  const singapore = payload.style === "singapore";
  const name = (win: WaitWin) => (singapore ? handLabel(win.id, win.name, names) : win.name);
  let ready: ReadyView | null = choice;
  let mode: ReadyModel["mode"] = "choice";
  if (ready === null && lifted !== null) {
    ready = (payload.readyAfter ?? []).find((entry) => entry.tile === lifted)?.ready ?? null;
    mode = "preview";
  }
  if (ready === null || ready.waits.length === 0) return null;
  const rows = ready.waits.map((wait) => rowOf(wait, name));
  const winning = rows.filter((row) => row.tag !== "no-win");
  return {
    mode,
    throwing: mode === "preview" ? lifted : null,
    rows,
    total: winning.reduce((sum, row) => sum + row.left, 0),
    wins: winning.length > 0,
  };
}

/** Copies left of the winning tiles of a wait; 0 for none. */
export function widthOf(ready: ReadyView | null | undefined): number {
  if (ready === null || ready === undefined) return 0;
  return ready.waits.filter((wait) => wait.onDiscard !== null || wait.selfDrawn !== null).reduce((sum, wait) => sum + wait.unseen, 0);
}

/** The wait a call on offer would leave (`readyAfterCalls`), or undefined when the payload says nothing of it. */
export function callWait(payload: StatePayload | null | undefined, call: Action): ReadyView | null | undefined {
  const key = JSON.stringify(call);
  return payload?.readyAfterCalls?.find((entry) => JSON.stringify(entry.call) === key)?.ready;
}

/**
 * The wait you have before a choice: in a claim window the one you hold; on
 * your own turn the widest a throw would leave. 0 when you do not wait.
 */
export function waitNow(payload: StatePayload | null | undefined): number {
  if (payload === null || payload === undefined) return 0;
  const after = (payload.readyAfter ?? []).map((entry) => widthOf(entry.ready));
  return Math.max(widthOf(payload.ready), ...after, 0);
}

/**
 * The tab on a choice's button: the wait it leaves, beside the one you have.
 * "wait 6" (the same), "wait 8 ▲" (more tiles left), "wait 3 ▼" (fewer),
 * "no wait" (it breaks the wait).
 */
export function waitTab(after: ReadyView | null, now: number): { text: string; tone: "same" | "more" | "fewer" | "none" } {
  const width = widthOf(after);
  if (after === null || !after.waits.some((wait) => wait.onDiscard !== null || wait.selfDrawn !== null)) return { text: "no wait", tone: "none" };
  if (width > now) return { text: `wait ${width} \u25b2`, tone: "more" };
  if (width < now) return { text: `wait ${width} \u25bc`, tone: "fewer" };
  return { text: `wait ${width}`, tone: "same" };
}

/** The panel's spoken heading: "After this throw · 3 left", "Waiting · 7 left", "Looks ready: no win". */
export function readyHeading(model: ReadyModel): string {
  if (!model.wins) return "Looks ready: no win";
  const left = model.total === 0 ? "none left" : `${model.total} left`;
  return model.mode === "preview" ? `After this throw · ${left}` : `Waiting · ${left}`;
}

/** The tiles that leave you waiting when thrown, for the marks on your hand (preview). */
export function readyThrows(payload: StatePayload | null | undefined, on: boolean): Set<string> {
  if (!on || payload === null || payload === undefined) return new Set();
  return new Set((payload.readyAfter ?? []).map((entry) => entry.tile));
}
