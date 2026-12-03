/**
 * The course (`docs/LEARNING.md`): short lessons that teach by doing, on the
 * real table. A lesson is data (`course-western.ts`): a stacked deal
 * (`StackedDeal`, so it opens on chosen tiles) and a list of steps, each one
 * sentence the coach says, the one thing the player must do, and the rules it
 * stays within (`cite`, the rule numbers of the style's rules, as the guide
 * cites them: R-numbers of `rules/RULES.md` for Western, S- and H-numbers of
 * `rules/singapore/RULES.md` for Singapore).
 *
 * A lesson is played like any game: the same `apply`, `viewFor` and bots as
 * the table and the review boards (`scenarios.ts`). The course only keeps
 * which step the player is on and gates what may be sent:
 *
 *   next    the player taps the coach's Next; the table waits meanwhile
 *   show    a set to recognise (a pung, a chow, the winning tiles): its
 *           tiles go up together, ringed, while the coach names it, and any
 *           tap goes on (owner, 2026-12-03: the player taps only to make the
 *           move a step teaches, never to point a set out); the table waits
 *   act     the player makes this move (a throw, a call, a kong, a win...);
 *           until it is offered the bots play on, and a claim window the
 *           lesson has no use for is passed for the player (`skip`)
 *   play    the player plays freely until the hand ends (the guided hand)
 *
 * The bots play at Easy in every lesson. A style's course is only lesson
 * data: a style with no course has none (`courseFor`).
 */

// Registers the styles: this module runs the turn engine directly.
import "../core/styles/index.ts";
import type { Action, ActionType, ClaimKind } from "../core/kernel/game/actions.ts";
import { newGame } from "../core/kernel/game/deal.ts";
import type { StackedDeal } from "../core/kernel/game/stack.ts";
import type { Seat } from "../core/kernel/game/state.ts";
import { viewFor } from "../core/kernel/game/view.ts";
import type { StyleId } from "../core/kernel/style.ts";
import { SINGAPORE_COURSE } from "./course-singapore.ts";
import { WESTERN_COURSE } from "./course-western.ts";
import { ZERO_SCORES, type SeatChoice, type WebSession } from "./session.ts";

/** The moves a lesson may ask for. */
export type CourseMove = Extract<
  ActionType,
  "Discard" | "Claim" | "ConcealedKong" | "AddedKong" | "Pass" | "Win" | "DeclareFishing" | "GoulashExchange" | "BouquetChoice"
>;

/**
 * A style's courses: the beginner course in order, the advanced topics, each on
 * its own, and the switch lessons: one for a player who knows another style
 * (its `from`), playing only what changes.
 */
export type Track = "beginner" | "advanced" | "switch";
export const TRACKS: readonly Track[] = ["beginner", "advanced", "switch"];

export type Expect =
  | { readonly next: true }
  | {
      /** The tiles shown, raised and ringed together: every one of your tiles of these keys. */
      readonly show: readonly string[];
    }
  | { readonly act: CourseMove; readonly tile?: string; readonly kind?: ClaimKind }
  | { readonly play: true };

export interface LessonStep {
  /** One sentence, in our own words. */
  readonly say: string;
  readonly expect: Expect;
  /** The rules the sentence stays within: R-numbers (Western) or S- and H-numbers (Singapore). */
  readonly cite: readonly string[];
}

export interface Lesson {
  /** The lesson's id; its topic in `app/src/topics.ts` names it. */
  readonly id: string;
  readonly name: string;
  /** The seed the rest of the wall is shuffled from. */
  readonly seed: string;
  /** The deal: you sit at East and deal. */
  readonly stack: StackedDeal;
  /**
   * The others' throws the lesson needs, each seat's in order: while a seat
   * has one left it throws it and lets every call go by; after its last, the
   * Easy bot plays it. So a lesson plays the same way whatever the bots learn.
   */
  readonly throws?: Partial<Record<Seat, readonly string[]>>;
  /** A switch lesson's style the player already knows: the lesson plays what changes from it. */
  readonly from?: StyleId;
  /** The table the lesson is dealt at: a Goulash hand (the advanced course's Goulash lesson). */
  readonly options?: { readonly goulash?: boolean };
  readonly steps: readonly LessonStep[];
}

