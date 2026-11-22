/**
 * The name a phone gives the app when it is added to the home screen. Every
 * site runs the same static build, so the Worker writes the site's own name
 * (`APP_SHORT_NAME`, set per environment in wrangler.jsonc) into the two places
 * a phone reads it: the page's `apple-mobile-web-app-title` (iOS Safari) and the
 * manifest's `short_name` (Android and desktop Chromium). The page also gets the
 * site's analytics switched on here (`withAnalytics`).
 */

/** The paths whose content carries the name. Only these go through the Worker. */
export const SHORT_NAME_ROUTES: readonly string[] = ["/", "/index.html", "/manifest.webmanifest"];

export interface ShortNameEnv {
  /** The site's name, e.g. `int-maj`. Unset: the build's own name is served. */
  readonly APP_SHORT_NAME?: string;
  /**
   * The site's Cloudflare Web Analytics token (public: it is in every page).
   * Set: the page loads Cloudflare's beacon, which counts visits without cookies.
   */
  readonly WEB_ANALYTICS_TOKEN?: string;
  /** Workers Analytics Engine (`play-stats.ts`). Bound: the page is told to send play events. */
  readonly PLAY_STATS?: unknown;
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

const APPLE_TITLE = /(<meta name="apple-mobile-web-app-title" content=")[^"]*(")/;

function escapeAttribute(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The page or manifest with the site's name in it; unchanged when it has no such field. */
export function withShortName(path: string, body: string, name: string): string {
  if (path === "/manifest.webmanifest") {
    const manifest = JSON.parse(body) as Record<string, unknown>;
    manifest.short_name = name;
    return `${JSON.stringify(manifest, null, 2)}\n`;
  }
  return body.replace(APPLE_TITLE, (_, open: string, close: string) => `${open}${escapeAttribute(name)}${close}`);
}

const WEB_ANALYTICS_TOKEN = /^[0-9a-f]{32}$/;

/**
 * The page with this site's analytics switched on: Cloudflare's Web Analytics
 * beacon when the site has a token, and the `int-maj-stats` tag that lets
 * `app/src/stats.ts` send play events when the site keeps them. Both go just
 * before `</head>`; a page without one is left alone.
 */
export function withAnalytics(body: string, options: { beaconToken?: string; playStats: boolean }): string {
  const tags: string[] = [];
  if (options.playStats) tags.push('<meta name="int-maj-stats" content="on" />');
  if (options.beaconToken !== undefined && WEB_ANALYTICS_TOKEN.test(options.beaconToken)) {
    tags.push(
      `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${options.beaconToken}"}'></script>`,
    );
  }
  if (tags.length === 0 || !body.includes("</head>")) return body;
  return body.replace("</head>", `${tags.map((tag) => `    ${tag}\n`).join("")}  </head>`);
}

/** A GET for a name route: the built file, with this site's name written in. */
export async function handleShortName(request: Request, env: ShortNameEnv): Promise<Response> {
  const response = await env.ASSETS.fetch(request);
  const name = env.APP_SHORT_NAME;
  const path = new URL(request.url).pathname;
  const page = path !== "/manifest.webmanifest";
  const analytics = page && (env.PLAY_STATS !== undefined || env.WEB_ANALYTICS_TOKEN !== undefined);
  if (request.method !== "GET" || (!name && !analytics) || !response.ok) return response;
  let body = await response.text();
  if (name) body = withShortName(path, body, name);
  if (page) body = withAnalytics(body, { beaconToken: env.WEB_ANALYTICS_TOKEN, playStats: env.PLAY_STATS !== undefined });
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(body, { status: response.status, headers });
}
