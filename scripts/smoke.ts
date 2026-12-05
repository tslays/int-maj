#!/usr/bin/env node
/**
 * Smoke test: the built app in a real browser.
 *
 *   npm run smoke
 *   npm run smoke -- --shots some/dir     # also save a screenshot per board
 *   npm run smoke -- --part play-western-touch  # only one part (CI runs every part side by side)
 *   npm run smoke -- --part boards        # every part whose name starts so
 *   npm run smoke -- --list               # the parts, as JSON (CI's smoke matrix)
 *   npm run smoke -- --part boards --dry-run  # which parts it would run, as JSON
 *
 * `npm test` covers the engine, the table service and the app's pure modules,
 * but nothing there runs `main.ts`, `input.ts`, `hints.ts` or `result.ts`.
 * This builds the app, serves it and drives headless Chromium through it:
 *
 * 1. Every review board (`/?state=...`) opens without an error, draws the
 *    table and shows what that board is for.
 * 2. A cold load of a fresh game: how long the tile faces took to load and
 *    paint, and when the table was first drawn, printed for the record (not
 *    asserted: software rendering on a CI runner makes the figures noisy).
 * 3. A fresh game is played like a player would: a tile is tapped and thrown
 *    with the pointer, a tile is dragged into your own order and sorted back,
 *    a tile is dragged while the bots play (arranged, never thrown),
 *    the hints and the help sheet open, some turns are played against the
 *    bots, and a reload resumes the same hand from the save.
 *
 * The run is in parts of a few minutes each, which CI runs as one job each,
 * side by side: the shared screens (2, the opening of a hand and the first
 * visit on a phone), and per style its review boards (1), its games (3, with
 * the auto zoom and a two-phone room) and its courses, every lesson played by
 * its coach. The parts are built from the style list (see STYLE_SMOKE below),
 * so a new style, board or lesson needs no change to CI. Each part runs its
 * steps one after another: pages side by side in one job starve the runner's
 * software renderer. With no `--part`, every part runs one after another.
 *
 * It needs Playwright (a dev dependency: `npm ci`) and a Chromium for it
 * (`npx playwright install chromium`; cloud sessions have one already). It is
 * not part of `npm test`, which stays free of installs.
 */

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import type { Browser, BrowserContext, BrowserContextOptions, Page } from "playwright";

import { newGame } from "../src/core/game/index.ts";
import type { Seat } from "../src/core/game/index.ts";
import { SCENARIO_NAMES, SCENARIOS, type ScenarioName } from "../src/table/scenarios.ts";
import { PLAYABLE_STYLES, type PlayableStyleId, type StyleId } from "../src/core/kernel/style.ts";
import { build } from "./build.ts";
import type { TablePayload } from "../src/table/app-types.ts";
import { serve } from "./preview.ts";
import { RoomObject, type RoomObjectState, type RoomSocket } from "../src/worker/room-object.ts";
import { handleRoom } from "../src/worker/room-route.ts";

/** A phone on its side: the layout the testers use. */
const VIEWPORT = { width: 844, height: 390 };
const READY_MS = 20_000;
/**
 * Your next move can wait for a whole round of the bots (three throws, each
 * animated and paced): about 12 s on a cloud container and more on a busy CI
 * runner, too close to READY_MS. A stuck game still fails, just later.
 */
const ROUND_MS = 45_000;

/** What the page's debug handle (`window.mahjong`, `app/src/main.ts`) answers about the table. */
type Payload = TablePayload;

/** What each review board must show, beyond opening cleanly. */
const BOARD_CHECKS: Readonly<Record<ScenarioName, (payload: Payload, page: Page) => Promise<void>>> = {
  turn: async (payload) => {
    assert.equal(payload.view.phase, "discard");
    assert.ok(payload.legalActions.some((action) => action.type === "Discard"), "you may throw a tile");
  },
  claim: async (payload, page) => {
    assert.equal(payload.view.phase, "claim");
    // Every possible run is its own Chow button.
    const runs = payload.legalActions.filter((action) => action.type === "Claim" && action.kind === "chow").length;
    assert.ok(runs >= 2, "the board offers several runs");
    assert.deepEqual(await buttons(page), ["Pass", ...Array<string>(runs).fill("Chow")]);
    // Each Chow rings the one tile it takes from the discards: the latest discard.
    const taken = await page.$$eval("#actions .act-claim", (els) => els.map((el) => [...el.querySelectorAll(".chip-taken img")].map((img) => (img as HTMLImageElement).dataset.face)));
    assert.deepEqual(taken, Array(runs).fill([payload.view.lastDiscard!.tile]), "each Chow marks the discard it takes");
  },
  wait: async (payload, page) => {
    // The bots play on to your next decision: a claim of a discard, or your own draw.
    assert.ok(["claim", "discard"].includes(payload.view.phase), `the wait board stops at your decision, not ${payload.view.phase}`);
    if (payload.view.phase === "claim") assert.ok((await buttons(page)).includes("Pass"));
    // Between turns nothing shows on its own: the waits are a hint at your throw only.
    assert.ok(await page.locator("#waits").isHidden(), "no waits panel between turns");
  },
  fishing: async (payload) => {
    assert.equal(payload.view.phase, "discard");
  },
  botfishing: async (payload) => {
    assert.equal(payload.view.phase, "discard");
  },
  fishthrow: async (payload, page) => {
    assert.equal(payload.view.phase, "discard");
    assert.ok(payload.fishingDiscards.length > 0, "a throw that leaves you fishing");
    // Hints are on by default: every copy of each such tile carries a fish, and no other tile does.
    const marked = new Set(payload.fishingDiscards.map((entry) => entry.tile));
    const fish = await page.evaluate(() => window.mahjong!.fishing());
    assert.deepEqual(fish, payload.view.player.hand.filter((key) => marked.has(key)));
    // The same throws have a waits preview; with a fish on them they carry no second mark.
    assert.deepEqual(new Set(payload.readyAfter.map((entry) => entry.tile)), marked);
    assert.deepEqual(await page.evaluate(() => window.mahjong!.readyMarks()), []);
  },
  announce: async (payload) => {
    assert.ok(payload.legalActions.some((action) => action.type === "DeclareFishing"), "you may declare fishing");
  },
  selfdraw: async (payload, page) => {
    assert.equal(payload.view.phase, "announce");
    assert.ok(payload.view.fishingDrawOnly.length > 0, "a wait only the wall completes");
    // The Fishing button says so once, in the tab on its top edge; no second copy of the words.
    assert.equal(await page.locator("#actions .act-warn").count(), 0, "no separate warning element");
    assert.equal((await page.textContent("#actions .act-note"))?.trim(), "self-draw only", "the note");
  },
  bouquet: async (payload, page) => {
    // Dealt all four Seasons: collect or keep, before anything else (Companion p. 63).
    assert.deepEqual(payload.view.bouquetDecision, { seat: "E", bouquet: "seasons" });
    assert.deepEqual(
      payload.legalActions.map((action) => action.type),
      ["BouquetChoice", "BouquetChoice"],
      "the choice is all there is to do",
    );
    const labels = await buttons(page);
    assert.equal(labels.length, 2);
    assert.match(labels[0]!, /^Collect 3,000.*1,000 from each player/, "what collecting pays");
    assert.match(labels[1]!, /^Keep.*3 doubles/, "what keeping scores");
    assert.equal(payload.view.player.seasons.length, 4, "the four Seasons lie face up");
    // Collect: one 1,000 counter from each other player on the ledger, the tiles turned face down, the first discard next.
    await page.click("#actions .act[data-bouquet=collect]");
    await page.waitForSelector('.callout:has-text("Bouquet! +3,000")', { timeout: READY_MS });
    const after = await yourMove(page);
    assert.deepEqual(
      after.view.ledger.filter((entry) => entry.kind === "bouquet").map((entry) => [entry.from, entry.to, entry.points]),
      [["S", "E", 1000], ["W", "E", 1000], ["N", "E", 1000]],
    );
    assert.equal(after.view.player.seasons.length, 0, "the four Seasons no longer score");
    assert.equal(after.view.player.collected?.length, 4, "they lie face down");
    assert.ok(after.legalActions.some((action) => action.type === "Discard"), "East discards next");
    assert.equal(after.view.bouquetDecision, undefined);
  },
  ron: async (payload, page) => {
    assert.equal(payload.view.phase, "claim");
    assert.ok((await buttons(page)).includes("Mah Jong"), "the winning claim is offered");
  },
  win: async (payload, page) => {
    assert.equal(payload.outcome?.kind, "win");
    await resultCard(page);
  },
  drawn: async (payload, page) => {
    assert.equal(payload.outcome?.kind, "drawn");
    await resultCard(page);
  },
  result: async (payload, page) => {
    assert.equal(payload.outcome?.kind, "win");
    await resultCard(page);
    // Western: points as the big figure; the itemised ground score behind "Score sheet", which takes the summary's place.
    assert.equal((await page.textContent(".result-unit"))?.trim(), "points", "the figure is in points");
    assert.equal(await page.locator(".result-sheet").isVisible(), false, "the score sheet starts closed");
    await page.click(".result-sheet-open");
    assert.match((await page.textContent(".result-sheet")) ?? "", /Ground score = \d+/, "the ground score, item by item");
    assert.equal(await page.locator(".result-glance").isVisible(), false, "the sheet takes the summary's place");
    await page.click(".result-sheet-open");
    assert.equal(await page.locator(".result-glance").isVisible(), true, "and gives it back");
    // "Play this hand again" deals the same hand from the start.
    const hand = payload.view.handNumber;
    await page.click(".result-again");
    await page.waitForSelector("#result", { state: "hidden", timeout: READY_MS });
    const again = await yourMove(page);
    assert.equal(again.view.handNumber, hand, "the same hand is dealt again");
    assert.equal(again.outcome, null, "the hand is open again");
    assert.ok(again.legalActions.length > 0, "your first discard is up");
  },
  special: async (payload, page) => {
    assert.equal(payload.outcome?.tier, "half");
    await specialCard(page, /half limit/i);
  },
  limit: async (payload, page) => {
    assert.equal(payload.outcome?.tier, "limit");
    await specialCard(page, /limit/i);
  },
  sgresult: async (payload, page) => {
    assert.equal(payload.style, "singapore");
    assert.equal(payload.outcome?.kind, "win");
    await resultCard(page, { chips: true });
    // The tai as the big figure, each element a chip, how it was paid over the seats; the full
    // payout sentences behind the sheet button; no Western score sheet.
    assert.equal((await page.textContent(".result-unit"))?.trim(), "tai", "the figure is in tai");
    assert.ok((await page.locator(".result-facts li").count()) >= 3, "the tai elements");
    assert.match((await page.textContent(".result-payline")) ?? "", /pays \d+/, "how it was paid, in short");
    assert.match((await page.textContent(".result-sheet")) ?? "", /a single share is \d+/, "how it was paid, in full");
    assert.doesNotMatch((await page.textContent("#result")) ?? "", /Ground score|Score sheet/, "no ground score and doubles");
  },
  sgkong: async (payload, page) => {
    assert.equal(payload.style, "singapore");
    const kong = payload.legalActions.find((action) => action.type === "ConcealedKong")!;
    assert.ok(kong !== undefined, "a concealed kong to declare");
    // The kong is paid at once: the banner over the table says what for and how much.
    await page.evaluate((action) => window.mahjong!.act(action), kong);
    await celebrated(page, /KONG!.*Concealed kong.*\+\d+/);
    await bannerOnYourQuarter(page);
    const after = await settled(page);
    assert.ok(after.view.ledger.some((entry) => entry.during === true && entry.to === "E"), "the payment is on the ledger");
  },
  sgthrow: async (payload, page) => {
    assert.equal(payload.view.phase, "discard");
    assert.ok(payload.readyAfter.length >= 2, "two throws leave you waiting");
    // Show waits is on by default: every copy of each such tile carries the waits mark.
    const marked = new Set(payload.readyAfter.map((entry) => entry.tile));
    const marks = await page.evaluate(() => window.mahjong!.readyMarks());
    assert.deepEqual(marks, payload.view.player.hand.filter((key) => marked.has(key)));
    assert.ok(await page.locator("#waits").isHidden(), "no panel until a tile is lifted");
    // Lifting a marked tile (keys walk the hand) shows the waits its throw would leave.
    for (let step = 0; step < 15 && !marked.has((await page.evaluate(() => window.mahjong!.lifted())) ?? ""); step++) {
      await page.keyboard.press("ArrowRight");
    }
    assert.ok(marked.has((await page.evaluate(() => window.mahjong!.lifted())) ?? ""), "a marked tile is lifted");
    await page.waitForSelector("#waits:not([hidden])", { timeout: READY_MS });
    await clearOfButtons(page);
  },
  sgbite: async (payload, page) => {
    assert.equal(payload.style, "singapore");
    // Your draw is made at once; the bonus tile completes a bite, paid by the others at once.
    // The banner says what for, how much and who paid.
    await celebrated(page, /BITE!.*\+\d+.*from /);
    await bannerOnYourQuarter(page);
    // The payers' chips fly to the receiver as the banner comes up.
    await page.waitForFunction(() => ((window as unknown as { chipsFlown?: { chips: number } }).chipsFlown?.chips ?? 0) > 0, undefined, {
      timeout: READY_MS,
    }).catch(() => undefined);
    assert.ok(
      (await page.evaluate(() => (window as unknown as { chipsFlown: { chips: number } }).chipsFlown.chips)) > 0,
      "singapore: the bite's payment flies as poker chips",
    );
    const after = await settled(page);
    assert.ok(
      after.view.ledger.some((entry) => entry.during === true && entry.to === after.seat && entry.kind === "singapore:bite"),
      "the bite is on the ledger",
    );
  },
  claims: async (payload, page) => {
    assert.equal(payload.view.phase, "discard");
    // The board opens on the claims sheet, lit on the seat to your right.
    await page.waitForSelector(".claims-sheet:not([hidden])", { timeout: READY_MS });
    assert.equal(await page.locator(".claims-row").count(), 4, "a row for every seat");
    assert.equal(await page.getAttribute(".claims-row.lit", "data-rel"), "1");
    // Every flower, season and meld tile is on it, each seat in its own row.
    for (const entry of payload.table) {
      const rel = (["E", "S", "W", "N"].indexOf(entry.seat) - ["E", "S", "W", "N"].indexOf(payload.seat) + 4) % 4;
      const tiles = entry.flowers.length + entry.seasons.length + (entry.animals?.length ?? 0) + entry.melds.reduce((sum, meld) => sum + meld.tiles.length, 0);
      assert.equal(await page.locator(`.claims-row[data-rel="${rel}"] .chip`).count(), tiles, `seat ${entry.seat}: its claims`);
    }
    // A tap anywhere closes it.
    await page.mouse.click(20, 20);
    await page.waitForSelector(".claims-sheet", { state: "hidden", timeout: READY_MS });
  },
  ritable: async (payload, page) => {
    assert.equal(payload.style, "riichi");
    assert.equal(payload.view.phase, "discard");
    // The dora indicator is turned up on the dead wall, not on a bar; the red five is tinted red in the hand, Riichi's own Hints and All hands.
    const table = payload.view.styleTable as { doraIndicators?: string[] } | undefined;
    assert.ok((table?.doraIndicators?.length ?? 0) >= 1, "riichi: a dora indicator is turned up");
    assert.equal(await page.locator("#furiten-tag").isVisible(), false, "riichi: no furiten tag while you are not furiten");
    await page.waitForSelector("#closest:not([hidden])", { timeout: READY_MS });
    assert.equal(await page.textContent("#closest .closest-title"), "Yaku in reach", "riichi: Hints is Riichi's, in han");
    assert.equal(await page.locator("#index-open").isVisible(), true, "riichi: All hands is offered");
    assert.equal(await page.locator("#goulash").isVisible(), false, "riichi: no Goulash bar");
  },
  riichi: async (payload, page) => {
    assert.ok(payload.legalActions.some((action) => action.type === "Riichi"), "you may declare riichi");
    assert.ok((await buttons(page)).includes("Riichi"), "the Riichi button is offered");
    // Riichi is offered with a grey Skip beside it; once Riichi is chosen no button shows (they would hide the arrows), and Escape brings them back.
    assert.ok((await buttons(page)).includes("Skip"), "a grey Skip stands beside Riichi");
    const riichiTiles = new Set(payload.legalActions.filter((action) => action.type === "Riichi").map((action) => (action as { tile: string }).tile));
    await page.click('#actions .act[data-act="Riichi"]');
    assert.equal(await page.locator("#actions").isVisible(), false, "riichi chosen: no button is shown");
    assert.ok(((await page.evaluate(() => window.mahjong!.readyMarks())) as string[]).every((key) => riichiTiles.has(key)), "the arrows mark the tiles that can declare");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator('#actions .act[data-act="Riichi"]').isVisible(), true, "Escape takes riichi back: the buttons return");
    // The button stands above the arrows, never over them.
    const arrowTop = await page.evaluate(() => document.documentElement.classList.contains("has-marks"));
    if (arrowTop) {
      const rise = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#actions")!).bottom));
      assert.ok(rise > 0, "the buttons are lifted over the hand's arrows");
    }
    // Declare: Riichi, then lift a tile you may declare with (keys walk the hand) and press Enter.
    const tiles = riichiTiles;
    await page.click('#actions .act[data-act="Riichi"]');
    // The button has gone: back to the hand (↓), where ← → lift tiles.
    await page.keyboard.press("ArrowDown");
    for (let walk = 0; walk < 20 && !tiles.has((await page.evaluate(() => window.mahjong!.lifted())) ?? ""); walk++) await page.keyboard.press("ArrowRight");
    assert.ok(tiles.has((await page.evaluate(() => window.mahjong!.lifted())) ?? ""), "a tile you may declare with is lifted");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => {
      const view = window.mahjong?.state()?.view as { styleTable?: { riichi?: Record<string, unknown> } } | undefined;
      // Not waiting for the table to go quiet: in riichi the table plays your throws for you, so it may run on for a while.
      return view?.styleTable?.riichi !== undefined && Object.keys(view.styleTable.riichi).length > 0;
    }, null, { timeout: READY_MS });
    const after = (await page.evaluate(() => window.mahjong!.state())) as Payload;
    assert.ok(payload.seat in ((after.view as unknown as { styleTable: { riichi: Record<string, unknown> } }).styleTable.riichi), "you are in riichi");
    assert.ok(((after.view as { deposits?: unknown[] }).deposits ?? []).length >= 1, "the 1,000 deposit is on the table");
  },
  rilocked: async (payload, page) => {
    const mine = (payload.view as { styleTable?: { riichi?: Record<string, unknown> } }).styleTable?.riichi ?? {};
    assert.ok(payload.seat in mine, "you are in riichi");
    const labels = await buttons(page);
    assert.ok(labels.includes("Kan"), `the concealed kan asks: ${labels.join(", ")}`);
    assert.ok(labels.includes("Throw drawn tile"), "the hand is locked: the drawn tile is the one throw, to decline with");
    assert.equal(await page.locator("#riichi-bar").count(), 0, "riichi: nothing is put over the top of the table");
  },
  riclaim: async (payload, page) => {
    assert.equal(payload.view.phase, "claim");
    const labels = await buttons(page);
    assert.ok(labels.includes("Pass") && labels.includes("Pon") && labels.includes("Chii"), `pass, pon and chii are offered: ${labels.join(", ")}`);
  },
  riron: async (payload, page) => {
    assert.equal(payload.view.phase, "claim");
    const labels = await buttons(page);
    assert.ok(labels.includes("Ron"), `the winning claim says Ron: ${labels.join(", ")}`);
    assert.ok(!labels.includes("Mah Jong"), "riichi never says Mah Jong for a win");
  },
  ritsumo: async (payload, page) => {
    assert.ok(payload.legalActions.some((action) => action.type === "Win"));
    assert.ok((await buttons(page)).includes("Tsumo"), "the win on your own draw says Tsumo");
  },
  rifuriten: async (payload, page) => {
    assert.equal((payload.view as { styleTable?: { furiten?: boolean } }).styleTable?.furiten, true);
    await page.waitForSelector("#furiten-tag:not([hidden])", { timeout: READY_MS });
    // The tag is a button: a tap opens the card that says why, what it means and how it ends (in one step, before the bots move on).
    const card = await page.evaluate(() => {
      const tag = document.querySelector<HTMLElement>("#furiten-tag");
      const element = document.querySelector<HTMLElement>("#furiten-card");
      if (tag === null || element === null) return null;
      tag.click();
      return { tag: tag.tagName, open: !element.hidden, text: element.innerText };
    });
    assert.ok(card !== null && card.tag === "BUTTON" && card.open, "tapping the furiten tag opens its card");
    assert.ok(/Tsumo/.test(card.text) && /Why/i.test(card.text) && /How it ends/i.test(card.text), `the card explains: ${card.text}`);
    assert.ok(!payload.legalActions.some((action) => (action.type === "Claim" && action.kind === "mahjong") || action.type === "Win"), "no Ron while furiten");
  },
  riresult: async (payload, page) => {
    assert.equal(payload.outcome?.kind, "win");
    await riichiResultCard(page, payload);
    assert.ok((await page.locator(".result-chips .chip, .result-facts li").count()) >= 1, "the yaku are listed");
  },
  ridouble: async (payload, page) => {
    assert.equal(payload.outcome?.kind, "win");
    assert.ok((payload.outcome?.winners?.length ?? 0) > 1, "two players won");
    await riichiResultCard(page, payload);
    assert.ok((await page.locator(".result-other").count()) >= 1, "the other winner's hand is shown");
  },
  ridraw: async (payload, page) => {
    assert.equal(payload.outcome?.kind, "drawn");
    await riichiResultCard(page, payload);
  },
  ricalls: async (payload) => {
    assert.equal(payload.view.phase, "discard");
    // Every set is laid in the shape of its call: your four sets say whom each came from.
    const mine = payload.table.find((seat) => seat.isYou)!;
    assert.deepEqual(mine.melds.map((meld) => [meld.kind, meld.from ?? null]), [["pung", "W"], ["chow", "N"], ["kong", "S"], ["kong", null]]);
  },
  goulash: async (payload, page) => {
    assert.equal(payload.view.phase, "exchange");
    assert.deepEqual(await buttons(page), ["Pass 3 tiles"]);
    await page.waitForSelector("#goulash:not([hidden])", { timeout: READY_MS });
    const banner = (await page.textContent("#goulash")) ?? "";
    assert.match(banner, /Goulash/, "the banner names the Goulash");
    assert.match(banner, /Exchange 1 of 3/, "the banner names the exchange");
    assert.match(banner, /Pass 3 tiles to West, opposite you/, "the banner names your partner");
    // Three taps pick the tiles, the button passes them, and the second exchange is announced.
    const strip = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--strip")));
    assert.equal(await page.isDisabled("#goulash-confirm"), true, "nothing to pass before three tiles are picked");
    // A sideways drag arranges the hand during the exchange and picks nothing (#119).
    const y = VIEWPORT.height - strip / 2;
    const order = await page.evaluate(() => window.mahjong!.hand());
    await page.mouse.move(VIEWPORT.width / 2 - 200, y);
    await page.mouse.down();
    for (let step = 1; step <= 8; step++) await page.mouse.move(VIEWPORT.width / 2 - 200 + step * 30, y);
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.notDeepEqual(await page.evaluate(() => window.mahjong!.hand()), order, "the drag moved a tile");
    assert.match((await page.textContent("#goulash-count")) ?? "", /0 of 3 picked/, "a drag picks nothing");
    for (const offset of [-150, -30, 90]) {
      await page.touchscreen.tap(VIEWPORT.width / 2 + offset, VIEWPORT.height - strip / 2);
      await page.waitForTimeout(250);
    }
    assert.match((await page.textContent("#goulash-count")) ?? "", /3 of 3 picked/);
    assert.equal(await page.isDisabled("#goulash-confirm"), false, "three picked tiles can be passed");
    await page.click("#goulash-confirm");
    await page.waitForFunction(() => /Exchange 2 of 3/.test(document.querySelector("#goulash")?.textContent ?? ""), null, {
      timeout: READY_MS,
    });
    assert.match((await page.textContent("#goulash")) ?? "", /Pass 3 tiles to South, on your right/);
    // The tiles the first exchange brought in are marked (#119).
    await page.waitForFunction(() => window.mahjong!.received().length > 0, null, { timeout: READY_MS });
    // The half-limit bar is on (#393): nothing is hidden, the barred scoring is struck out and says why.
    assert.ok(payload.view.excludedHands.includes("tier:half"), "the board is dealt with the Goulash bar");
    await page.click("#index-open");
    await page.waitForSelector("#hand-index:not([hidden])", { timeout: READY_MS });
    await page.fill("#index-search", "robert");
    await page.waitForSelector('.index-card[data-pattern="big-robert"] .index-value s', { timeout: READY_MS });
    await page.click('.index-card[data-pattern="big-robert"]');
    await page.waitForSelector("#hand-detail .pill-barred", { timeout: READY_MS });
    await page.click("#hand-detail .pill-barred");
    await page.waitForSelector("#barred-sheet:not([hidden])", { timeout: READY_MS });
    assert.match((await page.textContent("#barred-hand")) ?? "", /Big Robert/, "the reason names the hand");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#barred-sheet", { state: "hidden", timeout: READY_MS });
    await page.keyboard.press("Escape");
    await page.click("#index-close");
    // The start screen's All hands is the plain catalogue, whatever game waits behind it.
    await page.evaluate(() => document.querySelector<HTMLElement>("#start-hands")!.click());
    await page.waitForSelector("#hand-index:not([hidden])", { timeout: READY_MS });
    await page.fill("#index-search", "robert");
    await page.waitForSelector('.index-card[data-pattern="big-robert"]', { timeout: READY_MS });
    assert.equal(await page.locator("#index-list s").count(), 0, "no bar outside the game");
    await page.click("#index-close");
  },
};


