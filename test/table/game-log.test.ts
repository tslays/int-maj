/**
 * The developers' game log (src/table/game-log.ts): a replayed game told
 * decision by decision. For Riichi it follows waits and furiten, says who
 * could or could not ron a discard and why, and settles each hand in yaku,
 * han and fu, dora, ura and deposits; for every style it marks the tester's
 * decisions, a win passed up, and each hand's header and end.
 */

// Registers the styles: this module runs the turn engine directly.
import "../../src/core/styles/index.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Action } from "../../src/core/kernel/game/actions.ts";
import type { ReplayOptions, ReplayStep } from "../../src/core/kernel/game/replay.ts";
import type { Seat } from "../../src/core/kernel/game/state.ts";
import { viewFor } from "../../src/core/kernel/game/view.ts";
import { styleFor, type StyleId } from "../../src/core/kernel/style.ts";
import { board } from "../../src/core/styles/riichi/board.ts";
import { handOf } from "../../src/core/styles/riichi/hand-state.ts";
import { furitenReasons } from "../../src/core/styles/riichi/play.ts";
import { furitenWhy, riichiReportLine, ronNotes } from "../../src/table/game-log-riichi.ts";
import { gameLog } from "../../src/table/game-log.ts";
import { DEFAULT_HOUSE_RULES, GameStore, type WebSession } from "../../src/table/session.ts";

const split = (text: string): string[] => text.split(/\s+/).filter(Boolean);
const discard = (seat: Seat, tile: string): Action => ({ type: "Discard", seat, tile });
const draw = (seat: Seat): Action => ({ type: "Draw", seat });
const pass = (seat: Seat): Action => ({ type: "Pass", seat });
const ron = (seat: Seat): Action => ({ type: "Win", seat, kind: "on-discard" });

/** North ready on o5 / o8 with tanyao, no riichi: a stacked Tournament deal. */
const NORTH_READY: ReplayOptions = {
  style: "riichi",
  dealer: "E",
  styleOptions: { preset: "tournament" },
  stack: {
    hands: {
      E: split("b1 b5 b9 c1 c5 o1 o9 wE wS wW wN dR dG o8"),
      S: split("b1 b5 b9 c1 c5 o1 o9 wE wS wW dR dG dW"),
      W: split("b1 b9 c1 c9 o1 o9 wE wS wW wN dW dW b7"),
      N: split("b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c4 c4"),
    },
    draws: split("o5 c2 b8 o5"),
    loose: [],
  },
};

/** The lines of the decision numbered `index`, and the notes after it. */
function linesOf(log: readonly string[], index: number): string[] {
  const from = log.findIndex((line) => line.startsWith(`#${index} `));
  assert.ok(from >= 0, `no line for decision #${index}`);
  const out: string[] = [];
  for (const line of log.slice(from)) {
    if (line.startsWith("#") && !line.startsWith(`#${index} `)) break;
    out.push(line);
  }
  return out;
}

