/**
 * Riichi Practice's words, pure so Node tests can read them: the drills'
 * names and lines, the prompts, the verdict lines and the notes under an
 * answer (`practice-riichi.ts` draws the rest). Plain words only: no rule
 * number, no internal name.
 */

import type { RiPracticeKind, RiPracticeQuestion } from "engine";

export const RI_KINDS: readonly RiPracticeKind[] = ["wait", "yaku", "count", "pay", "furiten", "safe", "name"];
export const RI_KIND_LABEL: Readonly<Record<RiPracticeKind, string>> = {
  wait: "Winning tile",
  yaku: "Has it a yaku?",
  count: "Count the hand",
  pay: "Pay the win",
  furiten: "Furiten or not?",
  safe: "Safe tile",
  name: "Name the yaku",
};
/** Each drill's line on its card in Learn & practice. */
export const RI_KIND_LINE: Readonly<Record<RiPracticeKind, string>> = {
  wait: "One tile short: which tile wins?",
  yaku: "A finished hand: can it win, and with which yaku?",
  count: "A winning hand: how many han and fu?",
  pay: "A win scored: who pays what?",
  furiten: "A discard you wait on: may you call Ron?",
  safe: "An opponent in riichi: which tile is safe?",
  name: "A finished hand: which yaku does it make?",
};

export const WIND_NAME: Readonly<Record<string, string>> = { E: "East", S: "South", W: "West", N: "North" };
export const fmt = (points: number) => points.toLocaleString("en");

/** The words for a tile, a red five included ("red 5 circle"). */
export function riTileWords(key: string): string {
  const suit = ({ c: "character", o: "circle", b: "bamboo" } as Record<string, string>)[key[0] ?? ""];
  if (suit !== undefined) return key[1] === "0" ? `red 5 ${suit}` : `${key.slice(1)} ${suit}`;
  const wind = ({ E: "East wind", S: "South wind", W: "West wind", N: "North wind" } as Record<string, string>)[key[1] ?? ""];
  if (key[0] === "w" && wind !== undefined) return wind;
  const dragon = ({ R: "red dragon", G: "green dragon", W: "white dragon" } as Record<string, string>)[key[1] ?? ""];
  return key[0] === "d" && dragon !== undefined ? dragon : key;
}

export function riPath(kind: RiPracticeKind, seed: string, focus: readonly string[]): string {
  return `/api/practice?style=riichi&kind=${kind}&seed=${seed}&focus=${encodeURIComponent(focus.join(","))}`;
}


const PROMPTS: Readonly<Record<RiPracticeKind, string>> = {
  wait: "Which tile wins?",
  yaku: "Can this hand win? Pick its yaku, or no yaku.",
  count: "How many han and fu is this win?",
  pay: "Who pays what?",
  furiten: "May you call Ron on it?",
  safe: "Which of your tiles is safe to throw?",
  name: "Which yaku does this hand make?",
};

export function riPrompt(question: RiPracticeQuestion | null, kind: RiPracticeKind): string {
  if (question === null) return PROMPTS[kind];
  if (kind === "wait") return question.correct.length > 1 ? "Which tile wins? More than one does: tap any." : "Which tile wins?";
  if (kind === "furiten") return `${WIND_NAME[question.from!]} throws it. May you call Ron?`;
  if (kind === "safe") return `${WIND_NAME[question.safe!.by]} is in riichi. Which of your tiles is safe?`;
  if (kind === "pay") {
    const payer = question.pay?.payer ?? null;
    if (payer === null) return "What does the winner collect in all?";
    return payer === question.from ? `What does ${WIND_NAME[payer]}, who threw it, pay?` : `What does ${WIND_NAME[payer]} pay?`;
  }
  return PROMPTS[kind];
}