export interface StyleCourse {
  readonly style: StyleId;
  /** The beginner course, in order. */
  readonly lessons: readonly Lesson[];
  /** The advanced course: one lesson a topic, each opened on its own, none locked. */
  readonly advanced: readonly Lesson[];
  /** What's different: one lesson for each style a player may come from, each with its `from`. */
  readonly switch: readonly Lesson[];
}

const COURSES: Partial<Record<StyleId, StyleCourse>> = {
  western: WESTERN_COURSE,
  singapore: SINGAPORE_COURSE,
};

/** The style's course, or null when it has none yet. */
export function courseFor(style: string): StyleCourse | null {
  return Object.hasOwn(COURSES, style) ? (COURSES[style as StyleId] ?? null) : null;
}

/** A course's lessons: the beginner ones or the advanced ones. */
export function lessonsOf(course: StyleCourse, track: Track): readonly Lesson[] {
  return track === "advanced" ? course.advanced : track === "switch" ? course.switch : course.lessons;
}

/** You: every lesson is dealt to you at East, the dealer, so it opens on your move. */
export const COURSE_SEAT: Seat = "E";

/** Where a player is in a lesson. */
export interface CourseRun {
  readonly style: StyleId;
  readonly track: Track;
  readonly lesson: number;
  step: number;
}

/** What the table needs to coach the step in hand, sent with every answer about a lesson. */
export interface CourseStatus {
  readonly style: StyleId;
  /** Which course the lesson belongs to. */
  readonly track: Track;
  /** The lesson's place in its course (from 0) and how many there are. */
  readonly lesson: number;
  readonly lessons: number;
  readonly id: string;
  readonly name: string;
  /** The step in hand (from 0) and how many the lesson has. */
  readonly step: number;
  readonly steps: number;
  readonly say: string | null;
  readonly expect: Expect | null;
  readonly cite: readonly string[];
  /** The step can be done now: a Next or a set shown, or the move asked for is on offer. */
  readonly ready: boolean;
  /** A Pass the table sends for you: you have a choice the lesson has no use for. */
  readonly skip: Action | null;
  /** Every step is done. */
  readonly done: boolean;
}

/** The list a course screen shows. */
export interface CourseList {
  readonly style: StyleId;
  readonly lessons: readonly { readonly id: string; readonly name: string; readonly steps: number }[];
  readonly advanced: readonly { readonly id: string; readonly name: string; readonly steps: number }[];
  /** The switch lessons, each with the style it is for a player coming from. */
  readonly switch: readonly { readonly id: string; readonly name: string; readonly steps: number; readonly from: StyleId }[];
}

export function courseList(style: string): CourseList | null {
  const course = courseFor(style);
  if (course === null) return null;
  const listed = (lessons: readonly Lesson[]) => lessons.map((lesson) => ({ id: lesson.id, name: lesson.name, steps: lesson.steps.length }));
  return {
    style: course.style,
    lessons: listed(course.lessons),
    advanced: listed(course.advanced),
    switch: course.switch.map((lesson) => ({ id: lesson.id, name: lesson.name, steps: lesson.steps.length, from: lesson.from! })),
  };
}

/** Whether `action` is the move `expect` asks for. */
export function expectMatches(expect: Expect, action: Action): boolean {
  if ("play" in expect) return true;
  if (!("act" in expect)) return false;
  if (action.type === "Win" && expect.act === "Claim" && expect.kind === "mahjong") return true;
  if (action.type !== expect.act) return false;
  if (expect.kind !== undefined && (action.type !== "Claim" || action.kind !== expect.kind)) return false;
  if (expect.tile !== undefined) {
    const tile = action.type === "Discard" || action.type === "ConcealedKong" || action.type === "AddedKong" ? action.tile : null;
    if (action.type === "Claim" || action.type === "GoulashExchange") return action.tiles.includes(expect.tile);
    if (tile !== expect.tile) return false;
  }
  return true;
}

function lessonOf(run: CourseRun): Lesson {
  return lessonsOf(courseFor(run.style)!, run.track)[run.lesson]!;
}

