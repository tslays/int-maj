/**
 * The course as this device remembers it, per style: the lessons finished,
 * the lesson to resume at, whether the one-time offer has been answered and
 * whether a game of the style has been played (`docs/LEARNING.md`).
 *
 * Kept in device storage under one key; anything unreadable reads as a fresh
 * start, and a refused write only means it is asked again. No DOM: the start
 * screen, Learn & practice and the coach (`course.ts`) all read it.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";
import { COURSE_LESSONS } from "./topics.ts";

export const COURSE_KEY = "int-maj.course";

export interface StyleProgress {
  /** The lessons finished, by id. */
  readonly done: readonly string[];
  /** The lesson to resume at (from 0): the one after the last started or skipped. */
  readonly at: number;
  /** The one-time offer on Play vs bots was answered. */
  readonly asked: boolean;
  /** A game of the style was started on this device. */
  readonly played: boolean;
}

const FRESH: StyleProgress = { done: [], at: 0, asked: false, played: false };

function lessonsOf(style: string): readonly string[] {
  return Object.hasOwn(COURSE_LESSONS, style) ? COURSE_LESSONS[style as keyof typeof COURSE_LESSONS] : [];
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
    return {
      done: Array.isArray(saved.done) ? saved.done.filter((id) => lessons.includes(id)) : [],
      at: Number.isInteger(saved.at) && saved.at >= 0 && saved.at < Math.max(1, lessons.length) ? saved.at : 0,
      asked: saved.asked === true,
      played: saved.played === true,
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
    lessons: lessonsOf,
    /** Every lesson of the style's beginner course is done. */
    beginnerDone: (style: string) => {
      const lessons = lessonsOf(style);
      return lessons.length > 0 && lessons.every((id) => of(style).done.includes(id));
    },
    /** A lesson finished: kept, and the next one is where to resume. */
    finish(style: string, lesson: number) {
      const lessons = lessonsOf(style);
      const id = lessons[lesson];
      if (id === undefined) return;
      change(style, (progress) => ({
        ...progress,
        done: progress.done.includes(id) ? progress.done : [...progress.done, id],
        at: lesson + 1 < lessons.length ? lesson + 1 : progress.at,
      }));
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
