/**
 * The Riichi table's own screens, as data: the tenbou counters, the red fives'
 * order in a hand, the dora bar's facts and the result card's face, built from
 * the review boards' real engine hands (`src/table/scenarios.ts`).
 */

// Registers the styles: this module runs the turn engine directly.
import "../../src/core/styles/index.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildScenario } from "../../src/table/scenarios.ts";
import { statePayload } from "../../src/table/session.ts";
import type { Seat } from "../../src/table/local.ts";

const { TENBOU, TENBOU_CLASSIC, TENBOU_COLOURED, counterSet, countersFor, exchangePlan, startingPoints, stickColor } = await import("../../app/src/sticks.ts");
const { tenbouBody, tenbouDots, tenbouValues } = await import("../../app/src/tenbou.ts");
const { tileOrder } = await import("../../app/src/tile-order.ts");
const { barFacts, furitenCard } = await import("../../app/src/riichi-facts.ts");
const { lockedThrow } = await import("../../app/src/riichi-lock.ts");
const { sidewaysAt } = await import("../../app/src/riichi-facts.ts");
const { riichiFace, riichiTitle, valueWords } = await import("../../app/src/result-riichi.ts");

const NAME: Record<Seat, string> = { E: "East", S: "South", W: "West", N: "North" };
const name = (seat: Seat) => NAME[seat];

type Board = ReturnType<typeof statePayload>;
const boards = new Map<string, Board>();
function board(scenario: "ritable" | "riichi" | "riresult" | "ridouble" | "ridraw" | "rilocked" | "ritsumo"): Board {
  let payload = boards.get(scenario);
  if (payload === undefined) {
    payload = statePayload({ ...buildScenario(scenario), id: scenario });
    boards.set(scenario, payload);
  }
  return payload;
}

describe("Riichi's point sticks", () => {
  it("are the classic tenbou with no 500, a Casual player's 25,000", () => {
    assert.deepEqual(
      (TENBOU as { value: number; color: string; count: number }[]).map(({ value, color, count }) => [value, color, count]),
      [
        [10000, "ivory", 1],
        [5000, "ivory", 2],
        [1000, "ivory", 4],
        [100, "ivory", 10],
      ],
    );
    assert.equal(counterSet("riichi"), TENBOU);
    assert.equal(counterSet("riichi", "classic"), TENBOU_CLASSIC);
    assert.equal(startingPoints("riichi"), 25000);
    assert.equal(stickColor(10000, TENBOU), "ivory");
    assert.throws(() => stickColor(500, TENBOU), /no counter/, "the classic set has no 500");
    assert.throws(() => stickColor(10000), /no counter/, "the Western sticks have no 10,000");
  });

  it("are the club colours in the coloured look, with a green 500 and the white 100", () => {
    const coloured = counterSet("riichi", "coloured");
    assert.equal(coloured, TENBOU_COLOURED);
    assert.deepEqual(
      coloured.map(({ value, color }) => [value, color]),
      [
        [10000, "red"],
        [5000, "yellow"],
        [1000, "blue"],
        [500, "green"],
        [100, "ivory"],
      ],
    );
    assert.equal(coloured.reduce((sum, counter) => sum + counter.value * counter.count, 0), 25000);
    assert.equal(counterSet("western", "coloured"), counterSet("western"), "the look is Riichi's alone");
  });

  it("show a payment in the fewest sticks, and a hand's exchange from its ledger", () => {
    assert.deepEqual(countersFor(12600, TENBOU), [10000, 1000, 1000, 100, 100, 100, 100, 100, 100]);
    assert.deepEqual(countersFor(1300, TENBOU), [1000, 100, 100, 100]);
    assert.deepEqual(countersFor(12600, TENBOU_COLOURED), [10000, 1000, 1000, 500, 100]);
    const { view } = board("riresult");
    for (const set of [TENBOU_CLASSIC, TENBOU_COLOURED]) {
      const plan = exchangePlan(view.ledger, set);
      assert.ok(plan.length >= 1);
      for (const phase of plan) for (const transfer of phase.transfers) assert.equal(transfer.sticks.reduce((sum, value) => sum + value, 0), transfer.points, "every payment is a multiple of 100");
    }
  });
});

