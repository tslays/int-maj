/**
 * The 3D table: boot, the turn loop and the wiring.
 *
 * The game runs in the page (`engine/table/local.js`, which answers the
 * table service's routes with no server). Each answer is handed to the board, which animates the change;
 * the loop then either lets the bots take their next decision, one per beat,
 * or shows you the choices the engine offers. The rest of the screen lives in
 * its own modules: `hints.ts`, `input.ts`, `result.ts`, `menu.ts`, `report.ts`
 * (shared state and helpers in `shared.ts`).
 */

import { createLocalApi } from "engine";
import { BUILD } from "./build-info.ts";
import { watchErrors } from "./diagnostics.ts";
import type { Action, ActionType, GameView, Seat, StatePayload, ReadyView, StepDone, TablePayload } from "engine";
import { playOpening } from "./ceremony.ts";
import { openingPref } from "./opening.ts";
import { clearSelection, goulashKeys, installInput, resetGoulash } from "./input.ts";
import { keysOnChoices } from "./keys.ts";
import { refreshGoulash } from "./goulash.ts";
import { receivedPlan } from "./received.ts";
import { familiar } from "./familiar.ts";
import { closestHandsOn, onHintsChange, refreshHints } from "./hints.ts";
import { fishDown, fishingMarks, fishNoteText } from "./fishing-marks.ts";
import { callWait, readyModel, readyThrows, waitNow, waitTab } from "./ready.ts";
import { renderReady } from "./ready-panel.ts";
import { showWaits } from "./show-waits.ts";
import { handNames } from "./hand-names.ts";
import { warmIndex } from "./handbook.ts";
import { installMenu } from "./menu.ts";
import { awaitingNextHand, installOnline, leaveRoom, openRoomSheet, sendAction } from "./online.ts";
import { houseRules, installOptions } from "./options.ts";
import { gameStyle, rulesEntry } from "./game-style.ts";
import { sgRules } from "./sg-rules.ts";
import { newBonusMoments, newInstantNotices } from "./instant-notice.ts";
import { celebrateBonus, celebrateInstant } from "./celebrate.ts";
import { flyChips } from "./chip-flight.ts";
import { CHIPS } from "./sticks.ts";
import { level } from "./level.ts";
import { pace } from "./pace.ts";
import "./report.ts";
import "./support.ts";
import { installResult, showOutcome } from "./result.ts";
import { $, board, faceChip, $maybe, onTable, request, scores, seatName, state, storage, toast } from "./shared.ts";
import { sound } from "./sound.ts";
import { firstVisit, hideTip, tipForChoices } from "./tips.ts";
import { installScreenGuard } from "./screen-guard.ts";
import { hideStart, installStart, showStart, startOpen } from "./start.ts";
import { installPractice, openPractice, practiceOpen } from "./practice.ts";
import { ALL_FACES, faceStats, initTiles, preloadFaces, tileOrder } from "./tiles.ts";
import { firstFrameAt, frame, mountStage, pondZoomed, renderer, requestRender, screenPoint, setConsoleShown, setPondZoom, sleep, updateConsole, viewport } from "./stage.ts";
import { createAutoZoom } from "./auto-zoom.ts";
import { phoneDiscards } from "./phone-discards.ts";
import { roundLayersWanted } from "./layout.ts";
import { discardLayout } from "./discard-layout.ts";
import { installAppearance } from "./appearance-apply.ts";
import { openClaims, refreshClaims } from "./claims.ts";
import { halfLimitBarred, isGoulashView } from "./goulash-bar.ts";
import { hideRoundBadge, showRoundBadge } from "./round-badge.ts";
import { statsGame, statsVisit } from "./stats.ts";

const CALL_WORD: Readonly<Record<string, string>> = { pung: "Pung", kong: "Kong", chow: "Chow", mahjong: "Mah Jong" };
const BEAT_AFTER_THROW = 320;
const BEAT_AFTER_DRAW = 140;
/** Auto zoom: how long the last throw before your turn (or a call offered to you) stays seen from above. */
const ZOOM_HOLD = 900;

