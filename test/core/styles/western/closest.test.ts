/**
 * The "closest hands" helper: the catalogue hands a seat's own tiles are
 * nearest to, from its view alone.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  closestHands,
  closestWithPins,
  DISCOVERY_FLOOR,
  MAX_PINS,
  newGame,
  viewFor,
  waitsOf,
} from "../../../../src/core/game/index.ts";
import { fixture } from "../../../helpers/game-fixture.ts";

const OTHERS = {
  S: "b7 b8 b9 c7 c8 c9 o1 o2 o3 dR dR dG dG",
  W: "b1 b2 b3 b4 b5 b6 c1 c2 c3 c4 c5 c6 c7",
  N: "c1 c2 c3 c4 c5 c6 o4 o5 o6 o7 o8 o9 dW",
};

/** A wall long enough that the seat still expects to draw for a while. */
const LONG_WALL: readonly string[] = Array.from(
  { length: 60 },
  (_, index) => ["c6", "o9", "dW", "c3", "o5", "wN"][index % 6]!,
);

// Wriggly Snake (I pp. 10, 27): one to nine in a suit and one of each wind, one tile paired.
const SNAKE_LESS_NORTH = "b1 b2 b3 b4 b5 b6 b7 b8 b9 wE wS wW b5";

describe("closest hands", () => {
  it("names the hand one tile away and the tile it needs", () => {
    const state = fixture({ hands: { E: SNAKE_LESS_NORTH, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" });
    const hands = closestHands(viewFor(state, "E"));
    assert.ok(hands.length > 0 && hands.length <= 3);
    const snake = hands.find((hand) => hand.pattern === "wriggly-snake");
    assert.ok(snake, `expected Wriggly Snake among ${hands.map((hand) => hand.pattern).join(", ")}`);
    assert.equal(snake.away, 1);
    assert.deepEqual(snake.need, ["wN"]);
    assert.equal(snake.tier, "limit");
    assert.equal(snake.concealedOnly, true, "Wriggly Snake exists only concealed");
    assert.equal(snake.requiresSelfDrawn, false, "Wriggly Snake may win on a discard");
    assert.equal(snake.points, 1000);
    assert.ok(snake.chance > 0 && snake.chance <= 1);
    assert.deepEqual(snake.unseen, { wN: 4 }, "every North Wind is still out of sight");
    for (let index = 1; index < hands.length; index++) {
      assert.ok(hands[index - 1]!.chance >= hands[index]!.chance, "likeliest first");
    }
  });

  describe("a hand with more than one way to finish", () => {
    // Tester report #147: 1-9 in characters, a spare 1 and a spare 4, two White Dragons.
    // Grand Sequence (C p. 40) is the run, a dragon pung and two more tiles each pairing
    // with a run tile: this hand is one White Dragon away.
    const grand = (hand: string): ReturnType<typeof closestHands>[number] => {
      const state = fixture({ hands: { E: hand, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" });
      const found = closestHands(viewFor(state, "E"), 100).find((entry) => entry.pattern === "grand-sequence");
      assert.ok(found, "Grand Sequence is in reach");
      return found;
    };

    it("is one White Dragon away, and says it is one more of the two held", () => {
      const hand = grand("c1 c1 c2 c3 c4 c4 c5 c6 c7 c8 c9 dW dW");
      assert.equal(hand.away, 1);
      assert.deepEqual(hand.need, ["dW"]);
      assert.deepEqual(hand.another, ["dW"]);
      assert.deepEqual(hand.instead, []);
    });

    it("names the tiles that would do instead when several complete it", () => {
      // One spare 1: any run tile (the 1 too) as the second extra finishes the hand.
      const hand = grand("c1 c2 c3 c4 c5 c6 c7 c8 c9 c1 dW dW dW");
      assert.equal(hand.away, 1);
      assert.equal(hand.need.length, 1);
      const shown = hand.need[0]!;
      const stand = hand.instead.find((entry) => entry.need === shown)?.or ?? [];
      assert.equal(stand.length, 8, `${stand.length} stand-ins for ${shown}`);
      assert.ok(!stand.includes(shown));
      assert.ok(stand.every((key) => key.startsWith("c")), "only run tiles pair with the run");
    });

    it("names no stand-in when only one tile will do", () => {
      const state = fixture({ hands: { E: SNAKE_LESS_NORTH, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" });
      const snake = closestHands(viewFor(state, "E")).find((hand) => hand.pattern === "wriggly-snake");
      assert.deepEqual(snake?.instead, []);
      assert.deepEqual(snake?.another, []);
    });
  });

  describe("a hand that waits on several tiles (tester report #259)", () => {
    // Ordinary, 5 6 7 7 7 8 8 of circles with a Green Dragon kong and a pung of 1s of
    // circles out: 4, 7 and 8 of circles each finish it (456+777+88, 567+777+88, 567+77+888).
    const tenpai = (discards: { S?: readonly string[] } = {}): ReturnType<typeof fixture> =>
      fixture({
        hands: { E: "o5 o6 o7 o7 o7 o8 o8", ...OTHERS },
        melds: {
          E: [
            { kind: "kong", tiles: ["dG", "dG", "dG", "dG"], exposed: true },
            { kind: "pung", tiles: ["o1", "o1", "o1"], exposed: true },
          ],
        },
        discards,
        wall: LONG_WALL,
        phase: "draw",
        turn: "E",
      });

    it("names every tile the engine itself waits on, not only the first", () => {
      const state = tenpai();
      const waits = waitsOf(state, "E");
      assert.deepEqual(waits, ["o4", "o7", "o8"], "the engine's own wait");
      const hand = closestHands(viewFor(state, "E"), 100).find((entry) => entry.pattern === "ordinary-mahjong");
      assert.ok(hand, "Ordinary is in reach");
      assert.equal(hand.away, 1);
      const shown = [...hand.need, ...hand.instead.flatMap((entry) => entry.or)].sort();
      assert.deepEqual(shown, waits, "the hand sheet and the fishing announcement agree");
      for (const key of waits) assert.ok((hand.unseen[key] ?? 0) > 0, `unseen copies of ${key} are given`);
    });

    it("leaves out a stand-in whose every copy is already in sight", () => {
      const state = tenpai({ S: ["o8", "o8"] });
      const hand = closestHands(viewFor(state, "E"), 100).find((entry) => entry.pattern === "ordinary-mahjong");
      assert.ok(hand);
      const shown = [...hand.need, ...hand.instead.flatMap((entry) => entry.or)];
      assert.ok(!shown.includes("o8"), "all four 8s are in sight");
      assert.ok(shown.includes("o4") && shown.includes("o7"));
    });
  });

  it("never hides a tile the engine would announce fishing on (tester report #259)", () => {
    // Property: for random one-suit hands a tile from winning, with two melds out, every tile in
    // `waitsOf` (what a fishing announcement fixes) appears among the tiles the hand sheet lists.
    let seed = 259;
    const next = (bound: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return (seed >>> 8) % bound;
    };
    const meld = (): string[] => {
      const low = 1 + next(7);
      if (next(2) === 0) return [`o${low}`, `o${low + 1}`, `o${low + 2}`];
      const key = `o${1 + next(9)}`;
      return [key, key, key];
    };
    let checked = 0;
    for (let round = 0; round < 300; round++) {
      const out = [meld(), meld()];
      const hidden = [...meld(), ...meld()];
      const pair = `o${1 + next(9)}`;
      hidden.push(pair, pair);
      hidden.splice(next(hidden.length), 1);
      const copies = new Map<string, number>();
      for (const key of [...out.flat(), ...hidden]) copies.set(key, (copies.get(key) ?? 0) + 1);
      if ([...copies.values()].some((count) => count > 4)) continue;
      const state = fixture({
        hands: { E: hidden, ...OTHERS },
        melds: {
          E: out.map((tiles) => ({ kind: tiles[0] === tiles[1] ? "pung" : "chow", tiles, exposed: true })) as never,
        },
        wall: LONG_WALL,
        phase: "draw",
        turn: "E",
      });
      const waits = waitsOf(state, "E");
      if (waits.length === 0) continue;
      checked++;
      const listed = new Set(
        closestHands(viewFor(state, "E"), 100)
          .filter((hand) => hand.away === 1)
          .flatMap((hand) => [...hand.need, ...hand.instead.flatMap((entry) => entry.or)]),
      );
      const hidden259 = waits.filter((key) => !listed.has(key));
      assert.deepEqual(hidden259, [], `hand ${hidden.join(" ")} with ${JSON.stringify(out)} waits on ${waits.join(" ")}`);
    }
    assert.ok(checked >= 30, `only ${checked} usable hands`);
  });

  it("drops a hand whose missing tile is all in sight", () => {
    const state = fixture({
      hands: { E: SNAKE_LESS_NORTH, ...OTHERS },
      discards: { S: ["wN", "wN"], N: ["wN", "wN"] },
      wall: LONG_WALL.filter((key) => key !== "wN"),
      phase: "draw",
      turn: "E",
    });
    const hands = closestHands(viewFor(state, "E"), 50);
    assert.ok(!hands.some((hand) => hand.pattern === "wriggly-snake"));
    assert.ok(hands.every((hand) => !hand.need.includes("wN")));
  });

  it("reports a complete hand as no tiles away", () => {
    const state = fixture({
      hands: { E: `${SNAKE_LESS_NORTH} wN`, ...OTHERS },
      wall: LONG_WALL,
      phase: "discard",
      turn: "E",
    });
    const [first] = closestHands(viewFor(state, "E"));
    assert.equal(first?.pattern, "wriggly-snake");
    assert.equal(first?.away, 0);
    assert.deepEqual(first?.need, []);
  });

  it("reads only the seat's own view", () => {
    const a = fixture({ hands: { E: SNAKE_LESS_NORTH, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" });
    const b = fixture({
      hands: { E: SNAKE_LESS_NORTH, S: OTHERS.N, W: OTHERS.S, N: OTHERS.W },
      wall: LONG_WALL,
      phase: "draw",
      turn: "E",
    });
    assert.deepEqual(closestHands(viewFor(a, "E")), closestHands(viewFor(b, "E")));
  });

  // After discarding to thirteen tiles one tile from Seven Twins, the seat is offered the
  // Fishing announcement. The panel's chance there was 0% for every hand: the simulation
  // started as if the seat had to discard again. The chance is that of the seat's next draw,
  // which comes after the other three seats' turns, so it sits close to the draw-phase figure.
  it("gives a fishing announcement the chance of the next draw, not zero", () => {
    const SEVEN_LESS_ONE = "o5 o5 o6 o6 b2 b2 b4 b4 b7 b7 b9 b9 b3";
    const chanceOf = (phase: "draw" | "announce") => {
      const state = fixture({ hands: { E: SEVEN_LESS_ONE, ...OTHERS }, wall: LONG_WALL, phase, turn: "E" });
      const hand = closestHands(viewFor(state, "E"), 100).find((entry) => entry.pattern === "seven-twins");
      assert.ok(hand, `Seven Twins is in reach in the ${phase} phase`);
      assert.equal(hand.away, 1);
      return hand.chance;
    };
    const announced = chanceOf("announce");
    assert.ok(announced > 0.1, `announced chance ${announced}`);
    assert.ok(Math.abs(announced - chanceOf("draw")) < 0.12, "close to the draw-phase chance");
  });

  // Reported by a player: holding Crazy Chows one tile from complete, the panel said "4 to go"
  // (and "3 to go" with the drawn tile in hand). The hand has far more versions than the
  // sample the panel then used, and the player's own version was not in it.
  describe("a hand with many versions (Crazy Chows)", () => {
    // Chows 3o4b5c, 3c4o5b, 4c5b6o, 7b8o9c and the mixed pair 7o + 7c: only 7 characters is missing
    // (7 bamboo completes it too, as the pair 7b + 7o).
    const THIRTEEN = "c3 o4 b5 c4 b5 o6 o3 b4 c5 b7 o8 c9 o7";
    // Other hands from tiles that cannot disturb it.
    const QUIET = {
      S: "wE wE wE wS wS wS wW wW wW wN wN wN dR",
      W: "dG dG dG dW dW dW dR dR dR b1 b1 b1 b9",
      N: "b9 b9 b9 c1 c1 c1 c9 c9 c9 o1 o1 o1 o9",
    };
    const crazy = (hands: ReturnType<typeof closestHands>) => hands.find((hand) => hand.pattern === "crazy-chows");

    it("is one to go with thirteen tiles, as the Fishing announcement says", () => {
      const state = fixture({ hands: { E: THIRTEEN, ...QUIET }, wall: LONG_WALL, phase: "draw", turn: "E" });
      const hand = crazy(closestHands(viewFor(state, "E"), 100));
      assert.ok(hand, "Crazy Chows is listed");
      assert.equal(hand.away, 1);
      assert.equal(hand.need.length, 1);
      assert.ok(["b7", "c7"].includes(hand.need[0]!), `needs ${hand.need.join()}`);
    });

    it("is still one to go once the next tile is drawn and one must be thrown", () => {
      const state = fixture({
        hands: { E: `${THIRTEEN} b8`, ...QUIET },
        wall: LONG_WALL,
        phase: "discard",
        turn: "E",
      });
      assert.equal(crazy(closestHands(viewFor(state, "E"), 100))?.away, 1);
    });

    it("is complete with the winning tile", () => {
      const state = fixture({ hands: { E: `${THIRTEEN} c7`, ...QUIET }, wall: LONG_WALL, phase: "discard", turn: "E" });
      const hand = crazy(closestHands(viewFor(state, "E"), 100));
      assert.equal(hand?.away, 0);
      assert.deepEqual(hand?.need, []);
    });

    it("counts only tiles that can still arrive", () => {
      // Every 7 of characters and every other 7 of bamboo is already discarded: no way is left at one tile.
      const state = fixture({
        hands: { E: THIRTEEN, ...QUIET },
        discards: { S: ["c7", "c7", "c7", "c7"], N: ["b7", "b7", "b7"] },
        wall: LONG_WALL.filter((key) => key !== "c7" && key !== "b7"),
        phase: "draw",
        turn: "E",
      });
      const hand = crazy(closestHands(viewFor(state, "E"), 100));
      assert.ok(hand === undefined || hand.away > 1, `Crazy Chows reads ${hand?.away} to go`);
      assert.ok(hand === undefined || !hand.need.some((key) => key === "c7" || key === "b7"));
    });

    it("shows the nearest hands first when it is one of several", () => {
      const state = fixture({ hands: { E: THIRTEEN, ...QUIET }, wall: LONG_WALL, phase: "draw", turn: "E" });
      const hands = closestHands(viewFor(state, "E"));
      assert.equal(hands[0]!.away, 1, "something is one tile away");
      for (let index = 1; index < hands.length; index++) assert.ok(hands[index - 1]!.away <= hands[index]!.away);
    });
  });

  describe("a hand with an exposed meld", () => {
    // Ruby Jade (I p. 46): dragon pungs, a red and a green Bamboo pung, a Bamboo pair. Red Dragon pung exposed.
    const OTHERS_HERE = {
      S: "c1 c2 c3 c4 c5 c6 c7 c8 c9 o1 o2 o3 o4",
      W: "o5 o6 o7 o8 o9 o1 o2 o3 o4 o5 o6 o7 o8",
      N: "wE wS wW wN wE wS wW wN c1 c2 c3 c4 c5",
    };
    const held = fixture({
      hands: { E: "dG dG dG b1 b1 b1 b2 b2 b2 b9", ...OTHERS_HERE },
      melds: { E: [{ kind: "pung", tiles: ["dR", "dR", "dR"], exposed: true }] },
      wall: LONG_WALL,
      phase: "draw",
      turn: "E",
    });

    it("keeps the meld as a fixed set and counts only the concealed tiles still needed", () => {
      const hands = closestHands(viewFor(held, "E"), 100);
      const ruby = hands.find((hand) => hand.pattern === "ruby-jade");
      assert.ok(ruby, `expected Ruby Jade among ${hands.map((hand) => hand.pattern).join(", ")}`);
      assert.equal(ruby.away, 1);
      assert.deepEqual(ruby.need, ["b9"]);
      assert.equal(ruby.tier, "limit");
    });

    it("leaves out the hands that exist only concealed", () => {
      const hands = closestHands(viewFor(held, "E"), 100);
      for (const hand of hands) assert.equal(hand.concealedOnly, false, `${hand.name} needs a concealed hand`);
      assert.ok(!hands.some((hand) => hand.pattern === "crazy-chows"));
    });
  });

  it("leaves out a hand the table has excluded by house rule, however near it is", () => {
    const THIRTEEN = "c3 o4 b5 c4 b5 o6 o3 b4 c5 b7 o8 c9 o7";
    const others = {
      S: "wE wE wE wS wS wS wW wW wW wN wN wN dR",
      W: "dG dG dG dW dW dW dR dR dR b1 b1 b1 b9",
      N: "b9 b9 b9 c1 c1 c1 c9 c9 c9 o1 o1 o1 o9",
    };
    const base = { hands: { E: THIRTEEN, ...others }, wall: LONG_WALL, phase: "draw", turn: "E" } as const;
    const shown = (excluded?: readonly string[]) =>
      closestHands(viewFor(fixture({ ...base, excludedHands: excluded }), "E"), 100).map((hand) => hand.pattern);
    assert.ok(shown().includes("crazy-chows"));
    assert.ok(!shown(["crazy-chows"]).includes("crazy-chows"));
  });

  describe("pinned hands", () => {
    const state = () => fixture({ hands: { E: SNAKE_LESS_NORTH, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" });

    it("with no pins is the plain closest hands", () => {
      const view = viewFor(state(), "E");
      const { hands, pinned } = closestWithPins(view, []);
      assert.deepEqual(pinned, []);
      assert.deepEqual(hands, closestHands(view));
    });

    it("reports a pinned hand however far it is, and keeps it out of the suggestions", () => {
      const view = viewFor(state(), "E");
      const near = closestHands(view);
      assert.ok(near.some((hand) => hand.pattern === "wriggly-snake"), "the snake is among the three nearest");
      // A hand that is not among the nearest three now.
      const far = closestHands(view, 100).find((hand) => !near.some((n) => n.pattern === hand.pattern) && hand.away > 2)!;
      assert.ok(far, "a farther hand exists");

      const { hands, pinned } = closestWithPins(view, [far.pattern, "wriggly-snake"]);
      assert.deepEqual(
        pinned.map((entry) => entry.pattern),
        [far.pattern, "wriggly-snake"],
        "in the order pinned",
      );
      const pin = pinned[0]!.hand!;
      assert.equal(pin.pattern, far.pattern);
      assert.equal(pin.away, far.away);
      assert.deepEqual(pin.need, far.need);
      assert.equal(pinned[1]!.hand?.away, 1);
      assert.ok(!hands.some((hand) => hand.pattern === far.pattern || hand.pattern === "wriggly-snake"));
      assert.ok(hands.length === 3, "the unpinned hands fill the panel");
      for (let index = 1; index < hands.length; index++) {
        assert.ok(hands[index - 1]!.chance >= hands[index]!.chance, "likeliest first");
      }
      const unpinned = near.filter((hand) => hand.pattern !== "wriggly-snake");
      for (const hand of unpinned) {
        assert.ok(hands.some((shown) => shown.pattern === hand.pattern), `${hand.pattern} stays among the suggestions`);
      }
    });

    it("says null for a pinned hand that cannot be finished, and names it", () => {
      const view = viewFor(
        fixture({
          hands: { E: SNAKE_LESS_NORTH, ...OTHERS },
          discards: { S: ["wN", "wN"], N: ["wN", "wN"] },
          wall: LONG_WALL.filter((key) => key !== "wN"),
          phase: "draw",
          turn: "E",
        }),
        "E",
      );
      const { pinned } = closestWithPins(view, ["wriggly-snake"]);
      assert.equal(pinned.length, 1);
      assert.equal(pinned[0]!.name, "Wriggly Snake");
      assert.equal(pinned[0]!.hand, null, "every north is in sight");
    });

    it("ignores unknown ids, repeats and pins past the limit", () => {
      const view = viewFor(state(), "E");
      assert.deepEqual(closestWithPins(view, ["no-such-hand"]).pinned, []);
      const ids = closestHands(view, 100).map((hand) => hand.pattern);
      const { pinned } = closestWithPins(view, [ids[0]!, ids[0]!, ids[1]!, ids[2]!, ids[3]!]);
      assert.deepEqual(
        pinned.map((entry) => entry.pattern),
        ids.slice(0, MAX_PINS),
      );
    });

    it("leaves out a pinned hand the table plays without", () => {
      const view = viewFor(fixture({ hands: { E: SNAKE_LESS_NORTH, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E", excludedHands: ["wriggly-snake"] }), "E");
      assert.deepEqual(closestWithPins(view, ["wriggly-snake"]).pinned, []);
    });
  });

  describe("scoring variants", () => {
    // Big Robert, same numbers, one tile short (a second wind to pair the S): limit.
    const SAME_NUMBERS_ONE_SHORT = "b1 b2 b3 b4 c1 c2 c3 c4 o1 o2 o3 o4 wS";
    // Big Robert, mixed numbers, one tile short (a second wind to pair the S): half limit.
    const MIXED_NUMBERS_ONE_SHORT = "b1 b2 b3 b4 c2 c3 c4 c5 o1 o2 o3 o4 wS";

    it("lists Big Robert once, at the reading the seat is nearest to", () => {
      const state = fixture({ hands: { E: SAME_NUMBERS_ONE_SHORT, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" });
      const robert = closestHands(viewFor(state, "E"), 100).filter((hand) => hand.pattern.startsWith("big-robert"));
      assert.equal(robert.length, 1, "one card for both scorings");
      assert.equal(robert[0]!.pattern, "big-robert");
      assert.equal(robert[0]!.name, "Big Robert");
      assert.equal(robert[0]!.tier, "limit");
      assert.equal(robert[0]!.points, 1000);
    });

    it("scores the card at the mixed-numbers reading when that is the nearer one", () => {
      const state = fixture({ hands: { E: MIXED_NUMBERS_ONE_SHORT, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" });
      const robert = closestHands(viewFor(state, "E"), 100).filter((hand) => hand.pattern.startsWith("big-robert"));
      assert.equal(robert.length, 1);
      assert.equal(robert[0]!.pattern, "big-robert");
      assert.equal(robert[0]!.tier, "half");
      assert.equal(robert[0]!.points, 500);
    });

    it("maps a pin on the mixed-numbers reading to its card", () => {
      const state = fixture({ hands: { E: MIXED_NUMBERS_ONE_SHORT, ...OTHERS }, wall: LONG_WALL, phase: "draw", turn: "E" });
      const { pinned, hands } = closestWithPins(viewFor(state, "E"), ["big-robert-mixed"]);
      assert.deepEqual(pinned.map((entry) => entry.pattern), ["big-robert"]);
      assert.equal(pinned[0]!.hand?.tier, "half");
      assert.ok(!hands.some((hand) => hand.pattern.startsWith("big-robert")), "the pinned card is not listed twice");
    });
  });
});

describe("hint styles", () => {
  /** East's first discard on a fresh deal: a real position with plenty of candidate hands. */
  const view = (seed: string) => {
    const { state } = newGame(seed);
    return viewFor(state, state.turn);
  };
  const SEED = "styles-1";

  it("shows the likeliest hands by default, none of them marked as a discovery", () => {
    const likeliest = closestWithPins(view(SEED), [], 3, { style: "likeliest" });
    assert.deepEqual(closestWithPins(view(SEED), []), likeliest);
    assert.deepEqual(
      likeliest.hands.map((hand) => hand.pattern),
      closestHands(view(SEED)).map((hand) => hand.pattern),
    );
    assert.ok(likeliest.hands.every((hand) => hand.pick === "likely"));
  });

  it("mixed keeps the two likeliest and adds one discovery the likeliest style would not show", () => {
    const likeliest = closestWithPins(view(SEED), [], 3).hands;
    const mixed = closestWithPins(view(SEED), [], 3, { style: "mixed" }).hands;
    assert.equal(mixed.length, 3);
    assert.deepEqual(
      mixed.slice(0, 2).map((hand) => hand.pattern),
      likeliest.slice(0, 2).map((hand) => hand.pattern),
    );
    assert.deepEqual(mixed.map((hand) => hand.pick), ["likely", "likely", "discover"]);
    const found = mixed[2]!;
    assert.ok(found.chance >= DISCOVERY_FLOOR, "a discovery is a real possibility");
    assert.ok(!likeliest.some((hand) => hand.pattern === found.pattern));
  });

  it("discovery fills every place with hands the likeliest style would not show, never a long shot", () => {
    const likeliest = closestWithPins(view(SEED), [], 3).hands.map((hand) => hand.pattern);
    const hands = closestWithPins(view(SEED), [], 3, { style: "discovery" }).hands;
    assert.equal(hands.length, 3);
    assert.equal(new Set(hands.map((hand) => hand.pattern)).size, 3);
    for (const hand of hands.filter((entry) => entry.pick === "discover")) {
      assert.ok(hand.chance >= DISCOVERY_FLOOR);
      assert.ok(!likeliest.includes(hand.pattern));
    }
    assert.ok(hands.some((hand) => hand.pick === "discover"));
  });

  it("rotates away from a hand the player knows well, in the discovery places only", () => {
    const mixed = closestWithPins(view(SEED), [], 3, { style: "mixed" }).hands;
    const known = mixed[2]!.pattern;
    const rotated = closestWithPins(view(SEED), [], 3, { style: "mixed", familiarity: { [known]: 50 } }).hands;
    assert.notEqual(rotated[2]!.pattern, known);
    assert.deepEqual(
      rotated.slice(0, 2).map((hand) => hand.pattern),
      mixed.slice(0, 2).map((hand) => hand.pattern),
      "the likeliest places do not read the memory",
    );
    const likeliest = closestWithPins(view(SEED), [], 3).hands;
    const familiar = Object.fromEntries(likeliest.map((hand) => [hand.pattern, 50]));
    assert.deepEqual(closestWithPins(view(SEED), [], 3, { style: "likeliest", familiarity: familiar }).hands, likeliest);
  });

  it("gives the same panel for the same position, and keeps pins first", () => {
    const a = closestWithPins(view(SEED), [], 3, { style: "discovery" });
    assert.deepEqual(closestWithPins(view(SEED), [], 3, { style: "discovery" }), a);
    const pinned = closestWithPins(view(SEED), ["knitting"], 2, { style: "mixed" });
    assert.equal(pinned.pinned[0]?.pattern, "knitting");
    assert.ok(!pinned.hands.some((hand) => hand.pattern === "knitting"));
    assert.equal(pinned.hands.length, 2);
  });

  it("never reads another seat's concealed tiles: only the view decides the panel", () => {
    const base = newGame("styles-peek").state;
    const east = viewFor(base, base.turn);
    // The same view, as if the opponents held other tiles of the same count: the view cannot tell.
    const clone = JSON.parse(JSON.stringify(east));
    assert.deepEqual(
      closestWithPins(clone, [], 3, { style: "discovery" }),
      closestWithPins(east, [], 3, { style: "discovery" }),
    );
    for (const opponent of east.opponents) assert.equal("hand" in opponent, false);
  });
});
