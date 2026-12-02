/**
 * Singapore's instant payments, paid on the table as they happen: each payer's
 * share leaves their seat as poker chips (`CHIPS` in sticks.ts), the chips
 * arc across the table one after another, spinning, and stack into a small
 * pile at the seat that collects. A tag over the pile says how much, the pile
 * holds a moment, then fades into that seat's score.
 *
 * The plan (which chip leaves when, and where it lies in the pile) is pure and
 * tested; `flyChips` draws it with the Web Animations API. Reduced motion, or
 * Settings › Table animations › Skip, leaves the flight out (the celebration
 * banner still says what was paid).
 */

import type { Seat } from "engine";
import { counterLabel, countersFor, payable, stickColor, type Counter } from "./sticks.ts";

/** A point on the screen. */
export interface Point {
  x: number;
  y: number;
}

/** One chip of a flight: who throws it, its value, when it leaves (ms) and where it lies in the pile. */
export interface ChipLeg {
  from: Seat;
  value: number;
  delay: number;
  /** Its place in the receiver's pile, from the pile's centre. */
  rest: Point;
}

export const FLIGHT_MS = 560; // one chip's time in the air
const STAGGER_MS = 70; // between the chips of one payer
const PAYER_GAP_MS = 120; // the next payer starts throwing this much later
const MAX_CHIPS = 24; // more than this and the rest are not drawn (the tag says the sum)

/**
 * Where the `index`th chip lies in a pile: chips stack in short columns, each
 * a few pixels higher than the one under it, the columns side by side.
 */
export function pileSpot(index: number, random: () => number = Math.random): Point {
  const column = Math.floor(index / 5);
  const height = index % 5;
  const across = [0, -1, 1, -2, 2][column % 5]!;
  return { x: across * 20 + (random() - 0.5) * 3, y: -height * 4 + (column % 2) * 6 + (random() - 0.5) * 2 };
}

/**
 * The chips to fly, payer by payer: each payer's share in the fewest chips,
 * largest first, thrown one after another; the payers start a little apart,
 * so the chips seem to come from all sides at once.
 */
export function flightPlan(
  payers: readonly { readonly from: Seat; readonly points: number }[],
  set: readonly Counter[],
  { scale = (ms: number) => ms, random = Math.random }: { scale?: (ms: number) => number; random?: () => number } = {},
): ChipLeg[] {
  const legs: ChipLeg[] = [];
  payers.forEach((payer, order) => {
    countersFor(payable(payer.points, set), set).forEach((value, index) => {
      if (legs.length >= MAX_CHIPS) return;
      legs.push({ from: payer.from, value, delay: scale(order * PAYER_GAP_MS + index * STAGGER_MS), rest: { x: 0, y: 0 } });
    });
  });
  // The pile builds in landing order.
  legs.sort((a, b) => a.delay - b.delay);
  legs.forEach((leg, index) => (leg.rest = pileSpot(index, random)));
  return legs;
}

const reducedMotion = globalThis.window?.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };

/**
 * Fly the chips. Resolves once the pile has faded.
 *
 * @param input.payers  each payer's share
 * @param input.to      the seat that collects
 * @param input.point   where a seat is on screen
 * @param input.total   what the tag over the pile says (the payment's sum)
 * @param input.mine    the pile is yours: bigger chips
 * @param input.onLand  a chip has landed (sound), panned -1..1 by where
 */
export function flyChips({
  payers,
  to,
  set,
  point,
  total,
  mine = false,
  animate = true,
  scale = (ms) => ms,
  onLand = () => {},
}: {
  payers: readonly { readonly from: Seat; readonly points: number }[];
  to: Seat;
  set: readonly Counter[];
  point: (seat: Seat) => Point;
  total: number;
  mine?: boolean;
  animate?: boolean;
  scale?: (ms: number) => number;
  onLand?: (value: number, pan: number) => void;
}): Promise<void> {
  if (!animate || reducedMotion.matches || typeof document === "undefined") return Promise.resolve();
  const legs = flightPlan(payers, set, { scale });
  if (legs.length === 0) return Promise.resolve();
  const layer = document.createElement("div");
  layer.className = "chip-flight";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);

  const size = mine ? 30 : 24;
  const target = point(to);
  // Yours lands at your own anchor, just above your hand (`point` gives it).
  const pile = { x: target.x, y: target.y };
  const width = window.innerWidth;
  const flight = scale(FLIGHT_MS);

  const landings = legs.map((leg) => {
    const element = document.createElement("span");
    element.className = `pchip pchip-${stickColor(leg.value, set)}`;
    element.style.width = `${size}px`;
    element.style.height = `${size}px`;
    element.style.fontSize = `${Math.round(size * 0.36)}px`;
    element.dataset.value = counterLabel(leg.value, set);
    element.style.opacity = "0";
    layer.append(element);
    const from = point(leg.from);
    const end = { x: pile.x + leg.rest.x, y: pile.y + leg.rest.y };
    const mid = { x: (from.x + end.x) / 2, y: (from.y + end.y) / 2 - 90 };
    const spin = (Math.random() < 0.5 ? -1 : 1) * (540 + Math.random() * 360);
    const at = (p: Point, turn: number, grow: number) =>
      `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) rotate(${turn}deg) scale(${grow})`;
    const animation = element.animate(
      [
        { transform: at(from, 0, 0.7), opacity: 0, offset: 0 },
        { transform: at(from, spin * 0.08, 0.85), opacity: 1, offset: 0.08 },
        { transform: at(mid, spin * 0.6, 1.35), opacity: 1, offset: 0.5 },
        { transform: at(end, spin * 0.96, 1.04), opacity: 1, offset: 0.9 },
        { transform: at(end, spin, 1), opacity: 1, offset: 1 },
      ],
      { duration: flight, delay: leg.delay, easing: "cubic-bezier(0.3, 0.1, 0.4, 1)", fill: "both" },
    );
    return animation.finished.then(
      () => onLand(leg.value, ((end.x / width) * 2 - 1) * 0.7),
      () => {},
    );
  });

  return Promise.all(landings).then(async () => {
    const tag = document.createElement("span");
    tag.className = "chip-pile-tag";
    tag.textContent = `+${total.toLocaleString("en")}`;
    tag.style.left = `${pile.x}px`;
    tag.style.top = `${pile.y - 26}px`;
    layer.append(tag);
    await new Promise((resolve) => setTimeout(resolve, scale(1200)));
    // The pile slides into the seat and fades.
    const fade = layer.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: `0 ${mine ? 40 : 0}px` }], {
      duration: 420,
      easing: "ease-in",
      fill: "forwards",
    });
    await fade.finished.catch(() => {});
    layer.remove();
  });
}
