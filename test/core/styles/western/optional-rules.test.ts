/**
 * The four Companion optional rules (rules/RULES.md Part III §5, readings in
 * rules/archive/ASSUMPTIONS.md, "The Companion over the Illustrated"), each
 * off by default:
 *
 *   C1  no Goulash after a drawn hand            [C p. 62]
 *   C2  no same special hand twice in a row      [C p. 62]
 *   C5  East once per player, four hands a round [C p. 55]
 *   C6  no one-suit double when fishing          [C p. 55]
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  EAST_ONCE_PER_PLAYER,
  FISHING_NO_ONE_SUIT_DOUBLE,
  NO_GOULASH_AFTER_DRAW,
  NO_SAME_SPECIAL_TWICE,
  closestHands,
  fishingValueFor,
  handIsComplete,
  nextHand,
  situationFor,
  viewFor,
  waitsOf,
} from "../../../../src/core/game/index.ts";
import { planGoals } from "../../../../src/core/styles/western/game/bot/plan.ts";
import { fixture, play } from "../../../helpers/game-fixture.ts";

// Five Odd Honours (C p. 11), a special hand at half limit.
const FIVE_ODD_HONOURS = "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW wN dR";
const FIVE_ODD_WAITING = "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW wN";
const OTHERS = {
  S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 dR dR dG dG",
  W: "b2 b3 b5 b6 c1 c2 c3 c4 c6 c7 o4 o5 o6",
  N: "c1 c2 c3 c4 c6 o4 o5 o6 o7 o8 wS wW dW",
};
const WALL: readonly string[] = Array.from({ length: 40 }, (_, index) => ["c6", "o7", "dW", "c3"][index % 4]!);

/** `seat` holds Five Odd Honours with its last tile drawn; nobody else does. */
function selfDrawnFiveOdd(seat: "E" | "S", extra: Parameters<typeof fixture>[0] = {}) {
  const other = seat === "E" ? "S" : "E";
  return fixture({
    hands: { [seat]: FIVE_ODD_HONOURS, [other]: OTHERS.S, W: OTHERS.W, N: OTHERS.N },
    wall: WALL,
    phase: "discard",
    turn: seat,
    lastDraw: { seat, tile: "dR", end: "front" },
    ...extra,
  });
}

describe("optional rule C1: no Goulash after a drawn hand (C p. 62)", () => {
  const drawn = (excludedHands?: readonly string[], extra: Parameters<typeof fixture>[0] = {}) =>
    play(
      fixture({ dealer: "E", wall: [], phase: "draw", turn: "S", ...(excludedHands ? { excludedHands } : {}), ...extra }),
      { type: "Draw", seat: "S" },
    ).state;

  it("is off by default: a drawn hand is followed by a Goulash, East keeping the deal", () => {
    const state = drawn();
    assert.equal(state.result?.kind, "drawn");
    assert.equal(state.result?.goulash, true);
    assert.equal(state.result?.nextDealer, "E");
    assert.equal(nextHand(state).state.goulash, true);
  });

  it("is off by default: a drawn Goulash is followed by another Goulash, and the deal passes", () => {
    const state = drawn(undefined, { goulash: true, drawRepeatUsed: true });
    assert.equal(state.result?.goulash, true);
    assert.equal(state.result?.nextDealer, "S");
  });

  it("deals an ordinary hand instead, and East keeps the deal (I p. 22)", () => {
    const state = drawn([NO_GOULASH_AFTER_DRAW]);
    assert.equal(state.result?.goulash, false);
    assert.equal(state.result?.nextDealer, "E");
    const next = nextHand(state).state;
    assert.equal(next.goulash, false);
    assert.equal(next.phase, "discard", "no Goulash exchange: East starts the hand at once");
    assert.equal(next.dealer, "E");
    assert.deepEqual(next.excludedHands, [NO_GOULASH_AFTER_DRAW], "the rule is kept for the next hand");
  });

  it("still lets East repeat only once: a second drawn hand passes the deal", () => {
    const state = drawn([NO_GOULASH_AFTER_DRAW], { drawRepeatUsed: true });
    assert.equal(state.result?.nextDealer, "S");
    assert.equal(state.result?.goulash, false);
  });
});