describe("the game log, Riichi", () => {
  it("says who may ron a discard, that a passed win makes the seat furiten, and when the furiten ends", () => {
    const steps: ReplayStep[] = [
      discard("E", "o8"), // 0: North may ron
      pass("N"), // 1: North passes a win
      draw("S"),
      discard("S", "o5"), // 3: North may not ron, furiten
      draw("W"),
      discard("W", "c2"),
      draw("N"),
      discard("N", "b8"), // 7: North's own discard ends it
      draw("E"),
      discard("E", "o5"), // 9: North may ron again
      ron("N"), // 10
    ];
    const log = gameLog({ seed: "riichi-test", steps, humanSteps: [0], options: NORTH_READY });
    assert.match(log[0]!, /style riichi/);
    assert.match(log[1]!, /^== Hand 1 · East round · dealer E · East 1 · 0 honba · 0 in riichi deposits on the table · points E 30000/);
    assert.ok(log.some((line) => /^#- dora indicator \S+ \(dora \S+\)$/.test(line)), "the first dora indicator, with its dora");
    assert.ok(linesOf(log, 0).includes("#0 E discards o8 (you)"), "the tester's decision is marked");
    assert.ok(linesOf(log, 0).includes("   N may ron on o8"));
    assert.ok(linesOf(log, 1).includes("#1 N could win here but chose N passes"), "a win passed up is named");
    assert.ok(linesOf(log, 1).some((line) => /^ {3}N waits on o5 o8, furiten \(temporary furiten/.test(line)));
    assert.ok(linesOf(log, 3).some((line) => /^ {3}N waits on o5 but may not ron: furiten \(temporary/.test(line)));
    assert.ok(linesOf(log, 7).includes("   N waits on o5 o8"), "free again after its own discard");
    assert.ok(linesOf(log, 9).includes("   N may ron on o5"));
    const end = linesOf(log, 10);
    assert.ok(end.some((line) => /^#10 N wins by ron on E's o5 \(\d+ han\)$/.test(line)));
    assert.ok(end.includes("-- end of hand 1: N won on E's tile"));
    assert.ok(end.some((line) => /^ {3}N: .*Tanyao 1 \[J-\d+.*\] \+ dora \d+, red fives \d+, ura 0 = \d+ han \d+ fu.*; base \d+, ron \d+$/.test(line)), end.join("\n"));
    assert.ok(end.some((line) => /^ {3}points now: E \d+, S \d+, W \d+, N \d+$/.test(line)));
    assert.ok(end.some((line) => /^ {3}next dealer: S$/.test(line)));
    assert.ok(!log.some((line) => line.startsWith("!!")));
  });

  it("tells a robbed quad: the rob window, who robbed it, and how the hand was won", () => {
    // S adds c3 to its pon; W, ready on c3, robs it (chankan).
    const options: ReplayOptions = {
      style: "riichi",
      dealer: "E",
      styleOptions: { preset: "tournament" },
      stack: {
        hands: {
          E: split("c3 b9 c1 c9 o9 wE wS wW wN dG dG dW dW b1"),
          S: split("c3 c3 b5 b6 b8 c5 c6 o2 o3 o5 wE wS dR"),
          W: split("c2 c4 b1 b2 b3 o6 o7 o8 o1 o1 o1 c6 c6"),
          N: split("b4 b4 c7 c8 o4 o4 wN wW wS wE dR dG dW"),
        },
        draws: split("b7 c1 o9 c3"),
        loose: [],
      },
    };
    const steps: ReplayStep[] = [
      discard("E", "c3"),
      pass("W"),
      { type: "Claim", seat: "S", kind: "pung", tiles: ["c3", "c3", "c3"] },
      discard("S", "dR"),
      draw("W"),
      discard("W", "b7"),
      draw("N"),
      discard("N", "c1"),
      draw("E"),
      discard("E", "o9"),
      draw("S"),
      { type: "AddedKong", seat: "S", tile: "c3" }, // 11
      ron("W"), // 12
    ];
    const log = gameLog({ seed: "riichi-test", steps, options });
    assert.deepEqual(linesOf(log, 11), ["#11 S adds to a kong c3 (a rob window opens)", "   S's kong of c3 may be robbed by W"]);
    const robbed = linesOf(log, 12);
    assert.equal(robbed[0], "#12 S's added kan (shouminkan) of c3 is robbed by W (chankan): the kan never stands");
    assert.match(robbed[1]!, /^#12 W wins by robbing S's kan of c3 \(chankan, \d+ han\)$/);
    assert.ok(robbed.includes("-- end of hand 1: W won by robbing S's kong"), robbed.join("\n"));
    assert.ok(!log.some((line) => line.startsWith("!!")));
  });

  it("names a decision that no longer replays and stops there", () => {
    const log = gameLog({ seed: "riichi-test", steps: [discard("E", "o8"), discard("E", "o8")], options: NORTH_READY });
    assert.match(log.at(-1)!, /^!! decision #1 \(Discard by E\) no longer replays: /);
  });

  it("tells furiten by its kind: own discard, a passed tile, riichi", () => {
    const north = { hand: "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c4 c4" };
    const own = board({ seats: { N: { ...north, pond: "o8" } } });
    assert.equal(furitenWhy(own, "N"), "own discard o8 is a winning tile");
    assert.equal(furitenWhy(board({ seats: { N: north } }), "N"), null);
    assert.deepEqual(ronNotes(own, "E", "o5"), ["   N waits on o5 but may not ron: furiten (own discard o8 is a winning tile)"]);
    // Ready with no yaku: an open hand of chows and a pung of plain fives, no tanyao (a terminal pair).
    const open = board({
      seats: { N: { hand: "b1 b2 b3 c9 c9 o6 o7", melds: [{ kind: "chow", tiles: "c1 c2 c3" }, { kind: "pung", tiles: "b5 b5 b5" }] } },
    });
    assert.deepEqual(ronNotes(open, "E", "o8"), ["   N waits on o8 but may not ron: no yaku"]);
  });

  it("gives the furiten facts the table shows: each way on its own, with the waits", () => {
    const north = { hand: "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c4 c4" };
    const own = board({ seats: { N: { ...north, pond: "o8" } } });
    assert.deepEqual(furitenReasons(own, "N"), { discards: ["o8"], waits: ["o5", "o8"], temporary: false, riichi: false });
    assert.equal(furitenReasons(board({ seats: { N: north } }), "N"), null);
    const clear = board({ seats: { N: north } });
    const passed = { ...clear, styleHand: { ...handOf(clear), passed: { N: 0 } } } as typeof clear;
    assert.deepEqual(furitenReasons(passed, "N"), { discards: [], waits: ["o5", "o8"], temporary: true, riichi: false });
    const after = { ...clear, styleHand: { ...handOf(clear), passed: { N: 1 }, riichiFuriten: ["N"] } } as typeof clear;
    assert.deepEqual(furitenReasons(after, "N"), { discards: [], waits: ["o5", "o8"], temporary: false, riichi: true });
    // What the seat is shown (13 tiles, the flag and the reasons): another seat sees none of it.
    const seen = viewFor(own, "N").styleTable as { furiten: boolean; furitenWhy?: { discards: string[] } };
    assert.equal(seen.furiten, true);
    assert.deepEqual(seen.furitenWhy?.discards, ["o8"]);
    assert.equal((viewFor(own, "E").styleTable as { furiten: boolean }).furiten, false);
  });

  it("puts the hand's state in the report line: round, honba, deposits, dora, riichi and the tester's waits", () => {
    const state = board({
      seats: { E: { hand: "b2 b3 b4 c6 c7 c8 o2 o3 o4 o6 o7 c4 c4", pond: "o8" } },
      dealer: "S",
      turn: "S",
      riichi: ["W"],
      pot: 2000,
      honba: 2,
      prevailingWind: "S",
      firstDealer: "E",
    });
    const line = riichiReportLine(state, "E");
    assert.match(line, /^Riichi: South 2, 2 honba, 2000 in deposits on the table; dora indicators \S+ \(dora \S+\); quads 0; in riichi: W/);
    assert.match(line, /you: waits on o5 o8, furiten \(own discard o8 is a winning tile\)$/);
  });
});

/** A whole game of `style`, every seat moved by its bot; the tester's seat E declines every win offered. */
function declinedGame(seed: string, style: StyleId, hands: number): { session: WebSession; declined: number[] } {
  const store = new GameStore();
  const { session } = store.create(seed, DEFAULT_HOUSE_RULES, style);
  const declined: number[] = [];
  for (let guard = 0; guard < 8000; guard++) {
    const state = store.state(session.id)!;
    if (state.phase === "finished") {
      if (state.gameOver === true || state.handNumber >= hands) break;
      assert.ok(!("error" in store.next(session.id)));
      continue;
    }
    const view = viewFor(state, "E");
    if (view.legalActions.length > 0) {
      const wins = view.legalActions.filter((action) => action.type === "Win" || (action.type === "Claim" && action.kind === "mahjong"));
      let action = styleFor(state).bot(view, "E", "medium")!;
      if (wins.some((win) => win.type === action.type)) {
        const other = view.legalActions.find((option) => !wins.includes(option));
        if (other !== undefined) {
          action = other;
          declined.push(store.get(session.id)!.steps.length);
        }
      }
      assert.ok(!("error" in store.move(session.id, action)));
    } else {
      assert.ok(!("error" in store.step(session.id)));
    }
  }
  return { session: store.get(session.id)!, declined };
}

describe("the game log, every style", () => {
  // The Western engine is the slowest to play: one hand is enough for it.
  for (const [style, hands] of [["western", 1], ["singapore", 3], ["riichi", 3]] as const) {
    it(`${style}: a header and an end for every hand, the tester marked, and every win passed up named`, () => {
      const { session, declined } = declinedGame(`log-${style}`, style, hands);
      const log = gameLog({
        seed: session.seed,
        steps: session.steps,
        humanSteps: session.humanSteps,
        options: { style, ...(session.dealtByDice === true ? {} : { dealer: session.firstDealer ?? "E" }) },
      });
      assert.ok(!log.some((line) => line.startsWith("!!")), log.filter((line) => line.startsWith("!!")).join("\n"));
      const headers = log.filter((line) => line.startsWith("== Hand "));
      const ends = log.filter((line) => line.startsWith("-- end of hand "));
      assert.equal(headers.length, session.state.handNumber);
      assert.ok(ends.length >= headers.length - 1 && ends.length <= headers.length);
      for (const end of ends) assert.match(end, / won |: drawn \(.+\)$/);
      assert.ok(log.some((line) => line.endsWith(" (you)")));
      for (const index of declined) {
        assert.ok(log.some((line) => line.startsWith(`#${index} E could win here but chose `)), `decision #${index} declined a win`);
      }
    });
  }
});
