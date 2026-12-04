/**
 * Riichi Practice's words (`app/src/practice-riichi-words.ts`), on real questions
 * of every drill: what a player reads says what happened in plain words and
 * never shows a rule number or another internal name.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { RI_PRACTICE_KINDS, riPracticeQuestion } from "../../src/table/practice-riichi.ts";

const { RI_KINDS, RI_KIND_LABEL, RI_KIND_LINE, riPrompt, riVerdictLine, riNotes, riTileWords, riPath } = await import("../../app/src/practice-riichi-words.ts");

describe("Riichi practice, as the player reads it", () => {
  it("offers every drill the engine asks, each with a name and a line", () => {
    assert.deepEqual([...RI_KINDS].sort(), [...RI_PRACTICE_KINDS].sort());
    for (const kind of RI_KINDS) {
      assert.ok(RI_KIND_LABEL[kind].length > 0 && RI_KIND_LINE[kind].length > 0);
      assert.match(riPath(kind, "s1", ["pinfu"]), new RegExp(`^/api/practice\\?style=riichi&kind=${kind}&seed=s1&focus=pinfu$`));
    }
  });

  it("words every question and answer without a rule number or an internal name", () => {
    for (const kind of RI_PRACTICE_KINDS) {
      for (let at = 0; at < 30; at += 1) {
        const question = riPracticeQuestion(`w${at}`, kind);
        const words = [riPrompt(question, kind), riVerdictLine(question), ...riNotes(question), ...question.options.map((option) => option.label)].join(" | ");
        assert.doesNotMatch(words, /\b[JHRS]-\d/, `${kind}: no rule ids`);
        assert.doesNotMatch(words, /undefined|null|NaN|\[object|riichi:|ryanmen|kanchan|penchan|shanpon|tanki/, `${kind}: ${words}`);
      }
    }
  });

  it("names a red five as one", () => {
    assert.equal(riTileWords("o0"), "red 5 circle");
    assert.equal(riTileWords("c7"), "7 character");
    assert.equal(riTileWords("dW"), "white dragon");
  });
});
