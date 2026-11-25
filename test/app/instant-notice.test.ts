/**
 * The call-outs for Singapore's instant payments (`app/src/instant-notice.ts`):
 * short words for each reason the engine writes, one notice per event with
 * its payers' shares added, only the entries a move added, and what you paid.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LedgerEntry, Seat } from "../../src/table/local.ts";

const { newInstantNotices, noticeWords } = await import("../../app/src/instant-notice.ts");

const during = (from: Seat, to: Seat, points: number, reason: string, kind = "singapore:bite") =>
  ({ from, to, points, reason, kind, during: true }) as LedgerEntry;

describe("instant payment notices", () => {
  it("says each payment in a few words", () => {
    assert.equal(noticeWords("exposed bite: Cat and Mouse"), "Cat and Mouse");
    assert.equal(noticeWords("concealed bite: Rooster and Centipede"), "Rooster and Centipede");
    assert.equal(noticeWords("concealed bite: both own flowers"), "Both own flowers");
    assert.equal(noticeWords("all four animals"), "All four animals");
    assert.equal(noticeWords("the four red flowers"), "Red flowers");
    assert.equal(noticeWords("the four blue flowers"), "Blue flowers");
    assert.equal(noticeWords("exposed kong"), "Kong");
    assert.equal(noticeWords("concealed kong"), "Concealed kong");
    assert.equal(noticeWords("exposed kong on a fresh tile (paid for all)"), "Kong, paid for all");
  });

  it("adds each event's shares together, and only what the move added", () => {
    const before = [during("S", "E", 2, "exposed bite: Cat and Mouse")];
    const next = [
      ...before,
      during("E", "W", 4, "concealed kong", "singapore:kong"),
      during("S", "W", 4, "concealed kong", "singapore:kong"),
      during("N", "W", 4, "concealed kong", "singapore:kong"),
      { from: "S", to: "E", points: 8, reason: "Sequence Hand, 2 tai", kind: "win" } as LedgerEntry,
    ];
    assert.deepEqual(newInstantNotices(before, next, "E"), [{ to: "W", words: "Concealed kong", points: 12, youPaid: 4 }]);
  });

  it("takes a new hand's payments from its start, and two events for one seat apart", () => {
    const next = [
      during("S", "E", 4, "concealed bite: Cat and Mouse"),
      during("W", "E", 4, "concealed bite: Cat and Mouse"),
      during("N", "E", 4, "concealed bite: Cat and Mouse"),
      during("S", "E", 4, "all four animals", "singapore:set"),
    ];
    assert.deepEqual(newInstantNotices(null, next, "E"), [
      { to: "E", words: "Cat and Mouse", points: 12, youPaid: 0 },
      { to: "E", words: "All four animals", points: 4, youPaid: 0 },
    ]);
    assert.deepEqual(newInstantNotices(next, next, "E"), []);
  });
});
