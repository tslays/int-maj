/**
 * The Riichi result card (`result.ts` draws the frame, the style fills it):
 * the points the winner took as the big figure, the hand's han and fu or its
 * limit under it, the yaku, dora and red fives as the chips, who pays what in
 * a line; the dora and ura indicators and every winner's score behind the
 * sheet button. A drawn hand says who was ready, or why it ended. Pure, so
 * Node tests can load it. The wording is ours; the rules are
 * `rules/riichi/RULES.md` (tslays/int-maj-rules): the limits J-130, the
 * payments J-132, the honba J-083, the draws J-080-J-082.
 */

import type { OutcomePayload, Seat } from "engine";
import type { FaceChip, FaceInput, FaceSheet, ResultFace, SheetRow, SheetSection } from "./result-face.ts";

const fmt = (points: number) => points.toLocaleString("en");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const NO_FACE: ResultFace = { figure: null, chips: [], payLine: null, badges: [], about: null, callout: null, sheet: null };

/** One winner's score, as `details.wins` of the style's result holds it (`settle.ts`). */
export interface RiichiWin {
  readonly seat: Seat;
  readonly han: number;
  readonly fu: number;
  readonly yakuman: number;
  readonly yaku: readonly { readonly id: string; readonly name: string; readonly han: number; readonly rule: string }[];
  readonly dora: number;
  readonly red: number;
  readonly ura: number;
  readonly limit: string | null;
  readonly base: number;
  readonly ron: number;
  readonly tsumo: { readonly dealer: number; readonly other: number };
  readonly liable?: Seat;
}

interface Details {
  readonly wins?: readonly RiichiWin[];
  readonly doraIndicators?: readonly string[];
  readonly uraIndicators?: readonly string[];
  readonly honba?: number;
  readonly nextDealer?: Seat;
  readonly dealer?: Seat;
  readonly draw?: "exhaustive" | "abortive";
  readonly why?: string;
  readonly tenpai?: readonly Seat[];
  readonly nagashi?: readonly Seat[];
  readonly gameEnds?: boolean;
}

const detailsOf = (outcome: OutcomePayload): Details => (outcome.details ?? {}) as Details;

/** "Haneman", or "3 han 30 fu"; a yakuman by its multiple. */
export function valueWords(win: RiichiWin): string {
  if (win.yakuman > 0) return win.yakuman === 1 ? "Yakuman" : `${win.yakuman}× yakuman`;
  if (win.limit !== null) return capital(win.limit);
  return `${win.han} han ${win.fu} fu`;
}

/** The result card's title: the first winner's limit, or its han and fu; "Drawn hand" is the frame's. */
export function riichiTitle(outcome: OutcomePayload): string | null {
  const first = detailsOf(outcome).wins?.[0];
  return first === undefined ? null : valueWords(first);
}

/** The red fives and dora, as the chips' value says it. */
const han = (count: number) => `${count} han`;

/** The yaku of a win, and its dora, red fives and ura dora, as chip rows. */
function chipsOf(win: RiichiWin): FaceChip[] {
  const row = (text: string, value: string, quiet = false): FaceChip => ({ text, value, tile: null, quiet });
  const out = win.yaku.map((yaku) => row(yaku.name, win.yakuman > 0 ? (yaku.han > 1 ? `${yaku.han}× yakuman` : "yakuman") : han(yaku.han)));
  if (win.yakuman > 0) return out;
  if (win.dora > 0) out.push(row("Dora", `+${han(win.dora)}`, true));
  if (win.red > 0) out.push(row("Red fives", `+${han(win.red)}`, true));
  if (win.ura > 0) out.push(row("Ura dora", `+${han(win.ura)}`, true));
  return out;
}

/** What each payer paid the winner for the hand, from the ledger: "West pays 5,800". */
function payLineOf(outcome: OutcomePayload, winner: Seat, name: (seat: Seat) => string): string | null {
  const paid = outcome.ledger.filter((entry) => entry.to === winner && entry.points !== null && entry.kind === "riichi:win");
  if (paid.length === 0) return null;
  const who = name(winner);
  const gets = who === "You" ? "You receive" : `${who} receives`;
  const amounts = paid.map((entry) => entry.points ?? 0);
  if (paid.length === 1) return `${gets} ${fmt(amounts[0]!)} from ${lower(name(paid[0]!.from))}`;
  const low = Math.min(...amounts);
  const high = Math.max(...amounts);
  return low === high ? `${gets} ${fmt(high)} from each` : `${gets} ${fmt(low)} from each, the dealer ${fmt(high)}`;
}

const lower = (text: string) => text.replace(/\bYou\b/g, "you");
const subject = (who: string, verb: string, verbs: string) => (who === "You" ? `You ${verb}` : `${who} ${verbs}`);

