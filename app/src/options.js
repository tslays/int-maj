/**
 * The Settings sheet. Four tabs of settings: Game (bot level, pace, hints,
 * animations), Table (sound, tile numbers, phone discards (auto
 * zoom, large discards or neither, on phones only), the discard layout), Style (the look: `style-options.js`) and Rules (the house
 * rules). Each ends the same way, with a quiet reset for that tab alone,
 * greyed out while the tab already shows its defaults. A fifth tab, More,
 * holds everything that is not a setting: the guide, Report a problem,
 * Support, Install app, Licence and notices, and Reset all settings. The
 * header holds the way out: Main menu at your own table, Room in an online
 * one, nothing over the start screen.
 *
 * A house rule is a preference kept on the device. The table fixes a hand's
 * rules at its deal, so `houseRules()` is sent with every new game and every
 * next hand, and a change made mid-hand shows as pending until then.
 */

import { refreshHints } from "./hints.js";
import { hintStyle, HINT_STYLES } from "./hint-style.js";
import { phoneDiscards } from "./phone-discards.js";
import { tileNumbers } from "./tile-numbers.js";
import { discardLayout } from "./discard-layout.js";
import { roundLayersWanted } from "./layout.js";
import { level } from "./level.js";
import { openingPref } from "./opening.js";
import { pace } from "./pace.js";
import { sound } from "./sound.js";
import { sortPref } from "./sort-pref.js";
import { startOpen } from "./start.js";
import { openLegal } from "./legal.js";
import { appearance } from "./appearance.js";
import { installStyleOptions } from "./style-options.js";
import { $, board, request, state, storage, toast } from "./shared.js";
import { viewport } from "./stage.js";

const RULES_KEY = "int-maj:house-rules";
/** Widest first: each step leaves out what the one before does, and more. */
const HAND_SETS = ["all", "companion", "companion-pictured", "rare"];

/**
 * What each step of the filter means. Each step leaves out what the one before
 * does and more; the table names only the hands the step adds.
 */
const HAND_SET_TEXT = {
  all: "Every hand either book prints. Each step to the right leaves out more.",
  companion: "Only the hands the Companion prints. Left out:",
  "companion-pictured": "Only Companion hands with a sample picture. Also left out:",
  rare: "Our own house rule: also drops the easy hands nearly any deal is halfway to, so the rarer ones are worth chasing. Left out:",
};

/** What each Phone discards choice does, under its buttons. */
const PHONE_DISCARDS_TEXT = {
  large: "The latest discard shows at twice the size; the view stays where you put it.",
  zoom: "After your throw the table turns to look down on the discards; your hand comes back when it's your turn or there's a call.",
  off: "The plain table. A tap on the middle still looks down on the discards.",
};

const TABS = ["game", "table", "style", "rules", "more"];

const DEFAULT_RULES = { handSet: "all", goulashNoHalfLimit: true, winNeedsFish: false };

function savedRules() {
  const rules = { ...DEFAULT_RULES };
  try {
    const saved = JSON.parse(storage()?.getItem(RULES_KEY) ?? "{}");
    if (HAND_SETS.includes(saved?.handSet)) rules.handSet = saved.handSet;
    // The first version of this option was a plain on/off switch.
    else if (saved?.companionHandsOnly === true) rules.handSet = "companion";
    if (typeof saved?.goulashNoHalfLimit === "boolean") rules.goulashNoHalfLimit = saved.goulashNoHalfLimit;
    if (typeof saved?.winNeedsFish === "boolean") rules.winNeedsFish = saved.winNeedsFish;
  } catch {
    // Unreadable: start from the default.
  }
  return rules;
}

function saveRules() {
  try {
    storage()?.setItem(RULES_KEY, JSON.stringify(rules));
  } catch {
    // Storage refused: the choice lasts until the page is closed.
  }
}

const rules = savedRules();
/** What the table reports for each set: the names it leaves out and how many hands stay. */
let leftOut = null;
let inPlay = null;
let total = null;
/** The tab the sheet opens on: the last one used while the page is open. */
let tab = "game";