/** A Riichi result card: the rows end on the scores the table sent (the running scores, riichi sticks and all). */
/** Choose a style on the start screen: a narrow screen opens its card first, a wide one shows the Choose button already. */
async function pickStyle(page: Page, style: string): Promise<void> {
  const card = `#start-style-list [data-style="${style}"]`;
  if (!(await page.locator(`${card} .style-pick`).isVisible())) await page.click(`${card} .style-head`);
  await page.click(`${card} .style-pick`);
}

async function riichiResultCard(page: Page, payload: Payload): Promise<void> {
  await page.waitForSelector("#result:not([hidden])", { timeout: READY_MS });
  assert.ok(((await page.textContent("#result")) ?? "").trim().length > 0, "the result card has text");
  assert.doesNotMatch((await page.textContent("#result")) ?? "", /Mah Jong|Ground score|\btai\b/, "riichi: no other style's words on the card");
  await page.click(".result-kicker");
  assert.equal(await page.locator(".stick-throw").count(), 0, "a tap ends the exchange of counters");
  const shown = await page.$$eval(".result-row .total", (list) => list.map((cell) => Number((cell.textContent ?? "").replace(/[^0-9-]/g, ""))));
  const totals = payload.outcome!.totals as Record<string, number>;
  const running = (payload.view as { scores: Record<string, number> }).scores;
  assert.deepEqual(shown, payload.table.map((entry) => running[entry.seat]! + (totals[entry.seat] ?? 0)), "the result rows end on the running scores plus this hand's change");
}

/** The waits panel is on screen and covers no action button or tab. */
async function clearOfButtons(page: Page): Promise<void> {
  const box = (await page.locator("#waits").boundingBox())!;
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  assert.ok(box.x >= 0 && box.x + box.width <= width, "the waits panel stays on screen");
  for (const other of await page.locator("#actions .act, #actions .act-note").all()) {
    const rect = await other.boundingBox();
    if (rect === null) continue;
    const meets = box.x < rect.x + rect.width && box.x + box.width > rect.x && box.y < rect.y + rect.height && box.y + box.height > rect.y;
    assert.ok(!meets, "the waits panel covers no button");
  }
}

async function buttons(page: Page): Promise<string[]> {
  await page.waitForSelector("#actions button", { timeout: READY_MS });
  // A button's label, without the tab on its top edge (the wait it leaves, or "self-draw only").
  return page.$$eval("#actions button", (list) =>
    list.map((button) => {
      const copy = button.cloneNode(true) as HTMLElement;
      for (const note of copy.querySelectorAll(".act-note")) note.remove();
      return (copy.textContent ?? "").trim();
    }),
  );
}

/** A Western special hand: its tier and points at a glance, the hand in the book's words behind the sheet button. */
async function specialCard(page: Page, tier: RegExp): Promise<void> {
  await resultCard(page);
  assert.equal((await page.textContent(".result-unit"))?.trim(), "points", "the figure is in points");
  assert.match((await page.textContent(".result-glance")) ?? "", tier, "the tier at a glance");
  assert.ok(((await page.textContent(".result-sheet")) ?? "").trim().length > 0, "the hand in the book's words");
}

async function resultCard(page: Page, { chips = false }: { chips?: boolean } = {}): Promise<void> {
  await page.waitForSelector("#result:not([hidden])", { timeout: READY_MS });
  assert.ok(((await page.textContent("#result")) ?? "").trim().length > 0, "the result card has text");
  // Singapore pays in poker chips: the settlement is thrown as chips, not sticks. They are skipped silently
  // under Settings > Table animations > Skip or the device's Reduce motion, so nothing else would notice them go missing.
  if (chips) {
    assert.ok((await page.locator(".stick-throw .pchip").count()) > 0, "singapore: the settlement is thrown as poker chips");
    assert.equal(await page.locator(".stick-throw .stick").count(), 0, "singapore: no Western sticks are thrown");
  }
  // The counters are thrown over the card; a tap ends the exchange, and every
  // row then shows the total the table sent, the sticks gone.
  await page.click(".result-kicker");
  assert.equal(await page.locator(".stick-throw").count(), 0, "a tap ends the exchange of counters");
  const shown = await page.$$eval(".result-row .total", (list) => list.map((cell) => (cell.textContent ?? "").replace(/,/g, "")));
  const expected = await page.evaluate(() => {
    // The page's own payload, read loosely: the ledger and the scores carried in.
    const payload = window.mahjong!.state() as unknown as {
      table: { seat: string }[];
      scoresBefore?: Record<string, number>;
      style: string;
      view: { ledger: { from: string; to: string; points: number | null }[]; styleOptions?: Record<string, unknown> };
    };
    return payload.table.map((entry) => {
      const net = payload.view.ledger.reduce((sum, item) => {
        if (item.points === null) return sum;
        return sum + (item.to === entry.seat ? item.points : item.from === entry.seat ? -item.points : 0);
      }, 0);
      // A Western game starts from the book's 16,000; a Singapore one from 200 units.
      const start = payload.style === "western" ? 16000 : 200;
      return String(start + (payload.scoresBefore?.[entry.seat] ?? 0) + net);
    });
  });
  assert.deepEqual(shown, expected, "the result rows end on the table's totals");
}

/** Wait until the game has answered and nothing is animating; return the payload. */
async function settled(page: Page): Promise<Payload> {
  await page.waitForFunction(() => window.mahjong?.state() != null && !window.mahjong.busy(), null, {
    timeout: READY_MS,
  });
  return (await page.evaluate(() => window.mahjong!.state())) as Payload;
}

/** Wait until it is your decision (or the hand is over). */
async function yourMove(page: Page): Promise<Payload> {
  try {
    await page.waitForFunction(
      () => {
        const handle = window.mahjong;
        const payload = handle?.state();
        if (handle === undefined || payload == null || handle.busy()) return false;
        return payload.legalActions.length > 0 || payload.view.phase === "finished";
      },
      null,
      { timeout: ROUND_MS },
    );
  } catch (error) {
    // Say where the table stood, so a failure on a CI runner can be told from a stuck game.
    const where = await page.evaluate(() => ({
      busy: window.mahjong?.busy(),
      phase: window.mahjong?.state()?.view.phase,
      legal: window.mahjong?.state()?.legalActions.map((action) => action.type),
      toast: document.querySelector(".toast")?.textContent ?? null,
    }));
    throw new Error(`waiting for your move timed out: ${JSON.stringify(where)}`, { cause: error });
  }
  return (await page.evaluate(() => window.mahjong!.state())) as Payload;
}

/** A seed whose dice make `dealer` East (the page's `?seed=` pins a game's seed). */
function seedWithDealer(dealer: Seat): string {
  for (let n = 0; n < 200; n++) {
    if (newGame(`smoke-${n}`).state.dealer === dealer) return `smoke-${n}`;
  }
  throw new Error(`no seed dealt to ${dealer}`);
}

/** Your banner says "You" and sits on your quarter: above your hand, not in the table's middle. */
async function bannerOnYourQuarter(page: Page): Promise<void> {
  await page.waitForFunction(() => ((window as unknown as { celebrationBoxes?: { kind: string }[] }).celebrationBoxes ?? []).some((box) => /banner/.test(box.kind)), null, { timeout: READY_MS });
  const { box, handTop, height } = await page.evaluate(() => ({
    box: (window as unknown as { celebrationBoxes: { text: string; kind: string; top: number; bottom: number }[] }).celebrationBoxes.find((entry) => /banner/.test(entry.kind))!,
    handTop: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hand-top")),
    // The frame's height: the body is the table's frame (in `?phone` too), and celebrations are placed in it.
    height: document.body.clientHeight,
  }));
  assert.match(box.text, /^You/, "the banner names you");
  // --hand-top is the hand tiles' height from the bottom of the frame.
  const handY = height - handTop;
  assert.ok(box.bottom <= handY + 1, `the banner ends above your hand (${box.bottom} <= ${handY})`);
  assert.ok(box.bottom >= handY - 90, `the banner sits right above your hand (${box.bottom} vs ${handY}, screen ${height})`);
}

/** A celebration banner or bubble matching `text` has been shown (`openPage` writes each one down). */
async function celebrated(page: Page, text: RegExp): Promise<void> {
  await page.waitForFunction(
    (source) => ((window as unknown as { celebrations?: string[] }).celebrations ?? []).some((shown) => new RegExp(source).test(shown)),
    text.source,
    { timeout: READY_MS },
  );
}

