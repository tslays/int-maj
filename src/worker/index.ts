/**
 * The Cloudflare Worker in front of the static app. It answers `POST /api/report`
 * and, behind a secret token, `GET /api/report-photo/<key>`; the page and manifest get the site's
 * home-screen name written in (`short-name.ts`); `/api/room/*` goes to the online rooms
 * (`room-route.ts`); `POST /api/event` takes the app's anonymous play events (`play-stats.ts`),
 * and `/stats` with `/api/stats` shows them to the owner (`stats-view.ts`); every other request is a file of the built app. A game against the bots
 * still runs entirely in the browser. On a schedule (`triggers` in wrangler.jsonc) it files the
 * reports GitHub could not take when they were sent (`fileQueuedReports`).
 */

import { EVENT_ROUTE, handleEvent, type PlayStatsEnv } from "./play-stats.ts";
import { PHOTO_ROUTE, handlePhotoRead, type PhotoReadEnv } from "./photo-read.ts";
import { fileQueuedReports, handleReport, type ReportEnv } from "./report.ts";
import { ROOM_ROUTE, handleRoom, type RoomRouteEnv } from "./room-route.ts";
import { SHORT_NAME_ROUTES, handleShortName, type ShortNameEnv } from "./short-name.ts";
import { STATS_API_ROUTE, STATS_PAGE_ROUTE, handleStats, type StatsViewEnv } from "./stats-view.ts";

interface Env
  extends ReportEnv,
    Omit<PhotoReadEnv, "REPORT_PHOTOS">,
    Omit<ShortNameEnv, "PLAY_STATS">,
    RoomRouteEnv,
    PlayStatsEnv,
    StatsViewEnv {
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === "/api/report") return handleReport(request, env);
    if (path === EVENT_ROUTE) return handleEvent(request, env);
    if (path === STATS_API_ROUTE || path === STATS_PAGE_ROUTE) return handleStats(request, env);
    if (path.startsWith(ROOM_ROUTE)) return handleRoom(request, env);
    if (path.startsWith(PHOTO_ROUTE)) return handlePhotoRead(request, env);
    if (SHORT_NAME_ROUTES.includes(path)) return handleShortName(request, env);
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event: unknown, env: Env, context: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
    context.waitUntil(
      fileQueuedReports(env).then(({ filed, left }) => {
        if (filed > 0 || left > 0) console.log(`queued reports: ${filed} filed, ${left} left`);
      }),
    );
  },
};