/** The house rules the player has chosen, for the next deal. */
export function houseRules() {
  return { ...rules };
}

function showRules() {
  for (const button of document.querySelectorAll("#hand-set [data-set]")) {
    button.setAttribute("aria-checked", String(button.dataset.set === rules.handSet));
  }
  // Each step names only what it adds to the step before (Robin is already out of Pictured).
  const step = HAND_SETS.indexOf(rules.handSet);
  const before = new Set(step > 0 ? (leftOut?.[HAND_SETS[step - 1]] ?? []) : []);
  const names = (leftOut?.[rules.handSet] ?? []).filter((name) => !before.has(name));
  const setNote =
    rules.handSet === "all" || names.length === 0
      ? HAND_SET_TEXT[rules.handSet].replace(/ (Also left|Left) out:$/, "").replace(/:$/, ".")
      : `${HAND_SET_TEXT[rules.handSet]} ${names.join(", ")}.`;
  $("#hand-set-note").textContent =
    rules.handSet === "all" && rules.goulashNoHalfLimit ? `${setNote} A Goulash may still bar half-limit hands (below).` : setNote;
  $("#hand-count").textContent = inPlay === null ? "" : `${inPlay[rules.handSet]} of ${total} hands`;
  // Pending: the hand on the table was dealt under other rules.
  const inForce = state.payload?.houseRules;
  const pending =
    inForce !== undefined &&
    (inForce.handSet !== rules.handSet ||
      inForce.goulashNoHalfLimit !== rules.goulashNoHalfLimit ||
      inForce.winNeedsFish !== rules.winNeedsFish);
  $("#hand-set-pending").hidden = !pending;
  $("#rules-dot").hidden = !pending;
  $("#goulash-rule").setAttribute("aria-checked", String(rules.goulashNoHalfLimit));
  $("#fish-rule").setAttribute("aria-checked", String(rules.winNeedsFish));
  showResets();
}

/**
 * Each settings tab's own reset: what its defaults are and how to go back to
 * them. Style keeps its own in `style-options.js`, as the look has themes.
 */
const TAB_RESETS = {
  game: {
    label: "Game settings reset",
    isDefault: () => level.id === "medium" && pace.id === "normal" && hintStyle.id === "mixed" && openingPref.enabled,
    reset() {
      level.reset();
      pace.reset();
      hintStyle.reset();
      openingPref.reset();
      void refreshHints(true);
    },
  },
  table: {
    label: "Table settings reset",
    isDefault: () => !sound.muted && tileNumbers.on && phoneDiscards.id === "large" && discardLayout.id === "rows",
    reset() {
      sound.setMuted(false);
      tileNumbers.reset();
      phoneDiscards.reset();
      discardLayout.reset();
    },
  },
  rules: {
    label: "House rules reset",
    isDefault: () => Object.entries(DEFAULT_RULES).every(([key, value]) => rules[key] === value),
    reset() {
      Object.assign(rules, DEFAULT_RULES);
      saveRules();
    },
  },
};

/** Grey each tab's reset while that tab already shows its defaults. */
function showResets() {
  for (const [name, entry] of Object.entries(TAB_RESETS)) $(`#${name}-reset`).disabled = entry.isDefault();
}

/** Every control as the settings stand. */
function showAll() {
  showSound();
  showPhoneDiscards();
  showTileNumbers();
  showDiscardLayout();
  showPace();
  showHintStyle();
  showLevel();
  showOpening();
  showRules();
}

