/**
 * Riichi settlement (rules/riichi/RULES.md J-055, J-080-J-091, J-113,
 * J-130-J-132): wins and their payments, honba and deposits, draws,
 * nagashi mangan, dealer rotation, the end of the game and the final score.
 */

import { endsRound } from "../../kernel/game/deal.ts";
import { payOutOfPot, scoresNow } from "../../kernel/game/pot.ts";
import {
  SEATS,
  nextSeat,
  playerOf,
  type GameState,
  type HandResult,
  type LedgerEntry,
  type Seat,
} from "../../kernel/game/state.ts";
import type { ApplyError, Draft, Emit } from "../../kernel/game/draft.ts";
import type { SeveralWins } from "../../kernel/style.ts";
import { rulesOf, type RiichiRules } from "./options.ts";
import { gameOf, handOf, updateHand } from "./hand-state.ts";
import { indicatorsNow, scoreFor } from "./play.ts";
import { waitsFor } from "./shape.ts";
import { limitWords, payments, type RiichiScore } from "./score.ts";
import { isOrphan, kindOf, uraIndicators } from "./tiles.ts";

/** The words of a scored hand: "Riichi, Tanyao: 3 han 30 fu" or "Daisangen: yakuman". */
function handWords(score: RiichiScore): string {
  const names = score.yaku.map((yaku) => yaku.name).join(", ");
  if (score.yakuman > 0) return `${names}: ${limitWords(score)}`;
  const value = score.limit === null ? `${score.han} han ${score.fu} fu` : `${score.han} han, ${limitWords(score)}`;
  return `${names}: ${value}`;
}

/** The seats in turn order after `from`. */
function after(from: Seat): Seat[] {
  const out: Seat[] = [];
  let seat = nextSeat(from);
  for (let step = 0; step < 3; step++) {
    out.push(seat);
    seat = nextSeat(seat);
  }
  return out;
}

/** What the yakuman a liable player answers for is worth: its base (J-113). */
function liability(state: GameState, seat: Seat, score: RiichiScore): { seat: Seat; base: number } | null {
  if (score.yakuman === 0) return null;
  const pao = handOf(state).pao[seat];
  if (pao === undefined) return null;
  for (const [id, liable] of [["daisangen", pao.daisangen], ["daisuushii", pao.daisuushii]] as const) {
    const entry = score.yaku.find((yaku) => yaku.id === id);
    if (entry !== undefined && liable !== undefined) return { seat: liable, base: 8000 * entry.han };
  }
  return null;
}

/**
 * J-132, J-083, J-113: the ledger entries of one win: the hand, and the
 * honba when `honba` is more than 0 for this winner.
 */
export function winEntries(state: GameState, seat: Seat, from: Seat | null, score: RiichiScore, honba: number, rules: RiichiRules): LedgerEntry[] {
  const dealer = seat === state.dealer;
  const words = handWords(score);
  const out: LedgerEntry[] = [];
  const pay = (payer: Seat, points: number, reason: string, kind: "riichi:win" | "riichi:honba" = "riichi:win"): void => {
    if (points <= 0) return;
    const same = out.find((entry) => entry.from === payer && entry.kind === kind);
    if (same !== undefined) (same as { points: number }).points += points;
    else out.push({ from: payer, to: seat, points, reason, kind });
  };
  const liable = liability(state, seat, score);
  const restBase = score.base - (liable?.base ?? 0);
  const rest = payments(restBase, dealer);
  if (from === null) {
    // Tsumo: every other player pays, the liable player all of their yakuman.
    if (liable !== null) pay(liable.seat, payments(liable.base, dealer).ron, `${words} (liable)`);
    for (const payer of SEATS.filter((other) => other !== seat)) {
      pay(payer, payer === state.dealer ? rest.tsumo.dealer : rest.tsumo.other, words);
    }
    if (honba > 0) {
      for (const payer of SEATS.filter((other) => other !== seat)) {
        pay(liable?.seat ?? payer, 100 * honba, `${honba} honba`, "riichi:honba");
      }
    }
    return out;
  }
  // Ron: the discarder pays, and shares a liable yakuman half and half.
  if (liable !== null) {
    const whole = payments(liable.base, dealer).ron;
    if (liable.seat === from) pay(from, whole, `${words} (liable)`);
    else {
      pay(from, whole / 2, words);
      pay(liable.seat, whole / 2, `${words} (liable)`);
    }
  }
  pay(from, rest.ron, words);
  if (honba > 0) {
    const payer = liable !== null && rules.paoHonba === "liable" ? liable.seat : from;
    pay(payer, 300 * honba, `${honba} honba`, "riichi:honba");
  }
  return out;
}

