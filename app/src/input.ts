/**
 * Hand input: tap to lift, tap again to discard, drag to re-arrange, swipe up
 * to throw, and picking the three tiles of a goulash exchange (a tap picks or
 * puts back, a sideways drag still arranges the hand, #119). A tap on the
 * ponds toggles the zoomed, top-down view of the discards.
 */

import { showGoulashPicked } from "./goulash.ts";
import type { Action } from "engine";
import type { HandEntry } from "./board.ts";
import { $maybe, board, onTable, state } from "./shared.ts";
import { pondTap, pondZoomed, renderer, setPondZoom } from "./stage.ts";
import { claimsTap, openClaims } from "./claims.ts";
import { openDora } from "./dora-sheet.ts";
import { sound } from "./sound.ts";

/** A pointer held down on a hand tile, and what it has done so far. */
interface Press {
  entry: HandEntry;
  goulash?: boolean;
  wasSelected?: boolean;
  touch: boolean;
  x: number;
  y: number;
  dragging: boolean;
  id: number;
  /** Drawn up far enough to throw on release. */
  armed?: boolean;
  /** Moved sideways enough to rearrange the hand. */
  sideways?: boolean;
}

let press: Press | null = null; // the tile under a held pointer
let goulashPicks: HandEntry[] = [];
let act: (action: Action) => Promise<unknown> = async () => {};
/** Whether a throw may be sent now (a lesson takes only the one it asks for, `course.ts`). */
let allow: (action: Action) => boolean = () => true;
/** A tap on a hand tile, by its key; true when the lesson took it, so it throws nothing. */
let tap: (key: string) => boolean = () => false;
/** A lesson shows a set (`course.ts`): its tiles stay up, and any tap on the table goes on instead. */
let showing: () => boolean = () => false;
let tapAny: () => void = () => {};
/** A lesson locks the hand (`course.ts`): a tap on it only nudges, nothing lifts, drags or throws. */
let locked: () => boolean = () => false;
let lockedTap: () => void = () => {};

/** A lesson shows a set: the keys go on with Enter and lift nothing (`keys.ts`). */
export const lessonShowing = (): boolean => showing();
export const lessonTapAny = (): void => tapAny();
/** A lesson locks the hand: the keys lift nothing and Enter only nudges (`keys.ts`). */
export const lessonLocked = (): boolean => locked();
export const lessonLockedTap = (): void => lockedTap();

/**
 * `hooks.act` sends one of your decisions (owned by the turn loop in main.js);
 * `allow` may refuse a throw before it starts; `tap` hears every tap on a hand tile.
 */
export function installInput(hooks: {
  act: (action: Action) => Promise<unknown>;
  allow?: (action: Action) => boolean;
  tap?: (key: string) => boolean;
  showing?: () => boolean;
  tapAny?: () => void;
  locked?: () => boolean;
  lockedTap?: () => void;
}): void {
  act = hooks.act;
  if (hooks.allow !== undefined) allow = hooks.allow;
  if (hooks.tap !== undefined) tap = hooks.tap;
  if (hooks.showing !== undefined) showing = hooks.showing;
  if (hooks.tapAny !== undefined) tapAny = hooks.tapAny;
  if (hooks.locked !== undefined) locked = hooks.locked;
  if (hooks.lockedTap !== undefined) lockedTap = hooks.lockedTap;
}

/**
 * A new prompt normally leaves a pre-selected tile raised: it is the tile you
 * chose while the bots played, and your own turn carries on from it. `keep`
 * false (the goulash exchange, which lifts its own picks) puts it down.
 */
export function clearSelection(keep = false): void {
  if (keep || board.lifted === null) return;
  void board.lift(board.lifted, false);
}

/** A new goulash exchange starts with no tiles picked. */
export function resetGoulash(): void {
  goulashPicks = [];
  board.lowerAll();
}

/** Pick a tile for the goulash pass, or put a picked one back (a tap, or Space in `keys.ts`). */
export function toggleGoulashPick(entry: HandEntry): void {
  const index = goulashPicks.indexOf(entry);
  if (index >= 0) {
    goulashPicks.splice(index, 1);
    void board.raise(entry, false);
    tickFor(entry);
  } else if (goulashPicks.length < 3) {
    goulashPicks.push(entry);
    void board.raise(entry, true);
    tickFor(entry);
  }
  const confirm = $maybe<HTMLButtonElement>("#goulash-confirm");
  if (confirm) confirm.disabled = goulashPicks.length !== 3;
  showGoulashPicked(goulashPicks.length);
}

/** The keys of the tiles picked for the goulash exchange so far. */
export function goulashKeys(): string[] {
  return goulashPicks.map((entry) => entry.key);
}

