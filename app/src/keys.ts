/**
 * Playing from the keyboard with a handful of keys whose meaning follows the
 * situation (`keymap.ts`): at your hand ← → lift a tile and Enter throws it;
 * ↑ goes to the buttons above it, where ← → choose and Enter presses; Esc
 * passes. When a discard is offered and there is nothing to throw, the
 * buttons are chosen at once.
 *
 * Nothing on the table shows the keys: the guide's "With a keyboard" card lists them
 * (on a device with a mouse) and one first-game tip (`tips.ts`) points there.
 * They do nothing while a sheet, the start screen, practice or a result is
 * up, or while you type in a field: those have keys of their own.
 */

import { commandFor, wrap } from "./keymap.ts";
import { claimsOpen } from "./claims.ts";
import { doraOpen } from "./dora-sheet.ts";
import { legalDiscard, lessonLocked, lessonLockedTap, lessonShowing, lessonTapAny, throwTile, tickFor, toggleGoulashPick } from "./input.ts";
import { practiceOpen } from "./practice.ts";
import { $, board, onTable, state } from "./shared.ts";
import { pondZoomed } from "./stage.ts";
import type { HandEntry } from "./board.ts";
import { startOpen } from "./start.ts";

/** The tile the keys stand on in a Goulash (half raised), or null. */
let cursor: HandEntry | null = null;
/** Whether the last thing you used was the keyboard: only then do the buttons take focus by themselves. */
let keyboard = false;

/** Whether the table should leave this key press alone. */
function blocked(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || state.payload === null) return true;
  if (event.target instanceof Element && (event.target as Element).closest<HTMLElement>("input, textarea, select, [contenteditable]")) return true;
  if (startOpen() || practiceOpen() || claimsOpen() || doraOpen()) return true;
  if (!$("#result").hidden || !$("#hand-index").hidden) return true;
  return [...document.querySelectorAll<HTMLElement>(".hand-detail")].some((sheet) => !sheet.hidden);
}

const inGoulash = () => onTable().legalActions.some((action) => action.type === "GoulashExchange");

/** The action buttons on screen now (the top-down view hides the claims). */
function buttons(): HTMLButtonElement[] {
  return [...$("#actions").querySelectorAll<HTMLButtonElement>("button")].filter((button) => !button.disabled && button.offsetParent !== null);
}

/** The button the keys stand on, or null when they stand on the hand. */
function chosen(): HTMLButtonElement | null {
  const active = document.activeElement;
  return active instanceof HTMLButtonElement && buttons().includes(active) ? active : null;
}

/** Lift the tile `step` along from the lifted one (or move the Goulash cursor), round the ends. */
function moveInHand(step: number): void {
  const hand = board.hand;
  if (hand.length === 0 || pondZoomed()) return;
  const goulash = inGoulash();
  const from = goulash ? cursor : board.lifted;
  const at = from === null ? -1 : hand.indexOf(from);
  const next = at < 0 ? (step > 0 ? 0 : hand.length - 1) : wrap(at + step, hand.length);
  const entry = hand[next]!;
  if (entry === from) return;
  if (goulash) {
    if (from !== null && hand.includes(from)) void board.peek(from, false);
    cursor = entry;
    void board.peek(entry, true);
  } else {
    if (board.lifted !== null) void board.lift(board.lifted, false);
    void board.lift(entry, true);
  }
  tickFor(entry);
}

/** Enter at the hand: throw the lifted tile, or pick in a Goulash. */
function pressInHand(): void {
  if (pondZoomed()) return;
  if (inGoulash()) {
    if (cursor === null || !board.hand.includes(cursor) || state.busy) return;
    toggleGoulashPick(cursor);
    // A tile put back drops to the row; the cursor still stands on it.
    if (!board.raised.has(cursor)) void board.peek(cursor, true);
    return;
  }
  const entry = board.lifted;
  if (entry !== null && legalDiscard(entry.key) !== null) throwTile(entry);
}

function moveInButtons(step: number): void {
  const all = buttons();
  const at = all.indexOf(chosen()!);
  if (all.length > 0) all[wrap(at + step, all.length)]!.focus();
}

window.addEventListener("pointerdown", () => {
  keyboard = false;
}, true);

// Capture: ahead of the sheets' own Escape, so an open sheet still closes first and nothing passes.
window.addEventListener(
  "keydown",
  (event) => {
    if (blocked(event)) return;
    const button = chosen();
    const command = commandFor(event, button === null ? "hand" : "buttons");
    if (command === null) return;
    event.preventDefault();
    keyboard = true;
    // A lesson shows a set: Enter goes on, and nothing lifts the tiles meanwhile.
    if (lessonShowing()) {
      if (command.type === "press" && !event.repeat) lessonTapAny();
      return;
    }
    // A lesson's locked hand: the arrows lift nothing, Enter says what to do instead.
    if (lessonLocked() && button === null && (command.type === "move" || command.type === "press")) {
      if (command.type === "press" && !event.repeat) lessonLockedTap();
      return;
    }
    if (event.repeat && command.type !== "move") return;
    switch (command.type) {
      case "move":
        if (button === null) moveInHand(command.step);
        else moveInButtons(command.step);
        break;
      case "press":
        if (button === null) pressInHand();
        else button.click();
        break;
      case "zone":
        if (command.to === "buttons") buttons()[0]?.focus();
        else button?.blur();
        break;
      case "pass":
        buttons().find((item) => item.classList.contains("act-pass") && item.dataset.pass === "true")?.click();
        break;
    }
  },
  true,
);

/**
 * New choices are on screen (`showChoices` in main.js): the Goulash cursor
 * starts again, and when a discard is offered and you cannot throw, the
 * buttons are chosen for a keyboard player, starting at Pass.
 */
export function keysOnChoices(): void {
  if (cursor !== null && board.hand.includes(cursor)) void board.peek(cursor, false);
  cursor = null;
  const canThrow = onTable().legalActions.some((action) => action.type === "Discard");
  if (keyboard && !canThrow && !inGoulash()) buttons()[0]?.focus();
}