/** A page that fails the run on any script error or console error. */
async function openPage(
  browser: Browser,
  errors: string[],
  options: BrowserContextOptions = { viewport: VIEWPORT, hasTouch: true },
): Promise<Page> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  // Singapore's celebrations come and go within a couple of seconds, and a slow
  // headless renderer can miss them: the page writes down each one shown.
  await page.addInitScript(() => {
    const seen: string[] = [];
    const boxes: { text: string; kind: string; top: number; bottom: number }[] = [];
    (window as unknown as { celebrationBoxes: typeof boxes }).celebrationBoxes = boxes;
    (window as unknown as { celebrations: string[] }).celebrations = seen;
    // Chips in flight come and go too (a slow renderer can finish the flight before a check looks).
    const flown = { chips: 0 };
    (window as unknown as { chipsFlown: typeof flown }).chipsFlown = flown;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement && node.classList.contains("pchip")) flown.chips += 1;
          if (node instanceof HTMLElement && /celebrate-(banner|bubble)/.test(node.className)) {
            seen.push(node.textContent ?? "");
            // Its resting place, not the pop-in animation's scaled box: a banner hangs above
            // its `top` (translate -100%), a bubble is centred on it.
            const banner = /banner/.test(node.className);
            const top = node.offsetTop - (banner ? node.offsetHeight : node.offsetHeight / 2);
            boxes.push({ text: node.textContent ?? "", kind: node.className, top, bottom: top + node.offsetHeight });
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console error: ${message.text()}`);
  });
  return page;
}

/** The table is drawn: the 3D canvas is not one flat colour. */
async function assertDrawn(page: Page, name: string, shots: string | null): Promise<void> {
  const image = await page.screenshot(shots === null ? {} : { path: join(shots, `${name}.png`) });
  // A blank 844x390 page compresses to a few kilobytes; the table to far more.
  assert.ok(image.byteLength > 40_000, `${name}: the table is drawn (${image.byteLength} bytes of PNG)`);
}

/** No element on the page carries a `title`: the browser would pop its tooltip up on hover (see test/app/no-tooltips.test.ts). */
async function assertNoTooltips(page: Page, name: string): Promise<void> {
  const titled = await page.evaluate(() => Array.from(document.querySelectorAll("[title]"), (element) => element.outerHTML.slice(0, 160)));
  assert.deepEqual(titled, [], `${name}: no element has a title tooltip`);
}

const myDiscards = (payload: Payload) => payload.table.find((entry) => entry.seat === payload.seat)!.discards.length;

const reviewBoards = (names: readonly ScenarioName[]) => async (browser: Browser, origin: string, shots: string | null): Promise<void> => {
  for (const name of names) {
    const errors: string[] = [];
    const page = await openPage(browser, errors);
    await page.goto(`${origin}/?state=${name}`);
    const payload = await settled(page);
    await BOARD_CHECKS[name](payload, page);
    assert.equal(await page.locator("canvas").count(), 1, `${name}: one canvas`);
    await page.waitForTimeout(400);
    await assertDrawn(page, name, shots);
    await assertNoTooltips(page, name);
    assert.deepEqual(errors, [], `${name}: no errors`);
    await page.context().close();
    console.log(`  ok  review board ${name}`);
  }
};

/**
 * Auto zoom (Phone discards: Zoom, opt-in): your throw swings the view down onto the
 * ponds while the bots play, and your next turn brings your hand back.
 */
async function autoZoomCheck(browser: Browser, origin: string): Promise<void> {
  const errors: string[] = [];
  const page = await openPage(browser, errors);
  await page.addInitScript(() => localStorage.setItem("int-maj.phone-discards", "zoom"));
  await page.goto(`${origin}/?seed=${seedWithDealer("E")}`);
  const payload = await yourMove(page);
  assert.equal(payload.view.phase, "discard", "the walk-through starts with your throw");
  const zoomed = () => page.evaluate(() => document.documentElement.classList.contains("pond-zoom"));
  assert.equal(await zoomed(), false, "your hand shows for your throw");
  const strip = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--strip")));
  const tile = { x: VIEWPORT.width / 2 - 60, y: VIEWPORT.height - strip / 2 };
  await page.waitForTimeout(400);
  await page.touchscreen.tap(tile.x, tile.y);
  await page.waitForTimeout(400);
  await page.touchscreen.tap(tile.x, tile.y);
  // Zoomed once the throw has landed, unless a bot called it at once (a call shows the table).
  await page.waitForFunction(
    () => document.documentElement.classList.contains("pond-zoom") || (window.mahjong?.state()?.table.some((entry) => entry.melds.length > 0) ?? false),
    null,
    { timeout: READY_MS },
  );
  await yourMove(page);
  assert.equal(await zoomed(), false, "your hand is back when the table needs you");
  assert.deepEqual(errors, [], "auto zoom: no errors");
  await page.context().close();
  console.log("  ok  auto zoom: down onto the ponds after your throw, back to your hand on your turn");
}

/**
 * A cold load of a fresh game, in a new browser context: when the table was
 * first drawn and what the tile faces cost (`timing` on the debug handle).
 * The figures are printed, never asserted: they tell whether the faces are
 * worth packing into one texture atlas.
 */
async function loadTiming(browser: Browser, origin: string): Promise<void> {
  const errors: string[] = [];
  const page = await openPage(browser, errors);
  await page.goto(`${origin}/?seed=${seedWithDealer("E")}`);
  await yourMove(page);
  await page.waitForFunction(
    () => {
      const faces = window.mahjong?.timing().faces;
      return faces !== undefined && faces.requested > 0 && faces.painted === faces.requested;
    },
    undefined,
    { timeout: READY_MS },
  );
  const { faces, firstFrameAt } = await page.evaluate(() => window.mahjong!.timing());
  const ready = await page.evaluate(() => performance.getEntriesByName("int-maj:faces")[0]?.duration ?? null);
  const preloaded = await page.evaluate(() => document.querySelectorAll('link[rel="modulepreload"]').length);
  const ms = (value: number | null) => (value === null ? "?" : `${Math.round(value)} ms`);
  console.log(
    `  --  ${faces.painted} faces painted ${ms(ready)} after the first was asked for (${ms(faces.paintMs / faces.painted)} each on average, overlapping); ` +
      `first table frame at ${ms(firstFrameAt)}, last face at ${ms(faces.lastAt)}; ${preloaded} modules preloaded`,
  );
  assert.deepEqual(errors, [], "the page loads without errors");
  await page.context().close();
}

/**
 * A fresh Western game on a phone, at your first throw. The dice decide who is
 * East; these walk-throughs need the first throw to be yours.
 */
async function newWesternGame(browser: Browser, origin: string, errors: string[]): Promise<{ page: Page; payload: Payload }> {
  const page = await openPage(browser, errors);
  await page.goto(`${origin}/?seed=${seedWithDealer("E")}`);
  return { page, payload: await yourMove(page) };
}

/** A Western game by touch: drag, tap, hover and swipe while the bots play, and the pond zoom. */
async function playTouch(browser: Browser, origin: string): Promise<void> {
  const errors: string[] = [];
  const game = await newWesternGame(browser, origin, errors);
  const page = game.page;
  let payload = game.payload;
  assert.equal(payload.view.handNumber, 1);
  assert.equal(payload.view.phase, "discard", "a new game starts with your throw");
  assert.equal(payload.view.player.hand.length, 14);
  assert.match((await page.textContent("#build-label")) ?? "", /\S+ · \S+/, "the menu shows the build");

  // The hand lies in the strip along the bottom edge, centred.
  const strip = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--strip")));
  const handY = VIEWPORT.height - strip / 2;
  const tile = { x: VIEWPORT.width / 2 - 60, y: handY };

  // Drag a tile sideways: the hand is now in your own order, and Sort goes dark.
  assert.equal(await page.getAttribute("#sort", "aria-pressed"), "true");
  await page.mouse.move(tile.x, tile.y);
  await page.mouse.down();
  await page.mouse.move(tile.x + 60, tile.y - 4, { steps: 6 });
  await page.mouse.move(tile.x + 170, tile.y - 4, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector("#sort")?.getAttribute("aria-pressed") === "false", null, {
    timeout: 5000,
  });
  await page.click("#sort");
  assert.equal(await page.getAttribute("#sort", "aria-pressed"), "true", "Sort puts the hand back in order");
  console.log("  ok  drag a tile into your own order, sort back");

  // By touch, as on a phone: a tap lifts the tile, a second tap throws it.
  // (A mouse pre-selects the tile it hovers over, so there one click throws.)
  await page.waitForTimeout(400);
  await page.touchscreen.tap(tile.x, tile.y);
  await page.waitForTimeout(400);
  assert.equal(myDiscards(await settled(page)), 0, "one tap only lifts the tile");
  await page.touchscreen.tap(tile.x, tile.y);
  await page.waitForFunction(
    () => {
      const payload = window.mahjong?.state();
      // The hand is down to 13 once the tile is thrown (a bot may already have claimed it from the pond).
      return payload != null && payload.view.player.hand.length < 14;
    },
    null,
    { timeout: READY_MS },
  );
  console.log("  ok  tap twice to throw");

  // The bots play on: a mouse over a hand tile pre-selects it (to see its copies in the ponds), and the
  // bots' moves do not put it down again. Only checked while the table is still busy, as a bot's turn
  // can end at any moment (your turn lowers the tile by design).
  await page.mouse.move(tile.x, tile.y);
  await page.waitForTimeout(150);
  for (const wait of [0, 350, 350]) {
    await page.waitForTimeout(wait);
    const seen = await page.evaluate(() => ({ busy: window.mahjong!.busy(), lifted: window.mahjong!.lifted() }));
    if (seen.busy) assert.notEqual(seen.lifted, null, "a hovered tile stays lifted while the bots play");
  }
  console.log("  ok  hover lifts a tile while the bots play");

  // The bots play on: a swipe up on a hand tile throws nothing. The swipe is dispatched as pointer
  // events in one synchronous step, so no bot turn can land between the check and the swipe: if the
  // table is busy at that moment, it stays busy through the swipe. (Our turn returning first makes
  // the swipe a legal throw, so the check only applies while the bots play.)
  assert.equal(await page.evaluate(() => window.mahjong!.busy()), true, "the bots are playing after your throw");
  const thrownBefore = myDiscards((await page.evaluate(() => window.mahjong!.state())) as Payload);
  const swiped = await page.evaluate(
    ({ x, y }) => {
      if (!window.mahjong!.busy()) return false;
      const canvas = document.querySelector("canvas")!;
      // A synthetic pointer is not an active one, so the table's capture calls would throw; the swipe needs none.
      canvas.setPointerCapture = () => undefined;
      canvas.releasePointerCapture = () => undefined;
      const send = (type: string, at: number) =>
        canvas.dispatchEvent(
          new PointerEvent(type, { clientX: x, clientY: at, pointerId: 7, pointerType: "mouse", button: 0, bubbles: true, buttons: type === "pointerup" ? 0 : 1 }),
        );
      send("pointerdown", y);
      send("pointermove", y - 40);
      send("pointermove", y - 150);
      send("pointerup", y - 150);
      Reflect.deleteProperty(canvas, "setPointerCapture");
      Reflect.deleteProperty(canvas, "releasePointerCapture");
      return true;
    },
    { x: tile.x, y: tile.y },
  );
  if (swiped) {
    await page.waitForTimeout(400);
    assert.equal(
      myDiscards((await page.evaluate(() => window.mahjong!.state())) as Payload),
      thrownBefore,
      "a swipe up during the bots' turns throws nothing",
    );
    console.log("  ok  a swipe up while the bots play throws nothing");
  } else {
    console.log("  --  your turn came back before the swipe; not a bots'-turn swipe, not counted");
  }

  // A drag sideways during the bots' turns arranges the hand; a drag throws nothing.
  await page.mouse.move(tile.x, tile.y);
  await page.mouse.down();
  await page.mouse.move(tile.x + 60, tile.y - 4, { steps: 6 });
  await page.mouse.move(tile.x + 170, tile.y - 4, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector("#sort")?.getAttribute("aria-pressed") === "false", null, {
    timeout: 5000,
  });
  assert.equal(
    myDiscards((await page.evaluate(() => window.mahjong!.state())) as Payload),
    thrownBefore,
    "a drag sideways during the bots' turns arranges the hand and throws nothing",
  );
  await page.click("#sort");
  console.log("  ok  arrange the hand while the bots play, nothing thrown");

  // A tile pre-selected by hover while the bots play is still up when your turn (and new tile) arrives.
  await page.mouse.move(tile.x, tile.y);
  payload = await yourMove(page);
  assert.notEqual(await page.evaluate(() => window.mahjong!.lifted()), null, "the pre-selected tile stays up on your turn");
  console.log("  ok  a pre-selected tile stays up when your turn comes");
  await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height * 0.4); // off the hand: the tile goes down
  await page.waitForTimeout(300);

  // A tap on the ponds zooms onto them from above; a second tap goes back.
  payload = await yourMove(page);
  const zoomed = () => page.evaluate(() => document.documentElement.classList.contains("pond-zoom"));
  await page.touchscreen.tap(VIEWPORT.width / 2, VIEWPORT.height * 0.4);
  assert.equal(await zoomed(), true, "a tap on the ponds zooms in");
  await page.waitForTimeout(500);
  await page.touchscreen.tap(tile.x, tile.y);
  assert.equal(await zoomed(), false, "a tap anywhere zooms back");
  await page.waitForTimeout(500);
  // At most the one tile thrown: a bot that claimed it has taken it out of the pond, so 0 is fine too.
  assert.ok(myDiscards(await settled(page)) <= 1, "the zoom taps throw nothing");
  console.log("  ok  tap the ponds to zoom, tap to go back");

  assert.deepEqual(errors, [], "play by touch: no errors");
  await page.context().close();
}

/** A Western game's sheets: the hints, the settings and their tabs, the guide, the index of all hands. */
async function playSheets(browser: Browser, origin: string): Promise<void> {
  const errors: string[] = [];
  const { page } = await newWesternGame(browser, origin, errors);
  // The hints panel lists hands; its toggle hides it. The help sheet opens and closes.
  await page.waitForSelector("#closest:not([hidden])", { timeout: READY_MS });
  await page.click("#hints");
  await page.waitForSelector("#closest", { state: "hidden", timeout: 5000 });
  await page.click("#hints");
  await page.waitForSelector("#closest:not([hidden])", { timeout: 5000 });
  // A listed hand opens its sheet, which shows the book's picture of the hand.
  if ((await page.locator(".closest-item").count()) > 0) {
    await page.click(".closest-item");
    await page.waitForSelector("#hand-detail:not([hidden]) .detail-lede", { timeout: 5000 });
    const pictured = await page.locator("#hand-detail .sample-tiles .chip").count();
    const sheet = (await page.textContent("#hand-detail")) ?? "";
    if (pictured < 14 && !sheet.includes("without a picture")) {
      throw new Error("the hand sheet shows neither the book's sample hand nor that there is none");
    }
    await page.click("#hand-detail .detail-close");
    await page.waitForSelector("#hand-detail", { state: "hidden", timeout: 5000 });
  }
  await page.click("#options");
  await page.waitForSelector("#options-sheet:not([hidden])", { timeout: 5000 });
  // Settings has no footer: the places that are not settings are rows in its More tab.
  assert.equal(await page.locator("#options-sheet footer").count(), 0, "settings: nothing pinned under the tabs");
  assert.equal(await page.locator("#main-menu").isVisible(), true, "settings: Main menu sits in the header at your table");
  await page.click("#tab-more");
  await page.waitForSelector("#panel-more:not([hidden])", { timeout: 5000 });
  await page.click("#help");
  await page.waitForSelector("#help-sheet:not([hidden])", { timeout: 5000 });
  // The guide: tabs of cards, each tab its own cards.
  await page.waitForSelector("#guide-body .guide-card-item", { timeout: 5000 });
  const basicsTab = await page.textContent("#guide-body");
  if (!basicsTab?.includes("Mah Jong")) throw new Error("the guide's Basics tab did not open with the calls");
  // Next opens the next topic at its top, even when this one was scrolled down.
  await page.$eval("#guide-body", (el) => { el.scrollTop = el.scrollHeight; });
  await page.click(".guide-next");
  const nextTop = await page.$eval("#guide-body", (el) => el.scrollTop);
  if (nextTop !== 0) throw new Error(`the guide's Next topic opened scrolled to ${nextTop}, not the top`);
  // The Western guide is Western only: no Singapore tab or tai anywhere in it.
  const westernGuide = await guideText(page);
  assert.deepEqual(westernGuide.tabs, ["Basics", "Advanced", "Using the app"], "guide: the Western tabs, the Rules ones in course order");
  assert.doesNotMatch(westernGuide.text, /\btai\b|Singapore|animals/i, "guide: nothing from Singapore in the Western guide");
  await page.click("#help-close");
  await page.waitForSelector("#help-sheet", { state: "hidden", timeout: 5000 });
  // Support: a row under More; its sheet's one button opens int-maj's Ko-fi page. Escape closes just the sheet.
  await page.click("#support-open");
  await page.waitForSelector("#support-sheet:not([hidden])", { timeout: 5000 });
  assert.equal(await page.getAttribute("#support-go", "href"), "https://ko-fi.com/int_maj", "support: the int_maj page");
  assert.equal(await page.getAttribute("#support-go", "target"), "_blank", "support: Ko-fi opens on top, the game stays");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#support-sheet", { state: "hidden", timeout: 5000 });
  assert.equal(await page.locator("#options-sheet").isVisible(), true, "support: Settings stays open under it");
  // Pace is a device preference that takes effect at once.
  await page.click("#tab-game");
  assert.equal(await page.getAttribute("#game-reset", "disabled"), "", "the Game tab's reset rests at the defaults");
  await page.click('#pace [data-pace="faster"]');
  await page.waitForSelector('#pace [data-pace="faster"][aria-checked=true]', { timeout: 5000 });
  if ((await page.evaluate(() => localStorage.getItem("int-maj.pace"))) !== "faster") {
    throw new Error("the pace choice is not remembered on the device");
  }
  // Each tab's own reset wakes with a change and puts back only that tab.
  await page.waitForSelector("#game-reset:not([disabled])", { timeout: 5000 });
  await page.click("#game-reset");
  await page.waitForSelector('#pace [data-pace="normal"][aria-checked=true]', { timeout: 5000 });
  assert.equal(await page.getAttribute("#game-reset", "disabled"), "", "the Game tab's reset rests again");
  // A house rule set mid-hand waits for the next deal; the hand on the table keeps its rules.
  await page.click("#tab-rules");
  await page.waitForSelector("#panel-rules:not([hidden])", { timeout: 5000 });
  await page.waitForSelector("#panel-game", { state: "hidden", timeout: 5000 });
  await page.waitForSelector('#hand-set [data-set="companion"][aria-checked=true]', { timeout: 5000 });
  await page.click('#hand-set [data-set="companion-pictured"]');
  await page.waitForSelector("#hand-set-pending:not([hidden])", { timeout: 5000 });
  if ((await page.textContent("#hand-set-note"))!.includes("Robin") === false) {
    throw new Error("the pictured hand set does not name the hands without a picture");
  }
  // Rare: the narrowest step names the easy mixed-suit hands and counts what stays.
  await page.click('#hand-set [data-set="rare"]');
  await page.waitForFunction(() => document.querySelector("#hand-count")?.textContent?.startsWith("72 of"), null, { timeout: 5000 });
  if ((await page.textContent("#hand-set-note"))!.includes("Crazy Chows") === false) {
    throw new Error("the Rare hand set does not name the easy hands it leaves out");
  }
  await page.waitForSelector("#rules-dot:not([hidden])", { timeout: 5000 });
  await page.click('#hand-set [data-set="companion"]');
  await page.waitForSelector("#hand-set-pending", { state: "hidden", timeout: 5000 });
  // The Goulash bar is an optional rule, off by default; the switch turns it on for the next deal.
  await page.waitForSelector("#goulash-rule[aria-checked=false]", { timeout: 5000 });
  await page.click("#goulash-rule");
  await page.waitForSelector("#goulash-rule[aria-checked=true]", { timeout: 5000 });
  const savedRule = await page.evaluate(() => JSON.parse(localStorage.getItem("int-maj:house-rules") ?? "{}"));
  assert.equal(savedRule.goulashNoHalfLimit, true, "the switch is kept on the device");
  await page.click("#goulash-rule");
  await page.waitForSelector("#goulash-rule[aria-checked=false]", { timeout: 5000 });
  // The other four optional rules: off by default, each switch is kept on the device and turns back off.
  for (const [id, key] of [
    ["no-goulash-draw-rule", "noGoulashAfterDraw"],
    ["no-repeat-special-rule", "noSameSpecialTwice"],
    ["east-once-rule", "eastOncePerPlayer"],
    ["fishing-no-suit-rule", "fishingNoOneSuitDouble"],
  ] as const) {
    await page.waitForSelector(`#${id}[aria-checked=false]`, { timeout: 5000 });
    await page.click(`#${id}`);
    await page.waitForSelector(`#${id}[aria-checked=true]`, { timeout: 5000 });
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("int-maj:house-rules") ?? "{}"));
    assert.equal(saved[key], true, `${key} is kept on the device`);
    await page.click(`#${id}`);
    await page.waitForSelector(`#${id}[aria-checked=false]`, { timeout: 5000 });
  }
  // Discards: the centre pile re-lays the table at once, and back to rows (#122).
  await page.click("#tab-table");
  await page.click('#discard-layout [data-layout="pile"]');
  await page.waitForSelector('#discard-layout [data-layout="pile"][aria-checked=true]', { timeout: 5000 });
  assert.equal(await page.evaluate(() => window.mahjong!.pile()), true, "the table lays its discards in the pile");
  await page.click('#discard-layout [data-layout="rows"]');
  assert.equal(await page.evaluate(() => window.mahjong!.pile()), false, "and back in rows");
  // Style: a theme dresses the table and the chips at once, a single swatch makes it Custom (Settings, Style).
  await page.click("#tab-style");
  await page.click('#style-bundle [data-bundle="sakura"]');
  await page.waitForSelector('#style-bundle [data-bundle="sakura"][aria-checked=true]', { timeout: 5000 });
  const tileBack = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--tile-back").trim());
  assert.equal(await tileBack(), "#f2907a", "the chips take the theme's tile backs");
  assert.equal(await page.evaluate(() => localStorage.getItem("int-maj.felt")), "plum", "the felt is kept on the device");
  await page.click('#style-back [data-swatch="jade"]');
  await page.waitForSelector('#style-back [data-swatch="jade"][aria-checked=true]', { timeout: 5000 });
  assert.equal(await page.locator("#style-bundle [aria-checked=true]").count(), 0, "a mix of one's own is Custom");
  assert.equal(await tileBack(), "#55b48e");
  // Reset style: the look alone goes back to Modern; the pace chosen in Game stays.
  await page.click("#tab-game");
  await page.click('#pace [data-pace="slower"]');
  await page.click("#tab-style");
  await page.click("#style-reset");
  await page.waitForSelector('#style-bundle [data-bundle="modern"][aria-checked=true]', { timeout: 5000 });
  assert.equal(await tileBack(), "#8ccbea", "reset style: the tile backs are Sky again");
  assert.equal(await page.getAttribute("#style-reset", "disabled"), "", "reset style rests once the look is Modern");
  assert.equal(await page.getAttribute('#pace [data-pace="slower"]', "aria-checked"), "true", "reset style leaves the pace");
  await page.click('#style-bundle [data-bundle="casino"]');
  // Reset settings asks first; Keep leaves them, Reset puts every one back to its default.
  await page.click("#tab-game");
  await page.click('#pace [data-pace="faster"]');
  await page.click('#level [data-level="hard"]');
  await page.click("#tab-more");
  await page.click("#reset-settings");
  await page.waitForSelector("#reset-confirm:not([hidden])", { timeout: 5000 });
  await page.click("#reset-keep");
  await page.waitForSelector("#reset-confirm", { state: "hidden", timeout: 5000 });
  assert.equal(await page.getAttribute('#pace [data-pace="faster"]', "aria-checked"), "true", "keeping the settings changes nothing");
  await page.click("#tab-rules");
  await page.click('#hand-set [data-set="companion-pictured"]');
  await page.click("#tab-more");
  await page.click("#reset-settings");
  await page.click("#reset-go");
  await page.waitForSelector("#reset-confirm", { state: "hidden", timeout: 5000 });
  assert.equal(await page.getAttribute('#hand-set [data-set="companion"]', "aria-checked"), "true", "reset: the hand set is the Companion's again");
  await page.waitForSelector("#hand-set-pending", { state: "hidden", timeout: 5000 });
  await page.click("#tab-game");
  assert.equal(await page.getAttribute('#pace [data-pace="normal"]', "aria-checked"), "true", "reset: the pace is Normal again");
  assert.equal(await page.getAttribute('#level [data-level="medium"]', "aria-checked"), "true", "reset: the level is Medium again");
  assert.equal(await page.getAttribute('#start-level [data-level="medium"]', "aria-checked"), "true", "reset: the start screen's level follows");
  assert.equal(await tileBack(), "#8ccbea", "reset: the tile backs are Sky again");
  // Phone discards are back on Large, the default; Zoom picks, and the walk-through goes on with Large.
  await page.click("#tab-table");
  assert.equal(await page.getAttribute('#phone-discards [data-phone="large"]', "aria-checked"), "true", "reset: phone discards are Large again");
  await page.click('#phone-discards [data-phone="zoom"]');
  assert.equal(await page.getAttribute('#phone-discards [data-phone="zoom"]', "aria-checked"), "true", "phone discards: Zoom");
  await page.click('#phone-discards [data-phone="large"]');
  await page.click("#tab-style");
  assert.equal(await page.getAttribute('#style-bundle [data-bundle="modern"]', "aria-checked"), "true", "reset: the theme is Modern again");
  await page.click("#options-close");
  await page.waitForSelector("#options-sheet", { state: "hidden", timeout: 5000 });
  console.log("  ok  hints toggle, settings sheet and its tabs, More tab, help sheet, per-tab reset, hand set choice with Rare, Goulash switch, discard layout, reset settings asks first");


  // The index of all hands: opens, filters by a book heading, searches, opens a hand's sheet.
  await page.click("#index-open");
  await page.waitForSelector("#hand-index:not([hidden]) .index-card", { timeout: READY_MS });
  // 85 catalogue entries; Big Robert's two scorings share one card.
  assert.equal(await page.locator(".index-card").count(), 84, "every catalogue hand is listed");
  // Big Robert's card has the same rows as the others: its corner gives both scorings, its sheet says when each applies.
  const robert = page.locator('.index-card[data-pattern="big-robert"]');
  assert.equal(await robert.locator(".index-value").textContent(), "500/1,000", "the corner gives both scorings, lowest first");
  assert.equal(await robert.locator(".reading-list").count(), 0, "the card has no reading lines");
  assert.equal(await page.locator('.index-card[data-pattern="little-robert"] .index-value').textContent(), "500", "one scoring keeps one value");
  await robert.click();
  await page.waitForSelector("#hand-detail:not([hidden])", { timeout: 5000 });
  assert.equal(await page.locator("#hand-detail .reading-line").count(), 2, "the sheet lists each scoring");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#hand-detail", { state: "hidden", timeout: 5000 });
  await page.click('.index-chip:has-text("Two Suits")');
  assert.equal(await page.locator(".index-card").count(), 3, "the book files three hands under Two Suits");
  await page.fill("#index-search", "knitting");
  assert.equal(await page.locator(".index-card").count(), 1);
  await page.click(".index-card");
  await page.waitForSelector("#hand-detail:not([hidden])", { timeout: 5000 });

  // Pinning from the sheet puts the hand in the panel's first place; a second pin takes the second.
  const panelNames = () => page.locator("#closest .closest-name").allTextContents();
  const closeSheet = async () => {
    await page.keyboard.press("Escape");
    await page.waitForSelector("#hand-detail", { state: "hidden", timeout: 5000 });
  };
  await page.click('.pin-button[aria-label="Pin to hints"]');
  await page.waitForSelector('.pin-button[aria-label="Unpin from hints"]', { timeout: 5000 });
  await closeSheet();
  await page.waitForFunction(() => /knitting/i.test(document.querySelector("#closest .closest-name")?.textContent ?? ""));
  // Reset puts the heading and the search back to the start, and is off again while they are there.
  assert.equal(await page.isEnabled(".index-reset"), true, "the reset is on while a heading and a search are set");
  await page.click(".index-reset");
  assert.equal(await page.inputValue("#index-search"), "", "reset clears the search");
  assert.equal(await page.locator(".index-card").count(), 84, "reset lists every hand again");
  assert.equal(await page.getAttribute('.index-chip:has-text("All hands")', "aria-pressed"), "true", "reset chooses All hands");
  assert.equal(await page.isDisabled(".index-reset"), true, "the reset is off at the start");
  await page.fill("#index-search", "wriggly");
  await page.click(".index-card");
  await page.waitForSelector("#hand-detail:not([hidden])", { timeout: 5000 });
  await page.click('.pin-button[aria-label="Pin to hints"]');
  await closeSheet();
  await page.waitForFunction(() => document.querySelectorAll("#closest .pin-icon").length === 2);
  let names = await panelNames();
  assert.equal(names.length, 3, "two pins and one suggestion fill the three places");
  assert.match(names[0]!, /knitting/i);
  assert.match(names[1]!, /wriggly snake/i);
  assert.equal(await page.locator("#closest .closest-name .pin-icon").count(), 2, "only the pins are marked");
  assert.ok(await page.locator('.index-card.is-pinned').count() === 1, "the card of a pinned hand is marked");

  // Unpinning the first lets the second take its place and the suggestions come back.
  await page.click("#index-close");
  await page.waitForSelector("#hand-index", { state: "hidden", timeout: 5000 });
  await page.click("#closest .closest-item >> nth=0");
  await page.waitForSelector("#hand-detail:not([hidden])", { timeout: 5000 });
  await page.click('.pin-button[aria-label="Unpin from hints"]');
  await closeSheet();
  await page.waitForFunction(() => document.querySelectorAll("#closest .pin-icon").length === 1);
  names = await panelNames();
  assert.equal(names.length, 3);
  assert.match(names[0]!, /wriggly snake/i, "the remaining pin is the first hint now");
  await page.click("#closest .closest-item >> nth=0");
  await page.waitForSelector("#hand-detail:not([hidden])", { timeout: 5000 });
  await page.click('.pin-button[aria-label="Unpin from hints"]');
  await closeSheet();
  await page.waitForFunction(() => document.querySelectorAll("#closest .pin-icon").length === 0);
  assert.equal((await panelNames()).length, 3, "the suggestions fill all three places again");
  await assertNoTooltips(page, "the hints and the hand sheet");
  console.log("  ok  index of all hands, pinning to the hints");

  assert.deepEqual(errors, [], "the sheets: no errors");
  await page.context().close();
}

