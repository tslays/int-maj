/**
 * The one mark for what a Goulash's half-limit bar leaves out (C p. 55, an
 * optional rule, off by default): a muted red pill with its value struck through.
 * Nothing is hidden for the bar; the mark lies on top of what the game would
 * otherwise show, and tapping it opens `#barred-sheet`, which says why (#393).
 */

/** The small struck-out "500" pill as an inline SVG, for text, badges and banners. */
export function barredIcon(className = "barred-icon"): string {
  return (
    `<svg class="${className}" viewBox="0 0 40 20" aria-hidden="true" focusable="false">` +
    '<rect x="1" y="1" width="38" height="18" rx="9" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<text x="20" y="14.2" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">500</text>' +
    '<line x1="7" y1="16" x2="33" y2="4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    "</svg>"
  );
}

/** What the sheet names when it opens from one hand: the hand and the scoring the bar leaves out. */
export interface BarredContext {
  readonly hand?: string;
  /** The scoring left out, e.g. "Half limit · 500". */
  readonly worth?: string;
  /** When that scoring applies, e.g. "when the three runs do not all use the same numbers". */
  readonly scoringWhen?: string | null;
  /** True when only the exposed scoring is left out (Dragonfly, #295). */
  readonly exposed?: boolean;
}

/** The sheet's first line for a hand, or null with no hand named. */
export function barredHandLine(context: BarredContext): string | null {
  if (context.hand === undefined) return null;
  if (context.exposed === true) {
    return `${context.hand} exposed pays half limit, so here it counts only concealed: call Pung, Kong or Chow for it and it can neither win nor fish.`;
  }
  const what = [context.worth, context.scoringWhen].filter((part) => part != null && part !== "").join(", ");
  return `${context.hand}${what === "" ? "" : ` (${what})`} is barred in this Goulash: it can neither win nor fish.`;
}

/** The sheet's lasting text, the same from every place that opens it. */
export const BARRED_RULE: readonly string[] = [
  "At this table no hand that pays half limit (500) may win or be fished for in a Goulash (Companion p. 55).",
  "A hand that also has a limit version still counts at that version: Big Robert with the same numbers in all three runs pays limit as usual.",
  "Ordinary Mah Jong and every hand worth more are untouched. The rule is an optional rule, off by default; you can switch it on in Settings, Rules.",
];

/**
 * A pill with its value struck through and tinted red: the scoring the bar
 * leaves out. `label` is shown small in front ("Exposed"), like the other chips.
 */
export function barredPill(points: string, context: BarredContext = {}, label: string | null = null): HTMLButtonElement {
  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = "detail-fact pill-barred";
  pill.setAttribute("aria-label", `${label === null ? "" : `${label} `}${points}, barred in this Goulash. Why?`);
  if (label !== null) {
    const small = document.createElement("small");
    small.textContent = label;
    pill.append(small);
  }
  const value = document.createElement("s");
  value.textContent = points;
  pill.append(value);
  pill.addEventListener("click", (event) => {
    event.stopPropagation();
    openBarredNote(context);
  });
  return pill;
}

function sheet(): HTMLElement | null {
  return document.getElementById("barred-sheet");
}

/** Open the explanation, naming the hand when it came from one. */
export function openBarredNote(context: BarredContext = {}): void {
  const host = sheet();
  if (host === null) return;
  const lead = host.querySelector<HTMLElement>("#barred-hand");
  const line = barredHandLine(context);
  if (lead !== null) {
    lead.textContent = line ?? "";
    lead.hidden = line === null;
  }
  host.hidden = false;
  host.querySelector<HTMLElement>(".detail-close")?.focus();
}

export function closeBarredNote(): void {
  const host = sheet();
  if (host !== null) host.hidden = true;
}

/** Fill the sheet's lasting text and wire its closing, once. */
export function installBarredNote(): void {
  const host = sheet();
  if (host === null || host.dataset.ready === "1") return;
  host.dataset.ready = "1";
  const body = host.querySelector<HTMLElement>("#barred-rule");
  if (body !== null) {
    body.replaceChildren(
      ...BARRED_RULE.map((text) => {
        const line = document.createElement("p");
        line.textContent = text;
        return line;
      }),
    );
  }
  const icon = host.querySelector<HTMLElement>("#barred-big");
  if (icon !== null) icon.innerHTML = barredIcon("barred-icon barred-icon-big");
  host.querySelector(".detail-close")?.addEventListener("click", closeBarredNote);
  // Marks drawn as markup (the round badge) open the reason from anywhere.
  document.addEventListener("click", (event) => {
    const mark = (event.target as Element | null)?.closest?.("[data-barred-why]");
    if (mark === null || mark === undefined) return;
    event.stopPropagation();
    openBarredNote();
  });
  host.addEventListener("click", (event) => {
    if (event.target === event.currentTarget) closeBarredNote();
  });
  // Escape closes this sheet first, before the hand sheet under it.
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || host.hidden) return;
      closeBarredNote();
      event.stopImmediatePropagation();
    },
    true,
  );
}

/* ------------------------------------------- what you held, for the result */

/** The barred hand you held this hand, if any: the result says it, so a hand lost to the bar is never a mystery. */
export interface HeldBarred {
  readonly name: string;
  readonly points: number | null;
  readonly scoringWhen: string | null;
}

let held: { key: string; hand: HeldBarred } | null = null;

/** Note the barred hand a view shows for this hand (`key`: game and hand); a view without one keeps the last. */
export function rememberBarredWin(key: string, barred: HeldBarred | null | undefined): void {
  if (held !== null && held.key !== key) held = null;
  if (barred != null) held = { key, hand: { name: barred.name, points: barred.points, scoringWhen: barred.scoringWhen } };
}

/** The barred hand held during this hand, or null. */
export function heldBarredWin(key: string): HeldBarred | null {
  return held !== null && held.key === key ? held.hand : null;
}

/** The result's line for it. */
export function heldBarredLine(hand: HeldBarred): string {
  const value = hand.points === null ? "half limit" : `half limit, ${hand.points.toLocaleString("en")}`;
  return `You held ${hand.name} (${value}${hand.scoringWhen === null ? "" : `, ${hand.scoringWhen}`}): barred in this Goulash, so it could not win.`;
}
