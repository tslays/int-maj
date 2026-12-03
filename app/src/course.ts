/**
 * The course on the table (`docs/LEARNING.md`): a coach bubble over the real
 * game, one sentence and one required tap per step.
 *
 * A lesson is a game the table service deals and plays (`src/table/course.ts`,
 * `POST /api/course/start`); every answer about it carries `course`, the step
 * in hand. This module only coaches it:
 *
 *   - the bubble at the top: the lesson and its progress dots, the step's
 *     sentence, Next where the step is a Next, Skip and Leave;
 *   - the expected tile marked with an arrow in your hand, the expected button
 *     lit and the others dimmed;
 *   - input gated to the expected move (`courseAllows`): a wrong tap gets a
 *     gentle nudge, never a fail screen;
 *   - the end card: only Back and Next lesson (owner, 2026-12-03: links
 *     to cards and drills there were too busy for a beginner), and after the
 *     last beginner lesson "Play your first game" against Easy bots, the way
 *     on to the advanced course and where to go deeper.
 *
 * A style has two courses (`Track`): the beginner course, in order, and the
 * advanced course, one lesson a topic, each opened on its own and none
 * locked (before the beginner course is done Learn & practice only says it
 * is best after it). An advanced lesson also opens from How to play's Try it
 * and from a first-game tip's "Learn this (90 s)", in the middle of a game:
 * leaving it goes back to that game.
 *
 * A third track, "switch", is for a player who knows another style: one hand
 * that plays only what changes ("Coming from Western"). It is offered in the
 * one-time sheet and at the top of Learn & practice once this device has
 * played or learnt the style it comes from, opens from its How to play card,
 * and ends like the beginner course: the first game, or the advanced course.
 *
 * Progress is kept per style on the device (`course-progress.ts`); finishing
 * a lesson marks its topic's first-game tips as seen. The turn loop
 * (`main.ts`) asks `coachTurn` before each step and `courseDecorate` after
 * it shows your choices. A review board (`?course=western&lesson=N`) plays a
 * lesson without keeping progress or sending statistics.
 */

import type { Action, CourseStatus, Expect, TablePayload } from "engine";
import { goDeeper } from "./books.ts";
import { GAME_STYLES } from "./game-style.ts";
import { courseProgress, type Track } from "./course-progress.ts";
import { closeGuide, setGuideLessons } from "./guide.ts";
import { hideStart } from "./start.ts";
import { $, $maybe, board, onTable, request, state, toast } from "./shared.ts";
import { sound } from "./sound.ts";
import { statsCourse } from "./stats.ts";
import { markTipsSeen, setTipLessons, setTipsHeld } from "./tips.ts";
import { TOPICS, topicOfLesson, type StyleTopics } from "./topics.ts";

/** Where a lesson was opened from: leaving goes back there ("game": a tip's link, back to the game). */
type Origin = "start" | "practice" | "guide" | "review" | "game";

/** What the coach needs from the table (`main.ts`). */
export interface CourseHooks {
  apply(next: TablePayload, options?: { animated?: boolean; opening?: boolean }): Promise<unknown>;
  run(): Promise<void>;
  hideChoices(): void;
  /** The lesson's table goes: the saved game (if any) back under the start screen. */
  restoreTable(): Promise<void>;
  showStart(): void;
  openPractice(drill?: string): void;
  hidePractice(): void;
  /** A new game against Easy bots. */
  playFirstGame(): void;
  /** Back to the game a tip's lesson was opened from: the table plays on. */
  resumeGame(): void;
}

let hooks: CourseHooks | null = null;
let origin: Origin = "start";
/** The lesson's end card has been shown for this game. */
let endedFor: string | null = null;
/** In the free hand the bubble folds away once read, so the table and its tips have the room. */
let folded = false;


/** The lesson on the table, or null in an ordinary game. */
export function lessonOn(): CourseStatus | null {
  return state.payload?.course ?? null;
}

const reviewing = () => origin === "review";

/* --------------------------------------------------------- the step's move */

