/**
 * The problem report: built from a really played game, it replays to the
 * identical state, and it holds only the seed and the decisions.
 */

// Registers the styles: this module runs the turn engine directly.
import "../../src/core/styles/index.ts";
import assert from "node:assert/strict";
import { GOULASH_NO_HALF_LIMIT } from "../../src/core/styles/western/game/hands.ts";
import { describe, it } from "node:test";

import { chooseAction } from "../../src/core/styles/western/game/bot.ts";
import { viewFor } from "../../src/core/kernel/game/view.ts";
import { DEFAULT_HOUSE_RULES, GameStore, houseRulesOf } from "../../src/table/session.ts";
import { buildReport, isReportText, parseReport, replayReport, type ReportSettings } from "../../src/table/report.ts";
import { createLocalApi } from "../../src/table/local.ts";

const INFO = { version: "0.1.0-alpha.1", build: "abc1234", userAgent: "TestAgent/1.0 (iPhone)" };

function playOut(store: GameStore, id: string): void {
  for (;;) {
    const state = store.state(id)!;
    if (state.phase === "finished") return;
    const view = viewFor(state, "E");
    if (view.legalActions.length > 0) {
      const moved = store.move(id, chooseAction(view, "E")!);
      assert.ok(!("error" in moved));
    } else {
      assert.ok(!("error" in store.step(id)));
    }
  }
}

describe("problem report", () => {
  it("replays a played hand to an identical state", () => {
    const store = new GameStore();
    const { session } = store.create("report-1");
    playOut(store, session.id);
    const live = store.get(session.id)!;
    const text = buildReport(live, { ...INFO, note: "the bot\nskipped me" });
    assert.ok(isReportText(text));
    const parsed = parseReport(text);
    assert.ok(!("error" in parsed));
    const replayed = replayReport(parsed);
    assert.deepEqual(replayed.state, live.state);
    assert.deepEqual(replayed.events, live.events);
  });

  it("replays a Bouquet decision, collected or kept, to an identical state", () => {
    // Seeds whose opening deal gives East all four Seasons (or Flowers), with
    // East dealer (rep-792) and with another seat dealer (rep-2000): the
    // decision is the first move, and the dealer's turn follows it.
    for (const [seed, choice] of [["rep-792", "collect"], ["rep-2000", "keep"]] as const) {
      const store = new GameStore();
      const { session } = store.create(seed);
      const waiting = store.get(session.id)!.state.bouquetPending![0]!;
      assert.equal(waiting.seat, "E");
      const moved = store.move(session.id, { type: "BouquetChoice", seat: "E", bouquet: waiting.bouquet, choice });
      assert.ok(!("error" in moved), seed);
      playOut(store, session.id);
      const live = store.get(session.id)!;
      assert.equal(live.state.ledger.some((entry) => entry.kind === "bouquet"), choice === "collect", seed);
      const parsed = parseReport(buildReport(live, INFO));
      assert.ok(!("error" in parsed));
      const replayed = replayReport(parsed);
      assert.deepEqual(replayed.state, live.state, seed);
      assert.deepEqual(replayed.events, live.events, seed);
      assert.ok(parsed.steps.some((step) => step.type === "BouquetChoice"), "the decision is in the report");
    }
  });

  it("replays a report cut off mid-hand", () => {
    const store = new GameStore();
    const { session } = store.create("report-2");
    for (let i = 0; i < 12; i++) store.step(session.id);
    const live = store.get(session.id)!;
    const parsed = parseReport(buildReport(live, INFO));
    assert.ok(!("error" in parsed));
    assert.deepEqual(replayReport(parsed).state, live.state);
  });

  it("carries the header facts and a one-line note", () => {
    const store = new GameStore();
    const { session } = store.create("report-3");
    const text = buildReport(session, { ...INFO, note: "line one\nline two" });
    assert.match(text, /^int-maj problem report\nVersion: 0\.1\.0-alpha\.1\nBuild: abc1234\nUser agent: TestAgent\/1\.0 \(iPhone\)\n/);
    assert.match(text, /\nNote: line one line two\n/);
  });

  it("holds only the seed and decisions: no state, hands or wall", () => {
    const store = new GameStore();
    const { session } = store.create("report-4");
    playOut(store, session.id);
    const text = buildReport(store.get(session.id)!, INFO);
    const parsed = parseReport(text);
    assert.ok(!("error" in parsed));
    assert.deepEqual(Object.keys(parsed).sort(), ["dealer", "dice", "format", "humanSteps", "seed", "steps"]);
    // A default table leaves no hand out and plays no optional rule.
    assert.equal(parsed.excludedHands, undefined);
    for (const step of parsed.steps) assert.ok(!("hand" in step) && !("wall" in step) && !("state" in step));
    assert.ok(!text.includes('"wall"') && !text.includes('"players"') && !text.includes('"concealed"'));
  });

  it("rejects damaged reports", () => {
    assert.ok("error" in parseReport("nothing here"));
    assert.ok("error" in parseReport("-----BEGIN REPLAY-----\n{oops\n-----END REPLAY-----"));
    assert.ok("error" in parseReport('-----BEGIN REPLAY-----\n{"format":"x"}\n-----END REPLAY-----'));
  });

  it("is available through the in-page API once a game is dealt", async () => {
    const api = createLocalApi(null);
    assert.equal(api.report(INFO), null);
    await api.request("/api/new", { seed: "report-5" });
    const text = api.report(INFO);
    assert.ok(text !== null && isReportText(text));
  });
});

