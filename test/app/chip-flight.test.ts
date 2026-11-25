/**
 * Singapore's instant payments flown as chips (`app/src/chip-flight.ts`):
 * each payer's share in the fewest chips, thrown one after another, the
 * payers a little apart, and the chips stacked in a pile in landing order.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { flightPlan, pileSpot } = await import("../../app/src/chip-flight.ts");
const { CHIPS } = await import("../../app/src/sticks.ts");

const still = () => 0.5;

describe("chip flights", () => {
  it("throw each payer's share in the fewest chips, and nothing more", () => {
    const legs = flightPlan(
      [
        { from: "S", points: 4 },
        { from: "W", points: 4 },
        { from: "N", points: 12 },
      ],
      CHIPS,
      { random: still },
    );
    const by = (seat: string) => legs.filter((leg) => leg.from === seat).map((leg) => leg.value);
    assert.deepEqual(by("S"), [1, 1, 1, 1]);
    assert.deepEqual(by("W"), [1, 1, 1, 1]);
    assert.deepEqual(by("N"), [10, 1, 1]);
    assert.equal(legs.reduce((sum, leg) => sum + leg.value, 0), 20);
  });

  it("start the payers apart and keep the pile in landing order", () => {
    const legs = flightPlan(
      [
        { from: "S", points: 2 },
        { from: "W", points: 2 },
      ],
      CHIPS,
      { random: still },
    );
    for (let index = 1; index < legs.length; index++) assert.ok(legs[index]!.delay >= legs[index - 1]!.delay);
    assert.ok(legs.find((leg) => leg.from === "W")!.delay > 0, "the second payer starts later");
    assert.deepEqual(
      legs.map((leg) => leg.rest),
      legs.map((_, index) => pileSpot(index, still)),
    );
  });

  it("follow the table's pace, and draw no more than two dozen chips", () => {
    const slow = flightPlan([{ from: "S", points: 3 }], CHIPS, { scale: (ms) => ms * 2, random: still });
    const quick = flightPlan([{ from: "S", points: 3 }], CHIPS, { random: still });
    assert.equal(slow[2]!.delay, quick[2]!.delay * 2);
    assert.equal(flightPlan([{ from: "S", points: 49 }, { from: "W", points: 49 }, { from: "N", points: 49 }], CHIPS).length, 24);
  });

  it("stack the pile upwards in short columns", () => {
    assert.ok(pileSpot(1, still).y < pileSpot(0, still).y);
    assert.notEqual(pileSpot(5, still).x, pileSpot(0, still).x);
  });
});
