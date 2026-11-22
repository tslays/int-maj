/**
 * The 3D table: boot, the turn loop and the wiring.
 *
 * The game runs in the page (`engine/table/local.js`, which answers the
 * table service's routes with no server). Each answer is handed to the board, which animates the change;
 * the loop then either lets the bots take their next decision, one per beat,
 * or shows you the choices the engine offers. The rest of the screen lives in
 * its own modules: `hints.js`, `input.js`, `result.js`, `menu.js`, `report.js`
 * (shared state and helpers in `shared.js`).
 */

import { createLocalApi } from "../engine/table/local.js";
import { playOpening } from "./ceremony.js";
import { openingPref } from "./opening.js";
import { clearSelection, goulashKeys, installInput, resetGoulash } from "./input.js";
import { keysOnChoices } from "./keys.js";
import { refreshGoulash } from "./goulash.js";
import { receivedPlan } from "./received.js";
import { familiar } from "./familiar.js";
import { closestHandsOn, onHintsChange, refreshHints } from "./hints.js";
import { fishDown, fishingMarks, fishNoteText } from "./fishing-marks.js";
import { warmIndex } from "./handbook.js";
import { installMenu } from "./menu.js";
import { awaitingNextHand, installOnline, leaveRoom, openRoomSheet, sendAction } from "./online.js";
import { houseRules, installOptions } from "./options.js";
import { level } from "./level.js";
import { pace } from "./pace.js";
import "./report.js";
import "./support.js";
import { installResult, showOutcome } from "./result.js";
import { $, board, faceChip, request, scores, state, storage, toast } from "./shared.js";
import { sound } from "./sound.js";
import { firstVisit, hideTip, tipForChoices } from "./tips.js";
import { hideStart, installStart, showStart, startOpen } from "./start.js";
import { installPractice, openPractice, practiceOpen } from "./practice.js";
import { ALL_FACES, initTiles, preloadFaces, tileOrder } from "./tiles.js";
import { mountStage, pondZoomed, renderer, requestRender, screenPoint, setConsoleShown, setPondZoom, sleep, updateConsole, viewport } from "./stage.js";
import { createAutoZoom } from "./auto-zoom.js";
import { phoneDiscards } from "./phone-discards.js";
import { roundLayersWanted } from "./layout.js";
import { discardLayout } from "./discard-layout.js";
import { installAppearance } from "./appearance-apply.js";
import { openClaims, refreshClaims } from "./claims.js";
import { halfLimitBarred, isGoulashView } from "./goulash-bar.js";
import { hideRoundBadge, showRoundBadge } from "./round-badge.js";
import { statsGame, statsVisit } from "./stats.js";

const CALL_WORD = { pung: "Pung", kong: "Kong", chow: "Chow", mahjong: "Mah Jong" };
const BEAT_AFTER_THROW = 320;
const BEAT_AFTER_DRAW = 140;
/** Auto zoom: how long the last throw before your turn (or a call offered to you) stays seen from above. */
const ZOOM_HOLD = 900;