/** A Western game played on against the bots, and a reload that resumes it. */
async function playOn(browser: Browser, origin: string, shots: string | null): Promise<void> {
  const errors: string[] = [];
  const game = await newWesternGame(browser, origin, errors);
  const page = game.page;
  let payload = game.payload;
  // Play on against the bots through the same door the buttons use.
  const wallAtStart = payload.wall.remaining;
  for (let decisions = 0; decisions < 5 && payload.view.phase !== "finished"; decisions++) {
    await page.evaluate(async () => {
      const handle = window.mahjong!;
      const actions = handle.state()!.legalActions;
      const pick =
        actions.find((action) => action.type === "Draw") ??
        actions.find((action) => action.type === "Pass") ??
        actions.find((action) => action.type === "Discard") ??
        actions[0]!;
      await handle.act(pick);
    });
    payload = await yourMove(page);
  }
  assert.ok(payload.wall.remaining < wallAtStart, "the wall goes down as the table plays");
  assert.ok(payload.table.every((entry) => entry.discards.length > 0) || payload.view.phase === "finished", "every seat has thrown");
  await page.waitForTimeout(400);
  await assertDrawn(page, "play", shots);
  console.log(`  ok  played to a wall of ${payload.wall.remaining}`);

  // The game saves after every move: a reload resumes the same hand.
  const before = await settled(page);
  await page.reload();
  const after = await settled(page);
  assert.equal(after.view.handNumber, before.view.handNumber);
  assert.deepEqual(after.view.player.hand, before.view.player.hand, "the same tiles after a reload");
  assert.equal(after.wall.remaining, before.wall.remaining);
  console.log("  ok  reload resumes the saved hand");

  assert.deepEqual(errors, [], "play-through: no errors");
  await page.context().close();
}

/** The opening of a game: the throw for East, the throw for the wall, the deal; and how to skip it. */
async function opening(browser: Browser, origin: string, shots: string | null): Promise<void> {
  const watch = () => {
    // Record whether the opening's layer ever stood on the page.
    (window as unknown as { openingSeen: boolean }).openingSeen = false;
    new MutationObserver(() => {
      if (document.querySelector(".opening") !== null) (window as unknown as { openingSeen: boolean }).openingSeen = true;
    }).observe(document, { childList: true, subtree: true });
  };

  // A bot wins the throw: the dice are shown, then the wall's, then the deal; the bot throws first.
  {
    const errors: string[] = [];
    const page = await openPage(browser, errors);
    await page.addInitScript(watch);
    const seed = seedWithDealer("W");
    await page.goto(`${origin}/?seed=${seed}`);
    // All four seats throw, under the title "Who is East?" (checked at once: the card moves on in about two seconds).
    await page.waitForFunction(
      () => document.querySelectorAll(".opening-row .die").length === 8 && document.querySelector(".opening-card h2")?.textContent === "Who is East?",
      null,
      { timeout: READY_MS },
    );
    await page.waitForFunction(() => /\d/.test(document.querySelector(".opening-row.east .opening-total")?.textContent ?? ""), null, {
      timeout: READY_MS,
    });
    if (shots !== null) await page.screenshot({ path: join(shots, "opening-east.png") });
    await page.waitForFunction(() => /for the wall/.test(document.querySelector(".opening-card h2")?.textContent ?? ""), null, {
      timeout: READY_MS,
    });
    await page.waitForFunction(() => /Wind's wall/.test(document.querySelector(".opening-note")?.textContent ?? ""), null, {
      timeout: READY_MS,
    });
    await page.waitForSelector(".opening", { state: "detached", timeout: READY_MS });
    const payload = await yourMove(page);
    assert.equal(payload.view.dealer, "W", "the dice made West East");
    assert.equal(payload.view.handNumber, 1);
    assert.ok(
      payload.table.find((entry) => entry.seat === "W")!.discards.length > 0,
      "the bot that is East threw first",
    );
    await assertDrawn(page, "opening-dealt", shots);
    assert.deepEqual(errors, [], "opening: no errors");
    await page.context().close();
    console.log("  ok  the opening: dice for East, the wall's dice, the deal");
  }

  // Singapore: East throws three dice for the wall (S-014), which breaks between two stacks.
  {
    const errors: string[] = [];
    const page = await openPage(browser, errors);
    await page.addInitScript(() => localStorage.setItem("int-maj.game-style", "singapore"));
    await page.goto(`${origin}/?seed=sg-open-2`);
    await page.waitForFunction(
      () =>
        /for the wall/.test(document.querySelector(".opening-card h2")?.textContent ?? "") &&
        document.querySelectorAll(".opening-row .die").length === 3,
      null,
      { timeout: READY_MS },
    );
    await page.waitForSelector(".opening", { state: "detached", timeout: READY_MS });
    const payload = await settled(page);
    assert.equal(payload.style, "singapore", "a Singapore hand was dealt");
    assert.deepEqual(errors, [], "opening (Singapore): no errors");
    await page.context().close();
    console.log("  ok  the Singapore opening: three dice for the wall");
  }

  // A tap skips what is left, and the hand is the same.
  {
    const errors: string[] = [];
    const page = await openPage(browser, errors);
    await page.goto(`${origin}/?seed=${seedWithDealer("S")}`);
    await page.waitForSelector(".opening", { timeout: READY_MS });
    const started = Date.now();
    await page.mouse.click(VIEWPORT.width / 2, VIEWPORT.height / 3);
    await page.waitForSelector(".opening", { state: "detached", timeout: 3000 });
    assert.ok(Date.now() - started < 3000, "a tap cuts the opening short");
    // The tap started audio, which fetched and decoded the dice recordings from the built app.
    // The four dice takes are fetched and decoded one after another after the tap; a busy runner needs the same budget as any other ready wait.
    await page.waitForFunction(() => window.mahjong?.sound.samplesLoaded === 4, null, {
      timeout: READY_MS,
    });
    const payload = await yourMove(page);
    assert.equal(payload.view.dealer, "S");
    assert.ok(payload.view.player.hand.length >= 13, "the deal is complete");
    assert.deepEqual(errors, [], "skipped opening: no errors");
    await page.context().close();
    console.log("  ok  a tap skips the opening");
  }

  // Table animations set to Skip: no opening at all, no counters thrown, and the choice is remembered.
  {
    const errors: string[] = [];
    const page = await openPage(browser, errors);
    await page.goto(`${origin}/?seed=${seedWithDealer("N")}`);
    await page.waitForSelector(".opening", { timeout: READY_MS });
    await page.mouse.click(VIEWPORT.width / 2, VIEWPORT.height / 3);
    await yourMove(page);
    await page.click("#options");
    await page.waitForSelector("#options-sheet:not([hidden])", { timeout: 5000 });
    await page.click('#opening-pref [data-opening="off"]');
    await page.waitForSelector('#opening-pref [data-opening="off"][aria-checked=true]', { timeout: 5000 });
    assert.equal(await page.evaluate(() => localStorage.getItem("int-maj.opening")), "off", "the choice is remembered");
    await page.context().close();

    const fresh = await openPage(browser, errors);
    await fresh.addInitScript(watch);
    await fresh.addInitScript(() => localStorage.setItem("int-maj.opening", "off"));
    await fresh.goto(`${origin}/?seed=${seedWithDealer("E")}`);
    const payload = await yourMove(fresh);
    assert.equal(payload.view.dealer, "E");
    assert.equal(payload.view.player.hand.length, 14);
    assert.equal(await fresh.evaluate(() => (window as unknown as { openingSeen: boolean }).openingSeen), false, "no opening when it is off");
    await fresh.context().close();

    // The result card shows the final numbers at once, with no sticks thrown.
    const result = await openPage(browser, errors);
    await result.addInitScript(() => localStorage.setItem("int-maj.opening", "off"));
    await result.addInitScript(() => {
      (window as unknown as { sticksSeen: boolean }).sticksSeen = false;
      new MutationObserver(() => {
        if (document.querySelector(".stick-throw")) (window as unknown as { sticksSeen: boolean }).sticksSeen = true;
      }).observe(document, { subtree: true, childList: true });
    });
    await result.goto(`${origin}/?state=result`);
    await result.waitForSelector("#result:not([hidden])", { timeout: READY_MS });
    await result.waitForTimeout(1500);
    assert.equal(await result.evaluate(() => (window as unknown as { sticksSeen: boolean }).sticksSeen), false, "no counters thrown when off");
    const changes = await result.$$eval(".result-row span:nth-child(2)", (list) => list.map((cell) => cell.textContent));
    assert.ok(changes.some((text) => text !== "±0"), "the result shows the hand's changes at once");
    assert.deepEqual(errors, [], "table animations off: no errors");
    await result.context().close();
    console.log("  ok  Table animations set to Skip goes straight to play and to the numbers");
  }
}

/**
 * A first visit on an iPhone, held upright: the start screen shows (it needs
 * no table), the install steps open over it once, How to play marked, and
 * Practice works upright too. Turned sideways it stays. Play vs bots deals; Main menu brings it back with
 * Continue, and so does a reload. Practice: all three drills, Escape back.
 */
