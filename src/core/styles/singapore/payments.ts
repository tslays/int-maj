/**
 * Instant payments (rules/singapore/RULES.md, S-031-S-041): bites, sets of
 * flowers, all four animals and kongs are paid at once by each other player,
 * whether or not the collector wins, and never again at the end of the hand.
 */

import { WINDS } from "../../kernel/tiles.ts";
import { SEATS, playerOf, seatWindOf, type GameState, type LedgerEntry, type Seat } from "../../kernel/game/state.ts";
import type { Draft, Emit } from "../../kernel/game/draft.ts";
import type { KongKind } from "../../kernel/style.ts";
import { optionsOf } from "./options.ts";
import { handOf, updateHand } from "./hand-state.ts";

interface BonusEvent {
  readonly id: string;
  readonly reason: string;
  /** The tiles that make it; a bite all of whose tiles were dealt is concealed (S-032). */
  readonly tiles: readonly string[];
  readonly bite: boolean;
}

/** The instant-payment events a seat's bonus tiles now complete. */
function bonusEvents(state: GameState, seat: Seat): BonusEvent[] {
  const player = playerOf(state, seat);
  const animals = new Set(player.animals ?? []);
  const flowers = new Set(player.flowers);
  const seasons = new Set(player.seasons);
  const own = WINDS.indexOf(seatWindOf(state, seat)) + 1;
  const out: BonusEvent[] = [];
  if (animals.has("a1") && animals.has("a2")) out.push({ id: "bite:cat-mouse", reason: "Cat and Mouse", tiles: ["a1", "a2"], bite: true });
  if (animals.has("a3") && animals.has("a4")) {
    out.push({ id: "bite:rooster-centipede", reason: "Rooster and Centipede", tiles: ["a3", "a4"], bite: true });
  }
  if (animals.size === 4) out.push({ id: "set:animals", reason: "all four animals", tiles: ["a1", "a2", "a3", "a4"], bite: false });
  if (flowers.has(`f${own}`) && seasons.has(`s${own}`)) {
    out.push({ id: "bite:own-flowers", reason: "both own flowers", tiles: [`f${own}`, `s${own}`], bite: true });
  }
  if (flowers.size === 4) out.push({ id: "set:red", reason: "the four red flowers", tiles: ["f1", "f2", "f3", "f4"], bite: false });
  if (seasons.size === 4) out.push({ id: "set:blue", reason: "the four blue flowers", tiles: ["s1", "s2", "s3", "s4"], bite: false });
  return out;
}

/** S-033 amounts per paying player; H-1 halves them. */
function amount(state: GameState, standard: number): number {
  return optionsOf(state).scale === "half" ? standard / 2 : standard;
}

function payAll(draft: Draft, to: Seat, points: number, kind: LedgerEntry["kind"], reason: string, emit: Emit): void {
  const entries: LedgerEntry[] = SEATS.filter((seat) => seat !== to).map((from) => ({
    from,
    to,
    points,
    reason,
    kind,
    during: true,
  }));
  draft.ledger.push(...entries);
  emit({ type: "Payments", entries });
}

/** A bonus tile was set out: pay every event it completes (S-031, cumulative, S-047). */
export function onBonusExposed(draft: Draft, seat: Seat, tile: string, dealt: boolean, emit: Emit): void {
  if (dealt) {
    updateHand(draft, (hand) => ({ dealt: { ...hand.dealt, [seat]: [...(hand.dealt[seat] ?? []), tile] } }));
  }
  updateHand(draft, (hand) => ({ lastLoose: { seat, why: "bonus" } }));
  const hand = handOf(draft as GameState);
  const dealtTiles = new Set(hand.dealt[seat] ?? []);
  for (const event of bonusEvents(draft as GameState, seat)) {
    const key = `${seat}:${event.id}`;
    if (hand.paid.includes(key) || handOf(draft as GameState).paid.includes(key)) continue;
    const concealed = event.tiles.every((key) => dealtTiles.has(key));
    const standard = event.bite ? (concealed ? 4 : 2) : 4;
    const kind = event.bite ? "singapore:bite" : "singapore:set";
    const words = event.bite ? `${concealed ? "concealed" : "exposed"} bite: ${event.reason}` : event.reason;
    payAll(draft, seat, amount(draft as GameState, standard), kind, words, emit);
    updateHand(draft, (now) => ({ paid: [...now.paid, key] }));
  }
}

/** A kong was made: exposed 2 u, a revealed concealed kong 4 u (S-040, S-041). */
export function onKong(draft: Draft, seat: Seat, _tile: string, kind: KongKind, _from: Seat | null, emit: Emit): void {
  updateHand(draft, (hand) => ({
    kongs: hand.kongs + 1,
    lastLoose: { seat, why: "kong" },
    kongRun: { ...hand.kongRun, [seat]: (hand.kongRun[seat] ?? 0) + 1 },
  }));
  const standard = kind === "concealed" ? 4 : 2;
  payAll(draft, seat, amount(draft as GameState, standard), "singapore:kong", `${kind === "concealed" ? "concealed" : "exposed"} kong`, emit);
}