/** `litView`: the view whose turn the light shows (kept back while a move still animates). */
function refreshConsole(litView: GameView = onTable().view): void {
  const view = onTable().view;
  const totals = scores();
  const fishing = new Set(view.fishing.map((entry) => entry.seat));
  const info = {
    round: view.prevailingWind,
    hand: view.handNumber,
    // The tiles still to be drawn (live wall plus loose pair), as the engine counts them.
    wall: onTable().wall.draws,
    goulash: isGoulashView(view),
    goulashBarred: halfLimitBarred(view.excludedHands),
    seats: onTable().table.map((entry) => ({
      rel: board.rel(entry.seat),
      wind: entry.wind,
      score: totals[entry.seat],
      dealer: entry.dealer,
      // Shown the fish (#118): a small fish beside the wind for the rest of the hand.
      fishing: fishing.has(entry.seat),
      turn: litView.phase !== "finished" && litView.turn === entry.seat,
    })),
  };
  updateConsole(info);
  // The centre pile has the middle: the console goes, and the round badge under the menu tells the round and your seat (#122).
  setConsoleShown(!discardLayout.pile);
  if (discardLayout.pile) showRoundBadge(info);
  else hideRoundBadge();
}
discardLayout.onChange(() => {
  if (state.payload !== null) refreshConsole();
});

/* --------------------------------------------------------- call-outs */

async function callOut(seat: Seat, word: string, hold = 700): Promise<void> {
  const element = document.createElement("div");
  element.className = `callout${word === "Mah Jong" ? " callout-win" : ""}`;
  element.textContent = word;
  const point = screenPoint(board.seatPoint(seat));
  element.style.left = `${Math.max(70, Math.min(viewport.width - 70, point.x))}px`;
  element.style.top = `${Math.max(40, Math.min(viewport.height - viewport.strip - 30, point.y))}px`;
  document.body.append(element);
  await sleep(pace.scale(hold));
  element.classList.add("callout-out");
  setTimeout(() => element.remove(), 300);
}

/* --------------------------------------------------------- applying answers */

/**
 * Celebrate the instant payments an answer brought (Singapore), and the bonus
 * tiles worth a moment: a bite, a set or a kong you collect gets the gold
 * banner, the fanfare and the chips flying to you from each payer; another
 * seat's gets a bubble over their seat and its chips fly there (yours among
 * them, if you paid). An animal, or a flower of the seat's own number, gets
 * a sparkle first. Only for play as it happens: a move in the same hand, or
 * a hand just dealt with its opening shown; an undo, a resumed or replayed
 * hand celebrates nothing. Each seat's moments follow one another; after a
 * call ("Kong") they wait for its bubble. The returned promises end when the
 * words have gone (the chips may still be settling).
 */
function instantNotices(
  before: StatePayload | null,
  next: StatePayload,
  { animated, opening, after }: { animated: boolean; opening: boolean; after: boolean },
): Promise<void>[] {
  if (next.style !== "singapore") return [];
  const sameHand = before !== null && before.game === next.game && before.view.handNumber === next.view.handNumber;
  const wanted = sameHand ? animated : opening;
  if (!wanted) return [];
  const you = next.seat;
  const notices = sameHand && next.view.ledger.length <= before.view.ledger.length ? [] : newInstantNotices(sameHand ? before.view.ledger : null, next.view.ledger, you, { table: next.table });
  // A tile that completes a bite is celebrated with the bite, not on its own as well.
  const inEvent = new Set(notices.flatMap((notice) => notice.tiles.map((tile) => `${notice.to}:${tile}`)));
  const moments = newBonusMoments(sameHand ? before.table : null, next.table).filter((moment) => !inEvent.has(`${moment.seat}:${moment.tile}`));
  if (notices.length === 0 && moments.length === 0) return [];
  const where = (seat: Seat) => screenPoint(board.seatPoint(seat));
  const queued = new Map<Seat, number>();
  const slot = (seat: Seat, ms: number) => {
    const at = queued.get(seat) ?? (after ? 700 : 0);
    queued.set(seat, at + ms);
    return sleep(pace.scale(at));
  };
  const out: Promise<void>[] = [];
  for (const moment of moments) {
    const mine = moment.seat === you;
    out.push(
      slot(moment.seat, 750).then(() => {
        sound.cue("bonus", { ...board.ear(moment.seat), own: mine });
        return celebrateBonus({ moment, mine, at: where(moment.seat), scale: (ms) => pace.scale(ms) });
      }),
    );
  }
  for (const notice of notices) {
    const mine = notice.to === you;
    out.push(
      slot(notice.to, mine ? 2300 : 1800).then(() => {
        if (mine) sound.cue("bite");
        else sound.cue("biteOther", board.ear(notice.to));
        void flyChips({
          payers: notice.payers,
          to: notice.to,
          set: CHIPS,
          point: where,
          total: notice.points,
          mine,
          animate: openingPref.enabled,
          scale: (ms) => pace.scale(ms),
          onLand: (value, pan) => sound.cue("chip", { value, pan }),
        });
        return celebrateInstant({
          notice,
          mine,
          at: where(notice.to),
          scale: (ms) => pace.scale(ms),
          payerNames: (seats) => `from ${listNames(seats.map((seat) => (seat === you ? "you" : seatName(seat))))}`,
        });
      }),
    );
  }
  return out;
}