async function startScreen(browser: Browser, origin: string, shots: string | null): Promise<void> {
  const errors: string[] = [];
  const page = await openPage(browser, errors, {
    viewport: { width: VIEWPORT.height, height: VIEWPORT.width },
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  });
  await page.goto(`${origin}/`);
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });
  assert.equal(await page.locator("#start-continue").isVisible(), false, "start: nothing to continue on a first visit");
  assert.equal(await page.locator("#start-guide.start-first").count(), 1, "start: How to play is marked on a first visit");
  // The first visit opens the install steps by itself, with a way to put them off.
  await page.waitForSelector("#install-sheet:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.locator("#install-later").isVisible(), true, "install: the first ask can be put off");
  if (shots !== null) await page.screenshot({ path: join(shots, "install-first.png") });
  await page.click("#install-later");
  await page.waitForSelector("#install-sheet", { state: "hidden", timeout: READY_MS });
  // A first visit asks which mahjong before anything is played: no Play button until a style is picked.
  assert.equal(await page.getAttribute("#start", "data-step"), "styles", "start: a first visit asks which mahjong");
  assert.equal(await page.locator("#start-play").isVisible(), false, "start: no Play button before a style is picked");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-styles-upright.png") });
  await pickStyle(page, "western");
  assert.equal(await page.getAttribute("#start", "data-step"), "home", "start: a picked style opens its home");
  assert.equal(await page.textContent("#start-play-label"), "Play Western vs bots", "start: Play names the style");
  // Show me how (on the style's home) opens the same steps, without the put-off button.
  await page.click("#start-app-how");
  await page.waitForSelector("#install-sheet:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.locator("#install-later").isVisible(), false, "install: Show me how has only the close");
  await page.click("#install-close");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-upright.png") });

  // Practice needs no table: it works upright, and the phone's back returns to the menu.
  await page.click("#start-practice");
  await page.waitForSelector("#practice-hub", { state: "visible", timeout: READY_MS });
  // Learn & practice opens on its menu: the course's six lessons, then the advanced course's eight, then a card per drill.
  assert.equal(await page.locator("#practice-drill").isVisible(), false, "practice: no question on the menu");
  assert.equal(await page.locator("#practice-course .course-card:not(.course-advanced) .course-lesson").count(), 6, "practice: the course's six lessons come first");
  assert.equal(await page.locator("#course-advanced .course-lesson").count(), 8, "practice: the advanced course's eight lessons follow");
  assert.match((await page.textContent("#course-advanced")) ?? "", /Advanced 0\/8[\s\S]*Best after the beginner course/, "practice: the advanced course is open, best after the beginner one");
  assert.equal(await page.textContent("#practice-course .course-go"), "Start the course", "practice: a first visit starts the course");
  assert.deepEqual(
    await page.locator("#practice-kind [data-kind]").evaluateAll((cards) => cards.map((card) => (card as HTMLElement).dataset.kind)),
    ["name", "wait", "aim"],
    "practice: a card per drill, after the courses",
  );
  if (shots !== null) await page.screenshot({ path: join(shots, "practice-upright.png") });
  // A drill opens on its own page; the phone's back returns to the menu, and again to the start screen.
  await page.click('#practice-kind [data-kind="name"]');
  await page.waitForFunction(() => document.querySelectorAll("#practice-options .practice-option").length === 4);
  assert.equal(await page.locator("#practice-hub").isVisible(), false, "practice: the drill has its own page");
  assert.equal(await page.textContent("#practice-title"), "Name the hand", "practice: the drill's page names it");
  assert.equal(await page.locator("#practice-tiles .chip").count(), 14, "practice: fourteen tiles to name");
  if (shots !== null) await page.screenshot({ path: join(shots, "practice-drill-upright.png") });
  await page.goBack();
  await page.waitForSelector("#practice-hub", { state: "visible", timeout: READY_MS });
  assert.equal(await page.textContent("#practice-title"), "Learn & practice", "practice: back from a drill is the menu");
  await page.goBack();
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });
  assert.equal(await page.locator("#practice").isVisible(), false, "practice: back closes it");

  await page.setViewportSize(VIEWPORT);
  await page.waitForSelector(".rotate", { state: "hidden", timeout: READY_MS });
  assert.equal(await page.locator("#start").isVisible(), true, "start: stays when turned sideways");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-first.png") });

  // The level chosen here is the level in Settings.
  await page.click('#start-level [data-level="easy"]');
  assert.equal(await page.getAttribute('#level [data-level="easy"]', "aria-checked"), "true", "start: the level is the Settings level");
  await page.click('#start-level [data-level="medium"]');

  // A first Western game with no lesson done: the course is offered once, and can be declined.
  await page.click("#start-play");
  await page.waitForSelector("#start-course-offer:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.locator("#start").isVisible(), true, "start: the course offer waits for an answer");
  if (shots !== null) await page.screenshot({ path: join(shots, "course-offer.png") });
  await page.click("#start-offer-skip");
  await page.waitForSelector("#start", { state: "hidden", timeout: READY_MS });
  await yourMove(page);

  await page.click("#options");
  await page.click("#main-menu");
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });
  await page.waitForSelector("#start-continue", { state: "visible", timeout: READY_MS });
  assert.match((await page.textContent("#start-continue-note")) ?? "", /^Western · \w+ round · hand \d+ · [\d,]+ points/, "start: Continue names the style and the game");
  assert.equal(await page.textContent("#start-play-label"), "New Western game", "start: over a game, Play starts a new one in the style");
  // Settings over the start screen has no way out to take, and the same More rows; New game asks
  // before ending the game.
  await page.click("#start-settings");
  await page.waitForSelector("#options-sheet:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.locator("#main-menu").isVisible(), false, "start: Settings has no Main menu over the main menu");
  await page.click("#tab-more");
  assert.equal(await page.locator("#help").isVisible(), true, "start: More still has How to play");
  assert.equal(await page.locator("#reset-settings").isVisible(), true, "start: Settings can still be reset");
  assert.equal(await page.locator("#support-open").isVisible(), true, "start: Settings still has Support int-maj");
  await page.click("#options-close");
  // The licence link in the start screen's lower-left corner overlaps nothing, opens the notice over the
  // start screen, and Escape closes only the notice.
  const noticeOverlaps = await page.evaluate(() => {
    const f = document.querySelector("#start-notice")!.getBoundingClientRect();
    return Array.from(document.querySelectorAll("#start .start-head, #start .start-links, #start .start-choices > *"))
      .filter((el) => (el as HTMLElement).offsetParent !== null)
      .filter((el) => {
        const b = el.getBoundingClientRect();
        return !(b.right <= f.left || b.left >= f.right || b.bottom <= f.top || b.top >= f.bottom);
      })
      .map((el) => el.id || el.className);
  });
  assert.deepEqual(noticeOverlaps, [], "start: the licence link overlaps nothing");
  await page.click("#start-notice");
  await page.waitForSelector("#legal-sheet:not([hidden])", { timeout: READY_MS });
  assert.match((await page.textContent("#legal-sheet")) ?? "", /All rights reserved/, "start: the licence notice names the licence");
  await page.click('#legal-sheet .legal-row[data-page="legal-licence"]');
  await page.waitForSelector("#legal-licence:not([hidden])", { timeout: READY_MS });
  assert.match((await page.textContent("#legal-licence")) ?? "", /prior written permission/, "start: the Licence page shows the licence");
  await page.click("#legal-back");
  await page.click('#legal-sheet .legal-row[data-page="legal-credits"]');
  await page.waitForSelector("#legal-credits:not([hidden])", { timeout: READY_MS });
  await page.click('#legal-credits .legal-more[data-licence="ofl"]');
  assert.match((await page.textContent("#legal-credits")) ?? "", /SIL OPEN FONT LICENSE Version 1\.1/, "start: Credits shows the font's licence");
  const legalOverflow = await page.evaluate(() => {
    const card = document.querySelector("#legal-sheet .legal-card")!;
    return card.scrollWidth - card.clientWidth;
  });
  assert.ok(legalOverflow <= 1, "start: the Credits page does not scroll sideways");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#legal-home:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.locator("#legal-sheet").isVisible(), true, "start: Escape steps back to the first page");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#legal-sheet", { state: "hidden", timeout: READY_MS });
  assert.equal(await page.locator("#start").isVisible(), true, "start: closing the notice leaves the start screen");
  await page.click("#start-play");
  await page.waitForSelector("#start-new-confirm:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.locator("#start").isVisible(), true, "start: New game waits for the answer");
  await page.click("#start-new-keep");
  await page.waitForSelector("#start-new-confirm", { state: "hidden", timeout: READY_MS });
  await page.click("#start-continue");
  await page.waitForSelector("#start", { state: "hidden", timeout: READY_MS });

  await page.reload();
  await page.waitForSelector("#start-continue", { state: "visible", timeout: READY_MS });
  assert.equal(await page.locator("#start-guide.start-first").count(), 0, "start: How to play is marked only once");
  assert.equal(await page.locator("#install-sheet").isVisible(), false, "install: the steps open by themselves only once");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-continue.png") });
  await page.click("#start-friends");
  await page.waitForSelector("#room-sheet", { state: "visible", timeout: READY_MS });
  await page.click("#room-close");

  // Practice: answer, see what the tiles make, switch drills through the menu, back to the start screen.
  await page.click("#start-practice");
  await page.waitForSelector("#practice", { state: "visible", timeout: READY_MS });
  await page.click('#practice-kind [data-kind="name"]');
  await page.waitForFunction(() => document.querySelectorAll("#practice-options .practice-option").length === 4);
  assert.equal(await page.locator("#practice-tiles .chip").count(), 14, "practice: fourteen tiles to name");
  await page.click("#practice-options .practice-option >> nth=0");
  await page.waitForSelector("#practice-result", { state: "visible", timeout: READY_MS });
  assert.equal(await page.locator("#practice-options .practice-right").count(), 1, "practice: the answer is shown");
  if (shots !== null) await page.screenshot({ path: join(shots, "practice-name.png") });
  await page.click("#practice-back");
  await page.waitForSelector("#practice-hub", { state: "visible", timeout: READY_MS });
  await page.click('#practice-kind [data-kind="wait"]');
  await page.waitForFunction(() => document.querySelectorAll("#practice-options .practice-tile").length === 4);
  assert.equal(await page.locator("#practice-tiles .chip").count(), 13, "practice: thirteen tiles to complete");
  await page.click("#practice-options .practice-option >> nth=1");
  await page.waitForSelector("#practice-result", { state: "visible", timeout: READY_MS });
  assert.ok((await page.locator("#practice-reveal .chip").count()) > 0, "practice: the winning tiles are shown");
  if (shots !== null) await page.screenshot({ path: join(shots, "practice-wait.png") });
  await page.click("#practice-next");
  await page.waitForSelector("#practice-result", { state: "hidden", timeout: READY_MS });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#practice-hub", { state: "visible", timeout: READY_MS });
  await page.click('#practice-kind [data-kind="aim"]');
  await page.waitForFunction(() => document.querySelectorAll("#practice-options .practice-option").length === 4, null, { timeout: READY_MS });
  assert.equal(await page.locator("#practice-tiles .chip").count(), 13, "practice: thirteen tiles dealt");
  await page.click("#practice-options .practice-option >> nth=2");
  await page.waitForSelector("#practice-result", { state: "visible", timeout: READY_MS });
  assert.equal(await page.locator("#practice-options .practice-option small").count(), 4, "practice: each aim says how near it is");
  if (shots !== null) await page.screenshot({ path: join(shots, "practice-aim.png") });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#practice-hub", { state: "visible", timeout: READY_MS });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });

  await page.click("#start-continue");
  await yourMove(page);
  assert.deepEqual(errors, [], "start: no errors");
  await page.context().close();
  console.log("  ok  the start screen and Practice work upright; it deals, continues, comes back from Main menu, and Practice runs all three drills");
}

/**
 * A Singapore game from the start screen's Rules choice, dealt with the
 * Singapore house rules set in Settings, Rules (minimum tai, payment scale): the
 * Western panels stay out of sight, the walls hold 148 tiles, play goes on
 * and the scores count from 200 u. Rules back to Western brings Practice back.
 */
/** Every tab of the open guide: the tab names, and all their cards' text. */
async function guideText(page: Page): Promise<{ tabs: string[]; text: string }> {
  const tabs = await page.$$eval(".guide-tab", (items) => items.map((item) => item.textContent ?? ""));
  let text = "";
  for (let i = 1; i <= tabs.length; i++) {
    await page.click(`.guide-tab:nth-child(${i})`);
    text += `${(await page.textContent("#guide-body")) ?? ""}\n`;
  }
  await page.click(".guide-tab:nth-child(1)");
  return { tabs, text };
}

/**
 * What the open guide must look like, whatever its style: one text size, every
 * card as wide as its neighbours (a `.guide-wide` one spans the row), every
 * picture strip as tall as the others, every title at the same height in its
 * card, nothing overflowing its picture or the page, and iOS's text inflation
 * switched off. Returns the problems, empty when the tab is right. It runs in
 * the page, so it is plain JavaScript.
 */
function auditGuideTab(): string[] {
  const problems: string[] = [];
  const card = document.querySelector<HTMLElement>(".guide-card")!;
  const body = document.querySelector<HTMLElement>("#guide-body")!;
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  const same = (label: string, values: readonly number[]) => {
    if (values.some((value) => !near(value, values[0]!))) problems.push(`${label} differ: ${[...new Set(values.map(Math.round))].join(", ")}`);
  };

  const sizes = new Set<string>();
  for (const node of card.querySelectorAll<HTMLElement>(".guide-tab, #guide-body *")) {
    // The drawings, and the ▲ ▼ glyphs (icons, not text), keep their own size.
    if (node.closest("svg, .guide-arrow") !== null) continue;
    if (![...node.childNodes].some((child) => child.nodeType === 3 && (child.textContent ?? "").trim() !== "")) continue;
    sizes.add(getComputedStyle(node).fontSize);
  }
  if (sizes.size !== 1) problems.push(`more than one text size: ${[...sizes].join(", ")}`);

  const style = getComputedStyle(card) as CSSStyleDeclaration & { textSizeAdjust?: string; webkitTextSizeAdjust?: string };
  if ((style.textSizeAdjust ?? style.webkitTextSizeAdjust) !== "100%") problems.push("text-size-adjust is not 100%: iOS landscape inflates some of the text");

  const items = [...body.querySelectorAll<HTMLElement>(".guide-card-item")];
  if (items.length === 0) problems.push("no cards");
  const plain = items.filter((item) => !item.classList.contains("guide-wide"));
  same("card widths", plain.map((item) => item.getBoundingClientRect().width));
  same("picture strip heights", items.map((item) => item.querySelector(".guide-picture")!.getBoundingClientRect().height));
  same("title heights in their cards", plain.map((item) => item.querySelector("h3")!.getBoundingClientRect().top - item.getBoundingClientRect().top));
  const grid = body.querySelector<HTMLElement>(".guide-grid")!.getBoundingClientRect();
  for (const item of items.filter((one) => one.classList.contains("guide-wide"))) {
    if (!near(item.getBoundingClientRect().width, grid.width)) problems.push(`a wide card (${item.querySelector("h3")!.textContent}) does not span the row`);
  }

  for (const item of items) {
    const name = item.querySelector("h3")!.textContent;
    const strip = item.querySelector<HTMLElement>(".guide-picture")!.getBoundingClientRect();
    for (const part of item.querySelectorAll<HTMLElement>(".guide-picture *")) {
      const box = part.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.left < strip.left - 1 || box.right > strip.right + 1 || box.top < strip.top - 1 || box.bottom > strip.bottom + 1) {
        problems.push(`the picture of "${name}" overflows its strip`);
        break;
      }
    }
    if ((item.querySelector("p")?.textContent ?? "").trim() === "" || (name ?? "").trim() === "") problems.push(`a card has no title or text (${name})`);
  }
  if (body.scrollWidth > body.clientWidth + 1) problems.push("the guide scrolls sideways");
  return problems;
}

/**
 * Every style's guide, at a phone upright, a phone on its side (the iPhone
 * landscape that once showed it with mixed sizes) and a desktop: each tab is
 * audited (`auditGuideTab`). The styles are the ones the start screen offers,
 * so a style added later is checked without touching this, and it fails here
 * if it has no guide.
 */
/** The selected tab is fully inside the tab row (which scrolls sideways on a phone), once any scrolling has settled. */
async function assertTabInView(page: Page, message: string): Promise<void> {
  try {
    await page.waitForFunction(
      () => {
        const row = document.querySelector("#guide-tabs")!.getBoundingClientRect();
        const box = document.querySelector('#guide-tabs [aria-selected="true"]')!.getBoundingClientRect();
        return box.left >= row.left - 1 && box.right <= row.right + 1;
      },
      null,
      { timeout: 3000 },
    );
  } catch {
    assert.fail(`${message}: the selected tab is not in view in the tab row`);
  }
}

async function guideLayout(browser: Browser, origin: string, shots: string | null): Promise<void> {
  const errors: string[] = [];
  const probe = await openPage(browser, errors);
  await probe.goto(`${origin}/`);
  await probe.waitForSelector("#start-style-list [data-style]", { state: "visible", timeout: READY_MS });
  const styles = await probe.$$eval("#start-style-list [data-style]", (cards) => cards.map((card) => (card as HTMLElement).dataset.style ?? ""));
  await probe.context().close();
  assert.ok(styles.length >= 2 && styles.every((style) => style !== ""), "guide layout: the start screen offers the styles");
  const sizes = {
    "phone upright": { width: 390, height: 780 },
    "phone on its side": { width: 844, height: 390 },
    "small phone on its side": { width: 667, height: 375 },
    desktop: { width: 1280, height: 800 },
  };
  for (const style of styles) {
    for (const [sizeName, viewport] of Object.entries(sizes)) {
      const page = await openPage(browser, errors, { viewport, hasTouch: true });
      await page.addInitScript((id) => {
        localStorage.setItem("int-maj.game-style", id);
        localStorage.setItem("int-maj.opening", "off");
      }, style);
      await page.goto(`${origin}/`);
      await page.waitForSelector("#start-guide", { state: "visible", timeout: READY_MS });
      await page.click("#start-guide");
      await page.waitForSelector("#help-sheet:not([hidden]) .guide-card-item", { timeout: 5000 });
      const tabs = await page.locator(".guide-tab").count();
      assert.ok(tabs >= 2, `guide layout: ${style} has a guide with tabs`);
      for (let tab = 1; tab <= tabs; tab++) {
        await page.click(`.guide-tab:nth-child(${tab})`);
        await assertTabInView(page, `guide layout: ${style}, ${sizeName}, tab ${tab}, by tapping it`);
        const problems = await page.evaluate(auditGuideTab);
        assert.deepEqual(problems, [], `guide layout: ${style}, ${sizeName}, tab ${tab}`);
        if (shots !== null && (tab === 1 || tab === tabs)) await page.screenshot({ path: join(shots, `guide-${style}-${sizeName.replaceAll(" ", "-")}-${tab}.png`) });
      }
      // Walking on with "Next" at the bottom of each page brings every tab into view too, the last ("Using the app") included.
      await page.click(".guide-tab:nth-child(1)");
      for (let tab = 2; tab <= tabs; tab++) {
        await page.click(".guide-next");
        await assertTabInView(page, `guide layout: ${style}, ${sizeName}, tab ${tab}, by Next`);
      }
      // Opened again, the guide starts at the first tab, in view.
      await page.click("#help-close");
      await page.click("#start-guide");
      await assertTabInView(page, `guide layout: ${style}, ${sizeName}, reopened`);
      await page.context().close();
    }
  }
  assert.deepEqual(errors, [], "guide layout: no errors");
  console.log(`  ok  the guide of ${styles.join(" and ")}: one text size, equal cards and picture strips, at ${Object.keys(sizes).length} screen sizes`);
}

