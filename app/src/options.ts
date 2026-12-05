/**
 * The Settings sheet. Four tabs of settings: Game (bot level, pace, hints,
 * animations), Table (sound, tile numbers, phone discards (auto
 * zoom, large discards or neither, on phones only), the discard layout), Style (the look: `style-options.ts`) and Rules (the house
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
 *
 * The Rules tab shows one style's rules and options: the style on the table, or
 * over the start screen the one picked there. Singapore's (`sg-rules.ts`: the
 * minimum tai, the tai limit and the starting stack) are fixed for a whole
 * game, so a change shows as pending until the next new game.
 */

import { refreshHints } from "./hints.ts";
import { handNames, HAND_NAME_STYLES } from "./hand-names.ts";
import { hintStyle, HINT_STYLES } from "./hint-style.ts";
import { phoneDiscards } from "./phone-discards.ts";
import { tileNumbers } from "./tile-numbers.ts";
import { doraShine } from "./dora-shine.ts";
import { discardLayout } from "./discard-layout.ts";
import { tenbouLook } from "./tenbou-look.ts";
import { wallReserve } from "./wall-reserve.ts";
import { roundLayersWanted } from "./layout.ts";
import { level } from "./level.ts";
import { gameStyle, rulesEntry } from "./game-style.ts";
import { SG_CHOICES, sameSgRules, sgRules, sgRulesOf, type SgRules } from "./sg-rules.ts";
import { riichiRules, riichiRulesOf, sameRiichiRules, type RiichiOptionsWire } from "./riichi-rules.ts";
import { installRiichiRules, showRiichiRules } from "./riichi-panel.ts";
import { openingPref } from "./opening.ts";
import { showWaits } from "./show-waits.ts";
import { pace } from "./pace.ts";
import { sound } from "./sound.ts";
import { sortPref } from "./sort-pref.ts";
import { startOpen } from "./start.ts";
import { showPickedStyle } from "./start-styles.ts";
import { openLegal } from "./legal.ts";
import { appearance } from "./appearance.ts";
import { installStyleOptions } from "./style-options.ts";
import { $, board, request, state, storage, toast } from "./shared.ts";
import { knownStyle, STYLE_UI } from "./style-ui.ts";
import { viewport } from "./stage.ts";

import type { HandSet, HouseRules, HouseRulesPayload, StyleId } from "engine";

const RULES_KEY = "int-maj:house-rules";
/** 2: the Goulash bar became an optional rule, off by default. */
const RULES_VERSION = 2;
/** Widest first: each step leaves out what the one before does, and more. */
const HAND_SETS: readonly HandSet[] = ["companion", "companion-pictured", "rare"];
const isHandSet = (value: unknown): value is HandSet => (HAND_SETS as readonly unknown[]).includes(value);

/**
 * What each step of the filter means. Each step leaves out what the one before
 * does and more; the table names only the hands the step adds.
 */
const HAND_SET_TEXT: Readonly<Record<HandSet, string>> = {
  companion: "Every hand the Companion prints. Each step to the right leaves out more.",
  "companion-pictured": "Only hands with a sample picture in the Companion. Left out:",
  rare: "Our own house rule: also drops the easy hands nearly any deal is halfway to, so the rarer ones are worth chasing. Also left out:",
};

/** What each Phone discards choice does, under its buttons. */
const PHONE_DISCARDS_TEXT: Readonly<Record<string, string>> = {
  large: "The latest discard shows at twice the size; the view stays where you put it.",
  zoom: "After your throw the table turns to look down on the discards; your hand comes back when it's your turn or there's a call.",
  off: "The plain table. A tap on the middle still looks down on the discards.",
};

const TABS = ["game", "table", "style", "rules", "more"];

type Rules = { -readonly [K in keyof HouseRules]: HouseRules[K] };

const DEFAULT_RULES: HouseRules = {
  handSet: "companion",
  goulashNoHalfLimit: false,
  noGoulashAfterDraw: false,
  noSameSpecialTwice: false,
  eastOncePerPlayer: false,
  fishingNoOneSuitDouble: false,
};

