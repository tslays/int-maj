/**
 * What a problem report says besides the replay: where the tester was, where
 * the table stands (round, dealer, the tester's seat and wind, scores), how
 * each finished hand ended, and whether the step log is the game as played
 * (the build it was dealt on, undo, retry, a hand restarted after an update).
 */

// Registers the styles: this module runs the turn engine directly.
import "../../src/core/styles/index.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { viewFor } from "../../src/core/kernel/game/view.ts";
import { seatWindOf } from "../../src/core/kernel/game/state.ts";
import { styleFor } from "../../src/core/kernel/style.ts";
import { DEFAULT_HOUSE_RULES, GameStore } from "../../src/table/session.ts";
import {
  MAX_ERRORS,
  buildReport,
  buildScreenReport,
  parseReport,
  replayReport,
  type ReportInfo,
} from "../../src/table/report.ts";
import { createLocalApi, type KeyValueStorage } from "../../src/table/local.ts";
import { issueFor } from "../../src/worker/report.ts";

const INFO: ReportInfo = { version: "0.1.0-dev", build: "abc1234", userAgent: "TestAgent/1.0 (iPhone)" };
const WIND = { E: "East", S: "South", W: "West", N: "North" } as const;

/** Play the hand in progress to its end, the human seat moved by the style's own bot. */
function playHand(store: GameStore, id: string): void {
  for (let guard = 0; guard < 3000; guard++) {
    const state = store.state(id)!;
    if (state.phase === "finished") return;
    const view = viewFor(state, "E");
    if (view.legalActions.length > 0) {
      const moved = store.move(id, styleFor(state).bot(view, "E", "medium")!);
      assert.ok(!("error" in moved));
    } else {
      assert.ok(!("error" in store.step(id)));
    }
  }
  throw new Error("the hand did not finish");
}

/** Play until the human has a decision to make, and make it. */
function oneHumanMove(store: GameStore, id: string): void {
  for (let guard = 0; guard < 500; guard++) {
    const state = store.state(id)!;
    const view = viewFor(state, "E");
    if (view.legalActions.length > 0) {
      assert.ok(!("error" in store.move(id, styleFor(state).bot(view, "E", "medium")!)));
      return;
    }
    assert.ok(!("error" in store.step(id)));
  }
  throw new Error("no human move came");
}