describe("the marks on a tenbou", () => {
  const at = (value: number, look: "classic" | "coloured") => tenbouDots(value, look);
  const tones = (dots: { tone: string }[]) => [...new Set(dots.map((dot) => dot.tone))].sort();

  it("are dots in the patterns of the real sticks, and never a number", () => {
    // Classic: 100 eight black dots in two columns of four; 1,000 one red dot; 5,000 five red; 10,000 seven red between two dark end dots.
    assert.equal(at(100, "classic").length, 8);
    assert.deepEqual(tones(at(100, "classic")), ["black"]);
    assert.deepEqual(new Set(at(100, "classic").map((dot) => dot.v)).size, 2);
    assert.equal(at(1000, "classic").length, 1);
    assert.deepEqual(tones(at(1000, "classic")), ["red"]);
    assert.equal(at(5000, "classic").length, 5);
    assert.deepEqual(tones(at(5000, "classic")), ["red"]);
    const tenThousand = at(10000, "classic");
    assert.equal(tenThousand.length, 9);
    assert.deepEqual(tones(tenThousand), ["dark", "red"]);
    assert.equal(tenThousand.filter((dot) => dot.tone === "dark").length, 2, "two end dots");
    assert.equal(tenThousand.filter((dot) => dot.tone === "red").length, 7);
    // Coloured: the same patterns in white (orange on the yellow); the 100 is the white classic stick; the 500 is the green one with eight white dots.
    assert.deepEqual(tones(at(10000, "coloured")), ["white"]);
    assert.equal(at(10000, "coloured").length, 9);
    assert.deepEqual(tones(at(5000, "coloured")), ["orange"]);
    assert.equal(at(5000, "coloured").length, 5);
    assert.deepEqual(tones(at(1000, "coloured")), ["white"]);
    assert.equal(at(1000, "coloured").length, 1);
    assert.equal(at(500, "coloured").length, 8);
    assert.deepEqual(tones(at(500, "coloured")), ["white"]);
    assert.deepEqual(at(100, "coloured"), at(100, "classic"));
    assert.deepEqual([10000, 5000, 1000, 500, 100].map((value) => tenbouBody(value, "coloured")), ["red", "yellow", "blue", "green", "ivory"]);
    assert.deepEqual([10000, 5000, 1000, 100].map((value) => tenbouBody(value, "classic")), ["ivory", "ivory", "ivory", "ivory"]);
    assert.throws(() => tenbouDots(200, "classic"), /no tenbou/);
  });

  it("keep every dot on its stick, the end dots near the ends of a longer stick", () => {
    for (const look of ["classic", "coloured"] as const) {
      for (const value of tenbouValues(look)) {
        for (const aspect of [5, 7, 12]) {
          for (const dot of tenbouDots(value, look, aspect)) {
            assert.ok(Math.abs(dot.v) + dot.r <= 0.5, `${value} ${look}: a dot stays within the stick's width`);
            assert.ok(Math.abs(dot.u) + dot.r <= aspect / 2, `${value} ${look}: a dot stays on the stick`);
          }
        }
      }
    }
    const short = Math.max(...tenbouDots(10000, "classic", 6).map((dot) => dot.u));
    const long = Math.max(...tenbouDots(10000, "classic", 12).map((dot) => dot.u));
    assert.ok(long > short);
  });
});

describe("a red five in the hand", () => {
  it("sorts beside the plain five, just before it", () => {
    for (const suit of ["b", "c", "o"]) {
      assert.ok(tileOrder(`${suit}4`) < tileOrder(`${suit}0`));
      assert.ok(tileOrder(`${suit}0`) < tileOrder(`${suit}5`));
    }
  });
});

/** A payload whose Riichi table says the seat is furiten for `why`; `riichi` marks the seat as in riichi. */
function furitenPayload(why: { discards?: string[]; waits?: string[]; temporary?: boolean; riichi?: boolean }, inRiichi = false): Board {
  const table = board("ritable");
  return {
    ...table,
    view: {
      ...table.view,
      styleTable: {
        ...(table.view.styleTable ?? {}),
        furiten: true,
        riichi: inRiichi ? { [table.seat]: {} } : {},
        furitenWhy: { discards: [], waits: ["o5", "o8"], temporary: false, riichi: false, ...why },
      },
    },
  } as Board;
}