/** The optional rules: each is a switch under "Optional rules", `id` is its button in app/index.html. */
const OPTIONAL_RULES: readonly { readonly key: Exclude<keyof HouseRules, "handSet">; readonly id: string }[] = [
  { key: "goulashNoHalfLimit", id: "goulash-rule" },
  { key: "noGoulashAfterDraw", id: "no-goulash-draw-rule" },
  { key: "noSameSpecialTwice", id: "no-repeat-special-rule" },
  { key: "eastOncePerPlayer", id: "east-once-rule" },
  { key: "fishingNoOneSuitDouble", id: "fishing-no-suit-rule" },
];

function savedRules(): Rules {
  const rules: Rules = { ...DEFAULT_RULES };
  try {
    const saved = JSON.parse(storage()?.getItem(RULES_KEY) ?? "{}");
    // "all" was the first set: every hand either book printed. It reads as the Companion's hands.
    if (isHandSet(saved?.handSet)) rules.handSet = saved.handSet;
    // The Goulash bar was on by default once; only a choice made since it became optional (v 2) is kept.
    // A switch an older save does not hold stays off.
    if (saved?.v === RULES_VERSION) {
      for (const { key } of OPTIONAL_RULES) if (typeof saved[key] === "boolean") rules[key] = saved[key];
    }
  } catch {
    // Unreadable: start from the default.
  }
  return rules;
}

function saveRules(): void {
  try {
    storage()?.setItem(RULES_KEY, JSON.stringify({ ...rules, v: RULES_VERSION }));
  } catch {
    // Storage refused: the choice lasts until the page is closed.
  }
}

const rules = savedRules();
/** What the table reports for each set: the names it leaves out and how many hands stay. */
let leftOut: Partial<Record<HandSet, readonly string[]>> | null = null;
let inPlay: Partial<Record<HandSet, number>> | null = null;
let total: number | null = null;
/** The tab the sheet opens on: the last one used while the page is open. */
let tab = "game";

/** The house rules the player has chosen, for the next deal. */
export function houseRules(): HouseRules {
  return { ...rules };
}

/**
 * Whose house rules the Rules tab shows: the style of the game on the table,
 * or over the start screen the one picked there. Null before a style has been
 * picked (`gameStyle.id` still reads Western then, only as the table's default):
 * no style's rules are shown, so none looks chosen.
 */
function rulesStyle(): StyleId | null {
  const onTable = startOpen() ? undefined : state.payload?.style;
  if (onTable === undefined && !gameStyle.chosen) return null;
  return knownStyle(onTable ?? gameStyle.id) ?? "western";
}

/**
 * Each style's part of the Rules tab: its panel, its note that the game on the
 * table was dealt with other rules, and how it shows, resets and sends them.
 */
interface RulesPanel {
  /** The panel's element. */
  readonly panel: string;
  /** Its "starts with the next hand/game" note. */
  readonly pendingNote: string;
  /** Show the choices; true while the game on the table was dealt with others. */
  show(): boolean;
  isDefault(): boolean;
  reset(): void;
  /** The style's own house rules for `/api/new` (`styleOptions`); none for a style whose rules are `houseRules`. */
  styleOptions(): StyleOptionsWire | null;
}

/** What a new game or a room is sent as `styleOptions`: one style's own house rules (a union as styles add theirs). */
type StyleOptionsWire = SgRules | RiichiOptionsWire;

const RULES_PANELS: Readonly<Record<StyleId, RulesPanel>> = {
  western: {
    panel: "#rules-western",
    pendingNote: "#hand-set-pending",
    show: showWesternRules,
    isDefault: () => (Object.keys(DEFAULT_RULES) as (keyof HouseRules)[]).every((key) => rules[key] === DEFAULT_RULES[key]),
    reset() {
      Object.assign(rules, DEFAULT_RULES);
      saveRules();
    },
    styleOptions: () => null,
  },
  singapore: {
    panel: "#rules-singapore",
    pendingNote: "#sg-rules-pending",
    show: showSgRules,
    isDefault: () => sgRules.isDefault,
    reset: () => sgRules.reset(),
    styleOptions: () => sgRules.styleOptions(),
  },
  riichi: {
    panel: "#rules-riichi",
    pendingNote: "#riichi-rules-pending",
    show: () => {
      showRiichiRules(riichiRules);
      // Pending: the Riichi game on the table was dealt with other rules.
      const payload = state.payload;
      return payload?.style === "riichi" && !sameRiichiRules(riichiRulesOf(payload.view.styleOptions), riichiRules.rules);
    },
    isDefault: () => riichiRules.isDefault,
    reset: () => riichiRules.reset(),
    styleOptions: () => riichiRules.styleOptions(),
  },
};