describe("house rules at the table", () => {
  // These cases are about the hand set; the Goulash rule is off so the
  // exclusion lists hold hands only.
  const COMPANION = { ...DEFAULT_HOUSE_RULES, handSet: "companion", goulashNoHalfLimit: false } as const;
  const PICTURED = { ...DEFAULT_HOUSE_RULES, handSet: "companion-pictured", goulashNoHalfLimit: false } as const;
  const UNPICTURED = [
    "blue-mountains", "down-you-go", "dragons-run", "dragons-scales", "driven-snow",
    "ods-evens", "robin", "up-you-go", "white-elephant",
  ];

  it("deals a game under the hand set and says so in every payload", async () => {
    const api = createLocalApi(null);
    const dealt = (await api.request("/api/new", { seed: "house-1", houseRules: COMPANION })) as {
      houseRules: { handSet: string };
      view: { excludedHands: string[] };
    };
    assert.equal(dealt.houseRules.handSet, "companion");
    assert.deepEqual(dealt.view.excludedHands, []);

    const pictured = (await api.request("/api/new", { seed: "house-1", houseRules: PICTURED })) as typeof dealt;
    assert.equal(pictured.houseRules.handSet, "companion-pictured");
    assert.deepEqual([...pictured.view.excludedHands].sort(), [...UNPICTURED].sort());

    const plain = (await api.request("/api/new", { seed: "house-1" })) as typeof dealt;
    assert.equal(plain.houseRules.handSet, "companion");
    assert.deepEqual(plain.view.excludedHands, []);

    await assert.rejects(api.request("/api/new", { seed: "x", houseRules: { handSet: "most" } }));
    // "all", the first set, reads as the Companion's hands; a stale winNeedsFish is ignored.
    const old = (await api.request("/api/new", { seed: "house-1", houseRules: { handSet: "all", winNeedsFish: true } })) as typeof dealt;
    assert.equal(old.houseRules.handSet, "companion");
    assert.equal("winNeedsFish" in old.houseRules, false);
    const offered = (await api.request("/api/house-rules")) as {
      total: number;
      handSets: { id: string; leftOut: string[]; inPlay: number }[];
    };
    const index = async (set: string) => ((await api.request(`/api/hands?set=${set}`)) as { hands: unknown[] }).hands.length;
    assert.equal(offered.total, await index("companion"));
    for (const set of offered.handSets) assert.equal(set.inPlay, await index(set.id), `${set.id}: as the hand index counts`);
    assert.deepEqual(offered.handSets.map((set) => set.inPlay), [84, 75, 72]);
    assert.deepEqual(offered.handSets.map((set) => set.id), ["companion", "companion-pictured", "rare"]);
    assert.deepEqual(offered.handSets.map((set) => set.leftOut.length), [0, 9, 13]);
    assert.ok(offered.handSets[1]!.leftOut.includes("Robin"));
    assert.ok(offered.handSets[2]!.leftOut.includes("Crazy Chows"));
    assert.ok(offered.handSets[2]!.leftOut.includes("Big Robert (half limit)"), "only the mixed-numbers reading");
    assert.ok(!offered.handSets[2]!.leftOut.includes("Big Robert"));

    const rare = (await api.request("/api/new", {
      seed: "house-1",
      houseRules: { ...PICTURED, handSet: "rare" },
    })) as typeof dealt;
    assert.equal(rare.houseRules.handSet, "rare", "read back from the dealt state");
    assert.deepEqual(
      [...rare.view.excludedHands].sort(),
      [...UNPICTURED, "big-robert-mixed", "crazy-chows", "little-robert", "three-philosophers"].sort(),
    );
  });

  it("bars half-limit hands in a Goulash only when the table turns it on (C p. 55)", async () => {
    const api = createLocalApi(null);
    type Dealt = { houseRules: { goulashNoHalfLimit: boolean } };
    const plain = (await api.request("/api/new", { seed: "goulash-rule" })) as Dealt;
    assert.equal(plain.houseRules.goulashNoHalfLimit, false, "off by default");
    const on = (await api.request("/api/new", {
      seed: "goulash-rule",
      houseRules: { goulashNoHalfLimit: true },
    })) as Dealt;
    assert.equal(on.houseRules.goulashNoHalfLimit, true);
    await assert.rejects(api.request("/api/new", { seed: "x", houseRules: { goulashNoHalfLimit: "yes" } }));

    // A hand dealt before the rule existed reads back as played without it.
    const store = new GameStore();
    const { session } = store.create("goulash-rule-old", { ...DEFAULT_HOUSE_RULES, handSet: "companion", goulashNoHalfLimit: false });
    assert.equal(store.state(session.id)!.excludedHands, undefined);
    assert.equal(houseRulesOf(store.state(session.id)!).goulashNoHalfLimit, false);
    assert.match(buildReport(store.get(session.id)!, INFO), /^House rules: hand set companion, half-limit hands in a Goulash allowed, Goulash after a drawn hand allowed, same special hand twice in a row allowed, East once per player off, one-suit double when fishing allowed$/m);
  });

  it("takes the four Companion optional rules from the request, off when an older client sends none", async () => {
    const api = createLocalApi(null);
    type Dealt = { houseRules: Record<string, unknown> };
    const NAMES = ["noGoulashAfterDraw", "noSameSpecialTwice", "eastOncePerPlayer", "fishingNoOneSuitDouble"] as const;
    const old = (await api.request("/api/new", { seed: "optional-rules", houseRules: { handSet: "companion", goulashNoHalfLimit: true } })) as Dealt;
    for (const name of NAMES) assert.equal(old.houseRules[name], false, `${name} is off when the client does not send it`);
    for (const name of NAMES) {
      const on = (await api.request("/api/new", { seed: "optional-rules", houseRules: { [name]: true } })) as Dealt;
      assert.equal(on.houseRules[name], true, `${name} is on when sent`);
      for (const other of NAMES) if (other !== name) assert.equal(on.houseRules[other], false);
      await assert.rejects(api.request("/api/new", { seed: "x", houseRules: { [name]: "yes" } }), new RegExp(name));
    }
  });

  it("carries the four optional rules in the deal and reads them back from the hand's state", () => {
    const store = new GameStore();
    const all = { ...DEFAULT_HOUSE_RULES, noGoulashAfterDraw: true, noSameSpecialTwice: true, eastOncePerPlayer: true, fishingNoOneSuitDouble: true };
    const { session } = store.create("optional-rules-on", all);
    assert.deepEqual(houseRulesOf(store.state(session.id)!), all);
    assert.match(
      buildReport(store.get(session.id)!, INFO),
      /^House rules: hand set companion, half-limit hands in a Goulash allowed, Goulash after a drawn hand barred, same special hand twice in a row barred, East once per player on, one-suit double when fishing barred$/m,
    );
    const { session: plain } = store.create("optional-rules-off", DEFAULT_HOUSE_RULES);
    assert.equal(store.state(plain.id)!.excludedHands, undefined, "all off: nothing is added to the hand");
    assert.deepEqual(houseRulesOf(store.state(plain.id)!), DEFAULT_HOUSE_RULES);
  });

  it("logs whether the hand in play is a Goulash, and whether half-limit hands are barred in it", () => {
    const store = new GameStore();
    const { session } = store.create("goulash-log", PICTURED);
    const live = store.get(session.id)!;
    assert.match(buildReport(live, INFO), /^Goulash: no \(this hand is not a Goulash\)$/m);

    // The same table, in a Goulash hand, with the bar on and then off.
    const inGoulash = (barred: boolean) => ({
      ...live,
      state: {
        ...live.state,
        goulash: true,
        excludedHands: [
          ...(live.state.excludedHands ?? []).filter((id) => id !== GOULASH_NO_HALF_LIMIT),
          ...(barred ? [GOULASH_NO_HALF_LIMIT] : []),
        ],
      },
    });
    assert.match(buildReport(inGoulash(true), INFO), /^Goulash: yes, half-limit hands barred in this hand$/m);
    assert.match(buildReport(inGoulash(false), INFO), /^Goulash: yes, half-limit hands allowed in this hand$/m);
  });

  it("changes the hand set only at the next deal, and the report replays it", () => {
    const store = new GameStore();
    const { session } = store.create("house-2", PICTURED);
    playOut(store, session.id);
    assert.equal(houseRulesOf(store.state(session.id)!).handSet, "companion-pictured");

    // Same rules: an ordinary step. Changed rules: the step carries the new list.
    const next = store.next(session.id, { ...DEFAULT_HOUSE_RULES, handSet: "companion", goulashNoHalfLimit: false });
    assert.ok(!("error" in next));
    assert.deepEqual(next.session.steps.at(-1), { type: "NextHand", excludedHands: [] });
    assert.equal(store.state(session.id)!.excludedHands, undefined);
    playOut(store, session.id);

    const live = store.get(session.id)!;
    const text = buildReport(live, INFO);
    assert.match(text, /^House rules: hand set companion, half-limit hands in a Goulash allowed, Goulash after a drawn hand allowed, same special hand twice in a row allowed, East once per player off, one-suit double when fishing allowed$/m);
    const parsed = parseReport(text);
    assert.ok(!("error" in parsed));
    assert.equal(parsed.excludedHands?.length, UNPICTURED.length);
    assert.equal(JSON.stringify(replayReport(parsed).state), JSON.stringify(live.state));

    // A saved game keeps its rules through a restore.
    const restored = new GameStore().restore(JSON.parse(JSON.stringify(store.snapshot(session.id))));
    assert.ok(!("error" in restored));
    assert.equal(JSON.stringify(restored.session.state), JSON.stringify(live.state));
  });

  it("keeps the hand set when the next hand is dealt without naming one", () => {
    const store = new GameStore();
    const { session } = store.create("house-3", COMPANION);
    playOut(store, session.id);
    if (store.state(session.id)!.gameOver === true) return;
    const next = store.next(session.id);
    assert.ok(!("error" in next));
    assert.deepEqual(next.session.steps.at(-1), { type: "NextHand" });
    assert.equal(houseRulesOf(next.session.state).handSet, "companion");
  });
});

