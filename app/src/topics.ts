/**
 * The topic list of each style: the one list the learning journey shares
 * (`docs/LEARNING.md`). A topic is one thing a player learns, such as the aim,
 * the calls or fishing. It belongs to a course (beginner or advanced) and names:
 *
 *   cards    its How to play cards, by id, in the order the guide shows them
 *   drills   the Practice drills that train it (`practice.ts` kinds)
 *   tips     the first-game tips that touch it (`tips.ts`, `result.ts` ids)
 *   lesson   its lesson in the course (`src/table/course-*.ts`), or null
 *
 * The guide (`guide.ts`) builds its Rules tabs from this list: the beginner
 * topics' cards first, then the advanced ones, each in the order given here.
 * Every other card is listed once in `app` and goes in the Using the app tab.
 * The card ids are typed from this list, so the guide does not compile with a
 * card missing or a card no tab shows; `test/app/topics.test.ts` checks the
 * rest (each card in one place only, the drills and tips exist).
 *
 * Each style's course lists its lessons in order (`COURSE_LESSONS`, and the
 * advanced ones in `ADVANCED_LESSONS`); a lesson with no topic of its own (the
 * guided first hand) practises the beginner topics. `test/app/topics.test.ts` checks the list against the course the
 * table plays.
 *
 * Pure data, no DOM: the course and the tests read it as it is.
 */

import type { GameStyleEntry } from "./game-style.ts";

export type Course = "beginner" | "advanced";

export interface Topic<Card extends string = string> {
  readonly id: string;
  readonly course: Course;
  /** The topic's name, as a course list will show it. */
  readonly name: string;
  readonly cards: readonly Card[];
  readonly drills: readonly string[];
  readonly tips: readonly string[];
  readonly lesson: string | null;
}

/**
 * One difference a player who knows another style should notice (`docs/LEARNING.md`,
 * "What's different"): a How to play card, first in Basics, whose Try it opens the
 * existing lesson that teaches it. No lesson of its own, so each style adds cards and
 * links only.
 */
export interface Difference<Card extends string = string> {
  readonly card: Card;
  /** The lesson that teaches it: a beginner or advanced lesson of the style. */
  readonly lesson: string;
}

export interface StyleTopics<Card extends string = string> {
  readonly topics: readonly Topic<Card>[];
  /** What's different in this style, first in Basics. */
  readonly differences: readonly Difference<Card>[];
  /** The Using the app cards, in order: helpers, menu, settings, saving, phone, report, tips. */
  readonly app: readonly Card[];
}

/* --------------------------------------------------------- Western */

export const WESTERN_TOPICS = {
  differences: [
    { card: "differ-scoring", lesson: "scoring" },
    { card: "differ-payments", lesson: "payments" },
    { card: "differ-fishing", lesson: "fishing" },
  ],
  topics: [
    { id: "tiles", course: "beginner", name: "The tiles", cards: ["tiles"], drills: [], tips: [], lesson: "tiles" },
    { id: "aim", course: "beginner", name: "The aim", cards: ["aim", "sets"], drills: ["name", "aim"], tips: [], lesson: "aim" },
    { id: "turn", course: "beginner", name: "A turn", cards: ["table", "turn", "throw", "reshuffle"], drills: [], tips: ["throw", "reshuffle"], lesson: "turn" },
    { id: "calls", course: "beginner", name: "Calls", cards: ["take", "let-go", "kong"], drills: [], tips: ["claim", "kong"], lesson: "calls" },
    { id: "winning", course: "beginner", name: "Winning", cards: ["mahjong", "deal"], drills: ["wait"], tips: ["win", "result"], lesson: "winning" },
    { id: "fishing", course: "advanced", name: "Fishing", cards: ["fishing"], drills: ["wait"], tips: ["fishing"], lesson: "fishing" },
    { id: "special", course: "advanced", name: "Special hands", cards: ["special"], drills: ["name"], tips: ["special"], lesson: "special" },
    { id: "scoring", course: "advanced", name: "Scoring", cards: ["scoring"], drills: [], tips: [], lesson: "scoring" },
    { id: "payments", course: "advanced", name: "Payments", cards: ["payments"], drills: [], tips: [], lesson: "payments" },
    { id: "goulash", course: "advanced", name: "Goulash", cards: ["goulash"], drills: [], tips: ["goulash"], lesson: "goulash" },
    { id: "bouquet", course: "advanced", name: "Flowers and the Bouquet", cards: ["bouquet"], drills: [], tips: ["bouquet"], lesson: "bouquet" },
    { id: "false-mahjong", course: "advanced", name: "False Mah Jong", cards: ["false-mahjong"], drills: [], tips: [], lesson: "false-mahjong" },
    { id: "reading", course: "advanced", name: "Reading the table", cards: ["discards"], drills: [], tips: ["discards"], lesson: "reading" },
  ],
  app: [
    "start",
    "friends",
    "arrange",
    "keyboard",
    "after",
    "closest",
    "ring",
    "arrows",
    "hint-style",
    "all-hands",
    "practice",
    "menu",
    "hands-in-play",
    "table-settings",
    "look",
    "saving",
    "phone",
    "report",
    "tips",
  ],
} as const satisfies StyleTopics;