/** Riichi: Riichi was tapped, so the next tile thrown declares it (the Riichi action, not a Discard). */
let riichiOn = false;
export const riichiMode = (): boolean => riichiOn;
export function setRiichiMode(on: boolean): void {
  riichiOn = on;
}
/** What takes riichi back (`main.ts`): called when a tile that cannot declare it is tapped. */
let riichiCancel: () => void = () => {};
export function setRiichiCancel(cancel: () => void): void {
  riichiCancel = cancel;
}

/**
 * The action that throws this tile, if you may throw it now: only on your own
 * turn, never while the table runs. With Riichi tapped, only a tile that can
 * declare it throws, and as the Riichi action.
 */
export function legalDiscard(key: string): Action | null {
  if (state.busy || state.payload === null) return null;
  const legal = onTable().legalActions;
  if (riichiOn) return legal.find((action) => action.type === "Riichi" && action.tile === key) ?? null;
  return legal.find((action) => action.type === "Discard" && action.tile === key) ?? null;
}

/** The quiet click of a hand tile, pitched by where it sits along the hand. */
export function tickFor(entry: HandEntry): void {
  const at = board.hand.indexOf(entry);
  sound.cue("tick", { pitch: board.hand.length > 1 ? at / (board.hand.length - 1) : 0.5 });
}

/** Throw a hand tile you may throw now (a tap, a swipe, or Enter in `keys.ts`). */
export function throwTile(entry: HandEntry): void {
  // Riichi chosen, and a tile tapped that cannot declare it: riichi is taken back and nothing is thrown (tap again to throw it as usual).
  if (riichiOn && legalDiscard(entry.key) === null && !state.busy && state.payload !== null && onTable().legalActions.some((action) => action.type === "Discard" && action.tile === entry.key)) {
    riichiCancel();
    return;
  }
  const discard = legalDiscard(entry.key);
  if (discard === null || !allow(discard)) return;
  board.noteThrow(entry);
  sound.cue("lift");
  void act(discard);
}

renderer.domElement.addEventListener("pointerdown", (event) => {
  // A lesson shows a set: any tap on the table goes on, and does nothing else (no lift, no zoom).
  if (showing()) {
    tapAny();
    return;
  }
  // Zoomed, the hand is off screen: no tile is under the finger.
  const entry = pondZoomed() ? null : board.pick(event);
  // A lesson's locked hand: a tap on it says what to do instead, and lifts nothing.
  if (entry !== null && locked()) {
    lockedTap();
    return;
  }
  // A tap on the ponds (not on a hand tile, and with no tile lifted to put
  // down) zooms in on them from above; a tap anywhere zooms back. It works
  // while the bots play too: that is when you study the discards.
  const free = entry === null && (pondZoomed() || board.lifted === null || state.busy || state.payload === null);
  // A tap between a seat's wall and the rail, or on its melds, opens the
  // claims sheet on that seat: every player's melds and bonus tiles, upright.
  // Riichi: a tap on the dead wall (the dora indicators, or the replacement tiles) opens the dora sheet.
  const dead = free && !pondZoomed() ? board.deadWallTap(event) : null;
  if (dead !== null) {
    openDora(dead);
    return;
  }
  const claims = free && !pondZoomed() ? claimsTap(event) : null;
  if (claims !== null) {
    openClaims(claims);
    return;
  }
  if (free && pondTap(event)) {
    setPondZoom(!pondZoomed());
    return;
  }
  // Your hand can be arranged and tiles lifted at any time, the bots' turns
  // included; throwing is checked by `legalDiscard` below.
  if (state.payload === null) return;
  const legal = onTable().legalActions;

  if (legal.some((action) => action.type === "GoulashExchange")) {
    // The pick happens on release: a press that turns into a sideways drag arranges the hand instead.
    if (state.busy || entry === null) return;
    press = { entry, goulash: true, touch: event.pointerType === "touch", x: event.clientX, y: event.clientY, dragging: false, id: event.pointerId };
    renderer.domElement.setPointerCapture?.(event.pointerId);
    return;
  }

  if (entry === null) {
    if (board.lifted !== null) void board.lift(board.lifted, false);
    return;
  }
  // A tap the lesson takes is only that (the lesson shows the set it means):
  // the release throws nothing (with a mouse, hover has already lifted the
  // tile, so the click would otherwise also count as the second tap that throws).
  if (tap(entry.key)) return;
  // Press on a hand tile: a tap selects / moves the lift / discards, a drag re-arranges.
  const wasSelected = entry === board.lifted;
  if (board.lifted === null) {
    void board.lift(entry, true);
    tickFor(entry); // the first tap on a tile: it clicks up
  }
  press = {
    entry,
    wasSelected,
    touch: event.pointerType === "touch",
    x: event.clientX,
    y: event.clientY,
    dragging: false,
    id: event.pointerId,
  };
  renderer.domElement.setPointerCapture?.(event.pointerId);
});

