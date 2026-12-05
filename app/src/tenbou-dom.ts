/**
 * A flat point stick (tenbou) made of page elements: the sticks thrown across
 * the result card and the small ones under each payment. Its body colour is a
 * class (`tenbou-ivory`, `-red`, ...), its marks are dots set from `tenbou.ts`,
 * so they match the 3D stick on the console exactly. Never a number.
 */

import { tenbouBody, tenbouDots, type TenbouLook } from "./tenbou.ts";

/** The smallest a dot is drawn, in pixels, so a small stick still shows its marks. */
const LEAST = 1.1;

/**
 * Make `element` the stick worth `value`: its class and its dots, for a stick
 * `length` by `width` pixels (the caller sizes the element).
 */
export function drawTenbou(element: HTMLElement, value: number, look: TenbouLook, length: number, width: number): void {
  element.classList.add("tenbou", `tenbou-${tenbouBody(value, look)}`);
  element.replaceChildren();
  for (const dot of tenbouDots(value, look, length / width)) {
    const mark = document.createElement("i");
    mark.className = `tenbou-dot dot-${dot.tone}`;
    const size = Math.max(LEAST * 2, dot.r * 2 * width);
    mark.style.width = `${size}px`;
    mark.style.height = `${size}px`;
    mark.style.left = `${length / 2 + dot.u * width - size / 2}px`;
    mark.style.top = `${width / 2 + dot.v * width - size / 2}px`;
    element.append(mark);
  }
}
