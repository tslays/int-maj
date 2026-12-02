/**
 * The result card at a glance, per style (`app/src/result-face.ts`,
 * `singaporeFace` in `app/src/result-singapore.ts`): a Western hand shows its
 * points, made of ground score and doubles, with the doubles as chips; a
 * Singapore hand shows its tai and share, every element as a chip, a short
 * payout line and who deals next. The itemised sheets stay behind one button.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createApiContext, routeApi } from "../../src/table/api.ts";
import { GameStore } from "../../src/table/session.ts";
import type { LedgerEntry, Seat } from "../../src/table/local.ts";

const { westernFace, westernPayLine } = await import("../../app/src/result-face.ts");
const { dealerShort, drawnDealerShort, payoutShort, roundShort, singaporeDetails, singaporeFace } = await import("../../app/src/result-singapore.ts");

const NAME: Record<Seat, string> = { E: "East", S: "South", W: "West", N: "North" };
const name = (seat: Seat) => NAME[seat];
const asYou = (you: Seat) => (seat: Seat) => (seat === you ? "You" : NAME[seat]);
const win = (from: Seat, to: Seat, points: number): LedgerEntry => ({ from, to, points, reason: "win", kind: "win" }) as LedgerEntry;

function scenario(state: string) {
  const context = createApiContext(new GameStore({ defaultSeed: `face-${state}` }));
  const url = new URL(`/api/scenario?state=${state}`, "http://local.invalid");
  return JSON.parse(JSON.stringify(routeApi(context, { method: "GET", path: url.pathname, query: url.searchParams })!.body));
}

describe("the Western result face", () => {
  it("shows the hand's points as ground score times doubles, the doubles as chips", () => {
    const payload = scenario("result");
    const outcome = payload.outcome;
    const face = westernFace({ outcome, dealer: payload.view.dealer, name, cite: true, pages: "Illustrated p. 34" });
    assert.equal(face.figure!.unit, "points");
    assert.equal(face.figure!.value, (outcome.raw ?? outcome.ground).toLocaleString("en"));
    assert.match(face.figure!.note!, new RegExp(`^${outcome.ground}( × 2|, no doubles)`));
    const doubles = outcome.items.filter((item: { kind: string }) => item.kind === "double");
    assert.equal(face.chips.length, doubles.length);
    assert.ok(face.chips.every((chip: { value: string }) => /^×\d+$/.test(chip.value)));
    // The sheet: the book's words for the hand, the ground score and doubles item by item, the payment notes.
    assert.equal(face.sheet!.title, "Score sheet");
    assert.equal(face.about, null, "a scored hand keeps the book's words in the sheet");
    assert.match(face.sheet!.intro!, /Illustrated p\. 34$/);
    assert.match(face.sheet!.sections[0]!.heading, /^Ground score = \d+$/);
    assert.ok(face.sheet!.notes.some((note: string) => /nearest 100/.test(note)));
    assert.ok(face.payLine !== null && !/undefined|NaN/.test(face.payLine), face.payLine ?? "");
  });

  it("shows a capped hand at the limit, with the full sum in the note", () => {
    const outcome = {
      kind: "win", winner: "S", from: null, selfDrawn: true, ground: 50, doubles: 6, raw: 3200, points: 1000, limit: 1000,
      tier: "calculate", items: [], ledger: [], patternDescription: null,
    };
    const face = westernFace({ outcome: outcome as never, dealer: "E", name, cite: true, pages: "" });
    assert.deepEqual(face.figure, { value: "1,000", unit: "points", note: "50 × 2⁶ = 3,200, limit 1,000" });
  });

  it("shows a printed special hand by its tier", () => {
    const outcome = {
      kind: "win", winner: "S", from: "W", selfDrawn: false, ground: null, doubles: null, raw: null, points: 500, limit: 1000,
      tier: "half", items: null, ledger: [], patternDescription: "Some special hand.",
    };
    const face = westernFace({ outcome: outcome as never, dealer: "E", name, cite: true, pages: "" });
    assert.deepEqual(face.figure, { value: "500", unit: "points", note: "Half limit" });
    assert.equal(face.chips.length, 0);
    // What the hand is, at a glance; the sheet is about the hand.
    assert.equal(face.about, "Some special hand.");
    assert.equal(face.sheet!.title, "About this hand");
    assert.equal(face.sheet!.sections.length, 0);
  });

  it("shows nothing to score for a drawn hand", () => {
    const face = westernFace({ outcome: { kind: "drawn", winner: null, ledger: [] } as never, dealer: "E", name, cite: true, pages: "" });
    assert.equal(face.figure, null);
    assert.equal(face.sheet, null);
  });

  it("says what the winner received, East paying or receiving double", () => {
    assert.equal(westernPayLine([win("E", "N", 800), win("S", "N", 400), win("W", "N", 400)], "N", "E", name), "North receives 400 each, East 800");
    assert.equal(westernPayLine([win("E", "N", 800), win("S", "N", 400), win("W", "N", 400)], "N", "E", asYou("E")), "North receives 400 each, East (you) 800");
    assert.equal(westernPayLine([win("S", "E", 800), win("W", "E", 800), win("N", "E", 800)], "E", "E", asYou("E")), "You receive 800 each (East is paid double)");
    assert.equal(westernPayLine([], "N", "E", name), null);
  });
});

describe("the Singapore result face", () => {
  it("shows the tai and a share, every element as a chip, and who deals next", () => {
    const payload = scenario("sgresult");
    const outcome = payload.outcome;
    const face = singaporeFace({ outcome, dealer: payload.view.dealer, name, cite: true, pages: "" });
    const tai = singaporeDetails(outcome.details)!;
    assert.equal(face.figure!.unit, "tai");
    assert.equal(face.figure!.value, String(tai.tai));
    assert.match(face.figure!.note!, new RegExp(`${tai.unit} a share`));
    assert.equal(face.chips.length, tai.elements.length);
    assert.ok(face.payLine !== null && /pays \d+/.test(face.payLine), face.payLine ?? "");
    assert.ok(face.badges.some((text: string) => /deal/.test(text)), face.badges.join(" | "));
    // The full sentences, with their rules, are in the sheet.
    assert.equal(face.sheet!.title, "Tai and payments");
    assert.ok(face.sheet!.notes.some((note: string) => /a single share is \d+/.test(note)));
    assert.ok(face.sheet!.notes.some((note: string) => /deal (stays|passes)/.test(note)));
    assert.ok(!face.badges.some((text: string) => /S-\d/.test(text)), "no rule numbers at a glance");
  });

  it("says how the win was paid in a few words", () => {
    const d = singaporeDetails({ tai: 2, raw: 2, cap: 5, unit: 2, limit: false, elements: [] })!;
    const sg = (from: Seat, points: number) => win(from, "E", points);
    assert.equal(payoutShort({ details: d, ledger: [sg("S", 2), sg("W", 4), sg("N", 2)], winner: "E", from: "W", selfDrawn: false, name }), "West pays 4, the others 2 each");
    assert.equal(payoutShort({ details: d, ledger: [sg("S", 2), sg("W", 4), sg("N", 2)], winner: "E", from: "W", selfDrawn: false, name: asYou("W") }), "You pay 4, the others 2 each");
    assert.equal(payoutShort({ details: d, ledger: [sg("S", 4), sg("W", 4), sg("N", 4)], winner: "E", from: null, selfDrawn: true, name }), "Self-drawn: each pays 4");
    assert.equal(payoutShort({ details: { ...d, paidForAllBy: "N" }, ledger: [sg("N", 12)], winner: "E", from: "N", selfDrawn: false, name }), "North pays for all: 12");
    assert.equal(payoutShort({ details: d, ledger: [sg("S", 12)], winner: "E", from: "S", selfDrawn: false, name }), "South pays it all: 12");
    assert.equal(payoutShort({ details: d, ledger: [], winner: "E", from: null, selfDrawn: true, name }), null);
  });

  it("says who deals next and when a round ends", () => {
    assert.equal(dealerShort({ dealer: "E", nextDealer: "E" }, asYou("E")), "You keep the deal");
    assert.equal(dealerShort({ dealer: "E", nextDealer: "S" }, name), "South deals next");
    assert.equal(dealerShort({ dealer: "E", nextDealer: "S" }, asYou("S")), "You deal next");
    assert.equal(dealerShort(null, name), null);
    assert.equal(roundShort({ roundEnds: true, round: "E" }), "The South round begins");
    assert.equal(roundShort({ roundEnds: true, round: "N" }), "Last hand of the game");
    assert.equal(roundShort({ roundEnds: false, round: "E" }), null);
  });

  it("says why the deal moves or stays after a drawn hand (S-130)", () => {
    const drawn = { drawn: true, dealer: "E" };
    assert.equal(drawnDealerShort({ ...drawn, kongs: 0, nextDealer: "E" }, asYou("E")), "No kong was made: you keep the deal");
    assert.equal(drawnDealerShort({ ...drawn, kongs: 0, nextDealer: "E" }, name), "No kong was made: East keeps the deal");
    assert.equal(drawnDealerShort({ ...drawn, kongs: 2, nextDealer: "S" }, asYou("S")), "A kong was made, so the deal moves: you deal next");
    assert.equal(drawnDealerShort({ dealer: "E", nextDealer: "S" }, name), null, "not after a win");
  });

  it("shows a drawn hand's payments during the hand, which stand", () => {
    const during = { from: "S", to: "W", points: 12, reason: "concealed kong", kind: "singapore:kong", during: true };
    const outcome = { kind: "drawn", winner: null, ledger: [during], details: { drawn: true, kongs: 1, dealer: "E", nextDealer: "S" } };
    const face = singaporeFace({ outcome: outcome as never, dealer: "E", name, cite: true, pages: "" });
    assert.equal(face.figure, null);
    assert.deepEqual(face.chips.map((chip: { text: string; value: string }) => [chip.text, chip.value]), [["Concealed kong: West", "+12"]]);
    assert.equal(face.payLine, "Payments during the hand stand");
    // Why the deal moves, where the player takes note of it; not again as a badge.
    assert.equal(face.callout, "A kong was made, so the deal moves: South deals next");
    assert.deepEqual(face.badges, []);
    assert.match(face.sheet!.notes[0]!, /kong was made/);
    assert.ok(!face.sheet!.notes.some((note: string) => /S-\d/.test(note)), "no rule numbers in the sheet");
  });
});
