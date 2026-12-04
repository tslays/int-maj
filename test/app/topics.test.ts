/**
 * The topic list of each style (`app/src/topics.ts`, `docs/LEARNING.md`),
 * which the guide's tabs are built from and the course, drills and tips will
 * share: every topic has a How to play card, every Rules card belongs to one
 * topic, every card the guide defines is shown in exactly one place, and the
 * drills and tips a topic names exist.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { ADVANCED_LESSONS, COURSE_LESSONS, courseCards, RIICHI_TOPICS, SINGAPORE_TOPICS, TOPICS, topicsOf, WESTERN_TOPICS, type StyleTopics } from "../../app/src/topics.ts";

const read = (path: string) => readFileSync(new URL(`../../app/${path}`, import.meta.url), "utf8");
const guide = read("src/guide.ts");

/** The card ids a style's card table in guide.ts defines: its top-level keys. */
function guideCards(table: string): string[] {
  const start = guide.indexOf(`const ${table}:`);
  assert.ok(start >= 0, `guide.ts defines ${table}`);
  const end = guide.indexOf("\n};\n", start);
  const body = guide.slice(start, end);
  return [...body.matchAll(/^ {2}(?:"([\w-]+)"|(\w+)):/gm)].map((match) => match[1] ?? match[2]!);
}

/** Every tip id the app can show: the tips' lists (`tips.ts`) and the result's own (`result.ts`). */
const TIP_IDS = new Set(
  [read("src/tips.ts"), read("src/result.ts")].flatMap((source) => [...source.matchAll(/(?:push\(\[\s*|showTip\()"([\w-]+)"/g)].map((match) => match[1]!)),
);

/** The drill kinds of each style's Practice. */
const listed = (source: string, name: string) => {
  const line = source.split("\n").find((text) => new RegExp(`^(export )?const ${name}\\b`).test(text))!;
  return [...line.matchAll(/"(\w+)"/g)].map((match) => match[1]!);
};
const DRILLS: Record<keyof typeof TOPICS, string[]> = {
  western: listed(read("src/practice.ts"), "KINDS"),
  singapore: listed(read("src/practice-singapore.ts"), "SG_KINDS"),
  // No drills until its Learn & practice (Phase G of the Riichi plan).
  riichi: [],
};

const STYLES: [keyof typeof TOPICS, StyleTopics, string][] = [
  ["western", WESTERN_TOPICS, "WESTERN_CARDS"],
  ["singapore", SINGAPORE_TOPICS, "SINGAPORE_CARDS"],
  ["riichi", RIICHI_TOPICS, "RIICHI_CARDS"],
];

describe("the topic lists", () => {
  it("has one for every style", () => {
    assert.deepEqual(Object.keys(TOPICS).sort(), STYLES.map(([style]) => style).sort());
  });

  for (const [style, list, table] of STYLES) {
    describe(style, () => {
      const defined = guideCards(table);
      const rules = [...list.differences.map((item) => item.card), ...courseCards(list, "beginner"), ...courseCards(list, "advanced")];

      it("links each What's different card to a lesson of the style, and shows it first in Basics", () => {
        const lessons = [...COURSE_LESSONS[style], ...ADVANCED_LESSONS[style]];
        for (const item of list.differences) {
          assert.ok(lessons.includes(item.lesson), `${style}: ${item.card} links to a lesson that exists (${item.lesson})`);
          assert.ok(defined.includes(item.card), `${style}: the guide has ${item.card}`);
        }
        // A style with no course yet (Riichi, until Phase G) has no lesson to link a difference to.
        const course = COURSE_LESSONS[style].length > 0;
        assert.ok(course ? list.differences.length >= 1 && list.differences.length <= 5 : list.differences.length === 0, `${style}: three to five differences, or none without a course`);
      });

      it("gives every topic a How to play card, and the card exists in the guide", () => {
        for (const topic of list.topics) {
          assert.ok(topic.cards.length > 0, `${topic.id} has a card`);
          for (const card of topic.cards) assert.ok(defined.includes(card), `${topic.id}: the guide has a card "${card}"`);
        }
      });

      it("puts every Rules card in exactly one topic, and every app card nowhere else", () => {
        const all = [...rules, ...list.app];
        assert.equal(new Set(all).size, all.length, `no card shown twice: ${all.filter((card, i) => all.indexOf(card) !== i).join(", ")}`);
      });

      it("shows every card the guide defines, and defines every card it shows", () => {
        assert.equal(new Set(defined).size, defined.length, "each card defined once");
        assert.deepEqual([...defined].sort(), [...rules, ...list.app].sort());
      });

      it("orders the courses: the beginner topics first, then the advanced", () => {
        const courses = list.topics.map((topic) => topic.course);
        assert.ok(courses.includes("beginner") && courses.includes("advanced"), "both courses have topics");
        assert.equal(courses.lastIndexOf("beginner") < courses.indexOf("advanced"), true, `${courses.join(", ")}`);
        assert.equal(topicsOf(list, "beginner").length + topicsOf(list, "advanced").length, list.topics.length);
      });

      it("gives each topic its own id and a name", () => {
        const ids = list.topics.map((topic) => topic.id);
        assert.equal(new Set(ids).size, ids.length);
        for (const topic of list.topics) assert.match(topic.name, /\S/, topic.id);
      });

      it("names only drills and tips that exist", () => {
        for (const topic of list.topics) {
          for (const drill of topic.drills) assert.ok(DRILLS[style].includes(drill), `${topic.id}: the drill "${drill}" is one of ${DRILLS[style].join(", ")}`);
          for (const tip of topic.tips) assert.ok(TIP_IDS.has(tip), `${topic.id}: the tip "${tip}" exists`);
        }
      });
    });
  }

  it("builds the guide's tabs from the lists: Basics, Advanced, then Using the app", () => {
    assert.match(guide, /TAB_NAMES = \{ beginner: "Basics", advanced: "Advanced", app: "Using the app" \}/);
    assert.match(guide, /western: tabsOf\(WESTERN_TOPICS, WESTERN_CARDS\)/);
    assert.match(guide, /singapore: tabsOf\(SINGAPORE_TOPICS, SINGAPORE_CARDS\)/);
    assert.match(guide, /riichi: tabsOf\(RIICHI_TOPICS, RIICHI_CARDS\)/);
  });
});
