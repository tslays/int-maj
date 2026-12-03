/**
 * Singapore Practice, drawn inside the Practice screen (`practice.ts` asks,
 * grades and keeps the streak; `GET /api/practice?style=singapore`, built and
 * graded by the engine: `src/table/practice-singapore.ts`).
 *
 *   Count the tai   a finished win: how many tai, or no win at all?
 *   Winning tile    thirteen tiles: which tile wins?
 *   Pay the win     a win of so many tai: what does one player pay?
 *
 * The questions follow the player's house rules (Settings › Rules: the
 * minimum tai and the limit). So that a house rule is never learnt as the
 * standard, the rules line above the question always says which rules grade
 * it and marks a house rule as one; the first time practice opens with a
 * house rule (and after every change) a note says so; and an answer that
 * the house rule changed says what the club defaults would give.
 */

import { handNames } from "./hand-names.ts";
import { payoutLines, taiRows, taiTotal, type SingaporeDetails } from "./result-singapore.ts";
import { tileWords } from "./hints.ts";
import { sgRules } from "./sg-rules.ts";
import { storedString } from "./prefs.ts";
import { faceChip } from "./shared.ts";
import { tileOrder } from "./tile-order.ts";
import type { LedgerEntry, Seat, SgPracticeKind, SgPracticeQuestion, SgPracticeRules } from "engine";

export const SG_KINDS: readonly SgPracticeKind[] = ["tai", "wait", "pay"];
export const SG_KIND_LABEL: Readonly<Record<SgPracticeKind, string>> = {
  tai: "Count the tai",
  wait: "Winning tile",
  pay: "Pay the win",
};
/** Each drill's line on its card in Learn & practice. */
export const SG_KIND_LINE: Readonly<Record<SgPracticeKind, string>> = {
  tai: "A winning hand: how many tai is it worth?",
  wait: "One tile short: which tile wins?",
  pay: "A win scored: who pays what?",
};
/** The club defaults (booklet v1.4): what the rules line compares against. */
const CLUB: SgPracticeRules = { minTai: 1, limit: 5 };
const SEEN_KEY = "int-maj.practice-sg-rules-seen";
const seen = storedString(SEEN_KEY);

const WIND_NAME: Readonly<Record<string, string>> = { E: "East", S: "South", W: "West", N: "North" };
const sorted = (tiles: readonly string[]) => [...tiles].sort((a, b) => tileOrder(a) - tileOrder(b));
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** The rules practice grades by now: the two of Settings › Rules that change these drills. */
export function sgPracticeRules(): SgPracticeRules {
  const { minTai, limit } = sgRules.rules;
  return { minTai, limit };
}

export function sgPath(kind: SgPracticeKind, seed: string, focus: readonly string[]): string {
  const rules = sgPracticeRules();
  return `/api/practice?style=singapore&kind=${kind}&seed=${seed}&minTai=${rules.minTai}&limit=${rules.limit}&focus=${encodeURIComponent(focus.join(","))}`;
}

/* ------------------------------------------------ the rules line */

const minWords = (minTai: number) => `${minTai}-tai minimum`;
const limitWords = (limit: number) => `${limit}-tai limit`;

/**
 * "Graded by your house rules: 1-tai minimum · 5-tai limit (the club
 * defaults)", with a house rule marked as one and the club's value beside it.
 */
export function sgRulesLine(rules: SgPracticeRules = sgPracticeRules()): HTMLElement {
  const line = el("p", "practice-rules");
  const house = rules.minTai !== CLUB.minTai || rules.limit !== CLUB.limit;
  line.classList.toggle("practice-house", house);
  line.append(house ? "Graded by your house rules: " : "Graded by the club rules: ");
  const parts: [string, boolean, string][] = [
    [minWords(rules.minTai), rules.minTai !== CLUB.minTai, minWords(CLUB.minTai)],
    [limitWords(rules.limit), rules.limit !== CLUB.limit, limitWords(CLUB.limit)],
  ];
  parts.forEach(([words, changed, club], index) => {
    if (index > 0) line.append(" · ");
    if (!changed) {
      line.append(words);
      return;
    }
    const mark = el("b", "practice-house-rule", words);
    line.append(mark, ` (house rule; the club plays ${club})`);
  });
  if (!house) line.append(" (as in Settings › Rules)");
  return line;
}

/**
 * The note shown once for each set of house rules: practice follows them, and
 * they are not what most tables play. Null with the club rules, or when this
 * set has been seen.
 */
