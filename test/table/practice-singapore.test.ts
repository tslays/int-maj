/**
 * Singapore Practice: every answer is graded by the engine, so these tests
 * grade each question again on a board of their own, with `scoreWin` and the
 * settlement's `winEntries`, across many seeds and under the house rules the
 * app offers (H-1 minimum tai, H-2 cap).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { board } from "../core/styles/singapore/helpers.ts";
import { scoreWin } from "../../src/core/styles/singapore/tai.ts";
import { winEntries } from "../../src/core/styles/singapore/play.ts";
import { SEATS, type Seat } from "../../src/core/kernel/game/state.ts";
import { WINDS, type Wind } from "../../src/core/kernel/tiles.ts";
import { createApiContext, routeApi } from "../../src/table/api.ts";
import {
  SG_PRACTICE_DEFAULT_RULES,
  SG_PRACTICE_KINDS,
  SG_PRACTICE_THEMES,
  sgPracticeQuestion,
  type SgPracticeQuestion,
  type SgPracticeRules,
} from "../../src/table/practice-singapore.ts";
import { GameStore } from "../../src/table/session.ts";

const SEEDS = Array.from({ length: 60 }, (_, index) => `s${index}`);
const RULES: readonly SgPracticeRules[] = [
  SG_PRACTICE_DEFAULT_RULES,
  { minTai: 2, limit: 5 },
  { minTai: 1, limit: 10 },
  { minTai: 2, limit: 10 },
  { minTai: 3, limit: 5 },
];

/** The seat of the board whose seat wind is `wind`, with the player (E) given `seatWind`. */
function dealerFor(seatWind: Wind): Seat {
  return SEATS[(SEATS.length - WINDS.indexOf(seatWind)) % SEATS.length]!;
}
function seatOf(question: SgPracticeQuestion, wind: Wind): Seat {
  const dealer = SEATS.indexOf(dealerFor(question.seatWind));
  return SEATS[(dealer + WINDS.indexOf(wind)) % SEATS.length]!;
}

/** The question's board, rebuilt here; `concealed` replaces its tiles. */
function boardOf(question: SgPracticeQuestion, concealed: readonly string[], rules: SgPracticeRules) {
  const of = (prefix: string) => question.bonus.filter((key) => key.startsWith(prefix)).join(" ");
  const animals = of("a");
  return board(
    {
      E: {
        hand: concealed.join(" "),
        melds: question.melds.map((meld) => ({ kind: meld.kind, tiles: meld.tiles.join(" "), exposed: meld.exposed })),
        flowers: of("f"),
        seasons: of("s"),
        ...(animals.length === 0 ? {} : { animals }),
        // A discard of its own: no Earthly Hand (S-091).
        discards: "b5",
      },
    },
    { dealer: dealerFor(question.seatWind), prevailingWind: question.prevailingWind, quiet: true, styleOptions: { ...rules } },
  );
}

function grade(question: SgPracticeQuestion, concealed: readonly string[], tile: string, rules: SgPracticeRules) {
  return scoreWin(boardOf(question, concealed, rules), "E", { concealed, winningTile: tile, selfDrawn: question.selfDrawn });
}

function countsOk(question: SgPracticeQuestion, extra: readonly string[] = []): void {
  const all = [...question.tiles, ...question.melds.flatMap((meld) => meld.tiles), ...extra];
  for (const key of new Set(all)) assert.ok(all.filter((tile) => tile === key).length <= 4, `at most four of ${key}`);
  assert.equal(new Set(question.bonus).size, question.bonus.length, "each bonus tile once");
}

function oneRight(question: SgPracticeQuestion): void {
  assert.equal(question.options.length, 4);
  assert.equal(new Set(question.options.map((option) => option.id)).size, 4, "four different choices");
  assert.equal(question.correct.length, 1);
  assert.ok(question.options.some((option) => option.id === question.correct[0]), "the answer is a choice");
}