/** "South, West and North". */
function listNames(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

let previousFishing = new Set<Seat>();

/**
 * The tiles a Goulash exchange brought in stay marked (#119, #163) until the
 * next exchange replaces them or the first tile of the hand is thrown.
 */
function markReceivedTiles(before: StatePayload | null, next: StatePayload): void {
  const plan = receivedPlan(before, next);
  if (plan === "clear") board.clearReceived();
  else if (plan !== null) board.markReceived(plan);
}

/**
 * With Hints on, on your discard turn, a fish on each hand tile whose discard
 * leaves you fishing; lifting one names the hand under the tiles. The offer
 * itself still comes after the throw.
 */
function markFishingTiles(): void {
  board.markFishing(fishingMarks(state.payload, closestHandsOn()));
  board.markReady(readyThrows(state.payload, showWaits.on));
}
/** The tile you have lifted on your own turn, for the waits panel's preview. */
let liftedKey: string | null = null;
board.onLiftNote = (hand, key) => {
  liftedKey = key;
  const shown = showWaitsPanel();
  // The waits panel over the lifted tile says it all; the fish's note is for a table without it.
  const note = $("#fish-note");
  note.textContent = hand === null ? "" : fishNoteText(hand);
  note.hidden = hand === null || shown;
};
onHintsChange(() => markFishingTiles());

/**
 * The waits panel: what your hand waits on while you hold 13 tiles, or on
 * your own turn what the lifted tile's throw would leave (Show waits).
 */
/** The choice under the pointer (Pass or a call) whose wait the panel shows, over its button. */
let choice: { ready: ReadyView; element: HTMLElement } | null = null;

/** The call a first tap has armed (touch): raised, its waits shown; a second tap makes it. */
let armed: HTMLElement | null = null;

function arm(element: HTMLElement | null): void {
  armed?.classList.remove("act-armed");
  armed = element;
  armed?.classList.add("act-armed");
}

// A tap anywhere but the armed call (the table, your hand, another button) puts it down again.
document.addEventListener(
  "pointerdown",
  (event) => {
    if (armed === null || armed.contains(event.target as Node)) return;
    const was = armed;
    arm(null);
    if (choice?.element === was) {
      choice = null;
      showWaitsPanel();
    }
  },
  true,
);

function showWaitsPanel(): boolean {
  const payload = state.payload;
  const own = payload !== null && payload.view.phase === "discard" && payload.view.turn === payload.seat;
  const shownChoice = choice !== null && choice.element.isConnected ? choice : null;
  const model = readyModel(payload, showWaits.on, own ? liftedKey : null, handNames.id, shownChoice?.ready ?? null);
  let anchor: { x: number; top: number } | null = null;
  if (model !== null && model.mode === "choice" && shownChoice !== null) {
    const rect = shownChoice.element.getBoundingClientRect();
    anchor = { x: rect.left + rect.width / 2, top: rect.top };
  } else if (model !== null) {
    anchor = board.handAnchor(true);
  }
  renderReady($("#waits"), model, anchor, [...document.querySelectorAll<HTMLElement>("#actions .act, #actions .act-note")]);
  return model !== null;
}
window.addEventListener("resize", () => void showWaitsPanel());
showWaits.onChange(() => markFishingTiles());
handNames.onChange(() => showWaitsPanel());

/** The table's style chip: which mahjong this game is, always in view (in its colour). */
function showStyleChip(style: string | undefined): void {
  const chip = $("#style-chip");
  const entry = rulesEntry(style);
  chip.textContent = entry.label;
  chip.style.setProperty("--style-accent", entry.accent);
  chip.hidden = false;
}

/** Hand an answer to the board; announce calls; wait for the animation. */
async function apply(
  next: TablePayload,
  { animated = true, opening = false }: { animated?: boolean; opening?: boolean } = {},
): Promise<TablePayload | null> {
  const before = state.payload;
  state.payload = next;
  // The style on the table: CSS hides the Western panels in another style's game.
  document.documentElement.dataset.game = next.style;
  showStyleChip(next.style);
  // A hand's opening (dice, break, deal) is shown when the player wants it;
  // its winds appear once East is known, not before.
  const open = opening && openingPref.enabled;
  // Scores and wall update at once; the turn light waits for the move to finish.
  if (!open) refreshConsole(before?.view ?? next.view);
  // Auto zoom (phones): back to your hand before a call plays, and after the throw before your turn (or one you may call) has
  // been seen from above; down onto the ponds once a throw's claim window has closed.
  const zoomTo = autoZoomWanted() ? autoZoom.step(before, next) : null;
  if (zoomTo === "out") setPondZoom(false);
  const calls = open ? await playOpening(next, { onSeated: () => refreshConsole() }) : await board.reconcile(next, { animated });
  refreshConsole();
  refreshClaims();
  refreshGoulash();
  markReceivedTiles(before, next);
  markFishingTiles();
  showWaitsPanel();
  const announcements: Promise<void>[] = [];
  for (const call of calls) {
    announcements.push(callOut(call.seat, CALL_WORD[call.kind] ?? call.kind));
    if (call.seat !== next.seat) sound.cue("notice", board.ear(call.seat));
  }
  const fishing = new Set(next.view.fishing.map((entry) => entry.seat));
  for (const seat of fishing) {
    if (!previousFishing.has(seat) && before !== null) {
      announcements.push(callOut(seat, "Fishing"));
      sound.cue("fishing", board.ear(seat));
    }
  }
  // Singapore's instant payments (bites, sets, kongs) and bonus tiles worth a moment: celebrated at the seat that gets each.
  announcements.push(...instantNotices(before, next, { animated, opening, after: calls.length > 0 }));
  // A throw that left a shown fish waiting on nothing takes it down. Only on
  // a move as it plays: a hand dealt again or resumed clears the fish unseen.
  if (animated) for (const seat of fishDown(before, next)) announcements.push(callOut(seat, "Fish down"));
  previousFishing = fishing;
  void refreshHints();
  if (zoomTo === "in") setPondZoom(true);
  const offered = next.view.phase === "claim" && next.legalActions.some((action) => action.type !== "Pass");
  if (autoZoomWanted() && (zoomTo === "late" || offered) && pondZoomed()) {
    if (animated) await sleep(pace.scale(ZOOM_HOLD));
    setPondZoom(false);
  }
  if (announcements.length > 0) await sleep(pace.scale(650));
  return before;
}

const autoZoom = createAutoZoom();

/** Auto zoom acts on a phone only, with Phone discards on Zoom (Settings, Table). */
function autoZoomWanted(): boolean {
  return phoneDiscards.zoom && roundLayersWanted(viewport.width, viewport.height);
}

/* --------------------------------------------------------- the loop */

function onlyPass(actions: readonly Action[]): boolean {
  return actions.length > 0 && actions.every((action) => action.type === "Pass");
}

/** Review boards (`?state=`) are fixed screens: their bots always play at Hard, as the board was built. */
const REVIEW = new URLSearchParams(window.location.search).has("state");
const botLevel = () => (REVIEW ? "hard" : level.id);

/**
 * At a room the server moves the table: show your choices when it waits on
 * you, send the moves that are not decisions, and otherwise wait for its push.
 */
function runOnline(): void {
  if (state.busy || state.payload === null) return;
  if (onTable().outcome !== null) {
    if (!awaitingNextHand()) void showOutcome();
    return;
  }
  const legal = onTable().legalActions;
  if (legal.length === 0) return;
  const first = legal[0]!;
  if (legal.length === 1 && first.type === "Draw") return sendAction(first);
  if (onlyPass(legal)) return sendAction(first);
  const pass = legal.find((a) => a.type === "Pass");
  if (state.callsOff && onlyWinOrPass(legal) && pass !== undefined) return sendAction(pass);
  showChoices();
}

/** Let the table run until it needs you, then show your choices. */
async function run(): Promise<void> {
  if (state.online) return runOnline();
  if (state.busy || state.payload === null || startOpen() || practiceOpen()) return;
  state.busy = true;
  try {
    for (;;) {
      // Asked for while the bots played; or the start screen or practice is up, and the bots wait for Continue.
      if (state.newGameWanted || state.online || startOpen() || practiceOpen()) return;
      if (onTable().outcome !== null) {
        await showOutcome();
        return;
      }
      const legal = onTable().legalActions;
      if (legal.length === 0) {
        const before = state.payload;
        const next = await request<TablePayload | StepDone>("/api/step", { game: onTable().game, level: botLevel() });
        if ("done" in next) {
          await apply(await request(`/api/state?game=${encodeURIComponent(onTable().game)}`));
          if (onTable().legalActions.length === 0 && onTable().outcome === null) return;
          continue;
        }
        await apply(next);
        await sleep(pace.scale(threwSince(before, next) ? BEAT_AFTER_THROW : BEAT_AFTER_DRAW));
        continue;
      }
      // Drawing is not a decision: the table hands you the tile.
      if (legal.length === 1 && legal[0]!.type === "Draw") {
        await apply(await request("/api/move", { game: onTable().game, action: legal[0] }));
        continue;
      }
      // A claim window you cannot claim in passes by itself.
      if (onlyPass(legal)) {
        await apply(await request("/api/move", { game: onTable().game, action: legal[0] }));
        continue;
      }
      if (state.callsOff && onlyWinOrPass(legal)) {
        await apply(await request("/api/move", { game: onTable().game, action: legal.find((a) => a.type === "Pass") }));
        continue;
      }
      showChoices();
      return;
    }
  } catch (error) {
    toast(errorText(error));
  } finally {
    state.busy = false;
  }
  if (state.newGameWanted) void newGame();
}

/** With calls off: a claim window offering nothing but calls (and Pass) is passed. */
/** The words of a failure, for a toast. */
function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function onlyWinOrPass(legal: readonly Action[]): boolean {
  const pass = legal.some((a) => a.type === "Pass");
  const rest = legal.filter((a) => a.type !== "Pass");
  const isCall = (a: Action) => a.type === "Claim" && a.kind !== "mahjong";
  return pass && rest.length > 0 && rest.every(isCall);
}

function threwSince(before: StatePayload | null, after: StatePayload): boolean {
  if (before === null) return false;
  return after.table.some((entry) => {
    const old = before.table.find((item) => item.seat === entry.seat);
    return old !== undefined && entry.discards.length > old.discards.length;
  });
}

/** Send one of your decisions, then let the table carry on. */
async function act(action: Action): Promise<void> {
  // Passing on a call offered to you hands the table back to the others: auto zoom goes down onto the ponds once the window closes.
  if (action.type === "Pass" && onTable().view.phase === "claim") autoZoom.want();
  if (state.online) {
    hideChoices();
    sendAction(action);
    return;
  }
  if (state.busy) return;
  state.busy = true;
  hideChoices();
  try {
    await apply(await request("/api/move", { game: onTable().game, action }));
  } catch (error) {
    toast(errorText(error));
  } finally {
    state.busy = false;
  }
  void run();
}

/* --------------------------------------------------------- choices */

function hideChoices(): void {
  $("#actions").replaceChildren();
  hideTip();
  // A choice's waits go with its button.
  arm(null);
  if (choice !== null) {
    choice = null;
    showWaitsPanel();
  }
}

function button(
  label: string,
  kind: string,
  onClick: () => void,
  tiles: readonly string[] = [],
  drawOnly: readonly string[] = [],
  hand = "",
): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = `act act-${kind}`;
  // A wait that wins only from your own draw (Buried Treasure and kin) says so in a tab on the top edge,
  // so nobody fishes for it by accident: a discard of that tile is no win.
  const selfDrawTiles = tiles.filter((key) => drawOnly.includes(key));
  const mixed = selfDrawTiles.length > 0 && selfDrawTiles.length < tiles.length;
  if (label !== "") {
    const text = document.createElement("span");
    text.textContent = label;
    element.append(text);
  }
  if (hand !== "") {
    // The hand a Fishing offer is for, beside the label.
    const name = document.createElement("span");
    name.className = "act-hand";
    name.textContent = hand;
    element.append(name);
  }
  if (tiles.length > 0) {
    const row = document.createElement("span");
    row.className = "act-tiles";
    for (const key of tiles) {
      const chip = faceChip(key);
      // Fade only when some waits win from a discard and some do not: the fade tells them apart.
      if (mixed && drawOnly.includes(key)) chip.classList.add("chip-draw");
      row.append(chip);
    }
    element.append(row);
    if (selfDrawTiles.length > 0) {
      const note = document.createElement("small");
      note.className = "act-note";
      note.textContent = mixed ? "faded: self-draw only" : "self-draw only";
      element.append(note);
    }
  }
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return element;
}

