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
