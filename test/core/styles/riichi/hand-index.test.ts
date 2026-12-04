/**
 * Riichi's index of all hands (`hand-index.ts`): every yaku and yakuman the
 * scorer can emit has an entry and no entry names one it cannot, the han
 * are the scorer's own, the table's rules show (open tanyao H-2, double
 * forms H-6, renhou H-7, red fives H-1, nagashi H-8), and each example hand
 * scores the yaku it illustrates (rules/riichi/RULES.md J-100-J-112).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { INDEXED_IDS, riichiHandIndex, riichiHands } from "../../../../src/core/styles/riichi/hand-index.ts";
import { resolveRules } from "../../../../src/core/styles/riichi/options.ts";
import { YAKU, YAKUMAN } from "../../../../src/core/styles/riichi/yaku.ts";
import { yakuIds, type ScoreSpec } from "./helpers.ts";

const pon = (tiles: string) => ({ kind: "pung" as const, tiles });

/** How an example is won, where the tiles alone do not say (a situation yaku, a wait). */
const HOW: Readonly<Record<string, ScoreSpec>> = {
  riichi: { situation: { riichi: 1 } },
  "double-riichi": { situation: { riichi: 2 } },
  ippatsu: { situation: { riichi: 1, ippatsu: true } },
  "menzen-tsumo": { tsumo: true },
  pinfu: { win: "b3" },
  tenhou: { tsumo: true, dealer: true, situation: { tenhou: true } },
  chiihou: { tsumo: true, situation: { chiihou: true } },
  renhou: { options: { preset: "custom", base: "tournament" }, situation: { renhou: true } },
  // Won by tsumo these pungs would be four concealed pungs (a yakuman); a ron on the wind makes that pung an open one (J-122).
  toitoi: { win: "wN" },
  honroutou: { win: "wE" },
  sanankou: { tsumo: true },
  suuankou: { tsumo: true },
  "seat-wind": { seat: "S" },
  "round-wind": { round: "E" },
};

/** Examples that are a set, not a hand: shown as the tiles that make it. */
const SETS = new Set(["haku", "hatsu", "chun", "seat-wind", "round-wind", "chankan", "rinshan", "haitei", "houtei", "sankantsu", "suukantsu"]);

describe("Riichi's index of all hands", () => {
  it("lists every yaku and yakuman the scorer can emit, and nothing else", () => {
    const scorer = [...YAKU, ...YAKUMAN].map((entry) => entry.id).sort();
    assert.deepEqual([...INDEXED_IDS].sort(), scorer);
    const casual = riichiHands(resolveRules(undefined)).map((hand) => hand.id);
    for (const id of scorer.filter((id) => id !== "renhou")) assert.ok(casual.includes(id), id);
    assert.ok(!casual.includes("renhou"), "renhou is no yaku in Casual (H-7)");
  });

  it("gives the scorer's own han, closed and open", () => {
    const hands = new Map(riichiHands(resolveRules(undefined)).map((hand) => [hand.id, hand]));
    for (const yaku of YAKU) {
      assert.equal(hands.get(yaku.id)?.closed, yaku.closed, yaku.id);
      assert.equal(hands.get(yaku.id)?.open, yaku.open, yaku.id);
    }
    for (const yakuman of YAKUMAN.filter((entry) => entry.id !== "renhou")) {
      assert.equal(hands.get(yakuman.id)?.yakuman, 1, yakuman.id);
      assert.equal(hands.get(yakuman.id)?.open === null, true, "a yakuman shows no open han");
    }
  });

  it("follows the table's rules", () => {
    const casual = new Map(riichiHandIndex().hands.map((hand) => [hand.id, hand]));
    const tournament = new Map(riichiHandIndex({ preset: "tournament" }).hands.map((hand) => [hand.id, hand]));
    const home = new Map(riichiHandIndex({ preset: "custom", openTanyao: false, redFives: false }).hands.map((hand) => [hand.id, hand]));
    assert.equal(casual.get("tanyao")?.open, 1);
    assert.equal(home.get("tanyao")?.open, null, "closed-only tanyao (H-2)");
    for (const id of ["kokushi", "chuuren", "suuankou", "daisuushii"]) {
      assert.ok(casual.get(id)?.double, `${id}: Casual's double form (H-6)`);
      assert.equal(tournament.get(id)?.double, null, `${id}: single in Tournament`);
    }
    assert.ok(casual.has("red-five") && !tournament.has("red-five") && !home.has("red-five"), "red fives (H-1)");
    assert.ok(casual.has("nagashi") && !tournament.has("nagashi"), "nagashi mangan (H-8)");
    assert.equal(tournament.get("renhou")?.limit, "mangan", "renhou as a mangan in Tournament (H-7)");
    assert.equal(tournament.get("renhou")?.group, "extra");
    assert.equal(riichiHandIndex({ preset: "tournament" }).preset, "tournament");
  });

  it("files each yaku under its han", () => {
    for (const hand of riichiHands(resolveRules(undefined))) {
      if (hand.yakuman > 0) assert.equal(hand.group, "yakuman", hand.id);
      else if (hand.group === "extra") assert.ok(hand.each || hand.limit !== null, hand.id);
      else assert.equal(hand.group, hand.closed! <= 1 ? "one" : hand.closed === 2 ? "two" : "more", hand.id);
    }
  });

  it("scores each example hand with the yaku it shows", () => {
    // Casual stacks yakuman (J-111), so an example that is also four concealed pungs still shows its own.
    const renhou = riichiHandIndex({ preset: "tournament" }).hands.filter((hand) => hand.id === "renhou");
    for (const hand of [...riichiHandIndex().hands, ...renhou.map((hand) => ({ ...hand, group: "yakuman" as const }))]) {
      if (hand.group === "extra" || SETS.has(hand.id)) continue;
      assert.equal(hand.example.length, 14, `${hand.id}: a hand of 14`);
      const ids = yakuIds(hand.example.join(" "), HOW[hand.id] ?? { tsumo: true });
      assert.ok(ids?.includes(hand.id), `${hand.id}: scored ${JSON.stringify(ids)}`);
    }
    // An open pung shows all pungs without the concealed yakuman.
    const open = yakuIds("c2 c2 c2 o7 o7 o7 b4 b4 b4 o1 o1", { melds: [pon("wN wN wN")], win: "o1" });
    assert.ok(open?.includes("toitoi"), JSON.stringify(open));
    assert.ok(riichiHands(resolveRules(undefined)).every((hand) => hand.text.length > 0 && hand.english.length > 0));
    // What a player reads names no rule number (owner, 2026-12-04): those stay in \`rule\`.
    for (const hand of [...riichiHandIndex().hands, ...riichiHandIndex({ preset: "tournament" }).hands]) {
      assert.doesNotMatch(`${hand.name} ${hand.english} ${hand.text} ${hand.double ?? ""}`, /\b[JH]-\d/, hand.id);
    }
  });
});
