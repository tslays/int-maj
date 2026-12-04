/**
 * Riichi table options (rules/riichi/RULES.md Part III §2 in
 * tslays/int-maj-rules), kept on the game state as `styleOptions`.
 *
 * Players pick a **preset**, not single house rules (owner ruling,
 * 2026-12-04):
 *   - `casual` (the default): Tenhou as the gold standard, with Mahjong
 *     Soul's and Riichi City's big-hand extras;
 *   - `tournament`: the EMA 2025 rules, plain;
 *   - `custom`: `casual` or `tournament` as a base, with the ten switches of
 *     `RiichiSwitches` (Table: game length, scoring table; Hands: red fives,
 *     open tanyao, kiriage mangan, double yakuman forms; Events: several
 *     rons, abortive draws, nagashi mangan, early end).
 *
 * Every other house rule (H-3, H-6's counted yakuman and stacking, H-7, H-10,
 * H-14, H-15, H-18) follows the preset or the Custom base. `rulesOf(state)`
 * resolves the options into one `RiichiRules` record that the rest of the
 * style reads.
 */

import type { GameState } from "../../kernel/game/state.ts";

export const PRESETS = ["casual", "tournament", "custom"] as const;
export type Preset = (typeof PRESETS)[number];
export type BasePreset = Exclude<Preset, "custom">;

/** The ten switches Custom shows (Part III §2), with their H-rules. */
export interface RiichiSwitches {
  /** H-12: an East and a South round (hanchan), or East only (tonpuusen). */
  readonly gameLength: "hanchan" | "tonpuusen";
  /** H-9: the scoring table: 25,000 start, oka 20, uma 20/10 (casual), or 30,000, no oka, uma 15/5 (tournament). */
  readonly scoring: BasePreset;
  /** H-1: one red five per suit (J-003). */
  readonly redFives: boolean;
  /** H-2: tanyao with an open hand (kuitan, J-100). */
  readonly openTanyao: boolean;
  /** H-4: 4 han 30 fu and 3 han 60 fu round up to mangan (J-130). */
  readonly kiriage: boolean;
  /** H-6: Kokushi 13-sided, Suuankou tanki, Junsei Chuuren and Daisuushii are double yakuman (J-112). */
  readonly doubleYakuman: boolean;
  /** H-5: several rons on one discard (J-055): two win and three abort, all win, or the first only (head bump). */
  readonly severalRons: "two" | "all" | "head-bump";
  /** H-8: the abortive draws (J-080). */
  readonly abortiveDraws: boolean;
  /** H-8: nagashi mangan (J-082). */
  readonly nagashi: boolean;
  /** H-11 + H-13: the game ends at once below zero (tobi), and a leading dealer stops at all last (agari yame). */
  readonly earlyEnd: boolean;
}

/** Everything the style reads, the switches and the rules that follow the base. */
export interface RiichiRules extends RiichiSwitches {
  readonly preset: Preset;
  readonly base: BasePreset;
  /** H-3: fu for a pair of a double wind (J-120). */
  readonly doubleWindPairFu: 2 | 4;
  /** H-6: 13 han or more without a yakuman is a yakuman (J-104); off, 11 han and more is sanbaiman. */
  readonly countedYakuman: boolean;
  /** H-6: several yakuman in one hand add up (J-111); off, one yakuman only. */
  readonly stacking: boolean;
  /** H-7: renhou is no yaku, a mangan on its own, or a yakuman (J-103). */
  readonly renhou: "off" | "mangan" | "yakuman";
  /** H-10: the fewest tiles left in the live wall to declare riichi (J-041). */
  readonly riichiMinTiles: number;
  /** H-10: riichi needs 1,000 points to pay the deposit (J-041). */
  readonly riichiNeedsPoints: boolean;
  /** H-14: deposits left at the end go to first place; on a tie, by seat order or split (J-047). */
  readonly depositTie: "seat" | "split";
  /** H-15: who pays the honba of a ron under liability (J-113). */
  readonly paoHonba: "liable" | "discarder";
  /** H-18: the extension round (J-010). */
  readonly extension: boolean;
  /** J-011, H-9: points each player starts with. */
  readonly startPoints: number;
  /** J-091, H-9: the points a player returns at the end (the goal of the extension round, J-010). */
  readonly goal: number;
  /** J-091, H-9: the bonus to first place, in thousands. */
  readonly oka: number;
  /** J-091, H-9: the uma for 1st-4th, in thousands. */
  readonly uma: readonly [number, number, number, number];
  /** J-091, H-9: tied players rank by seat order from the first dealer, or share their places' uma. */
  readonly tieUma: "seat" | "share";
}

