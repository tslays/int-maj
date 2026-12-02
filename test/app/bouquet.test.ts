/**
 * The Bouquet choice at the table: the words of its buttons, the call-out that
 * says what was decided, and the result card's account of the bonus
 * (`app/src/bouquet.ts`, `app/src/settlement.ts`; Companion p. 63).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LedgerEntry, Seat } from "../../src/core/game/index.ts";

const { bouquetButtons, bouquetDecided, BOUQUET_BONUS } = await import("../../app/src/bouquet.ts");
const { explainSettlement } = await import("../../app/src/settlement.ts");

const NAMES: Record<Seat, string> = { E: "East", S: "South", W: "West", N: "North" };

/** The slice of a payload the call-out reads. */
function payload(waiting: { seat: Seat; bouquet: "seasons" | "flowers" } | null, collected: number, hand = 1, game = "g") {
  return {
    game,
    seat: "E",
    view: { handNumber: hand, ...(waiting === null ? {} : { bouquetDecision: waiting }) },
    table: [{ seat: "E", collected: Array.from({ length: collected }, () => "s1") }, { seat: "S" }],
  } as unknown as Parameters<typeof bouquetDecided>[1];
}

describe("the Bouquet buttons", () => {
  it("say what each choice pays: 1,000 from each of three players, or three doubles", () => {
    const words = bouquetButtons("seasons");
    assert.equal(BOUQUET_BONUS, 1000);
    assert.deepEqual(words.collect, { label: "Collect 3,000", note: "1,000 from each player" });
    assert.deepEqual(words.keep, { label: "Keep", note: "3 doubles if you win" });
    assert.deepEqual(bouquetButtons("flowers"), words, "Seasons and Flowers pay alike");
  });
});

describe("the Bouquet call-out", () => {
  const waiting = { seat: "E", bouquet: "seasons" } as const;

  it("says the bonus was collected when the face-down tiles appeared", () => {
    assert.deepEqual(bouquetDecided(payload(waiting, 0), payload(null, 4)), [{ seat: "E", words: "Bouquet! +3,000" }]);
  });

  it("says the Bouquet was kept when no tile turned over", () => {
    assert.deepEqual(bouquetDecided(payload(waiting, 0), payload(null, 0)), [{ seat: "E", words: "Bouquet kept" }]);
  });

  it("is silent while the decision still waits, in a new hand, in another game, or with nothing before", () => {
    assert.deepEqual(bouquetDecided(payload(waiting, 0), payload(waiting, 0)), []);
    assert.deepEqual(bouquetDecided(payload(waiting, 0, 1), payload(null, 4, 2)), []);
    assert.deepEqual(bouquetDecided(payload(waiting, 0, 1, "a"), payload(null, 4, 1, "b")), []);
    assert.deepEqual(bouquetDecided(null, payload(null, 4)), []);
    assert.deepEqual(bouquetDecided(payload(null, 0), payload(null, 4)), []);
  });
});

describe("the result card explains the bonus", () => {
  const ledger: LedgerEntry[] = (["S", "W", "N"] as const).map((from) => ({
    from,
    to: "E",
    points: 1000,
    reason: "Bouquet of Seasons collected",
    kind: "bouquet",
  }));
  const account = (you: Seat, cite = true) =>
    explainSettlement({
      outcome: { kind: "drawn", winner: null, ledger } as never,
      you,
      dealer: "E",
      name: (seat: Seat) => NAMES[seat],
      fishing: [],
      cite,
    });

  it("tells the collector who paid, and why, with the book pages", () => {
    const east = account("E").E;
    assert.deepEqual(east.map((line) => line.text), ["Receives 1,000 from South", "Receives 1,000 from West", "Receives 1,000 from North"]);
    assert.match(east[0]!.why, /^Bouquet: you formed the Bouquet of Seasons and took the bonus, one 1,000 counter from each other player, instead of the three doubles/);
    assert.match(east[0]!.why, /\(Companion p\. 63\)/);
    assert.match(east[0]!.why, /\(Illustrated p\. 32\)/);
  });

  it("tells each payer what it paid, the same 1,000 from East's table too", () => {
    const south = account("S").S;
    assert.deepEqual(south.map((line) => line.text), ["Pays East 1,000"]);
    assert.match(south[0]!.why, /East formed the Bouquet of Seasons/);
  });

  it("leaves the Illustrated's page out for a table that plays the Companion alone, and keeps the Companion's", () => {
    const why = account("E", false).E[0]!.why;
    assert.doesNotMatch(why, /Illustrated p/);
    assert.match(why, /Companion p\. 63/);
  });
});
