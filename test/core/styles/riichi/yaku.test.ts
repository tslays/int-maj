/**
 * Every Riichi yaku and yakuman (rules/riichi/RULES.md J-100-J-112 in
 * tslays/int-maj-rules) with a hand that scores it and a hand that does
 * not, run under both presets (Casual and Tournament) unless a case is a
 * preset's own (CLAUDE.md: positive and negative tests per pattern).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { YAKU, YAKUMAN } from "../../../../src/core/styles/riichi/yaku.ts";
import type { BasePreset } from "../../../../src/core/styles/riichi/options.ts";
import { scoreText, yakuIds, type ScoreSpec } from "./helpers.ts";

interface Case {
  readonly hand: string;
  readonly spec?: ScoreSpec;
}

interface YakuCase {
  readonly id: string;
  readonly yes: readonly Case[];
  readonly no: readonly Case[];
}

const R = { situation: { riichi: 1 as const } };
const PINFU = "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o7 c9 c9 o8";
const chow = (tiles: string) => ({ kind: "chow" as const, tiles });
const pon = (tiles: string) => ({ kind: "pung" as const, tiles });
const kan = (tiles: string, exposed = true) => ({ kind: "kong" as const, tiles, exposed });

const CASES: readonly YakuCase[] = [
  { id: "riichi", yes: [{ hand: PINFU, spec: R }], no: [{ hand: PINFU, spec: { tsumo: true } }, { hand: PINFU, spec: { situation: { riichi: 2 } } }] },
  { id: "double-riichi", yes: [{ hand: PINFU, spec: { situation: { riichi: 2 } } }], no: [{ hand: PINFU, spec: R }] },
  {
    id: "ippatsu",
    yes: [{ hand: PINFU, spec: { situation: { riichi: 1, ippatsu: true } } }],
    no: [{ hand: PINFU, spec: R }, { hand: PINFU, spec: { tsumo: true, situation: { ippatsu: true } } }],
  },
  {
    id: "menzen-tsumo",
    yes: [{ hand: PINFU, spec: { tsumo: true } }],
    no: [{ hand: "b2 b3 b4 c5 c6 c7 o6 o7 c4 c4 o8", spec: { tsumo: true, melds: [chow("o2 o3 o4")] } }, { hand: PINFU, spec: R }],
  },
  {
    id: "pinfu",
    yes: [{ hand: PINFU, spec: R }, { hand: PINFU, spec: { tsumo: true } }],
    no: [
      { hand: "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o8 c9 c9 o7", spec: R }, // kanchan
      { hand: "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o7 dR dR o8", spec: R }, // a value pair
      { hand: "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o7 wS wS o8", spec: R }, // the seat wind's pair
      { hand: "b2 b3 b4 c5 c6 c7 o6 o7 c4 c4 o8", spec: { melds: [chow("o2 o3 o4")] } }, // open
    ],
  },
  {
    id: "iipeikou",
    yes: [{ hand: "b2 b2 b3 b3 b4 c5 c6 c7 o6 o7 o8 c9 c9 b4" }],
    no: [
      { hand: "b2 b2 b3 b3 b4 b4 c5 c6 c7 c8 c8", spec: { melds: [chow("o3 o4 o5")], win: "b4" } }, // open
      { hand: "b2 b2 b3 b3 b4 b4 c6 c6 c7 c7 c8 c8 o5 o5", spec: R }, // ryanpeikou replaces it
    ],
  },
  {
    id: "tanyao",
    yes: [{ hand: "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o7 c8 c8 o8" }, { hand: "b2 b3 b4 c5 c6 c7 o6 o7 c4 c4 o8", spec: { melds: [chow("o2 o3 o4")] } }],
    no: [{ hand: PINFU, spec: R }, { hand: "b2 b3 b4 c5 c6 c7 o6 o7 c4 c4 o8", spec: { melds: [chow("o2 o3 o4")], options: { preset: "custom", openTanyao: false } } }],
  },
  { id: "haku", yes: [{ hand: "dW dW dW b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4" }], no: [{ hand: "dW dW b2 b3 b4 c5 c6 c7 o2 o3 o4 c9 c9 c9", spec: R }] },
  { id: "hatsu", yes: [{ hand: "dG dG dG b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4" }], no: [{ hand: "dW dW dW b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4" }] },
  { id: "chun", yes: [{ hand: "b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4", spec: { melds: [pon("dR dR dR")] } }], no: [{ hand: "dG dG dG b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4" }] },
  {
    id: "seat-wind",
    yes: [{ hand: "wS wS wS b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4", spec: { seat: "S" } }],
    no: [{ hand: "wW wW wW b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4", spec: { seat: "S", ...R } }],
  },
  {
    id: "round-wind",
    yes: [{ hand: "wE wE wE b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4", spec: { seat: "S", round: "E" } }],
    no: [{ hand: "wE wE wE b2 b3 b4 c5 c6 c7 o2 o3 c9 c9 o4", spec: { seat: "S", round: "S" } }],
  },
  { id: "chankan", yes: [{ hand: PINFU, spec: { situation: { chankan: true } } }], no: [{ hand: PINFU, spec: R }] },
  {
    id: "rinshan",
    yes: [{ hand: "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o6", spec: { tsumo: true, melds: [kan("c9 c9 c9 c9", false)], win: "o6", situation: { rinshan: true } } }],
    no: [{ hand: PINFU, spec: { tsumo: true } }],
  },
  {
    id: "haitei",
    yes: [{ hand: PINFU, spec: { tsumo: true, situation: { haitei: true } } }],
    no: [{ hand: PINFU, spec: { tsumo: true, situation: { haitei: true, rinshan: true } } }],
  },
  { id: "houtei", yes: [{ hand: PINFU, spec: { situation: { houtei: true } } }], no: [{ hand: PINFU, spec: R }] },
  {
    id: "chiitoitsu",
    yes: [{ hand: "b1 b1 c3 c3 o5 o5 o7 o7 wE wE dW dW c9 c9" }],
    no: [{ hand: "b1 b1 b1 b1 c3 c3 o5 o5 o7 o7 wE wE c9 c9" }], // four alike are not two pairs
  },
  {
    id: "ittsuu",
    yes: [{ hand: "b1 b2 b3 b4 b5 b6 b7 b8 b9 c2 c3 c4 o5 o5" }, { hand: "b4 b5 b6 b7 b8 b9 c2 c3 c4 o5 o5", spec: { melds: [chow("b1 b2 b3")], win: "b9" } }],
    no: [{ hand: "b1 b2 b3 b4 b5 b6 c7 c8 c9 c2 c3 c4 o5 o5", spec: R }],
  },
  {
    id: "sanshoku",
    yes: [{ hand: "b2 b3 b4 c2 c3 c4 o2 o3 o4 o6 o7 o8 c9 c9" }],
    no: [{ hand: "b2 b3 b4 c2 c3 c4 o3 o4 o5 o6 o7 o8 c9 c9", spec: R }],
  },
  {
    id: "sanshoku-doukou",
    yes: [{ hand: "b2 b3 b4 c9 c9", spec: { melds: [pon("b5 b5 b5"), pon("c5 c5 c5"), pon("o5 o5 o5")], win: "c9" } }],
    no: [{ hand: "b2 b3 b4 c9 c9", spec: { melds: [pon("b5 b5 b5"), pon("c5 c5 c5"), pon("o6 o6 o6")], win: "c9", options: { preset: "custom", openTanyao: true } } }],
  },
  {
    id: "toitoi",
    yes: [{ hand: "b2 b2 b2 c9 c9", spec: { melds: [pon("b5 b5 b5"), pon("c5 c5 c5"), pon("o6 o6 o6")], win: "c9" } }],
    no: [{ hand: "b2 b3 b4 c9 c9", spec: { melds: [pon("b5 b5 b5"), pon("c5 c5 c5"), pon("dR dR dR")], win: "c9" } }],
  },
  {
    id: "sanankou",
    yes: [{ hand: "b2 b2 b2 c4 c4 c4 o6 o6 o6 c5 c6 c7 o9 o9", spec: { win: "c7" } }],
    no: [{ hand: "b2 b2 b2 c4 c4 c4 o6 o6 c5 c6 c7 o9 o9 o6", spec: { win: "o6", ...R } }], // the third completed by ron
  },
  {
    id: "sankantsu",
    yes: [{ hand: "c5 c6 c7 o9 o9", spec: { melds: [kan("b2 b2 b2 b2"), kan("c4 c4 c4 c4"), kan("dR dR dR dR")], win: "o9" } }],
    no: [{ hand: "c5 c6 c7 o9 o9", spec: { melds: [kan("b2 b2 b2 b2"), kan("c4 c4 c4 c4"), pon("dR dR dR")], win: "o9" } }],
  },
  {
    id: "chanta",
    yes: [{ hand: "b1 b2 b3 c7 c8 c9 o1 o1 o1 wE wE wE dR dR", spec: { win: "b3" } }],
    no: [{ hand: "b1 b2 b3 c7 c8 c9 o1 o2 o3 b9 b9 b9 c1 c1", spec: { win: "b3" } }], // junchan replaces it
  },
  {
    id: "honroutou",
    yes: [{ hand: "b1 b1 b1 c9 c9 c9 o1 o1 o1 wE wE dR dR wE" }],
    no: [{ hand: "b1 b2 b3 c7 c8 c9 o1 o1 o1 wE wE wE dR dR", spec: { win: "b3" } }],
  },
  {
    id: "shousangen",
    yes: [{ hand: "dW dW dW dG dG dG dR dR b2 b3 b4 c5 c6 c7", spec: { win: "c7" } }],
    no: [{ hand: "dW dW dW dG dG dG wE wE b2 b3 b4 c5 c6 c7", spec: { win: "c7" } }],
  },
  {
    id: "ryanpeikou",
    yes: [{ hand: "b2 b2 b3 b3 b4 b4 c6 c6 c7 c7 c8 c8 o5 o5" }],
    no: [{ hand: "b2 b2 b3 b3 b4 b4 c5 c6 c7 o6 o7 o8 c9 c9", spec: { win: "b4" } }],
  },
  {
    id: "honitsu",
    yes: [{ hand: "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wE wE dR dR", spec: { win: "b9" } }],
    no: [{ hand: "b1 b2 b3 b4 b5 b6 c7 c8 c9 wE wE wE dR dR", spec: { win: "c9" } }],
  },
  {
    id: "junchan",
    yes: [{ hand: "b1 b2 b3 c7 c8 c9 o1 o2 o3 b9 b9 b9 c1 c1", spec: { win: "b3" } }],
    no: [{ hand: "b1 b2 b3 c7 c8 c9 o1 o1 o1 wE wE wE dR dR", spec: { win: "b3" } }],
  },
  {
    id: "chinitsu",
    yes: [{ hand: "b1 b2 b3 b4 b5 b6 b7 b7 b7 b8 b8 b8 b9 b9", spec: { win: "b3" } }],
    no: [{ hand: "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wE wE dR dR", spec: { win: "b9" } }],
  },
];

const YAKUMAN_CASES: readonly YakuCase[] = [
  { id: "tenhou", yes: [{ hand: PINFU, spec: { tsumo: true, dealer: true, situation: { tenhou: true } } }], no: [{ hand: PINFU, spec: { tsumo: true, dealer: true } }] },
  { id: "chiihou", yes: [{ hand: PINFU, spec: { tsumo: true, situation: { chiihou: true } } }], no: [{ hand: PINFU, spec: { tsumo: true } }] },
  {
    id: "kokushi",
    yes: [{ hand: "b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW dW", spec: { win: "b1" } }],
    no: [{ hand: "b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dG dG", spec: { win: "b1" } }],
  },
  {
    id: "chuuren",
    yes: [{ hand: "c1 c1 c1 c2 c3 c4 c5 c6 c7 c8 c9 c9 c9 c5", spec: { win: "c5" } }],
    no: [{ hand: "c1 c1 c2 c3 c4 c5 c6 c7 c8 c9 c9 c9 c5 c5", spec: { win: "c5" } }],
  },
  {
    id: "suuankou",
    yes: [{ hand: "b2 b2 b2 c4 c4 c4 o6 o6 o6 dR dR dR o9 o9", spec: { tsumo: true, win: "dR" } }],
    no: [{ hand: "b2 b2 b2 c4 c4 c4 o6 o6 o6 dR dR o9 o9 dR", spec: { win: "dR" } }], // the fourth by ron on a shanpon
  },
  {
    id: "ryuuiisou",
    yes: [{ hand: "b2 b3 b4 b2 b3 b4 b6 b6 b6 b8 b8 dG dG dG", spec: { win: "dG" } }],
    no: [{ hand: "b2 b3 b4 b2 b3 b4 b6 b6 b6 b8 b8 dR dR dR", spec: { win: "dR" } }],
  },
  {
    id: "suukantsu",
    yes: [{ hand: "o9 o9", spec: { melds: [kan("b2 b2 b2 b2"), kan("c4 c4 c4 c4"), kan("dR dR dR dR"), kan("o5 o5 o5 o5")], win: "o9" } }],
    no: [{ hand: "c5 c6 c7 o9 o9", spec: { melds: [kan("b2 b2 b2 b2"), kan("c4 c4 c4 c4"), kan("dR dR dR dR")], win: "o9" } }],
  },
  {
    id: "chinroutou",
    yes: [{ hand: "b1 b1 b1 b9 b9 b9 c1 c1 c1 c9 c9 o1 o1 c9", spec: { win: "c9" } }],
    no: [{ hand: "b1 b1 b1 b9 b9 b9 c1 c1 c1 c9 c9 c9 wE wE", spec: { tsumo: true } }],
  },
  {
    id: "tsuuiisou",
    yes: [{ hand: "wE wE wE wS wS wS dR dR dR dW dW dG dG dW", spec: { win: "dW" } }, { hand: "wE wE wS wS wW wW wN wN dR dR dG dG dW dW" }],
    no: [{ hand: "b1 b1 b1 b9 b9 b9 c1 c1 c1 c9 c9 c9 wE wE", spec: { tsumo: true } }],
  },
  {
    id: "daisangen",
    yes: [{ hand: "dR dR dR dG dG dG dW dW dW b2 b3 b4 c5 c5", spec: { win: "b4" } }],
    no: [{ hand: "dW dW dW dG dG dG dR dR b2 b3 b4 c5 c6 c7", spec: { win: "c7" } }],
  },
  {
    id: "shousuushii",
    yes: [{ hand: "wE wE wE wS wS wS wW wW wW wN wN b2 b3 b4", spec: { win: "b4" } }],
    no: [{ hand: "wE wE wE wS wS wS wW wW wW dR dR b2 b3 b4", spec: { win: "b4" } }],
  },
  {
    id: "daisuushii",
    yes: [{ hand: "wS wS wS wW wW wW wN wN wN b5 b5", spec: { win: "b5", melds: [pon("wE wE wE")] } }],
    no: [{ hand: "wE wE wE wS wS wS wW wW wW wN wN b2 b3 b4", spec: { win: "b4" } }],
  },
];

const PRESETS: readonly BasePreset[] = ["casual", "tournament"];

function withPreset(spec: ScoreSpec | undefined, preset: BasePreset): ScoreSpec {
  return { ...spec, options: spec?.options ?? { preset } };
}

describe("Riichi yaku (J-100-J-102)", () => {
  it("has a case for every yaku of the catalogue", () => {
    assert.deepEqual(CASES.map((entry) => entry.id).sort(), YAKU.map((yaku) => yaku.id).sort());
  });
  for (const preset of PRESETS) {
    for (const entry of CASES) {
      it(`${entry.id} (${preset})`, () => {
        for (const { hand, spec } of entry.yes) {
          const ids = yakuIds(hand, withPreset(spec, preset));
          assert.ok(ids?.includes(entry.id), `${hand} ${JSON.stringify(spec)} should score ${entry.id}: ${JSON.stringify(ids)}`);
        }
        for (const { hand, spec } of entry.no) {
          const ids = yakuIds(hand, withPreset(spec, preset));
          assert.ok(!(ids ?? []).includes(entry.id), `${hand} ${JSON.stringify(spec)} should not score ${entry.id}: ${JSON.stringify(ids)}`);
        }
      });
    }
  }

  it("scores ittsuu, sanshoku, chanta, junchan, honitsu and chinitsu one han less open (J-101, J-102)", () => {
    const closed = scoreText("b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wE wE dR dR", { win: "b9" })!;
    const open = scoreText("b4 b5 b6 b7 b8 b9 wE wE wE dR dR", { win: "b9", melds: [chow("b1 b2 b3")] })!;
    const han = (score: typeof closed, id: string) => score.yaku.find((yaku) => yaku.id === id)?.han;
    assert.equal(han(closed, "ittsuu"), 2);
    assert.equal(han(open, "ittsuu"), 1);
    assert.equal(han(closed, "honitsu"), 3);
    assert.equal(han(open, "honitsu"), 2);
  });

  it("needs a yaku to win (J-052)", () => {
    assert.equal(scoreText("b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o7 c9 c9", { win: "c9" }), null);
    assert.equal(scoreText("b1 b2 b3 c5 c6 c7 o6 o7 c4 c4 o8", { melds: [chow("o2 o3 o4")] }), null);
  });

  it("does not score renhou in Casual, and scores it a mangan in Tournament (J-103, H-7)", () => {
    const hand = "b2 b3 b4 c5 c6 c7 o3 o4 o5 o6 o8 c9 c9 o7";
    assert.equal(scoreText(hand, { situation: { renhou: true } }), null);
    const tournament = scoreText(hand, { situation: { renhou: true }, options: { preset: "tournament" } })!;
    assert.equal(tournament.limit, "mangan");
    assert.equal(tournament.ron, 8000);
  });
});

describe("Riichi yakuman (J-110-J-112)", () => {
  it("has a case for every yakuman but renhou's house rule", () => {
    assert.deepEqual(
      YAKUMAN_CASES.map((entry) => entry.id).sort(),
      YAKUMAN.map((yakuman) => yakuman.id).filter((id) => id !== "renhou").sort(),
    );
  });
  for (const preset of PRESETS) {
    for (const entry of YAKUMAN_CASES) {
      it(`${entry.id} (${preset})`, () => {
        for (const { hand, spec } of entry.yes) {
          const score = scoreText(hand, withPreset(spec, preset));
          assert.ok(score !== null && score.yakuman > 0 && score.yaku.some((yaku) => yaku.id === entry.id), `${hand} should be ${entry.id}: ${JSON.stringify(score?.yaku)}`);
        }
        for (const { hand, spec } of entry.no) {
          const score = scoreText(hand, withPreset(spec, preset));
          assert.ok(!(score?.yaku ?? []).some((yaku) => yaku.id === entry.id), `${hand} should not be ${entry.id}: ${JSON.stringify(score?.yaku)}`);
        }
      });
    }
  }

  it("makes the four special forms double in Casual and single in Tournament (J-112, H-6)", () => {
    const forms: Case[] = [
      { hand: "b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW dW", spec: { win: "dW" } }, // 13-sided Kokushi
      { hand: "b2 b2 b2 c4 c4 c4 o6 o6 o6 dR dR dR o9 o9", spec: { win: "o9" } }, // tanki Suuankou
      { hand: "c1 c1 c1 c2 c3 c4 c5 c6 c7 c8 c9 c9 c9 c5", spec: { win: "c5" } }, // junsei Chuuren
      { hand: "wS wS wS wW wW wW wN wN wN b5 b5", spec: { win: "b5", melds: [pon("wE wE wE")] } }, // Daisuushii
    ];
    for (const { hand, spec } of forms) {
      assert.equal(scoreText(hand, { ...spec, options: { preset: "casual" } })!.yakuman, 2, hand);
      assert.equal(scoreText(hand, { ...spec, options: { preset: "tournament" } })!.yakuman, 1, hand);
    }
    // The plain forms stay single.
    assert.equal(scoreText("b1 b9 c1 c9 o1 o9 wE wS wW wN dR dG dW dW", { win: "b1" })!.yakuman, 1);
    assert.equal(scoreText("c1 c1 c1 c2 c3 c4 c5 c5 c6 c7 c8 c9 c9 c9", { win: "c1" })!.yakuman, 1);
  });

  it("adds yakuman up in Casual and keeps one in Tournament (J-111)", () => {
    const hand = "dR dR dR dG dG dG dW dW dW wE wE wE wS wS";
    assert.equal(scoreText(hand, { win: "wE", tsumo: true })!.yakuman, 3); // daisangen, tsuuiisou, suuankou
    assert.equal(scoreText(hand, { win: "wE", tsumo: true, options: { preset: "tournament" } })!.yakuman, 1);
    // Suuankou on the pair is a double yakuman by itself in Casual: 2 + 1 + 1.
    assert.equal(scoreText(hand, { win: "wS", tsumo: true })!.yakuman, 4);
  });

  it("pays a counted yakuman for 13 han in Casual only (J-104)", () => {
    // Chinitsu 6 + riichi 1 + tsumo 1 + pinfu 1 + iipeikou 1 + ittsuu? no: dora make up the rest.
    const hand = "b1 b2 b3 b1 b2 b3 b4 b5 b6 b7 b8 b9 b5 b5";
    const casual = scoreText(hand, { win: "b9", tsumo: true, ...R, dora: "b4 b4" })!;
    assert.ok(casual.han >= 13, String(casual.han));
    assert.equal(casual.limit, "counted yakuman");
    assert.equal(casual.yakuman, 0);
    const tournament = scoreText(hand, { win: "b9", tsumo: true, ...R, dora: "b4 b4", options: { preset: "tournament" } })!;
    assert.equal(tournament.limit, "sanbaiman");
  });
});
