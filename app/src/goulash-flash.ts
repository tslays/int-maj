/**
 * The reminder as a Goulash is dealt with the half-limit bar on (C p. 55,
 * #393): "No half-limit hands" with the struck-out 500 mark, held a moment
 * over the table, then shrunk into the mark the console (or the round badge)
 * keeps for the whole hand. It never takes a touch, and it comes once a hand.
 */

import { barredIcon } from "./barred-mark.ts";

const reducedMotion = globalThis.window?.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };

let flashedFor: string | null = null;

/** The words of the reminder. Pure, so they are tested on their own. */
export const FLASH_WORDS = { title: "No half-limit hands", note: "500-point hands can't win in this Goulash" } as const;

/**
 * Show the reminder once for `key` (the game and hand). `target` says where
 * the mark lives on screen (null: just fade); `scale` follows the game's pace.
 */
export function flashGoulashBar(
  key: string,
  target: () => { x: number; y: number } | null,
  scale: (ms: number) => number = (ms) => ms,
): void {
  if (typeof document === "undefined" || flashedFor === key) return;
  flashedFor = key;
  document.querySelector(".goulash-flash")?.remove();
  const flash = document.createElement("div");
  flash.className = "goulash-flash";
  flash.setAttribute("role", "status");
  flash.innerHTML = barredIcon();
  const title = document.createElement("strong");
  title.textContent = FLASH_WORDS.title;
  const note = document.createElement("small");
  note.textContent = FLASH_WORDS.note;
  flash.append(title, note);
  document.body.append(flash);

  // Long enough to read at any pace; a faster pace only shortens it down to this floor.
  const hold = Math.max(1600, scale(2000));
  window.setTimeout(() => {
    const box = flash.getBoundingClientRect();
    const to = reducedMotion.matches ? null : target();
    const done = () => flash.remove();
    if (to === null || typeof flash.animate !== "function") {
      const fade = typeof flash.animate === "function" ? flash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }) : null;
      if (fade === null) done();
      else fade.onfinish = done;
      return;
    }
    // Fly the banner's centre onto the mark while it shrinks to the mark's size, then let it go.
    const dx = to.x - (box.left + box.width / 2);
    const dy = to.y - (box.top + box.height / 2);
    const shrink = Math.min(0.4, 60 / Math.max(box.width, 1));
    flash.style.animation = "none";
    const flight = flash.animate(
      [
        { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${shrink})`, opacity: 0.9, offset: 0.8 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${shrink * 0.8})`, opacity: 0 },
      ],
      { duration: 650, easing: "cubic-bezier(0.5, 0, 0.3, 1)", fill: "forwards" },
    );
    flight.onfinish = done;
  }, hold);
}