/** The result of a hand: a win, or a drawn hand with its reason. */
export function riichiFace({ outcome, name }: FaceInput): ResultFace {
  const details = detailsOf(outcome);
  const badges: string[] = [];
  const honba = details.honba ?? 0;
  const next = details.nextDealer;
  const dealer = details.dealer;
  if (next !== undefined && dealer !== undefined) badges.push(next === dealer ? subject(name(dealer), "deal again", "deals again") : `The deal passes to ${lower(name(next))}`);
  if (honba > 0) badges.push(`${honba} honba`);

  if (outcome.kind !== "win" || outcome.winner === null) {
    const tenpai = details.tenpai ?? [];
    const callout =
      details.draw === "abortive"
        ? capital(details.why ?? outcome.reason)
        : (details.nagashi?.length ?? 0) > 0
          ? `Nagashi mangan: ${details.nagashi!.map(name).join(", ")} threw only terminals and honours, none called`
          : tenpai.length === 0
            ? "Wall exhausted: nobody was ready, so nothing is paid"
            : tenpai.length === 4
              ? "Wall exhausted: all four were ready, so nothing is paid"
              : `Wall exhausted: ${tenpai.map((seat, at) => (at === 0 ? capital(name(seat)) : lower(name(seat)))).join(", ")} ready, paid 3,000 by the others`;
    return { ...NO_FACE, badges, callout };
  }

  const wins = details.wins ?? [];
  const first = wins.find((win) => win.seat === outcome.winner) ?? wins[0];
  if (first === undefined) return { ...NO_FACE, badges };
  const taken = outcome.ledger
    .filter((entry) => entry.to === first.seat && entry.points !== null)
    .reduce((sum, entry) => sum + (entry.points ?? 0), 0);
  const note = first.yakuman > 0 || first.limit !== null ? `${valueWords(first)}${first.yakuman === 0 ? ` · ${han(first.han)}` : ""}` : `${han(first.han)} ${first.fu} fu`;
  const callout =
    wins.length > 1
      ? `${wins.map((win) => capital(name(win.seat))).join(" and ")} both win on this discard`
      : first.liable !== undefined
        ? `${subject(capital(name(first.liable)), "are", "is")} liable for the yakuman: ${name(first.liable) === "You" ? "you" : "they"} fed the third dragon set or the fourth wind set`
        : null;

  // The rule ids (J-nnn) are ours, for the code and the rule document: players never see them, so a row has no citation.
  const row = (what: string, value: string, tile: string | null = null, quiet = false): SheetRow => ({ what, value, cite: "", tile, quiet, counters: 0 });
  const sections: SheetSection[] = wins.map((win) => ({
    heading: `${capital(name(win.seat))}: ${valueWords(win)}`,
    rows: [
      ...win.yaku.map((yaku) => row(yaku.name, win.yakuman > 0 ? (yaku.han > 1 ? `${yaku.han}× yakuman` : "yakuman") : han(yaku.han), null, false)),
      ...(win.dora > 0 ? [row("Dora", `+${han(win.dora)}`, null, true)] : []),
      ...(win.red > 0 ? [row("Red fives", `+${han(win.red)}`, null, true)] : []),
      ...(win.ura > 0 ? [row("Ura dora", `+${han(win.ura)}`, null, true)] : []),
      ...(win.yakuman === 0 ? [row("Total", `${han(win.han)}, ${win.fu} fu`, null, true)] : []),
      row("Basic points", fmt(win.base), null, true),
      row(outcome.selfDrawn ? "Each pays" : "Discarder pays", outcome.selfDrawn ? (win.tsumo.dealer > 0 ? `${fmt(win.tsumo.dealer)} dealer, ${fmt(win.tsumo.other)}` : fmt(win.tsumo.other)) : fmt(win.ron), null, true),
    ],
  }));
  const indicators = details.doraIndicators ?? [];
  if (indicators.length > 0) sections.push({ heading: "Dora indicators", rows: indicators.map((tile) => row("Indicator", "points to the dora", tile, true)) });
  const ura = details.uraIndicators ?? [];
  if (ura.length > 0) sections.push({ heading: "Ura indicators (riichi winners)", rows: ura.map((tile) => row("Indicator", "points to the ura dora", tile, true)) });
  const sheet: FaceSheet = {
    title: "Score sheet",
    intro: null,
    sections,
    notes: [
      "Payments are rounded up to 100. The honba add 300 to a ron, or 100 from each player to a tsumo. The riichi deposits on the table go to the winner.",
    ],
  };
  return {
    figure: { value: fmt(taken), unit: "points", note },
    chips: chipsOf(first),
    payLine: payLineOf(outcome, first.seat, name),
    badges,
    about: null,
    callout,
    sheet,
  };
}