async function singaporeGame(browser: Browser, origin: string, shots: string | null): Promise<void> {
  const errors: string[] = [];
  const page = await openPage(browser, errors);
  await page.addInitScript(() => {
    localStorage.setItem("int-maj.pace", "faster");
    localStorage.setItem("int-maj.opening", "off");
  });
  await page.goto(`${origin}/`);
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });
  // Nothing is picked for a new player: the styles, each a card, and no Play button.
  assert.equal(await page.getAttribute("#start", "data-step"), "styles", "singapore: a first visit asks which mahjong");
  assert.equal(await page.locator("#start-play").isVisible(), false, "singapore: no Western game by default");
  assert.equal(await page.locator("#start-style-list [data-style]").count(), 3, "singapore: a card for each style");
  assert.doesNotMatch((await page.textContent('#start-style-list [data-style="singapore"]')) ?? "", /Alpha/, "singapore: its card has no Alpha badge");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-styles.png") });
  await pickStyle(page, "singapore");
  assert.equal(await page.getAttribute("#start", "data-step"), "home");
  assert.equal(await page.textContent("#start-play-label"), "Play Singapore vs bots", "singapore: Play names the style");
  assert.match((await page.textContent("#start-style-name")) ?? "", /Singapore mahjong/, "singapore: the home names the style");
  assert.equal(await page.locator("#start-practice").isVisible(), true, "singapore: Practice is offered");
  assert.equal(await page.textContent("#start-practice-note"), "New? A 10-minute course, then drills", "singapore: Learn & practice leads with its course");
  // Singapore practice, by the club rules: its own three drills, each answered once.
  await page.click("#start-practice");
  await page.waitForSelector("#practice", { state: "visible", timeout: READY_MS });
  assert.deepEqual(
    await page.locator("#practice-kind [data-kind]").evaluateAll((buttons) => buttons.map((button) => (button as HTMLElement).dataset.kind)),
    ["tai", "wait", "pay"],
    "singapore practice: its own drills",
  );
  // Its course comes first: six lessons, then the advanced course's six, open but best after the beginner one.
  assert.equal(await page.locator("#practice-course .course-card:not(.course-advanced) .course-lesson").count(), 6, "singapore practice: the course's six lessons come first");
  assert.equal(await page.locator("#course-advanced .course-lesson").count(), 6, "singapore practice: the advanced course's six lessons follow");
  assert.match((await page.textContent("#course-advanced")) ?? "", /Advanced 0\/6[\s\S]*Best after the beginner course/, "singapore practice: the advanced course is open, best after the beginner one");
  for (const drill of ["tai", "wait", "pay"]) {
    await page.click(`#practice-kind [data-kind="${drill}"]`);
    await page.waitForFunction(() => document.querySelectorAll("#practice-options .practice-option").length === 4, null, { timeout: READY_MS });
    assert.match((await page.textContent("#practice-rules")) ?? "", /club rules: 1-tai minimum · 5-tai limit/, "singapore practice: says which rules grade it");
    assert.equal(await page.locator("#practice-see").isVisible(), false, "singapore practice: no Western hand to open");
    assert.match((await page.textContent("#practice-context")) ?? "", /seat · \w+ round/, `singapore practice ${drill}: the seat and round`);
    await page.click("#practice-options .practice-option >> nth=0");
    await page.waitForSelector("#practice-result", { state: "visible", timeout: READY_MS });
    assert.equal(await page.locator("#practice-options .practice-right").count(), 1, `singapore practice ${drill}: the answer is shown`);
    if (shots !== null) await page.screenshot({ path: join(shots, `practice-sg-${drill}.png`) });
    await page.click("#practice-back");
    await page.waitForSelector("#practice-hub", { state: "visible", timeout: READY_MS });
  }
  await page.keyboard.press("Escape");
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });
  assert.equal(await page.locator("#start-hands").isVisible(), false, "singapore: All hands is Western only");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-singapore.png") });
  // Settings, Rules over the start screen shows the Singapore house rules; the next game is dealt with them.
  await page.click("#start-settings");
  await page.click("#tab-rules");
  await page.waitForSelector("#rules-singapore", { state: "visible", timeout: 5000 });
  assert.equal(await page.locator("#rules-western").isVisible(), false, "singapore: no Western house rules");
  assert.equal(await page.isDisabled("#rules-reset"), true, "singapore: the booklet's rules are the defaults");
  await page.click('#sg-min-tai [data-sg-value="2"]');
  await page.click('#sg-scale [data-sg-value="half"]');
  assert.equal(await page.getAttribute('#sg-scale [data-sg-value="half"]', "aria-checked"), "true");
  assert.equal(await page.isDisabled("#rules-reset"), false);
  if (shots !== null) await page.screenshot({ path: join(shots, "rules-singapore.png") });
  await page.click("#options-close");
  // Practice now follows the house rule, and says so: marked on the rules line, and a note once.
  await page.click("#start-practice");
  await page.waitForSelector("#practice", { state: "visible", timeout: READY_MS });
  await page.click('#practice-kind [data-kind="tai"]');
  await page.waitForSelector("#practice-drill", { state: "visible", timeout: READY_MS });
  assert.match((await page.textContent("#practice-rules")) ?? "", /your house rules: 2-tai minimum \(house rule; the club plays 1-tai minimum\)/, "singapore practice: a house rule is marked as one");
  await page.waitForSelector(".practice-notice", { state: "visible", timeout: 5000 });
  if (shots !== null) await page.screenshot({ path: join(shots, "practice-sg-house.png") });
  await page.click(".practice-notice button");
  assert.equal(await page.locator(".practice-notice").count(), 0, "singapore practice: the note goes once read");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#practice-hub", { state: "visible", timeout: READY_MS });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });
  // The first Singapore game with no lesson done: its course is offered once, and can be declined.
  await page.click("#start-play");
  await page.waitForSelector("#start-course-offer:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.textContent("#start-offer-q"), "New to Singapore mahjong?", "singapore: the offer names the style");
  await page.click("#start-offer-skip");
  await page.waitForSelector("#start", { state: "hidden", timeout: READY_MS });
  let payload = await yourMove(page);
  assert.equal(payload.style, "singapore", "singapore: the game is dealt in Singapore");
  assert.deepEqual(
    (payload.view as { styleOptions?: unknown }).styleOptions,
    { minTai: 2, limit: 5, scale: "half" },
    "singapore: dealt with the house rules chosen",
  );
  assert.equal(payload.wall.size, 148, "singapore: 148 tiles");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.game), "singapore");
  // The Western Goulash bar stays out of sight; Hints and the index of all hands are shown, each with its Singapore content.
  assert.equal(await page.locator("#goulash").isVisible(), false, "singapore: #goulash is not shown");
  assert.equal(await page.locator("#hints").isVisible(), true, "singapore: the Hints button is offered");
  assert.equal(await page.locator("#index-open").isVisible(), true, "singapore: the index of all hands is offered");
  // Hints: the scoring targets nearest to your tiles (or a line that none is in reach yet), a sheet behind each, a link to its entry in All hands.
  await page.waitForSelector("#closest:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.textContent("#closest .closest-title"), "Nearest scoring hands", "singapore hints: the panel is Singapore's");
  const targets = await page.locator("#closest .closest-item").count();
  assert.ok(targets <= 3, "singapore hints: at most three targets");
  if (targets === 0) {
    assert.match((await page.textContent("#closest .closest-empty")) ?? "", /Nothing in reach that scores yet/, "singapore hints: says so when nothing scores yet");
  } else {
    assert.match((await page.textContent("#closest .closest-item .closest-meta")) ?? "", /\d+ tai|Limit/, "singapore hints: a row says what it pays");
    if (shots !== null) await page.screenshot({ path: join(shots, "hints-singapore.png") });
    await page.click("#closest .closest-item >> nth=0");
    await page.waitForSelector("#hand-detail:not([hidden]) .detail-yours", { timeout: 5000 });
    assert.match((await page.textContent("#hand-detail .detail-facts")) ?? "", /Pays/, "singapore hints: the sheet says what it pays");
    if (shots !== null) await page.screenshot({ path: join(shots, "hints-singapore-sheet.png") });
    const link = page.locator("#hand-detail .detail-link");
    if ((await link.count()) > 0) {
      await link.click();
      await page.waitForSelector("#hand-index:not([hidden]) .index-card.index-card-focus", { timeout: READY_MS });
      assert.equal(await page.locator("#hand-detail").isVisible(), false, "singapore hints: the sheet closes for the index");
      await page.click("#index-close");
      await page.waitForSelector("#hand-index", { state: "hidden", timeout: 5000 });
    } else {
      await page.click("#hand-detail .detail-close");
    }
  }
  // Hints off hides the panel; on brings it back.
  await page.click("#hints");
  await page.waitForSelector("#closest", { state: "hidden", timeout: 5000 });
  await page.click("#hints");
  await page.waitForSelector("#closest:not([hidden])", { timeout: READY_MS });
  await assertDrawn(page, "singapore-table", shots);
  // The index of all hands: Singapore's own list, every tai element with its tiles, filters and search; nothing opens from a card.
  await page.click("#index-open");
  await page.waitForSelector("#hand-index:not([hidden]) .index-card", { timeout: READY_MS });
  assert.ok((await page.locator(".index-card").count()) >= 30, "singapore index: every element is listed");
  assert.equal(await page.locator('.index-card[data-pattern="sequence"] .index-value').textContent(), "4 tai", "singapore index: a hand's tai");
  assert.equal(await page.locator('.index-card[data-pattern="thirteen-wonders"] .index-value').textContent(), "Limit", "singapore index: a limit hand says Limit");
  assert.ok((await page.locator('.index-card[data-pattern="sequence"] .index-tiles .chip').count()) >= 14, "singapore index: example tiles");
  assert.equal(await page.locator(".index-card.is-pinned, .index-away, .index-pin").count(), 0, "singapore index: no pins or chances on its cards");
  assert.equal(await page.locator("#index-filters section").count(), 2, "singapore index: Kind and Value filters");
  const everything = await page.locator(".index-card").count();
  await page.fill("#index-search", "dragon");
  const dragons = await page.locator(".index-card").count();
  assert.ok(dragons > 0 && dragons < everything, "singapore index: the search narrows the list");
  await page.fill("#index-search", "");
  await page.click('#index-filters button:has-text("Limit hands")');
  assert.ok((await page.locator(".index-card").count()) < everything, "singapore index: a heading narrows the list");
  await page.click("#index-filters .index-reset");
  assert.equal(await page.locator(".index-card").count(), everything, "singapore index: reset shows every hand again");
  await page.click('.index-card[data-pattern="sequence"]');
  assert.equal(await page.locator("#hand-detail").isVisible(), false, "singapore index: a card opens no hand sheet");
  if (shots !== null) await page.screenshot({ path: join(shots, "index-singapore.png") });
  await page.click("#index-close");
  await page.waitForSelector("#hand-index", { state: "hidden", timeout: 5000 });
  // The guide at a Singapore table is the Singapore guide alone, with who deals next after a kong.
  await page.click("#options");
  await page.click("#tab-more");
  await page.click("#help");
  await page.waitForSelector("#guide-body .guide-card-item", { timeout: 5000 });
  const sgGuide = await guideText(page);
  assert.deepEqual(sgGuide.tabs, ["Basics", "Advanced", "Using the app"], "singapore: the guide's own tabs");
  assert.doesNotMatch(sgGuide.text, /Goulash|Fishing|Reshuffle|Closest hands|Companion|Western/, "singapore: nothing from Western in its guide");
  assert.match(sgGuide.text, /unless a kong was made in it/, "singapore: the guide says a kong moves the deal on");
  if (shots !== null) await page.screenshot({ path: join(shots, "guide-singapore.png") });
  await page.click("#help-close");
  await page.click("#options-close");
  // A few decisions, as the Western walk-through plays (a whole hand is the table API test's): the scores count from the 200 u start.
  for (let step = 0; step < 5 && payload.view.phase !== "finished"; step++) {
    const actions = payload.legalActions;
    const pick =
      actions.find((action) => action.type === "Pass") ?? actions.find((action) => action.type === "Discard") ?? actions[0]!;
    await page.evaluate((action) => window.mahjong!.act(action), pick);
    payload = await yourMove(page);
  }
  assert.doesNotMatch((await page.textContent("body")) ?? "", /16,000/, "singapore: no Western starting score");
  // At the table the Rules tab is offered (it was hidden before Singapore had house rules), with nothing pending.
  await page.click("#options");
  await page.click("#tab-rules");
  await page.waitForSelector("#rules-singapore", { state: "visible", timeout: 5000 });
  assert.equal(await page.locator("#sg-rules-pending").isVisible(), false, "singapore: the rules on the table are the ones chosen");
  await page.click('#sg-limit [data-sg-value="10"]');
  await page.waitForSelector("#sg-rules-pending", { state: "visible", timeout: 5000 });
  await page.click('#sg-limit [data-sg-value="5"]');
  await page.click("#options-close");

  await page.click("#options");
  await page.click("#main-menu");
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });
  // Change style: back to the cards, the current one marked; Western brings Practice back.
  await page.click("#start-change");
  assert.equal(await page.getAttribute("#start", "data-step"), "styles", "singapore: Change style shows the styles");
  assert.equal(await page.getAttribute('#start-style-list [data-style="singapore"]', "aria-current"), "true", "singapore: the style in use is marked");
  await pickStyle(page, "western");
  assert.equal(await page.locator("#start-practice").isVisible(), true, "singapore: Western brings Practice back");
  assert.match((await page.textContent("#start-continue-note")) ?? "", /^Singapore · /, "singapore: Continue still names the Singapore game");
  assert.equal(await page.textContent("#start-play-label"), "New Western game");
  await page.click("#start-play");
  await page.waitForSelector("#start-new-confirm:not([hidden])", { timeout: READY_MS });
  assert.match((await page.textContent("#start-new-ask")) ?? "", /new Western game\?.*Your Singapore game/, "singapore: the confirm names both styles");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-switch.png") });
  await page.click("#start-new-keep");
  assert.deepEqual(errors, [], "singapore: no errors");
  await page.context().close();
}

