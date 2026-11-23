/**
 * Styles: a style is a whole family of mahjong rules with its own source
 * material. Today there is one, `western`: the game of *The Game of Mah Jong
 * Illustrated* and its *Companion* (rules/RULES.md). Later styles (Singapore,
 * Hong Kong, ...) get their own id here, their own rule documents and their
 * own module (docs/ENGINE.md, "Styles").
 *
 * "Style" is the word for this everywhere. "Variant" is not: the catalogue
 * already uses it for a hand's second scoring (`variantOf`) and for the
 * different chows a discard can complete.
 *
 * A game state without a `style` field is a Western game: every state saved
 * before styles existed reads that way.
 */

export const STYLES = ["western"] as const;
export type StyleId = (typeof STYLES)[number];

export const DEFAULT_STYLE: StyleId = "western";

export function isStyleId(value: unknown): value is StyleId {
  return typeof value === "string" && (STYLES as readonly string[]).includes(value);
}

/** The style a game is played in; absent means Western. */
export function styleOf(state: { readonly style?: StyleId }): StyleId {
  return state.style ?? DEFAULT_STYLE;
}
