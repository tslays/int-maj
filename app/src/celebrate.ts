/**
 * Singapore's instant payments are the style's own thrill, so they are
 * celebrated (owner, 2026-11-25): a bite, a set or a kong you collect gets a
 * gold banner across the table ("BITE!", the tiles that made it, the money
 * counting up), a burst of sparks and chips and a warm glow round the
 * screen's edge. Another seat's gets a smaller bubble and burst over their
 * seat, saying what you paid towards it. An animal, or a flower of the
 * seat's own number, set out gets a small sparkle and a word ("Cat!").
 *
 * The chips themselves fly in `chip-flight.ts`; the sounds are `bite`,
 * `biteOther` and `bonus` in `sound.ts`. Reduced motion keeps the words and
 * drops the bursts and glow.
 */

import type { Seat } from "engine";
import type { BonusMoment, InstantKind, InstantNotice } from "./instant-notice.ts";
import type { Point } from "./chip-flight.ts";
import { faceChip } from "./shared.ts";
import { viewport } from "./stage.ts";

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };

/** The big word for an event. */
export function kindWord(kind: InstantKind): string {
  return kind === "kong" ? "KONG!" : kind === "set" ? "SET!" : "BITE!";
}

let layer: HTMLElement | null = null;

/** The layer the celebrations are drawn on, made once. */
function host(): HTMLElement {
  if (layer === null || !layer.isConnected) {
    layer = document.createElement("div");
    layer.className = "celebrate-layer";
    layer.setAttribute("aria-hidden", "true");
    document.body.append(layer);
  }
  return layer;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Keep a point on the table's screen (the app frame, also in `?phone`), `margin` from each edge. */
function inside(p: Point, margin: { x: number; y: number }): Point {
  return {
    x: Math.max(margin.x, Math.min(viewport.width - margin.x, p.x)),
    y: Math.max(margin.y, Math.min(viewport.height - margin.y, p.y)),
  };
}

/**
 * A burst of `count` sparks (some star-shaped, some little chips) flung out
 * from `at`, falling a little as they fade.
 */
export function burst(at: Point, count: number, { chips = true, reach = 150 }: { chips?: boolean; reach?: number } = {}): void {
  if (reducedMotion.matches) return;
  const parent = host();
  const colours = ["white", "red", "blue", "black"];
  for (let index = 0; index < count; index++) {
    const spark = document.createElement("span");
    const roll = Math.random();
    if (chips && roll < 0.22) spark.className = `spark pchip pchip-${colours[index % colours.length]}`;
    else spark.className = roll < 0.5 ? "spark is-star" : "spark";
    parent.append(spark);
    const angle = (index / count) * Math.PI * 2 + Math.random() * 0.5;
    const distance = reach * (0.45 + Math.random() * 0.6);
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance * 0.8;
    const turn = (Math.random() - 0.5) * 720;
    const place = (x: number, y: number, s: number, r: number) => `translate(${at.x + x}px, ${at.y + y}px) translate(-50%, -50%) rotate(${r}deg) scale(${s})`;
    const duration = 750 + Math.random() * 450;
    const animation = spark.animate(
      [
        { transform: place(0, 0, 0.4, 0), opacity: 1 },
        { transform: place(dx * 0.7, dy * 0.7 - 30, 1.15, turn * 0.6), opacity: 1, offset: 0.45 },
        { transform: place(dx, dy + 50, 0.5, turn), opacity: 0 },
      ],
      { duration, easing: "cubic-bezier(0.15, 0.7, 0.35, 1)", fill: "forwards" },
    );
    animation.finished.then(
      () => spark.remove(),
      () => spark.remove(),
    );
  }
}

/** Count a number up from 0 in `element`, as "+12". */
function countUp(element: HTMLElement, points: number, ms: number): void {
  const start = performance.now();
  const step = (time: number) => {
    const t = Math.min(1, (time - start) / ms);
    const eased = 1 - (1 - t) ** 3;
    element.textContent = `+${Math.round(points * eased).toLocaleString("en")}`;
    if (t < 1) requestAnimationFrame(step);
  };
  element.textContent = "+0";
  if (reducedMotion.matches) element.textContent = `+${points.toLocaleString("en")}`;
  else requestAnimationFrame(step);
}

/** The banner's or bubble's contents: the big word, the tiles, what for, and the money. */
function contents(box: HTMLElement, notice: InstantNotice, { paidLine, receiver }: { paidLine: string | null; receiver: string }): HTMLElement {
  const who = document.createElement("div");
  who.className = "celebrate-who";
  who.textContent = receiver;
  box.append(who);
  const word = document.createElement("div");
  word.className = "celebrate-kind";
  word.textContent = kindWord(notice.kind);
  box.append(word);
  if (notice.tiles.length > 0) {
    const tiles = document.createElement("div");
    tiles.className = "celebrate-tiles";
    for (const tile of notice.tiles) tiles.append(faceChip(tile));
    box.append(tiles);
  }
  const what = document.createElement("div");
  what.className = "celebrate-what";
  what.textContent = notice.words;
  const amount = document.createElement("div");
  amount.className = "celebrate-amount";
  amount.textContent = `+${notice.points.toLocaleString("en")}`;
  box.append(what, amount);
  if (paidLine !== null) {
    const paid = document.createElement("div");
    paid.className = "celebrate-paid";
    paid.textContent = paidLine;
    box.append(paid);
  }
  return amount;
}

/**
 * Celebrate an instant payment. `mine`: you collect it (the big banner); else
 * a bubble over `at`, the receiver's seat on screen. Resolves when it has
 * gone.
 */
export async function celebrateInstant({
  notice,
  mine,
  at,
  scale = (ms) => ms,
  payerNames,
  receiver,
  rel,
}: {
  notice: InstantNotice;
  /** "You", or the receiving seat's name: the head line. */
  receiver: string;
  /** The receiver's place at the table (0 you, then anticlockwise): which way the bubble's tail points. */
  rel: number;
  mine: boolean;
  at: Point;
  scale?: (ms: number) => number;
  /** "from South, West and North", for your banner. */
  payerNames?: (seats: readonly Seat[]) => string;
}): Promise<void> {
  const parent = host();
  if (mine) {
    if (!reducedMotion.matches) {
      const glow = document.createElement("div");
      glow.className = "celebrate-glow";
      parent.append(glow);
      setTimeout(() => glow.remove(), 1400);
    }
    const banner = document.createElement("div");
    banner.className = "celebrate-banner";
    const from = payerNames?.(notice.payers.map((payer) => payer.from)) ?? null;
    const amount = contents(banner, notice, { paidLine: from, receiver: "You" });
    // Sits on your quarter: just above your hand, not in the middle of the table.
    banner.style.left = `${at.x}px`;
    banner.style.top = `${at.y - 56}px`;
    parent.append(banner);
    // Clear of the chip pile's tag below it, and never above the frame's top.
    const height = banner.getBoundingClientRect().height;
    banner.style.top = `${Math.max(height + 10, at.y - 56)}px`;
    countUp(amount, notice.points, 650);
    const box = banner.getBoundingClientRect();
    burst({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, 40, { reach: Math.min(260, window.innerWidth * 0.45) });
    setTimeout(() => burst({ x: box.left + box.width / 2, y: box.top + 10 }, 14, { chips: false, reach: 110 }), 260);
    await sleep(scale(1900));
    banner.classList.add("is-out");
    await sleep(320);
    banner.remove();
    return;
  }
  const bubble = document.createElement("div");
  bubble.className = "celebrate-bubble";
  bubble.dataset.rel = String(rel);
  const spot = inside(at, { x: 90, y: 70 });
  bubble.style.left = `${spot.x}px`;
  bubble.style.top = `${spot.y}px`;
  contents(bubble, notice, { paidLine: notice.youPaid > 0 ? `−${notice.youPaid.toLocaleString("en")} from you` : null, receiver });
  parent.append(bubble);
  burst(spot, 14, { reach: 90 });
  await sleep(scale(1500));
  bubble.classList.add("is-out");
  await sleep(300);
  bubble.remove();
}

/** A small moment for an animal or an own flower set out: the tile and a word, and a sparkle. */
export async function celebrateBonus({
  moment,
  mine,
  at,
  scale = (ms) => ms,
}: {
  moment: BonusMoment;
  mine: boolean;
  at: Point;
  scale?: (ms: number) => number;
}): Promise<void> {
  const parent = host();
  const pop = document.createElement("div");
  pop.className = `bonus-pop${mine ? " is-mine" : ""}`;
  const spot = inside({ x: at.x, y: at.y }, { x: 80, y: 40 });
  pop.style.left = `${spot.x}px`;
  pop.style.top = `${spot.y}px`;
  const words = document.createElement("span");
  words.textContent = moment.words;
  pop.append(faceChip(moment.tile), words);
  parent.append(pop);
  burst(spot, mine ? 16 : 8, { chips: false, reach: mine ? 90 : 60 });
  await sleep(scale(mine ? 1300 : 1000));
  pop.classList.add("is-out");
  await sleep(280);
  pop.remove();
}