/** A Riichi game: the start card (Alpha), Settings, then a few turns of play and a riichi declared by the buttons and keys. */
async function riichiGame(browser: Browser, origin: string, shots: string | null): Promise<void> {
  const errors: string[] = [];
  const page = await openPage(browser, errors);
  await page.addInitScript(() => {
    localStorage.setItem("int-maj.pace", "faster");
    localStorage.setItem("int-maj.opening", "off");
  });
  await page.goto(`${origin}/`);
  await page.waitForSelector("#start", { state: "visible", timeout: READY_MS });
  assert.equal(await page.locator("#start-style-list [data-style]").count(), 3, "riichi: a card for each style");
  assert.match((await page.textContent('#start-style-list [data-style="riichi"]')) ?? "", /Alpha/, "riichi: its card has the Alpha badge");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-styles-riichi.png") });
  await pickStyle(page, "riichi");
  assert.equal(await page.getAttribute("#start", "data-step"), "home");
  assert.equal(await page.textContent("#start-play-label"), "Play Riichi vs bots", "riichi: Play names the style");
  assert.match((await page.textContent("#start-style-name")) ?? "", /Riichi mahjong/, "riichi: the home names the style");
  assert.equal(await page.locator("#start-practice").isVisible(), true, "riichi: Learn & practice is offered");
  assert.equal(await page.textContent("#start-practice-note"), "New? A 10-minute course, then drills", "riichi: Learn & practice leads with its course");
  // Learn & practice: the two courses, then Riichi's seven drills, each answered once.
  await page.click("#start-practice");
  await page.waitForSelector("#practice-course .course-card", { timeout: READY_MS });
  assert.equal(await page.locator("#practice-course .course-card:not(.course-advanced) .course-lessons li").count(), 6, "riichi: six beginner lessons");
  assert.match((await page.textContent("#practice-course")) ?? "", /Riichi and winning/, "riichi: the lessons by name");
  assert.equal(await page.locator("#course-advanced .course-lessons li").count(), 8, "riichi: the advanced course's eight lessons");
  assert.equal(await page.locator("#practice-drills-title").isVisible(), true, "riichi: the Practice heading over its drills");
  const riDrills = ["wait", "yaku", "count", "pay", "furiten", "safe", "name"];
  assert.deepEqual(
    await page.locator("#practice-kind [data-kind]").evaluateAll((buttons) => buttons.map((button) => (button as HTMLElement).dataset.kind)),
    riDrills,
    "riichi practice: its own drills",
  );
  if (shots !== null) await page.screenshot({ path: join(shots, "practice-riichi.png") });
  for (const drill of riDrills) {
    await page.click(`#practice-kind [data-kind="${drill}"]`);
    await page.waitForFunction(() => document.querySelectorAll("#practice-options .practice-option").length >= 3, null, { timeout: READY_MS });
    assert.match((await page.textContent("#practice-rules")) ?? "", /Casual rules/, `riichi practice ${drill}: says which rules grade it`);
    assert.equal(await page.locator("#practice-see").isVisible(), false, `riichi practice ${drill}: no Western hand to open`);
    assert.match((await page.textContent("#practice-context")) ?? "", /seat( \(dealer\))? · \w+ round/, `riichi practice ${drill}: the seat and round`);
    await page.click("#practice-options .practice-option >> nth=0");
    await page.waitForSelector("#practice-result", { state: "visible", timeout: READY_MS });
    assert.ok((await page.locator("#practice-options .practice-right").count()) >= 1, `riichi practice ${drill}: the answer is shown`);
    const read = (await page.textContent("#practice-drill")) ?? "";
    assert.doesNotMatch(read, /\b[JHRS]-\d|undefined|NaN/, `riichi practice ${drill}: no rule ids or broken words`);
    if (shots !== null) await page.screenshot({ path: join(shots, `practice-ri-${drill}.png`) });
    await page.click("#practice-back");
    await page.waitForSelector("#practice-hub", { state: "visible", timeout: READY_MS });
  }
  await page.click("#practice-back");
  await page.waitForSelector("#practice", { state: "hidden", timeout: 5000 });
  assert.equal(await page.locator("#start-hands").isVisible(), false, "riichi: no All hands yet");
  if (shots !== null) await page.screenshot({ path: join(shots, "start-riichi.png") });
  // Settings, Rules: the three presets, Casual the default; Custom opens its switches in three groups.
  await page.click("#start-settings");
  await page.click("#tab-rules");
  await page.waitForSelector("#rules-riichi", { state: "visible", timeout: 5000 });
  assert.equal(await page.locator("#rules-western").isVisible(), false, "riichi: no Western house rules");
  assert.equal(await page.locator("#rules-singapore").isVisible(), false, "riichi: no Singapore house rules");
  assert.equal(await page.getAttribute('#riichi-preset [data-riichi-preset="casual"]', "aria-checked"), "true", "riichi: Casual is the default");
  assert.equal(await page.locator("#riichi-custom").isVisible(), false, "riichi: the switches are Custom's");
  await page.click('#riichi-preset [data-riichi-preset="custom"]');
  await page.waitForSelector("#riichi-custom", { state: "visible", timeout: 5000 });
  assert.deepEqual(await page.locator("#riichi-custom h3").allTextContents(), ["Table", "Hands", "Events"], "riichi: three groups of switches");
  assert.equal(await page.locator("#riichi-custom .setting [data-riichi-value]").evaluateAll((list) => list.length > 0), true);
  if (shots !== null) await page.screenshot({ path: join(shots, "rules-riichi-custom.png") });
  await page.click('#riichi-preset [data-riichi-preset="tournament"]');
  assert.match((await page.textContent("#riichi-preset-note")) ?? "", /European Mahjong Association/, "riichi: the Tournament note");
  await page.click('#riichi-preset [data-riichi-preset="casual"]');
  await page.click("#options-close");
  // The first Play offers the course once; skipping it deals at once.
  await page.click("#start-play");
  await page.waitForSelector("#start-course-offer:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.textContent("#start-offer-q"), "New to Riichi mahjong?", "riichi: the offer names the style");
  await page.click("#start-offer-skip");
  await page.waitForSelector("#start", { state: "hidden", timeout: READY_MS });
  let payload = await yourMove(page);
  assert.equal(payload.style, "riichi", "riichi: the game is dealt in Riichi");
  assert.equal(payload.wall.size, 136, "riichi: 136 tiles");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.game), "riichi");
  assert.equal(await page.locator("#hints").isVisible(), true, "riichi: the Hints button is offered");
  assert.equal(await page.locator("#index-open").isVisible(), true, "riichi: the index of all hands is offered");
  assert.equal(await page.locator("#goulash").isVisible(), false, "riichi: no Goulash bar");
  // Hints: the yaku in reach, in han, a sheet behind each, a link to its entry in All hands.
  await page.waitForSelector("#closest:not([hidden])", { timeout: READY_MS });
  assert.equal(await page.textContent("#closest .closest-title"), "Yaku in reach", "riichi hints: the panel is Riichi's");
  const targets = await page.locator("#closest .closest-item").count();
  assert.ok(targets >= 1 && targets <= 3, "riichi hints: one to three lines");
  assert.match((await page.textContent("#closest .closest-item .closest-meta")) ?? "", /\d+ han|Yakuman/, "riichi hints: a row says its han");
  if (shots !== null) await page.screenshot({ path: join(shots, "hints-riichi.png") });
  await page.click("#closest .closest-item >> nth=0");
  await page.waitForSelector("#hand-detail:not([hidden]) .detail-yours", { timeout: 5000 });
  assert.match((await page.textContent("#hand-detail .detail-facts")) ?? "", /Worth/, "riichi hints: the sheet says what it is worth");
  if (shots !== null) await page.screenshot({ path: join(shots, "hints-riichi-sheet.png") });
  await page.click("#hand-detail .detail-link");
  await page.waitForSelector("#hand-index:not([hidden]) .index-card.index-card-focus", { timeout: READY_MS });
  // All hands: the yaku by han, with Casual's double yakuman forms and open tanyao.
  assert.match((await page.textContent("#index-filters")) ?? "", /1 han.*2 han.*3 and 6 han.*Yakuman.*Not a yaku/s, "riichi all hands: filtered by han");
  assert.match((await page.textContent('#index-list [data-pattern="kokushi"]')) ?? "", /double yakuman/, "riichi all hands: Casual's double forms");
  assert.match((await page.textContent('#index-list [data-pattern="tanyao"]')) ?? "", /Open or closed/, "riichi all hands: open tanyao in Casual");
  if (shots !== null) await page.screenshot({ path: join(shots, "all-hands-riichi.png") });
  await page.fill("#index-search", "flush");
  assert.equal(await page.locator("#index-list .index-card").count(), 2, "riichi all hands: the search finds the two flushes");
  await page.fill("#index-search", "");
  await page.click("#index-close");
  await page.waitForSelector("#hand-index", { state: "hidden", timeout: 5000 });
  // Hints off hides the panel; on brings it back.
  await page.click("#hints");
  await page.waitForSelector("#closest", { state: "hidden", timeout: 5000 });
  await page.click("#hints");
  await page.waitForSelector("#closest:not([hidden])", { timeout: READY_MS });
  // The dora indicator is turned up on the dead wall; the bar over the table says nothing while there is nothing to say.
  const dora = (await page.evaluate(() => (window.mahjong?.state()?.view as { styleTable?: { doraIndicators?: string[] } } | undefined)?.styleTable?.doraIndicators ?? [])) as string[];
  assert.ok(dora.length >= 1, "riichi: a dora indicator is turned up");
  assert.equal(await page.locator("#riichi-bar").count(), 0, "riichi: no bar, so no dora chips over the table");
  assert.doesNotMatch((await page.textContent("body")) ?? "", /16,000/, "riichi: no Western starting score");
  await assertDrawn(page, "riichi-table", shots);
  // The guide at a Riichi table is the Riichi guide alone.
  await page.click("#options");
  await page.click("#tab-more");
  await page.click("#help");
  await page.waitForSelector("#guide-body .guide-card-item", { timeout: 5000 });
  const guide = await guideText(page);
  assert.deepEqual(guide.tabs, ["Basics", "Advanced", "Using the app"], "riichi: the guide's own tabs");
  assert.doesNotMatch(guide.text, /Goulash|Fishing|Companion|Western|Singapore/, "riichi: nothing from another style in its guide");
  assert.match(guide.text, /furiten/i, "riichi: the guide explains furiten");
  await page.click("#help-close");
  await page.click("#options-close");
  // A few decisions: passing and throwing.
  for (let step = 0; step < 5 && payload.view.phase !== "finished"; step++) {
    const actions = payload.legalActions;
    const pick = actions.find((action) => action.type === "Pass") ?? actions.find((action) => action.type === "Discard") ?? actions[0]!;
    await page.evaluate((action) => window.mahjong!.act(action), pick);
    payload = await yourMove(page);
  }
  assert.equal(await page.locator("#riichi-bar").count(), 0, "riichi: still no bar over the table");
  // At the table the Rules tab shows Riichi's rules, with nothing pending.
  await page.click("#options");
  await page.click("#tab-rules");
  await page.waitForSelector("#rules-riichi", { state: "visible", timeout: 5000 });
  assert.equal(await page.locator("#riichi-rules-pending").isVisible(), false, "riichi: the rules on the table are the ones chosen");
  await page.click('#riichi-preset [data-riichi-preset="tournament"]');
  await page.waitForSelector("#riichi-rules-pending", { state: "visible", timeout: 5000 });
  await page.click('#riichi-preset [data-riichi-preset="casual"]');
  await page.click("#options-close");
  assert.deepEqual(errors, [], "riichi: no errors");
  await page.context().close();
}

/**
 * One online room for the smoke run. `npm run dev` serves no rooms Worker, so
 * the real room object runs here, and each phone's `/api/room/*` requests
 * reach it through Playwright's routing: `route` for opening a room,
 * `routeWebSocket` for the socket. Its alarms are plain timers.
 */
function smokeRoom() {
  const data = new Map<string, unknown>();
  const sockets: RoomSocket[] = [];
  let alarm: ReturnType<typeof setTimeout> | undefined;
  const state: RoomObjectState = {
    storage: {
      get: async <T>(key: string) => structuredClone(data.get(key)) as T | undefined,
      put: async (key, value) => void data.set(key, structuredClone(value)),
      delete: async (key) => data.delete(key),
      deleteAll: async () => data.clear(),
      setAlarm: async (time) => {
        clearTimeout(alarm);
        alarm = setTimeout(() => void object.alarm(), Math.max(0, time - Date.now()));
      },
      deleteAlarm: async () => clearTimeout(alarm),
    },
    acceptWebSocket: (socket) => void sockets.push(socket),
    getWebSockets: () => [...sockets],
  };
  const object: RoomObject = new RoomObject(state, {}, {
    now: () => Date.now(),
    random: () => crypto.randomUUID(),
    pair: () => assert.fail("sockets come through routeWebSocket"),
    upgrade: () => assert.fail("sockets come through routeWebSocket"),
  });
  const rooms = { idFromName: (name: string) => name, get: () => ({ fetch: (request: Request) => object.fetch(request) }) };

  return {
    /** Send this phone's room requests to the room. */
    async attach(context: BrowserContext): Promise<void> {
      await context.route("**/api/room/new", async (route) => {
        const request = route.request();
        const answer = await handleRoom(
          new Request("https://int/api/room/new", { method: "POST", body: request.postData() ?? "" }),
          { ROOMS: rooms },
        );
        await route.fulfill({ status: answer.status, contentType: "application/json", body: await answer.text() });
      });
      await context.routeWebSocket(/\/api\/room\/[A-Z0-9]{4}$/, (ws) => {
        let attachment: unknown = { seat: null };
        const socket: RoomSocket = {
          send: (message) => ws.send(message),
          close: () => void ws.close(),
          serializeAttachment: (value) => void (attachment = structuredClone(value)),
          deserializeAttachment: () => attachment,
        };
        state.acceptWebSocket(socket);
        ws.onMessage((message) => void object.webSocketMessage(socket, String(message)));
        ws.onClose(() => {
          sockets.splice(sockets.indexOf(socket), 1);
          void object.webSocketClose(socket);
        });
      });
    },
    close: () => clearTimeout(alarm),
  };
}

/** Two phones in one Singapore room: the creator's Rules choice, the shared link, the lobby, the deal, a rejoin. */
async function singaporeRoom(browser: Browser, origin: string, shots: string | null): Promise<void> {
  const errors: string[] = [];
  const room = smokeRoom();
  const phone = async () => {
    const page = await openPage(browser, errors, { viewport: VIEWPORT, hasTouch: true, serviceWorkers: "block" });
    await room.attach(page.context());
    await page.addInitScript(() => {
      localStorage.setItem("int-maj.pace", "faster");
      localStorage.setItem("int-maj.opening", "off");
    });
    return page;
  };
  try {
    const ann = await phone();
    await ann.goto(`${origin}/`);
    await ann.waitForSelector("#start", { state: "visible", timeout: READY_MS });
    await pickStyle(ann, "singapore");
    await ann.click("#start-friends");
    await ann.fill("#room-name", "Ann");
    await ann.click("#room-create");
    await ann.waitForSelector("#room-lobby-view", { state: "visible", timeout: READY_MS });
    const rulesOn = (page: Page) => page.getAttribute('#room-rules [aria-checked="true"]', "data-room-rules");
    assert.equal(await rulesOn(ann), "singapore", "room: a new room plays the Rules picked on the start screen");
    assert.match((await ann.textContent("#room-rules-name")) ?? "", /Singapore/);
    const code = ((await ann.textContent("#room-code-text")) ?? "").trim();

    const bo = await phone();
    await bo.goto(`${origin}/?room=${code}&rules=singapore`);
    await bo.waitForSelector("#room-sheet", { state: "visible", timeout: READY_MS });
    assert.equal(await bo.textContent("#room-invite"), `Room ${code} · Singapore rules`, "room: the join sheet names the rules");
    await bo.fill("#room-name", "Bo");
    await bo.click("#room-join-form button[type=submit]");
    await bo.waitForSelector("#room-lobby-view", { state: "visible", timeout: READY_MS });
    await ann.waitForFunction(() => document.querySelectorAll("#room-seats .room-seat:not(.room-bot)").length === 2);
    assert.equal(await rulesOn(bo), "singapore", "room: the lobby shows the room's rules to who joins");

    // Anyone seated may change the rules before the deal; every phone follows.
    await bo.click('#room-rules [data-room-rules="western"]');
    await ann.waitForFunction(() => document.querySelector('#room-rules [aria-checked="true"]')?.getAttribute("data-room-rules") === "western");
    await bo.click('#room-rules [data-room-rules="singapore"]');
    await ann.waitForFunction(() => document.querySelector('#room-rules [aria-checked="true"]')?.getAttribute("data-room-rules") === "singapore");
    await ann.click('#room-timer [data-seconds="null"]');
    if (shots !== null) await ann.screenshot({ path: join(shots, "room-singapore-lobby.png") });

    await ann.click("#room-start");
    for (const page of [ann, bo]) {
      await page.waitForFunction(() => window.mahjong?.online() === true && window.mahjong.state()?.style === "singapore", null, {
        timeout: READY_MS,
      });
      assert.equal(await page.evaluate(() => document.documentElement.dataset.game), "singapore", "room: the table is Singapore's");
    }
    const seats = await Promise.all([ann, bo].map((page) => page.evaluate(() => window.mahjong!.state()!.seat)));
    assert.notEqual(seats[0], seats[1], "room: each phone has its own seat");
    if (shots !== null) await bo.screenshot({ path: join(shots, "room-singapore-table.png") });

    // A reload takes the same seat back, still at the Singapore table.
    await bo.reload();
    await bo.waitForFunction(() => window.mahjong?.online() === true && window.mahjong.state()?.style === "singapore", null, {
      timeout: READY_MS,
    });
    assert.equal(await bo.evaluate(() => window.mahjong!.state()!.seat), seats[1], "room: a reload rejoins the same seat");
    assert.deepEqual(errors, [], "room: no errors");
    for (const page of [ann, bo]) await page.context().close();
  } finally {
    room.close();
  }
}

