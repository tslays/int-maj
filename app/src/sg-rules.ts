/**
 * The Singapore house rules a player can set in Settings, Rules: the minimum
 * tai (H-1), the cap on tai (H-2) and the instant-payment scale (H-3). Kept on the
 * device and sent as `styleOptions` with every new Singapore game (`/api/new`)
 * and with the start of a Singapore room. A Singapore game keeps the rules it
 * was dealt with for all its hands, so a change shows from the next new game.
 *
 * The defaults are the club booklet's (v1.4): 1 tai, a 5-tai limit, standard
 * payments. The other Singapore house rules (H-4 to H-9) stay at their defaults.
 * `test/app/sg-rules.test.ts` checks the choices against the engine's.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const SG_RULES_KEY = "int-maj:sg-house-rules";

export type SgRules = {
  readonly minTai: 1 | 2 | 3;
  readonly limit: 5 | 10;
  readonly scale: "standard" | "half";
};

export const SG_DEFAULT_RULES: SgRules = Object.freeze({ minTai: 1, limit: 5, scale: "standard" });

export const SG_CHOICES: { readonly [K in keyof SgRules]: readonly SgRules[K][] } = Object.freeze({
  minTai: [1, 2, 3],
  limit: [5, 10],
  scale: ["standard", "half"],
});

const KEYS = Object.keys(SG_DEFAULT_RULES) as (keyof SgRules)[];

/** Whether two sets of the three rules are the same. */
export function sameSgRules(a: SgRules, b: SgRules): boolean {
  return KEYS.every((key) => a[key] === b[key]);
}

/**
 * The three rules a Singapore game was dealt with, from its `styleOptions`
 * (absent or unknown values read as the defaults, as the engine reads them).
 */
export function sgRulesOf(styleOptions: Readonly<Record<string, unknown>> | undefined): SgRules {
  const rules: Record<string, unknown> = { ...SG_DEFAULT_RULES };
  for (const key of KEYS) {
    const value = styleOptions?.[key];
    if ((SG_CHOICES[key] as readonly unknown[]).includes(value)) rules[key] = value;
  }
  return rules as unknown as SgRules;
}

export function createSgRules({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(SG_RULES_KEY, storage);
  let current: SgRules = SG_DEFAULT_RULES;
  try {
    const saved = JSON.parse(stored.read() ?? "{}");
    if (typeof saved === "object" && saved !== null) current = sgRulesOf(saved);
  } catch {
    // Unreadable: start from the defaults.
  }

  return {
    get rules(): SgRules {
      return current;
    },
    get isDefault(): boolean {
      return sameSgRules(current, SG_DEFAULT_RULES);
    },
    /** Set one rule and remember it; a value Singapore does not offer changes nothing. */
    set<K extends keyof SgRules>(key: K, value: unknown): boolean {
      if (!(SG_CHOICES[key] as readonly unknown[]).includes(value)) return false;
      current = { ...current, [key]: value };
      stored.write(JSON.stringify(current));
      return true;
    },
    reset(): void {
      current = SG_DEFAULT_RULES;
      stored.write(JSON.stringify(current));
    },
    /** What a new Singapore game is dealt with: the three rules, as `styleOptions`. */
    styleOptions(): SgRules {
      return { ...current };
    },
  };
}

export const sgRules = createSgRules();