function showTab(name) {
  tab = name;
  for (const button of document.querySelectorAll("#options-tabs [data-tab]")) {
    const selected = button.dataset.tab === name;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  for (const id of TABS) $(`#panel-${id}`).hidden = id !== name;
  $(".options-body").scrollTop = 0;
}

function showSound() {
  $("#sound").setAttribute("aria-checked", String(!sound.muted));
  showResets();
}

function showTileNumbers() {
  $("#tile-numbers").setAttribute("aria-checked", String(tileNumbers.on));
  showResets();
}

/* Phone discards: only a phone uses them, so only a phone offers the choice. */
function showPhoneDiscards() {
  $("#phone-discards-row").hidden = !roundLayersWanted(viewport.width, viewport.height);
  for (const button of document.querySelectorAll("#phone-discards [data-phone]")) {
    button.setAttribute("aria-checked", String(button.dataset.phone === phoneDiscards.id));
  }
  $("#phone-discards-note").textContent = PHONE_DISCARDS_TEXT[phoneDiscards.id];
  showResets();
}

function showDiscardLayout() {
  for (const button of document.querySelectorAll("#discard-layout [data-layout]")) {
    button.setAttribute("aria-checked", String(button.dataset.layout === discardLayout.id));
  }
  showResets();
}

function showPace() {
  for (const button of document.querySelectorAll("#pace [data-pace]")) {
    button.setAttribute("aria-checked", String(button.dataset.pace === pace.id));
  }
  showResets();
}

function showHintStyle() {
  for (const button of document.querySelectorAll("#hint-style [data-hint-style]")) {
    button.setAttribute("aria-checked", String(button.dataset.hintStyle === hintStyle.id));
  }
  $("#hint-style-note").textContent = HINT_STYLES.find((entry) => entry.id === hintStyle.id)?.about ?? "";
  showResets();
}

function showLevel() {
  // The same choice sits on the start screen beside Play vs bots.
  for (const button of document.querySelectorAll("#level [data-level], #start-level [data-level]")) {
    button.setAttribute("aria-checked", String(button.dataset.level === level.id));
  }
  showResets();
}

function showOpening() {
  for (const button of document.querySelectorAll("#opening-pref [data-opening]")) {
    button.setAttribute("aria-checked", String((button.dataset.opening === "on") === openingPref.enabled));
  }
  showResets();
}

/* The left-out hands are named by the table, never by a list kept here. */
async function nameHands() {
  try {
    const offered = await request("/api/house-rules");
    leftOut = Object.fromEntries(offered.handSets.map((set) => [set.id, set.leftOut]));
    inPlay = Object.fromEntries(offered.handSets.map((set) => [set.id, set.inPlay]));
    total = offered.total;
    showRules();
  } catch {
    // The sentence reads without the names.
  }
}

/* Reset all settings changes everything at once, so it asks first, in its place. */
function askReset(asking) {
  $("#reset-confirm").hidden = !asking;
  $("#reset-all").hidden = asking;
}

function closeOptions() {
  $("#options-sheet").hidden = true;
  askReset(false);
}

/** Every setting back to its default, on the device and on screen. */
function resetSettings() {
  for (const entry of Object.values(TAB_RESETS)) entry.reset();
  appearance.reset();
  const sortWasOff = !sortPref.on;
  sortPref.reset();
  if (sortWasOff) void board.autoSort();
  showAll();
  toast("Settings reset");
}

/** `hooks.mainMenu` opens the start screen over your table. */
export function installOptions({ mainMenu }) {
  installStyleOptions();
  showAll();

  $("#options").addEventListener("click", () => {
    showAll();
    void nameHands();
    showTab(tab);
    // The way out: over the start screen there is none to take. At a table, in a room it
    // opens the room (to leave it); at your own table, the start screen.
    const fromStart = startOpen();
    $("#main-menu").hidden = fromStart || state.online === true;
    $("#room-open").hidden = fromStart || state.online !== true;
    $("#options-sheet").hidden = false;
    $("#options-close").focus();
  });
  $("#options-tabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tab]");
    if (button !== null) showTab(button.dataset.tab);
  });
  $("#options-tabs").addEventListener("keydown", (event) => {
    const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (move === 0) return;
    const next = TABS[(TABS.indexOf(tab) + move + TABS.length) % TABS.length];
    showTab(next);
    $(`#tab-${next}`).focus();
  });
  $("#options-close").addEventListener("click", closeOptions);
  $("#reset-settings").addEventListener("click", () => {
    askReset(true);
    $("#reset-keep").focus();
  });
  $("#reset-keep").addEventListener("click", () => {
    askReset(false);
    $("#reset-settings").focus();
  });
  $("#main-menu").addEventListener("click", () => {
    closeOptions();
    mainMenu();
  });
  $("#legal-open").addEventListener("click", openLegal);
  for (const [name, entry] of Object.entries(TAB_RESETS)) {
    $(`#${name}-reset`).addEventListener("click", () => {
      entry.reset();
      showAll();
      toast(entry.label);
      // The reset greys out at once, so focus moves up to the tab's first control.
      $(`#panel-${name} button:not(:disabled)`)?.focus();
    });
  }
  $("#reset-go").addEventListener("click", () => {
    askReset(false);
    resetSettings();
    $("#reset-settings").focus();
  });
  $("#options-sheet").addEventListener("click", (event) => {
    if (event.target === event.currentTarget) closeOptions();
  });
  window.addEventListener("keydown", (event) => {
    // The More rows open sheets on top of this one; Escape closes the top one first.
    const onTop = ["#help-sheet", "#report-sheet", "#install-sheet", "#support-sheet", "#legal-sheet"].some((sheet) => !$(sheet).hidden);
    if (event.key === "Escape" && !onTop) closeOptions();
  }, true);

  /* Sound: on by default; the choice is remembered on the device. */
  $("#sound").addEventListener("click", () => {
    sound.setMuted(!sound.muted);
    showSound();
    sound.cue("press"); // heard only when sound has just been turned on
  });

  /* Tile numbers: on by default; every face is repainted at once. */
  $("#tile-numbers").addEventListener("click", () => {
    tileNumbers.set(!tileNumbers.on);
    showTileNumbers();
  });
  /* Phone discards: large discards by default; the table follows at once, mid-round too. */
  $("#phone-discards").addEventListener("click", (event) => {
    const button = event.target.closest("[data-phone]");
    if (button === null) return;
    phoneDiscards.set(button.dataset.phone);
    showPhoneDiscards();
  });

  /* Table animations (dice, dealing, thrown counters): takes effect with the next deal or result. */
  $("#opening-pref").addEventListener("click", (event) => {
    const button = event.target.closest("[data-opening]");
    if (button === null) return;
    openingPref.set(button.dataset.opening === "on");
    showOpening();
  });

  /* Pace: takes effect at once, the next move already runs at it. */
  $("#pace").addEventListener("click", (event) => {
    const button = event.target.closest("[data-pace]");
    if (button === null) return;
    pace.set(button.dataset.pace);
    showPace();
  });

  /* Hint style: the panel picks its hands anew at once. */
  $("#hint-style").addEventListener("click", (event) => {
    const button = event.target.closest("[data-hint-style]");
    if (button === null || !hintStyle.set(button.dataset.hintStyle)) return;
    showHintStyle();
    void refreshHints(true);
  });

  /* Discards: rows or the centre pile (#122); the table re-lays them at once. */
  $("#discard-layout").addEventListener("click", (event) => {
    const button = event.target.closest("[data-layout]");
    if (button === null) return;
    discardLayout.set(button.dataset.layout);
    showDiscardLayout();
  });

  /* Bot level: sent with every bot move, so the next one already plays at it. */
  const pickLevel = (event) => {
    const button = event.target.closest("[data-level]");
    if (button === null) return;
    level.set(button.dataset.level);
    showLevel();
  };
  $("#level").addEventListener("click", pickLevel);
  $("#start-level").addEventListener("click", pickLevel);

  $("#hand-set").addEventListener("click", (event) => {
    const button = event.target.closest("[data-set]");
    if (button === null) return;
    rules.handSet = button.dataset.set;
    saveRules();
    showRules();
  });

  $("#goulash-rule").addEventListener("click", () => {
    rules.goulashNoHalfLimit = !rules.goulashNoHalfLimit;
    saveRules();
    showRules();
  });

  $("#fish-rule").addEventListener("click", () => {
    rules.winNeedsFish = !rules.winNeedsFish;
    saveRules();
    showRules();
  });
}
