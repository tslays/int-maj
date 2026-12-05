/**
 * Riichi's core loop, made seen (the sounds are in `sound.ts`): your hand is
 * ready (the Riichi button breathes), you choose riichi (a gold glow rises
 * round the table while you pick the tile), you declare (a red band with the
 * word slams across the table, sparks fly and the edge of the screen flushes;
 * another seat's gets a bubble over its seat), you are in riichi (a slow red
 * breath at the screen's edge keeps your locked hand felt), and the win:
 * Tsumo or Ron, in gold. The stick landing in its slot is the 3D table's
 * (`board-sticks.ts`). Reduced motion keeps the words and drops the bursts,
 * the flush and the breathing.
 */

import { burst } from "./celebrate.ts";
import type { Point } from "./chip-flight.ts";
import { viewport } from "./stage.ts";

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let layer: HTMLElement | null = null;
let aura: HTMLElement | null = null;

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

/** What the screen's edge shows: nothing, the gold of choosing the tile, or the red of a locked hand. */
export type AuraState = "" | "arming" | "locked";

/** Light the screen's edge for the state (the edge is made once, and fades between states). */
export function setAura(next: AuraState): void {
  if (aura === null || !aura.isConnected) {
    aura = element("riichi-aura");
    aura.setAttribute("aria-hidden", "true");
    document.body.append(aura);
  }
  aura.dataset.state = next;
}

/** A flush of colour over the whole screen, once. */
function flush(parent: HTMLElement): void {
  if (reducedMotion.matches) return;
  const flash = element("riichi-flash");
  parent.append(flash);
  setTimeout(() => flash.remove(), 1500);
}

/**
 * Your declaration: the band slams across the upper table with the word, two
 * gold lines run out from its middle, the screen flushes red and sparks fly;
 * it holds a beat and goes. `double` says Double Riichi. Resolves when gone.
 */
async function yourBand(parent: HTMLElement, word: string, sub: string, kind: "riichi" | "win", scale: (ms: number) => number): Promise<void> {
  flush(parent);
  const band = element(`riichi-band is-${kind}`);
  band.append(element("riichi-word", word), element("riichi-sub", sub));
  parent.append(band);
  const box = band.getBoundingClientRect();
  const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  burst(middle, kind === "win" ? 46 : 34, { chips: false, reach: Math.min(300, window.innerWidth * 0.4) });
  setTimeout(() => burst({ x: middle.x - box.width * 0.2, y: middle.y }, 12, { chips: false, reach: 120 }), 180);
  setTimeout(() => burst({ x: middle.x + box.width * 0.2, y: middle.y }, 12, { chips: false, reach: 120 }), 260);
  await sleep(scale(kind === "win" ? 1500 : 1350));
  band.classList.add("is-out");
  await sleep(340);
  band.remove();
}

/** Another seat's: a bubble over its seat with a tail toward it, and a small burst. */
async function theirBubble(parent: HTMLElement, who: string, word: string, at: Point, rel: number, kind: "riichi" | "win", scale: (ms: number) => number): Promise<void> {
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
  burst(spot, kind === "win" ? 24 : 16, { chips: false, reach: kind === "win" ? 130 : 100 });
  await sleep(scale(kind === "win" ? 1300 : 1250));
  bubble.classList.add("is-out");
  await sleep(300);
  bubble.remove();
}

/** A seat declares riichi (`mine`: you; else the bubble over its seat `at`, `rel` places from you). */
export function showDeclaration({
  mine,
  double,
  who,
  at,
  rel,
  scale = (ms) => ms,
}: {
  mine: boolean;
  double: boolean;
  who: string;
  at: Point;
  rel: number;
  scale?: (ms: number) => number;
}): Promise<void> {
  const word = double ? "DOUBLE RIICHI!" : "RIICHI!";
  const parent = host();
  return mine
    ? yourBand(parent, word, "Your hand is locked · 1,000 on the table", "riichi", scale)
    : theirBubble(parent, who, word, at, rel, "riichi", scale);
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