/** The state.payload whose prompt has already chimed, so re-showing it stays quiet. */
let alertedFor: StatePayload | null = null;

/** Chime once per prompt that offers more than a discard or a pass. */
function alertFor(legal: readonly Action[]): void {
  if (alertedFor === state.payload) return;
  const canWin = legal.some((a) => a.type === "Win" || (a.type === "Claim" && a.kind === "mahjong"));
  const canCall = legal.some(
    (a) =>
      (a.type === "Claim" && a.kind !== "mahjong" && !state.callsOff) ||
      ((a.type === "ConcealedKong" || a.type === "AddedKong") && !state.callsOff) ||
      a.type === "DeclareFishing" ||
      a.type === "GoulashExchange",
  );
  if (!canWin && !canCall) return;
  alertedFor = state.payload;
  sound.cue(canWin ? "alertWin" : "alert");
}

/** The actions of one type, as that type. */
function ofType<T extends ActionType>(legal: readonly Action[], type: T): Extract<Action, { type: T }>[] {
  return legal.filter((action): action is Extract<Action, { type: T }> => action.type === type);
}

function showChoices({ chime = true }: { chime?: boolean } = {}): void {
  const legal = onTable().legalActions;
  const bar = $("#actions");
  bar.replaceChildren();
  // A tile you pre-selected while the bots played stays up when your turn (and your new tile) comes;
  // only the goulash exchange, which lifts its own picks, starts clean.
  clearSelection(!legal.some((action) => action.type === "GoulashExchange"));
  // Zoomed, the choices are hidden: auto zoom brings your hand back for them.
  if (autoZoomWanted()) setPondZoom(false);
  void refreshHints(true);
  if (chime) alertFor(legal);

  if (legal.some((action) => action.type === "GoulashExchange")) {
    resetGoulash();
    refreshGoulash();
    tipForChoices(legal, { callsOff: state.callsOff });
    const confirm = button("Pass 3 tiles", "claim", () => {
      const keys = goulashKeys().sort();
      const action = ofType(legal, "GoulashExchange").find((item) => [...item.tiles].sort().join() === keys.join());
      if (action) void act(action);
    });
    confirm.disabled = true;
    confirm.id = "goulash-confirm";
    bar.append(confirm);
    keysOnChoices();
    return;
  }

  const wins = ofType(legal, "Win");
  const allClaims = ofType(legal, "Claim");
  const claims = state.callsOff ? [] : allClaims.filter((action) => action.kind !== "mahjong");
  const mahjongClaim = allClaims.find((action) => action.kind === "mahjong");
  const kongs = state.callsOff ? [] : [...ofType(legal, "ConcealedKong"), ...ofType(legal, "AddedKong")];
  const fishing = ofType(legal, "DeclareFishing")[0];
  const pass = legal.find((action) => action.type === "Pass");
  const reshuffle = legal.find((action) => action.type === "RequestReshuffle");

  // Under the house rule "Announce fishing to win" keeping quiet gives up the win (#118): say so.
  const quiet = onTable().view.winNeedsFish ? "Stay quiet, no win" : "Don't announce";
  // While you wait, each choice that changes your hand says what wait it leaves you (Show waits),
  // in a tab on its button; the pointer on a button (or keyboard focus) shows those waits over it.
  const payloadNow = onTable();
  const calling = showWaits.on && (payloadNow.readyAfterCalls ?? []).length > 0;
  const now = waitNow(payloadNow);
  const waitChoice = (element: HTMLButtonElement, after: ReadyView | null | undefined, twoTap = false): HTMLButtonElement => {
    if (!showWaits.on || after === undefined) return element;
    // The tabs only where a call is on offer: then each choice says what it leaves; Pass alone says nothing new.
    if (calling) {
      const tab = waitTab(after, now);
      const note = document.createElement("small");
      note.className = `act-note act-wait act-wait-${tab.tone}`;
      note.textContent = tab.text;
      element.append(note);
    }
    const show = () => {
      choice = after === null ? null : { ready: after, element };
      showWaitsPanel();
    };
    const hide = () => {
      // A call armed by a first tap keeps its waits up: a finger leaving the glass is no change of mind.
      if (choice?.element !== element || armed === element) return;
      choice = null;
      showWaitsPanel();
    };
    element.addEventListener("pointerenter", show);
    element.addEventListener("focus", show);
    element.addEventListener("pointerleave", hide);
    element.addEventListener("blur", hide);
    if (twoTap && calling) {
      // A call that changes your wait takes two taps on a touch screen, as a hand tile does: the first
      // shows the waits it leaves over the button, the second makes it. A mouse has seen them on hover,
      // and a key on focus, so a click or Enter makes it at once.
      let pointer = "";
      element.addEventListener("pointerdown", (event) => {
        pointer = event.pointerType;
      });
      element.addEventListener(
        "click",
        (event) => {
          const touch = pointer === "touch" || pointer === "pen";
          pointer = "";
          if (!touch || armed === element) return;
          event.stopImmediatePropagation();
          arm(element);
          show();
        },
        true,
      );
    }
    return element;
  };
  choice = null;
  arm(null);
  if (pass) {
    const element = button(fishing ? quiet : "Pass", "pass", () => void act(pass));
    element.dataset.pass = "true"; // what Esc presses (keys.js)
    // Pass keeps the wait you have.
    bar.append(payloadNow.ready !== null && payloadNow.view.phase === "claim" ? waitChoice(element, payloadNow.ready) : element);
  }
  if (reshuffle) bar.append(button("Reshuffle", "pass", () => void act(reshuffle)));
  const sortTiles = (tiles: readonly string[]) => [...tiles].sort((a, b) => tileOrder(a) - tileOrder(b));
  const chows = claims.filter((claim) => claim.kind === "chow");
  // Every possible run gets its own Chow button, so one tap claims it.
  for (const chow of chows) bar.append(waitChoice(button("Chow", "claim", () => void act(chow), sortTiles(chow.tiles)), callWait(payloadNow, chow), true));
  for (const claim of claims.filter((item) => item.kind !== "chow")) {
    bar.append(waitChoice(button(CALL_WORD[claim.kind] ?? claim.kind, "claim", () => void act(claim), sortTiles(claim.tiles)), callWait(payloadNow, claim), true));
  }
  for (const kong of kongs) bar.append(waitChoice(button("Kong", "claim", () => void act(kong), [kong.tile]), callWait(payloadNow, kong), true));
  if (fishing) bar.append(button("Fishing", "claim", () => void act(fishing), fishing.wait.slice(0, 4), onTable().view.fishingDrawOnly ?? [], fishing.hand ?? ""));
  const win = wins[0] ?? mahjongClaim;
  if (win) bar.append(button("Mah Jong", "win", () => void act(win)));
  tipForChoices(legal, { callsOff: state.callsOff });
  keysOnChoices();
}

