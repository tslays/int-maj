/**
 * A problem report from a Singapore game: it names the style and its house
 * rules, and it replays as Singapore (a report without the style would deal
 * the same seed as a Western game and replay nothing like it).
 */

// Registers the styles: this module runs the turn engine directly.
import "../../src/core/styles/index.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { viewFor } from "../../src/core/kernel/game/view.ts";
import { replaySteps } from "../../src/core/kernel/game/replay.ts";
import { styleFor } from "../../src/core/kernel/style.ts";
import { DEFAULT_HOUSE_RULES, GameStore, type WebSession } from "../../src/table/session.ts";
import { buildReport, parseReport, replayReport, type ReportSettings } from "../../src/table/report.ts";
import { issueFor } from "../../src/worker/report.ts";

const INFO = { version: "0.1.0-dev", build: "abc1234", userAgent: "TestAgent/1.0 (iPhone)" };

const SETTINGS: ReportSettings = {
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
};

/** Play a Singapore hand to its end, the human seat moved by the style's own bot. */
function playedHand(seed: string): WebSession {
  const store = new GameStore();
  const { session } = store.create(seed, DEFAULT_HOUSE_RULES, "singapore");
  for (let guard = 0; guard < 2000; guard++) {
    const state = store.state(session.id)!;
    if (state.phase === "finished") return store.get(session.id)!;
    const view = viewFor(state, "E");
    if (view.legalActions.length > 0) {
      const moved = store.move(session.id, styleFor(state).bot(view, "E", "medium")!);
      assert.ok(!("error" in moved));
    } else {
      assert.ok(!("error" in store.step(session.id)));
    }
  }
  throw new Error("the hand did not finish");
}

describe("problem report, Singapore", () => {
  it("names the style and its house rules, and has no Western lines", () => {
    const text = buildReport(playedHand("sg-report-1"), { ...INFO, settings: SETTINGS });
    assert.match(text, /^Style: Singapore$/m);
    assert.match(
      text,
      /^House rules: scale standard, fullyConcealed true, pureGreen four, freshTile unseen, whoPays all, lastTile win-only, minTai 1, limit 5, earlyDeclaration hidden$/m,
    );
    assert.doesNotMatch(text, /^(Goulash|Rules chosen):/m);
    assert.match(text, /^Settings: bot level medium/m);
  });

  it("records the hint state: the toggle and the targets the panel showed, not the Western hint style or pins", () => {
    const session = playedHand("sg-report-hints");
    const shown = { ...SETTINGS, hintTargets: [{ id: "half-flush", tai: 2, away: 3 }, { id: "sequence", tai: 4, away: 1 }] };
    const text = buildReport(session, { ...INFO, settings: shown });
    assert.match(text, /^Hints: on, showing half-flush \(2 tai, 3 away\), sequence \(4 tai, 1 away\)$/m);
    assert.doesNotMatch(text, /hint style/);
    assert.doesNotMatch(text, /^Pinned hands:/m);
    assert.match(text, /^Settings: bot level medium, pace normal, animations on, .*hints on, tips on/m);
    // On with nothing to show, and off.
    assert.match(buildReport(session, { ...INFO, settings: SETTINGS }), /^Hints: on, showing nothing$/m);
    assert.match(buildReport(session, { ...INFO, settings: { ...SETTINGS, hints: false } }), /^Hints: off$/m);
  });

  it("names how the end of the wall shows (#370), and nothing for a page too old to say", () => {
    const session = playedHand("sg-report-wall-end");
    assert.match(buildReport(session, { ...INFO, settings: { ...SETTINGS, wallReserve: "gap" } }), /^Settings: .*discards rows, wall end gap, hints on/m);
    assert.doesNotMatch(buildReport(session, { ...INFO, settings: SETTINGS }), /wall end/);
  });

  it("replays as Singapore to the identical state", () => {
    const live = playedHand("sg-report-2");
    const parsed = parseReport(buildReport(live, INFO));
    assert.ok(!("error" in parsed));
    assert.equal(parsed.style, "singapore");
    const replayed = replayReport(parsed);
    assert.deepEqual(replayed.state, live.state);
    assert.deepEqual(replayed.events, live.events);
  });

  it("carries the house rules the game was dealt with", () => {
    const options = { minTai: 2, limit: 10 };
    const game = replaySteps("sg-report-3", [], { style: "singapore", styleOptions: options });
    const session = { ...playedHand("sg-report-3"), state: game.state, steps: [], humanSteps: [] } as WebSession;
    const text = buildReport(session, INFO);
    assert.match(text, /minTai 2, limit 10,/);
    const parsed = parseReport(text);
    assert.ok(!("error" in parsed));
    assert.deepEqual(parsed.styleOptions, options);
    assert.deepEqual(replayReport(parsed).state.styleOptions, options);
  });

  it("refuses a report naming a style the game does not know", () => {
    const text = buildReport(playedHand("sg-report-4"), INFO).replace('"style":"singapore"', '"style":"klingon"');
    assert.deepEqual(parseReport(text), { error: "report names an unknown style" });
  });

  it("puts the style first in the issue title", async () => {
    const issue = await issueFor(buildReport(playedHand("sg-report-5"), { ...INFO, note: "the bite paid twice" }));
    assert.equal(issue.title, "Report: the bite paid twice [Singapore 0.1.0-dev abc1234]");
  });
});
