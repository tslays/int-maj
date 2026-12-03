/**
 * The course as this device remembers it, per style: the lessons finished
 * (beginner and advanced), the beginner lesson to resume at, whether the
 * one-time offer has been answered, whether a game of the style has been
 * played and how many of its hands have been played to a result
 * (`docs/LEARNING.md`).
 *
 * Kept in device storage under one key; anything unreadable reads as a fresh
 * start, and a refused write only means it is asked again. No DOM: the start
 * screen, Learn & practice and the coach (`course.ts`) all read it.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";
import { ADVANCED_LESSONS, COURSE_LESSONS, SWITCH_LESSONS } from "./topics.ts";

export const COURSE_KEY = "int-maj.course";

export type Track = "beginner" | "advanced" | "switch";

/** Hands of a style played to a result before Learn & practice suggests the advanced course. */
export const READY_FOR_MORE = 3;

export interface StyleProgress {
  /** The lessons finished, by id, of either course. */
  readonly done: readonly string[];
  /** The lesson to resume at (from 0): the one after the last started or skipped. */
  readonly at: number;
  /** The one-time offer on Play vs bots was answered. */
  readonly asked: boolean;
  /** A game of the style was started on this device. */
  readonly played: boolean;
  /** Hands of the style played to a result on this device (lessons not counted). */
  readonly hands: number;
}

const FRESH: StyleProgress = { done: [], at: 0, asked: false, played: false, hands: 0 };

function lessonsOf(style: string, track: Track = "beginner"): readonly string[] {
  if (track === "switch") return switchesOf(style).map((lesson) => lesson.id);
  const list = track === "advanced" ? ADVANCED_LESSONS : COURSE_LESSONS;
  return Object.hasOwn(list, style) ? list[style as keyof typeof list] : [];
}

/** The style's switch lessons, each with the style it is for a player coming from. */
function switchesOf(style: string): readonly { readonly id: string; readonly from: string }[] {
  return Object.hasOwn(SWITCH_LESSONS, style) ? SWITCH_LESSONS[style as keyof typeof SWITCH_LESSONS] : [];
}

export function createCourseProgress({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(COURSE_KEY, storage);
  const read = (): Record<string, StyleProgress> => {
    try {
      const value = JSON.parse(stored.read() ?? "{}");
      return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  };
  // A refused write: the course starts afresh next time.
  const write = (all: Record<string, StyleProgress>) => stored.write(JSON.stringify(all));
  const of = (style: string): StyleProgress => {
    const saved = read()[style];
    if (saved === undefined || typeof saved !== "object") return FRESH;
    const lessons = lessonsOf(style);
    const known = [...lessons, ...lessonsOf(style, "advanced"), ...lessonsOf(style, "switch")];
    return {
      done: Array.isArray(saved.done) ? saved.done.filter((id) => known.includes(id)) : [],
      at: Number.isInteger(saved.at) && saved.at >= 0 && saved.at < Math.max(1, lessons.length) ? saved.at : 0,
      asked: saved.asked === true,
      played: saved.played === true,
      hands: Number.isInteger(saved.hands) && saved.hands > 0 ? saved.hands : 0,
    };
  };
  const change = (style: string, edit: (progress: StyleProgress) => StyleProgress) => {
    const all = read();
    all[style] = edit(of(style));
    write(all);
  };

  return {
    of,
    /** The style has a course. */
    has: (style: string) => lessonsOf(style).length > 0,
    /** The style has an advanced course. */
    hasAdvanced: (style: string) => lessonsOf(style, "advanced").length > 0,
    lessons: lessonsOf,
    /** The style's advanced lessons, by id, in order. */
    advanced: (style: string) => lessonsOf(style, "advanced"),
    /**
     * The switch lesson for a player who knows another style, with its place in
     * the switch track: the first whose `from` style this device has played or
     * learnt (a game started, or a lesson of it done); null when there is none.
     */
    switchFor(style: string): { readonly id: string; readonly from: string; readonly index: number } | null {
      const index = switchesOf(style).findIndex((lesson) => {
        const known = of(lesson.from);
        return known.played || known.done.length > 0;
      });
      return index < 0 ? null : { ...switchesOf(style)[index]!, index };
    },
    /** Every lesson of the style's beginner course is done. */
    beginnerDone: (style: string) => {
      const lessons = lessonsOf(style);
      return lessons.length > 0 && lessons.every((id) => of(style).done.includes(id));
    },
    /** How many of the style's advanced lessons are done. */
    advancedDone: (style: string) => lessonsOf(style, "advanced").filter((id) => of(style).done.includes(id)).length,
    /**
     * Learn & practice suggests the advanced course: a few hands of the style
     * played to a result, and some advanced lesson still to do.
     */
    readyForMore: (style: string) => {
      const advanced = lessonsOf(style, "advanced");
      return advanced.length > 0 && of(style).hands >= READY_FOR_MORE && advanced.some((id) => !of(style).done.includes(id));
    },
    /** A lesson finished: kept, and (beginner) the next one is where to resume. */
    finish(style: string, lesson: number, track: Track = "beginner") {
      const lessons = lessonsOf(style, track);
      const id = lessons[lesson];
      if (id === undefined) return;
      change(style, (progress) => ({
        ...progress,
        done: progress.done.includes(id) ? progress.done : [...progress.done, id],
        at: track === "beginner" && lesson + 1 < lessons.length ? lesson + 1 : progress.at,
      }));
    },
    /** A hand of the style played to a result (not a lesson's). */
    countHand(style: string) {
      change(style, (progress) => ({ ...progress, hands: progress.hands + 1 }));
    },
    /** Resume at this lesson (one started, or the next after a skip). */
    resumeAt(style: string, lesson: number) {
      if (lesson < 0 || lesson >= lessonsOf(style).length) return;
      change(style, (progress) => ({ ...progress, at: lesson }));
    },
    markAsked(style: string) {
      change(style, (progress) => ({ ...progress, asked: true }));
    },
    markPlayed(style: string) {
      if (of(style).played) return;
      change(style, (progress) => ({ ...progress, played: true }));
    },
  };
}

export const courseProgress = createCourseProgress();