/** The ranking of the seats by points; ties go by seat order from the first dealer (J-091). */
export function ranking(scores: Readonly<Record<Seat, number>>, firstDealer: Seat): Seat[] {
  const order = [firstDealer, ...after(firstDealer)];
  return [...order].sort((a, b) => scores[b] - scores[a] || order.indexOf(a) - order.indexOf(b));
}

export interface Standing {
  readonly seat: Seat;
  /** 1-4; tied seats share a rank when the table shares the uma. */
  readonly rank: number;
  readonly points: number;
  /** J-091: (points - goal) / 1,000, plus the uma, plus the oka to first place. */
  readonly final: number;
}

/** J-091, H-9: the final standings, best first. */
export function standings(scores: Readonly<Record<Seat, number>>, firstDealer: Seat, rules: RiichiRules): Standing[] {
  const order = ranking(scores, firstDealer);
  // In tenths, so the arithmetic stays whole.
  const bonus = rules.uma.map((uma, place) => uma * 10 + (place === 0 ? rules.oka * 10 : 0));
  return order.map((seat, place) => {
    let rank = place + 1;
    let extra = bonus[place]!;
    if (rules.tieUma === "share") {
      const tied = order.flatMap((other, at) => (scores[other] === scores[seat] ? [at] : []));
      rank = tied[0]! + 1;
      extra = tied.reduce((sum, at) => sum + bonus[at]!, 0) / tied.length;
    }
    return { seat, rank, points: scores[seat], final: Math.round((scores[seat] - rules.goal) / 100 + extra) / 10 };
  });
}

/** Whether the dealer won this hand, or was ready at an exhaustive draw. */
function dealerHeld(result: HandResult, dealer: Seat): boolean {
  if (result.kind === "win") return (result.winners ?? [result.winner]).includes(dealer);
  const details = result.details as { draw?: string; tenpai?: readonly Seat[] } | undefined;
  return details?.draw === "exhaustive" && (details.tenpai ?? []).includes(dealer);
}

/**
 * All last (H-12, H-18): the hand being played may be the game's last, so
 * the players play for their final place. The last dealer of the last
 * round, or any hand of the extension round (it ends once someone reaches
 * the goal).
 */
export function isAllLast(state: GameState): boolean {
  const rules = rulesOf(state);
  const lastWind = rules.gameLength === "tonpuusen" ? "E" : "S";
  const extraWind = rules.gameLength === "tonpuusen" ? "S" : "W";
  if (state.prevailingWind === lastWind) return nextSeat(state.dealer) === (state.roundDealer ?? "E");
  return rules.extension && state.prevailingWind === extraWind;
}

/**
 * J-010, J-090, H-11, H-13, H-18: whether the game ends with this finished
 * hand. Below zero ends it at once (tobi); the last round ends it, unless
 * nobody has reached the goal and the table plays the extension round; at
 * all last a dealer who is first after winning or being ready ends it (agari
 * yame); in the extension round the first hand to leave someone at the goal
 * ends it, unless the dealer keeps the deal from behind.
 */
export function gameEndsAfter(state: GameState): boolean {
  const result = state.result;
  if (result === null) return false;
  const rules = rulesOf(state);
  const scores = scoresNow(state)!;
  if (rules.earlyEnd && SEATS.some((seat) => scores[seat] < 0)) return true;
  const firstDealer = state.roundDealer ?? "E";
  const lastWind = rules.gameLength === "tonpuusen" ? "E" : "S";
  const extraWind = rules.gameLength === "tonpuusen" ? "S" : "W";
  const reached = SEATS.some((seat) => scores[seat] >= rules.goal);
  const keeps = result.nextDealer === state.dealer;
  const top = ranking(scores, firstDealer)[0];
  if (state.prevailingWind === lastWind) {
    const allLast = nextSeat(state.dealer) === firstDealer;
    if (allLast && keeps && rules.earlyEnd && top === state.dealer && dealerHeld(result, state.dealer) && (!rules.extension || reached)) return true;
    if (endsRound(state)) return !(rules.extension && !reached);
    return false;
  }
  if (rules.extension && state.prevailingWind === extraWind) {
    if (reached && !(keeps && top !== state.dealer)) return true;
    return endsRound(state);
  }
  return false;
}