/** Whether `action` is the move `expect` asks for (as `src/table/course.ts` decides it). */
export function expectMatches(expect: Expect, action: Pick<Action, "type"> & { kind?: string; tile?: string; tiles?: readonly string[] }): boolean {
  if ("play" in expect) return true;
  if (!("act" in expect)) return false;
  if (action.type === "Win" && expect.act === "Claim" && expect.kind === "mahjong") return true;
  if (action.type !== expect.act) return false;
  if (expect.kind !== undefined && action.kind !== expect.kind) return false;
  if (expect.tile !== undefined) {
    if (action.tiles !== undefined) return action.tiles.includes(expect.tile);
    if (action.tile !== undefined && action.tile !== expect.tile) return false;
  }
  return true;
}

/**
 * The table waits on the coach: a Next or a set shown is in hand. A claim
 * window the others still answer closes first.
 */
function holds(lesson: CourseStatus): boolean {
  const expect = lesson.expect;
  if (expect === null) return true;
  if (!("next" in expect) && !("show" in expect)) return false;
  return !(onTable().view.phase === "claim" && onTable().legalActions.length === 0);
}

/**
 * Whether you may send `action` now; a wrong one gets a nudge instead.
 * Outside a lesson everything is allowed.
 */
export function courseAllows(action: Action): boolean {
  const lesson = lessonOn();
  if (lesson === null) return true;
  const expect = lesson.expect;
  if (lesson.done || expect === null) return false;
  if ("play" in expect || action.type === "Draw") return true;
  // The move the step asks for: the coach says yes.
  if ("act" in expect && expectMatches(expect, action)) {
    sound.cue("coachYes");
    return true;
  }
  if (action.type === "Pass" && lesson.skip !== null) return true;
  nudge(lesson);
  return false;
}

/**
 * A set to recognise (a "show" step, owner 2026-12-03): its tiles are up and
 * ringed while the coach names it, and any tap goes on. The player taps a
 * tile only to make the move a step teaches (a throw, a kong), never to
 * point a set out.
 */
export function courseShowing(): boolean {
  const lesson = lessonOn();
  return lesson !== null && !lesson.done && lesson.ready && lesson.expect !== null && "show" in lesson.expect && !moving;
}

/** The set shown is being put down and the lesson moves on. */
let moving = false;

/** The moves made with the hand's own tiles: a step asking for one leaves the hand free. */
const TILE_MOVES: ReadonlySet<string> = new Set(["Discard", "ConcealedKong", "AddedKong", "GoulashExchange"]);

/**
 * The hand is locked (owner, 2026-12-03): in a lesson, your tiles lift,
 * drag and throw only when the step asks for a move made with them and the
 * table has come to it, or in the free hand. While the coach talks (a Next),
 * waits for a button (a call, a Pass, Mah Jong) or the others play, a tap on
 * the hand only says what to do instead (`courseLockedTap`), so no tile is
 * left hanging over a step that has moved on.
 */
export function courseHandLocked(): boolean {
  const lesson = lessonOn();
  if (lesson === null) return false;
  const expect = lesson.expect;
  if (lesson.done || expect === null) return true;
  if ("play" in expect) return false;
  if ("next" in expect || "show" in expect) return true;
  return !(lesson.ready && TILE_MOVES.has(expect.act));
}

/**
 * Hints stay off the hand in a lesson, but for the free hand: the fish and
 * the gold arrows of the throws that leave you waiting would point at tiles
 * while the coach asks for Next, or at others than the one it asks for.
 */
export function courseQuietsHints(): boolean {
  const lesson = lessonOn();
  return lesson !== null && (lesson.done || lesson.expect === null || !("play" in lesson.expect));
}

/** A tap on the locked hand: the coach says what to do now. */
export function courseLockedTap(): void {
  const lesson = lessonOn();
  if (lesson !== null && !lesson.done) nudge(lesson);
}

/** Any tap while a set is shown: it goes down and the lesson moves on. The tap is taken for that alone. */
export function courseTapAny(): void {
  if (!courseShowing()) return;
  moving = true;
  void Promise.all(board.lowerAll());
  shownFor = null;
  void next().finally(() => {
    moving = false;
  });
}

