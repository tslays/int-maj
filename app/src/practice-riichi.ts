/**
 * Riichi Practice, drawn inside the Practice screen (`practice.ts` asks,
 * grades and keeps the streak; `GET /api/practice?style=riichi`, built and
 * graded by the engine: `src/table/practice-riichi.ts`).
 *
 *   Winning tile      thirteen tiles in riichi: which tile wins?
 *   Has it a yaku?    a finished hand: can it win, and with which yaku?
 *   Count the hand    a winning hand with its dora: han and fu, or its limit?
 *   Pay the win       a win of so many han: what does one player pay?
 *   Furiten or not?   a ready hand, its pond and a discard: may you call Ron?
 *   Safe tile         an opponent in riichi: which of your tiles is safe?
 *   Name the yaku     a finished hand: which yaku does it make?
 *
 * Every question is dealt and graded by the Casual rules, the preset the
 * courses teach, and the rules line says so. Nothing here shows a rule
 * number: players read names and plain words only.
 */

import { WIND_NAME, fmt, riTileWords } from "./practice-riichi-words.ts";
import { faceChip } from "./shared.ts";
import { meldColumns } from "./meld-shape.ts";
import { columnNodes } from "./meld-dom.ts";
import { tileOrder } from "./tile-order.ts";
import type { RiPracticeQuestion } from "engine";

export { RI_KINDS, RI_KIND_LABEL, RI_KIND_LINE, riMissId, riNotes, riPath, riPrompt, riTileWords, riVerdictLine } from "./practice-riichi-words.ts";

const sorted = (tiles: readonly string[]) => [...tiles].sort((a, b) => tileOrder(a) - tileOrder(b));
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** The rules line above a question: every drill follows Casual. */
export function riRulesLine(): HTMLElement {
  return el("p", "practice-rules", "Dealt and graded by the Casual rules, the default (as the courses teach).");
}

/* ------------------------------------------------ the question */

/** A row of tile chips with a small label in front. */
function tileRow(label: string, tiles: readonly string[], mark?: (key: string, index: number) => string | null): HTMLElement {
  const row = el("div", "practice-wins practice-row");
  row.append(el("small", "", label));
  const group = el("span", "practice-group");
  tiles.forEach((key, index) => {
    const chip = faceChip(key);
    const marked = mark?.(key, index) ?? null;
    if (marked !== null) chip.classList.add(marked);
    group.append(chip);
  });
  row.append(group);
  return row;
}

/** How the hand was won, in words. */
function howWords(question: RiPracticeQuestion): string {
  if (question.kind === "wait") return question.riichi ? "in riichi" : "";
  if (question.kind === "furiten" || question.kind === "safe") return question.riichi ? "in riichi" : "";
  const won = question.selfDrawn ? "self-drawn (tsumo)" : `won on ${WIND_NAME[question.from!]}'s discard (ron)`;
  return question.riichi ? `in riichi · ${won}` : won;
}

/** Seat, round, dealer, riichi, how it was won, the dora indicator, the melds; and a drill's own facts. */
export function riContext(question: RiPracticeQuestion): HTMLElement {
  const box = el("div", "practice-context");
  const facts = el("p", "practice-facts");
  facts.append(el("b", "", `${WIND_NAME[question.seatWind]} seat${question.dealer ? " (dealer)" : ""}`), ` · ${WIND_NAME[question.roundWind]} round`);
  const how = howWords(question);
  if (how.length > 0) facts.append(` · ${how}`);
  if (question.kind === "pay" && question.score !== null) {
    facts.append(" · ", el("b", "practice-tai", question.score.value));
    const pay = question.pay!;
    if (pay.honba > 0) facts.append(` · ${pay.honba} honba`);
    if (pay.sticks > 0) facts.append(` · ${pay.sticks} riichi stick${pay.sticks > 1 ? "s" : ""} on the table`);
  }
  box.append(facts);
  const sets = el("div", "practice-sets");
  if (question.doraIndicators.length > 0 && (question.kind === "count" || question.kind === "pay" || question.kind === "wait")) {
    const dora = el("span", "practice-group practice-bonus");
    dora.append(...question.doraIndicators.map((key) => faceChip(key)));
    dora.setAttribute("aria-label", `Dora indicator: ${question.doraIndicators.map(riTileWords).join(", ")}`);
    sets.append(el("small", "practice-sets-label", "Dora indicator"), dora);
  }
  for (const meld of question.melds) {
    const group = el("span", "practice-group practice-meld meld");
    // In its shape: the called tile sideways on the side it came from.
    group.append(...columnNodes(meldColumns(meld, meld.side)));
    group.setAttribute("aria-label", `Called ${meld.kind === "chow" ? "chii" : meld.kind === "pung" ? "pon" : "kan"} of ${riTileWords(meld.tiles[0]!)}`);
    sets.append(group);
  }
  if (sets.childElementCount > 0) box.append(sets);
  if (question.kind === "furiten" && question.furiten !== null) {
    box.append(tileRow("Your discards", question.furiten.pond));
    const passed = question.furiten.passed;
    if (passed !== null) {
      const when =
        passed.since === "riichi"
          ? "after your riichi"
          : passed.since === "last-discard"
            ? "since your last discard"
            : "before your last discard";
      box.append(el("p", "practice-facts", `${WIND_NAME[passed.by]} threw ${riTileWords(passed.tile)} ${when}, and you let it pass.`));
    }
    box.append(tileRow(`${WIND_NAME[question.from!]} throws`, [question.winningTile!], () => "practice-won"));
  }
  if (question.kind === "safe" && question.safe !== null) {
    const pond = question.safe.pond;
    box.append(tileRow(`${WIND_NAME[question.safe.by]}'s discards`, pond, (_, index) => (index === pond.length - 1 ? "practice-riichi-tile" : null)));
  }
  return box;
}