/** Ends the hand with `result`; at the game's end, the deposits left go to first place (J-047, H-14) and the final score is added. */
function close(draft: Draft, result: HandResult, emit: Emit): void {
  draft.phase = "finished";
  draft.claimWindow = null;
  draft.lastDiscard = null;
  draft.lastDraw = null;
  draft.result = result as Draft["result"];
  const state = draft as GameState;
  const ends = gameEndsAfter(state);
  const details: Record<string, unknown> = { ...(result.details ?? {}), honba: gameOf(state).honba, gameEnds: ends };
  if (ends) {
    const rules = rulesOf(state);
    const firstDealer = state.roundDealer ?? "E";
    const pot = draft.pot ?? 0;
    if (pot > 0) {
      const scores = scoresNow(state)!;
      const order = ranking(scores, firstDealer);
      const tops = rules.depositTie === "split" ? order.filter((seat) => scores[seat] === scores[order[0]!]) : [order[0]!];
      const share = Math.floor(pot / tops.length / 100) * 100;
      tops.forEach((seat, at) => {
        const points = at === 0 ? pot - share * (tops.length - 1) : share;
        if (points > 0) payOutOfPot(draft, seat, points, "riichi deposits left at the end", "riichi:deposits");
      });
    }
    details.final = standings(scoresNow(state)!, firstDealer, rules);
  }
  draft.result = { ...result, details } as Draft["result"];
  void emit;
}

/** The riichi deposits on the table go to `seat` (J-085). */
function takePot(draft: Draft, seat: Seat, points: number): void {
  if (points > 0) payOutOfPot(draft, seat, points, "riichi deposits", "riichi:deposits");
}

interface Scored {
  readonly seat: Seat;
  readonly score: RiichiScore;
}

/** Score each winner, the ura dora turned for a riichi winner (J-060). */
function scoreWinners(state: GameState, winners: readonly Seat[], from: Seat | null, tile: string, robbedKong: boolean): Scored[] | null {
  const out: Scored[] = [];
  for (const seat of winners) {
    const score = scoreFor(state, seat, playerOf(state, seat).hand, tile, from === null, robbedKong, true);
    if (score === null) return null;
    out.push({ seat, score });
  }
  return out;
}

/** Settle one or more wins on the same tile (J-055, J-083, J-085). */
function settle(draft: Draft, winners: readonly Seat[], from: Seat | null, tile: string, emit: Emit, robbedKong: boolean): ApplyError | null {
  const state = draft as GameState;
  const rules = rulesOf(state);
  const scored = scoreWinners(state, winners, from, tile, robbedKong);
  if (scored === null) return { error: "the hand is not a winning hand: it needs a yaku", state };
  const honba = gameOf(state).honba;
  // Casual: honba and deposits to the first winner after the discarder;
  // Tournament (all win): honba to each, each riichi winner takes back its own deposit.
  const eachHonba = rules.severalRons === "all" && winners.length > 1;
  const hand = handOf(state);
  const entries: LedgerEntry[] = [];
  for (const { seat, score } of scored) {
    const words = handWords(score);
    const patternId = score.yaku[0]?.id ?? "riichi";
    const unit = score.yakuman > 0 ? "yakuman" : "han";
    const points = score.yakuman > 0 ? score.yakuman : score.han;
    emit({ type: "WinDeclared", seat, from, selfDrawn: from === null, tile, patternId, tier: null, points, unit });
    emit({ type: "HandScored", seat, patternId, patternName: words, tier: null, points, unit, matches: score.yaku.map((yaku) => yaku.id) });
    entries.push(...winEntries(state, seat, from, score, seat === winners[0] || eachHonba ? honba : 0, rules));
  }
  draft.ledger.push(...entries);
  emit({ type: "Payments", entries });

  const pot = draft.pot ?? 0;
  if (pot > 0) {
    if (eachHonba) {
      let left = pot;
      for (const seat of winners) {
        if (hand.riichi[seat] !== undefined && left >= 1000) {
          takePot(draft, seat, 1000);
          left -= 1000;
        }
      }
      takePot(draft, winners[0]!, left);
    } else {
      takePot(draft, winners[0]!, pot);
    }
  }

  const first = scored[0]!;
  const riichiWinner = scored.some(({ score }) => score.yaku.some((yaku) => yaku.id === "riichi" || yaku.id === "double-riichi"));
  const quads = hand.quads.length;
  const nextDealer = winners.includes(state.dealer) ? state.dealer : nextSeat(state.dealer);
  close(
    draft,
    {
      kind: "win",
      winner: first.seat,
      ...(winners.length > 1 ? { winners: [...winners] } : {}),
      from,
      selfDrawn: from === null,
      patternId: first.score.yaku[0]?.id ?? "riichi",
      patternName: handWords(first.score),
      tier: null,
      points: first.score.yakuman > 0 ? first.score.yakuman : first.score.han,
      ground: null,
      doubles: null,
      raw: null,
      items: null,
      limit: first.score.base,
      nextDealer,
      reason: `win: ${scored.map(({ seat, score }) => `${seat} ${handWords(score)}`).join("; ")}`,
      details: {
        wins: scored.map(({ seat, score }) => ({
          seat,
          han: score.han,
          fu: score.fu,
          yakuman: score.yakuman,
          yaku: score.yaku.map((yaku) => ({ ...yaku })),
          dora: score.dora,
          red: score.red,
          ura: score.ura,
          limit: limitWords(score),
          base: score.base,
          ron: score.ron,
          tsumo: { ...score.tsumo },
          ...(liability(state, seat, score) === null ? {} : { liable: liability(state, seat, score)!.seat }),
        })),
        doraIndicators: indicatorsNow(state),
        ...(riichiWinner ? { uraIndicators: uraIndicators(state, quads) } : {}),
        dealer: state.dealer,
        nextDealer,
      },
    },
    emit,
  );
  return null;
}

