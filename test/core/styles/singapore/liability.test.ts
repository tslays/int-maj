/**
 * Singapore paying for all (S-110-S-114, S-043) and eight flowers (S-035).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { draftOf, type Draft, type LedgerEntry } from "../../../../src/core/game/index.ts";
import { singaporeStyle } from "../../../../src/core/styles/singapore/index.ts";
import { finishWin, onClaimed } from "../../../../src/core/styles/singapore/play.ts";
import { onKong } from "../../../../src/core/styles/singapore/payments.ts";
import { board } from "./helpers.ts";

const noEmit = (): void => {};
const paid = (draft: Draft): [string, string, number][] =>
  (draft.ledger as LedgerEntry[]).map((entry) => [entry.from, entry.to, entry.points!]);

/** Leave `left` playable tiles (the 15 never drawn come on top). */
function leave(draft: Draft, left: number): void {
  draft.wall.loose = [];
  draft.wall.front = draft.wall.back - (left + 15) + 1;
}

describe("Singapore paying for all", () => {
  // East shows two dragon pongs; the third dragon is the risk (S-111).
  const scholars = {
    E: {
      hand: "dW dW b2 b3 b4 c5 c6 c7",
      melds: [
        { kind: "pung" as const, tiles: "dR dR dR" },
        { kind: "pung" as const, tiles: "dG dG dG" },
      ],
    },
  };

  it("a discard that a two-dragon display wins on pays for all", () => {
    const draft = draftOf(board(scholars));
    assert.equal(finishWin(draft, "E", "S", false, "dW", noEmit), null);
    // 3 tai (two dragon pongs and Three Lesser Scholars): unit 4, the whole win 16.
    assert.deepEqual(paid(draft), [["S", "E", 16]]);
    assert.equal((draft.result!.details as { paidForAllBy?: string }).paidForAllBy, "S");
  });

  it("a discard claimed to complete the display pays for a later self-draw", () => {
    // East showed two dragon pongs; West threw the third dragon and East ponged it.
    const draft = draftOf(
      board({
        E: {
          hand: "b2 b3 b4 o9 o9",
          melds: [
            { kind: "pung", tiles: "dR dR dR" },
            { kind: "pung", tiles: "dG dG dG" },
            { kind: "pung", tiles: "dW dW dW" },
          ],
        },
      }),
    );
    onClaimed(draft, "E", { seat: "E", kind: "pung", tiles: ["dW", "dW", "dW"] }, "W", "dW");
    assert.equal(finishWin(draft, "E", null, true, "o9", noEmit), null);
    // Three Great Scholars: the limit, unit 16; a self-draw's three shares, 96.
    assert.deepEqual(paid(draft), [["W", "E", 96]]);
  });

  it("with 5 or fewer tiles left, a fresh tile won on pays for all; a seen one does not", () => {
    const sequence = { E: { hand: "b1 b2 b3 b4 b5 b6 c2 c3 c4 o6 o7 o8 c9 c9" } };
    const fresh = draftOf(board(sequence));
    leave(fresh, 4);
    finishWin(fresh, "E", "S", false, "b1", noEmit);
    assert.deepEqual(paid(fresh), [["S", "E", 32]]);

    const seen = draftOf(board({ ...sequence, W: { discards: "b1" } }));
    leave(seen, 4);
    finishWin(seen, "E", "S", false, "b1", noEmit);
    assert.deepEqual(paid(seen), [["S", "E", 16], ["W", "E", 8], ["N", "E", 8]]);

    const early = draftOf(board(sequence));
    leave(early, 6);
    finishWin(early, "E", "S", false, "b1", noEmit);
    assert.equal(paid(early).length, 3);
  });

  it("with 7 or fewer left, a fresh tile konged is paid in full by its discarder (S-043)", () => {
    const draft = draftOf(board({ N: { melds: [{ kind: "kong", tiles: "c4 c4 c4 c4" }] } }));
    leave(draft, 7);
    onKong(draft, "N", "c4", "claimed", "E", noEmit);
    assert.deepEqual(paid(draft), [["E", "N", 6]]);
  });
});

/**
 * S-111, the cap - 1 and cap - 2 rows. South shows two dragon pongs, the own
 * flower and an animal: 4 tai exposed, one short of a 5-tai cap. West throws
 * the prevailing wind (a tile of value), which South takes to reach the cap.
 */