const FURITEN_LINE: Readonly<Record<NonNullable<RiPracticeQuestion["furiten"]>["why"], string>> = {
  clean: "Ron: none of your winning tiles is in your discards, and you let none pass.",
  "own-pond": "Furiten: one of your winning tiles is in your own discards, so you can't call Ron on any of them.",
  passed: "Furiten: you let a winning tile pass since your last discard. It ends when you discard again.",
  "riichi-passed": "Furiten: in riichi, a winning tile you let pass keeps you furiten for the rest of the hand.",
  "passed-before": "Ron: you let a winning tile pass, but you have discarded since, so that furiten is over.",
  "no-wait": "That tile doesn't complete your hand.",
};

/** The line beside the verdict. */
export function riVerdictLine(question: RiPracticeQuestion): string {
  const score = question.score;
  switch (question.kind) {
    case "wait": {
      const tiles = question.wins.map((win) => riTileWords(win.tile));
      return tiles.length === 1 ? `${tiles[0]} wins.` : `${tiles.slice(0, -1).join(", ")} or ${tiles[tiles.length - 1]} wins.`;
    }
    case "yaku":
      return score === null ? "No yaku: this hand can't win." : `It wins with ${score.yaku.map((entry) => entry.name).join(", ")}: ${score.value}.`;
    case "count":
      return `${score!.value}: ${pointsWords(question)}.`;
    case "pay":
      return `${fmt(Number(question.correct[0]))} ${question.pay?.payer === null ? "in all" : "to the winner"}.`;
    case "furiten":
      return FURITEN_LINE[question.furiten!.why];
    case "safe":
      return `${riTileWords(question.correct[0]!)} is safe: ${WIND_NAME[question.safe!.by]} threw it, so they can't call Ron on it.`;
    case "name":
      return score!.yaku.map((entry) => entry.name).join(", ");
  }
}

/** What the win is worth: "3,900 from the thrower", "1,000 each, 2,000 from the dealer". */
function pointsWords(question: RiPracticeQuestion): string {
  const score = question.score!;
  if (!question.selfDrawn) return `${fmt(score.ron)} from the thrower`;
  if (question.dealer) return `${fmt(score.tsumo.other)} from each player`;
  return `${fmt(score.tsumo.other)} from each player, ${fmt(score.tsumo.dealer)} from the dealer`;
}


/** Notes under the answer: the trap the question set, in plain words. */
export function riNotes(question: RiPracticeQuestion): string[] {
  const notes: string[] = [];
  switch (question.kind) {
    case "wait":
      notes.push("In riichi every tile that completes the hand wins: riichi itself is the yaku.");
      break;
    case "yaku":
      if (question.topic === "dragon-pair" && question.score === null) notes.push("A dragon pair is no yaku: a dragon scores only as a pung.");
      if (question.topic === "guest-wind" && question.score === null) notes.push("A wind pung scores only when it is your seat wind or the round wind.");
      if (question.score === null && question.melds.length > 0) notes.push("An open hand can't declare riichi, so it needs a yaku from its tiles.");
      break;
    case "count":
      if (question.score !== null && question.score.dora + question.score.red + question.score.ura > 0) notes.push("Dora add han, but they are no yaku: a hand needs a yaku before they count.");
      break;
    case "pay":
      if (question.selfDrawn) notes.push(question.dealer ? "A dealer's tsumo: every player pays the same." : "A tsumo: the dealer pays double what the others pay.");
      else notes.push("A ron: the player who threw the tile pays it all.");
      if ((question.pay?.honba ?? 0) > 0) notes.push(question.selfDrawn ? "Each honba adds 100 from each player." : "Each honba adds 300, paid by the thrower.");
      break;
    case "safe": {
      const safe = question.safe!;
      for (const tile of safe.dealsIn) notes.push(`${riTileWords(tile)} would have dealt in.`);
      for (const { tile, of } of safe.suji) {
        if (!safe.dealsIn.includes(tile)) notes.push(`${riTileWords(tile)} is suji of their ${riTileWords(of)}: safer, but never safe.`);
      }
      break;
    }
    case "furiten":
    case "name":
      break;
  }
  return notes;
}

/** What the missed list counts: the theme or the case the question was built from. */
export function riMissId(question: RiPracticeQuestion): string {
  return question.topic;
}
