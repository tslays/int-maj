/**
 * The hand index: the book headings, pages and examples in
 * src/core/styles/western/patterns/reference.ts line up with the pattern table.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { handDetail, handIndex } from "../../../../src/core/game/index.ts";
import { EXAMPLES, SYNOPSIS } from "../../../../src/core/styles/western/patterns/reference.ts";
import { PATTERNS } from "../../../../src/core/styles/western/patterns/table.ts";
import { FIXTURES } from "./catalogue.test.ts";

const IDS = new Set(PATTERNS.map((pattern) => pattern.id));

describe("hand index", () => {
  it("files only catalogue hands, each once per heading", () => {
    for (const heading of SYNOPSIS) {
      const ids = heading.rows.map(([, id]) => id);
      for (const id of ids) assert.ok(IDS.has(id), `${heading.name}: unknown hand ${id}`);
      assert.equal(new Set(ids).size, ids.length, `${heading.name} repeats a hand`);
    }
  });

  it("gives every hand a heading, so nothing falls under Other", () => {
    const { groups, hands } = handIndex();
    const variants = PATTERNS.filter((pattern) => pattern.variantOf !== undefined).length;
    assert.equal(hands.length, PATTERNS.length - variants, "a scoring variant shares its hand's card");
    for (const hand of hands) assert.ok(hand.groups.length > 0, `${hand.pattern} has no heading`);
    assert.ok(groups.every((group) => group.id !== "other"), "every hand is on a heading");
    assert.deepEqual(
      groups.map((group) => group.name).slice(0, 4),
      ["Runs", "Chows", "Pairs", "Pungs & Kongs"],
    );
    const bamboo = groups.find((group) => group.id === "bamboo")!;
    assert.equal(bamboo.hands[0], "sparrows-sanctuary", "book order within a heading");
  });

  it("splits the catalogue between the books as the framework counts it: 50 and 34 cards", () => {
    // The framework's 54 Illustrated entries less the Chinese Ordinary Hand, which belongs to the
    // book's Chinese game, not the Western game this table plays (owner ruling, 2026-11-23), and
    // less the three hands only the Illustrated prints, which are not played (owner ruling, 2026-12-02).
    // The framework's 35 Companion-only entries are 34 printed hands: Big Robert's two scorings share a card.
    const { hands } = handIndex();
    assert.equal(hands.filter((hand) => hand.pages.illustrated.length > 0).length, 50);
    assert.equal(hands.filter((hand) => hand.pages.illustrated.length === 0).length, 34);
    for (const hand of hands) {
      const printed = hand.pages.illustrated.length > 0 || hand.pages.companion.length > 0;
      assert.ok(printed, `${hand.pattern} has no page in either book`);
    }
  });

  it("reads pages per book", () => {
    const snake = handDetail("wriggly-snake")!;
    assert.deepEqual(snake.pages.illustrated, [38]);
    assert.deepEqual(snake.pages.companion, [10, 27]);
    assert.deepEqual(snake.groups, ["runs", "winds"]);
    const robin = handDetail("robin")!;
    assert.deepEqual(robin.pages.illustrated, []);
    assert.deepEqual(robin.pages.companion, [60], "not illustrated, but the synopsis page is cited");
  });

  it("shows each hand with the example the catalogue test proves", () => {
    for (const pattern of PATTERNS) {
      assert.equal(EXAMPLES[pattern.id], FIXTURES[pattern.id]!.positive.concealed, pattern.id);
      assert.ok(handDetail(pattern.id)!.example.length >= 14);
    }
  });

  it("gives Big Robert one card with both of its scorings, the hand's own first", () => {
    const { hands } = handIndex();
    assert.equal(hands.filter((hand) => hand.name === "Big Robert").length, 1);
    assert.ok(!hands.some((hand) => hand.pattern === "big-robert-mixed"), "the variant has no card of its own");
    const robert = handDetail("big-robert")!;
    assert.deepEqual(
      robert.readings.map((reading) => [reading.pattern, reading.concealedTier, reading.concealedPoints]),
      [
        ["big-robert", "limit", 1000],
        ["big-robert-mixed", "half", 500],
      ],
    );
    for (const reading of robert.readings) assert.ok(reading.scoringWhen, `${reading.pattern} says when it applies`);
  });

  it("files a scoring variant under its hand's card, whichever id is asked for", () => {
    assert.equal(handDetail("big-robert-mixed")!.pattern, "big-robert");
    assert.equal(handDetail("dragons-tail")!.readings.length, 1, "a hand with one scoring has one reading");
  });

  it("hides a scoring variant only when the house rule leaves out the hand itself", () => {
    const withoutRobert = handIndex(["big-robert"]);
    assert.ok(!withoutRobert.hands.some((hand) => hand.pattern === "big-robert"));
    const withoutMixed = handIndex(["big-robert-mixed"]);
    const card = withoutMixed.hands.find((hand) => hand.pattern === "big-robert")!;
    assert.deepEqual(card.readings.map((reading) => reading.pattern), ["big-robert"]);
  });
});