describe("optional rule C2: no same special hand twice in a row (C p. 62)", () => {
  const ON = [NO_SAME_SPECIAL_TWICE];
  const WON_BY_E = { seat: "E", patternId: "five-odd-honours" } as const;

  it("is off by default: the winner of a special hand may win with it again", () => {
    const state = selfDrawnFiveOdd("E", { lastSpecialWin: WON_BY_E });
    assert.equal(handIsComplete(state, "E", "dR")?.winning?.pattern.id, "five-odd-honours");
  });

  it("bars the win, the wait and the hint for that seat only", () => {
    const state = selfDrawnFiveOdd("E", { excludedHands: ON, lastSpecialWin: WON_BY_E });
    assert.equal(handIsComplete(state, "E", "dR"), null, "no win");
    const waiting = fixture({
      hands: { E: FIVE_ODD_WAITING, ...OTHERS },
      wall: WALL,
      phase: "draw",
      turn: "E",
      excludedHands: ON,
      lastSpecialWin: WON_BY_E,
    });
    assert.ok(!waitsOf(waiting, "E").some((tile) => tile.startsWith("d")), "no wait on the dragons");
    assert.equal(fishingValueFor(waiting, "E", ["dR"]), null, "no fishing hand");
    const view = viewFor(waiting, "E");
    const open = viewFor({ ...waiting, excludedHands: undefined, lastSpecialWin: undefined }, "E");
    assert.ok(closestHands(open, 80).some((hand) => hand.pattern === "five-odd-honours"), "the hand is hinted when nothing bars it");
    assert.ok(view.excludedHands.includes("five-odd-honours"), "the view leaves it out for this seat");
    assert.ok(closestHands(view, 80).every((hand) => hand.pattern !== "five-odd-honours"), "not hinted");
    assert.ok(planGoals(situationFor(view, "E")).every((goal) => goal.pattern !== "five-odd-honours"), "not in the bot's plans");
    assert.ok(viewFor(waiting, "S").excludedHands.every((id) => id !== "five-odd-honours"), "another seat's view is unchanged");
  });

  it("is refused at the table: the Win action is not offered or accepted", () => {
    const state = selfDrawnFiveOdd("E", { excludedHands: ON, lastSpecialWin: WON_BY_E });
    assert.ok(!viewFor(state, "E").legalActions.some((action) => action.type === "Win"));
  });

  it("lets another seat win with the same hand", () => {
    const state = selfDrawnFiveOdd("S", { excludedHands: ON, lastSpecialWin: WON_BY_E });
    assert.equal(handIsComplete(state, "S", "dR")?.winning?.pattern.id, "five-odd-honours");
    assert.ok(viewFor(state, "S").legalActions.some((action) => action.type === "Win"));
  });

  it("bars only that special hand: an ordinary hand still wins", () => {
    const ordinary = fixture({
      hands: { E: "b2 b3 b4 b3 b3 b3 b5 b5 b5 b6 b6 b6 b7 b7", ...OTHERS },
      wall: WALL,
      phase: "discard",
      turn: "E",
      lastDraw: { seat: "E", tile: "b7", end: "front" },
      excludedHands: ON,
      lastSpecialWin: WON_BY_E,
    });
    assert.ok(handIsComplete(ordinary, "E", "b7") !== null);
  });

  it("remembers a special win, and forgets it after an ordinary win or a drawn hand", () => {
    const won = play(selfDrawnFiveOdd("E", { excludedHands: ON }), { type: "Win", seat: "E", kind: "self-drawn" }).state;
    assert.deepEqual(won.lastSpecialWin, WON_BY_E);
    // The next hand keeps it, so E cannot win it again...
    const next = nextHand(won).state;
    assert.deepEqual(next.lastSpecialWin, WON_BY_E);

    const ordinary = fixture({
      hands: { E: "b2 b3 b4 b3 b3 b3 b5 b5 b5 b6 b6 b6 b7 b7", ...OTHERS },
      wall: WALL,
      phase: "discard",
      turn: "E",
      lastDraw: { seat: "E", tile: "b7", end: "front" },
      excludedHands: ON,
      lastSpecialWin: { seat: "S", patternId: "five-odd-honours" },
    });
    assert.equal(play(ordinary, { type: "Win", seat: "E", kind: "self-drawn" }).state.lastSpecialWin, undefined);

    const drawn = play(
      fixture({ wall: [], phase: "draw", turn: "S", excludedHands: ON, lastSpecialWin: WON_BY_E }),
      { type: "Draw", seat: "S" },
    ).state;
    assert.equal(drawn.lastSpecialWin, undefined);
  });

  it("records nothing with the rule off", () => {
    const won = play(selfDrawnFiveOdd("E"), { type: "Win", seat: "E", kind: "self-drawn" }).state;
    assert.equal(won.lastSpecialWin, undefined);
  });
});