/** Deal a lesson: the session has no id yet (the store numbers it on admission). */
export function lessonSession(style: StyleId, index: number, track: Track = "beginner"): Omit<WebSession, "id"> {
  const course = courseFor(style);
  const lesson = course === null ? undefined : lessonsOf(course, track)[index];
  if (lesson === undefined) throw new Error(`no lesson ${index} in the ${style} ${track} course`);
  const started = newGame(lesson.seed, { style, dealer: COURSE_SEAT, stack: lesson.stack, ...(lesson.options?.goulash === true ? { goulash: true } : {}) });
  return {
    seed: lesson.seed,
    firstDealer: COURSE_SEAT,
    seat: COURSE_SEAT,
    state: started.state,
    steps: [],
    humanSteps: [],
    events: [...started.events],
    handStart: { step: 0, eventIndex: started.events.length, state: started.state, scoresBefore: ZERO_SCORES },
  };
}

/**
 * The others' decisions in a lesson: a seat with a scripted throw left throws
 * it on its turn and passes every claim; otherwise the Easy bot decides.
 */
export function lessonChoice(run: CourseRun): SeatChoice {
  const script = lessonOf(run).throws ?? {};
  return (view, seat, session) => {
    const throws = script[seat] ?? [];
    const thrown = session.steps.filter((step) => step.type === "Discard" && step.seat === seat).length;
    const next = throws[thrown];
    if (next === undefined) return null;
    const legal = view.legalActions;
    const discard = legal.find((action) => action.type === "Discard" && action.tile === next);
    if (discard !== undefined) return discard;
    if (legal.some((action) => action.type === "Discard")) throw new Error(`lesson ${lessonOf(run).id}: ${seat} holds no ${next} to throw`);
    return legal.find((action) => action.type === "Pass" || action.type === "Draw") ?? null;
  };
}

/** The coaching for a session at this point of the lesson. */
export function courseStatus(run: CourseRun, session: WebSession): CourseStatus {
  const lesson = lessonOf(run);
  const step = lesson.steps[run.step];
  const legal = viewFor(session.state, session.seat).legalActions;
  const expect = step?.expect ?? null;
  const offered = expect !== null && "act" in expect && legal.some((action) => expectMatches(expect, action));
  const waiting = expect !== null && "act" in expect && !offered;
  const pass = legal.find((action) => action.type === "Pass");
  return {
    style: run.style,
    track: run.track,
    lesson: run.lesson,
    lessons: lessonsOf(courseFor(run.style)!, run.track).length,
    id: lesson.id,
    name: lesson.name,
    step: run.step,
    steps: lesson.steps.length,
    say: step?.say ?? null,
    expect,
    cite: step?.cite ?? [],
    ready: expect !== null && (!("act" in expect) || offered),
    skip: waiting && pass !== undefined ? pass : null,
    done: step === undefined,
  };
}

/**
 * The table waits on the player: a Next or a set shown is in hand, or the lesson
 * is over. A claim window already open still closes first (the others answer
 * your call), so the coach speaks over a settled table.
 */
export function courseHolds(run: CourseRun, session: WebSession): boolean {
  const step = lessonOf(run).steps[run.step];
  if (session.state.phase === "claim") return false;
  return step === undefined || "next" in step.expect || "show" in step.expect;
}

/**
 * Whether the player may send `action` now: the move the step asks for; any
 * move in a free hand; a draw (no decision); or a Pass while the move asked
 * for is not on offer.
 */
export function courseAllows(run: CourseRun, session: WebSession, action: Action): boolean {
  const step = lessonOf(run).steps[run.step];
  if (step === undefined || "next" in step.expect || "show" in step.expect) return false;
  if (action.type === "Draw" || expectMatches(step.expect, action)) return true;
  return action.type === "Pass" && courseStatus(run, session).skip !== null;
}

/** After a move: the step is done when the move was the one asked for, or when a free hand has ended. */
export function courseAfterMove(run: CourseRun, session: WebSession, action: Action | null): void {
  const step = lessonOf(run).steps[run.step];
  if (step === undefined) return;
  if ("act" in step.expect && action !== null && expectMatches(step.expect, action)) run.step += 1;
  else if ("play" in step.expect && session.state.phase === "finished") run.step += 1;
}

/** The player tapped Next, or tapped anywhere while a set is shown. */
export function courseNext(run: CourseRun): { readonly error: string } | null {
  const step = lessonOf(run).steps[run.step];
  if (step === undefined) return { error: "the lesson is over" };
  if ("next" in step.expect || "show" in step.expect) {
    run.step += 1;
    return null;
  }
  return { error: "this step asks for a move at the table" };
}
