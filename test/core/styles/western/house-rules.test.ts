/**
 * The hand sets (all, Companion, Companion with pictures, Rare): the hands a set leaves
 * out are no hand for the scorer, the waits, the bots' plans or the closest-hands
 * helper alike.
 *
 * A left-out hand is no hand at all unless the tiles also make another one:
 * four pungs in three suits are a Mixed Pung and nothing else, so under the
 * house rule they are neither a win nor a wait.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  closestHands,
  handIsComplete,
  newGame,
  nextHand,
  replaySteps,
  serialize,
  situationFor,
  stepsFromEvents,
  viewFor,
  fishingValueFor,
  GOULASH_NO_HALF_LIMIT,
  waitsOf,
} from "../../../../src/core/game/index.ts";
import { NO_CHOWS, tierExclusion } from "../../../../src/core/styles/western/match.ts";
import { planGoals } from "../../../../src/core/styles/western/game/bot/plan.ts";
import { createHand } from "../../../../src/core/kernel/hand.ts";
import {
  COMPANION_UNILLUSTRATED_HANDS,
  EASY_MIXED_HANDS,
  HAND_SET_EXCLUDED,
  HAND_SETS,
  ILLUSTRATED_ONLY_HANDS,
  PATTERNS,
} from "../../../../src/core/styles/western/patterns/table.ts";
import { scoreHand } from "../../../../src/core/styles/western/score.ts";
import { fixture } from "../../../helpers/game-fixture.ts";

const OTHERS = {
  S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 dR dR dG dG",
  W: "b2 b3 b5 b6 c1 c2 c3 c4 c6 c7 o4 o5 o6",
  N: "c1 c2 c3 c4 c6 o4 o5 o6 o7 o8 wS wW dW",
};
const LONG_WALL: readonly string[] = Array.from(
  { length: 60 },
  (_, index) => ["c6", "o7", "dW", "c3", "o5", "wN"][index % 6]!,
);

// Mixed Pung (I p. 30): four pungs and a pair, every tile from the wall.
const MIXED_PUNG = "b1 b1 b1 c5 c5 c5 o9 o9 o9 wE wE wE b4 b4";
const MIXED_PUNG_WAITING = "b1 b1 b1 c5 c5 c5 o9 o9 o9 wE wE b4 b4";
// Buried Treasure (I p. 38): one suit, chows and a pair, every tile from the wall.
const BURIED_TREASURE = "o2 o3 o4 o3 o4 o5 o6 o7 o8 o6 o7 o8 o9 o9";

describe("hand sets", () => {
  it("leaves out exactly the hands the Companion does not print", () => {
    // rules/AUDIT.md "Missing from the table": I p. 38 hand 11, and the two on I p. 30.
    assert.deepEqual([...ILLUSTRATED_ONLY_HANDS].sort(), ["all-kong", "buried-treasure", "mixed-pung"]);
    for (const id of ILLUSTRATED_ONLY_HANDS) {
      assert.ok(PATTERNS.some((pattern) => pattern.id === id));
    }
  });

  it("is exactly the Companion's \"N/I\" hands that the pictured set drops", () => {
    // C p. 4 "N/I = Not Illustrated"; the synopsis marks these nine (rules/RULES.md Part III §2).
    assert.deepEqual([...COMPANION_UNILLUSTRATED_HANDS].sort(), [
      "blue-mountains", "down-you-go", "dragons-run", "dragons-scales", "driven-snow",
      "ods-evens", "robin", "up-you-go", "white-elephant",
    ]);
    assert.deepEqual(HAND_SET_EXCLUDED.all, []);
    assert.deepEqual(HAND_SET_EXCLUDED.companion, ILLUSTRATED_ONLY_HANDS);
    for (const id of ILLUSTRATED_ONLY_HANDS) {
      assert.ok(!COMPANION_UNILLUSTRATED_HANDS.includes(id), "no hand is in both lists");
    }
    assert.equal(HAND_SET_EXCLUDED["companion-pictured"].length, 12);
  });

  it("does not offer Dragon's Run as a wait once pictures are required", () => {
    // Run 1-9 + one of each Dragon + a pair of Winds (C p. 59, N/I).
    const waiting = {
      hands: { E: "b1 b2 b3 b4 b5 b6 b7 b8 b9 dG dR dW wE", ...OTHERS },
      wall: LONG_WALL,
      phase: "draw",
      turn: "E",
    } as const;
    // A second wind of any kind also makes Five Odd Honours (in both books, pictured): only
    // the matching East Wind needs Dragon's Run.
    const everyWind = ["wE", "wS", "wW", "wN"];
    assert.deepEqual(waitsOf(fixture(waiting), "E"), everyWind);
    assert.deepEqual(waitsOf(fixture({ ...waiting, excludedHands: HAND_SET_EXCLUDED.companion }), "E"), everyWind);
    assert.deepEqual(
      waitsOf(fixture({ ...waiting, excludedHands: HAND_SET_EXCLUDED["companion-pictured"] }), "E"),
      ["wS", "wW", "wN"],
    );
    const view = viewFor(fixture({ ...waiting, excludedHands: HAND_SET_EXCLUDED["companion-pictured"] }), "E");
    assert.ok(closestHands(view, 50).every((hand) => hand.pattern !== "dragons-run"));
  });

  it("does not accept a Mixed Pung when the hand is left out", () => {
    const hand = createHand({ concealed: MIXED_PUNG, selfDrawn: true });
    const printed = scoreHand(hand);
    assert.equal(printed.winning?.pattern.id, "mixed-pung");
    assert.equal(printed.points, 1000);

    const house = scoreHand(hand, { excluded: ILLUSTRATED_ONLY_HANDS });
    assert.equal(house.winning, null, "three suits: no ordinary hand either (I p. 34)");
    assert.deepEqual(house.matches, []);
  });

  it("scores the tiles as the other hand they make, never as Buried Treasure", () => {
    const hand = createHand({ concealed: BURIED_TREASURE, selfDrawn: true });
    assert.ok(scoreHand(hand).matches.some((match) => match.pattern.id === "buried-treasure"));
    const house = scoreHand(hand, { excluded: ILLUSTRATED_ONLY_HANDS });
    assert.equal(house.winning?.pattern.id, "chow-chow", "the Companion's own four-chow hand (C p. 15)");
    assert.ok(house.matches.every((match) => match.pattern.id !== "buried-treasure"));
  });

  it("is neither a win nor a wait in a game", () => {
    const base = { hands: { E: MIXED_PUNG, ...OTHERS }, wall: LONG_WALL, phase: "discard", turn: "E" } as const;
    const printed = handIsComplete(fixture(base), "E", "wE");
    assert.equal(printed?.winning?.pattern.id, "mixed-pung");
    const house = handIsComplete(fixture({ ...base, excludedHands: ILLUSTRATED_ONLY_HANDS }), "E", "wE");
    assert.equal(house, null);

    const waiting = { ...base, hands: { E: MIXED_PUNG_WAITING, ...OTHERS }, phase: "draw" } as const;
    assert.deepEqual(waitsOf(fixture(waiting), "E"), ["b4", "wE"]);
    assert.deepEqual(waitsOf(fixture({ ...waiting, excludedHands: ILLUSTRATED_ONLY_HANDS }), "E"), []);
  });

  it("drops the hands from the closest-hands helper and from the bots' plans", () => {
    const base = { hands: { E: MIXED_PUNG_WAITING, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" } as const;
    const printed = closestHands(viewFor(fixture(base), "E"), 50);
    assert.ok(printed.some((hand) => hand.pattern === "mixed-pung"), "listed by the book's own rules");

    const view = viewFor(fixture({ ...base, excludedHands: ILLUSTRATED_ONLY_HANDS }), "E");
    assert.deepEqual(view.excludedHands, ILLUSTRATED_ONLY_HANDS);
    const house = closestHands(view, 50);
    assert.ok(house.length > 0);
    assert.ok(house.every((hand) => !ILLUSTRATED_ONLY_HANDS.includes(hand.pattern)));
    for (const seat of ["E", "S", "W", "N"] as const) {
      const seatView = viewFor(fixture({ ...base, excludedHands: ILLUSTRATED_ONLY_HANDS }), seat);
      const goals = planGoals(situationFor(seatView, seat));
      assert.ok(goals.every((goal) => !ILLUSTRATED_ONLY_HANDS.includes(goal.pattern)));
    }
  });

  it("is dealt with the game, changes only at a deal, and replays", () => {
    const dealt = newGame("house-rules", { dealer: "E", excludedHands: ILLUSTRATED_ONLY_HANDS });
    assert.deepEqual(dealt.state.excludedHands, ILLUSTRATED_ONLY_HANDS);
    assert.equal(newGame("house-rules", { dealer: "E" }).state.excludedHands, undefined);

    const finished = fixture({
      excludedHands: ILLUSTRATED_ONLY_HANDS,
      phase: "finished",
      result: { ...drawnResult(), nextDealer: "S" },
    });
    const kept = nextHand(finished);
    assert.deepEqual(kept.state.excludedHands, ILLUSTRATED_ONLY_HANDS);
    assert.deepEqual(stepsFromEvents(kept.events), [{ type: "NextHand" }]);

    const lifted = nextHand(finished, { excludedHands: [] });
    assert.equal(lifted.state.excludedHands, undefined);
    assert.deepEqual(stepsFromEvents(lifted.events), [{ type: "NextHand", excludedHands: [] }]);

    const replayed = replaySteps("house-rules", [], { dealer: "E", excludedHands: ILLUSTRATED_ONLY_HANDS });
    assert.equal(serialize(replayed.state), serialize(dealt.state));
  });
});

function drawnResult() {
  const state = fixture({ wall: [], phase: "draw", turn: "E" });
  return {
    ...(state.result ?? {}),
    kind: "drawn",
    winner: null,
    from: null,
    selfDrawn: false,
    tile: null,
    patternId: null,
    patternName: null,
    tier: null,
    points: null,
    ground: null,
    doubles: null,
    raw: null,
    limit: 1000,
    nextDealer: "S",
    reason: "wall exhausted",
  } as unknown as NonNullable<ReturnType<typeof fixture>["result"]>;
}

describe("the Rare hand set (docs/BALANCE.md)", () => {
  // The printed examples: Crazy Chows (C p. 16), Three Philosophers (C p. 15).
  const CRAZY_CHOWS = "o4 b5 c6 o2 b3 c4 o6 b7 c8 o1 b2 c3 b6 o6";
  const THREE_PHILOSOPHERS = "c2 c3 c4 o6 o7 o8 b5 b6 b7 b4 o5 c6 b2 b2";
  const RARE = HAND_SET_EXCLUDED.rare;

  it("leaves out the pictured set's hands and the five easy mixed-suit hands", () => {
    assert.deepEqual([...EASY_MIXED_HANDS].sort(), [
      "big-robert-mixed", "crazy-chows", "little-robert", "robin", "three-philosophers",
    ]);
    assert.deepEqual(
      [...RARE].sort(),
      [...new Set([...HAND_SET_EXCLUDED["companion-pictured"], ...EASY_MIXED_HANDS])].sort(),
    );
    assert.equal(RARE.length, 16, "Robin is already out of the pictured set");
    for (let index = 1; index < HAND_SETS.length; index++) {
      const wider = HAND_SET_EXCLUDED[HAND_SETS[index - 1]!];
      assert.ok(wider.every((id) => HAND_SET_EXCLUDED[HAND_SETS[index]!].includes(id)), "each set narrows the one before");
    }
  });

  it("does not score the printed Crazy Chows or Three Philosophers", () => {
    for (const [tiles, id, points] of [[CRAZY_CHOWS, "crazy-chows", 500], [THREE_PHILOSOPHERS, "three-philosophers", 1000]] as const) {
      const hand = createHand({ concealed: tiles, selfDrawn: true });
      const printed = scoreHand(hand);
      assert.equal(printed.winning?.pattern.id, id);
      assert.equal(printed.points, points);
      const rare = scoreHand(hand, { excluded: RARE });
      assert.equal(rare.winning, null, `${id}: no other hand in these tiles`);
      assert.deepEqual(rare.matches, []);
    }
  });

  it("is no wait, no hint and no bot plan", () => {
    const base = {
      hands: { E: "o4 b5 c6 o2 b3 c4 o6 b7 c8 o1 b2 c3 b6", ...OTHERS },
      wall: LONG_WALL,
      phase: "draw",
      turn: "E",
    } as const;
    assert.ok(waitsOf(fixture(base), "E").includes("o6"), "fishing for the mixed pair");
    assert.deepEqual(waitsOf(fixture({ ...base, excludedHands: RARE }), "E"), []);
    assert.ok(closestHands(viewFor(fixture(base), "E"), 50).some((hand) => hand.pattern === "crazy-chows"));
    for (const seat of ["E", "S", "W", "N"] as const) {
      const view = viewFor(fixture({ ...base, excludedHands: RARE }), seat);
      assert.ok(closestHands(view, 50).every((hand) => !EASY_MIXED_HANDS.includes(hand.pattern)));
      assert.ok(planGoals(situationFor(view, seat)).every((goal) => !EASY_MIXED_HANDS.includes(goal.pattern)));
    }
  });
});

describe("the Companion's values govern", () => {
  const score = (tiles: string) => scoreHand(createHand({ concealed: tiles, selfDrawn: false }));

  it("counts All Pair Jade with two green-dragon pairs and five bamboo pairs (C pp. 23 and 32)", () => {
    // GG + six bamboo pairs (the Illustrated shape) and GG/GG + five (the Companion's wider one).
    assert.equal(score("dG dG b2 b2 b3 b3 b4 b4 b6 b6 b8 b8 b8 b8").winning?.pattern.id, "all-pair-jade");
    assert.equal(score("dG dG dG dG b2 b2 b3 b3 b4 b4 b6 b6 b8 b8").winning?.pattern.id, "all-pair-jade");
    // Seven pairs, but one is not a green bamboo.
    assert.notEqual(score("dG dG b2 b2 b3 b3 b4 b4 b6 b6 b8 b8 b7 b7").winning?.pattern.id, "all-pair-jade");
    // Six pairs only, and no dragon pair at all.
    assert.notEqual(score("b2 b2 b3 b3 b4 b4 b6 b6 b8 b8 b8 b8 b2 b2").winning?.pattern.id, "all-pair-jade");
  });

  it("pays the five hands at the Companion's middle limit", () => {
    for (const id of ["chinese-odds", "sparrows-sanctuary", "three-great-scholars", "four-blessings", "civil-war"]) {
      const pattern = PATTERNS.find((entry) => entry.id === id)!;
      assert.equal(pattern.tier, "middle", id);
    }
    assert.equal(score("dG dG dG dR dR dR dW dW dW b2 b2 b2 b5 b5").points, 1500);
  });

  it("fishes for a double-limit hand at 800, whichever book printed the hand (C p. 4)", () => {
    // Unique Wonder (I p. 39, C p. 44), one tile from complete: the pair is any tile.
    const state = fixture({
      hands: { E: "b1 b9 c1 c9 o1 o9 wE wS wW wN dG dR dW", ...OTHERS },
      wall: LONG_WALL,
      phase: "draw",
      turn: "E",
    });
    const wait = waitsOf(state, "E");
    assert.ok(wait.includes("b1"));
    assert.deepEqual(fishingValueFor(state, "E", wait), { tier: "double", value: 800, hand: "Unique Wonder" });
  });
});

// Five Odd Honours (C p. 11): half limit, and no other hand.
const FIVE_ODD_HONOURS = "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW wN dR";
const FIVE_ODD_WAITING = "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW wN";

describe("no half-limit hands in a Goulash (C p. 55)", () => {
  const base = { hands: { E: FIVE_ODD_HONOURS, ...OTHERS }, wall: LONG_WALL, phase: "discard", turn: "E" } as const;
  const waiting = { ...base, hands: { E: FIVE_ODD_WAITING, ...OTHERS }, phase: "draw" } as const;
  const RULE = [GOULASH_NO_HALF_LIMIT];

  it("bars a half-limit hand by the tier it scores at, not by its name", () => {
    const concealed = createHand({ concealed: FIVE_ODD_HONOURS, selfDrawn: true });
    assert.equal(scoreHand(concealed).winning?.tier, "half");
    assert.equal(scoreHand(concealed, { excluded: [tierExclusion("half")] }).winning, null);
    // Dragon's Tail is limit concealed and half limit exposed (C p. 12).
    const tail = createHand({ concealed: "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wE wE dR dR", selfDrawn: true });
    assert.equal(scoreHand(tail, { excluded: [tierExclusion("half")] }).winning?.tier, "limit");
    const exposed = createHand({
      concealed: "b1 b2 b3 b4 b5 b6 b7 b8 b9 dR dR",
      melds: [{ kind: "pung", tiles: "wE wE wE", exposed: true }],
      selfDrawn: true,
    });
    assert.equal(scoreHand(exposed).winning?.tier, "half");
    assert.equal(scoreHand(exposed, { excluded: [tierExclusion("half")] }).winning, null);
  });

  it("is no win and no wait in a Goulash hand under the rule", () => {
    const house = { ...base, goulash: true, excludedHands: RULE } as const;
    assert.equal(handIsComplete(fixture(house), "E", "dR"), null);
    const waits = waitsOf(fixture({ ...waiting, goulash: true, excludedHands: RULE }), "E");
    assert.ok(!waits.some((tile) => tile.startsWith("d")), `the dragons only make Five Odd Honours: ${waits}`);
    assert.equal(fishingValueFor(fixture({ ...waiting, goulash: true, excludedHands: RULE }), "E", ["dR"]), null);
  });

  it("changes nothing outside a Goulash, or with the rule off", () => {
    for (const options of [{ goulash: false, excludedHands: RULE }, { goulash: true }, {}] as const) {
      assert.equal(handIsComplete(fixture({ ...base, ...options }), "E", "dR")?.winning?.pattern.id, "five-odd-honours");
      assert.ok(waitsOf(fixture({ ...waiting, ...options }), "E").includes("dR"));
      assert.equal(fishingValueFor(fixture({ ...waiting, ...options }), "E", ["dR"])?.tier, "half");
    }
  });

  it("shows the tier, never the token, and keeps it out of hints and plans", () => {
    const outside = viewFor(fixture({ ...waiting, excludedHands: RULE }), "E");
    assert.deepEqual(outside.excludedHands, []);
    const inside = viewFor(fixture({ ...waiting, goulash: true, excludedHands: RULE }), "E");
    assert.deepEqual(inside.excludedHands, [NO_CHOWS, tierExclusion("half")]);
    assert.ok(closestHands(inside, 50).every((hand) => hand.tier !== "half"));
    assert.ok(closestHands(outside, 50).some((hand) => hand.tier === "half"));
    const goals = planGoals(situationFor(inside, "E"));
    const tierOf = new Map(PATTERNS.map((pattern) => [pattern.id, pattern.tier]));
    assert.ok(goals.every((goal) => tierOf.get(goal.pattern) !== "half"));
  });

  it("is dealt with the game and kept by the next hand", () => {
    const dealt = newGame("goulash-rule", { dealer: "E", excludedHands: RULE });
    assert.deepEqual(dealt.state.excludedHands, RULE);
    const finished = fixture({ excludedHands: RULE, phase: "finished", result: { ...drawnResult(), nextDealer: "S" } });
    const next = nextHand(finished);
    assert.deepEqual(next.state.excludedHands, RULE);
    const barred = next.state.goulash === true ? [NO_CHOWS, tierExclusion("half")] : [];
    assert.deepEqual(viewFor(next.state, "E").excludedHands, barred);
  });
});