/**
 * A tap on a hand tile. True when the lesson took it (a set is shown, or a
 * move is asked for and the table waits on the coach), so it lifts and
 * throws nothing.
 */
export function courseTileTap(_key: string): boolean {
  if (moving) return true;
  if (!courseShowing()) return false;
  courseTapAny();
  return true;
}

/** The step whose set is up (`game:step`), so it is raised once. */
let shownFor: string | null = null;

/** Raise the set a "show" step names, once: every one of your tiles of its keys goes up together. */
function raiseShown(lesson: CourseStatus): void {
  const expect = lesson.expect;
  if (expect === null || !("show" in expect) || !lesson.ready) return;
  const key = `${onTable().game}:${lesson.lesson}:${lesson.step}`;
  if (shownFor === key) return;
  shownFor = key;
  const shown = new Set(expect.show);
  if (board.lifted !== null && !shown.has(board.lifted.key)) void board.lift(board.lifted, false);
  for (const entry of board.hand) if (shown.has(entry.key)) void board.raise(entry, true);
}

/* --------------------------------------------------------- the turn loop */

/**
 * Asked by the turn loop before each step: "stop" when the coach has the
 * table (a Next, a set shown, the end card), "again" after it passed a claim
 * window the lesson has no use for, "go" to let the table play on.
 */
export async function coachTurn(): Promise<"stop" | "again" | "go"> {
  const lesson = lessonOn();
  if (lesson === null || hooks === null) return "go";
  if (lesson.done) {
    showLessonEnd(lesson);
    return "stop";
  }
  if (onTable().outcome !== null) return "go";
  if (lesson.skip !== null) {
    await hooks.apply(await request("/api/move", { game: onTable().game, action: lesson.skip }));
    return "again";
  }
  if (holds(lesson)) {
    hooks.hideChoices();
    renderCoach();
    return "stop";
  }
  return "go";
}

/** After your choices are shown: light the expected button, dim the rest, and coach. */
export function courseDecorate(): void {
  const lesson = lessonOn();
  if (lesson === null) return;
  const expect = lesson.expect;
  for (const button of document.querySelectorAll<HTMLElement>("#actions .act")) {
    const act = button.dataset.act;
    if (act === undefined || expect === null || "play" in expect) continue;
    const wanted = "act" in expect && expectMatches(expect, { type: act as Action["type"], kind: button.dataset.kind, tiles: button.dataset.tiles?.split(",") });
    button.classList.toggle("coach-target", wanted);
    button.classList.toggle("coach-dim", !wanted);
  }
  renderCoach();
}

/* --------------------------------------------------------- the bubble */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const element = el("button", className, label);
  element.type = "button";
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return element;
}

/** The tiles in your hand the step points at. */
function markedTiles(lesson: CourseStatus): Set<string> {
  const expect = lesson.expect;
  if (expect === null || lesson.done) return new Set();
  if ("show" in expect) return lesson.ready ? new Set(expect.show) : new Set();
  if ("act" in expect && lesson.ready && expect.tile !== undefined && (expect.act === "Discard" || expect.act === "ConcealedKong" || expect.act === "AddedKong")) {
    return new Set([expect.tile]);
  }
  return new Set();
}