const line = (text: string, name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(text)?.[1] ?? "";

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

describe("a report says where the table stands", () => {
  for (const style of ["western", "singapore"] as const) {
    it(`names the round, the dealer and the tester's seat and wind (${style})`, () => {
      const store = new GameStore();
      const { session } = store.create(`context-${style}`, DEFAULT_HOUSE_RULES, style);
      const state = store.state(session.id)!;
      const text = buildReport(store.get(session.id)!, INFO);
      assert.equal(
        line(text, "Table"),
        `${WIND[state.prevailingWind]} round, dealer ${state.dealer}, you sit at seat E with the ${WIND[seatWindOf(state, "E")]} wind`,
      );
      assert.match(line(text, "Scores"), /^E 0 \(you\), S 0, W 0, N 0 \(/);
      assert.equal(line(text, "Hands"), "none finished yet");
    });
  }

  it("lists each finished hand with its dealer and how it ended, and keeps the scores", () => {
    const store = new GameStore();
    const { session } = store.create("context-hands", DEFAULT_HOUSE_RULES, "singapore");
    const firstDealer = store.state(session.id)!.dealer;
    playHand(store, session.id);
    assert.ok(!("error" in store.next(session.id)));
    playHand(store, session.id);
    const live = store.get(session.id)!;
    const text = buildReport(live, INFO);
    const hands = line(text, "Hands").split("; ");
    assert.equal(hands.length, 2);
    assert.match(hands[0]!, new RegExp(`^1 dealer ${firstDealer}: (. won (self-drawn|on .), .+ \\(\\d+ tai\\)|drawn \\(.+\\))$`));
    assert.match(hands[1]!, new RegExp(`^2 dealer ${live.state.dealer}: `));
    assert.match(line(text, "Scores"), /units; every stack started at 200, since the start of the game\)$/);
    // The header lines leave the replay as it was.
    const parsed = parseReport(text);
    assert.ok(!("error" in parsed));
    assert.deepEqual(replayReport(parsed).state, live.state);
  });
});

describe("a report says whether its replay is the game as played", () => {
  it("names the build the game was dealt on, through the in-page API", async () => {
    const api = createLocalApi(null, { build: "old1234" });
    await api.request("/api/new", { seed: "context-build" });
    assert.match(api.report(INFO)!, /^Integrity: dealt on build old1234 \(an earlier build\), hands restarted after an update 0, undos 0, retries 0$/m);
    assert.match(api.report({ ...INFO, build: "old1234" })!, /^Integrity: dealt on build old1234 \(this build\),/m);
  });

  it("says unknown for a game dealt before builds were recorded", () => {
    const store = new GameStore();
    const { session } = store.create("context-unknown");
    assert.match(buildReport(session, INFO), /^Integrity: dealt on build unknown, /m);
  });

  it("counts undo and retry, and keeps the counts through a save", async () => {
    const storage = memoryStorage();
    const api = createLocalApi(storage, { build: "abc1234" });
    const { game } = (await api.request("/api/new", { seed: "context-undo" })) as { game: string };
    // Moves through the API so the game is saved after each.
    for (let guard = 0; guard < 400; guard++) {
      const answer = (await api.request("/api/step", { game })) as { done?: boolean };
      if (answer.done === true) break;
    }
    const before = api.report(INFO)!;
    assert.match(before, /undos 0, retries 0$/m);
    await api.request("/api/retry", { game });
    assert.match(api.report(INFO)!, /undos 0, retries 1$/m);
    // A fresh page restores the saved game with its history.
    const later = createLocalApi(storage, { build: "new5678" });
    assert.ok(later.resume() !== null);
    assert.match(later.report(INFO)!, /^Integrity: dealt on build abc1234 \(this build\), hands restarted after an update 0, undos 0, retries 1$/m);
  });

  it("counts an undo in the store", () => {
    const store = new GameStore();
    const { session } = store.create("context-undo-store");
    oneHumanMove(store, session.id);
    assert.ok(!("error" in store.undo(session.id)));
    assert.equal(store.get(session.id)!.history?.undos, 1);
    assert.match(buildReport(store.get(session.id)!, INFO), /undos 1, retries 0$/m);
  });

  it("counts a hand restarted because its steps no longer replay", () => {
    const store = new GameStore();
    const { session } = store.create("context-restart");
    oneHumanMove(store, session.id);
    const snapshot = store.snapshot(session.id)!;
    // A step this engine refuses stands for a hand a new version plays differently.
    const broken = { ...snapshot, steps: [...snapshot.steps, { type: "Discard", seat: "E", tile: "zz" }] };
    const restored = store.restore(broken as typeof snapshot);
    assert.ok(!("error" in restored) && restored.restartedHand === true);
    assert.match(buildReport(restored.session, INFO), /hands restarted after an update 1,/m);
  });
});

describe("a report says where the tester was", () => {
  it("says this device's game, with the panels open", () => {
    const store = new GameStore();
    const { session } = store.create("context-screen");
    const text = buildReport(session, { ...INFO, screen: { kind: "game" }, panels: ["result", "hints"] });
    assert.equal(line(text, "Screen"), "this device's game, open: result, hints");
  });

  it("warns that the replay is not a room's or a drill's", () => {
    const store = new GameStore();
    const { session } = store.create("context-room");
    const room = buildReport(session, {
      ...INFO,
      screen: { kind: "room", code: "ABCD", seat: "S", hand: 3, phase: "discard", round: "E", dealer: "W" },
    });
    assert.equal(
      line(room, "Screen"),
      "online room ABCD, your seat S hand 3 (discard) E round dealer W - the replay below is this device's own game, not this screen",
    );
    const drill = buildReport(session, { ...INFO, screen: { kind: "practice", style: "singapore", drill: "tai" } });
    assert.match(line(drill, "Screen"), /^Practice, singapore, drill tai - the replay below is this device's own game/);
  });

  it("files a report from a room even with no game on the device, with an empty replay marked so", async () => {
    const api = createLocalApi(null);
    assert.equal(api.report(INFO), null);
    const text = api.report({ ...INFO, note: "the room froze", screen: { kind: "room", code: "WXYZ" } });
    assert.ok(text !== null);
    assert.match(text, /^Hand: none \(no game on this device\)$/m);
    assert.match(text, /^Screen: online room WXYZ - this device has no game of its own, so the replay block is empty$/m);
    const parsed = parseReport(text);
    assert.ok(!("error" in parsed) && parsed.noGame === true && parsed.steps.length === 0);
    // The worker accepts it as a report and titles it by its note.
    assert.match((await issueFor(text)).title, /^Report: the room froze \[0\.1\.0-dev abc1234\]$/);
    assert.equal(buildScreenReport({ ...INFO, screen: { kind: "review", scenario: "claims" } }).includes("Screen: review board claims"), true);
  });
});

describe("a report carries the device and the page's errors", () => {
  it("prints the screen and setup on one line", () => {
    const store = new GameStore();
    const { session } = store.create("context-device");
    const text = buildReport(session, {
      ...INFO,
      device: { viewport: "390x844", pixelRatio: 3, orientation: "portrait", installed: true, language: "en-SG" },
    });
    assert.equal(line(text, "Device"), "screen 390x844 at 3x, portrait, installed app, language en-SG");
  });

  it("prints the latest errors, each on the one line, or none", () => {
    const store = new GameStore();
    const { session } = store.create("context-errors");
    assert.equal(line(buildReport(session, { ...INFO, errors: [] }), "Errors"), "none");
    const many = Array.from({ length: 9 }, (_, index) => `error ${index}\nNote: forged`);
    const text = buildReport(session, { ...INFO, errors: many });
    const shown = line(text, "Errors").split(" | ");
    assert.equal(shown.length, MAX_ERRORS);
    assert.equal(shown[0], "error 4 Note: forged");
    // A forged line inside an error cannot become a header line.
    assert.equal(text.match(/^Note: /gm)?.length, 1);
  });
});

describe("a Singapore report names the rules chosen for the next game", () => {
  const settings = {
    botLevel: "medium",
    pace: "normal",
    hintStyle: "mixed",
    animations: true,
    sound: true,
    phoneDiscards: "large",
    tileNumbers: true,
    discards: "rows",
    hints: true,
    tips: true,
    sort: true,
    calls: true,
    look: "modern",
    pinned: [],
    rules: DEFAULT_HOUSE_RULES,
  } as const;

  it("says whether the chosen rules are the game's or wait for the next new game", () => {
    const store = new GameStore();
    const { session } = store.create("context-sg-rules", DEFAULT_HOUSE_RULES, "singapore", { minTai: 2, limit: 5, scale: "standard" });
    const same = buildReport(session, { ...INFO, settings: { ...settings, styleRules: { minTai: 2, limit: 5, scale: "standard" } } });
    assert.equal(line(same, "Rules chosen"), "minTai 2, limit 5, scale standard (in force in this game)");
    const changed = buildReport(session, { ...INFO, settings: { ...settings, styleRules: { minTai: 1, limit: 10, scale: "half" } } });
    assert.equal(line(changed, "Rules chosen"), "minTai 1, limit 10, scale half (starts with the next new game)");
  });

  it("prints no retired option among the house rules in force", () => {
    const store = new GameStore();
    const { session } = store.create("context-sg-stack", DEFAULT_HOUSE_RULES, "singapore", { stack: 1000 } as never);
    assert.doesNotMatch(line(buildReport(session, INFO), "House rules"), /stack/);
  });
});