/* --------------------------------------------------------- Singapore */

export const SINGAPORE_TOPICS = {
  differences: [
    { card: "instant-payment", lesson: "bites" },
    { card: "minimum-tai", lesson: "winning" },
    { card: "doubling", lesson: "tai" },
  ],
  topics: [
    { id: "tiles", course: "beginner", name: "The tiles", cards: ["tiles", "animals"], drills: [], tips: [], lesson: "tiles" },
    { id: "aim", course: "beginner", name: "The aim", cards: ["singapore", "sets"], drills: [], tips: ["sg-aim"], lesson: "aim" },
    { id: "turn", course: "beginner", name: "A turn", cards: ["table", "turn", "throw"], drills: [], tips: ["throw"], lesson: "turn" },
    { id: "calls", course: "beginner", name: "Calls", cards: ["take", "let-go", "kong"], drills: [], tips: ["claim", "kong"], lesson: "calls" },
    { id: "winning", course: "beginner", name: "Winning", cards: ["mahjong", "deal"], drills: ["wait"], tips: ["win", "sg-result"], lesson: "winning" },
    { id: "tai", course: "advanced", name: "Tai and payment", cards: ["tai", "who-pays"], drills: ["tai", "pay"], tips: [], lesson: "tai" },
    { id: "instant", course: "advanced", name: "Instant payments: kongs", cards: ["instant"], drills: [], tips: ["sg-instant"], lesson: "kongs" },
    { id: "bites", course: "advanced", name: "Instant payments: bites and sets", cards: ["bites"], drills: [], tips: ["sg-instant"], lesson: "bites" },
    { id: "pay-all", course: "advanced", name: "Paying for all", cards: ["pay-all"], drills: [], tips: [], lesson: "pay-all" },
    { id: "missed", course: "advanced", name: "Missed tiles", cards: ["missed"], drills: [], tips: [], lesson: "missed" },
    { id: "dead-wall", course: "advanced", name: "The end of the wall", cards: ["dead-wall"], drills: [], tips: ["sg-wall"], lesson: "dead-wall" },
  ],
  app: [
    "start",
    "friends",
    "arrange",
    "keyboard",
    "after",
    "practice",
    "menu",
    "house-rules",
    "rule-sheet",
    "table-settings",
    "look",
    "saving",
    "phone",
    "report",
    "tips",
  ],
} as const satisfies StyleTopics;

/* --------------------------------------------------------- Riichi */

