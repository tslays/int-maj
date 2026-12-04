/**
 * Learn & practice, from the start screen. It opens on a menu: Learn, the
 * style's courses (`course.ts`), then Practice, one card per drill. A drill
 * opens on a page of its own: questions that train the eye for the hands,
 * away from a game (`GET /api/practice`, built and graded by the engine:
 * `src/table/practice.ts`). Back from a drill returns to the menu.
 *
 *   Name the hand    fourteen tiles: which hand is it?
 *   Winning tile     the same hand less one tile: which tile completes it?
 *   Best aim         thirteen tiles as dealt: which hand to aim for?
 *
 * Questions follow the hand set chosen in Options › Rules. After an answer
 * the tiles are shown grouped as the hand reads them, with every winning
 * tile, or how near each aim is; the hand can be opened in full. A right
 * answer adds to the streak, and the best streak is kept on the device, as
 * are the hands you missed: they come back sooner until you get them right.
 * The next question is fetched while you read. Back (the button, Escape or
 * the phone's back) returns to the start screen.
 *
 * With Singapore picked the same screen asks Singapore's own drills (Count
 * the tai, Winning tile, Pay the win: `practice-singapore.ts`), graded by the
 * player's house rules, with their own streak, best and missed list; with
 * Riichi, Riichi's seven (`practice-riichi.ts`), graded by the Casual rules.
 */

import { chanceBand } from "./chance.ts";
import { openHandDetail, TIER_LABEL, tileWords } from "./hints.ts";
import { houseRules } from "./options.ts";
import { storedString } from "./prefs.ts";
import { $, faceChip, request, toast } from "./shared.ts";
import { sound } from "./sound.ts";
import { gameStyle } from "./game-style.ts";
import {
  SG_KIND_LABEL,
  SG_KIND_LINE,
  SG_KINDS,
  sgContext,
  sgMissId,
  sgNotes,
  sgPath,
  sgPrompt,
  sgReveal,
  sgRulesLine,
  sgRulesNotice,
  sgTiles,
  sgVerdictLine,
} from "./practice-singapore.ts";
import {
  RI_KIND_LABEL,
  RI_KIND_LINE,
  RI_KINDS,
  riContext,
  riMissId,
  riNotes,
  riPath,
  riPrompt,
  riReveal,
  riRulesLine,
  riTiles,
  riTileWords,
  riVerdictLine,
} from "./practice-riichi.ts";
import { focusForKeys } from "./start.ts";
import { tileOrder } from "./tile-order.ts";
import type {
  PracticeAim,
  PracticeHand,
  PracticeKind,
  PracticeQuestion,
  RiPracticeKind,
  RiPracticeQuestion,
  SgPracticeKind,
  SgPracticeQuestion,
  StyleId,
} from "engine";

type Kind = PracticeKind | SgPracticeKind | RiPracticeKind;
type Question = PracticeQuestion | SgPracticeQuestion | RiPracticeQuestion;

const KINDS: readonly PracticeKind[] = ["name", "wait", "aim"];
const KIND_LABEL: Readonly<Record<PracticeKind, string>> = { name: "Name the hand", wait: "Winning tile", aim: "Best aim" };
const KIND_LINE: Readonly<Record<PracticeKind, string>> = {
  name: "Fourteen tiles: which hand is it?",
  wait: "One tile short: which tile wins?",
  aim: "A fresh deal: which hand to aim for?",
};
const PROMPT: Readonly<Record<PracticeKind, string>> = {
  name: "Which hand do these tiles make?",
  wait: "Which tile completes the hand?",
  aim: "Your deal: which hand should you aim for?",
};

/**
 * A style's drills: what each is called, how a question is asked, shown and
 * answered. Each style keeps its own drill, streak, best and missed list,
 * under `${store}-best` and so on (Western under the keys it always had).
 */
interface Drills<Q extends Question> {
  readonly kinds: readonly Kind[];
  readonly labels: Readonly<Record<string, string>>;
  readonly lines: Readonly<Record<string, string>>;
  readonly store: string;
  /** The `/api/practice` path of a new question. */
  path(kind: Kind, seed: string, focus: readonly string[]): string;
  /** The prompt while the question is on its way. */
  waiting(kind: Kind): string;
  /** Show a question that has arrived: its prompt, context and tiles. */
  show(question: Q): void;
  /** After the answer: the tiles as the hand reads them, and what else there was to see. */
  reveal(question: Q): HTMLElement[];
  /** Under an option once answered (how near an aim is), or null. */
  optionNote(question: Q, id: string): string | null;
  /** What a missed question is remembered by, or null when it is not. */
  missId(question: Q): string | null;
  /** The line under the verdict: the hand, or the answer. */
  verdictLine(question: Q): string;
  notes(question: Q): string[];
  /** What grades the questions (a style's house rules), or null when nothing needs saying. */
  rules(): HTMLElement[] | null;
  /** Opens the hand's sheet in the index of all hands; null for a style without one. */
  see: ((question: Q) => void) | null;
}