describe("Singapore practice", () => {
  it("the same seed and rules give the same question", () => {
    for (const kind of SG_PRACTICE_KINDS) {
      assert.deepEqual(sgPracticeQuestion("same", kind), sgPracticeQuestion("same", kind));
      assert.deepEqual(sgPracticeQuestion("same", kind, { minTai: 2, limit: 10 }), sgPracticeQuestion("same", kind, { minTai: 2, limit: 10 }));
    }
  });

  it("Count the tai: the answer is the engine's tai, or no win, under each house rule", () => {
    for (const rules of RULES) {
      const answers = new Set<string>();
      for (const seed of SEEDS) {
        const question = sgPracticeQuestion(seed, "tai", rules);
        oneRight(question);
        countsOk(question);
        assert.deepEqual(question.rules, rules);
        assert.equal(question.tiles.length + question.melds.reduce((sum, meld) => sum + Math.min(3, meld.tiles.length), 0), 14);
        const score = grade(question, question.tiles, question.winningTile!, rules);
        const answer = score === null ? "none" : String(score.tai);
        assert.equal(question.correct[0], answer, `seed ${seed}`);
        assert.equal(question.score?.tai ?? null, score?.tai ?? null);
        answers.add(answer);
        for (const option of question.options) assert.ok(option.id === "none" || Number(option.id) <= rules.limit, "no choice above the cap");
      }
      assert.ok(answers.has("none"), "some hands are no win");
      assert.ok(answers.size >= Math.min(5, 7 - rules.minTai), "a spread of tai");
    }
  });

  it("Winning tile: exactly one choice wins, a shape with no tai is no win (S-051, S-070)", () => {
    let traps = 0;
    for (const rules of RULES) {
      for (const seed of SEEDS) {
        const question = sgPracticeQuestion(seed, "wait", rules);
        oneRight(question);
        countsOk(question);
        assert.equal(question.winningTile, null);
        for (const option of question.options) {
          const wins = grade(question, [...question.tiles, option.id], option.id, rules) !== null;
          assert.equal(wins, option.id === question.correct[0], `seed ${seed}, ${option.id}`);
        }
        for (const win of question.wins) assert.equal(grade(question, [...question.tiles, win.tile], win.tile, rules)?.tai, win.tai);
        for (const key of question.shapeOnly) assert.equal(grade(question, [...question.tiles, key], key, rules), null);
        traps += question.shapeOnly.length;
      }
    }
    assert.ok(traps > 0, "some choices complete the shape but score no tai");
  });

  it("Pay the win: the answer is what the settlement pays (S-101, S-102)", () => {
    for (const rules of RULES) {
      for (const seed of SEEDS) {
        const question = sgPracticeQuestion(seed, "pay", rules);
        oneRight(question);
        countsOk(question);
        const state = boardOf(question, question.tiles, rules);
        const score = grade(question, question.tiles, question.winningTile!, rules);
        assert.ok(score !== null, "a payment question is a win");
        const from = question.from === null ? null : seatOf(question, question.from);
        const entries = winEntries(state, "E", from, question.selfDrawn, score, null);
        const payer = question.pay!.payer === null ? null : seatOf(question, question.pay!.payer);
        const amount = entries.filter((entry) => payer === null || entry.from === payer).reduce((sum, entry) => sum + (entry.points ?? 0), 0);
        assert.equal(question.correct[0], String(amount), `seed ${seed}`);
        assert.ok(payer !== "E", "the winner is never asked to pay");
      }
    }
  });

  it("says what the club defaults would give, only where the house rule changes the answer", () => {
    for (const kind of SG_PRACTICE_KINDS) {
      for (const seed of SEEDS) assert.equal(sgPracticeQuestion(seed, kind).underDefaults, null, "default rules: nothing to compare");
    }
    let differs = 0;
    for (const seed of SEEDS) {
      const question = sgPracticeQuestion(seed, "tai", { minTai: 2, limit: 10 });
      const plain = grade(question, question.tiles, question.winningTile!, SG_PRACTICE_DEFAULT_RULES);
      const ruled = grade(question, question.tiles, question.winningTile!, question.rules);
      if ((plain?.tai ?? null) === (ruled?.tai ?? null)) assert.equal(question.underDefaults, null);
      else {
        differs += 1;
        assert.deepEqual(question.underDefaults, { tai: plain?.tai ?? null });
      }
    }
    assert.ok(differs > 0, "the house rules change some answers");
  });

  it("a 2-tai minimum makes a 1-tai hand no win (H-1, S-051)", () => {
    const found = SEEDS.map((seed) => sgPracticeQuestion(seed, "tai", { minTai: 2, limit: 5 })).find(
      (question) => question.correct[0] === "none" && question.underDefaults?.tai === 1,
    );
    assert.ok(found !== undefined, "a hand that wins with 1 tai at the club default");
  });

  it("asks missed themes about half the time", () => {
    const asked = SEEDS.filter((seed) => sgPracticeQuestion(seed, "tai", SG_PRACTICE_DEFAULT_RULES, ["scholars"]).topic === "scholars");
    assert.ok(asked.length > SEEDS.length / 3, `asked ${asked.length}`);
    assert.ok(SG_PRACTICE_THEMES.includes("scholars"));
  });

  it("the route answers a question and refuses a bad kind, rule or seed", () => {
    const context = createApiContext(new GameStore({ defaultSeed: "practice" }));
    const get = (path: string) => {
      const url = new URL(path, "http://local.invalid");
      return routeApi(context, { method: "GET", path: url.pathname, query: url.searchParams, body: undefined })!;
    };
    const answer = get("/api/practice?style=singapore&seed=x&kind=pay&minTai=2&limit=10");
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body, sgPracticeQuestion("x", "pay", { minTai: 2, limit: 10 }));
    assert.equal(get("/api/practice?style=singapore&seed=x&kind=name").status, 400);
    assert.equal(get("/api/practice?style=singapore&seed=x&minTai=4").status, 400);
    assert.equal(get("/api/practice?style=singapore&seed=x&limit=6").status, 400);
    assert.equal(get("/api/practice?style=singapore&kind=tai").status, 400);
    assert.equal(get("/api/practice?style=hongkong&seed=x").status, 400);
  });
});
