/**
 * Practice, from the start screen: questions that train the eye for the
 * hands, away from a game (`GET /api/practice`, built and graded by the
 * engine: `src/table/practice.ts`).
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
 */

import { chanceBand } from "./chance.ts";
import { openHandDetail, TIER_LABEL, tileWords } from "./hints.ts";
import { houseRules } from "./options.ts";
import { storedString } from "./prefs.ts";
import { $, faceChip, request, toast } from "./shared.ts";
import { sound } from "./sound.ts";
import { focusForKeys } from "./start.ts";
import { tileOrder } from "./tile-order.ts";
import type { PracticeAim, PracticeHand, PracticeKind, PracticeQuestion } from "engine";

const BEST_KEY = "int-maj.practice-best";
const KIND_KEY = "int-maj.practice-kind";
const MISSED_KEY = "int-maj.practice-missed";
const KINDS: readonly PracticeKind[] = ["name", "wait", "aim"];
const isKind = (value: unknown): value is PracticeKind => (KINDS as readonly unknown[]).includes(value);
const PROMPT: Readonly<Record<PracticeKind, string>> = {
  name: "Which hand do these tiles make?",
  wait: "Which tile completes the hand?",
  aim: "Your deal: which hand should you aim for?",
};

const best = storedString(BEST_KEY);
const kindPref = storedString(KIND_KEY);
const missedStore = storedString(MISSED_KEY);
const storedKind = kindPref.read();
let kind: PracticeKind = isKind(storedKind) ? storedKind : "name";
let streak = 0;
let question: PracticeQuestion | null = null;
/** The next question, asked for while the player reads the last answer. */
/** The next question, asked ahead so it is ready when wanted. */
interface Asked {
  kind: PracticeKind;
  question: Promise<PracticeQuestion>;
}
let pending: Asked | null = null;
let onBack = () => {};

const sorted = (tiles: readonly string[]) => [...tiles].sort((a, b) => tileOrder(a) - tileOrder(b));
const bestStreak = () => Number(best.read() ?? 0) || 0;

/* ------------------------------------------------ the hands you missed */

function missed(): Record<string, number> {
  try {
    const value = JSON.parse(missedStore.read() ?? "{}");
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
  missedStore.write(JSON.stringify(counts));
}

/** The missed hands to ask again, most missed first. */
function focus(): string[] {
  return Object.entries(missed())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);
}

/* ------------------------------------------------ asking */

function load(of: PracticeKind): Asked {
  const seed = `p-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  const set = encodeURIComponent(houseRules().handSet ?? "all");
  const path = `/api/practice?kind=${of}&set=${set}&seed=${seed}&focus=${encodeURIComponent(focus().join(","))}`;
  const question = request<PracticeQuestion>(path);
  question.catch(() => {}); // a failed prefetch is reported when it is used, if it is
  return { kind: of, question };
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

function showKind(): void {
  for (const button of document.querySelectorAll<HTMLElement>("#practice-kind [data-kind]")) {
    button.setAttribute("aria-checked", String(button.dataset.kind === kind));
  }
}

async function next(): Promise<void> {
  const asked = pending !== null && pending.kind === kind ? pending : load(kind);
  pending = null;
  $("#practice-prompt").textContent = kind === "aim" ? "Dealing…" : PROMPT[kind];
  $("#practice-options").replaceChildren();
  $("#practice-result").hidden = true;
  let received: PracticeQuestion;
  try {
    received = await asked.question;
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
    return;
  }
  // A drill switched while this one was on its way: that one shows instead.
  if (asked.kind !== kind) return;
  question = received;
  $("#practice-prompt").textContent = PROMPT[received.kind];
  $("#practice-tiles").replaceChildren(...sorted(received.tiles).map((key) => faceChip(key)));
  $("#practice-options").replaceChildren(
    ...received.options.map((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `practice-option${received.kind === "wait" ? " practice-tile" : ""}`;
      button.dataset.id = option.id;
      if (received.kind === "wait") {
        button.append(faceChip(option.id));
        button.setAttribute("aria-label", tileWords(option.id));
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

function reveal(question: PracticeQuestion): void {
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
  $("#practice-reveal").replaceChildren(...parts);
}

function answer(id: string): void {
  const shown = question;
  if (shown === null || !$("#practice-result").hidden) return;
  const right = shown.correct.includes(id);
  for (const button of $("#practice-options").querySelectorAll<HTMLButtonElement>("button")) {
    button.disabled = true;
    if (shown.correct.includes(button.dataset.id ?? "")) button.classList.add("practice-right");
    else if (button.dataset.id === id) button.classList.add("practice-wrong");
    // Each aim says how near it is.
    const aim = shown.aims.find((entry) => entry.id === button.dataset.id);
    if (aim !== undefined) {
      const line = document.createElement("small");
      line.textContent = aimLine(aim);
      button.append(line);
    }
  }
  const before = bestStreak();
  streak = right ? streak + 1 : 0;
  const record = streak > before && streak >= 3;
  if (streak > before) best.write(String(streak));
  showScore(record);
  sound.cue(record ? "alertWin" : right ? "meld" : "notice");
  if (shown.kind !== "aim") noteMiss(shown.hand.id, right);

  const verdict = $("#practice-verdict");
  verdict.className = `practice-verdict ${right ? "is-right" : "is-wrong"}`;
  verdict.textContent = record ? "New best!" : right ? "Right!" : "Not quite.";
  $("#practice-hand").textContent = shown.kind === "aim" ? `Best aim: ${handLine(shown.hand)}` : handLine(shown.hand);
  reveal(shown);
  const notes = [];
  if (shown.also.length > 0) notes.push(`These tiles also make ${shown.also.map((hand) => hand.name).join(", ")}.`);
  if (shown.kind === "aim") notes.push("As the hint panel rates them: the likeliest hand to finish from this deal.");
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

export function openPractice(): void {
  showKind();
  showScore();
  $("#practice").hidden = false;
  // The phone's back button leaves practice, not the page.
  try {
    history.pushState({ practice: true }, "");
  } catch {
    // No history: the Menu button still leaves.
  }
  void next();
}

function closePractice(): void {
  if (!practiceOpen()) return;
  $("#practice").hidden = true;
  pending = null;
  onBack();
}

function leave(): void {
  if (history.state?.practice === true) history.back(); // closes it, through popstate
  else closePractice();
}

/** `back` runs when the player leaves practice (back to the start screen). */
export function installPractice({ back }: { back: () => void }): void {
  onBack = back;
  $("#practice-back").addEventListener("click", leave);
  $("#practice-next").addEventListener("click", () => void next());
  $("#practice-see").addEventListener("click", () => {
    if (question !== null) void openHandDetail(question.hand.id);
  });
  $("#practice-kind").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-kind]");
    if (button === null || button.dataset.kind === kind || !isKind(button.dataset.kind)) return;
    kind = button.dataset.kind;
    kindPref.write(kind);
    showKind();
    void next();
  });
  window.addEventListener("popstate", closePractice);
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !practiceOpen()) return;
    // A sheet over practice (a hand, the guide) closes first.
    if ([...document.querySelectorAll<HTMLElement>(".hand-detail")].some((sheet) => !sheet.hidden)) return;
    leave();
  }, true); // ahead of the sheets' own Escape, which would close them first
}