const DRILLS: { readonly [S in StyleId]: Drills<{ western: PracticeQuestion; singapore: SgPracticeQuestion; riichi: RiPracticeQuestion }[S]> } = {
  riichi: {
    kinds: RI_KINDS,
    labels: RI_KIND_LABEL,
    lines: RI_KIND_LINE,
    store: "int-maj.practice-riichi",
    path: (of, seed, focus) => riPath(of as RiPracticeKind, seed, focus),
    waiting: (of) => riPrompt(null, of as RiPracticeKind),
    show(received) {
      $("#practice-prompt").textContent = riPrompt(received, received.kind);
      $("#practice-context").replaceChildren(riContext(received));
      $("#practice-context").hidden = false;
      $("#practice-tiles").replaceChildren(...riTiles(received));
    },
    reveal: riReveal,
    optionNote: () => null,
    missId: riMissId,
    verdictLine: riVerdictLine,
    notes: riNotes,
    rules: () => [riRulesLine()],
    see: null,
  },
  western: {
    kinds: KINDS,
    labels: KIND_LABEL,
    lines: KIND_LINE,
    store: "int-maj.practice",
    path: (of, seed, focus) =>
      `/api/practice?kind=${of}&set=${encodeURIComponent(houseRules().handSet ?? "companion")}&seed=${seed}&focus=${encodeURIComponent(focus.join(","))}`,
    waiting: (of) => (of === "aim" ? "Dealing…" : PROMPT[of as PracticeKind]),
    show(received) {
      $("#practice-prompt").textContent = PROMPT[received.kind];
      $("#practice-context").replaceChildren();
      $("#practice-context").hidden = true;
      $("#practice-tiles").replaceChildren(...sorted(received.tiles).map((key) => faceChip(key)));
    },
    reveal: westernReveal,
    optionNote(shown, id) {
      // Each aim says how near it is.
      const aim = shown.aims.find((entry) => entry.id === id);
      return aim === undefined ? null : aimLine(aim);
    },
    missId: (shown) => (shown.kind === "aim" ? null : shown.hand.id),
    verdictLine: (shown) => (shown.kind === "aim" ? `Best aim: ${handLine(shown.hand)}` : handLine(shown.hand)),
    notes(shown) {
      const notes: string[] = [];
      if (shown.also.length > 0) notes.push(`These tiles also make ${shown.also.map((hand) => hand.name).join(", ")}.`);
      if (shown.kind === "aim") notes.push("As the hint panel rates them: the likeliest hand to finish from this deal.");
      return notes;
    },
    rules: () => null,
    see: (shown) => void openHandDetail(shown.hand.id, null, []),
  },
  singapore: {
    kinds: SG_KINDS,
    labels: SG_KIND_LABEL,
    lines: SG_KIND_LINE,
    store: "int-maj.practice-sg",
    path: (of, seed, focus) => sgPath(of as SgPracticeKind, seed, focus),
    waiting: (of) => sgPrompt(null, of as SgPracticeKind),
    show(received) {
      $("#practice-prompt").textContent = sgPrompt(received, received.kind);
      $("#practice-context").replaceChildren(sgContext(received));
      $("#practice-context").hidden = false;
      $("#practice-tiles").replaceChildren(...sgTiles(received));
    },
    reveal: sgReveal,
    optionNote: () => null,
    missId: sgMissId,
    verdictLine: sgVerdictLine,
    notes: sgNotes,
    rules() {
      const notice = sgRulesNotice();
      return [sgRulesLine(), ...(notice === null ? [] : [notice])];
    },
    see: null,
  },
};

/** The drills of the style practised. */
const drills = (): Drills<Question> => DRILLS[style] as unknown as Drills<Question>;

function storesFor(of: StyleId) {
  const prefix = DRILLS[of].store;
  return {
    best: storedString(`${prefix}-best`),
    kind: storedString(`${prefix}-kind`),
    missed: storedString(`${prefix}-missed`),
  };
}
const STORES = Object.fromEntries((Object.keys(DRILLS) as StyleId[]).map((id) => [id, storesFor(id)])) as Record<StyleId, ReturnType<typeof storesFor>>;