/** The concealed tiles, sorted, with the winning tile set apart at the end. */
export function riTiles(question: RiPracticeQuestion): Node[] {
  const shown = question.kind === "furiten" || question.winningTile === null ? null : question.winningTile;
  if (shown === null) return sorted(question.tiles).map((key) => faceChip(key));
  const rest = [...question.tiles];
  rest.splice(rest.indexOf(shown), 1);
  const won = faceChip(shown);
  won.classList.add("practice-won");
  won.setAttribute("aria-label", `won with ${riTileWords(shown)}`);
  return [...sorted(rest).map((key) => faceChip(key)), won];
}

/* ------------------------------------------------ the answer */

/** The yaku and their han, the dora, the total and the fu. */
function scoreRows(question: RiPracticeQuestion): HTMLElement | null {
  const score = question.score;
  if (score === null) return null;
  const list = el("ul", "practice-tai-rows");
  const row = (what: string, value: string, className = "") => {
    const item = el("li", className);
    item.append(el("span", "", what), el("b", "", value));
    list.append(item);
  };
  for (const entry of score.yaku) row(entry.name, score.yakuman > 0 ? "yakuman" : `${entry.han} han`);
  if (score.dora > 0) row("Dora", `${score.dora} han`);
  if (score.red > 0) row("Red fives", `${score.red} han`);
  if (score.ura > 0) row("Ura dora", `${score.ura} han`);
  if (score.yakuman === 0) {
    row("Fu", `${score.fu} fu`);
    row("Total", score.value === `${score.han} han ${score.fu} fu` ? score.value : `${score.han} han ${score.fu} fu · ${score.value}`, "practice-tai-total");
  } else row("Total", score.value, "practice-tai-total");
  return list;
}

/** The yaku breakdown, every winning tile, who paid what, their waits. */
export function riReveal(question: RiPracticeQuestion): HTMLElement[] {
  const parts: HTMLElement[] = [];
  if (question.kind === "wait") {
    const row = el("div", "practice-wins");
    row.append(el("small", "", question.wins.length > 1 ? "Every winning tile" : "The winning tile"));
    for (const win of question.wins) {
      const item = el("span", "practice-win");
      item.append(faceChip(win.tile), el("small", "", win.wait));
      row.append(item);
    }
    parts.push(row);
    return parts;
  }
  if (question.kind === "safe" && question.safe !== null) {
    parts.push(tileRow(`${WIND_NAME[question.safe.by]} was waiting on`, question.safe.waits));
    return parts;
  }
  if (question.kind === "furiten" && question.furiten !== null) {
    parts.push(tileRow("Your winning tiles", question.furiten.waits));
    return parts;
  }
  if (question.kind === "count" && question.uraIndicators.length > 0) {
    parts.push(tileRow("Ura indicator, turned for a riichi win", question.uraIndicators));
  }
  const rows = scoreRows(question);
  if (rows !== null) parts.push(rows);
  if (question.kind === "pay" && question.pay !== null) {
    const pay = question.pay;
    const lines = pay.payments.map((entry) => `${WIND_NAME[entry.from]} pays ${fmt(entry.points)}${entry.honba ? " for the honba" : ""}.`);
    if (pay.sticks > 0) lines.push(`You take the ${pay.sticks === 1 ? "riichi stick" : `${pay.sticks} riichi sticks`} on the table: ${fmt(pay.sticks * 1000)}.`);
    parts.push(el("p", "practice-pay", lines.join(" ")));
  }
  return parts;
}
