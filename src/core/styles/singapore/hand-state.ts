/**
 * Singapore's record of the hand in play, kept on the state as `styleHand`
 * and started afresh at each deal (`resetHand`).
 */

import type { GameState, Seat } from "../../kernel/game/state.ts";
import type { Draft } from "../../kernel/game/draft.ts";

export interface SingaporeHand {
  /** Instant payments already made, as `<seat>:<event>` (each is paid once, S-031). */
  readonly paid: readonly string[];
  /** Bonus tiles each seat was dealt, before any replacement (a concealed bite, S-032). */
  readonly dealt: Partial<Record<Seat, readonly string[]>>;
  /** Kongs declared this hand (S-130: a drawn hand with one passes the deal). */
  readonly kongs: number;
  /** Tiles a seat may not claim to win or pong until its own next turn (S-027, S-028). */
  readonly barred: Partial<Record<Seat, readonly string[]>>;
  /** Why the latest replacement was drawn, and for whom (S-094, S-095). */
  readonly lastLoose: { readonly seat: Seat; readonly why: "bonus" | "kong" } | null;
  /** Kongs a seat has made since its last discard (Kong on Kong, S-096). */
  readonly kongRun: Partial<Record<Seat, number>>;
  /** Who pays for all if the seat wins by self-draw: the discard that completed its display (S-111). */
  readonly liable: Partial<Record<Seat, Seat>>;
  /** A fresh discard konged inside the 5-tile zone: its discarder pays a win on the replacement (S-043). */
  readonly freshKong: { readonly seat: Seat; readonly from: Seat } | null;
}

export function emptyHand(): SingaporeHand {
  return { paid: [], dealt: {}, kongs: 0, barred: {}, lastLoose: null, kongRun: {}, liable: {}, freshKong: null };
}

export function handOf(state: Pick<GameState, "styleHand">): SingaporeHand {
  return { ...emptyHand(), ...(state.styleHand as Partial<SingaporeHand> | undefined) };
}

export function updateHand(draft: Draft, change: (hand: SingaporeHand) => Partial<SingaporeHand>): void {
  const hand = handOf(draft as GameState);
  draft.styleHand = { ...hand, ...change(hand) } as unknown as Draft["styleHand"];
}
