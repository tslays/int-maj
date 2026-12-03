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
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { courseList } from "../../src/table/course.ts";
import { ADVANCED_LESSONS, COURSE_LESSONS, SWITCH_LESSONS, TOPICS } from "../../app/src/topics.ts";
import { BOOKS, RULE_SHEETS } from "../../app/src/books.ts";

const { createCourseProgress, COURSE_KEY, READY_FOR_MORE } = await import("../../app/src/course-progress.ts");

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
      assert.deepEqual(ADVANCED_LESSONS[style], table === null ? [] : table.advanced.map((lesson) => lesson.id), style);
      assert.deepEqual(SWITCH_LESSONS[style], table === null ? [] : table.switch.map((lesson) => ({ id: lesson.id, from: lesson.from })), style);
    }
  });

  it("give every switch lesson a topic and card of its own, for a player coming from another style", () => {
    for (const style of ["western", "singapore"] as const) {
      for (const lesson of SWITCH_LESSONS[style]) {
        assert.notEqual(lesson.from, style);
        const topic = TOPICS[style].topics.find((item) => item.lesson === lesson.id);
        assert.ok(topic !== undefined && topic.course === "switch" && topic.cards.length > 0, `${style} ${lesson.id}`);
      }
    }
    assert.deepEqual(SWITCH_LESSONS.singapore, [{ id: "from-western", from: "western" }]);
  });

  it("give every advanced topic its lesson, in the course's order", () => {
    for (const [style, count] of [["western", 8], ["singapore", 6]] as const) {
      const advanced = TOPICS[style].topics.filter((topic) => topic.course === "advanced");
      assert.deepEqual(
        advanced.map((topic) => topic.lesson),
        ADVANCED_LESSONS[style],
        style,
      );
      assert.equal(advanced.length, count, style);
    }
  });

  it("link each beginner topic to its lesson, and every lesson but the guided hand to a topic", () => {
    for (const style of ["western", "singapore"] as const) {
      for (const topic of TOPICS[style].topics.filter((item) => item.course === "beginner")) {
        assert.ok(topic.lesson !== null && COURSE_LESSONS[style].includes(topic.lesson), `${style} ${topic.id} has a lesson`);
      }
      const linked: readonly (string | null)[] = TOPICS[style].topics.map((topic) => topic.lesson);
      for (const lesson of COURSE_LESSONS[style].filter((id) => id !== "first-hand")) assert.ok(linked.includes(lesson), `${style} ${lesson}`);
    }
  });
});

