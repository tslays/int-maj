/**
 * Singapore house rules (rules/singapore/RULES.md, Part III §2), kept on the
 * game state as `styleOptions`. With every option at its default the game is
 * Parts I-II exactly as written.
 */

import type { GameState } from "../../kernel/game/state.ts";

export interface SingaporeOptions {
  /** H-3, S-033: instant-payment scale. */
  readonly scale: "standard" | "half";
  /** H-5, S-098: the Fully Concealed Hand scores 1 tai. */
  readonly fullyConcealed: boolean;
  /** H-6, S-084: Pure Green Suit is 4 tai, the limit, or no special hand. */
  readonly pureGreen: "four" | "limit" | "none";
  /** H-7, S-114: what a fresh tile is. */
  readonly freshTile: "unseen" | "undiscarded" | "not-in-pool";
  /** H-4, S-103: who pays a discard win. */
  readonly whoPays: "all" | "shooter";
  /** H-8, S-131: the last available tile can only win, or may also be konged. */
  readonly lastTile: "win-only" | "kong";
  /** H-1, S-051: the minimum tai a hand needs to be declared. */
  readonly minTai: 1 | 2;
  /** H-2, S-100: the cap on tai ("the limit"); a limit hand scores it. */
  readonly limit: 5 | 10;
  /**
   * H-9, S-054: showing the tiles after an early declaration. The engine
   * validates every claim and has no early declaration (S-144), so this is
   * accepted and kept on the state for tables and the rules sheet, and has no
   * effect on play.
   */
  readonly earlyDeclaration: "hidden" | "free";
  /**
   * S-104 (owner, Q-55): the units each player starts with. Only a starting
   * balance for the scores the table shows: payments stay zero-sum and nobody
   * is knocked out, so it has no effect on play. A table on a 10-tai limit
   * (H-2) picks a larger one.
   */
  readonly stack: 200 | 500 | 1000 | 2000;
}

export const DEFAULT_OPTIONS: SingaporeOptions = Object.freeze({
  scale: "standard",
  fullyConcealed: true,
  pureGreen: "four",
  freshTile: "unseen",
  whoPays: "all",
  lastTile: "win-only",
  minTai: 1,
  limit: 5,
  earlyDeclaration: "hidden",
  stack: 200,
});

const CHOICES: { readonly [K in keyof SingaporeOptions]: readonly SingaporeOptions[K][] } = {
  scale: ["standard", "half"],
  fullyConcealed: [true, false],
  pureGreen: ["four", "limit", "none"],
  freshTile: ["unseen", "undiscarded", "not-in-pool"],
  whoPays: ["all", "shooter"],
  lastTile: ["win-only", "kong"],
  minTai: [1, 2],
  limit: [5, 10],
  earlyDeclaration: ["hidden", "free"],
  stack: [200, 500, 1000, 2000],
};

/** The values a Singapore option may take, for the table's settings. */
export function singaporeChoices<K extends keyof SingaporeOptions>(key: K): readonly SingaporeOptions[K][] {
  return CHOICES[key];
}

/** Throws on an option Singapore does not have, or a value it does not offer. */
export function checkSingaporeOptions(raw: Readonly<Record<string, unknown>> | undefined): void {
  if (raw === undefined) return;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("Singapore options must be an object");
  for (const [key, value] of Object.entries(raw)) {
    const allowed = (CHOICES as Record<string, readonly unknown[]>)[key];
    if (allowed === undefined) throw new Error(`unknown Singapore option: ${key}`);
    if (!allowed.includes(value)) throw new Error(`Singapore option ${key} cannot be ${String(value)}`);
  }
}

/** S-100 (H-2): the cap on tai for this game. */
export function capOf(state: Pick<GameState, "styleOptions">): number {
  return optionsOf(state).limit;
}

export function optionsOf(state: Pick<GameState, "styleOptions">): SingaporeOptions {
  return { ...DEFAULT_OPTIONS, ...(state.styleOptions as Partial<SingaporeOptions> | undefined) };
}