const flat = (lines: readonly (readonly (string | { tile: string })[])[]) =>
  lines.map((line) => line.map((part) => (typeof part === "string" ? part : `[${part.tile}]`)).join(""));

describe("the furiten card", () => {
  it("has nothing when you are not furiten, or at another style's table", () => {
    assert.equal(furitenCard(board("ritable")), null);
    assert.equal(furitenCard({ ...furitenPayload({ temporary: true }), style: "western" } as Board), null);
  });

  it("a discarded wait: names the waits and the thrown tile, and says to change the wait", () => {
    const card = furitenCard(furitenPayload({ discards: ["o8"] }))!;
    assert.deepEqual(flat(card.why), ["You wait on [o5][o8] and have already thrown [o8]."]);
    assert.deepEqual(flat(card.out), ["Change your hand so you no longer wait on [o8]."]);
    assert.match(card.means, /cannot win by Ron.*still win by Tsumo/);
  });

  it("a passed tile: ends with your next discard", () => {
    const card = furitenCard(furitenPayload({ temporary: true }))!;
    assert.match(flat(card.why)[0]!, /would have won went by/);
    assert.deepEqual(flat(card.out), ["It ends as soon as you discard your next tile."]);
  });

  it("a passed tile after riichi, and a discarded wait in riichi: for the whole hand, no way out", () => {
    const after = furitenCard(furitenPayload({ riichi: true }, true))!;
    assert.match(flat(after.why)[0]!, /after you declared Riichi/);
    assert.deepEqual(flat(after.out), ["You are in Riichi, so this lasts until the hand ends."]);
    const locked = furitenCard(furitenPayload({ discards: ["o8"] }, true))!;
    assert.deepEqual(flat(locked.out), ["You are in Riichi, so this lasts until the hand ends."]);
  });

  it("tells every way that holds at once; a red five shows as its plain five", () => {
    const card = furitenCard(furitenPayload({ discards: ["o0", "o5"], waits: ["o5"], temporary: true }))!;
    assert.equal(card.why.length, 2);
    assert.equal(card.out.length, 2);
    assert.deepEqual(flat(card.why).slice(0, 1), ["You wait on [o5] and have already thrown [o5]."]);
  });

  it("never shows a rule id or a Western word", () => {
    for (const why of [{ discards: ["o8"] }, { temporary: true }, { riichi: true }]) {
      const card = furitenCard(furitenPayload(why))!;
      const text = [...flat(card.why), card.means, ...flat(card.out)].join(" ");
      assert.doesNotMatch(text, /\b[JHRS]-\d|Mah ?jong|Zimo|Mahjong/i);
    }
  });
});

describe("the Riichi bar", () => {
  it("says the dora indicator, and who is in riichi", () => {
    const table = board("ritable");
    const facts = barFacts(table)!;
    assert.ok(facts.indicators.length >= 1, "the first dora indicator is turned");
    assert.equal(facts.honba, 0);
    assert.equal(facts.furiten, false);
    const locked = barFacts(board("rilocked"))!;
    assert.ok(locked.riichi.includes(board("rilocked").seat), "you are in riichi");
    assert.ok(locked.deposits >= 1, "your 1,000 is on the table");
  });

  it("has nothing to say at another style's table", () => {
    const western = { ...board("ritable"), style: "western" } as Board;
    assert.equal(barFacts(western), null);
  });
});