function option(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

type Step = readonly [title: string, run: (browser: Browser, origin: string, shots: string | null) => Promise<void>];

/**
 * A lesson of the course (`?course=western&lesson=4`, Calls) on a phone: the
 * coach leads step by step, lights the button it asks for, refuses another
 * move with a nudge, and ends on its card with the next lesson.
 */
async function courseLesson(browser: Browser, origin: string, shots: string | null): Promise<void> {
  const errors: string[] = [];
  const page = await openPage(browser, errors);
  await page.goto(`${origin}/?course=western&lesson=4`);
  await page.waitForSelector("#coach", { timeout: READY_MS });
  assert.match((await page.textContent("#coach .coach-where")) ?? "", /Lesson 4 of 6 · Calls/, "course: the coach names the lesson");
  let nudged = false;
  for (let guard = 0; guard < 200; guard++) {
    if ((await page.locator("#lesson-end").count()) > 0) break;
    await page.waitForTimeout(250);
    const now = await page.evaluate(() => ({ course: window.mahjong!.course(), busy: window.mahjong!.busy(), legal: window.mahjong!.state()?.legalActions ?? [] }));
    const course = now.course;
    if (course === null || now.busy || !course.ready || course.expect === null) continue;
    const expect = course.expect;
    if ("next" in expect) {
      await page.click("#coach .coach-next");
      continue;
    }
    if (!("act" in expect)) continue;
    if (expect.act === "Discard") {
      // A wrong throw is refused with a nudge, once.
      if (!nudged) {
        const wrong = now.legal.find((action) => action.type === "Discard" && action.tile !== expect.tile);
        assert.ok(wrong !== undefined, "course: another tile to try");
        await page.evaluate((action) => window.mahjong!.act(action), wrong);
        await page.waitForSelector("#coach .coach-nudge", { timeout: READY_MS });
        assert.deepEqual(await page.evaluate(() => window.mahjong!.course()?.step), course.step, "course: a wrong throw is not taken");
        nudged = true;
        if (shots !== null) await page.screenshot({ path: join(shots, "course-nudge.png") });
      }
      assert.deepEqual(await page.evaluate(() => window.mahjong!.coached()), [expect.tile], "course: the tile asked for carries the arrow");
      const action = now.legal.find((item) => item.type === "Discard" && item.tile === expect.tile)!;
      await page.evaluate((item) => window.mahjong!.act(item), action);
      continue;
    }
    // A call: its button is lit, the others dimmed.
    const lit = page.locator("#actions .act.coach-target");
    await lit.waitFor({ timeout: READY_MS });
    if (shots !== null && expect.act === "Claim") await page.screenshot({ path: join(shots, `course-${expect.kind}.png`) });
    await lit.click();
  }
  await page.waitForSelector("#lesson-end", { timeout: READY_MS });
  assert.equal(nudged, true, "course: the lesson asked for a throw");
  assert.match((await page.textContent("#lesson-end")) ?? "", /Lesson done: Calls[\s\S]*Next lesson/, "course: the end card leads on");
  if (shots !== null) await page.screenshot({ path: join(shots, "course-end.png") });
  await assertNoTooltips(page, "course");
  assert.deepEqual(errors, [], "course: no errors");
  await page.context().close();
  console.log("  ok  a lesson of the course, played by its coach");
}

/**
 * Every lesson of a style's advanced course (`?course=western-advanced&lesson=1..8`,
 * `?course=singapore-advanced&lesson=1..6`) on a phone, played by its coach:
 * sets shown (any tap on the table goes on and throws nothing), throws, calls,
 * kongs, a Pass, fishing, the three Goulash exchanges and the Bouquet choice,
 * each lit or marked as asked, to the end card.
 */
const advancedLessons =
  (style: StyleId, names: readonly string[], lessons: readonly number[]) =>
  async (browser: Browser, origin: string, shots: string | null): Promise<void> => {
  const errors: string[] = [];
  const page = await openPage(browser, errors);
  const shot = style === "western" ? "advanced" : `${style}-advanced`;
  let lockTried = false;
  for (const index of lessons.map((lesson) => lesson - 1)) {
    const name = names[index]!;
    await page.goto(`${origin}/?course=${style}-advanced&lesson=${index + 1}`);
    await page.waitForSelector("#coach", { timeout: READY_MS });
    assert.match((await page.textContent("#coach .coach-where")) ?? "", new RegExp(`Advanced ${index + 1} of ${names.length} · ${name}`), `advanced: the coach names ${name}`);
    for (let guard = 0; guard < 300; guard++) {
      if ((await page.locator("#lesson-end").count()) > 0) break;
      await page.waitForTimeout(200);
      const now = await page.evaluate(() => ({ course: window.mahjong!.course(), busy: window.mahjong!.busy(), legal: window.mahjong!.state()?.legalActions ?? [] }));
      const course = now.course;
      if (course === null || now.busy || !course.ready || course.expect === null) continue;
      const expect = course.expect;
      if ("next" in expect) {
        // While the coach asks for Next, no hint marks a tile (owner, 2026-12-03).
        assert.deepEqual(await page.evaluate(() => [...window.mahjong!.readyMarks(), ...window.mahjong!.fishing()]), [], `advanced ${name}: no arrows while the coach asks for Next`);
        // The hand is locked: a tap on it lifts nothing and points at Next (once a run).
        const point = lockTried ? null : await page.evaluate(() => window.mahjong!.handPoint());
        if (point !== null) {
          lockTried = true;
          await page.mouse.click(point.x, point.y);
          await page.waitForSelector("#coach .coach-next.coach-nudged", { timeout: READY_MS });
          assert.equal(await page.evaluate(() => window.mahjong!.lifted()), null, `advanced ${name}: a tap on the locked hand lifts nothing`);
          assert.match((await page.textContent("#coach .coach-nudge")) ?? "", /Tap Next/, `advanced ${name}: the coach points at Next`);
          assert.equal(await page.evaluate(() => window.mahjong!.course()?.step), course.step, `advanced ${name}: the tap did not go on`);
        }
        if ((await page.locator("#coach .coach-next").count()) > 0) await page.click("#coach .coach-next");
        continue;
      }
      if ("show" in expect) {
        // A set to recognise is shown, ringed (owner, 2026-12-03): no tile is asked for, and any tap goes on.
        await page.waitForFunction((keys) => [...new Set(window.mahjong!.coached())].sort().join() === [...keys].sort().join(), expect.show, { timeout: READY_MS });
        if (shots !== null) await page.screenshot({ path: join(shots, `${shot}-${index + 1}-${course.step}-show.png`) });
        const before = await page.evaluate(() => window.mahjong!.hand().length);
        const view = page.viewportSize()!;
        await page.mouse.click(view.width / 2, view.height / 2);
        await page.waitForFunction((step) => window.mahjong!.course()?.step !== step, course.step, { timeout: READY_MS });
        assert.equal(await page.evaluate(() => window.mahjong!.hand().length), before, `advanced ${name}: the tap that went on threw nothing`);
        continue;
      }
      if (!("act" in expect)) continue;
      if (expect.act === "Discard") {
        assert.deepEqual(await page.evaluate(() => window.mahjong!.coached()), [expect.tile], `advanced ${name}: the tile asked for carries the arrow`);
        const action = now.legal.find((item) => item.type === "Discard" && item.tile === expect.tile)!;
        await page.evaluate((item) => window.mahjong!.act(item), action);
        continue;
      }
      if (expect.act === "Riichi") {
        // The lit Riichi button arms the hand; the tile with the arrow declares it.
        assert.deepEqual(await page.evaluate(() => window.mahjong!.coached()), [expect.tile], `advanced ${name}: the riichi tile carries the arrow`);
        await page.locator('#actions .act.coach-target[data-act="Riichi"]').click();
        const action = now.legal.find((item) => item.type === "Riichi" && item.tile === expect.tile)!;
        await page.evaluate((item) => window.mahjong!.act(item), action);
        await page.waitForFunction((step) => window.mahjong!.course()?.step !== step, course.step, { timeout: READY_MS });
        continue;
      }
      // A call, a kong, a Pass, fishing, a Bouquet choice, the Goulash's Pass 3 tiles or Nine terminals: its button is lit.
      const lit = page.locator("#actions .act.coach-target");
      await lit.first().waitFor({ timeout: READY_MS });
      if (shots !== null && style !== "western") await page.screenshot({ path: join(shots, `${shot}-${index + 1}-${course.step}-${expect.act}.png`) });
      if (expect.act === "GoulashExchange") {
        const exchange = now.legal.find((item) => item.type === "GoulashExchange")!;
        await page.evaluate((item) => window.mahjong!.act(item), exchange);
      } else await lit.first().click();
      await page.waitForFunction((step) => window.mahjong!.course()?.step !== step, course.step, { timeout: READY_MS });
    }
    await page.waitForSelector("#lesson-end", { timeout: READY_MS });
    const end = (await page.textContent("#lesson-end")) ?? "";
    assert.match(end, new RegExp(`Lesson done: ${name}`), `advanced: ${name} ends on its card`);
    if (index < names.length - 1) assert.match(end, /Next lesson/, `advanced: ${name} leads on`);
    if (shots !== null) await page.screenshot({ path: join(shots, `${shot}-${index + 1}.png`) });
  }
  // The last lesson's card has Back only.
  if (lessons.includes(names.length)) {
    assert.doesNotMatch((await page.textContent("#lesson-end")) ?? "", /Next lesson/, `advanced ${style}: the last card has no Next lesson`);
  }
  await assertNoTooltips(page, `advanced ${style}`);
  assert.deepEqual(errors, [], `advanced ${style}: no errors`);
  await page.context().close();
  console.log(`  ok  the ${style} advanced course, lessons ${lessons.join(", ")} played by its coach`);
};

/**
 * Every lesson of the Singapore beginner course (`?course=singapore&lesson=1..6`)
 * on a phone, played by its coach: the bonus tiles set out, sets shown (any
 * tap goes on and throws nothing), throws, a pung, a chow, a kong and Mah
 * Jong, each marked or lit as asked; the guided hand played to its end, and
 * the last card with the first game and the club rule sheet.
 */
const SINGAPORE_LESSONS = ["The tiles", "The aim", "A turn", "Calls", "Winning", "Your first hand"];
/**
 * A style's beginner course played by its coach, as a player follows it: Next,
 * a tap while a set is shown, the throw with the arrow, the lit button (Riichi:
 * the lit Riichi button, then the tile), and the guided hand to its end.
 * `lastCard` checks the end card after the last lesson.
 */
const beginnerLessons = (style: "singapore" | "riichi", names: readonly string[], lastCard: (page: Page) => Promise<void>) => (lessons: readonly number[]) => async (browser: Browser, origin: string, shots: string | null): Promise<void> => {
  const errors: string[] = [];
  const page = await openPage(browser, errors);
  for (const index of lessons.map((lesson) => lesson - 1)) {
    const name = names[index]!;
    await page.goto(`${origin}/?course=${style}&lesson=${index + 1}`);
    await page.waitForSelector("#coach", { timeout: READY_MS });
    assert.match((await page.textContent("#coach .coach-where")) ?? "", new RegExp(`Lesson ${index + 1} of 6 · ${name}`), `${style} course: the coach names ${name}`);
    for (let guard = 0; guard < 600; guard++) {
      if ((await page.locator("#lesson-end").count()) > 0) break;
      await page.waitForTimeout(200);
      const now = await page.evaluate(() => ({ course: window.mahjong!.course(), busy: window.mahjong!.busy(), legal: window.mahjong!.state()?.legalActions ?? [] }));
      const course = now.course;
      if (course === null || now.busy || !course.ready || course.expect === null) continue;
      const expect = course.expect;
      if ("next" in expect) {
        if ((await page.locator("#coach .coach-next").count()) > 0) await page.click("#coach .coach-next");
        continue;
      }
      if ("show" in expect) {
        await page.waitForFunction((keys) => [...new Set(window.mahjong!.coached())].sort().join() === [...keys].sort().join(), expect.show, { timeout: READY_MS });
        if (shots !== null) await page.screenshot({ path: join(shots, `${style}-${index + 1}-${course.step}-show.png`) });
        const before = await page.evaluate(() => window.mahjong!.hand().length);
        const view = page.viewportSize()!;
        await page.mouse.click(view.width / 2, view.height / 2);
        await page.waitForFunction((step) => window.mahjong!.course()?.step !== step, course.step, { timeout: READY_MS });
        assert.equal(await page.evaluate(() => window.mahjong!.hand().length), before, `${style} ${name}: the tap that went on threw nothing`);
        continue;
      }
      if ("play" in expect) {
        // The guided hand: win when offered, let calls go by, throw the last tile in hand.
        const choice =
          now.legal.find((item) => item.type === "Win") ??
          now.legal.find((item) => item.type === "Pass") ??
          [...now.legal].reverse().find((item) => item.type === "Discard") ??
          now.legal.find((item) => item.type === "ShowTenpai");
        if (choice !== undefined) await page.evaluate((item) => window.mahjong!.act(item), choice);
        continue;
      }
      if (!("act" in expect)) continue;
      if (expect.act === "Discard") {
        assert.deepEqual(await page.evaluate(() => window.mahjong!.coached()), [expect.tile], `${style} ${name}: the tile asked for carries the arrow`);
        const action = now.legal.find((item) => item.type === "Discard" && item.tile === expect.tile)!;
        await page.evaluate((item) => window.mahjong!.act(item), action);
        continue;
      }
      if (expect.act === "Riichi") {
        // The lit Riichi button arms the hand; the tile with the arrow declares it.
        assert.deepEqual(await page.evaluate(() => window.mahjong!.coached()), [expect.tile], `${style} ${name}: the riichi tile carries the arrow`);
        await page.locator('#actions .act.coach-target[data-act="Riichi"]').click();
        if (shots !== null) await page.screenshot({ path: join(shots, `${style}-${index + 1}-${course.step}-riichi.png`) });
        const action = now.legal.find((item) => item.type === "Riichi" && item.tile === expect.tile)!;
        await page.evaluate((item) => window.mahjong!.act(item), action);
        await page.waitForFunction((step) => window.mahjong!.course()?.step !== step, course.step, { timeout: READY_MS });
        continue;
      }
      // A call, a kong or a win: its button is lit.
      const lit = page.locator("#actions .act.coach-target");
      await lit.first().waitFor({ timeout: READY_MS });
      if (shots !== null) await page.screenshot({ path: join(shots, `${style}-${index + 1}-${course.step}-${expect.act}.png`) });
      await lit.first().click();
      await page.waitForFunction((step) => window.mahjong!.course()?.step !== step, course.step, { timeout: READY_MS });
    }
    await page.waitForSelector("#lesson-end", { timeout: READY_MS });
    const end = (await page.textContent("#lesson-end")) ?? "";
    if (index < names.length - 1) assert.match(end, new RegExp(`Lesson done: ${name}[\\s\\S]*Next lesson`), `${style} course: ${name} leads on`);
    if (shots !== null) await page.screenshot({ path: join(shots, `${style}-${index + 1}.png`) });
  }
  if (lessons.includes(names.length)) await lastCard(page);
  await assertNoTooltips(page, `${style} course`);
  assert.deepEqual(errors, [], `${style} course: no errors`);
  await page.context().close();
  console.log(`  ok  the ${style} course, lessons ${lessons.join(", ")} played by its coach`);
};


const singaporeLessons = beginnerLessons("singapore", SINGAPORE_LESSONS, async (page) => {
  // The last card: the first game on Easy, and Go deeper with the club rule sheet (no books).
  const end = (await page.textContent("#lesson-end")) ?? "";
  assert.match(end, /You know the basics[\s\S]*Advanced course[\s\S]*Play your first game[\s\S]*Go deeper[\s\S]*Singapore rules \(PDF\)/, "singapore course: the last card, with the way on to the advanced course");
  assert.doesNotMatch(end, /ISBN/, "singapore course: no books");
  assert.equal(await page.getAttribute("#lesson-end .go-deeper a", "href"), "https://www.mah-jong.workers.dev/singapore-rules", "singapore course: the rule sheet's link");
});

const RIICHI_LESSONS = ["The tiles", "The aim", "A turn", "Calls", "Riichi and winning", "Your first hand"];

const riichiLessons = beginnerLessons("riichi", RIICHI_LESSONS, async (page) => {
  // The last card: the first game on Easy, the advanced course, and Go deeper with the club rule sheet.
  const end = (await page.textContent("#lesson-end")) ?? "";
  assert.match(end, /You know the basics[\s\S]*Advanced course[\s\S]*Play your first game[\s\S]*Go deeper[\s\S]*Riichi rules \(PDF\)/, "riichi course: the last card");
  assert.doesNotMatch(end, /ISBN/, "riichi course: no books");
  assert.equal(await page.getAttribute("#lesson-end .go-deeper a", "href"), "https://www.mah-jong.workers.dev/riichi-rules", "riichi course: the rule sheet's link");
});

/*
 * The parts of the run. Each part is one CI job (`.github/workflows/test.yml`
 * reads the list from `--list`), so the jobs run side by side; within a part
 * the steps run one after another, as several software-rendered pages side by
 * side in one job starve the runner. The list is built, not written out:
 *
 * - the shared screens, in two parts (`screens-opening`, `screens-start`);
 * - per style, from STYLE_SMOKE: its review boards (every board of
 *   `src/table/scenarios.ts` played in that style), its games
 *   (`play-<style>-<name>`, each a few minutes) and each of its courses
 *   (`course-<course>`);
 * - boards and lessons are cut into parts of at most BOARDS_PER_PART and
 *   LESSONS_PER_PART, as evenly as they go (`boards-western-1`, `-2`, ...),
 *   so a part stays at about 2 to 4 minutes as the boards and courses grow.
 *
 * A new style in `PLAYABLE_STYLES` (`src/core/kernel/style.ts`) is a type error here
 * until it has its STYLE_SMOKE entry, and its boards get their own part by
 * themselves; CI picks every new part up with no change to the workflow.
 */
const BOARDS_PER_PART = 9;
const LESSONS_PER_PART = 4;

type Run = Step[1];

/** A course and the lessons the run plays, each part a slice of them. */
interface CourseSmoke {
  /** The course's id, as `?course=` takes it. */
  readonly id: string;
  /** The lessons played, numbered from 1. */
  readonly lessons: readonly number[];
  readonly title: string;
  readonly run: (lessons: readonly number[]) => Run;
}

/** What the run covers of one style, beyond its review boards. */
interface StyleSmoke {
  /** Games played against the bots: each entry its own part, `play-<style>-<name>`. */
  readonly play: Readonly<Record<string, readonly Step[]>>;
  readonly courses: readonly CourseSmoke[];
}

const WESTERN_ADVANCED = ["Fishing", "Special hands", "Scoring", "Payments", "Goulash", "Flowers and the Bouquet", "False Mah Jong", "Reading the table"];
const RIICHI_ADVANCED = ["Yaku", "Dora", "Furiten", "Han and fu", "Payments and sticks", "Rounds, dealer and draws", "Big hands", "Reading the table"];
const SINGAPORE_ADVANCED = ["Tai and payment", "Instant payments: kongs", "Instant payments: bites and sets", "Paying for all", "Missed tiles", "The end of the wall"];
const numbered = (names: readonly string[]): number[] => names.map((_, index) => index + 1);

const STYLE_SMOKE: Readonly<Record<PlayableStyleId, StyleSmoke>> = {
  western: {
    play: {
      touch: [["A game by touch", (browser, origin) => playTouch(browser, origin)]],
      sheets: [["A game's sheets", (browser, origin) => playSheets(browser, origin)]],
      game: [
        ["A game played on", playOn],
        ["Auto zoom", (browser, origin) => autoZoomCheck(browser, origin)],
      ],
    },
    courses: [
      // One lesson of the beginner course, with a wrong throw refused.
      { id: "western", lessons: [4], title: "A lesson of the course", run: () => courseLesson },
      { id: "western-advanced", lessons: numbered(WESTERN_ADVANCED), title: "The advanced course", run: (lessons) => advancedLessons("western", WESTERN_ADVANCED, lessons) },
    ],
  },
  riichi: {
    play: {
      game: [["A Riichi game", riichiGame]],
    },
    courses: [
      { id: "riichi", lessons: numbered(RIICHI_LESSONS), title: "The Riichi course", run: riichiLessons },
      { id: "riichi-advanced", lessons: numbered(RIICHI_ADVANCED), title: "The Riichi advanced course", run: (lessons) => advancedLessons("riichi", RIICHI_ADVANCED, lessons) },
    ],
  },
  singapore: {
    play: {
      game: [["A Singapore game", singaporeGame]],
      room: [["A Singapore room, two phones", singaporeRoom]],
    },
    courses: [
      { id: "singapore", lessons: numbered(SINGAPORE_LESSONS), title: "The Singapore course", run: singaporeLessons },
      { id: "singapore-advanced", lessons: numbered(SINGAPORE_ADVANCED), title: "The Singapore advanced course", run: (lessons) => advancedLessons("singapore", SINGAPORE_ADVANCED, lessons) },
    ],
  },
};

/** `items` cut into the fewest slices of at most `most`, as even as they go. */
function slices<T>(items: readonly T[], most: number): T[][] {
  const count = Math.ceil(items.length / most);
  return Array.from({ length: count }, (_, index) => items.slice(Math.floor((index * items.length) / count), Math.floor(((index + 1) * items.length) / count)));
}

/** Named parts `<name>-1`, `<name>-2`, ..., or just `<name>` when there is one. */
function numberedParts<T>(name: string, groups: readonly T[][], steps: (group: T[]) => Step[]): [string, Step[]][] {
  return groups.map((group, index) => [groups.length === 1 ? name : `${name}-${index + 1}`, steps(group)]);
}

function buildParts(): Map<string, readonly Step[]> {
  const parts = new Map<string, readonly Step[]>([
    ["screens-opening", [
      ["Loading", (browser, origin) => loadTiming(browser, origin)],
      ["The opening of a hand", opening],
    ]],
    ["screens-start", [
      ["The first visit on a phone", startScreen],
      ["The guide of every style", guideLayout],
    ]],
  ]);
  for (const style of PLAYABLE_STYLES) {
    const boards = SCENARIO_NAMES.filter((name) => (SCENARIOS[name].style ?? "western") === style);
    for (const [name, steps] of numberedParts(`boards-${style}`, slices(boards, BOARDS_PER_PART), (group) => [["Review boards", reviewBoards(group)]])) parts.set(name, steps);
    const smoke = STYLE_SMOKE[style];
    for (const [name, steps] of Object.entries(smoke.play)) parts.set(`play-${style}-${name}`, steps);
    for (const course of smoke.courses) {
      for (const [name, steps] of numberedParts(`course-${course.id}`, slices(course.lessons, LESSONS_PER_PART), (group) => [[course.title, course.run(group)]])) parts.set(name, steps);
    }
  }
  return parts;
}

const PARTS = buildParts();

const argv = process.argv.slice(2);
if (argv.includes("--list")) {
  // The parts as a JSON array: CI's smoke matrix.
  console.log(JSON.stringify([...PARTS.keys()]));
  process.exit(0);
}

// `--part` takes a part's name (CI's matrix passes exactly one), or else the
// start of several (`--part boards`, `--part course-singapore`); with none,
// every part runs, one after another. A name is never read as a start:
// `course-western` is that part alone, not the advanced course's too.
const partOption = option(argv, "--part");
const parts =
  partOption === undefined ? [...PARTS.keys()]
  : PARTS.has(partOption) ? [partOption]
  : [...PARTS.keys()].filter((name) => name.startsWith(`${partOption}-`));
if (parts.length === 0) {
  console.error(`Unknown --part ${partOption}: one of ${[...PARTS.keys()].join(", ")} (or the start of several).`);
  process.exit(1);
}
if (argv.includes("--dry-run")) {
  // The parts this run would play, as JSON, and nothing played.
  console.log(JSON.stringify(parts));
  process.exit(0);
}

const shotsOption = option(argv, "--shots");
const shots = shotsOption === undefined ? null : resolve(shotsOption);
if (shots !== null) await mkdir(shots, { recursive: true });

let chromium: typeof import("playwright").chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.error("Playwright is not installed: run `npm ci` (and `npx playwright install chromium` once).");
  process.exit(1);
}

const dist = await mkdtemp(join(tmpdir(), "int-maj-smoke-"));
await build(dist);
const server = await serve(dist, 0);
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const browser = await chromium.launch();
let failed = false;
try {
  for (const name of parts) {
    for (const [title, run] of PARTS.get(name)!) {
      console.log(title);
      await run(browser, origin, shots);
    }
  }
  console.log(`Smoke test passed (${parts.join(", ")}).`);
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await browser.close();
  server.close();
  await rm(dist, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
