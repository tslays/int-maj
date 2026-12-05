/**
 * Riichi's moments, made seen (the sounds are in `sound.ts`). Your hand is
 * ready: the Riichi button breathes. A riichi, yours or another seat's, is the
 * same small bubble over the seat with the word (owner, 2026-12-05: the red
 * band, the flush and the glowing screen edge were too much); the stick
 * landing in its slot is the 3D table's (`board-sticks.ts`). A kan is a gold
 * bubble over its maker and, with the dora indicator it turns, a small card
 * with that tile beside the dead wall and a ring of light on the tile there,
 * for every seat to see: quieter than the riichi was. Tsumo or Ron keep their
 * band (yours, in gold) or bubble (another seat's). Reduced motion keeps the
 * words and drops the bursts and the flush.
 */

import { burst } from "./celebrate.ts";
import type { Point } from "./chip-flight.ts";
import { faceChip } from "./shared.ts";
import { viewport } from "./stage.ts";

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let layer: HTMLElement | null = null;

/** The layer these moments are drawn on, made once. */
function host(): HTMLElement {
  if (layer === null || !layer.isConnected) {
    layer = document.createElement("div");
    layer.className = "riichi-layer";
    layer.setAttribute("aria-hidden", "true");
    document.body.append(layer);
  }
  return layer;
}

function element(className: string, text?: string): HTMLElement {
  const node = document.createElement("div");
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A flush of colour over the whole screen, once. */
function flush(parent: HTMLElement): void {
  if (reducedMotion.matches) return;
  const flash = element("riichi-flash");
  parent.append(flash);
  setTimeout(() => flash.remove(), 1500);
}

/**
 * Your win: the band slams across the upper table with the word, two gold
 * lines run out from its middle, the screen flushes and sparks fly; it holds a
 * beat and goes. Resolves when gone.
 */
async function yourBand(parent: HTMLElement, word: string, sub: string, kind: "win", scale: (ms: number) => number): Promise<void> {
  flush(parent);
  const band = element(`riichi-band is-${kind}`);
  band.append(element("riichi-word", word), element("riichi-sub", sub));
  parent.append(band);
  const box = band.getBoundingClientRect();
  const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  burst(middle, 46, { chips: false, reach: Math.min(300, window.innerWidth * 0.4) });
  setTimeout(() => burst({ x: middle.x - box.width * 0.2, y: middle.y }, 12, { chips: false, reach: 120 }), 180);
  setTimeout(() => burst({ x: middle.x + box.width * 0.2, y: middle.y }, 12, { chips: false, reach: 120 }), 260);
  await sleep(scale(1500));
  band.classList.add("is-out");
  await sleep(340);
  band.remove();
}

/** Another seat's: a bubble over its seat with a tail toward it, and a small burst. */
async function theirBubble(parent: HTMLElement, who: string, word: string, at: Point, rel: number, kind: "riichi" | "win" | "kan", scale: (ms: number) => number): Promise<void> {
  const bubble = element(`riichi-bubble is-${kind}`);
  bubble.dataset.rel = String(rel);
  bubble.append(element("riichi-who", who), element("riichi-bubble-word", word));
  const spot = {
    x: Math.max(90, Math.min(viewport.width - 90, at.x)),
    y: Math.max(70, Math.min(viewport.height - viewport.strip - 40, at.y)),
  };
  bubble.style.left = `${spot.x}px`;
  bubble.style.top = `${spot.y}px`;
  parent.append(bubble);
  if (kind !== "kan") burst(spot, kind === "win" ? 24 : 12, { chips: false, reach: kind === "win" ? 130 : 80 });
  await sleep(scale(kind === "win" ? 1300 : kind === "kan" ? 1100 : 1000));
  bubble.classList.add("is-out");
  await sleep(300);
  bubble.remove();
}

/** A seat declares riichi: the bubble over its seat `at`, `rel` places from you (`who` is "You" for yours). */
export function showDeclaration({
  double,
  who,
  at,
  rel,
  scale = (ms) => ms,
}: {
  double: boolean;
  who: string;
  at: Point;
  rel: number;
  scale?: (ms: number) => number;
}): Promise<void> {
  const word = double ? "DOUBLE RIICHI!" : "RIICHI!";
  return theirBubble(host(), who, word, at, rel, "riichi", scale);
}

/** Keep a point on the table's screen, `margin` from each edge (the strip under the table is the hand's). */
function inside(p: Point, margin: { x: number; y: number }): Point {
  return {
    x: Math.max(margin.x, Math.min(viewport.width - margin.x, p.x)),
    y: Math.max(margin.y, Math.min(viewport.height - viewport.strip - margin.y, p.y)),
  };
}

/**
 * The card for a new dora indicator: a small dark chip with the tile and its
 * label, set just inside the dead wall's tile (towards the table's middle, so
 * it never hangs off the screen), which holds, and goes.
 */
async function doraCard(parent: HTMLElement, key: string, at: Point, centre: Point, scale: (ms: number) => number): Promise<void> {
  const card = element("riichi-dora");
  card.append(element("riichi-dora-label", "New dora"), faceChip(key));
  const dx = centre.x - at.x;
  const dy = centre.y - at.y;
  const length = Math.hypot(dx, dy) || 1;
  const spot = inside({ x: at.x + (dx / length) * 46, y: at.y + (dy / length) * 46 }, { x: 70, y: 40 });
  card.style.left = `${spot.x}px`;
  card.style.top = `${spot.y}px`;
  parent.append(card);
  await sleep(scale(1900));
  card.classList.add("is-out");
  await sleep(300);
  card.remove();
}

/**
 * A seat makes a kan: its bubble ("KAN!") at once; then, as the new dora
 * indicator turns up on the dead wall, the card with that tile and a ring of
 * light on the wall's tile (`ring`, the 3D table's). `indicator` is null when
 * no indicator was turned. Resolves when everything has gone.
 */
export async function showKan({
  who,
  at,
  rel,
  indicator,
  centre,
  ring,
  onDora,
  scale = (ms) => ms,
}: {
  who: string;
  at: Point;
  rel: number;
  indicator: { key: string; at: Point } | null;
  /** Where the table's middle is on screen. */
  centre: Point;
  /** Light the wall's tile (3D). */
  ring: () => void;
  /** The dora's chime, cued when the tile has turned. */
  onDora: () => void;
  scale?: (ms: number) => number;
}): Promise<void> {
  const parent = host();
  const bubble = theirBubble(parent, who, "KAN!", at, rel, "kan", scale);
  if (indicator === null) return bubble;
  // The tile takes about 400 ms to turn over; the light and the card come as it lands.
  await sleep(scale(420));
  ring();
  onDora();
  await Promise.all([bubble, doraCard(parent, indicator.key, indicator.at, centre, scale)]);
}

/** A hand won: Tsumo (from the wall) or Ron (on a discard), yours in a gold band, another seat's in a bubble. */
export function showWin({
  mine,
  word,
  who,
  at,
  rel,
  scale = (ms) => ms,
}: {
  mine: boolean;
  word: string;
  who: string;
  at: Point;
  rel: number;
  scale?: (ms: number) => number;
}): Promise<void> {
  const parent = host();
  const shout = `${word.toUpperCase()}!`;
  return mine ? yourBand(parent, shout, "The hand is yours", "win", scale) : theirBubble(parent, who, shout, at, rel, "win", scale);
}