/** Draw the coach for the step in hand, or take it away outside a lesson. */
export function renderCoach(): void {
  const lesson = lessonOn();
  let bubble = $maybe("#coach");
  if (lesson === null || lesson.done) {
    bubble?.remove();
    board.markCoach(new Set());
    document.body.classList.remove("coursing");
    if (lesson === null) setTipsHeld(false);
    return;
  }
  document.body.classList.add("coursing");
  const expect = lesson.expect!;
  const free = "play" in expect;
  // The coach speaks over the tips, except in the free hand once its bubble is folded.
  setTipsHeld(!(free && folded));
  raiseShown(lesson);
  // A tile left up from before goes down while the hand is locked.
  if (courseHandLocked() && !("show" in expect) && board.lifted !== null) void board.lift(board.lifted, false);
  board.markCoach(markedTiles(lesson));
  if (bubble === null) {
    bubble = el("div", "coach");
    bubble.id = "coach";
    bubble.setAttribute("role", "status");
    bubble.setAttribute("aria-live", "polite");
    // The table must not take a tap meant for the coach.
    for (const type of ["pointerdown", "pointerup", "click", "touchstart"]) bubble.addEventListener(type, (event) => event.stopPropagation());
    // While a set is shown, a tap on the bubble goes on too (but Skip and Leave do their own thing).
    bubble.addEventListener("click", (event) => {
      if (!(event.target instanceof Element) || event.target.closest(".coach-tools, .coach-next") === null) courseTapAny();
    });
    document.body.append(bubble);
  }
  const head = el("div", "coach-head");
  const course = lesson.track === "advanced" ? "Advanced" : "Lesson";
  const where = el(
    "small",
    "coach-where",
    lesson.track === "switch" ? `What's different · ${lesson.name}` : `${course} ${lesson.lesson + 1} of ${lesson.lessons} · ${lesson.name}`,
  );
  const dots = el("span", "coach-dots");
  dots.setAttribute("aria-label", `Step ${lesson.step + 1} of ${lesson.steps}`);
  for (let index = 0; index < lesson.steps; index++) dots.append(el("i", index < lesson.step ? "done" : index === lesson.step ? "now" : ""));
  const tools = el("span", "coach-tools");
  if (lesson.lesson + 1 < lesson.lessons) tools.append(button("Skip", "coach-skip", () => void skipLesson()));
  const leave = button("×", "coach-leave", () => void leaveLesson());
  leave.setAttribute("aria-label", "Leave the lesson");
  tools.append(leave);
  head.append(where, dots, tools);
  const parts: Node[] = [head];
  // The words show once the step can be done: the table plays on to it first.
  if (lesson.ready && !(free && folded)) {
    parts.push(el("p", "coach-say", lesson.say ?? ""));
    const buttons = el("div", "coach-buttons");
    if ("next" in expect) buttons.append(button(lesson.step + 1 === lesson.steps ? "Done" : "Next", "act act-win coach-next", () => void next()));
    // A set shown: any tap goes on, Next among them.
    if ("show" in expect) buttons.append(button(lesson.step + 1 === lesson.steps ? "Done" : "Next", "act act-win coach-next", () => courseTapAny()));
    if (free) {
      buttons.append(
        button("Play", "act act-win coach-next", () => {
          folded = true;
          renderCoach();
        }),
      );
    }
    if (buttons.childElementCount > 0) parts.push(buttons);
  } else if (!lesson.ready) parts.push(el("p", "coach-wait", "…"));
  bubble.replaceChildren(...parts);
  keepNudge(lesson, bubble);
  bubble.classList.toggle("coach-folded", free && folded);
}

/** The hint a stray tap got, kept for its step so a redraw of the bubble does not wipe it. */
let nudged: { readonly key: string; readonly hint: string; readonly next: boolean } | null = null;

const stepKey = (lesson: CourseStatus) => `${onTable().game}:${lesson.track}:${lesson.lesson}:${lesson.step}`;

/** Put the step's hint (and Next's pulse) back on a freshly drawn bubble. */
function keepNudge(lesson: CourseStatus, bubble: HTMLElement): void {
  if (nudged === null || nudged.key !== stepKey(lesson)) return;
  bubble.append(el("p", "coach-nudge", nudged.hint));
  if (nudged.next) bubble.querySelector(".coach-next")?.classList.add("coach-nudged");
}

