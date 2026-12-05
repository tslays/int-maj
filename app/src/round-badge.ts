/**
 * The round badge (#122): with the centre pile the middle console is put
 * away, and the table carries no labels of its own. What the player needs at
 * a glance goes in one small badge under the menu, each figure under its own
 * caption: the round (the prevailing wind), the hand, the player's own seat
 * wind (coral when the player deals: the dealer is always East; with a fish
 * once the player has shown one, C p. 55) and the tiles left in the wall.
 * It stays no wider than the menu buttons, off the table. A bot's fish lies
 * in its claims lane instead (board.js `reconcileMelds`).
 */

import { goulashRow } from "./goulash-bar.ts";
import { $, $maybe } from "./shared.ts";
import type { ConsoleInfo } from "./stage.ts";
import { drawTenbou } from "./tenbou-dom.ts";
import type { TenbouLook } from "./tenbou.ts";

const WIND_WORD: Readonly<Record<string, string>> = { E: "East", S: "South", W: "West", N: "North" };
export const FISH =
  '<svg class="seat-fish" viewBox="-36 -22 80 44" aria-label="fishing"><path d="M14,0 L36,-17 Q30,0 36,17Z" fill="#ff9a3c" stroke="#7a3a06" stroke-width="3" stroke-linejoin="round"/>' +
  '<ellipse cx="-6" cy="0" rx="26" ry="16" fill="#ff9a3c" stroke="#7a3a06" stroke-width="3"/><circle cx="-20" cy="-4" r="3.6" fill="#1b2326"/></svg>';

/** One captioned figure. */
function cell(caption: string, value: string, extra = ""): string {
  return `<span class="badge-cell${extra}"><small>${caption}</small><b>${value}</b></span>`;
}

/**
 * Show the badge for `info` (the console's: `round`, `hand`, `wall`, and
 * `goulash`, `goulashBarred`, and `seats` with `rel`, `wind`, `dealer`, `fishing`; rel 0 is the player).
 */
export function showRoundBadge(info: ConsoleInfo): void {
  const badge = $("#wall-badge");
  const you = info.seats.find((seat) => seat.rel === 0);
  const html =
    cell("Round", WIND_WORD[info.round] ?? info.round) +
    cell("Hand", String(info.hand)) +
    (you
      ? cell("You", (WIND_WORD[you.wind] ?? you.wind) + (you.fishing ? FISH : ""), you.dealer ? " dealer" : "")
      : "") +
    cell("Wall", String(info.wall)) +
    (info.goulash ? goulashRow(info.goulashBarred === true) : "");
  badge.classList.remove("riichi-tally");
  delete badge.dataset.html;
  if (badge.innerHTML !== html) badge.innerHTML = html;
  badge.hidden = false;
}

/** Rows: the console shows all this again, so the badge goes. */
export function hideRoundBadge(): void {
  const badge = $maybe("#wall-badge");
  if (badge) badge.hidden = true;
}

/** The size of the counters' sticks in the Riichi tally, in pixels: large enough to read their dots on a phone. */
const TALLY_STICK = { length: 38, width: 14 } as const;

/**
 * Riichi's tally under the menu: the round, then the honba (a 100 stick) and
 * the riichi sticks on the table (a 1,000 stick), each a stick and a large
 * number. The console says the same in the middle of the table, but small:
 * this is the figure a phone reads. A count of none is dimmed, not removed.
 */
export function showRiichiTally(info: ConsoleInfo): void {
  const counters = info.counters;
  if (counters === undefined) return;
  const badge = $("#wall-badge");
  const html =
    `<span class="tally-round">${WIND_WORD[info.round] ?? info.round} ${info.hand}</span>` +
    tallyRow(100, counters.honba, "honba") +
    tallyRow(1000, counters.deposits, "riichi");
  if (badge.dataset.html !== `${html}|${counters.look}`) {
    badge.innerHTML = html;
    badge.dataset.html = `${html}|${counters.look}`;
    badge.querySelectorAll<HTMLElement>(".badge-stick").forEach((stick) => paintStick(stick, counters.look));
  }
  badge.classList.add("riichi-tally");
  badge.hidden = false;
}

function tallyRow(value: number, count: number, word: string): string {
  return `<span class="tally-row${count > 0 ? "" : " none"}"><i class="badge-stick" data-value="${value}"></i><b>${count}</b><small>${word}</small></span>`;
}

function paintStick(stick: HTMLElement, look: TenbouLook): void {
  stick.style.width = `${TALLY_STICK.length}px`;
  stick.style.height = `${TALLY_STICK.width}px`;
  drawTenbou(stick, Number(stick.dataset.value), look, TALLY_STICK.length, TALLY_STICK.width);
}
