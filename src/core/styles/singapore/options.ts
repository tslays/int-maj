/**
 * Singapore house rules (rules/singapore/RULES.md, Part III §2), kept on the
 * game state as `styleOptions`. With every option at its default the game is
 * Parts I-II exactly as written.
 */

import type { GameState } from "../../kernel/game/state.ts";

export interface SingaporeOptions {
  /** H-1, S-033: instant-payment scale. */
  readonly scale: "standard" | "half";
  /** H-2, S-098: the Fully Concealed Hand scores 1 tai. */
  readonly fullyConcealed: boolean;
  /** H-3, S-084: Pure Green Suit is 4 tai, the limit, or no special hand. */
  readonly pureGreen: "four" | "limit" | "none";
  /** H-4, S-114: what a fresh tile is. */
  readonly freshTile: "unseen" | "undiscarded" | "not-in-pool";
  /** H-5, S-103: who pays a discard win. */
  readonly whoPays: "all" | "shooter";
  /** H-6, S-131: the last available tile can only win, or may also be konged. */
  readonly lastTile: "win-only" | "kong";
}

export const DEFAULT_OPTIONS: SingaporeOptions = Object.freeze({
  scale: "standard",
  fullyConcealed: true,
  pureGreen: "four",
  freshTile: "unseen",
  whoPays: "all",
  lastTile: "win-only",
});

const CHOICES: { readonly [K in keyof SingaporeOptions]: readonly SingaporeOptions[K][] } = {
  scale: ["standard", "half"],
  fullyConcealed: [true, false],
  pureGreen: ["four", "limit", "none"],
  freshTile: ["unseen", "undiscarded", "not-in-pool"],
  whoPays: ["all", "shooter"],
  lastTile: ["win-only", "kong"],
};

/** Throws on an option Singapore does not have, or a value it does not offer. */
export function checkSingaporeOptions(raw: Readonly<Record<string, unknown>> | undefined): void {
  if (raw === undefined) return;
  for (const [key, value] of Object.entries(raw)) {
    const allowed = (CHOICES as Record<string, readonly unknown[]>)[key];
    if (allowed === undefined) throw new Error(`unknown Singapore option: ${key}`);
    if (!allowed.includes(value)) throw new Error(`Singapore option ${key} cannot be ${String(value)}`);
  }
}

export function optionsOf(state: Pick<GameState, "styleOptions">): SingaporeOptions {
  return { ...DEFAULT_OPTIONS, ...(state.styleOptions as Partial<SingaporeOptions> | undefined) };
}
