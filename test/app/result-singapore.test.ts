/**
 * The Singapore result screen's text (`app/src/result-singapore.ts`): the tai
 * lines name their tiles, the total shows the cap, the payout sentence matches
 * the ledger (shooter, self-draw, paying for all, the shooter-pays-all house
 * rule), and the instant payments add up per event. Built from the engine's
 * own result for a played hand as well as from hand-made ones.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createApiContext, routeApi } from "../../src/table/api.ts";
import { GameStore } from "../../src/table/session.ts";
import type { LedgerEntry, Seat } from "../../src/table/local.ts";

const { drawnDealerNote, instantLines, payoutLines, roundEndNote, singaporeDetails, taiRows, taiTotal, winDealerNote } = await import("../../app/src/result-singapore.ts");

const NAME: Record<Seat, string> = { E: "East", S: "South", W: "West", N: "North" };
const name = (seat: Seat) => NAME[seat];
const win = (from: Seat, points: number, reason = "Sequence Hand, 2 tai"): LedgerEntry =>
  ({ from, to: "E", points, reason, kind: "win" }) as LedgerEntry;

const details = {
  tai: 5,
  raw: 7,
  base: 7,
  cap: 5,
  unit: 16,
  limit: false,
  elements: [
    { id: "animal", name: "Animal a1", tai: 1, rule: "S-060" },
    { id: "dragon-pong", name: "Pong of dR", tai: 1, rule: "S-063" },
    { id: "own-flower", name: "Own flower f1", tai: 1, rule: "S-061" },
    { id: "full-flush", name: "Full Flush", tai: 4, rule: "S-074" },
    { id: "fully-concealed", name: "Fully Concealed Hand", tai: 1, howWon: true, rule: "S-098" },
  ],
};

describe("Singapore result", () => {
  it("names the tiles in the tai lines and marks how the hand was won", () => {
    const rows = taiRows(singaporeDetails(details)!);
    assert.deepEqual(
      rows.map((row: { what: string; value: string; tile: string | null }) => [row.what, row.value, row.tile]),
      [
        ["Animal: Cat", "1 tai", "a1"],
        ["Pong of red dragons", "1 tai", "dR"],
        ["Own flower: Plum", "1 tai", "f1"],
        ["Full Flush", "4 tai", null],
        ["Fully Concealed Hand", "1 tai", null],
      ],
    );
    assert.deepEqual(rows.map((row: { howWon: boolean }) => row.howWon), [false, false, false, false, true]);
  });

  it("shows the cap when the tai pass it, and a limit hand as the limit", () => {
    assert.equal(taiTotal(singaporeDetails(details)!), "7 tai, capped at 5");
    assert.equal(taiTotal(singaporeDetails({ ...details, raw: 3, tai: 3 })!), "3 tai");
    assert.equal(taiTotal(singaporeDetails({ ...details, raw: 5, limit: true })!), "5 tai (the limit)");
    assert.equal(singaporeDetails(null), null);
    assert.equal(singaporeDetails({ ground: 20 }), null);
  });

  it("says who paid: the shooter double on a discard, everyone double when self-drawn", () => {
    const d = singaporeDetails({ ...details, tai: 2, raw: 2, unit: 2 })!;
    const discard = payoutLines({ details: d, ledger: [win("S", 2), win("W", 4), win("N", 2)], winner: "E", from: "W", selfDrawn: false, name });
    assert.equal(discard[0], "West discarded the winning tile and pays 4; the other two pay 2 each, 8 in all.");
    assert.equal(discard[1], "At 2 tai a single share is 2.");
    const drawn = payoutLines({ details: d, ledger: [win("S", 4), win("W", 4), win("N", 4)], winner: "E", from: null, selfDrawn: true, name });
    assert.equal(drawn[0], "Self-drawn: each of the others pays 4, 12 in all.");
  });

  it("names the one who pays for all, and the shooter-pays-all house rule", () => {
    const d = singaporeDetails({ ...details, paidForAllBy: "N" })!;
    const all = payoutLines({ details: d, ledger: [win("N", 64)], winner: "E", from: "N", selfDrawn: false, name });
    assert.equal(all[0], "North pays for all: 64 to East, what all three would have paid.");
    assert.match(all[1]!, /high-risk tile/);
    const shooter = payoutLines({ details: singaporeDetails(details)!, ledger: [win("S", 64)], winner: "E", from: "S", selfDrawn: false, name });
    assert.equal(shooter[0], "South discarded the winning tile and pays for all: 64.");
  });

  it("adds up each instant payment over its payers, and leaves the win out", () => {
    const during = (from: Seat, to: Seat, points: number, reason: string, kind: string) =>
      ({ from, to, points, reason, kind, during: true }) as LedgerEntry;
    const lines = instantLines([
      during("S", "E", 2, "exposed bite: Cat and Mouse", "singapore:bite"),
      during("W", "E", 2, "exposed bite: Cat and Mouse", "singapore:bite"),
      during("N", "E", 2, "exposed bite: Cat and Mouse", "singapore:bite"),
      during("E", "W", 4, "concealed kong", "singapore:kong"),
      during("S", "W", 4, "concealed kong", "singapore:kong"),
      win("S", 2),
    ]);
    assert.deepEqual(lines, [
      { to: "E", points: 6, what: "Exposed bite: Cat and Mouse" },
      { to: "W", points: 8, what: "Concealed kong" },
    ]);
  });

  it("keeps two kongs in a row apart (Kong on Kong)", () => {
    const during = (from: Seat, to: Seat, points: number) =>
      ({ from, to, points, reason: "concealed kong", kind: "singapore:kong", during: true }) as LedgerEntry;
    const lines = instantLines([during("S", "E", 4), during("W", "E", 4), during("N", "E", 4), during("S", "E", 4), during("W", "E", 4), during("N", "E", 4)]);
    assert.deepEqual(lines, [
      { to: "E", points: 12, what: "Concealed kong" },
      { to: "E", points: 12, what: "Concealed kong" },
    ]);
  });

  it("reads the engine's own result for a played Singapore hand", () => {
    const store = new GameStore({ defaultSeed: "result-sg" });
    const context = createApiContext(store);
    const call = (method: string, path: string, body?: unknown) => {
      const url = new URL(path, "http://local.invalid");
      return JSON.parse(JSON.stringify(routeApi(context, { method, path: url.pathname, query: url.searchParams, body })!.body));
    };
    const payload = call("GET", "/api/scenario?state=sgresult");
    const outcome = payload.outcome;
    assert.equal(outcome.kind, "win");
    const d = singaporeDetails(outcome.details);
    assert.ok(d !== null, "the result carries its tai");
    assert.ok(taiRows(d).length >= 3);
    const lines = payoutLines({ details: d, ledger: outcome.ledger, winner: outcome.winner, from: outcome.from, selfDrawn: outcome.selfDrawn, name });
    assert.ok(lines.length === 2 && !lines.some((line: string) => /undefined|NaN/.test(line)), lines.join(" | "));
  });

  it("says why a drawn hand keeps or passes the deal (S-130)", () => {
    const base = { drawn: true, dealer: "S" };
    assert.equal(
      drawnDealerNote({ ...base, kongs: 0, nextDealer: "S" }, name),
      "No kong was made in this hand, so the deal stays with South (S-130).",
    );
    assert.equal(
      drawnDealerNote({ ...base, kongs: 2, nextDealer: "W" }, name),
      "A kong was made in this hand, so the deal passes to West (S-130).",
    );
    assert.equal(drawnDealerNote({ ...base, kongs: 1, nextDealer: "W" }, (seat) => (seat === "W" ? "You" : name(seat))), "A kong was made in this hand, so the deal passes to you (S-130).");
    assert.equal(drawnDealerNote(undefined, name), null);
    assert.equal(drawnDealerNote(details, name), null);
  });

  it("says where the deal goes after a win (S-121) and when a round ends (S-122, S-123)", () => {
    const you = (seat: Seat) => (seat === "E" ? "You" : name(seat));
    assert.equal(
      winDealerNote({ dealer: "S", nextDealer: "S", round: "E", roundEnds: false }, "S", name),
      "South won as dealer, so the deal stays with South (S-121).",
    );
    assert.equal(
      winDealerNote({ dealer: "N", nextDealer: "E", round: "E", roundEnds: false }, "E", you),
      "The dealer did not win, so the deal passes to you: you are East next hand (S-121).",
    );
    assert.equal(
      winDealerNote({ dealer: "S", nextDealer: "W", round: "E", roundEnds: false }, "N", name),
      "The dealer did not win, so the deal passes to West: West is East next hand (S-121).",
    );
    assert.equal(winDealerNote({ drawn: true, dealer: "S", nextDealer: "W" }, "N", name), null);
    assert.equal(winDealerNote(undefined, "N", name), null);
    assert.equal(roundEndNote({ roundEnds: false, round: "E" }), null);
    assert.equal(roundEndNote({ roundEnds: true, round: "E" }), "The East round is over, so the South round begins (S-122).");
    assert.equal(roundEndNote({ roundEnds: true, round: "N" }), "This was the last hand of the North round, so the game is over (S-123).");
  });
});