/** Riichi's guide, its courses and its drills (Phases F and G of the Riichi plan). */
export const RIICHI_TOPICS = {
  differences: [
    { card: "differ-yaku", lesson: "aim" },
    { card: "differ-riichi", lesson: "winning" },
    { card: "differ-furiten", lesson: "furiten" },
    { card: "differ-dora", lesson: "dora" },
    { card: "differ-points", lesson: "payments" },
  ],
  topics: [
    { id: "tiles", course: "beginner", name: "The tiles", cards: ["tiles"], drills: [], tips: [], lesson: "tiles" },
    { id: "aim", course: "beginner", name: "The aim", cards: ["aim", "sets"], drills: [], tips: ["ri-aim"], lesson: "aim" },
    { id: "turn", course: "beginner", name: "A turn", cards: ["table", "turn", "throw"], drills: [], tips: ["throw"], lesson: "turn" },
    { id: "calls", course: "beginner", name: "Calls", cards: ["take", "let-go", "kong"], drills: [], tips: ["claim", "kong"], lesson: "calls" },
    { id: "winning", course: "beginner", name: "Riichi and winning", cards: ["riichi", "ron-tsumo"], drills: ["wait", "yaku"], tips: ["win", "ri-riichi"], lesson: "winning" },
    { id: "yaku", course: "advanced", name: "Yaku", cards: ["yaku"], drills: ["name", "yaku"], tips: [], lesson: "yaku" },
    { id: "dora", course: "advanced", name: "Dora", cards: ["dora"], drills: ["count"], tips: [], lesson: "dora" },
    { id: "furiten", course: "advanced", name: "Furiten", cards: ["furiten"], drills: ["furiten"], tips: ["ri-furiten"], lesson: "furiten" },
    { id: "han-fu", course: "advanced", name: "Han and fu", cards: ["han-fu"], drills: ["count"], tips: ["ri-result"], lesson: "han-fu" },
    { id: "payments", course: "advanced", name: "Payments and sticks", cards: ["points"], drills: ["pay"], tips: [], lesson: "payments" },
    { id: "draws", course: "advanced", name: "Rounds, dealer and draws", cards: ["draws"], drills: [], tips: ["ri-draw"], lesson: "draws" },
    { id: "big-hands", course: "advanced", name: "Big hands", cards: ["big-hands"], drills: ["name"], tips: [], lesson: "big-hands" },
    { id: "reading", course: "advanced", name: "Reading the table", cards: ["reading"], drills: ["safe"], tips: ["ri-opponent"], lesson: "reading" },
  ],
  app: [
    "start",
    "friends",
    "arrange",
    "keyboard",
    "after",
    "menu",
    "presets",
    "table-settings",
    "look",
    "saving",
    "phone",
    "report",
    "tips",
  ],
} as const satisfies StyleTopics;

/** Every card id of a style's topic list: its topics' cards and its app cards. */
export type CardsOf<T extends StyleTopics> = T["topics"][number]["cards"][number] | T["app"][number] | T["differences"][number]["card"];
export type WesternCard = CardsOf<typeof WESTERN_TOPICS>;
export type SingaporeCard = CardsOf<typeof SINGAPORE_TOPICS>;
export type RiichiCard = CardsOf<typeof RIICHI_TOPICS>;

/** Each style's topic list, keyed by the style's id: a new style does not compile until it has one. */
export const TOPICS: Readonly<Record<GameStyleEntry["id"], StyleTopics>> = {
  western: WESTERN_TOPICS,
  singapore: SINGAPORE_TOPICS,
  riichi: RIICHI_TOPICS,
};

/**
 * Each style's beginner course, its lessons in order, by id (the table's
 * course, `src/table/course-*.ts`): empty for a style with no course yet.
 */
export const COURSE_LESSONS: Readonly<Record<GameStyleEntry["id"], readonly string[]>> = {
  western: ["tiles", "aim", "turn", "calls", "winning", "first-hand"],
  singapore: ["tiles", "aim", "turn", "calls", "winning", "first-hand"],
  riichi: ["tiles", "aim", "turn", "calls", "winning", "first-hand"],
};

/**
 * Each style's advanced course, by lesson id, in the order Learn & practice
 * lists it (the table's `advanced` lessons): one lesson an advanced topic,
 * each opened on its own and none locked. Empty for a style with none yet.
 */
export const ADVANCED_LESSONS: Readonly<Record<GameStyleEntry["id"], readonly string[]>> = {
  western: ["fishing", "special", "scoring", "payments", "goulash", "bouquet", "false-mahjong", "reading"],
  singapore: ["tai", "kongs", "bites", "pay-all", "missed", "dead-wall"],
  riichi: ["yaku", "dora", "furiten", "han-fu", "payments", "draws", "big-hands", "reading"],
};

/** The topic a lesson teaches, or null (the guided first hand has none). */
export function topicOfLesson(list: StyleTopics, lesson: string): Topic | null {
  return list.topics.find((topic) => topic.lesson === lesson) ?? null;
}

/** A course's topics, in course order. */
export function topicsOf(list: StyleTopics, course: Course): readonly Topic[] {
  return list.topics.filter((topic) => topic.course === course);
}

/** A course's cards, topic after topic, as its Rules tab shows them. */
export function courseCards<Card extends string>(list: StyleTopics<Card>, course: Course): Card[] {
  return list.topics.filter((topic) => topic.course === course).flatMap((topic) => [...topic.cards]);
}