/** `?seed=` pins the first game's seed (tests and bug reports); the next new game is random again. */
let pinnedSeed = new URLSearchParams(window.location.search).get("seed");

async function newGame(): Promise<void> {
  // A new game of your own leaves the room you sit in.
  if (state.online) {
    leaveRoom();
    clearTable();
  }
  // Mid-move: the turn loop stops at its next step and starts it then.
  if (state.busy) {
    state.newGameWanted = true;
    return;
  }
  state.newGameWanted = false;
  state.busy = true;
  familiar.decay(); // what the panel has offered fades a little with every game
  $("#result").hidden = true;
  $("#result").dataset.hand = "";
  hideChoices();
  try {
    const seed = pinnedSeed ?? `g-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    pinnedSeed = null;
    // A Singapore game is dealt with the Singapore house rules (Settings, Rules), kept for all its hands.
    const styleOptions = gameStyle.id === "singapore" ? { styleOptions: sgRules.styleOptions() } : {};
    const dealt = await request("/api/new", { seed, houseRules: houseRules(), style: gameStyle.id, ...styleOptions });
    statsGame("bots", dealt.style);
    await apply(dealt, { animated: false, opening: true });
  } catch (error) {
    toast(errorText(error));
  } finally {
    state.busy = false;
  }
  void run();
}

/* --------------------------------------------------------- rooms */

/** Clear the board for a different game: a room's, or your own again. */
function clearTable(): void {
  hideStart();
  $("#result").hidden = true;
  $("#result").dataset.hand = "";
  board.handId = null;
  hideChoices();
  previousFishing = new Set();
}

/** Back from a room: your own game where you left it, or a new one. */
/** The saved game, as the table answers it, or null. */
function resumeSaved(): TablePayload | null {
  return (state.api?.resume() ?? null) as TablePayload | null;
}

async function leftRoom(): Promise<void> {
  state.online = false;
  clearTable();
  state.payload = null;
  const resumed = resumeSaved();
  if (resumed === null) return newGame();
  await apply(resumed, { animated: false });
  void run();
}

/* --------------------------------------------------------- start */

/** Lift the loading screen (`html.booting`, set in the page head). */
function ready(): void {
  document.documentElement.classList.remove("booting");
}

async function boot(): Promise<void> {
  // First, so a report also names an error the rest of the boot runs into.
  watchErrors();
  sound.install(window);
  // Every button taps (the sound toggle makes its own, after it has switched).
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? (event.target as Element).closest<HTMLElement>("button") : null;
      if (target !== null && target.id !== "sound") sound.cue("press");
    },
    true,
  );
  installAppearance();
  mountStage(document.body);
  // The page must fill the screen: after a too-quick turn of an iPhone it can keep the portrait gap at the top.
  installScreenGuard({ refit: frame, canReload: startOpen });
  initTiles(renderer, requestRender);
  preloadFaces(ALL_FACES);
  state.api = createLocalApi(storage(), { build: BUILD.id });
  statsVisit();
  // Build the index of all hands once the table is up, so "All hands" opens at once.
  setTimeout(() => ("requestIdleCallback" in window ? window.requestIdleCallback(() => warmIndex()) : setTimeout(warmIndex, 0)), 1000);
  // Review states: `?state=claim|win|result|...` opens one fixed board.
  const review = new URLSearchParams(window.location.search).get("state");
  if (review !== null) {
    try {
      await apply(await request(`/api/scenario?state=${encodeURIComponent(review)}`), { animated: false });
      // The claims board opens on the sheet, lit on the seat to your right.
      if (review === "claims") openClaims(1);
      void run();
      return;
    } catch (error) {
      toast(errorText(error));
    }
  }
  // Back in a room after a reload: the room sends the table.
  const enterRoom = (): void => {
    clearTable();
    statsGame("online");
  };
  if (installOnline({ apply, run, enterRoom, leftRoom })) return;
  // A game in progress is dealt under the start screen, to be continued from there.
  const resumed = resumeSaved();
  if (resumed !== null) {
    await apply(resumed, { animated: false });
    if (resumed.restartedHand) toast("The game was updated, so this hand starts again. Your scores are kept.");
  }
  // A pinned seed (a shared or test game) goes straight to the table.
  if (pinnedSeed !== null) {
    // The table shows now: the opening (dice, deal) plays on it, not under the loading screen.
    ready();
    if (resumed === null) await newGame();
    else void run();
    return;
  }
  showStart({ game: resumed !== null, first: firstVisit() });
  ready();
}

/** Main menu in Settings: the start screen over your table; the bots wait under it. */
function mainMenu(): void {
  showStart({ game: state.payload !== null });
}

// A handle for automated play-throughs and debugging: the current answer and
// a way to take one of the offered actions.
/** The page's debug handle, for the browser smoke test (`scripts/smoke.ts`) and a look from the console. */
export interface DebugHandle {
  state(): TablePayload | null;
  busy(): boolean;
  lifted(): string | null;
  hand(): string[];
  received(): string[];
  fishing(): string[];
  /** Hand tiles carrying the waits mark (a throw that leaves you waiting, no fish). */
  readyMarks(): string[];
  pile(): boolean;
  largeFace(): string | null;
  act(action: Action): Promise<void>;
  online(): boolean;
  next(): void;
  sound: typeof sound;
  /** What loading cost: the tile faces (`faceStats`) and when the table was first drawn. */
  timing(): { faces: ReturnType<typeof faceStats>; firstFrameAt: number | null };
}

declare global {
  interface Window {
    mahjong?: DebugHandle;
  }
}

window.mahjong = {
  state: () => state.payload,
  busy: () => state.busy,
  lifted: () => board.lifted?.key ?? null,
  hand: () => board.hand.map((entry) => entry.key),
  received: () => board.hand.filter((entry) => entry.received).map((entry) => entry.key),
  fishing: () => board.hand.filter((entry) => entry.fishing).map((entry) => entry.key),
  readyMarks: () => board.hand.filter((entry) => entry.ready).map((entry) => entry.key),
  pile: () => board.pilePoses !== null,
  largeFace: () => (board.round[0] ? `${board.round[0].key}` : null),
  act: (action: Action) => act(action),
  online: () => state.online === true,
  next: () => $maybe("#result .result-next")?.click(),
  sound,
  timing: () => ({ faces: faceStats(), firstFrameAt: firstFrameAt() }),
};

installInput({ act });
installResult({ callOut, apply, run, hideChoices, newGame });
installMenu({ run });
installOptions({ mainMenu });
installStart({
  onContinue: () => void run(),
  onNewGame: () => void newGame(),
  onFriends: () => openRoomSheet(),
  onPractice: () => openPractice(),
});
installPractice({ back: () => showStart({ game: state.payload !== null }) });

// The loading screen lifts once the first screen is ready, or if booting fails.
boot().finally(ready);