const DRAG_SLOP = 6;
/** Sideways travel (css px), more than the rise, before a drag counts as re-arranging the hand. */
const SORT_SLOP = 28;
/** The same for a finger: wider, as a thumb wobbles and the tiles are small (#269). */
const SORT_SLOP_TOUCH = 44;
const sortSlop = (press: Press) => (press.touch ? SORT_SLOP_TOUCH : SORT_SLOP);
/** A carried tile swiped this far up (css px), more up than sideways, is thrown on release. */
const THROW_RISE = 56;

function throwing(event: PointerEvent, held: Press): boolean {
  const rise = held.y - event.clientY;
  return rise >= THROW_RISE && rise >= Math.abs(event.clientX - held.x);
}

/**
 * With a mouse (or pen) the tile under the pointer is pre-selected: on your
 * turn a click discards it. On the bots' turns it lifts and marks its copies
 * in the ponds just the same, so you can look at your options early; a click
 * then throws nothing (`legalDiscard`).
 */
function hover(event: PointerEvent): void {
  if (press !== null || state.payload === null || pondZoomed() || locked()) return;
  if (onTable().legalActions.some((action) => action.type === "GoulashExchange")) return;
  const entry = board.pick(event);
  if (entry === board.lifted) return;
  if (board.lifted !== null) void board.lift(board.lifted, false);
  if (entry !== null) {
    void board.lift(entry, true);
    tickFor(entry);
  }
}

renderer.domElement.addEventListener("pointerleave", (event) => {
  if (showing() || event.pointerType === "touch" || press !== null || board.lifted === null) return;
  void board.lift(board.lifted, false);
});

renderer.domElement.addEventListener("pointermove", (event) => {
  // A set a lesson shows stays as it is: hover lifts nothing meanwhile.
  if (showing()) return;
  if (event.pointerType !== "touch" && press === null) hover(event);
  const held = press;
  if (held === null || event.pointerId !== held.id) return;
  if (held.goulash) {
    // Only a clearly sideways drag arranges; nothing is thrown in an exchange.
    if (!held.dragging) {
      const across = Math.abs(event.clientX - held.x);
      if (across < sortSlop(held) || across <= Math.abs(event.clientY - held.y)) return;
      held.dragging = true;
    }
    board.dragTo(held.entry, event, true);
    return;
  }
  if (!held.dragging) {
    if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < DRAG_SLOP) return;
    held.dragging = true;
    if (board.lifted !== null && board.lifted !== held.entry) void board.lift(board.lifted, false);
    board.lifted = held.entry;
  }
  // A swipe up swells the tile only where letting go would throw it.
  const armed = legalDiscard(held.entry.key) !== null && throwing(event, held);
  if (armed !== held.armed) {
    held.armed = armed;
    if (board.armThrow(held.entry, armed) && armed) tickFor(held.entry);
  }
  // Re-arranging (which turns auto sort off) starts only once the drag is clearly
  // sideways; a swipe up that merely drifts left or right must not reorder.
  const across = Math.abs(event.clientX - held.x);
  if (!held.sideways && across >= sortSlop(held) && across > held.y - event.clientY) held.sideways = true;
  board.dragTo(held.entry, event, held.sideways === true && !armed);
});

function endPress(event: PointerEvent, cancelled: boolean): void {
  if (press === null || event.pointerId !== press.id) return;
  const { entry, wasSelected, dragging, armed, touch, goulash } = press;
  press = null;
  renderer.domElement.releasePointerCapture?.(event.pointerId);
  if (goulash) {
    if (dragging) void board.settle();
    else if (!cancelled && !state.busy) toggleGoulashPick(entry);
    return;
  }
  if (dragging) board.armThrow(entry, false);
  if (dragging && armed && !cancelled && legalDiscard(entry.key) !== null) {
    // Swiped up and let go: the tile is thrown onto the table.
    throwTile(entry);
    return;
  }
  if (dragging) {
    // Dropped: it settles where it was carried; nothing is thrown.
    void board.settle();
    return;
  }
  if (cancelled) {
    if (board.lifted !== null) void board.lift(board.lifted, false);
    return;
  }
  if (board.lifted === entry) {
    if (!wasSelected) return; // first tap: it stays lifted
    const discard = legalDiscard(entry.key);
    if (discard === null) {
      // Nothing to throw (the bots play): a second touch tap puts the tile back; a mouse
      // click leaves the hovered tile up, as the hover would only lift it again.
      if (touch) void board.lift(entry, false);
      return;
    }
    throwTile(entry);
    return;
  }
  // A second tile tapped while one is lifted: the lift moves to it (to compare
  // discards by touch); a second tap on that tile discards it.
  if (board.lifted !== null) void board.lift(board.lifted, false);
  void board.lift(entry, true);
  tickFor(entry);
}

renderer.domElement.addEventListener("pointerup", (event) => endPress(event, false));
renderer.domElement.addEventListener("pointercancel", (event) => endPress(event, true));