export function sgRulesNotice(rules: SgPracticeRules = sgPracticeRules()): HTMLElement | null {
  const house = rules.minTai !== CLUB.minTai || rules.limit !== CLUB.limit;
  const key = `${rules.minTai}/${rules.limit}`;
  if (!house || seen.read() === key) return null;
  const box = el("div", "practice-notice");
  box.setAttribute("role", "note");
  const text = el("p", "");
  text.append(
    el("b", "", "Practice follows your house rules. "),
    "You chose rules in Settings › Rules that differ from the club defaults most Singapore tables play " +
      `(${minWords(CLUB.minTai)}, ${limitWords(CLUB.limit)}). Answers are graded by your rules, and each answer says when the club rules would give another.`,
  );
  const ok = el("button", "option-link", "Got it");
  (ok as HTMLButtonElement).type = "button";
  ok.addEventListener("click", () => {
    seen.write(key);
    box.remove();
  });
  box.append(text, ok);
  return box;
}

/* ------------------------------------------------ the question */

export function sgPrompt(question: SgPracticeQuestion | null, kind: SgPracticeKind): string {
  if (question === null) return kind === "tai" ? "How many tai is this win?" : kind === "wait" ? "Which tile wins?" : "Who pays what?";
  if (kind === "tai") return "How many tai is this win?";
  if (kind === "wait") return question.selfDrawn ? "Which tile wins, drawn from the wall?" : `Which tile wins on ${WIND_NAME[question.from!]}'s discard?`;
  const payer = question.pay?.payer ?? null;
  if (payer === null) return "What does the winner collect in all?";
  return payer === question.from ? `What does ${WIND_NAME[payer]}, who discarded, pay?` : `What does ${WIND_NAME[payer]} pay?`;
}

/** Seat, round, how it was won, the bonus tiles and the melds: what the tai and payment depend on. */
export function sgContext(question: SgPracticeQuestion): HTMLElement {
  const box = el("div", "practice-context");
  const facts = el("p", "practice-facts");
  const how =
    question.kind === "wait"
      ? question.selfDrawn
        ? "drawing from the wall"
        : `waiting on ${WIND_NAME[question.from!]}'s discard`
      : question.selfDrawn
        ? "self-drawn"
        : `won on ${WIND_NAME[question.from!]}'s discard`;
  facts.append(
    el("b", "", `${WIND_NAME[question.seatWind]} seat`),
    ` · ${WIND_NAME[question.prevailingWind]} round · ${how}`,
  );
  if (question.kind === "pay" && question.score !== null) {
    facts.append(" · ", el("b", "practice-tai", `${question.score.tai} tai`), ` (${handOf(question.score)})`);
  }
  box.append(facts);
  const sets = el("div", "practice-sets");
  if (question.bonus.length > 0) {
    const bonus = el("span", "practice-group practice-bonus");
    bonus.append(...sorted(question.bonus).map((key) => faceChip(key)));
    bonus.setAttribute("aria-label", `Bonus tiles: ${question.bonus.map(tileWords).join(", ")}`);
    sets.append(bonus);
  }
  for (const meld of question.melds) {
    const group = el("span", "practice-group practice-meld");
    // A concealed kong is set out with its two end tiles face down.
    group.append(...meld.tiles.map((key, index) => faceChip(!meld.exposed && (index === 0 || index === 3) ? null : key)));
    group.setAttribute("aria-label", `${meld.exposed ? "Exposed" : "Concealed"} ${meld.kind} of ${tileWords(meld.tiles[0]!)}`);
    sets.append(group);
  }
  if (sets.childElementCount > 0) box.append(sets);
  return box;
}

/** The concealed tiles, sorted, with the winning tile set apart at the end (`tai`, `pay`). */
export function sgTiles(question: SgPracticeQuestion): Node[] {
  if (question.winningTile === null) return sorted(question.tiles).map((key) => faceChip(key));
  const rest = [...question.tiles];
  rest.splice(rest.indexOf(question.winningTile), 1);
  const won = faceChip(question.winningTile);
  won.classList.add("practice-won");
  won.setAttribute("aria-label", `won with ${tileWords(question.winningTile)}`);
  return [...sorted(rest).map((key) => faceChip(key)), won];
}

/* ------------------------------------------------ the answer */

function details(question: SgPracticeQuestion): SingaporeDetails | null {
  const score = question.score;
  if (score === null) return null;
  return { tai: score.tai, raw: score.raw, cap: score.cap, unit: question.pay?.unit ?? 2 ** (score.tai - 1), limit: score.limit, elements: score.elements };
}