describe("course progress", () => {
  it("starts fresh, keeps lessons done per style and resumes at the next", () => {
    const store = memory();
    const progress = createCourseProgress({ storage: store });
    assert.deepEqual(progress.of("western"), { done: [], at: 0, asked: false, played: false, hands: 0 });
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

  it("keeps advanced lessons apart, never moving where the beginner course resumes", () => {
    const progress = createCourseProgress({ storage: memory() });
    progress.finish("western", 1);
    progress.finish("western", 2, "advanced");
    progress.finish("western", 7, "advanced");
    assert.deepEqual(progress.of("western").done, ["aim", "scoring", "reading"]);
    assert.equal(progress.of("western").at, 2);
    assert.equal(progress.advancedDone("western"), 2);
    assert.equal(progress.beginnerDone("western"), false);
    assert.equal(progress.advancedDone("singapore"), 0);
    progress.finish("singapore", 3, "advanced");
    assert.deepEqual(progress.of("singapore").done, ["pay-all"]);
    assert.equal(progress.of("singapore").at, 0);
  });

  it("suggests the advanced course after a few hands, until every advanced lesson is done", () => {
    const progress = createCourseProgress({ storage: memory() });
    for (let hand = 1; hand < READY_FOR_MORE; hand++) progress.countHand("western");
    assert.equal(progress.readyForMore("western"), false);
    progress.countHand("western");
    assert.equal(progress.readyForMore("western"), true);
    for (let lesson = 0; lesson < 8; lesson++) progress.finish("western", lesson, "advanced");
    assert.equal(progress.readyForMore("western"), false);
    // Each style counts its own hands.
    assert.equal(progress.readyForMore("singapore"), false);
    for (let hand = 0; hand < READY_FOR_MORE; hand++) progress.countHand("singapore");
    assert.equal(progress.readyForMore("singapore"), true);
    for (let lesson = 0; lesson < 6; lesson++) progress.finish("singapore", lesson, "advanced");
    assert.equal(progress.readyForMore("singapore"), false);
  });

  it("offers what's different once another style is played or learnt, kept apart from both checklists", () => {
    const progress = createCourseProgress({ storage: memory() });
    assert.equal(progress.switchFor("singapore"), null);
    progress.markPlayed("western");
    assert.deepEqual(progress.switchFor("singapore"), { id: "from-western", from: "western", index: 0 });
    // Learning counts as knowing too: a Western lesson done, no game played.
    const learnt = createCourseProgress({ storage: memory() });
    learnt.finish("western", 0);
    assert.equal(learnt.switchFor("singapore")?.id, "from-western");
    // Western has none yet; a style never offers itself.
    progress.markPlayed("singapore");
    assert.equal(progress.switchFor("western"), null);
    progress.finish("singapore", 0, "switch");
    assert.deepEqual(progress.of("singapore").done, ["from-western"]);
    assert.equal(progress.of("singapore").at, 0);
    assert.equal(progress.beginnerDone("singapore"), false);
    assert.equal(progress.advancedDone("singapore"), 0);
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
    assert.deepEqual(odd.of("western"), { done: ["aim"], at: 0, asked: false, played: false, hands: 0 });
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
    assert.equal(progress.has("singapore"), true);
    assert.equal(progress.hasAdvanced("singapore"), true);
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

  it("leads the card's line with the course until it is done, and with the advanced course after a few hands", () => {
    const start = app("src/start-styles.ts");
    assert.match(start, /!courseProgress\.beginnerDone\(entry\.id\)\s*\? "New\? A 10-minute course, then drills"/);
    assert.match(start, /courseProgress\.readyForMore\(entry\.id\)\s*\? "Ready for more\? Advanced course"/);
    assert.match(app("src/result.ts"), /if \(onTable\(\)\.course === undefined\) courseProgress\.countHand\(/);
  });

  it("lists the advanced course in Learn & practice, never locked, with a light checklist", () => {
    assert.match(course, /"Best after the beginner course"/);
    assert.match(course, /`Advanced \$\{courseProgress\.advancedDone\(style\)\}\/\$\{lessons\.length\}`/);
    assert.match(course, /all \? "Beginner ✓"/);
    // Every advanced lesson opens: nothing is disabled or locked.
    const section = course.slice(course.indexOf("function advancedSection"), course.indexOf("/* --------------------------------------------------------- the one-time offer"));
    assert.doesNotMatch(section, /disabled|\.locked|lock\(/);
  });

  it("offers the advanced course from the beginner course's last card, and its lessons from the first-game tips", () => {
    assert.match(course, /button\("Advanced course", /);
    const tips = app("src/tips.ts");
    assert.match(tips, /"Learn this \(90 s\)"/);
    assert.match(tips, /\{ lesson: "fishing" \}/);
    assert.match(tips, /lesson: "goulash"/);
    assert.match(app("src/result.ts"), /\{ lesson: "special" \}/);
    // Singapore: the first instant payment (a kong, or a bite or set), the end of the wall and the first result.
    assert.match(tips, /lesson: kong \? "kongs" : "bites"/);
    assert.match(tips, /lesson: "dead-wall"/);
    assert.match(app("src/result.ts"), /lesson: "tai"/);
    // A tip shows only while tips are on, so "No more tips" also stops the link.
    assert.match(tips, /if \(!tipPending\(id\)\) return false;/);
  });

  it("locks the hand unless the step asks for a move made with it, and keeps hints off it (owner, 2026-12-03)", () => {
    const input = app("src/input.ts");
    // A tap on the locked hand nudges before anything lifts; hover lifts nothing.
    assert.ok(input.indexOf("if (entry !== null && locked())") < input.indexOf("void board.lift(entry, true);"));
    assert.match(input, /pondZoomed\(\) \|\| locked\(\)\) return;/);
    assert.match(app("src/keys.ts"), /if \(lessonLocked\(\) && button === null/);
    assert.match(course, /if \("next" in expect \|\| "show" in expect\) return true;/);
    assert.match(course, /"Tap Next to go on\."/);
    assert.match(main, /const quiet = courseQuietsHints\(\);/);
    assert.match(main, /locked: courseHandLocked, lockedTap: courseLockedTap/);
  });

  it("keeps the end card to Back and Next lesson: no drill or card links on it", () => {
    const end = course.slice(course.indexOf("function showLessonEnd"), course.indexOf("function revealAdvanced"));
    assert.doesNotMatch(end, /openPractice\(|openGuide\(/);
  });

  it("offers the course once, before a first game of the style", () => {
    assert.match(html, /id="start-offer-go"[^>]*>Take the 10-minute course</);
    assert.match(html, /id="start-offer-skip"[^>]*>I know how to play</);
    // A player who knows another style: what's different first, the whole course beside it.
    assert.match(html, /id="start-offer-course"[^>]*hidden>The 10-minute course</);
    assert.match(course, /`Know \$\{from\} already\?`/);
    assert.match(course, /"Show me what's different"/);
    assert.match(course, /startLesson\(style, Number\(switched\), "start", "switch"\)/);
    assert.match(course, /if \(progress\.asked \|\| progress\.played \|\| progress\.done\.length > 0 \|\| playedBefore\) return false;/);
    assert.match(main, /courseProgress\.markPlayed\(/);
  });

  it("ends the course, and what's different, with the first game on Easy", () => {
    assert.match(course, /"Play your first game"/);
    assert.match(course, /switched \? "You know what's different"/);
    // What's different sits above the beginner course in Learn & practice, and has its review board.
    assert.ok(course.indexOf("switchSection(style);") < course.indexOf('"Beginner course"'));
    assert.match(main, /reviewCourse\.endsWith\("-switch"\)/);
    assert.match(main, /#start-level \[data-level="easy"\]/);
  });

  it("gates your moves to the step in hand, and takes any tap while a set is shown", () => {
    assert.match(main, /if \(!courseAllows\(action\)\) return;/);
    assert.match(main, /installInput\(\{ act, allow: courseAllows, tap: courseTileTap, showing: courseShowing, tapAny: courseTapAny, locked: courseHandLocked, lockedTap: courseLockedTap \}\)/);
    // Owner, 2026-12-03: a set to recognise is shown; a tap on the table, a tile or the keys goes on and does nothing else.
    const input = app("src/input.ts");
    assert.match(input, /if \(showing\(\)\) \{\s*tapAny\(\);\s*return;\s*\}/);
    assert.match(input, /if \(showing\(\)\) return;/);
    assert.match(app("src/keys.ts"), /if \(lessonShowing\(\)\) \{/);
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
    // No covers, quotations or shop links: the only link is Singapore's rule sheet.
    assert.doesNotMatch(app("src/books.ts"), /https?:|<img/);
    assert.equal(app("src/books.ts").match(/href/g)?.length, 1);
  });

  it("sends Singapore deeper to the club rule sheet, the versioned PDF the landing page publishes", () => {
    assert.equal(BOOKS.singapore, undefined);
    assert.equal(RULE_SHEETS.singapore!.url, "https://www.mah-jong.workers.dev/singapore-rules");
    const pdfs = readdirSync(new URL("../../site/booklet/", import.meta.url)).filter((name) => name.endsWith(".pdf"));
    assert.ok(pdfs.length > 0 && pdfs.every((name) => /-v\d+\.\d+\.pdf$/.test(name)), pdfs.join(", "));
    // Its hidden metadata is stripped: no producer, creator, dates or XMP.
    for (const name of pdfs) {
      const bytes = readFileSync(new URL(`../../site/booklet/${name}`, import.meta.url)).toString("latin1");
      for (const key of ["/Producer", "/Creator", "/CreationDate", "/ModDate", "<x:xmpmeta"]) assert.ok(!bytes.includes(key), `${name}: ${key}`);
    }
  });

  it("opens a lesson as a review board", () => {
    assert.match(main, /query\.get\("course"\)/);
    assert.match(main, /reviewCourse\.endsWith\("-advanced"\)/);
    assert.match(app("src/stats.ts"), /!query\.has\("course"\)/);
  });

  it("counts course starts, finishes and where players stop", () => {
    for (const step of ["start", "finish", "stop", "complete"]) assert.match(course, new RegExp(`statsCourse\\("${step}"`));
  });
});