/** The `styleOptions` a new game or room of this style is sent with: its own house rules, or nothing. */
export function styleOptionsFor(style: string | null | undefined): { styleOptions?: StyleOptionsWire } {
  const known = knownStyle(style);
  const options = known === null ? null : RULES_PANELS[known].styleOptions();
  return options === null ? {} : { styleOptions: options };
}

/** The Singapore choices, `data-sg-value` on each button of these groups. */
const SG_GROUPS: readonly { readonly id: string; readonly key: keyof SgRules }[] = [
  { id: "sg-min-tai", key: "minTai" },
  { id: "sg-limit", key: "limit" },
  { id: "sg-scale", key: "scale" },
];

/** Under the Singapore choices: the booklet's values. */
function sgRulesNote(): string {
  return "The club booklet plays 1 tai, a 5-tai limit and standard payments. In a room, the player who starts the game brings their rules.";
}

/** Show the Singapore choices; true while the game on the table was dealt with others. */
function showSgRules(): boolean {
  const chosen = sgRules.rules;
  for (const { id, key } of SG_GROUPS) {
    for (const button of document.querySelectorAll<HTMLElement>(`#${id} [data-sg-value]`)) {
      button.setAttribute("aria-checked", String(button.dataset.sgValue === String(chosen[key])));
    }
  }
  $("#sg-rules-note").textContent = sgRulesNote();
  // Pending: the Singapore game on the table was dealt with other rules.
  const payload = state.payload;
  return payload?.style === "singapore" && !sameSgRules(sgRulesOf(payload.view.styleOptions), chosen);
}

function showRules(): void {
  const style = rulesStyle();
  // Before a style is picked there are no rules to show, only the prompt to pick one.
  $("#rules-none").hidden = style !== null;
  for (const [id, entry] of Object.entries(RULES_PANELS)) $(entry.panel).hidden = id !== style;
  const ui = style === null ? null : STYLE_UI[style];
  // Hint style picks among the Western catalogue's hands: Singapore's hints are its scoring targets.
  $("#hint-style-setting").hidden = ui?.catalogue !== true;
  // Hand names are Singapore's: the Western hands have no Chinese names here.
  $("#hand-names-setting").hidden = ui?.handNames !== true;
  const pending = style !== null && RULES_PANELS[style].show();
  for (const [id, entry] of Object.entries(RULES_PANELS)) $(entry.pendingNote).hidden = !(pending && id === style);
  $("#rules-dot").hidden = !pending;
  showScope();
  showResets();
}

/** Show the Western house rules (hand set, optional rules); true while the hand on the table was dealt under others. */
function showWesternRules(): boolean {
  for (const button of document.querySelectorAll<HTMLElement>("#hand-set [data-set]")) {
    button.setAttribute("aria-checked", String(button.dataset.set === rules.handSet));
  }
  // Each step names only what it adds to the step before (Robin is already out of Pictured).
  const step = HAND_SETS.indexOf(rules.handSet);
  const previous = HAND_SETS[step - 1];
  const before = new Set(previous !== undefined ? (leftOut?.[previous] ?? []) : []);
  const names = (leftOut?.[rules.handSet] ?? []).filter((name) => !before.has(name));
  const setNote =
    rules.handSet === "companion" || names.length === 0
      ? HAND_SET_TEXT[rules.handSet].replace(/ (Also left|Left) out:$/, "").replace(/:$/, ".")
      : `${HAND_SET_TEXT[rules.handSet]} ${names.join(", ")}.`;
  $("#hand-set-note").textContent = setNote;
  $("#hand-count").textContent = inPlay === null ? "" : `${inPlay[rules.handSet]} of ${total} hands`;
  for (const { key, id } of OPTIONAL_RULES) $(`#${id}`).setAttribute("aria-checked", String(rules[key]));
  // Pending: the hand on the table was dealt under other rules.
  const inForce = state.payload?.houseRules;
  return inForce !== undefined && (inForce.handSet !== rules.handSet || OPTIONAL_RULES.some(({ key }) => inForce[key] !== rules[key]));
}