export function finishWin(
  draft: Draft,
  seat: Seat,
  from: Seat | null,
  selfDrawn: boolean,
  winningTile: string,
  emit: Emit,
  robbedKong = false,
): ApplyError | null {
  return settle(draft, [seat], selfDrawn ? null : from, winningTile, emit, robbedKong);
}

/** J-055, H-5: several rons on one discard or one robbed quad. */
export const severalWins: SeveralWins = {
  winners(state, _from, _tile, claimants) {
    const rule = rulesOf(state).severalRons;
    if (rule === "head-bump") return claimants.slice(0, 1);
    if (rule === "two" && claimants.length >= 3) return { drawn: "three rons" };
    return claimants;
  },
  finish(draft, winners, from, tile, emit, robbedKong) {
    return settle(draft, winners, from, tile, emit, robbedKong);
  },
};

/** J-080: an abortive draw: no payments, the deposits stay, the dealer keeps the deal. */
export function abortiveDraw(draft: Draft, reason: string, emit: Emit, declaredBy?: Seat): void {
  const state = draft as GameState;
  emit({ type: "DrawnHand", reason, dealer: state.dealer, ...(declaredBy === undefined ? {} : { declaredBy }) });
  close(
    draft,
    {
      kind: "drawn",
      winner: null,
      from: null,
      selfDrawn: false,
      patternId: null,
      patternName: null,
      tier: null,
      points: null,
      ground: null,
      doubles: null,
      raw: null,
      items: null,
      limit: 0,
      nextDealer: state.dealer,
      reason,
      details: { draw: "abortive", why: reason, dealer: state.dealer, nextDealer: state.dealer },
    },
    emit,
  );
}

/** The seat is ready: its 13 tiles wait on a tile that exists (J-050). */
function isTenpai(state: GameState, seat: Seat): boolean {
  const player = playerOf(state, seat);
  return waitsFor(player.hand, player.melds).length > 0;
}

/** The seats in turn order from the dealer. */
function fromDealer(state: GameState): Seat[] {
  return [state.dealer, ...after(state.dealer)];
}

/**
 * J-081: the live wall is empty and nobody won. A riichi seat shows its
 * hand; any other ready seat is asked whether to show, in turn from the
 * dealer; then the hand is settled.
 */
function exhaustiveDraw(draft: Draft, emit: Emit): void {
  const state = draft as GameState;
  const hand = handOf(state);
  const riichi = fromDealer(state).filter((seat) => hand.riichi[seat] !== undefined);
  const asking = fromDealer(state).filter((seat) => hand.riichi[seat] === undefined && isTenpai(state, seat));
  updateHand(draft, () => ({ shown: riichi, asking }));
  draft.claimWindow = null;
  draft.lastDiscard = null;
  draft.lastDraw = null;
  if (asking.length === 0) {
    settleExhaustive(draft, emit);
    return;
  }
  draft.phase = "announce";
  draft.turn = asking[0]!;
}

