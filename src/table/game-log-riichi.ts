/**
 * Riichi's part of the developers' game log (`game-log.ts`): the table at
 * each deal (East 2, honba, the deposits, the points), the dead wall and
 * quad words, each seat's waits and furiten as they change, who could or
 * could not ron each discard and why, and at the hand's end the yaku, han
 * and fu, dora, ura and red fives, the deposits taken, and the final score.
 *
 * Rule ids (J-...) appear here for the developers; this text never reaches
 * a player.
 */

import type { Event } from "../core/kernel/game/events.ts";
import { SEATS, playerOf, seatIndex, type GameState, type Seat } from "../core/kernel/game/state.ts";
import { gameOf, handOf } from "../core/styles/riichi/hand-state.ts";
import { indicatorsNow, isFuriten, scoreFor } from "../core/styles/riichi/play.ts";
import { waitsFor } from "../core/styles/riichi/shape.ts";
import { doraAfter, kindOf, keyOf } from "../core/styles/riichi/tiles.ts";
import type { StyleLog } from "./game-log.ts";

const WIND_NAMES = { E: "East", S: "South", W: "West", N: "North" } as const;
const CALL_WORDS = { chow: "chii", pung: "pon", kong: "an open kan (daiminkan)" } as const;

/** "East 2": the round wind and the dealer's place in it. */
export function roundLabel(state: GameState): string {
  const first = state.roundDealer ?? "E";
  const place = ((seatIndex(state.dealer) - seatIndex(first) + 4) % 4) + 1;
  return `${WIND_NAMES[state.prevailingWind]} ${place}`;
}

/** "b7 (dora b8)": an indicator and the dora it makes ("ura" for one under the dead wall). */
export function indicatorWords(indicator: string, word = "dora"): string {
  return `${indicator} (${word} ${keyOf(doraAfter(indicator))})`;
}

/** Tiles in hand and in melds, counting a quad as three: 13 between turns. */
function effectiveCount(state: GameState, seat: Seat): number {
  const player = playerOf(state, seat);
  return player.hand.length + player.melds.length * 3;
}

/** The kinds that complete the seat's 13 tiles, as keys; empty when not ready or not at 13. */
export function waitKeys(state: GameState, seat: Seat): string[] {
  if (effectiveCount(state, seat) !== 13) return [];
  const player = playerOf(state, seat);
  return waitsFor(player.hand, player.melds).map(keyOf);
}

/** Why the seat is furiten (J-051), or null when it is not. */
export function furitenWhy(state: GameState, seat: Seat): string | null {
  if (effectiveCount(state, seat) !== 13 || !isFuriten(state, seat)) return null;
  const hand = handOf(state);
  if (hand.riichiFuriten.includes(seat)) return "riichi furiten: a winning tile passed after riichi, for the rest of the hand";
  const waits = new Set(waitKeys(state, seat).map(kindOf));
  const own = [...new Set(hand.pond[seat].filter((entry) => waits.has(kindOf(entry.tile))).map((entry) => entry.tile))];
  if (own.length > 0) return `own discard ${own.join(" ")} is a winning tile`;
  return "temporary furiten: a winning tile passed, until its next discard";
}

/** Whether the riichi of `seat` stands (paid), not only declared. */
function standsInRiichi(state: GameState, seat: Seat): boolean {
  return handOf(state).riichi[seat] !== undefined;
}

function describe(event: Event, before: GameState, after: GameState): string | null {
  switch (event.type) {
    case "Drew":
      return event.end === "loose" ? `${event.seat} draws ${event.tile} from the dead wall (rinshan)` : null;
    case "KongReplacementDrawn":
      return `${event.seat} draws ${event.tile} from the dead wall (rinshan)`;
    case "DoraRevealed":
      return event.index === 0
        ? `dora indicator ${indicatorWords(event.indicator)}`
        : `kan dora: indicator ${event.index + 1} turned, ${indicatorWords(event.indicator)}`;
    case "KongDeclared":
      return event.kind === "concealed"
        ? `${event.seat} declares a closed kan (ankan) of ${event.tile}`
        : `${event.seat} adds ${event.tile} to its pon (shouminkan)`;
    case "KongRobbed":
      return `${event.seat}'s ${event.kind === "concealed" ? "closed kan (ankan)" : "added kan (shouminkan)"} of ${event.tile} is robbed by ${event.by.join(" and ")} (chankan): the kan never stands`;
    case "Claimed":
      return `${event.seat} calls ${CALL_WORDS[event.kind as keyof typeof CALL_WORDS] ?? event.kind} ${event.tiles.join(" ")} from ${event.from}`;
    case "Discarded": {
      const drawn = before.lastDraw !== null && before.lastDraw.seat === event.seat && before.lastDraw.tile === event.tile;
      if (standsInRiichi(before, event.seat)) return `${event.seat} discards ${event.tile} (in riichi: the drawn tile)`;
      return drawn ? `${event.seat} discards ${event.tile} (tsumogiri)` : null;
    }
    case "RiichiDeclared":
      return `${event.seat} declares ${event.double ? "double riichi" : "riichi"}, the sideways tile ${event.tile}`;
    case "RiichiStands":
      return `${event.seat}'s riichi stands: ${event.deposit} deposit put on the table (${after.pot ?? 0} on it now)`;
    case "WinDeclared": {
      const value = `${event.points} ${event.unit ?? "han"}`;
      if (event.selfDrawn) return `${event.seat} wins by tsumo on ${event.tile} (${value})`;
      if (event.robbedKong === true) return `${event.seat} wins by robbing ${event.from}'s kan of ${event.tile} (chankan, ${value})`;
      return `${event.seat} wins by ron on ${event.from}'s ${event.tile} (${value})`;
    }
    case "HandScored":
      return `  score: ${event.patternName}`;
    case "DrawnHand":
      if (event.reason.startsWith("wall exhausted")) return "exhaustive draw: the live wall is empty and nobody won";
      return `abortive draw: ${event.reason}${event.declaredBy === undefined ? "" : ` (declared by ${event.declaredBy})`}`;
    case "TenpaiShown":
      if (event.tenpai) return `${event.seat} shows a ready hand: ${event.hand.join(" ")}${event.asked === true ? " (asked, chose to show)" : ""}`;
      return `${event.seat} is not ready${event.asked === true ? " (asked, ready but chose to hide)" : ""}`;
    default:
      return null;
  }
}