/**
 * Each settings tab's own reset: what its defaults are and how to go back to
 * them. Style keeps its own in `style-options.ts`, as the look has themes.
 */
const TAB_RESETS: Record<string, { label: string; isDefault(): boolean; reset(): void }> = {
  game: {
    label: "Game settings reset",
    isDefault: () => level.id === "medium" && pace.id === "normal" && hintStyle.id === "mixed" && handNames.id === "english" && openingPref.enabled && showWaits.on,
    reset() {
      level.reset();
      pace.reset();
      hintStyle.reset();
      handNames.reset();
      openingPref.reset();
      showWaits.reset();
      void refreshHints(true);
    },
  },
  table: {
    label: "Table settings reset",
    isDefault: () => !sound.muted && tileNumbers.mode === "hand" && doraShine.on && phoneDiscards.id === "large" && discardLayout.id === "rows" && tenbouLook.id === "coloured" && wallReserve.id === "dim",
    reset() {
      sound.setMuted(false);
      tileNumbers.reset();
      doraShine.reset();
      phoneDiscards.reset();
      discardLayout.reset();
      tenbouLook.reset();
      wallReserve.reset();
    },
  },
  // The house rules of the style the tab shows (`rulesStyle`).
  rules: {
    label: "Rules reset",
    isDefault: () => {
      const style = rulesStyle();
      return style === null || RULES_PANELS[style].isDefault();
    },
    reset() {
      const style = rulesStyle();
      if (style !== null) RULES_PANELS[style].reset();
    },
  },
};

/** Grey each tab's reset while that tab already shows its defaults. */
function showResets(): void {
  for (const [name, entry] of Object.entries(TAB_RESETS)) $<HTMLButtonElement>(`#${name}-reset`).disabled = entry.isDefault();
}

/** Every control as the settings stand. */
function showAll(): void {
  showSound();
  showPhoneDiscards();
  showTileNumbers();
  showDoraShine();
  showDiscardLayout();
  showTenbouLook();
  showWallReserve();
  showPace();
  showHintStyle();
  showHandNames();
  showLevel();
  showPickedStyle();
  showOpening();
  showShowWaits();
  showRules();
}

/**
 * Which games the open tab's settings are for, above its panel: Rules is the
 * picked style's own, the other setting tabs are the same for every style.
 * Neither names the other styles, so the line stays one line however many
 * there are, and neither says "style", which the Style tab uses for the look.
 * More holds no settings, and Rules says nothing before a style is picked.
 */
function scopeLine(name: string, style: string | null): string {
  if (name === "more") return "";
  if (name !== "rules") return "The same for every mahjong you play.";
  if (style === null) return "";
  return `Only for ${rulesEntry(style).label} mahjong. Each mahjong has its own rules and options.`;
}

function showScope(): void {
  const line = scopeLine(tab, rulesStyle());
  const scope = $("#options-scope");
  scope.textContent = line;
  scope.hidden = line === "";
}