describe("the player's settings in a report", () => {
  const RULES = { ...DEFAULT_HOUSE_RULES, handSet: "companion", goulashNoHalfLimit: true } as const;
  const SETTINGS: ReportSettings = {
    botLevel: "medium",
    pace: "normal",
    hintStyle: "mixed",
    animations: true,
    sound: true,
    phoneDiscards: "zoom",
    tileNumbers: true,
    discards: "rows",
    hints: true,
    tips: true,
    sort: true,
    calls: true,
    look: "modern",
    pinned: [],
    rules: RULES,
  };
  const CHOSEN: ReportSettings = {
    botLevel: "hard",
    pace: "faster",
    hintStyle: "discovery",
    animations: false,
    sound: false,
    phoneDiscards: "off",
    tileNumbers: false,
    discards: "pile",
    hints: false,
    tips: false,
    sort: false,
    calls: false,
    look: "felt navy, backs crimson, fronts bone, room walnut, buttons rose, faces chinese",
    pinned: ["a-hand", "b-hand"],
    rules: { ...DEFAULT_HOUSE_RULES, handSet: "companion", goulashNoHalfLimit: false },
  };

  it("lists every stored choice, and the rules chosen against the rules in force", () => {
    const store = new GameStore();
    const { session } = store.create("settings-1", RULES);
    const text = buildReport(session, { ...INFO, settings: CHOSEN });
    assert.match(
      text,
      /^Settings: bot level hard, pace faster, hint style discovery, animations off, sound off, phone discards off, tile numbers off, discards pile, hints off, tips off, sort off, calls off, look felt navy, backs crimson, fronts bone, room walnut, buttons rose, faces chinese$/m,
    );
    assert.match(text, /^Pinned hands: a-hand, b-hand$/m);
    assert.match(
      text,
      /^Rules chosen: hand set companion, half-limit hands in a Goulash allowed, Goulash after a drawn hand allowed, same special hand twice in a row allowed, East once per player off, one-suit double when fishing allowed \(change starts next hand\)$/m,
    );
    assert.match(text, /^House rules: hand set companion, half-limit hands in a Goulash barred, Goulash after a drawn hand allowed, same special hand twice in a row allowed, East once per player off, one-suit double when fishing allowed$/m);
  });

  it("names the hand-names choice in a Singapore report, in place of the Western hint style", () => {
    const store = new GameStore();
    const { session } = store.create("settings-sg", RULES, "singapore");
    const text = buildReport(session, { ...INFO, settings: { ...SETTINGS, handNames: "characters" } });
    assert.match(text, /^Settings: bot level \w+, pace \w+, hand names characters, animations /m);
    assert.doesNotMatch(text, /hint style/);
    // A report from an older page sends no choice.
    assert.match(buildReport(session, { ...INFO, settings: SETTINGS }), /^Settings: bot level \w+, pace \w+, animations /m);
  });

  it("says the chosen rules are in force when they are the hand's rules", () => {
    const store = new GameStore();
    const { session } = store.create("settings-2", RULES);
    const text = buildReport(session, { ...INFO, settings: SETTINGS });
    assert.match(text, /^Rules chosen: hand set companion, half-limit hands in a Goulash barred, Goulash after a drawn hand allowed, same special hand twice in a row allowed, East once per player off, one-suit double when fishing allowed \(in force in this hand\)$/m);
    assert.match(text, /^Pinned hands: none$/m);
  });

  it("names at most three pinned hands", () => {
    const store = new GameStore();
    const { session } = store.create("settings-3", RULES);
    const text = buildReport(session, { ...INFO, settings: { ...SETTINGS, pinned: ["a", "b", "c", "d"] } });
    assert.match(text, /^Pinned hands: a, b, c$/m);
  });

  it("keeps every value to one line, so a value cannot forge a header", () => {
    const store = new GameStore();
    const { session } = store.create("settings-4", RULES);
    const text = buildReport(session, {
      ...INFO,
      note: "ok",
      settings: { ...SETTINGS, botLevel: "hard\nNote: forged", pinned: ["x\ny"] },
    });
    assert.equal(text.match(/^Note:/gm)?.length, 1);
    assert.match(text, /^Settings: bot level hard Note: forged, pace normal/m);
    assert.match(text, /^Pinned hands: x y$/m);
  });

  it("leaves the Settings lines out when the app sends none", () => {
    const store = new GameStore();
    const { session } = store.create("settings-5", RULES);
    assert.doesNotMatch(buildReport(session, INFO), /^(Settings|Pinned hands|Rules chosen):/m);
  });

  it("keeps the choices out of the replay block, which still replays to the same state", () => {
    const store = new GameStore();
    const { session } = store.create("settings-6", RULES);
    playOut(store, session.id);
    const live = store.get(session.id)!;
    const text = buildReport(live, { ...INFO, settings: CHOSEN });
    const parsed = parseReport(text);
    assert.ok(!("error" in parsed));
    assert.equal(JSON.stringify(replayReport(parsed).state), JSON.stringify(live.state));
    assert.doesNotMatch(text.slice(text.indexOf("-----BEGIN REPLAY-----")), /botLevel|hintStyle|pinned|rules/);
  });
});
