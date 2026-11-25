/**
 * The call-outs for Singapore's instant payments (`app/src/instant-notice.ts`):
 * short words for each reason the engine writes, one notice per event with
 * its payers' shares added, only the entries a move added, and what you paid.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LedgerEntry, Seat } from "../../src/table/local.ts";

const { eventTiles, newBonusMoments, newInstantNotices, noticeWords } = await import("../../app/src/instant-notice.ts");

type Notice = { to: string; words: string; points: number; youPaid: number };
/** The parts of a notice these tests look at. */
const brief = (notices: readonly Notice[]) => notices.map(({ to, words, points, youPaid }) => ({ to, words, points, youPaid }));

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
    assert.deepEqual(brief(newInstantNotices(before, next, "E")), [{ to: "W", words: "Concealed kong", points: 12, youPaid: 4 }]);
  });

  it("takes a new hand's payments from its start, and two events for one seat apart", () => {
    const next = [
      during("S", "E", 4, "concealed bite: Cat and Mouse"),
      during("W", "E", 4, "concealed bite: Cat and Mouse"),
      during("N", "E", 4, "concealed bite: Cat and Mouse"),
      during("S", "E", 4, "all four animals", "singapore:set"),
    ];
    assert.deepEqual(brief(newInstantNotices(null, next, "E")), [
      { to: "E", words: "Cat and Mouse", points: 12, youPaid: 0 },
      { to: "E", words: "All four animals", points: 4, youPaid: 0 },
    ]);
    assert.deepEqual(newInstantNotices(next, next, "E"), []);
  });

  it("keeps two kongs in a row apart, each with its own payers (Kong on Kong)", () => {
    const kong = (from: Seat) => during(from, "E", 4, "concealed kong", "singapore:kong");
    const notices = newInstantNotices(null, [kong("S"), kong("W"), kong("N"), kong("S"), kong("W"), kong("N")], "S");
    assert.equal(notices.length, 2);
    for (const notice of notices) {
      assert.equal(notice.points, 12);
      assert.equal(notice.youPaid, 4);
      assert.equal(notice.kind, "kong");
      assert.deepEqual(notice.payers.map((payer) => payer.from), ["S", "W", "N"]);
    }
  });

  it("names the kind and the tiles of each event, for the banner", () => {
    const table = [
      { seat: "E", wind: "S", melds: [{ kind: "kong", tiles: ["b5", "b5", "b5", "b5"], exposed: false }], flowers: ["f2"], seasons: ["s2"] },
    ] as never;
    const notices = newInstantNotices(
      null,
      [during("S", "E", 4, "concealed bite: both own flowers"), during("S", "E", 4, "concealed kong", "singapore:kong"), during("S", "E", 4, "the four red flowers", "singapore:set")],
      "E",
      { table },
    );
    assert.deepEqual(
      notices.map(({ kind, tiles }) => ({ kind, tiles })),
      [
        { kind: "bite", tiles: ["f2", "s2"] },
        { kind: "kong", tiles: ["b5", "b5", "b5", "b5"] },
        { kind: "set", tiles: ["f1", "f2", "f3", "f4"] },
      ],
    );
    assert.deepEqual(eventTiles("exposed bite: Rooster and Centipede", null, null), ["a3", "a4"]);
    assert.deepEqual(eventTiles("exposed kong", null, null), []);
  });
});

describe("bonus tile moments", () => {
  const seat = (name: string, wind: string, tiles: { flowers?: string[]; seasons?: string[]; animals?: string[] } = {}) =>
    ({ seat: name, wind, melds: [], flowers: tiles.flowers ?? [], seasons: tiles.seasons ?? [], animals: tiles.animals }) as never;

  it("marks each new animal, and only the flowers of the seat's own number", () => {
    const before = [seat("E", "E", { flowers: ["f1"] }), seat("S", "S")];
    const next = [seat("E", "E", { flowers: ["f1", "f3"], seasons: ["s1"], animals: ["a2"] }), seat("S", "S", { flowers: ["f2"], seasons: ["s4"] })];
    assert.deepEqual(
      newBonusMoments(before, next).map(({ seat, tile, kind, words }) => ({ seat, tile, kind, words })),
      [
        { seat: "E", tile: "a2", kind: "animal", words: "Mouse!" },
        { seat: "E", tile: "s1", kind: "own-flower", words: "Own flower!" },
        { seat: "S", tile: "f2", kind: "own-flower", words: "Own flower!" },
      ],
    );
    assert.deepEqual(newBonusMoments(next, next), []);
  });

  it("takes a hand just dealt from nothing", () => {
    assert.equal(newBonusMoments(null, [seat("W", "W", { flowers: ["f3"], animals: ["a1", "a4"] })]).length, 3);
  });
});