function showTab(name: string): void {
  tab = name;
  showScope();
  for (const button of document.querySelectorAll<HTMLElement>("#options-tabs [data-tab]")) {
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
  for (const button of document.querySelectorAll<HTMLElement>("#tile-numbers [data-numbers]")) {
    button.setAttribute("aria-checked", String(button.dataset.numbers === tileNumbers.mode));
  }
  showResets();
}

function showDoraShine() {
  $("#dora-shine").setAttribute("aria-checked", String(doraShine.on));
  showResets();
}

/* Phone discards: only a phone uses them, so only a phone offers the choice. */
function showPhoneDiscards() {
  $("#phone-discards-row").hidden = !roundLayersWanted(viewport.width, viewport.height);
  for (const button of document.querySelectorAll<HTMLElement>("#phone-discards [data-phone]")) {
    button.setAttribute("aria-checked", String(button.dataset.phone === phoneDiscards.id));
  }
  $("#phone-discards-note").textContent = PHONE_DISCARDS_TEXT[phoneDiscards.id] ?? "";
  showResets();
}

/** Point sticks: which set Riichi pays with and shows. */
function showTenbouLook() {
  for (const button of document.querySelectorAll<HTMLElement>("#tenbou-look [data-look]")) {
    button.setAttribute("aria-checked", String(button.dataset.look === tenbouLook.id));
  }
}

function showDiscardLayout() {
  // Riichi lies its discards in rows by the rules: the choice is not offered at its table.
  $("#discard-layout").closest<HTMLElement>(".setting")!.hidden = discardLayout.locked;
  for (const button of document.querySelectorAll<HTMLElement>("#discard-layout [data-layout]")) {
    button.setAttribute("aria-checked", String(button.dataset.layout === discardLayout.id));
  }
  showResets();
}

function showWallReserve() {
  for (const button of document.querySelectorAll<HTMLElement>("#wall-reserve [data-reserve]")) {
    button.setAttribute("aria-checked", String(button.dataset.reserve === wallReserve.id));
  }
  showResets();
}

function showPace() {
  for (const button of document.querySelectorAll<HTMLElement>("#pace [data-pace]")) {
    button.setAttribute("aria-checked", String(button.dataset.pace === pace.id));
  }
  showResets();
}

function showHintStyle() {
  for (const button of document.querySelectorAll<HTMLElement>("#hint-style [data-hint-style]")) {
    button.setAttribute("aria-checked", String(button.dataset.hintStyle === hintStyle.id));
  }
  $("#hint-style-note").textContent = HINT_STYLES.find((entry) => entry.id === hintStyle.id)?.about ?? "";
  showResets();
}

function showHandNames() {
  for (const button of document.querySelectorAll<HTMLElement>("#hand-names [data-hand-names]")) {
    button.setAttribute("aria-checked", String(button.dataset.handNames === handNames.id));
  }
  $("#hand-names-note").textContent = HAND_NAME_STYLES.find((entry) => entry.id === handNames.id)?.about ?? "";
  showResets();
}

function showLevel() {
  // The same choice sits on the start screen beside Play vs bots.
  for (const button of document.querySelectorAll<HTMLElement>("#level [data-level], #start-level [data-level]")) {
    button.setAttribute("aria-checked", String(button.dataset.level === level.id));
  }
  showResets();
}


function showShowWaits() {
  $("#show-waits").setAttribute("aria-checked", String(showWaits.on));
  showResets();
}

function showOpening() {
  for (const button of document.querySelectorAll<HTMLElement>("#opening-pref [data-opening]")) {
    button.setAttribute("aria-checked", String((button.dataset.opening === "on") === openingPref.enabled));
  }
  showResets();
}

/* The left-out hands are named by the table, never by a list kept here. */
async function nameHands(): Promise<void> {
  try {
    const offered = await request<HouseRulesPayload>("/api/house-rules");
    leftOut = Object.fromEntries(offered.handSets.map((set) => [set.id, set.leftOut]));
    inPlay = Object.fromEntries(offered.handSets.map((set) => [set.id, set.inPlay]));
    total = offered.total;
    showRules();
  } catch {
    // The sentence reads without the names.
  }
}

/* Reset all settings changes everything at once, so it asks first, in its place. */
function askReset(asking: boolean): void {
  $("#reset-confirm").hidden = !asking;
  $("#reset-all").hidden = asking;
}

function closeOptions(): void {
  $("#options-sheet").hidden = true;
  askReset(false);
}

/** Every setting back to its default, on the device and on screen. */
function resetSettings(): void {
  for (const entry of Object.values(TAB_RESETS)) entry.reset();
  // The Rules reset covers the style the tab shows; this resets both.
  Object.assign(rules, DEFAULT_RULES);
  saveRules();
  sgRules.reset();
  appearance.reset();
  gameStyle.reset();
  const sortWasOff = !sortPref.on;
  sortPref.reset();
  if (sortWasOff) void board.autoSort();
  showAll();
  toast("Settings reset");
}

/** `hooks.mainMenu` opens the start screen over your table. */
export function installOptions({ mainMenu }: { mainMenu: () => void }): void {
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
    const button = (event.target as Element).closest<HTMLElement>("[data-tab]");
    if (button !== null) showTab(button.dataset.tab ?? tab);
  });
  $("#options-tabs").addEventListener("keydown", (event) => {
    const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (move === 0) return;
    const next = TABS[(TABS.indexOf(tab) + move + TABS.length) % TABS.length]!;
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
  $("#tile-numbers").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-numbers]");
    if (button === null) return;
    tileNumbers.set(button.dataset.numbers ?? "");
    showTileNumbers();
  });
  /* Dora shine: on by default; the dora tiles follow at once. */
  $("#dora-shine").addEventListener("click", () => {
    doraShine.set(!doraShine.on);
    showDoraShine();
  });
  /* Phone discards: large discards by default; the table follows at once, mid-round too. */
  $("#phone-discards").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-phone]");
    if (button === null) return;
    phoneDiscards.set(button.dataset.phone ?? "");
    showPhoneDiscards();
  });

  /* Show waits: on by default; the panel follows at once. */
  $("#show-waits").addEventListener("click", () => {
    showWaits.set(!showWaits.on);
    showShowWaits();
  });

  /* Table animations (dice, dealing, thrown counters): takes effect with the next deal or result. */
  $("#opening-pref").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-opening]");
    if (button === null) return;
    openingPref.set(button.dataset.opening === "on");
    showOpening();
  });

  /* Pace: takes effect at once, the next move already runs at it. */
  $("#pace").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-pace]");
    if (button === null) return;
    pace.set(button.dataset.pace ?? "");
    showPace();
  });

  /* Hint style: the panel picks its hands anew at once. */
  $("#hint-style").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-hint-style]");
    if (button === null || !hintStyle.set(button.dataset.hintStyle ?? "")) return;
    showHintStyle();
    void refreshHints(true);
  });

  /* Hand names (Singapore): the hint panel names its hands anew at once; other screens as they are drawn. */
  $("#hand-names").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-hand-names]");
    if (button === null || !handNames.set(button.dataset.handNames ?? "")) return;
    showHandNames();
    void refreshHints(true);
  });

  /* Discards: rows or the centre pile (#122); the table re-lays them at once. */
  $("#tenbou-look").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-look]");
    if (button === null) return;
    tenbouLook.set(button.dataset.look ?? "");
    showTenbouLook();
  });
  $("#discard-layout").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-layout]");
    if (button === null) return;
    discardLayout.set(button.dataset.layout ?? "");
    showDiscardLayout();
  });

  /* End of the wall (#370): how the 15 tiles never drawn show (Singapore). */
  $("#wall-reserve").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-reserve]");
    if (button === null) return;
    wallReserve.set(button.dataset.reserve ?? "");
    showWallReserve();
  });

  /* Bot level: sent with every bot move, so the next one already plays at it. */
  const pickLevel = (event: MouseEvent) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-level]");
    if (button === null) return;
    level.set(button.dataset.level ?? "");
    showLevel();
  };
  $("#level").addEventListener("click", pickLevel);
  $("#start-level").addEventListener("click", pickLevel);

  $("#hand-set").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-set]");
    if (button === null || !isHandSet(button.dataset.set)) return;
    rules.handSet = button.dataset.set;
    saveRules();
    showRules();
  });

  for (const { key, id } of OPTIONAL_RULES) {
    $(`#${id}`).addEventListener("click", () => {
      rules[key] = !rules[key];
      saveRules();
      showRules();
    });
  }

  /* Riichi: the preset, and Custom's ten switches, for the next new Riichi game. */
  installRiichiRules(riichiRules, showRules);

  /* Singapore: minimum tai, tai limit and payment scale, for the next new Singapore game. */
  for (const { id, key } of SG_GROUPS) {
    $(`#${id}`).addEventListener("click", (event) => {
      const button = (event.target as Element).closest<HTMLElement>("[data-sg-value]");
      if (button === null) return;
      // The button names the choice as text ("10", "half"): set the offered value it stands for.
      const choice = SG_CHOICES[key].find((offered) => String(offered) === button.dataset.sgValue);
      if (choice === undefined || !sgRules.set(key, choice)) return;
      showRules();
    });
  }
}