const SCORING: Readonly<Record<BasePreset, Pick<RiichiRules, "startPoints" | "goal" | "oka" | "uma" | "tieUma">>> = {
  casual: { startPoints: 25000, goal: 30000, oka: 20, uma: [20, 10, -10, -20], tieUma: "seat" },
  tournament: { startPoints: 30000, goal: 30000, oka: 0, uma: [15, 5, -5, -15], tieUma: "share" },
};

const BASES: Readonly<Record<BasePreset, Omit<RiichiRules, "preset" | "base" | keyof (typeof SCORING)["casual"]>>> = {
  casual: {
    gameLength: "hanchan",
    scoring: "casual",
    redFives: true,
    openTanyao: true,
    kiriage: false,
    doubleYakuman: true,
    severalRons: "two",
    abortiveDraws: true,
    nagashi: true,
    earlyEnd: true,
    doubleWindPairFu: 4,
    countedYakuman: true,
    stacking: true,
    renhou: "off",
    riichiMinTiles: 4,
    riichiNeedsPoints: true,
    depositTie: "seat",
    paoHonba: "liable",
    extension: true,
  },
  tournament: {
    gameLength: "hanchan",
    scoring: "tournament",
    redFives: false,
    openTanyao: true,
    kiriage: true,
    doubleYakuman: false,
    severalRons: "all",
    abortiveDraws: false,
    nagashi: false,
    earlyEnd: false,
    doubleWindPairFu: 2,
    countedYakuman: false,
    stacking: false,
    renhou: "mangan",
    riichiMinTiles: 1,
    riichiNeedsPoints: false,
    depositTie: "split",
    paoHonba: "discarder",
    extension: false,
  },
};

const SWITCH_CHOICES: { readonly [K in keyof RiichiSwitches]: readonly RiichiSwitches[K][] } = {
  gameLength: ["hanchan", "tonpuusen"],
  scoring: ["casual", "tournament"],
  redFives: [true, false],
  openTanyao: [true, false],
  kiriage: [false, true],
  doubleYakuman: [true, false],
  severalRons: ["two", "all", "head-bump"],
  abortiveDraws: [true, false],
  nagashi: [true, false],
  earlyEnd: [true, false],
};

/** The Custom switches, in the order Settings shows them (Table, Hands, Events). */
export const SWITCHES = Object.keys(SWITCH_CHOICES) as readonly (keyof RiichiSwitches)[];

/** The values a Custom switch may take, for the table's settings. */
export function riichiChoices<K extends keyof RiichiSwitches>(key: K): readonly RiichiSwitches[K][] {
  return SWITCH_CHOICES[key];
}

/** The options of a preset, as `styleOptions` holds them. */
export interface RiichiOptions extends Partial<RiichiSwitches> {
  readonly preset?: Preset;
  /** Custom only: the preset it starts from (default casual). */
  readonly base?: BasePreset;
}

/** Throws on an option Riichi does not have, or a value it does not offer. */
export function checkRiichiOptions(raw: Readonly<Record<string, unknown>> | undefined): void {
  if (raw === undefined) return;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("Riichi options must be an object");
  const preset = raw.preset ?? "casual";
  if (!(PRESETS as readonly unknown[]).includes(preset)) throw new Error(`Riichi preset cannot be ${String(preset)}`);
  for (const [key, value] of Object.entries(raw)) {
    if (key === "preset") continue;
    if (key === "base") {
      if (preset !== "custom") throw new Error("only the custom preset takes a base");
      if (value !== "casual" && value !== "tournament") throw new Error(`Riichi base cannot be ${String(value)}`);
      continue;
    }
    const allowed = (SWITCH_CHOICES as Record<string, readonly unknown[]>)[key];
    if (allowed === undefined) throw new Error(`unknown Riichi option: ${key}`);
    if (preset !== "custom") throw new Error(`the ${String(preset)} preset has no switches: ${key} needs the custom preset`);
    if (!allowed.includes(value)) throw new Error(`Riichi option ${key} cannot be ${String(value)}`);
  }
}

/** The rules of a preset (with `custom`, its base and switches). */
export function resolveRules(options: RiichiOptions | undefined): RiichiRules {
  const preset = options?.preset ?? "casual";
  const base: BasePreset = preset === "custom" ? (options?.base ?? "casual") : preset;
  const switches: Partial<RiichiSwitches> = {};
  if (preset === "custom") {
    for (const key of SWITCHES) {
      const value = options?.[key];
      if (value !== undefined) (switches as Record<string, unknown>)[key] = value;
    }
  }
  const merged = { ...BASES[base], ...switches };
  return Object.freeze({ preset, base, ...merged, ...SCORING[merged.scoring] });
}

/** The rules this game is played by. */
export function rulesOf(state: Pick<GameState, "styleOptions">): RiichiRules {
  return resolveRules(state.styleOptions as RiichiOptions | undefined);
}
