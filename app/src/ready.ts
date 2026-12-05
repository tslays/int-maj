/**
 * The waits panel's content, worked out from the answer alone (pure, tested
 * on its own): on your own turn, for the tile you have lifted, what your hand
 * would wait on after throwing it, how many of each tile you have not seen,
 * and what each wins (`payload.readyAfter`). The
 * engine fills both per style (`Style.readyOf`); this only words them, so a
 * new style needs no change here beyond the words for its kind of value.
 */

import type { ReadyView, ReadyWait, StatePayload, Tier, WaitValue, WaitWin } from "engine";
import { handLabel, type HandNamesId } from "./hand-names.ts";
import { styleUi } from "./style-ui.ts";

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
  /** The lifted tile whose throw would leave these waits. */
  readonly throwing: string;
  readonly rows: readonly ReadyRow[];
  /** Copies left of all the tiles that win, unseen by you. */
  readonly total: number;
  /** Some tile wins (a panel of "No win" tiles alone says the hand only looks ready). */
  readonly wins: boolean;
  /** Riichi names a win from the wall Tsumo; the other styles say self-draw. */
  readonly tsumo: boolean;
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
    case "han":
      // Riichi (no table yet): "3 han 30 fu", "Mangan", "Yakuman".
      if (value.limit !== null) return value.limit.charAt(0).toUpperCase() + value.limit.slice(1);
      return `${value.han} han ${value.fu} fu`;
  }
}

function sameValue(a: WaitWin, b: WaitWin): boolean {
  return valueWords(a.value) === valueWords(b.value);
}

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function rowOf(wait: ReadyWait, name: (win: WaitWin) => string, tsumo: boolean): ReadyRow {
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
      : { tile, left, value: valueWords(win.value), hand: name(win), tag: "self-draw", note: note === null ? (tsumo ? "Tsumo only" : "Self-draw only") : capital(note) };
  }
  const drawn = selfDrawn !== null && !sameValue(onDiscard, selfDrawn) ? `${valueWords(selfDrawn.value)} ${tsumo ? "by tsumo" : "self-drawn"}` : null;
  return { tile, left, value: valueWords(onDiscard.value), hand: name(onDiscard), tag: null, note: drawn };
}

/**
 * The panel for the answer on the table, or null when there is nothing to
 * show. It shows only on your own turn, for the hand tile you have lifted
 * (`lifted`): the waits its throw would leave, if it leaves any. Show waits
 * off, nothing lifted, or the hand over: null.
 */
export function readyModel(
  payload: StatePayload | null | undefined,
  on: boolean,
  lifted: string | null,
  names: HandNamesId = "english",
): ReadyModel | null {
  if (!on || payload === null || payload === undefined || lifted === null) return null;
  if (payload.view.phase === "finished") return null;
  const named = styleUi(payload.style).handNames;
  const name = (win: WaitWin) => (named ? handLabel(win.id, win.name, names) : win.name);
  const ready: ReadyView | null = (payload.readyAfter ?? []).find((entry) => entry.tile === lifted)?.ready ?? null;
  if (ready === null || ready.waits.length === 0) return null;
  const rows = ready.waits.map((wait) => rowOf(wait, name, payload.style === "riichi"));
  const winning = rows.filter((row) => row.tag !== "no-win");
  return {
    throwing: lifted,
    rows,
    total: winning.reduce((sum, row) => sum + row.left, 0),
    wins: winning.length > 0,
    tsumo: payload.style === "riichi",
  };
}

/** The panel's spoken heading: "After this throw · 3 left", "Looks ready: no win". */
export function readyHeading(model: ReadyModel): string {
  if (!model.wins) return "Looks ready: no win";
  return `After this throw · ${model.total === 0 ? "none left" : `${model.total} left`}`;
}

/** The tiles that leave you waiting when thrown, for the marks on your hand (preview). */
export function readyThrows(payload: StatePayload | null | undefined, on: boolean): Set<string> {
  if (!on || payload === null || payload === undefined) return new Set();
  return new Set((payload.readyAfter ?? []).map((entry) => entry.tile));
}
