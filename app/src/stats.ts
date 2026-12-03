/**
 * Anonymous play statistics: how many people open the game, how long they
 * play and how many games and hands, sent to the site's Worker
 * (`POST /api/event`, `src/worker/play-stats.ts`).
 *
 * Nothing identifies a player and nothing is kept on the device: no cookie,
 * no storage. The only id is a random one made in memory when the page opens,
 * so one visit's events belong together; it is gone when the page closes.
 * Time counts only while the game is on screen.
 *
 * Only a site that keeps the statistics turns this on, by the
 * `<meta name="int-maj-stats">` tag its Worker writes into the page; the
 * offline preview, the tests and the review boards send nothing.
 */

import { BUILD_LABEL } from "./build-info.ts";

function enabled(): boolean {
  if (typeof document === "undefined") return false;
  if (document.querySelector('meta[name="int-maj-stats"][content="on"]') === null) return false;
  const query = new URLSearchParams(window.location.search);
  return !query.has("state") && !query.has("course");
}

const on = enabled();

function randomVisit(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const visit = on ? randomVisit() : "";

/** Seconds on screen since the page opened: the clock every duration is read from. */
let activeMs = 0;
let visibleSince: number | null = on && document.visibilityState === "visible" ? performance.now() : null;
function activeSeconds(): number {
  const running = visibleSince === null ? 0 : performance.now() - visibleSince;
  return (activeMs + running) / 1000;
}

/** What has not been reported yet, sent with the next `time` event. */
let reportedSeconds = 0;
let handsSince = 0;
let gamesSince = 0;
/** When this visit's game and hand started, on the active clock; null when the game was resumed. */
let gameStartedAt: number | null = null;
let handStartedAt = 0;

function send(event: string, fields: Record<string, unknown> = {}): void {
  if (!on) return;
  const body = JSON.stringify({
    event,
    visit,
    device: matchMedia("(pointer: coarse)").matches ? "touch" : "mouse",
    installed:
      matchMedia("(display-mode: standalone)").matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true ? "yes" : "no",
    build: BUILD_LABEL,
    ...fields,
  });
  try {
    fetch("api/event", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Statistics never get in the way of the game.
  }
}

/** The time on screen since the last report, with the hands and games in it. */
function flushTime() {
  const now = activeSeconds();
  const seconds = Math.round(now - reportedSeconds);
  if (seconds <= 0 && handsSince === 0 && gamesSince === 0) return;
  reportedSeconds = now;
  send("time", { seconds: Math.max(seconds, 0), hands: handsSince, games: gamesSince });
  handsSince = 0;
  gamesSince = 0;
}

function hidden() {
  if (visibleSince !== null) {
    activeMs += performance.now() - visibleSince;
    visibleSince = null;
  }
  flushTime();
}

/** The page was opened. Call once, at boot. */
export function statsVisit() {
  if (!on) return;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") visibleSince ??= performance.now();
    else hidden();
  });
  window.addEventListener("pagehide", hidden);
  send("visit");
}

/** A new game started: against the bots, or at an online room. */
export function statsGame(mode: string, style = ""): void {
  if (!on) return;
  gamesSince += 1;
  gameStartedAt = activeSeconds();
  handStartedAt = gameStartedAt;
  send("game", { mode, style });
}

/**
 * A hand ended. `result` is "you", "other" or "drawn"; `gameOver` when it was
 * the game's last hand, with `hands` the game's number of hands.
 */
export function statsHand({
  mode,
  style = "",
  result,
  gameOver = false,
  hands = 0,
}: {
  mode: string;
  /** The game's style (`payload.style`). */
  style?: string;
  result: string;
  gameOver?: boolean;
  hands?: number;
}): void {
  if (!on) return;
  const now = activeSeconds();
  handsSince += 1;
  send("hand", { mode, style, result, seconds: Math.round(now - handStartedAt) });
  handStartedAt = now;
  if (gameOver) {
    // A game resumed from an earlier visit has no known length: 0, which the stats leave out.
    send("finish", { mode, style, hands, seconds: gameStartedAt === null ? 0 : Math.round(now - gameStartedAt) });
    gameStartedAt = null;
  }
}

/**
 * The course: a lesson started (`start`), finished (`finish`) or left before
 * its end (`stop`, the drop-off), and the whole beginner course done
 * (`complete`). `lesson` is the lesson's id (`COURSE_LESSONS`).
 */
export function statsCourse(step: "start" | "finish" | "stop" | "complete", lesson: string, style: string): void {
  if (!on) return;
  send("course", { step, lesson, style });
}