describe("the Riichi result card", () => {
  it("shows the winner's points, the yaku and who paid", () => {
    const payload = board("riresult");
    const outcome = payload.outcome!;
    const face = riichiFace({ outcome, dealer: "E", name, cite: false, pages: "" });
    assert.ok(face.figure !== null);
    assert.equal(face.figure!.unit, "points");
    assert.ok(face.chips.length >= 1, "a chip for each yaku");
    assert.ok(face.chips.some((chip) => chip.text === "Ura dora"), "the ura dora counts as a chip");
    assert.match(face.payLine ?? "", /receives? [\d,]+ from /);
    assert.ok(face.sheet !== null);
    assert.equal(riichiTitle(outcome), valueWords((outcome.details as { wins: Parameters<typeof valueWords>[0][] }).wins[0]!));
  });

  it("names both winners of a double ron", () => {
    const outcome = board("ridouble").outcome!;
    const face = riichiFace({ outcome, dealer: "E", name, cite: false, pages: "" });
    assert.match(face.callout ?? "", /both win on this discard/);
  });

  it("says who was ready at a drawn hand", () => {
    const outcome = board("ridraw").outcome!;
    const face = riichiFace({ outcome, dealer: "E", name, cite: false, pages: "" });
    assert.equal(face.figure, null);
    assert.match(face.callout ?? "", /ready/);
    assert.ok((outcome.hands ?? []).length > 0, "the shown ready hands come with the result");
  });

  it("shows players no rule ids or other internal names, on the card or in the sheet", () => {
    for (const scenario of ["riresult", "ridouble", "ridraw"] as const) {
      const outcome = board(scenario).outcome!;
      const face = riichiFace({ outcome, dealer: "E", name, cite: true, pages: "" });
      const words = JSON.stringify(face);
      assert.doesNotMatch(words, /\b[JHRS]-\d{2,3}\b/, `${scenario}: no rule ids`);
      assert.doesNotMatch(words, /riichi:|singapore:|undefined|\[object/, `${scenario}: no technical names`);
      for (const section of face.sheet?.sections ?? []) for (const row of section.rows) assert.equal(row.cite, "", `${scenario}: ${row.what} carries no citation`);
    }
  });

  it("speaks to the player as \"you\"", () => {
    const outcome = board("riresult").outcome!;
    const face = riichiFace({ outcome, dealer: "E", name: (seat) => (seat === "E" ? "You" : NAME[seat]), cite: false, pages: "" });
    assert.match(face.payLine ?? "", /^You receive/);
    assert.ok(face.badges.every((badge) => !/\bYou deals\b/.test(badge)), "no 'You deals'");
  });
});

describe("the locked hand", () => {
  it("throws the drawn tile for you when nothing else is on offer", () => {
    const locked = board("rilocked");
    const throws = locked.legalActions.filter((action) => action.type === "Discard");
    assert.ok(throws.length >= 1);
    const drawn = locked.view.lastDraw?.tile;
    const thrown = lockedThrow(locked, throws);
    assert.ok(thrown !== null && thrown.type === "Discard" && thrown.tile === drawn, "the drawn tile is thrown");
  });

  it("still asks when a concealed kong or a win is on offer", () => {
    const locked = board("rilocked");
    assert.ok(locked.legalActions.some((action) => action.type === "ConcealedKong"), "the board offers the kong");
    assert.equal(lockedThrow(locked, locked.legalActions), null);
    const tsumo = board("ritsumo");
    assert.equal(lockedThrow(tsumo, tsumo.legalActions), null);
  });

  it("is only for a seat that is in riichi, at a Riichi table", () => {
    const table = board("ritable");
    assert.equal(lockedThrow(table, table.legalActions.filter((action) => action.type === "Discard")), null, "not in riichi: you choose the throw");
    const western = { ...board("rilocked"), style: "western" } as Board;
    assert.equal(lockedThrow(western, western.legalActions.filter((action) => action.type === "Discard")), null);
  });
});

describe("the riichi tile turned sideways", () => {
  it("is the discard the engine recorded for each seat in riichi", () => {
    const locked = board("rilocked");
    const at = sidewaysAt(locked);
    const mine = locked.table.find((entry) => entry.seat === locked.seat)!;
    assert.ok(typeof at[locked.seat] === "number" && at[locked.seat]! < mine.discards.length, "your riichi discard is one of your discards");
    for (const entry of locked.table) {
      if (at[entry.seat] !== undefined) assert.ok(at[entry.seat]! < entry.discards.length);
    }
  });

  it("is the last discard while the declaration has not stood, and none at another table", () => {
    const locked = board("rilocked");
    const table = (locked.view.styleTable ?? {}) as { riichi?: Record<string, unknown> };
    const declaring = { ...locked, view: { ...locked.view, styleTable: { ...table, riichi: {}, declaring: locked.seat } } } as Board;
    const mine = declaring.table.find((entry) => entry.seat === locked.seat)!;
    assert.equal(sidewaysAt(declaring)[locked.seat], mine.discards.length - 1);
    assert.deepEqual(sidewaysAt({ ...locked, style: "western" } as Board), {});
    assert.deepEqual(sidewaysAt(board("ritable")), {}, "nobody in riichi: nothing turned");
  });
});