let style: StyleId = "western";
const stores = () => STORES[style];
const isKind = (value: unknown): value is Kind => (drills().kinds as readonly unknown[]).includes(value);
const firstKind = STORES.western.kind.read();
let kind: Kind = (KINDS as readonly unknown[]).includes(firstKind) ? (firstKind as Kind) : "name";
let streak = 0;
/** The menu (the courses and the drill cards), or a drill's own page. */
let view: "menu" | "drill" = "menu";
let question: Question | null = null;
/** The next question, asked ahead so it is ready when wanted. */
interface Asked {
  style: StyleId;
  kind: Kind;
  question: Promise<Question>;
}
let pending: Asked | null = null;
let onBack = () => {};

const sorted = (tiles: readonly string[]) => [...tiles].sort((a, b) => tileOrder(a) - tileOrder(b));
const bestStreak = () => Number(stores().best.read() ?? 0) || 0;

/* ------------------------------------------------ the hands you missed */

function missed(): Record<string, number> {
  try {
    const value = JSON.parse(stores().missed.read() ?? "{}");
    return value !== null && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

/** A miss counts up (at most 3); a right answer counts down until the hand is forgotten. */
function noteMiss(id: string, right: boolean): void {
  const counts = missed();
  const count = Math.max(0, Math.min(3, (counts[id] ?? 0) + (right ? -1 : 1)));
  if (count === 0) delete counts[id];
  else counts[id] = count;
  stores().missed.write(JSON.stringify(counts));
}

/** The missed hands to ask again, most missed first. */
function focus(): string[] {
  return Object.entries(missed())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);
}

/* ------------------------------------------------ asking */

function load(of: Kind): Asked {
  const seed = `p-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  const path = drills().path(of, seed, focus());
  const question = request<Question>(path);
  question.catch(() => {}); // a failed prefetch is reported when it is used, if it is
  return { style, kind: of, question };
}

/** "Red Lantern · Limit": a hand's name and value. */
function handLine(hand: PracticeHand): string {
  return `${hand.name} · ${TIER_LABEL[hand.tier] ?? hand.tier}`;
}

function showScore(record = false): void {
  const element = $("#practice-streak");
  element.textContent = `Streak ${streak} · Best ${bestStreak()}`;
  element.classList.toggle("practice-record", record);
}

const CHEVRON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** The menu's drill cards for the style practised: each its name, what it asks, and the way in. */
function showKinds(): void {
  const { kinds, labels, lines } = drills();
  const group = $("#practice-kind");
  if (group.dataset.style === style) return;
  group.dataset.style = style;
  // A style with a course but no drills shows Learn only.
  group.hidden = kinds.length === 0;
  $("#practice-drills-title").hidden = kinds.length === 0;
  group.replaceChildren(
    ...kinds.map((id) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "practice-drill-card";
      button.dataset.kind = id;
      const text = document.createElement("span");
      const name = document.createElement("b");
      name.textContent = labels[id] ?? id;
      const line = document.createElement("small");
      line.textContent = lines[id] ?? "";
      text.append(name, line);
      const go = document.createElement("span");
      go.className = "practice-drill-go";
      go.innerHTML = CHEVRON;
      button.append(text, go);
      return button;
    }),
  );
}

/** A style's rules that grade the questions (Singapore: and once per house rule a note that practice follows them). */
function showRules(): void {
  const box = $("#practice-rules");
  const rules = drills().rules();
  box.hidden = rules === null;
  box.replaceChildren(...(rules ?? []));
}

/** The menu: Learn (the courses) and Practice (the drill cards). */
function showMenu(): void {
  view = "menu";
  $("#practice-hub").hidden = false;
  $("#practice-drill").hidden = true;
  $("#practice-streak").hidden = true;
  $("#practice-title").textContent = "Learn & practice";
  $("#practice-back").setAttribute("aria-label", "Back to menu");
}

/** A drill on its own page: its name on top, the streak, the questions. */
function openDrill(of: Kind): void {
  if (of !== kind) {
    kind = of;
    stores().kind.write(kind);
    question = null;
  }
  view = "drill";
  // The last drill's tiles go: this one's question is on its way.
  $("#practice-tiles").replaceChildren();
  $("#practice-context").hidden = true;
  $("#practice-hub").hidden = true;
  $("#practice-drill").hidden = false;
  $("#practice-streak").hidden = false;
  $("#practice-title").textContent = drills().labels[kind] ?? String(kind);
  $("#practice-back").setAttribute("aria-label", "Back to Learn & practice");
  showRules();
  showScore();
  $("#practice").scrollTop = 0;
  // The phone's back button returns to the menu.
  try {
    history.pushState({ practice: "drill" }, "");
  } catch {
    // No history: the back button still returns.
  }
  void next();
}

async function next(): Promise<void> {
  const asked = pending !== null && pending.kind === kind && pending.style === style ? pending : load(kind);
  pending = null;
  $("#practice-prompt").textContent = drills().waiting(kind);
  $("#practice-options").replaceChildren();
  $("#practice-result").hidden = true;
  let received: Question;
  try {
    received = await asked.question;
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
    return;
  }
  // A drill switched while this one was on its way: that one shows instead.
  if (asked.kind !== kind || asked.style !== style) return;
  question = received;
  drills().show(received);
  $("#practice-options").replaceChildren(
    ...received.options.map((option) => {
      const button = document.createElement("button");
      button.type = "button";
      const tile = received.kind === "wait" || received.kind === "safe";
      button.className = `practice-option${tile ? " practice-tile" : ""}`;
      button.dataset.id = option.id;
      if (tile) {
        button.append(faceChip(option.id));
        button.setAttribute("aria-label", style === "riichi" ? riTileWords(option.id) : tileWords(option.id));
      } else {
        const name = document.createElement("span");
        name.textContent = option.label;
        button.append(name);
      }
      button.addEventListener("click", () => answer(option.id));
      return button;
    }),
  );
  focusForKeys($("#practice-options").querySelector("button"));
}

/* ------------------------------------------------ answering */

/** A row of tile chips, in groups with a gap between them. */
function tileGroups(groups: readonly (readonly string[])[]): HTMLElement {
  const row = document.createElement("div");
  row.className = "practice-groups";
  for (const group of groups) {
    const set = document.createElement("span");
    set.className = "practice-group";
    set.append(...group.map((key) => faceChip(key)));
    row.append(set);
  }
  return row;
}

/** One winning tile with the hand it makes under it. */
function winChip(win: PracticeQuestion["wins"][number]): HTMLElement {
  const item = document.createElement("span");
  item.className = "practice-win";
  const label = document.createElement("small");
  label.textContent = win.selfDrawnOnly ? `${win.hand.name} (drawn)` : win.hand.name;
  item.append(faceChip(win.tile), label);
  return item;
}

/** What an aim choice is: "2 away · Likely", or "out of reach". */
function aimLine(aim: PracticeAim): string {
  if (aim.away === null) return "Out of reach, or far off";
  return `${aim.away} away · ${chanceBand(aim.chance).name}`;
}

/** After a Western answer: what the best aim still needs, or the hand grouped with every winning tile. */
function westernReveal(question: PracticeQuestion): HTMLElement[] {
  const parts: HTMLElement[] = [];
  if (question.kind === "aim") {
    const top = question.aims.find((aim) => aim.id === question.hand.id);
    if (top !== undefined && top.need.length > 0) {
      const row = document.createElement("div");
      row.className = "practice-needs";
      const label = document.createElement("small");
      label.textContent = "It still needs";
      row.append(label, ...sorted(top.need).map((key) => faceChip(key)));
      parts.push(row);
    }
  } else {
    if (question.groups !== null) parts.push(tileGroups(question.groups));
    if (question.kind === "wait" && question.wins.length > 0) {
      const row = document.createElement("div");
      row.className = "practice-wins";
      const label = document.createElement("small");
      label.textContent = question.wins.length > 1 ? "Every winning tile" : "The winning tile";
      row.append(label, ...question.wins.map(winChip));
      parts.push(row);
    }
  }
  return parts;
}

function answer(id: string): void {
  const shown = question;
  if (shown === null || !$("#practice-result").hidden) return;
  const right = shown.correct.includes(id);
  for (const button of $("#practice-options").querySelectorAll<HTMLButtonElement>("button")) {
    button.disabled = true;
    if (shown.correct.includes(button.dataset.id ?? "")) button.classList.add("practice-right");
    else if (button.dataset.id === id) button.classList.add("practice-wrong");
    const note = drills().optionNote(shown, button.dataset.id ?? "");
    if (note !== null) {
      const line = document.createElement("small");
      line.textContent = note;
      button.append(line);
    }
  }
  const before = bestStreak();
  streak = right ? streak + 1 : 0;
  const record = streak > before && streak >= 3;
  if (streak > before) stores().best.write(String(streak));
  showScore(record);
  sound.cue(record ? "alertWin" : right ? "meld" : "notice");
  const missId = drills().missId(shown);
  if (missId !== null) noteMiss(missId, right);

  const verdict = $("#practice-verdict");
  verdict.className = `practice-verdict ${right ? "is-right" : "is-wrong"}`;
  verdict.textContent = record ? "New best!" : right ? "Right!" : "Not quite.";
  $("#practice-hand").textContent = drills().verdictLine(shown);
  $("#practice-reveal").replaceChildren(...drills().reveal(shown));
  const notes = drills().notes(shown);
  $("#practice-note").textContent = notes.join(" ");
  $("#practice-note").hidden = notes.length === 0;
  $("#practice-result").hidden = false;
  focusForKeys($("#practice-next"));
  pending = load(kind);
}

/* ------------------------------------------------ opening and leaving */

export function practiceOpen(): boolean {
  return !$("#practice").hidden;
}

/** The drill on screen ("menu" on the menu), for a problem report; null when Practice is closed. */
export function practiceWhere(): { style: StyleId; drill: string } | null {
  return practiceOpen() ? { style, drill: view === "drill" ? String(kind) : "menu" } : null;
}

/** `drill`: open on this drill (a lesson's end card points to it). */
export function openPractice(drill?: string): void {
  // The style picked on the start screen: each has drills of its own.
  const picked = gameStyle.id;
  if (picked !== style || !isKind(kind)) {
    style = picked;
    const storedKind = stores().kind.read();
    kind = isKind(storedKind) ? storedKind : drills().kinds[0]!;
    streak = 0;
    question = null;
    pending = null;
  }
  // The courses come first, then the drill cards (`course.ts`).
  courseSection($("#practice-course"), style);
  showKinds();
  // The hand's sheet is in the Western index of all hands: Singapore and Riichi have none to open.
  $("#practice-see").hidden = drills().see === null;
  showMenu();
  $("#practice").hidden = false;
  $("#practice").scrollTop = 0;
  // The phone's back button leaves practice, not the page.
  try {
    history.pushState({ practice: true }, "");
  } catch {
    // No history: the Menu button still leaves.
  }
  // A lesson's end card opens its drill straight away.
  if (drill !== undefined && isKind(drill)) openDrill(drill);
}

function closePractice(): void {
  if (!practiceOpen()) return;
  $("#practice").hidden = true;
  view = "menu";
  pending = null;
  onBack();
}

/** Put the screen away for a lesson, without going back to the start screen. */
export function hidePractice(): void {
  $("#practice").hidden = true;
  pending = null;
}

/** Back: from a drill to the menu, from the menu to the start screen. */
function leave(): void {
  if (view === "drill") {
    if (history.state?.practice === "drill") history.back(); // to the menu, through popstate
    else backToMenu();
    return;
  }
  if (history.state?.practice === true) history.back(); // closes it, through popstate
  else closePractice();
}

function backToMenu(): void {
  pending = null;
  showMenu();
  focusForKeys($("#practice-kind").querySelector<HTMLElement>(`[data-kind="${kind}"]`));
}

/** Fills the course's part of the screen for a style (`course.ts`); empty for a style with no course. */
let courseSection: (host: HTMLElement, style: string) => void = (host) => host.replaceChildren();

/** `back` runs when the player leaves practice (back to the start screen); `course` fills the course's part. */
export function installPractice({ back, course }: { back: () => void; course?: (host: HTMLElement, style: string) => void }): void {
  onBack = back;
  if (course !== undefined) courseSection = course;
  $("#practice-back").addEventListener("click", leave);
  $("#practice-next").addEventListener("click", () => void next());
  $("#practice-see").addEventListener("click", () => {
    const see = drills().see;
    if (question !== null && see !== null) see(question);
  });
  $("#practice-kind").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-kind]");
    if (button === null || !isKind(button.dataset.kind)) return;
    openDrill(button.dataset.kind);
  });
  window.addEventListener("popstate", () => {
    if (!practiceOpen()) return;
    // Back from a drill lands on the menu's own entry; anything further back leaves.
    if (view === "drill" && history.state?.practice === true) backToMenu();
    else closePractice();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !practiceOpen()) return;
    // A sheet over practice (a hand, the guide) closes first.
    if ([...document.querySelectorAll<HTMLElement>(".hand-detail")].some((sheet) => !sheet.hidden)) return;
    leave();
  }, true); // ahead of the sheets' own Escape, which would close them first
}
