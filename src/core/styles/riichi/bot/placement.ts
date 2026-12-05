/**
 * At all last the Riichi bot plays for its final place, not for points.
 *
 * The game's final score adds the uma, and the oka to first place, by rank
 * (J-091, H-9): with the casual table's 20/10 uma and 20 oka, first place is
 * worth 30,000 points more than second. In the last hand of the game a win
 * that moves the seat up a place, or a deal-in that drops it, is worth that
 * swing as well as its points. `stakesFor` prices both in points of the
 * final score, so the planner (bot/plan.ts) and the defence (bot/defence.ts)
 * keep working in one currency:
 *
 *   - a win: its points, plus the uma and oka its new place gains, plus the
 *     danger it ends (the game ends with the win: nobody behind can still
 *     pass the seat)
 *   - a deal-in: its points, plus the uma and oka the seat loses to the
 *     winner's new place, the winner known (the riichi or the open hand that
 *     threatens), the hand's size spread around its expected value
 *   - a riichi deposit: the 1,000 points, plus the place it may cost
 *
 * Before all last the bot plays for points (`stakesFor` gives null), and
 * `weight` scales the place swings (Medium cares half as much as Hard).
 */

import { SEATS, type Seat } from "../../../kernel/game/state.ts";
import type { RiichiRules } from "../options.ts";

export interface Stakes {
  /**
   * What a ron of `paid` points (the hand's own payment, honba and pot apart)
   * is worth, off `payer` or, unknown, any other seat. `exact`: the payment
   * is known (a quiet ready hand); otherwise it is an estimate, spread
   * around (ura dora, a line not yet built).
   */
  ron(paid: number, payer?: Seat, exact?: boolean): number;
  /** What a tsumo is worth: `dealerPays` from the dealer and `otherPays` from each other seat (all three pay `otherPays` when the seat deals). */
  tsumo(dealerPays: number, otherPays: number, exact?: boolean): number;
  /** What dealing in to `winner` costs, `paid` the expected payment (honba included). */
  dealIn(winner: Seat, paid: number): number;
  /** What a riichi deposit costs. */
  readonly deposit: number;
}

export interface StakesInput {
  readonly seat: Seat;
  readonly dealer: Seat;
  /** The game's first dealer: ties go by seat order from it (J-091). */
  readonly firstDealer: Seat;
  /** Every seat's points now, this hand's deposits taken off. */
  readonly scores: Readonly<Record<Seat, number>>;
  /** The deposits on the table (a win takes them). */
  readonly pot: number;
  readonly honba: number;
  readonly rules: Pick<RiichiRules, "uma" | "oka" | "tieUma" | "earlyEnd">;
  /** How much the place counts: 0 not at all, 1 fully. */
  readonly weight: number;
  /** For each other seat, how likely it wins this hand. */
  readonly winChance: Readonly<Partial<Record<Seat, number>>>;
}

/** The share of wins worth at least `points`: a Riichi win averages about 7,000, a third reach a mangan. */
export function reachShare(points: number): number {
  return Math.exp(-Math.max(0, points - 1000) / 6000);
}

/** A deal-in's size around its expected value (the mean of the spread is 1), with the chance of each. */
const SPREAD = [
  { times: 0.4, chance: 0.3 },
  { times: 0.9, chance: 0.45 },
  { times: 1.9, chance: 0.25 },
] as const;

/** A win's size around the planner's estimate (ura dora, a draw that adds a yaku or a dora), with the chance of each. */
const WIN_SPREAD = [
  { times: 0.6, chance: 0.3 },
  { times: 1, chance: 0.45 },
  { times: 1.5, chance: 0.25 },
] as const;
const EXACT = [{ times: 1, chance: 1 }] as const;

/** The seats best first; ties go by seat order from the first dealer (J-091). */
function ranked(scores: Readonly<Record<Seat, number>>, firstDealer: Seat): Seat[] {
  const start = SEATS.indexOf(firstDealer);
  const order = SEATS.map((_, index) => SEATS[(start + index) % SEATS.length]!);
  return [...order].sort((a, b) => scores[b] - scores[a] || order.indexOf(a) - order.indexOf(b));
}

/** The uma and oka (in points) the seat's place earns with these scores. */
function placeBonus(scores: Readonly<Record<Seat, number>>, seat: Seat, firstDealer: Seat, rules: StakesInput["rules"]): number {
  const order = ranked(scores, firstDealer);
  const bonus = rules.uma.map((uma, place) => 1000 * (uma + (place === 0 ? rules.oka : 0)));
  if (rules.tieUma === "share") {
    const tied = order.flatMap((other, at) => (scores[other] === scores[seat] ? [at] : []));
    return tied.reduce((sum, at) => sum + bonus[at]!, 0) / tied.length;
  }
  return bonus[order.indexOf(seat)]!;
}

export function stakesFor(input: StakesInput): Stakes {
  const { seat, scores, firstDealer, rules, weight, pot, honba } = input;
  const others = SEATS.filter((other) => other !== seat);
  const place = (after: Readonly<Record<Seat, number>>): number => weight * placeBonus(after, seat, firstDealer, rules);
  const now = place(scores);
  const moved = (changes: Partial<Record<Seat, number>>): Record<Seat, number> => {
    const after = { ...scores };
    for (const [who, change] of Object.entries(changes) as [Seat, number][]) after[who] += change;
    return after;
  };

  // The danger a win ends: a seat behind that could still pass this one with a win of its own.
  let jeopardy = 0;
  for (const other of others) {
    const gap = scores[seat] - scores[other];
    if (gap < 0) continue;
    const passed = place(moved({ [other]: gap + 100 }));
    jeopardy += (input.winChance[other] ?? 0) * reachShare(gap + 100) * Math.max(0, now - passed);
  }
  // A win ends the game, unless the dealer wins and plays on (renchan): it stops only first (agari yame, H-13).
  const ends = (after: Readonly<Record<Seat, number>>): boolean =>
    seat !== input.dealer || (rules.earlyEnd && ranked(after, firstDealer)[0] === seat);
  /** A win that moves the scores by `changes`, the seat's own gain `gain`. */
  const win = (gain: number, changes: Partial<Record<Seat, number>>, exact = false): number => {
    let total = gain - now;
    for (const { times, chance } of exact ? EXACT : WIN_SPREAD) {
      const scaled = Object.fromEntries(Object.entries(changes).map(([who, change]) => [who, change * times]));
      const after = moved({ ...scaled, [seat]: (gain - pot) * times + pot });
      // A win that does not end the game settles no place: the dealer plays on for points.
      total += chance * (ends(after) ? place(after) + jeopardy : now);
    }
    return total;
  };

  return {
    ron(paid, payer, exact) {
      const pays = paid + 300 * honba;
      const from = payer === undefined ? others : [payer];
      return from.reduce((sum, other) => sum + win(pays + pot, { [other]: -pays }, exact), 0) / from.length;
    },
    tsumo(dealerPays, otherPays, exact) {
      const changes: Partial<Record<Seat, number>> = {};
      let gain = pot;
      for (const payer of others) {
        const pays = (payer === input.dealer ? dealerPays : otherPays) + 100 * honba;
        changes[payer] = -pays;
        gain += pays;
      }
      return win(gain, changes, exact);
    },
    dealIn(winner, paid) {
      let total = 0;
      for (const { times, chance } of SPREAD) {
        const pays = paid * times;
        total += chance * (pays + now - place(moved({ [seat]: -pays, [winner]: pays + pot })));
      }
      return total;
    },
    deposit: 1000 + now - place(moved({ [seat]: -1000 })),
  };
}