/** A ready seat answers whether it shows its hand (J-081). */
export function exhaustiveAnswer(draft: Draft, seat: Seat, show: boolean, emit: Emit): void {
  updateHand(draft, (hand) => ({
    asking: (hand.asking ?? []).slice(1),
    shown: show ? [...hand.shown, seat] : hand.shown,
  }));
  const next = handOf(draft as GameState).asking ?? [];
  if (next.length > 0) {
    draft.turn = next[0]!;
    return;
  }
  settleExhaustive(draft, emit);
}

/** J-082: the seats with nagashi mangan: every discard a terminal or honour, none called by another player. */
function nagashiSeats(state: GameState): Seat[] {
  const hand = handOf(state);
  return fromDealer(state).filter((seat) => {
    const pond = hand.pond[seat];
    return pond.length > 0 && pond.every((entry) => entry.called !== true && isOrphan(kindOf(entry.tile)));
  });
}

/** J-081, J-082, J-084: the payments of an exhaustive draw and who deals next. */
function settleExhaustive(draft: Draft, emit: Emit): void {
  const state = draft as GameState;
  const rules = rulesOf(state);
  const hand = handOf(state);
  const tenpai = fromDealer(state).filter((seat) => hand.shown.includes(seat));
  for (const seat of fromDealer(state)) {
    const shows = tenpai.includes(seat);
    // J-081: a ready seat not in riichi was asked (exhaustiveDraw); the rest the table knew.
    const asked = hand.riichi[seat] === undefined && isTenpai(state, seat);
    emit({ type: "TenpaiShown", seat, tenpai: shows, hand: shows ? [...playerOf(state, seat).hand] : [], ...(asked ? { asked } : {}) });
  }
  const nagashi = rules.nagashi ? nagashiSeats(state) : [];
  const entries: LedgerEntry[] = [];
  if (nagashi.length > 0) {
    for (const seat of nagashi) {
      const paid = payments(2000, seat === state.dealer).tsumo;
      for (const payer of SEATS.filter((other) => other !== seat)) {
        entries.push({ from: payer, to: seat, points: payer === state.dealer ? paid.dealer : paid.other, reason: "nagashi mangan", kind: "riichi:nagashi" });
      }
    }
  } else if (tenpai.length > 0 && tenpai.length < 4) {
    const noten = SEATS.filter((seat) => !tenpai.includes(seat));
    const each = 3000 / (tenpai.length * noten.length);
    for (const payer of noten) {
      for (const seat of tenpai) entries.push({ from: payer, to: seat, points: each, reason: "noten payment", kind: "riichi:tenpai" });
    }
  }
  draft.ledger.push(...entries);
  if (entries.length > 0) emit({ type: "Payments", entries });
  emit({ type: "DrawnHand", reason: "wall exhausted with no winner", dealer: state.dealer });
  const nextDealer = tenpai.includes(state.dealer) ? state.dealer : nextSeat(state.dealer);
  updateHand(draft, () => ({ asking: null }));
  close(
    draft,
    {
      kind: "drawn",
      winner: null,
      from: null,
      selfDrawn: false,
      patternId: null,
      patternName: null,
      tier: null,
      points: null,
      ground: null,
      doubles: null,
      raw: null,
      items: null,
      limit: 0,
      nextDealer,
      reason: "wall exhausted with no winner",
      details: { draw: "exhaustive", tenpai, nagashi, dealer: state.dealer, nextDealer },
    },
    emit,
  );
}

/** The kernel ends a hand drawn: the live wall is empty (exhaustive), or three rons abort it. */
export function finishDrawn(draft: Draft, reason: string, emit: Emit): void {
  if (reason.startsWith("wall exhausted")) exhaustiveDraw(draft, emit);
  else abortiveDraw(draft, reason, emit);
}

/** J-010, J-090: the game ends as `gameEndsAfter` decided when the hand closed. */
export function endsGame(state: GameState): boolean {
  return (state.result?.details as { gameEnds?: boolean } | undefined)?.gameEnds === true;
}

/** J-083: a honba is added when the dealer wins or after a draw; cleared when another player wins. */
export function beforeNextDeal(draft: Draft, finished: GameState): void {
  const result = finished.result!;
  const honba = gameOf(finished).honba;
  const dealerWon = result.kind === "win" && (result.winners ?? [result.winner]).includes(finished.dealer);
  draft.styleGame = { ...gameOf(finished), honba: result.kind === "drawn" || dealerWon ? honba + 1 : 0 };
}