describe("Singapore paying for all by exposed tai (S-111)", () => {
  const shows = {
    hand: "wE wE wE b2 b3 b4 c5 c5",
    melds: [
      { kind: "pung" as const, tiles: "dR dR dR" },
      { kind: "pung" as const, tiles: "dG dG dG" },
    ],
    flowers: "f2",
    animals: "a1",
  };
  const claimed = (hand: string, tile = "wE") => ({
    hand,
    melds: [
      { kind: "pung" as const, tiles: "dR dR dR" },
      { kind: "pung" as const, tiles: "dG dG dG" },
      { kind: "pung" as const, tiles: `${tile} ${tile} ${tile}` },
    ],
    flowers: "f2",
    animals: "a1",
  });
  const paidFor = (draft: Draft): string | undefined => (draft.result!.details as { paidForAllBy?: string }).paidForAllBy;

  it("cap - 1: a winning discard that takes the exposed tai to the cap pays for all", () => {
    const draft = draftOf(board({ S: shows }));
    assert.equal(finishWin(draft, "S", "W", false, "wE", noEmit), null);
    // 5 tai: unit 16, the whole win 64 from West alone.
    assert.deepEqual(paid(draft), [["W", "S", 64]]);
    assert.equal(paidFor(draft), "W");
  });

  it("cap - 1: the tile only as the pair, or one short of the cap, is paid normally", () => {
    const pair = draftOf(board({ S: { ...shows, hand: "wE wE b2 b3 b4 c5 c6 c7" } }));
    finishWin(pair, "S", "W", false, "wE", noEmit);
    assert.equal(paidFor(pair), undefined);
    assert.equal(paid(pair).length, 3);

    const short = draftOf(board({ S: { ...shows, animals: undefined } }));
    finishWin(short, "S", "W", false, "wE", noEmit);
    assert.equal(paidFor(short), undefined);
    assert.equal(paid(short).length, 3);
  });

  it("cap - 1: a tile of no value never makes its discarder liable", () => {
    const draft = draftOf(board({ S: { ...shows, hand: "wN wN wN b2 b3 b4 c5 c5" } }));
    finishWin(draft, "S", "W", false, "wN", noEmit);
    assert.equal(paidFor(draft), undefined);
  });

  it("cap - 1: a discard claimed to reach the cap pays for a later self-draw", () => {
    const draft = draftOf(board({ S: claimed("b2 b3 b4 c5 c5") }));
    onClaimed(draft, "S", { seat: "S", kind: "pung", tiles: ["wE", "wE", "wE"] }, "W", "wE");
    assert.equal(finishWin(draft, "S", null, true, "c5", noEmit), null);
    // 5 tai: unit 16, three self-draw shares 96, all from West.
    assert.deepEqual(paid(draft), [["W", "S", 96]]);
    assert.equal(paidFor(draft), "W");
  });

  it("cap - 1: a claimed tile of no value pays nothing extra", () => {
    const draft = draftOf(board({ S: claimed("b2 b3 b4 c5 c5", "wN") }));
    onClaimed(draft, "S", { seat: "S", kind: "pung", tiles: ["wN", "wN", "wN"] }, "W", "wN");
    finishWin(draft, "S", null, true, "c5", noEmit);
    assert.equal(paid(draft).length, 3);
    assert.equal(paidFor(draft), undefined);
  });

  it("cap - 2: the double wind taken with 3 tai exposed pays for all (East: seat and prevailing wind)", () => {
    const east = {
      hand: "wE wE wE b2 b3 b4 c5 c5",
      melds: [
        { kind: "pung" as const, tiles: "dR dR dR" },
        { kind: "pung" as const, tiles: "dG dG dG" },
      ],
      animals: "a1",
    };
    const won = draftOf(board({ E: east }));
    finishWin(won, "E", "S", false, "wE", noEmit);
    assert.deepEqual(paid(won), [["S", "E", 64]]);
    assert.equal(paidFor(won), "S");

    const drawn = draftOf(
      board({
        E: {
          hand: "b2 b3 b4 c5 c5",
          melds: [...east.melds, { kind: "pung", tiles: "wE wE wE" }],
          animals: "a1",
        },
      }),
    );
    onClaimed(drawn, "E", { seat: "E", kind: "pung", tiles: ["wE", "wE", "wE"] }, "S", "wE");
    finishWin(drawn, "E", null, true, "c5", noEmit);
    assert.deepEqual(paid(drawn), [["S", "E", 96]]);
  });

  it("with a 10-tai cap the rows mean 9 and 8 tai exposed, and 4 tai exposed is not enough", () => {
    const options = { styleOptions: { limit: 10 } };
    const four = draftOf(board({ S: shows }, options));
    finishWin(four, "S", "W", false, "wE", noEmit);
    assert.equal(paidFor(four), undefined);

    // cap - 1 = 9: two dragon pongs (2), four animals and the set of them (5), own flowers f2 and s2 (2).
    const nine = {
      hand: "wE wE wE c5 c5",
      melds: [
        { kind: "pung" as const, tiles: "dR dR dR" },
        { kind: "pung" as const, tiles: "dG dG dG" },
        { kind: "chow" as const, tiles: "b2 b3 b4" },
      ],
      flowers: "f2",
      seasons: "s2",
      animals: "a1 a2 a3 a4",
    };
    const won = draftOf(board({ S: nine }, options));
    assert.equal(finishWin(won, "S", "W", false, "wE", noEmit), null);
    // 10 tai: unit 512, the whole win 2048.
    assert.deepEqual(paid(won), [["W", "S", 2048]]);
    assert.equal(paidFor(won), "W");

    // cap - 2 = 8: East's own flower f1 in place of the two; the double wind is worth 2.
    const eight = {
      hand: "c5 c5",
      melds: [...nine.melds, { kind: "pung" as const, tiles: "wE wE wE" }],
      flowers: "f1",
      animals: "a1 a2 a3 a4",
    };
    const drawn = draftOf(board({ E: eight }, options));
    onClaimed(drawn, "E", { seat: "E", kind: "pung", tiles: ["wE", "wE", "wE"] }, "S", "wE");
    assert.equal(finishWin(drawn, "E", null, true, "c5", noEmit), null);
    assert.deepEqual(paid(drawn), [["S", "E", 3072]]);
    assert.equal(paidFor(drawn), "S");
  });

  it("under shooter-pays-all (H-4) only a self-draw makes the discarder liable", () => {
    const options = { styleOptions: { whoPays: "shooter" } };
    const won = draftOf(board({ S: shows }, options));
    finishWin(won, "S", "W", false, "wE", noEmit);
    // The discarder already pays everything, so no liability is recorded.
    assert.deepEqual(paid(won), [["W", "S", 64]]);
    assert.equal(paidFor(won), undefined);

    const drawn = draftOf(board({ S: claimed("b2 b3 b4 c5 c5") }, options));
    onClaimed(drawn, "S", { seat: "S", kind: "pung", tiles: ["wE", "wE", "wE"] }, "W", "wE");
    finishWin(drawn, "S", null, true, "c5", noEmit);
    assert.deepEqual(paid(drawn), [["W", "S", 96]]);
    assert.equal(paidFor(drawn), "W");
  });
});

describe("Singapore eight flowers (S-035)", () => {
  it("all eight flowers win at once with the limit", () => {
    const draft = draftOf(board({ E: { flowers: "f1 f2 f3 f4", seasons: "s1 s2 s3 s4" } }));
    singaporeStyle.onBonusExposed(draft, "E", "s4", false, noEmit);
    assert.equal(draft.phase, "finished");
    assert.equal(draft.result!.winner, "E");
    const wins = (draft.ledger as LedgerEntry[]).filter((entry) => entry.kind === "win");
    assert.deepEqual(wins.map((entry) => entry.points), [32, 32, 32]);
  });

  it("seven flowers win on the eighth, its drawer paying as the shooter", () => {
    const draft = draftOf(board({ S: { flowers: "f1 f2 f3 f4", seasons: "s1 s2 s3" }, E: { seasons: "s4" } }));
    singaporeStyle.onBonusExposed(draft, "E", "s4", false, noEmit);
    assert.equal(draft.result!.winner, "S");
    const wins = (draft.ledger as LedgerEntry[]).filter((entry) => entry.kind === "win");
    assert.deepEqual(wins.map((entry) => [entry.from, entry.points]), [["E", 32], ["W", 16], ["N", 16]]);
  });
});
