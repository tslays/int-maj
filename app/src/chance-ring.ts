/**
 * The chance of completing a hand as a small ring (and, with the band's name,
 * a badge): the one mark the closest-hands panel, the hand sheet, the index
 * and the Singapore panel (`hints-singapore.ts`) all draw. A leaf module, so
 * each of them can import it without importing the others.
 */

import { chanceBand } from "./chance.ts";

/**
 * The chance as a ring that fills clockwise from the top, in its band's
 * colour. The band's name is always written beside it, so colour is never
 * the only sign.
 */
export function chanceRing(chance: number): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", "chance-ring");
  svg.setAttribute("aria-hidden", "true");
  const radius = 6;
  const around = 2 * Math.PI * radius;
  const track = document.createElementNS(ns, "circle");
  track.setAttribute("class", "chance-track");
  const fill = document.createElementNS(ns, "circle");
  fill.setAttribute("class", "chance-fill");
  for (const circle of [track, fill]) {
    circle.setAttribute("cx", "8");
    circle.setAttribute("cy", "8");
    circle.setAttribute("r", String(radius));
  }
  const share = Math.max(0, Math.min(1, chance));
  // Anything above nothing shows at least a sliver, so "under 1%" is not an empty ring (a remote hand's ring is almost empty).
  const shown = share === 0 ? 0 : Math.max(share, 0.02);
  fill.setAttribute("stroke-dasharray", `${(shown * around).toFixed(2)} ${around.toFixed(2)}`);
  svg.classList.add(`chance-${chanceBand(share).id}`);
  svg.append(track, fill);
  return svg;
}

/**
 * The ring and the band's name together (the hand's sheet, the index), with an arrow when the hand moved
 * up or down a band since your previous decision (`trend`: bands moved).
 */
export function chanceBadge(chance: number, trend = 0): HTMLSpanElement {
  const badge = chanceMark(chance, trend);
  const band = document.createElement("span");
  band.className = "chance-band";
  band.textContent = chanceBand(chance).name;
  badge.insertBefore(band, badge.querySelector(".chance-trend"));
  return badge;
}

/** The ring alone, with its arrow when the hand moved a band: the panel's row. */
export function chanceMark(chance: number, trend = 0): HTMLSpanElement {
  const mark = document.createElement("span");
  mark.className = "chance";
  mark.append(chanceRing(chance));
  if (trend !== 0) {
    const arrow = document.createElement("span");
    arrow.className = trend > 0 ? "chance-trend chance-up" : "chance-trend chance-down";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = trend > 0 ? "\u25b2" : "\u25bc";
    mark.append(arrow);
  }
  return mark;
}