/** A wrong tap: the bubble shakes and says where to look. Never a fail screen. */
function nudge(lesson: CourseStatus): void {
  const bubble = $maybe("#coach");
  if (bubble === null) return;
  const expect = lesson.expect;
  const hint =
    expect === null
      ? ""
      : "next" in expect || "show" in expect
        ? "Tap Next to go on."
        : !lesson.ready
          ? "The others are playing: your move comes next."
          : "act" in expect && expect.act === "Discard"
            ? "Not that one: throw the tile with the arrow."
            : "act" in expect && !TILE_MOVES.has(expect.act)
              ? "Tap the lit button."
              : "Not quite: tap the lit button.";
  let line = bubble.querySelector<HTMLElement>(".coach-nudge");
  if (line === null) {
    line = el("p", "coach-nudge");
    bubble.append(line);
  }
  line.textContent = hint;
  nudged = { key: stepKey(lesson), hint, next: expect !== null && ("next" in expect || "show" in expect) };
  // While the coach is still talking (a Next), a stray tap gets the hint and Next pulses; a wrong answer also gets a small shake.
  if (expect === null || "next" in expect || "show" in expect) {
    const go = bubble.querySelector<HTMLElement>(".coach-next");
    go?.classList.remove("coach-nudged");
    void go?.offsetWidth; // restart the pulse
    go?.classList.add("coach-nudged");
    return;
  }
  if (!lesson.ready) return;
  sound.cue("coachNo");
  bubble.classList.remove("coach-shake");
  void bubble.offsetWidth; // restart the shake
  bubble.classList.add("coach-shake");
}

/* --------------------------------------------------------- moving on */

async function next(): Promise<void> {
  const lesson = lessonOn();
  if (lesson === null || hooks === null || state.busy) return;
  try {
    const answer = await request<TablePayload>("/api/course/next", { game: onTable().game });
    await hooks.apply(answer, { animated: false });
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
    return;
  }
  renderCoach();
  void hooks.run();
}

/** Open a lesson of a style's course; `index` null resumes where the player is in the beginner course. */
export async function startLesson(style: string, index: number | null, from: Origin, track: Track = "beginner"): Promise<void> {
  if (hooks === null || courseProgress.lessons(style, track).length === 0) return;
  const lesson = index ?? (track === "beginner" ? courseProgress.of(style).at : 0);
  // The bots stop at their next step; the lesson waits for them.
  for (let wait = 0; state.busy && wait < 100; wait++) await new Promise((done) => setTimeout(done, 30));
  origin = from;
  endedFor = null;
  folded = false;
  shownFor = null;
  hideStart();
  hooks.hidePractice();
  closeGuide();
  $maybe("#lesson-end")?.remove();
  $("#result").hidden = true;
  $("#result").dataset.hand = "";
  hooks.hideChoices();
  let answer: TablePayload;
  try {
    answer = await request<TablePayload>("/api/course/start", { style, lesson, track });
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
    hooks.showStart();
    return;
  }
  board.handId = null;
  await hooks.apply(answer, { animated: false });
  if (!reviewing()) {
    if (track === "beginner") courseProgress.resumeAt(style, lesson);
    statsCourse("start", answer.course?.id ?? "", style);
  }
  renderCoach();
  void hooks.run();
}

async function skipLesson(): Promise<void> {
  const lesson = lessonOn();
  if (lesson === null) return;
  if (!reviewing()) statsCourse("stop", lesson.id, lesson.style);
  await startLesson(lesson.style, lesson.lesson + 1, origin, lesson.track);
}

/** Leave the lesson for where it was opened from (Learn & practice, or the start screen). */
export async function leaveLesson(to: "back" | "practice" | "start" | "none" = "back"): Promise<void> {
  const lesson = lessonOn();
  if (hooks === null) return;
  if (lesson !== null && !lesson.done && !reviewing()) statsCourse("stop", lesson.id, lesson.style);
  $maybe("#lesson-end")?.remove();
  $maybe("#coach")?.remove();
  void Promise.all(board.lowerAll());
  shownFor = null;
  board.markCoach(new Set());
  document.body.classList.remove("coursing");
  setTipsHeld(false);
  await hooks.restoreTable();
  // A lesson a tip opened goes back to the game it came from.
  if (to === "back" && origin === "game" && state.payload !== null) {
    hooks.resumeGame();
    return;
  }
  const where = to === "back" ? (origin === "practice" ? "practice" : "start") : to;
  if (where === "practice") hooks.openPractice();
  else if (where === "start") hooks.showStart();
}

/* --------------------------------------------------------- the end card */

function topicsOf(style: string): StyleTopics | null {
  return Object.hasOwn(TOPICS, style) ? TOPICS[style as keyof typeof TOPICS] : null;
}

