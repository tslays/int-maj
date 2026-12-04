/**
 * The words of Riichi's index of all hands and its Hints (`app/src/yaku-words.ts`).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hanWords, openWords, valueKey, yakuTargetNote, yakuValue } from "../../app/src/yaku-words.ts";

const yaku = (closed: number | null, open: number | null, extra: Partial<{ yakuman: number; limit: string | null; each: boolean }> = {}) => ({
  closed,
  open,
  yakuman: 0,
  limit: null,
  each: false,
  ...extra,
});

describe("Riichi yaku words", () => {
  it("say what a yaku is worth, closed and open", () => {
    assert.equal(yakuValue(yaku(1, 1)), "1 han");
    assert.equal(yakuValue(yaku(6, 5)), "6 han");
    assert.equal(yakuValue(yaku(1, 1, { each: true })), "1 han each");
    assert.equal(yakuValue(yaku(null, null, { yakuman: 1 })), "Yakuman");
    assert.equal(yakuValue(yaku(null, null, { limit: "mangan" })), "Mangan");
    assert.equal(openWords(yaku(1, null)), "Closed hand only");
    assert.equal(openWords(yaku(1, 1)), "Open or closed");
    assert.equal(openWords(yaku(2, 1)), "Open: 1 han");
    assert.equal(valueKey(yaku(3, 2)), "3");
    assert.equal(valueKey(yaku(null, null, { yakuman: 1 })), "yakuman");
  });

  it("word a hint in han, and explain its line", () => {
    assert.equal(hanWords({ han: 2, limit: false }), "2 han");
    assert.equal(hanWords({ han: 13, limit: true }), "Yakuman");
    assert.match(yakuTargetNote({ id: "plain", entry: "riichi" }), /declare riichi/);
    assert.match(yakuTargetNote({ id: "plain", entry: "chun" }), /open hand needs a yaku/);
    assert.match(yakuTargetNote({ id: "kokushi", entry: "kokushi" }), /yakuman/);
    for (const id of ["tanyao", "honitsu", "chinitsu", "toitoi", "chiitoitsu"]) assert.ok(yakuTargetNote({ id, entry: id }).length > 40, id);
  });
});
