/**
 * Riichi's two counters on the console, drawn the way a phone can read them:
 * a point stick and a number each, the honba (a 100 stick) and the riichi
 * sticks on the table (a 1,000 stick). Always there, so the console does not
 * jump when the first honba comes: a count of none is dimmed. The sticks are
 * the real marks of `tenbou.ts` in the player's chosen look, standing upright
 * so the pair fits the middle of the console.
 */

import { BODY_COLOUR, DOT_COLOUR, tenbouBody, tenbouDots, type TenbouLook } from "./tenbou.ts";

const hex = (colour: number): string => `#${colour.toString(16).padStart(6, "0")}`;

/** The icon's size on the console canvas, and how much larger than life its dots are drawn (small on screen). */
export const COUNTER = { width: 26, length: 78, number: 66, gap: 12, between: 34 } as const;
const DOT_BOOST = 1.4;

/** One upright stick centred on (x, y). */
function drawStick(context: CanvasRenderingContext2D, x: number, y: number, value: number, look: TenbouLook): void {
  const { width, length } = COUNTER;
  context.fillStyle = hex(BODY_COLOUR[tenbouBody(value, look)]);
  context.beginPath();
  context.roundRect(x - width / 2, y - length / 2, width, length, width * 0.3);
  context.fill();
  context.strokeStyle = "rgba(0, 0, 0, 0.35)";
  context.lineWidth = 2;
  context.stroke();
  for (const dot of tenbouDots(value, look, length / width)) {
    context.fillStyle = hex(DOT_COLOUR[dot.tone]);
    context.beginPath();
    context.arc(x + dot.v * width, y + dot.u * width, dot.r * width * DOT_BOOST, 0, Math.PI * 2);
    context.fill();
  }
}

/** The honba and the riichi sticks, side by side, centred on (x, y). */
export function drawCounters(context: CanvasRenderingContext2D, x: number, y: number, counts: { honba: number; deposits: number }, look: TenbouLook): void {
  const { width, number, gap, between } = COUNTER;
  context.save();
  context.font = `800 ${number}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  const chips = [
    { value: 100, count: counts.honba },
    { value: 1000, count: counts.deposits },
  ].map((chip) => ({ ...chip, text: String(chip.count), wide: width + gap + context.measureText(String(chip.count)).width }));
  const total = chips.reduce((sum, chip) => sum + chip.wide, 0) + between;
  let left = x - total / 2;
  for (const chip of chips) {
    context.globalAlpha = chip.count > 0 ? 1 : 0.38;
    drawStick(context, left + width / 2, y, chip.value, look);
    context.fillStyle = chip.value === 1000 ? "#f2d36b" : "#f4efe0";
    context.fillText(chip.text, left + width + gap, y + number * 0.36);
    left += chip.wide + between;
  }
  context.restore();
}
