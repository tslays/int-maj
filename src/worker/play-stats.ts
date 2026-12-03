/**
 * `POST /api/event`: the app's anonymous play statistics land here and are
 * written to Workers Analytics Engine (the `PLAY_STATS` dataset).
 *
 * Nothing identifies a player. There is no cookie and nothing kept on the
 * device: the only id is a random one the page makes in memory each time it
 * opens (`visit`), so the events of one visit can be told apart and it is
 * gone when the page closes. No IP address is written; the country and
 * region come from Cloudflare's own lookup of the request.
 *
 * The endpoint is public, so it only takes what the app sends: a small
 * same-origin JSON post with one known event and values from short lists.
 * Anything else is dropped with a 400; a site without the dataset answers 204
 * and keeps nothing.
 *
 * The data point's columns (query them by position, `docs/ANALYTICS.md`):
 *   index1   visit       the visit's random id (the sampling key)
 *   blob1    event       visit | game | hand | finish | time | course
 *   blob2    site        APP_SHORT_NAME (int, int-dev)
 *   blob3    country     two letters, from Cloudflare
 *   blob4    region      from Cloudflare
 *   blob5    device      touch | mouse
 *   blob6    installed   yes | no (opened from the home screen)
 *   blob7    mode        bots | online (game, hand, finish)
 *   blob8    result      you | other | drawn (hand: who won it)
 *   blob9    build       the app's version label
 *   blob10   style       western (game, hand, finish, course; empty when not sent)
 *   blob11   step        start | finish | stop | complete (course: a lesson
 *                        started, finished, left before its end, a course done, beginner or advanced)
 *   blob12   lesson      the lesson's id (course), from `COURSE_LESSONS` or `ADVANCED_LESSONS`
 *   double1  seconds     time on screen (hand, finish: 0 when not known, time)
 *   double2  hands       hands played (finish, time)
 *   double3  games       games started (time)
 */

/** Workers Analytics Engine, bound as `PLAY_STATS`. */
import { STYLES, type StyleId } from "../core/kernel/style.ts";

export interface PlayStatsDataset {
  writeDataPoint(point: { indexes: string[]; blobs: string[]; doubles: number[] }): void;
}

export interface PlayStatsEnv {
  readonly PLAY_STATS?: PlayStatsDataset;
  readonly APP_SHORT_NAME?: string;
  /** Cloudflare's rate limiter, where it is bound. */
  readonly EVENT_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

export const EVENT_ROUTE = "/api/event";

const EVENTS = ["visit", "game", "hand", "finish", "time", "course"] as const;
const COURSE_STEPS = ["start", "finish", "stop", "complete"] as const;
/** A lesson id (`app/src/topics.ts`, `COURSE_LESSONS`): a short lowercase word or two. */
const LESSON = /^[a-z][a-z-]{0,23}$/;
export type PlayEvent = (typeof EVENTS)[number];

/** A post is a few hundred characters; anything far bigger is not from the app. */
const MAX_BODY = 1000;
const VISIT = /^[0-9a-f]{16}$/;
const BUILD = /^[0-9A-Za-z.+\- ·]{1,40}$/;
/** A day; longer is not one stretch of play. */
const MAX_SECONDS = 86_400;
const MAX_COUNT = 1000;

export interface CleanEvent {
  event: PlayEvent;
  visit: string;
  device: "touch" | "mouse" | "";
  installed: "yes" | "no" | "";
  mode: "bots" | "online" | "";
  result: "you" | "other" | "drawn" | "";
  build: string;
  style: StyleId | "";
  step: (typeof COURSE_STEPS)[number] | "";
  lesson: string;
  seconds: number;
  hands: number;
  games: number;
}

function pick<T extends string>(value: unknown, allowed: readonly T[]): T | "" {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : "";
}

function count(value: unknown, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.round(value), max);
}

/** The event the app sent, cleaned to the known values, or null when it is not one. */
export function cleanEvent(body: unknown): CleanEvent | null {
  if (typeof body !== "object" || body === null) return null;
  const raw = body as Record<string, unknown>;
  const event = pick(raw.event, EVENTS);
  if (event === "") return null;
  if (typeof raw.visit !== "string" || !VISIT.test(raw.visit)) return null;
  return {
    event,
    visit: raw.visit,
    device: pick(raw.device, ["touch", "mouse"] as const),
    installed: pick(raw.installed, ["yes", "no"] as const),
    mode: pick(raw.mode, ["bots", "online"] as const),
    result: pick(raw.result, ["you", "other", "drawn"] as const),
    build: typeof raw.build === "string" && BUILD.test(raw.build) ? raw.build : "",
    style: pick(raw.style, STYLES),
    step: event === "course" ? pick(raw.step, COURSE_STEPS) : "",
    lesson: event === "course" && typeof raw.lesson === "string" && LESSON.test(raw.lesson) ? raw.lesson : "",
    seconds: count(raw.seconds, MAX_SECONDS),
    hands: count(raw.hands, MAX_COUNT),
    games: count(raw.games, MAX_COUNT),
  };
}

interface Located {
  readonly cf?: { country?: unknown; region?: unknown };
}

function place(request: Request, key: "country" | "region"): string {
  const value = (request as Request & Located).cf?.[key];
  return typeof value === "string" ? value.slice(0, 60) : "";
}

const NO_CONTENT = (): Response => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
const BAD = (status: number, error: string): Response =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export async function handleEvent(request: Request, env: PlayStatsEnv): Promise<Response> {
  if (request.method !== "POST") return BAD(405, "POST only");
  const origin = request.headers.get("origin");
  if (origin === null || origin !== new URL(request.url).origin) return BAD(403, "not from the app");
  if (env.PLAY_STATS === undefined) return NO_CONTENT();
  const address = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (env.EVENT_LIMIT !== undefined && !(await env.EVENT_LIMIT.limit({ key: address })).success) return NO_CONTENT();

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return BAD(413, "too large");
    body = JSON.parse(raw);
  } catch {
    return BAD(400, "not JSON");
  }
  const clean = cleanEvent(body);
  if (clean === null) return BAD(400, "not an event");
  try {
    env.PLAY_STATS.writeDataPoint({
      indexes: [clean.visit],
      blobs: [
        clean.event,
        env.APP_SHORT_NAME ?? "",
        place(request, "country"),
        place(request, "region"),
        clean.device,
        clean.installed,
        clean.mode,
        clean.result,
        clean.build,
        clean.style,
        clean.step,
        clean.lesson,
      ],
      doubles: [clean.seconds, clean.hands, clean.games],
    });
  } catch (error) {
    console.error(`a play event could not be written: ${String(error)}`);
  }
  return NO_CONTENT();
}