/** A style's name as the start screen shows it ("Western mahjong"). */
function styleName(style: string): string {
  return GAME_STYLES.find((entry) => entry.id === style)?.name ?? `${style} mahjong`;
}

/** A lesson's name (of either course): its topic's, or "Your first hand" for the guided hand. */
function lessonName(style: string, id: string): string {
  if (id === "first-hand") return "Your first hand";
  return topicsOf(style)?.topics.find((topic) => topic.lesson === id)?.name ?? id;
}

/** The lesson is over: kept as done, its tips seen, and the card that says what next. */
function showLessonEnd(lesson: CourseStatus): void {
  if (hooks === null || endedFor === onTable().game) return;
  endedFor = onTable().game;
  const style = lesson.style;
  const advanced = lesson.track === "advanced";
  const topic = topicsOf(style) === null ? null : topicOfLesson(topicsOf(style)!, lesson.id);
  if (!reviewing()) {
    const beginnerWas = courseProgress.beginnerDone(style);
    const advancedWas = courseProgress.advancedDone(style);
    courseProgress.finish(style, lesson.lesson, lesson.track);
    if (topic !== null) markTipsSeen(topic.tips);
    statsCourse("finish", lesson.id, style);
    const all = courseProgress.advanced(style).length;
    // "complete": a whole course done, the beginner one or the advanced one (told apart by the lesson's id).
    if (lesson.track === "beginner" && !beginnerWas && courseProgress.beginnerDone(style)) statsCourse("complete", lesson.id, style);
    if (advanced && advancedWas < all && courseProgress.advancedDone(style) === all) statsCourse("complete", lesson.id, style);
  }
  $maybe("#coach")?.remove();
  board.markCoach(new Set());
  setTipsHeld(false);
  hooks.hideChoices();
  sound.cue("lessonDone");
  const last = lesson.lesson + 1 >= lesson.lessons;
  // The switch lesson ends as the beginner course does: on to a real game.
  const switched = lesson.track === "switch";
  const finale = last && !advanced;
  const card = el("section", "lesson-end");
  card.id = "lesson-end";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-labelledby", "lesson-end-title");
  const inner = el("div", "lesson-end-card");
  const title = el("h2", "", switched ? "You know what's different" : finale ? "You know the basics" : `Lesson done: ${lesson.name}`);
  title.id = "lesson-end-title";
  const kicker = switched ? `What's different · ${lesson.name}` : `${advanced ? "Advanced" : "Lesson"} ${lesson.lesson + 1} of ${lesson.lessons}`;
  inner.append(el("small", "lesson-end-kicker", kicker), title);
  const lessons = advanced ? courseProgress.advanced(style) : courseProgress.lessons(style);
  const doneCount = courseProgress.advancedDone(style);
  inner.append(
    el(
      "p",
      "",
      switched
        ? `Now a real game of ${styleName(style)}, with the bots on Easy. The advanced course plays each change in depth.`
        : finale
        ? "That was the whole beginner course. Now a real game, with the bots on Easy; the first-game tips help as you go."
        : !last
          ? `Next: ${lessonName(style, lessons[lesson.lesson + 1] ?? "")}, about ${advanced ? "90 seconds" : "a minute"}.`
          : reviewing()
            ? "That was the last lesson of the advanced course."
            : `Advanced course: ${doneCount} of ${lessons.length} lessons done.`,
    ),
  );
  // Only the way on and the way back (owner, 2026-12-03): the card and the
  // drill of a topic stay in How to play and Learn & practice.
  const actions = el("div", "lesson-end-actions");
  const back = origin === "practice" ? "Back to Learn & practice" : origin === "game" ? "Back to the game" : "Back";
  actions.append(button(back, "option-link", () => void leaveLesson()));
  if (finale) {
    // The way on to the advanced course, quieter than the first game.
    if (courseProgress.hasAdvanced(style)) {
      actions.append(button("Advanced course", "ghost lesson-end-advanced", () => void leaveLesson("practice").then(() => revealAdvanced())));
    }
    actions.append(
      button("Play your first game", "act act-win", () => {
        void leaveLesson("none").then(() => hooks?.playFirstGame());
      }),
    );
  } else if (!last) {
    actions.append(button("Next lesson", "act act-win", () => void startLesson(style, lesson.lesson + 1, origin, lesson.track)));
  }
  inner.append(actions);
  if (finale) {
    const deeper = goDeeper(style);
    if (deeper !== null) inner.append(deeper);
  }
  card.append(inner);
  document.body.append(card);
  (actions.lastElementChild as HTMLElement | null)?.focus({ preventScroll: true });
}