/** For a tile the other seats could take: who may ron it, and who waits on it but may not, and why. */
export function ronNotes(before: GameState, discarder: Seat, tile: string): string[] {
  const out: string[] = [];
  for (const seat of SEATS) {
    if (seat === discarder || effectiveCount(before, seat) !== 13) continue;
    const waits = waitKeys(before, seat).map(kindOf);
    if (!waits.includes(kindOf(tile))) continue;
    const furiten = furitenWhy(before, seat);
    if (furiten !== null) {
      out.push(`   ${seat} waits on ${tile} but may not ron: furiten (${furiten})`);
      continue;
    }
    const player = playerOf(before, seat);
    const robbing = before.claimWindow?.kind === "kong";
    const score = scoreFor(before, seat, [...player.hand, tile], tile, false, robbing, false);
    out.push(score === null ? `   ${seat} waits on ${tile} but may not ron: no yaku` : `   ${seat} may ron on ${tile}`);
  }
  return out;
}

function notes(before: GameState, after: GameState, events: readonly Event[], memory: Map<string, string>): string[] {
  const out: string[] = [];
  for (const event of events) {
    if (event.type === "Discarded") out.push(...ronNotes(before, event.seat, event.tile));
  }
  if (after.phase === "finished") return out;
  // Each seat's waits and furiten, when they change; a seat holding 14 tiles is between states.
  for (const seat of SEATS) {
    if (effectiveCount(after, seat) !== 13) continue;
    const waits = waitKeys(after, seat);
    const furiten = furitenWhy(after, seat);
    const text = waits.length === 0 ? "not ready" : `waits on ${waits.join(" ")}${furiten === null ? "" : `, furiten (${furiten})`}`;
    const key = `waits:${seat}`;
    if (memory.get(key) === text) continue;
    // A hand that was never ready says nothing until it is.
    if (!memory.has(key) && waits.length === 0) {
      memory.set(key, text);
      continue;
    }
    memory.set(key, text);
    out.push(`   ${seat} ${text}`);
  }
  return out;
}

function header(state: GameState): string[] {
  const honba = gameOf(state).honba;
  const pot = state.pot ?? 0;
  return [
    roundLabel(state),
    `${honba} honba`,
    `${pot} in riichi deposits on the table`,
    ...(state.scores === undefined ? [] : [`points E ${state.scores.E}, S ${state.scores.S}, W ${state.scores.W}, N ${state.scores.N}`]),
  ];
}

interface WinDetail {
  readonly seat: Seat;
  readonly han: number;
  readonly fu: number;
  readonly yakuman: number;
  readonly yaku: readonly { readonly name: string; readonly han: number; readonly rule?: string }[];
  readonly dora: number;
  readonly red: number;
  readonly ura: number;
  readonly limit: string | null;
  readonly base: number;
  readonly ron: number;
  readonly tsumo: { readonly dealer: number; readonly other: number };
  readonly liable?: Seat;
}

interface RiichiDetails {
  readonly wins?: readonly WinDetail[];
  readonly doraIndicators?: readonly string[];
  readonly uraIndicators?: readonly string[];
  readonly honba?: number;
  readonly draw?: "abortive" | "exhaustive";
  readonly why?: string;
  readonly tenpai?: readonly Seat[];
  readonly nagashi?: readonly Seat[];
  readonly gameEnds?: boolean;
  readonly final?: readonly { readonly seat: Seat; readonly rank: number; readonly points: number; readonly final: number }[];
}

