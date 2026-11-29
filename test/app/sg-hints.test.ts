/** The words of Singapore Hints (app/src/sg-hints.ts). */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { awayWords, chanceNote, needNote, rowLabel, targetNote, taiWords, trendOf, type TargetFacts } from "../../app/src/sg-hints.ts";

const half: TargetFacts = { id: "half-flush", name: "Half Flush", entry: "half-flush", tai: 2, limit: false, away: 3, need: ["o2"], chance: 0.3 };

describe("Singapore hint words", () => {
  it("say what a target pays and how far it is", () => {
    assert.equal(taiWords({ tai: 4, limit: false }), "4 tai");
    assert.equal(taiWords({ tai: 5, limit: true }), "Limit");
    assert.equal(awayWords(0), "Complete");
    assert.equal(awayWords(1), "1 tile away");
    assert.equal(awayWords(4), "4 tiles away");
  });

  it("read a row to a screen reader: name, tai, distance and the chance in words", () => {
    assert.equal(rowLabel(half), "Half Flush, 2 tai, 3 tiles away, possible to build. Tap for details.");
    assert.match(rowLabel({ ...half, away: 0, chance: 1 }), /^Half Flush, 2 tai, complete\./);
    assert.match(rowLabel(half, 1), /up since your last move/);
    assert.match(rowLabel(half, -1), /down since your last move/);
  });

  it("say an all-chows hand needs a two-sided wait off a discard, with no self-drawn figure (S-070)", () => {
    const sequence: TargetFacts = { id: "sequence", name: "Sequence Hand", entry: "sequence", tai: 4, limit: false, away: 2, need: ["c3", "c7"], chance: 0.5 };
    assert.match(rowLabel(sequence), /^Sequence Hand, 4 tai, 2 tiles away/);
    assert.doesNotMatch(rowLabel(sequence), /draw|self/);
    assert.match(targetNote(sequence), /two-sided wait/);
    assert.match(targetNote({ ...sequence, entry: "lesser-sequence", tai: 1 }), /two-sided wait/);
  });

  it("move an arrow only when a band changes", () => {
    assert.equal(trendOf(0.3, undefined), 0);
    assert.equal(trendOf(0.3, 0.3), 0);
    assert.ok(trendOf(0.6, 0.3) > 0);
    assert.ok(trendOf(0.05, 0.3) < 0);
  });

  it("note how each line is counted, the Lesser Sequence apart from the Sequence Hand", () => {
    assert.match(targetNote({ id: "sequence", entry: "sequence", limit: false, tai: 4 }), /4 tai/);
    assert.match(targetNote({ id: "sequence", entry: "lesser-sequence", limit: false, tai: 1 }), /Lesser Sequence Hand, 1 tai/);
    assert.match(targetNote({ id: "base", entry: null, limit: false, tai: 0 }), /only what you hold/);
    for (const id of ["triplets", "half-flush", "full-flush", "thirteen-wonders"]) {
      assert.ok(targetNote({ id, entry: id, limit: false, tai: 2 }).length > 20, id);
    }
  });

  it("explain the tiles and the chance without a figure", () => {
    assert.match(needNote(2), /how many you have not seen/);
    assert.equal(needNote(0), "Complete: you can declare it.");
    assert.match(chanceNote(0.3), /not to winning/);
    assert.doesNotMatch(chanceNote(0.3), /\d+ ?%/);
  });
});
