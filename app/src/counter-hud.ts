/**
 * Riichi's two counters, the honba and the riichi sticks on the table, drawn
 * as the screen's own small plate beside the menu (not on the console, where
 * they were too small to read on a landscape phone): a point stick and
 * "x N" each, as the real tenbou are used for them. Always the white classic
 * sticks whatever look the table pays with (the coloured set's dark blue could
 * not be read): the 100 stick with its black dots for the honba, the 1,000
 * stick with its red dot for the riichi sticks. A count of none is dimmed, so
 * the plate does not jump when the first honba comes. Never a title: no
 * browser tooltip (the plate reads out through its label).
 */

import { drawTenbou } from "./tenbou-dom.ts";

/** The stick's size on screen, in CSS pixels: long enough for its dots to be told apart. */
const STICK = { length: 26, width: 11 } as const;

export interface CounterFacts {
  readonly honba: number;
  readonly deposits: number;
}

/** What the plate says for a screen reader. Pure, so Node tests can load it. */
export function counterLabel(facts: CounterFacts): string {
  const sticks = (count: number) => `${count} ${count === 1 ? "stick" : "sticks"}`;
  return `Honba ${facts.honba}, riichi ${sticks(facts.deposits)} on the table`;
}

/** One counter: a stick and "x N". */
function chip(value: number, count: number, kind: string): HTMLElement {
  const node = document.createElement("span");
  node.className = `counter counter-${kind}${count === 0 ? " is-none" : ""}`;
  const stick = document.createElement("span");
  stick.className = "counter-stick stick-chip";
  stick.style.width = `${STICK.length}px`;
  stick.style.height = `${STICK.width}px`;
  drawTenbou(stick, value, "classic", STICK.length, STICK.width);
  const number = document.createElement("b");
  number.className = "counter-count";
  number.textContent = `×${count}`;
  node.append(stick, number);
  return node;
}

/** Show the counters (`null`: no Riichi table, so the plate is hidden). */
export function showCounters(facts: CounterFacts | null): void {
  const plate = document.getElementById("riichi-counters");
  if (plate === null) return;
  if (facts === null) {
    plate.hidden = true;
    return;
  }
  const key = `${facts.honba}:${facts.deposits}`;
  if (plate.dataset.key !== key || plate.hidden) {
    plate.dataset.key = key;
    plate.replaceChildren(chip(100, facts.honba, "honba"), chip(1000, facts.deposits, "deposits"));
    plate.setAttribute("aria-label", counterLabel(facts));
  }
  plate.hidden = false;
}