function winLine(win: WinDetail, selfDrawn: boolean, dealer: Seat): string {
  const yaku = win.yaku.map((entry) => `${entry.name} ${win.yakuman > 0 ? `x${entry.han} yakuman` : entry.han}${entry.rule === undefined ? "" : ` [${entry.rule}]`}`);
  const value =
    win.yakuman > 0
      ? `${win.limit ?? "yakuman"}`
      : `+ dora ${win.dora}, red fives ${win.red}, ura ${win.ura} = ${win.han} han ${win.fu} fu${win.limit === null ? "" : ` (${win.limit})`}`;
  const paid = selfDrawn
    ? win.seat === dealer
      ? `tsumo ${win.tsumo.other} all`
      : `tsumo ${win.tsumo.other}/${win.tsumo.dealer} (dealer)`
    : `ron ${win.ron}`;
  return `   ${win.seat}: ${yaku.join(", ")} ${value}; base ${win.base}, ${paid}${win.liable === undefined ? "" : `; ${win.liable} is liable (pao)`}`;
}

function handEnd(state: GameState): string[] {
  const result = state.result;
  if (result === null) return [];
  const details = (result.details ?? {}) as RiichiDetails;
  const out: string[] = [];
  if (result.kind === "win") {
    for (const win of details.wins ?? []) out.push(winLine(win, result.selfDrawn, state.dealer));
    out.push(`   dora indicators ${(details.doraIndicators ?? []).map((indicator) => indicatorWords(indicator)).join(", ") || "none"}`);
    if (details.uraIndicators !== undefined) out.push(`   ura indicators ${details.uraIndicators.map((indicator) => indicatorWords(indicator, "ura")).join(", ") || "none"}`);
  } else if (details.draw === "exhaustive") {
    const tenpai = details.tenpai ?? [];
    out.push(`   ready: ${tenpai.join(" ") || "nobody"}; not ready: ${SEATS.filter((seat) => !tenpai.includes(seat)).join(" ") || "nobody"}${(details.nagashi ?? []).length > 0 ? `; nagashi mangan: ${details.nagashi!.join(" ")}` : ""}`);
  } else if (details.draw === "abortive") {
    out.push(`   abortive: ${details.why ?? result.reason}; no payments`);
  }
  if (details.honba !== undefined && details.honba > 0) out.push(`   honba at this hand: ${details.honba}`);
  for (const entry of state.deposits ?? []) {
    if (entry.direction === "out") out.push(`   ${entry.seat} takes ${entry.points} off the table (${entry.reason})`);
  }
  out.push(`   left on the table: ${state.pot ?? 0}`);
  if (details.gameEnds === true && details.final !== undefined) {
    out.push(`   final: ${details.final.map((entry) => `${entry.rank}. ${entry.seat} ${entry.points} (${entry.final > 0 ? "+" : ""}${entry.final})`).join(", ")}`);
  }
  return out;
}

/**
 * The problem report's Riichi line: where the hand stands when the tester
 * pressed Report. The hand in its round, honba and deposits, the dora,
 * who is in riichi, and the tester's own waits and furiten.
 */
export function riichiReportLine(state: GameState, seat: Seat): string {
  const hand = handOf(state);
  const riichi = SEATS.filter((other) => hand.riichi[other] !== undefined).map((other) => {
    const marks = [hand.riichi[other]!.double ? "double" : "", hand.ippatsu.includes(other) ? "ippatsu open" : "", hand.riichiFuriten.includes(other) ? "furiten" : ""].filter((mark) => mark !== "");
    return marks.length === 0 ? other : `${other} (${marks.join(", ")})`;
  });
  if (hand.pending !== null) riichi.push(`${hand.pending.seat} (declared, deposit not yet paid)`);
  const count = effectiveCount(state, seat);
  let you: string;
  if (count !== 13) you = `${count} tiles${state.phase === "discard" && state.turn === seat ? ", to discard" : ""}`;
  else {
    const waits = waitKeys(state, seat);
    const furiten = furitenWhy(state, seat);
    you = waits.length === 0 ? "not ready" : `waits on ${waits.join(" ")}${furiten === null ? "" : `, furiten (${furiten})`}`;
  }
  const kuikae = hand.kuikae !== null && hand.kuikae.seat === seat && hand.kuikae.kinds.length > 0 ? `; may not throw ${hand.kuikae.kinds.join(" ")} (swap-calling)` : "";
  const dora = indicatorsNow(state).map((indicator) => indicatorWords(indicator)).join(", ");
  return (
    `Riichi: ${roundLabel(state)}, ${gameOf(state).honba} honba, ${state.pot ?? 0} in deposits on the table; ` +
    `dora indicators ${dora || "none"}; quads ${hand.quads.length}; in riichi: ${riichi.join(", ") || "nobody"}; you: ${you}${kuikae}`
  );
}

export const riichiLog: StyleLog = { header, describe, notes, ownsWinNotes: true, handEnd };