/** Why fourteen tiles are no win: a complete shape below the minimum, or no shape at all. */
function noWinLine(question: SgPracticeQuestion): string {
  if (question.groups === null) return "No win: not four sets and a pair.";
  return question.rules.minTai > 1
    ? `No win: four sets and a pair, but under ${minWords(question.rules.minTai)}.`
    : "No win: four sets and a pair, but no tai. A hand needs at least 1 tai.";
}

/** The hand's name as the player chose to read it (Settings, Hand names). */
function handOf(score: { readonly handId: string; readonly handName: string }): string {
  return handNames.label(score.handId, score.handName);
}

/** The line beside the verdict. */
export function sgVerdictLine(question: SgPracticeQuestion): string {
  const shown = details(question);
  if (question.kind === "tai") return shown === null ? noWinLine(question) : `${handOf(question.score!)} · ${taiTotal(shown)}`;
  if (question.kind === "wait") return `${tileWords(question.correct[0]!)} wins: ${handOf(question.score!)} · ${question.score!.tai} tai.`;
  return `${question.correct[0]} ${question.pay?.payer === null ? "in all" : "to the winner"}.`;
}

/** The tiles in sets, the tai breakdown, every winning tile or who paid what. */
export function sgReveal(question: SgPracticeQuestion): HTMLElement[] {
  const parts: HTMLElement[] = [];
  if (question.groups !== null) {
    const row = el("div", "practice-groups");
    for (const group of question.groups) {
      const set = el("span", "practice-group");
      set.append(...group.map((key) => faceChip(key)));
      row.append(set);
    }
    parts.push(row);
  }
  const shown = details(question);
  if (shown !== null && question.kind !== "wait") {
    const list = el("ul", "practice-tai-rows");
    for (const row of taiRows(shown)) {
      const item = el("li", row.howWon ? "is-how-won" : "");
      item.append(el("span", "", row.what), el("b", "", row.value));
      list.append(item);
    }
    const total = el("li", "practice-tai-total");
    total.append(el("span", "", "Total"), el("b", "", taiTotal(shown)));
    list.append(total);
    parts.push(list);
  }
  if (question.kind === "wait") {
    const row = el("div", "practice-wins");
    row.append(el("small", "", question.wins.length > 1 ? "Every winning tile" : "The winning tile"));
    for (const win of question.wins) {
      const item = el("span", "practice-win");
      item.append(faceChip(win.tile), el("small", "", `${win.tai} tai`));
      row.append(item);
    }
    parts.push(row);
  }
  if (question.kind === "pay" && question.pay !== null && shown !== null) {
    const winner = question.seatWind as Seat;
    const ledger = question.pay.payments.map(
      (payment): LedgerEntry => ({ from: payment.from as Seat, to: winner, points: payment.points, reason: "", kind: "win" }),
    );
    const lines = payoutLines({
      details: shown,
      ledger,
      winner,
      from: question.from as Seat | null,
      selfDrawn: question.selfDrawn,
      name: (seat) => (seat === winner ? `you (${WIND_NAME[seat]})` : WIND_NAME[seat]!),
    });
    const text = el("p", "practice-pay");
    text.textContent = lines.join(" ");
    parts.push(text);
  }
  return parts;
}

/** Notes under the answer: the traps it set, and what the club rules would give. */
export function sgNotes(question: SgPracticeQuestion): string[] {
  const notes: string[] = [];
  if (question.kind === "wait" && question.shapeOnly.length > 0) {
    notes.push(`${question.shapeOnly.map(tileWords).join(", ")} completes four sets and a pair but scores too few tai: no win.`);
  }
  if (question.kind === "tai" && question.score?.elements.some((element) => element.howWon === true)) {
    notes.push("Tai for how the hand was won count only once the hand has its minimum without them.");
  }
  const plain = question.underDefaults;
  if (plain !== null) {
    const club = `Under the club rules (${minWords(CLUB.minTai)}, ${limitWords(CLUB.limit)})`;
    if (question.kind === "tai") {
      notes.push(`${club} this would be ${plain.tai === null || plain.tai === undefined ? "no win" : `${plain.tai} tai`}.`);
    } else if (question.kind === "wait") {
      const wins = plain.wins ?? [];
      notes.push(wins.length === 0 ? `${club} no tile would win.` : `${club} the winning tiles would be: ${wins.map(tileWords).join(", ")}.`);
    } else if (plain.amount !== undefined) {
      notes.push(`${club} the answer would be ${plain.amount}${plain.tai === null || plain.tai === undefined ? "" : ` (${plain.tai} tai)`}.`);
    }
  }
  return notes;
}

/** What the missed list counts: the theme the hand was built from. */
export function sgMissId(question: SgPracticeQuestion): string {
  return question.topic;
}
