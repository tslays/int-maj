/**
 * The final standings: the four seats ranked by their total score at the end
 * of the game. Pure, so it needs no browser and is tested on real engine hands.
 *
 * The book says only that the top score wins once the agreed number of
 * hands is over (Illustrated p. 16). It gives no tie-break, so none is invented: seats with equal totals
 * share a rank ("1, 1, 3, 4"), and a tie for first names every tied seat a
 * winner. Equal seats keep seat order (E, S, W, N) only so the list is stable.
 */

import type { Seat } from "engine";

const SEATS: readonly Seat[] = ["E", "S", "W", "N"];

export interface Standing {
  seat: Seat;
  total: number;
  rank: number;
  tied: boolean;
  winner: boolean;
}

/**
 * @param {Record<string, number>} totals each seat's total score
 * @returns {{ seat: string, total: number, rank: number, tied: boolean, winner: boolean }[]}
 *   best first
 */
export function rankSeats(totals: Readonly<Record<Seat, number>>): Standing[] {
  const sorted = SEATS.map((seat) => ({ seat, total: totals[seat] })).sort((a, b) => b.total - a.total);
  return sorted.map((entry) => {
    const rank = 1 + sorted.filter((other) => other.total > entry.total).length;
    const tied = sorted.filter((other) => other.total === entry.total).length > 1;
    return { ...entry, rank, tied, winner: rank === 1 };
  });
}

/** "your discard" for the player's own discard, else "North's discard"; `name` gives a seat's words. */
export function discardFrom(from: Seat, you: Seat, name: (seat: Seat) => string): string {
  return from === you ? "your discard" : `${name(from)}'s discard`;
}

/** "East wins the game" / "East and West tie for the win"; `name` gives a seat's words. */
export function winnerLine(ranking: readonly Standing[], name: (seat: Seat) => string): string {
  const winners = ranking.filter((entry) => entry.winner).map((entry) => name(entry.seat));
  if (winners.length === 1) return `${winners[0]} wins the game`;
  const last = winners.pop();
  return `${winners.join(", ")} and ${last} tie for the win`;
}