/** Learn & practice is up: bring its advanced course into view. */
function revealAdvanced(): void {
  $maybe("#course-advanced")?.scrollIntoView({ block: "start" });
}

/* --------------------------------------------------------- Learn & practice */

/** The course's part of Learn & practice: its lessons, ticked when done, and the way in; then the advanced course. */
export function renderCourseSection(host: HTMLElement, style: string): void {
  host.replaceChildren();
  host.hidden = !courseProgress.has(style);
  if (host.hidden) return;
  const lessons = courseProgress.lessons(style);
  const progress = courseProgress.of(style);
  const nameOf = (id: string) => lessonName(style, id);
  const all = courseProgress.beginnerDone(style);
  const switched = switchSection(style);
  if (switched !== null) host.append(switched);
  const head = el("div", "course-head");
  head.append(el("b", "", "Beginner course"), el("small", "", `${lessons.length} lessons · about 10 minutes`));
  // A light checklist, no badges or points.
  head.append(el("span", "course-check", all ? "Beginner ✓" : `Beginner ${progress.done.filter((id) => lessons.includes(id)).length}/${lessons.length}`));
  const list = el("ol", "course-lessons");
  lessons.forEach((id, index) => {
    const done = progress.done.includes(id);
    const item = el("li");
    const go = button("", `course-lesson${done ? " done" : ""}${index === progress.at && !all ? " next" : ""}`, () => void startLesson(style, index, "practice"));
    go.append(el("span", "course-number", done ? "✓" : String(index + 1)), el("span", "", nameOf(id)));
    item.append(go);
    list.append(item);
  });
  const label = all ? "Take it again" : progress.done.length === 0 && progress.at === 0 ? "Start the course" : `Continue: ${nameOf(lessons[progress.at] ?? lessons[0]!)}`;
  const go = button(label, "act act-win course-go", () => void startLesson(style, all ? 0 : progress.at, "practice"));
  host.append(head, list, go);
  if (courseProgress.hasAdvanced(style)) host.append(advancedSection(style));
}

/**
 * What's different, above the beginner course in Learn & practice: shown only
 * once this device has played or learnt the style the lesson comes from, as
 * one lesson, ticked when done.
 */
function switchSection(style: string): HTMLElement | null {
  const lesson = courseProgress.switchFor(style);
  if (lesson === null) return null;
  const section = el("div", "course-switch");
  const head = el("div", "course-head");
  head.append(el("b", "", "What's different"), el("small", "", "One hand · about 2 minutes"));
  const done = courseProgress.of(style).done.includes(lesson.id);
  if (done) head.append(el("span", "course-check", "✓"));
  const list = el("ol", "course-lessons");
  const item = el("li");
  const go = button("", `course-lesson${done ? " done" : " next"}`, () => void startLesson(style, lesson.index, "practice", "switch"));
  go.append(el("span", "course-number", done ? "✓" : "›"), el("span", "", lessonName(style, lesson.id)));
  item.append(go);
  list.append(item);
  section.append(head, list);
  return section;
}

/**
 * The advanced course in Learn & practice: every topic, each opened on its
 * own and never locked, ticked when done. Before the beginner course is done
 * it only says that it is best after it.
 */