describe("optional rule C5: East once per player (C p. 55)", () => {
  const ON = [EAST_ONCE_PER_PLAYER];
  const eastWins = (excludedHands?: readonly string[]) =>
    play(selfDrawnFiveOdd("E", excludedHands ? { excludedHands } : {}), { type: "Win", seat: "E", kind: "self-drawn" }).state;
  const drawn = (excludedHands?: readonly string[], extra: Parameters<typeof fixture>[0] = {}) =>
    play(fixture({ dealer: "E", wall: [], phase: "draw", turn: "S", ...(excludedHands ? { excludedHands } : {}), ...extra }), {
      type: "Draw",
      seat: "S",
    }).state;

  it("is off by default: East keeps the deal after winning", () => {
    assert.equal(eastWins().result?.nextDealer, "E");
  });

  it("passes the deal after East wins", () => {
    assert.equal(eastWins(ON).result?.nextDealer, "S");
  });

  it("passes the deal after another seat wins, as always", () => {
    const state = play(selfDrawnFiveOdd("S", { excludedHands: ON }), { type: "Win", seat: "S", kind: "self-drawn" }).state;
    assert.equal(state.result?.nextDealer, "S");
  });

  it("plays the Goulash after a draw with the same East (R-101), then passes the deal", () => {
    const afterDraw = drawn(ON);
    assert.equal(afterDraw.result?.nextDealer, "E");
    assert.equal(afterDraw.result?.goulash, true);
    const goulash = nextHand(afterDraw).state;
    assert.equal(goulash.goulash, true);
    assert.equal(goulash.dealer, "E");
    // The Goulash is drawn too: the deal passes (R-101).
    assert.equal(drawn(ON, { goulash: true, drawRepeatUsed: true }).result?.nextDealer, "S");
    // The Goulash is won by East: the deal passes now, where it would stay without the rule.
    const won = play(
      fixture({
        hands: { E: FIVE_ODD_HONOURS, ...OTHERS },
        wall: WALL,
        phase: "discard",
        turn: "E",
        lastDraw: { seat: "E", tile: "dR", end: "front" },
        goulash: true,
        excludedHands: ON,
      }),
      { type: "Win", seat: "E", kind: "self-drawn" },
    ).state;
    assert.equal(won.result?.nextDealer, "S");
  });

  it("with C1 also on, passes the deal straight after the drawn hand", () => {
    const state = drawn([EAST_ONCE_PER_PLAYER, NO_GOULASH_AFTER_DRAW]);
    assert.equal(state.result?.nextDealer, "S");
    assert.equal(state.result?.goulash, false);
  });
});

describe("optional rule C6: no one-suit double when fishing (C p. 55)", () => {
  // One suit, no Winds or Dragons: three doubles (j), one tile short of Mah Jong.
  const ONE_SUIT = "b2 b3 b4 b3 b3 b3 b5 b5 b5 b6 b6 b6 b7";
  const waiting = (hand: string, excludedHands?: readonly string[]) =>
    fixture({ hands: { E: hand, ...OTHERS }, wall: WALL, phase: "draw", turn: "E", ...(excludedHands ? { excludedHands } : {}) });

  it("scores the one-suit doubles in a fishing hand by default", () => {
    const fish = fishingValueFor(waiting(ONE_SUIT), "E", ["b7"]);
    assert.ok(fish !== null);
    const without = fishingValueFor(waiting(ONE_SUIT, [FISHING_NO_ONE_SUIT_DOUBLE]), "E", ["b7"]);
    assert.ok(without !== null);
    // The fishing figure is the hand's score without the 20 for Mah Jong; (j) is three doubles of it.
    assert.equal(fish.value, (without.value ?? 0) * 8);
  });

  it("leaves a fishing hand that is no one-suit hand alone", () => {
    const plain = fishingValueFor(waiting(FIVE_ODD_WAITING), "E", ["dR"]);
    assert.equal(plain?.tier, "half");
    assert.deepEqual(fishingValueFor(waiting(FIVE_ODD_WAITING, [FISHING_NO_ONE_SUIT_DOUBLE]), "E", ["dR"]), plain);
  });

  it("keeps the one-suit doubles in a winning hand", () => {
    const won = (excludedHands?: readonly string[]) =>
      handIsComplete(
        fixture({
          hands: { E: `${ONE_SUIT} b7`, ...OTHERS },
          wall: WALL,
          phase: "discard",
          turn: "E",
          lastDraw: { seat: "E", tile: "b7", end: "front" },
          ...(excludedHands ? { excludedHands } : {}),
        }),
        "E",
        "b7",
      );
    const plain = won();
    const ruled = won([FISHING_NO_ONE_SUIT_DOUBLE]);
    assert.ok(plain !== null && ruled !== null);
    assert.ok(plain.items?.some((item) => item.id === "pure"), "the winning hand scores (j)");
    assert.deepEqual(ruled.items, plain.items);
    assert.equal(ruled.points, plain.points);
  });
});
