/**
 * The course in the app (`app/src/course.ts`, `course-progress.ts`,
 * `docs/LEARNING.md`): its lessons match the table's course, progress is kept
 * per style on the device and survives bad storage, and the hooks are in
 * place: Learn & practice leads with the course, the one-time offer before a
 * first game, the end card's first game on Easy, How to play's way in and
 * Try it, tips marked seen, the books to go deeper with, the review board and
 * the statistics.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { courseList } from "../../src/table/course.ts";
import { COURSE_LESSONS, TOPICS, WESTERN_TOPICS } from "../../app/src/topics.ts";
import { BOOKS } from "../../app/src/books.ts";

const { createCourseProgress, COURSE_KEY } = await import("../../app/src/course-progress.ts");

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const app = (path: string) => read(`app/${path}`);

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("the course's lessons", () => {
  it("are the lessons the table plays, in the same order, for every style", () => {
    for (const style of Object.keys(COURSE_LESSONS) as (keyof typeof COURSE_LESSONS)[]) {
      const table = courseList(style);
      assert.deepEqual(COURSE_LESSONS[style], table === null ? [] : table.lessons.map((lesson) => lesson.id), style);
    }
  });

  it("link each beginner topic to its lesson, and every lesson but the guided hand to a topic", () => {
    for (const topic of WESTERN_TOPICS.topics.filter((item) => item.course === "beginner")) {
      assert.ok(topic.lesson !== null && COURSE_LESSONS.western.includes(topic.lesson), `${topic.id} has a lesson`);
    }
    const linked: readonly (string | null)[] = WESTERN_TOPICS.topics.map((topic) => topic.lesson);
    for (const lesson of COURSE_LESSONS.western.filter((id) => id !== "first-hand")) assert.ok(linked.includes(lesson), lesson);
    // Singapore's course is lesson data still to come: none of its topics points at one yet.
    for (const topic of TOPICS.singapore.topics) assert.equal(topic.lesson, null);
  });
});

describe("course progress", () => {
  it("starts fresh, keeps lessons done per style and resumes at the next", () => {
    const store = memory();
    const progress = createCourseProgress({ storage: store });
    assert.deepEqual(progress.of("western"), { done: [], at: 0, asked: false, played: false });
    progress.finish("western", 0);
    progress.finish("western", 1);
    assert.deepEqual(progress.of("western").done, ["tiles", "aim"]);
    assert.equal(progress.of("western").at, 2);
    assert.equal(progress.beginnerDone("western"), false);
    for (let lesson = 2; lesson < 6; lesson++) progress.finish("western", lesson);
    assert.equal(progress.beginnerDone("western"), true);
    // Another style keeps its own.
    assert.equal(progress.of("singapore").done.length, 0);
    assert.equal(createCourseProgress({ storage: store }).beginnerDone("western"), true);
  });

  it("remembers the offer answered and a game played", () => {
    const progress = createCourseProgress({ storage: memory() });
    progress.markAsked("western");
    progress.markPlayed("western");
    assert.deepEqual([progress.of("western").asked, progress.of("western").played], [true, true]);
  });

  it("reads garbled or refused storage as a fresh start", () => {
    assert.deepEqual(createCourseProgress({ storage: memory({ [COURSE_KEY]: "{oops" }) }).of("western").done, []);
    const odd = createCourseProgress({ storage: memory({ [COURSE_KEY]: JSON.stringify({ western: { done: ["nope", "aim"], at: 99 } }) }) });
    assert.deepEqual(odd.of("western"), { done: ["aim"], at: 0, asked: false, played: false });
    const refusing = {
      getItem: () => {
        throw new Error("no");
      },
      setItem: () => {
        throw new Error("no");
      },
    };
    const progress = createCourseProgress({ storage: refusing });
    assert.doesNotThrow(() => progress.finish("western", 0));
    assert.equal(progress.has("western"), true);
    assert.equal(progress.has("singapore"), false);
  });
});

describe("the course's hooks", () => {
  const html = app("index.html");
  const main = app("src/main.ts");
  const course = app("src/course.ts");

  it("renames Practice to Learn & practice, with the course first inside it", () => {
    assert.match(html, /<b>Learn &amp; practice<\/b>/);
    assert.match(html, /id="practice-title">Learn &amp; practice</);
    const practice = html.slice(html.indexOf('id="practice"'));
    assert.ok(practice.indexOf('id="practice-course"') < practice.indexOf('id="practice-prompt"'), "the course comes before the drill's question");
  });

  it("leads the card's line with the course until it is done", () => {
    assert.match(app("src/start-styles.ts"), /!courseProgress\.beginnerDone\(entry\.id\)\s*\? "New\? A 10-minute course, then drills"/);
  });

  it("offers the course once, before a first game of the style", () => {
    assert.match(html, /id="start-offer-go"[^>]*>Take the 10-minute course</);
    assert.match(html, /id="start-offer-skip"[^>]*>I know how to play</);
    assert.match(course, /if \(progress\.asked \|\| progress\.played \|\| progress\.done\.length > 0 \|\| playedBefore\) return false;/);
    assert.match(main, /courseProgress\.markPlayed\(/);
  });

  it("ends the course with the first game on Easy", () => {
    assert.match(course, /"Play your first game"/);
    assert.match(main, /#start-level \[data-level="easy"\]/);
  });

  it("gates your moves, and lifts, to the step in hand", () => {
    assert.match(main, /if \(!courseAllows\(action\)\) return;/);
    assert.match(main, /installInput\(\{ act, allow: courseAllows, tap: courseTileTap \}\)/);
    assert.match(main, /const coached = await coachTurn\(\);/);
  });

  it("marks a finished lesson's tips as seen", () => {
    assert.match(course, /markTipsSeen\(topic\.tips\)/);
  });

  it("gives How to play a way into the course and Try it on a card with a lesson", () => {
    const guide = app("src/guide.ts");
    assert.match(guide, /"Take the course"/);
    assert.match(guide, /"Try it \(90 s\)"/);
  });

  it("names the two books by full title, authors and ISBN, as plain text", () => {
    const books = BOOKS.western!;
    assert.deepEqual(
      books.map((book) => book.title),
      ["The Game of Mah Jong Illustrated", "The Mah Jong Player's Companion"],
    );
    for (const book of books) {
      assert.match(book.isbn, /^978-0-8641-\d{4}-\d$/);
      assert.match(book.authors, /Thompson .* Maloney/);
    }
    assert.doesNotMatch(app("src/books.ts"), /https?:|<img|href/);
  });

  it("opens a lesson as a review board", () => {
    assert.match(main, /query\.get\("course"\)/);
    assert.match(app("src/stats.ts"), /!query\.has\("course"\)/);
  });

  it("counts course starts, finishes and where players stop", () => {
    for (const step of ["start", "finish", "stop", "complete"]) assert.match(course, new RegExp(`statsCourse\\("${step}"`));
  });
});
