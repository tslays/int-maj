/**
 * Runs the dora shine (Riichi): tells the tile faces which kinds are dora, and keeps the shine's clock going. The table
 * is drawn only when something changes, so the loop asks for a frame only while a sweep is under way (about half of
 * every two seconds) and sleeps the rest of the time, and while the page is hidden. Reduced motion keeps only the
 * faint warm tint on the tiles, with no sweep.
 */

import { SHINE_PERIOD, SHINE_SWEEP, setShine, setShineStill, shineClock, shining } from "./tiles.ts";
import { requestRender } from "./stage.ts";
import { doraShine } from "./dora-shine.ts";

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };

let kinds: readonly string[] = [];
let running = false;

function tick(now: number): void {
  if (!shining() || document.hidden) {
    running = false;
    return;
  }
  const seconds = now / 1000;
  shineClock.value = seconds;
  const cycle = (seconds / SHINE_PERIOD) % 1;
  // Draw through the sweep (and a frame past it, so the band is gone from the last picture).
  if (cycle <= SHINE_SWEEP + 0.03) requestRender();
  requestAnimationFrame(tick);
}

function start(): void {
  if (running || !shining() || reducedMotion.matches) return;
  running = true;
  requestAnimationFrame(tick);
}

/** Apply what is dora now (plain tile keys; none outside Riichi) and the setting; draws the table again. */
function apply(): void {
  setShineStill(reducedMotion.matches);
  setShine(kinds, doraShine.on);
  start();
  requestRender();
}

/** The table's dora changed (a new hand or a kan dora turned): these plain keys shine. */
export function showDoraShine(next: readonly string[]): void {
  if (next.length === kinds.length && next.every((key, at) => key === kinds[at])) return;
  kinds = next;
  apply();
}

doraShine.onChange(apply);
document.addEventListener("visibilitychange", start);
