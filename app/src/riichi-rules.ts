/**
 * The Riichi rules a player sets in Settings, Rules: one of three presets,
 * Casual (the default), Tournament, or Custom, which starts from either and
 * changes ten switches (`rules/riichi/RULES.md` Part III §2 in
 * tslays/int-maj-rules; the engine's `options.ts` resolves them). Kept on the
 * device and sent as `styleOptions` with every new Riichi game and room. A
 * game keeps the rules it was dealt with for all its hands, so a change shows
 * from the next new game.
 *
 * The app holds no engine code, so the choices and the two bases' values are
 * written here and `test/app/riichi-rules.test.ts` checks them against the
 * engine's.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const RIICHI_RULES_KEY = "int-maj:riichi-house-rules";

export type RiichiPreset = "casual" | "tournament" | "custom";
export type RiichiBase = "casual" | "tournament";

/** The ten Custom switches (the engine's `RiichiSwitches`). */
export interface RiichiSwitches {
  readonly gameLength: "hanchan" | "tonpuusen";
  readonly scoring: RiichiBase;
  readonly redFives: boolean;
  readonly openTanyao: boolean;
  readonly kiriage: boolean;
  readonly doubleYakuman: boolean;
  readonly severalRons: "two" | "all" | "head-bump";
  readonly abortiveDraws: boolean;
  readonly nagashi: boolean;
  readonly earlyEnd: boolean;
}

export interface RiichiRules {
  readonly preset: RiichiPreset;
  /** Custom starts from this preset. */
  readonly base: RiichiBase;
  readonly switches: RiichiSwitches;
}

/** What a new game is sent as `styleOptions`. */
export type RiichiOptionsWire = { readonly preset: RiichiPreset; readonly base?: RiichiBase } & Partial<RiichiSwitches>;

export const SWITCH_KEYS = [
  "gameLength",
  "scoring",
  "redFives",
  "openTanyao",
  "kiriage",
  "doubleYakuman",
  "severalRons",
  "abortiveDraws",
  "nagashi",
  "earlyEnd",
] as const satisfies readonly (keyof RiichiSwitches)[];

export const RIICHI_CHOICES: { readonly [K in keyof RiichiSwitches]: readonly RiichiSwitches[K][] } = Object.freeze({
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
});

/** The switches of each base, as the preset plays them. */
export const BASE_SWITCHES: Readonly<Record<RiichiBase, RiichiSwitches>> = Object.freeze({
  casual: Object.freeze({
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
  }),
  tournament: Object.freeze({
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
  }),
});

export const RIICHI_DEFAULT_RULES: RiichiRules = Object.freeze({ preset: "casual", base: "casual", switches: BASE_SWITCHES.casual });

const isBase = (value: unknown): value is RiichiBase => value === "casual" || value === "tournament";
const isPreset = (value: unknown): value is RiichiPreset => value === "casual" || value === "tournament" || value === "custom";

/**
 * The rules a game was dealt with, from its `styleOptions` as the engine
 * reads them: a preset with no switches plays its base's values; unknown or
 * missing values read as the base's.
 */
export function riichiRulesOf(styleOptions: Readonly<Record<string, unknown>> | undefined): RiichiRules {
  const preset = isPreset(styleOptions?.preset) ? styleOptions.preset : "casual";
  const base: RiichiBase = preset === "custom" ? (isBase(styleOptions?.base) ? styleOptions.base : "casual") : preset;
  const switches: Record<string, unknown> = { ...BASE_SWITCHES[base] };
  if (preset === "custom") {
    for (const key of SWITCH_KEYS) {
      const value = styleOptions?.[key];
      if ((RIICHI_CHOICES[key] as readonly unknown[]).includes(value)) switches[key] = value;
    }
  }
  return { preset, base, switches: switches as unknown as RiichiSwitches };
}

/** Whether two sets of rules play the same game (a preset's switches follow its base). */
export function sameRiichiRules(a: RiichiRules, b: RiichiRules): boolean {
  return SWITCH_KEYS.every((key) => a.switches[key] === b.switches[key]);
}

/** The `styleOptions` of rules: a preset alone, or Custom with its base and switches. */
export function riichiOptionsOf(rules: RiichiRules): RiichiOptionsWire {
  return rules.preset === "custom" ? { preset: "custom", base: rules.base, ...rules.switches } : { preset: rules.preset };
}

/** The points each player starts with under these rules (J-011, H-9). */
export function startPointsOf(rules: RiichiRules): number {
  return rules.switches.scoring === "tournament" ? 30000 : 25000;
}

export function createRiichiRules({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(RIICHI_RULES_KEY, storage);
  let current: RiichiRules = RIICHI_DEFAULT_RULES;
  try {
    const saved = JSON.parse(stored.read() ?? "{}");
    if (typeof saved === "object" && saved !== null) current = riichiRulesOf(saved);
  } catch {
    // Unreadable: start from the defaults.
  }
  const save = () => stored.write(JSON.stringify(riichiOptionsOf(current)));

  return {
    get rules(): RiichiRules {
      return current;
    },
    get isDefault(): boolean {
      return current.preset === "casual";
    },
    /** Pick a preset; Custom starts from the base it had, or from the Casual values. */
    setPreset(preset: unknown): boolean {
      if (!isPreset(preset)) return false;
      current = { ...current, preset, switches: preset === "custom" ? current.switches : BASE_SWITCHES[preset] };
      if (preset !== "custom") current = { ...current, base: preset };
      save();
      return true;
    },
    /** Custom: start again from a base, which sets every switch to its values. */
    setBase(base: unknown): boolean {
      if (!isBase(base)) return false;
      current = { preset: "custom", base, switches: BASE_SWITCHES[base] };
      save();
      return true;
    },
    /** Custom: set one switch; a value Riichi does not offer changes nothing. */
    setSwitch<K extends keyof RiichiSwitches>(key: K, value: unknown): boolean {
      if (current.preset !== "custom" || !(RIICHI_CHOICES[key] as readonly unknown[]).includes(value)) return false;
      current = { ...current, switches: { ...current.switches, [key]: value } };
      save();
      return true;
    },
    reset(): void {
      current = RIICHI_DEFAULT_RULES;
      save();
    },
    /** What a new Riichi game is dealt with. */
    styleOptions(): RiichiOptionsWire {
      return riichiOptionsOf(current);
    },
  };
}

export const riichiRules = createRiichiRules();