function advancedSection(style: string): HTMLElement {
  const lessons = courseProgress.advanced(style);
  const done = courseProgress.of(style).done;
  const section = el("div", "course-advanced");
  section.id = "course-advanced";
  const head = el("div", "course-head");
  head.append(el("b", "", "Advanced course"), el("small", "", `${lessons.length} topics · about 90 seconds each`));
  head.append(el("span", "course-check", `Advanced ${courseProgress.advancedDone(style)}/${lessons.length}`));
  section.append(head);
  if (!courseProgress.beginnerDone(style)) section.append(el("p", "course-note", "Best after the beginner course"));
  const list = el("ol", "course-lessons");
  lessons.forEach((id, index) => {
    const finished = done.includes(id);
    const item = el("li");
    const go = button("", `course-lesson${finished ? " done" : ""}`, () => void startLesson(style, index, "practice", "advanced"));
    go.append(el("span", "course-number", finished ? "✓" : String(index + 1)), el("span", "", lessonName(style, id)));
    item.append(go);
    list.append(item);
  });
  section.append(list);
  return section;
}

/* --------------------------------------------------------- the one-time offer */

/**
 * The first Play vs bots of a style with a course, no lesson done and no game
 * of it played: one offer, once per style. Returns whether it is shown.
 */
export function offerCourse(style: string, playedBefore: boolean): boolean {
  if (!courseProgress.has(style)) return false;
  const progress = courseProgress.of(style);
  if (progress.asked || progress.played || progress.done.length > 0 || playedBefore) return false;
  // A player who knows another style is offered what's different first, the whole course second.
  const switched = courseProgress.switchFor(style);
  const from = switched === null ? null : styleName(switched.from);
  $("#start-offer-q").textContent = from === null ? `New to ${styleName(style)}?` : `Know ${from} already?`;
  $("#start-offer-why").textContent =
    from === null ? "Six short lessons on the table teach it by doing, about 10 minutes." : "One hand on the table plays only what changes, about 2 minutes.";
  $("#start-offer-go").textContent = from === null ? "Take the 10-minute course" : "Show me what's different";
  $("#start-offer-course").hidden = from === null;
  $("#start-course-offer").dataset.style = style;
  $("#start-course-offer").dataset.switch = switched === null ? "" : String(switched.index);
  $("#start-course-offer").hidden = false;
  $<HTMLButtonElement>("#start-offer-go").focus({ preventScroll: true });
  return true;
}

/* --------------------------------------------------------- install */

export function installCourse(next: CourseHooks, { newGame }: { newGame: () => void }): void {
  hooks = next;
  setGuideLessons((style, id) => {
    const switched = id === null ? -1 : courseProgress.lessons(style, "switch").indexOf(id);
    if (switched >= 0) {
      void startLesson(style, switched, "guide", "switch");
      return;
    }
    const advanced = id === null ? -1 : courseProgress.advanced(style).indexOf(id);
    if (advanced >= 0) {
      void startLesson(style, advanced, "guide", "advanced");
      return;
    }
    const lessons = courseProgress.lessons(style);
    const index = id === null ? null : lessons.indexOf(id);
    void startLesson(style, index === -1 ? null : index, "guide");
  });
  // A first-game tip's "Learn this (90 s)": the advanced lesson, and back to the game after.
  setTipLessons((style, id) => {
    const index = courseProgress.advanced(style).indexOf(id);
    if (index >= 0) void startLesson(style, index, "game", "advanced");
  });
  $("#start-offer-skip").addEventListener("click", () => {
    const style = $("#start-course-offer").dataset.style ?? "western";
    courseProgress.markAsked(style);
    $("#start-course-offer").hidden = true;
    hideStart();
    newGame();
  });
  $("#start-offer-go").addEventListener("click", () => {
    const style = $("#start-course-offer").dataset.style ?? "western";
    const switched = $("#start-course-offer").dataset.switch ?? "";
    courseProgress.markAsked(style);
    $("#start-course-offer").hidden = true;
    if (switched === "") void startLesson(style, null, "start");
    else void startLesson(style, Number(switched), "start", "switch");
  });
  // Beside what's different, the whole beginner course stays one tap away.
  $("#start-offer-course").addEventListener("click", () => {
    const style = $("#start-course-offer").dataset.style ?? "western";
    courseProgress.markAsked(style);
    $("#start-course-offer").hidden = true;
    void startLesson(style, null, "start");
  });
  // Escape leaves the end card for where the lesson came from.
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $maybe("#lesson-end") !== null && $("#help-sheet").hidden) void leaveLesson();
  });
}