/** `litView`: the view whose turn the light shows (kept back while a move still animates). */
function refreshConsole(litView = state.payload.view) {
  const view = state.payload.view;
  const totals = scores();
  const fishing = new Set(view.fishing.map((entry) => entry.seat));
  const info = {
    round: view.prevailingWind,
    hand: view.handNumber,
    // The tiles still to be drawn (live wall plus loose pair), as the engine counts them.
    wall: state.payload.wall.draws,
    goulash: isGoulashView(view),
    goulashBarred: halfLimitBarred(view.excludedHands),
    seats: state.payload.table.map((entry) => ({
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

async function callOut(seat, word, hold = 700) {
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

let previousFishing = new Set();

/**
 * The tiles a Goulash exchange brought in stay marked (#119, #163) until the
 * next exchange replaces them or the first tile of the hand is thrown.
 */
function markReceivedTiles(before, next) {
  const plan = receivedPlan(before, next);
  if (plan === "clear") board.clearReceived();
  else if (plan !== null) board.markReceived(plan);
}

/**
 * With Hints on, on your discard turn, a fish on each hand tile whose discard
 * leaves you fishing; lifting one names the hand under the tiles. The offer
 * itself still comes after the throw.
 */
function markFishingTiles() {
  board.markFishing(fishingMarks(state.payload, closestHandsOn()));
}
board.onLiftNote = (hand) => {
  const note = $("#fish-note");
  note.textContent = hand === null ? "" : fishNoteText(hand);
  note.hidden = hand === null;
};
onHintsChange(() => markFishingTiles());

/** Hand an answer to the board; announce calls; wait for the animation. */
async function apply(next, { animated = true, opening = false } = {}) {
  const before = state.payload;
  state.payload = next;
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
  const announcements = [];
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
function autoZoomWanted() {
  return phoneDiscards.zoom && roundLayersWanted(viewport.width, viewport.height);
}

/* --------------------------------------------------------- the loop */

function onlyPass(actions) {
  return actions.length > 0 && actions.every((action) => action.type === "Pass");
}

/** Review boards (`?state=`) are fixed screens: their bots always play at Hard, as the board was built. */
const REVIEW = new URLSearchParams(window.location.search).has("state");
const botLevel = () => (REVIEW ? "hard" : level.id);

/**
 * At a room the server moves the table: show your choices when it waits on
 * you, send the moves that are not decisions, and otherwise wait for its push.
 */
function runOnline() {
  if (state.busy || state.payload === null) return;
  if (state.payload.outcome !== null) {
    if (!awaitingNextHand()) void showOutcome();
    return;
  }
  const legal = state.payload.legalActions;
  if (legal.length === 0) return;
  if (legal.length === 1 && legal[0].type === "Draw") return sendAction(legal[0]);
  if (onlyPass(legal)) return sendAction(legal[0]);
  if (state.callsOff && onlyWinOrPass(legal)) return sendAction(legal.find((a) => a.type === "Pass"));
  showChoices();
}

/** Let the table run until it needs you, then show your choices. */
async function run() {
  if (state.online) return runOnline();
  if (state.busy || state.payload === null || startOpen() || practiceOpen()) return;
  state.busy = true;
  try {
    for (;;) {
      // Asked for while the bots played; or the start screen or practice is up, and the bots wait for Continue.
      if (state.newGameWanted || state.online || startOpen() || practiceOpen()) return;
      if (state.payload.outcome !== null) {
        await showOutcome();
        return;
      }
      const legal = state.payload.legalActions;
      if (legal.length === 0) {
        const before = state.payload;
        const next = await request("/api/step", { game: state.payload.game, level: botLevel() });
        if (next.done === true) {
          await apply(await request(`/api/state?game=${encodeURIComponent(state.payload.game)}`));
          if (state.payload.legalActions.length === 0 && state.payload.outcome === null) return;
          continue;
        }
        await apply(next);
        await sleep(pace.scale(threwSince(before, next) ? BEAT_AFTER_THROW : BEAT_AFTER_DRAW));
        continue;
      }
      // Drawing is not a decision: the table hands you the tile.
      if (legal.length === 1 && legal[0].type === "Draw") {
        await apply(await request("/api/move", { game: state.payload.game, action: legal[0] }));
        continue;
      }
      // A claim window you cannot claim in passes by itself.
      if (onlyPass(legal)) {
        await apply(await request("/api/move", { game: state.payload.game, action: legal[0] }));
        continue;
      }
      if (state.callsOff && onlyWinOrPass(legal)) {
        await apply(await request("/api/move", { game: state.payload.game, action: legal.find((a) => a.type === "Pass") }));
        continue;
      }
      showChoices();
      return;
    }
  } catch (error) {
    toast(error.message);
  } finally {
    state.busy = false;
  }
  if (state.newGameWanted) void newGame();
}

/** With calls off: a claim window offering nothing but calls (and Pass) is passed. */
function onlyWinOrPass(legal) {
  const pass = legal.some((a) => a.type === "Pass");
  const rest = legal.filter((a) => a.type !== "Pass");
  const isCall = (a) => a.type === "Claim" && a.kind !== "mahjong";
  return pass && rest.length > 0 && rest.every(isCall);
}

function threwSince(before, after) {
  if (before === null) return false;
  return after.table.some((entry) => {
    const old = before.table.find((item) => item.seat === entry.seat);
    return old !== undefined && entry.discards.length > old.discards.length;
  });
}

/** Send one of your decisions, then let the table carry on. */
async function act(action) {
  // Passing on a call offered to you hands the table back to the others: auto zoom goes down onto the ponds once the window closes.
  if (action.type === "Pass" && state.payload.view.phase === "claim") autoZoom.want();
  if (state.online) {
    hideChoices();
    sendAction(action);
    return;
  }
  if (state.busy) return;
  state.busy = true;
  hideChoices();
  try {
    await apply(await request("/api/move", { game: state.payload.game, action }));
  } catch (error) {
    toast(error.message);
  } finally {
    state.busy = false;
  }
  void run();
}

/* --------------------------------------------------------- choices */

function hideChoices() {
  $("#actions").replaceChildren();
  hideTip();
}

function button(label, kind, onClick, tiles = [], drawOnly = [], hand = "") {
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
let alertedFor = null;

/** Chime once per prompt that offers more than a discard or a pass. */
function alertFor(legal) {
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

function showChoices({ chime = true } = {}) {
  const legal = state.payload.legalActions;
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
      const action = legal.find(
        (item) => item.type === "GoulashExchange" && [...item.tiles].sort().join() === keys.join(),
      );
      if (action) void act(action);
    });
    confirm.disabled = true;
    confirm.id = "goulash-confirm";
    bar.append(confirm);
    keysOnChoices();
    return;
  }

  const wins = legal.filter((action) => action.type === "Win");
  const claims = state.callsOff ? [] : legal.filter((action) => action.type === "Claim" && action.kind !== "mahjong");
  const mahjongClaim = legal.find((action) => action.type === "Claim" && action.kind === "mahjong");
  const kongs = state.callsOff ? [] : legal.filter((action) => action.type === "ConcealedKong" || action.type === "AddedKong");
  const fishing = legal.find((action) => action.type === "DeclareFishing");
  const pass = legal.find((action) => action.type === "Pass");
  const reshuffle = legal.find((action) => action.type === "RequestReshuffle");

  // Under the house rule "Announce fishing to win" keeping quiet gives up the win (#118): say so.
  const quiet = state.payload.view.winNeedsFish ? "Stay quiet, no win" : "Don't announce";
  if (pass) {
    const element = button(fishing ? quiet : "Pass", "pass", () => void act(pass));
    element.dataset.pass = "true"; // what Esc presses (keys.js)
    bar.append(element);
  }
  if (reshuffle) bar.append(button("Reshuffle", "pass", () => void act(reshuffle)));
  const sortTiles = (tiles) => [...tiles].sort((a, b) => tileOrder(a) - tileOrder(b));
  const chows = claims.filter((claim) => claim.kind === "chow");
  // Every possible run gets its own Chow button, so one tap claims it.
  for (const chow of chows) bar.append(button("Chow", "claim", () => void act(chow), sortTiles(chow.tiles)));
  for (const claim of claims.filter((item) => item.kind !== "chow")) {
    bar.append(button(CALL_WORD[claim.kind], "claim", () => void act(claim), sortTiles(claim.tiles)));
  }
  for (const kong of kongs) bar.append(button("Kong", "claim", () => void act(kong), [kong.tile]));
  if (fishing) bar.append(button("Fishing", "claim", () => void act(fishing), fishing.wait.slice(0, 4), state.payload.view.fishingDrawOnly ?? [], fishing.hand ?? ""));
  const win = wins[0] ?? mahjongClaim;
  if (win) bar.append(button("Mah Jong", "win", () => void act(win)));
  tipForChoices(legal, { callsOff: state.callsOff });
  keysOnChoices();
}

/** `?seed=` pins the first game's seed (tests and bug reports); the next new game is random again. */
let pinnedSeed = new URLSearchParams(window.location.search).get("seed");

async function newGame() {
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
    const dealt = await request("/api/new", { seed, houseRules: houseRules() });
    statsGame("bots");
    await apply(dealt, { animated: false, opening: true });
  } catch (error) {
    toast(error.message);
  } finally {
    state.busy = false;
  }
  void run();
}

/* --------------------------------------------------------- rooms */

/** Clear the board for a different game: a room's, or your own again. */
function clearTable() {
  hideStart();
  $("#result").hidden = true;
  $("#result").dataset.hand = "";
  board.handId = null;
  hideChoices();
  previousFishing = new Set();
}

/** Back from a room: your own game where you left it, or a new one. */
async function leftRoom() {
  state.online = false;
  clearTable();
  state.payload = null;
  const resumed = state.api.resume();
  if (resumed === null) return newGame();
  await apply(resumed, { animated: false });
  void run();
}

/* --------------------------------------------------------- start */

/** Lift the loading screen (`html.booting`, set in the page head). */
function ready() {
  document.documentElement.classList.remove("booting");
}

async function boot() {
  sound.install(window);
  // Every button taps (the sound toggle makes its own, after it has switched).
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target.closest("button") : null;
      if (target !== null && target.id !== "sound") sound.cue("press");
    },
    true,
  );
  installAppearance();
  mountStage(document.body);
  initTiles(renderer, requestRender);
  preloadFaces(ALL_FACES);
  state.api = createLocalApi(storage());
  statsVisit();
  // Build the index of all hands once the table is up, so "All hands" opens at once.
  setTimeout(() => ("requestIdleCallback" in window ? window.requestIdleCallback(warmIndex) : setTimeout(warmIndex, 0)), 1000);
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
      toast(error.message);
    }
  }
  // Back in a room after a reload: the room sends the table.
  const enterRoom = () => {
    clearTable();
    statsGame("online");
  };
  if (installOnline({ apply, run, enterRoom, leftRoom })) return;
  // A game in progress is dealt under the start screen, to be continued from there.
  const resumed = state.api.resume();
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
function mainMenu() {
  showStart({ game: state.payload !== null });
}

// A handle for automated play-throughs and debugging: the current answer and
// a way to take one of the offered actions.
window.mahjong = {
  state: () => state.payload,
  busy: () => state.busy,
  lifted: () => board.lifted?.key ?? null,
  hand: () => board.hand.map((entry) => entry.key),
  received: () => board.hand.filter((entry) => entry.received).map((entry) => entry.key),
  fishing: () => board.hand.filter((entry) => entry.fishing).map((entry) => entry.key),
  pile: () => board.pilePoses !== null,
  largeFace: () => (board.round[0] ? `${board.round[0].key}` : null),
  act: (action) => act(action),
  online: () => state.online === true,
  next: () => $("#result .result-next")?.click(),
  sound,
};

installInput({ act });
installResult({ callOut, apply, run, hideChoices, newGame });
installMenu({ run, newGame });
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
