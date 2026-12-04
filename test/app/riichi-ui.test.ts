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

const { TENBOU, counterSet, countersFor, exchangePlan, startingPoints, stickColor, counterLabel } = await import("../../app/src/sticks.ts");
const { tileOrder } = await import("../../app/src/tile-order.ts");
const { barFacts } = await import("../../app/src/riichi-facts.ts");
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
  it("are the tenbou, a Casual player's 25,000", () => {
    assert.deepEqual(
      (TENBOU as { value: number; color: string; count: number }[]).map(({ value, color, count }) => [value, color, count]),
      [
        [10000, "purple", 1],
        [5000, "red", 1],
        [1000, "blue", 4],
        [500, "green", 8],
        [100, "yellow", 20],
      ],
    );
    assert.equal(counterSet("riichi"), TENBOU);
    assert.equal(startingPoints("riichi"), 25000);
    assert.equal(stickColor(10000, TENBOU), "purple");
    assert.equal(counterLabel(5000, TENBOU), "5000");
    assert.throws(() => stickColor(10000), /no counter/, "the Western sticks have no 10,000");
  });

  it("show a payment in the fewest sticks, and a hand's exchange from its ledger", () => {
    assert.deepEqual(countersFor(12600, TENBOU), [10000, 1000, 1000, 500, 100]);
    assert.deepEqual(countersFor(1300, TENBOU), [1000, 100, 100, 100]);
    const { view } = board("riresult");
    const plan = exchangePlan(view.ledger, TENBOU);
    assert.ok(plan.length >= 1);
    for (const phase of plan) for (const transfer of phase.transfers) assert.equal(transfer.sticks.reduce((sum, value) => sum + value, 0), transfer.points, "every payment is a multiple of 100");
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
