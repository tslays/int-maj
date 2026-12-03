# Analytics

Two Cloudflare features show how many people play, how long, how often and
from where. Neither uses a cookie, an id that is kept on the device, or a
consent banner.

| | Cloudflare Web Analytics | Play statistics (Workers Analytics Engine) |
|---|---|---|
| Counts | page visits, countries, referrers, browsers, devices | visits, games started and finished, hands, who won them, time on screen, countries, phone or computer, opened from the home screen |
| Where to look | Cloudflare dashboard, Analytics & Logs, Web Analytics | `/stats` on either site (for example https://int-dev.mah-jong.workers.dev/stats) |
| Code | the beacon tag the Worker writes into the page (`src/worker/short-name.ts`, `withAnalytics`) | `app/src/stats.ts` sends, `src/worker/play-stats.ts` writes, `src/worker/stats-view.ts` and `stats-page.ts` read |
| Switch | the var `WEB_ANALYTICS_TOKEN` per site in `wrangler.jsonc` (empty: off) | the `PLAY_STATS` dataset binding in `wrangler.jsonc` |

## What the game sends

Only on a site whose Worker keeps the statistics (it writes
`<meta name="int-maj-stats" content="on">` into the page); never in the
offline preview, the tests or a review board (`?state=`, `?course=`). Each event is a
small same-origin `POST /api/event`:

- `visit`: the page was opened.
- `game`: a new game started, against the bots or at an online room.
- `hand`: a hand ended: who won it (`you`, `other`, `drawn`) and how long it took.
- `finish`: a game's last hand: its number of hands and its length (0 when the
  game was started on an earlier visit, which the stats leave out).
- `time`: sent each time the game leaves the screen: the seconds on screen
  since the last one, with the hands and games played in them.
- `course`: the course (`docs/LEARNING.md`): a lesson started (`start`),
  finished (`finish`) or left before its end (`stop`: where players drop
  off), and a whole course done (`complete`: the beginner course, or the
  advanced one, told apart by the lesson's id), each with the lesson's id
  and the style. The advanced lessons have ids of their own, and so does
  what's different (`from-western`: started, finished or left, never
  `complete`). A lesson's hand is not counted as a `hand`.

Every event also carries a random visit id made in memory when the page opens
(gone when it closes; never stored), touch or mouse, whether the game was
opened from the home screen, and the build label; `game`, `hand` and `finish`
also carry the game's style (`western`). The Worker adds the site's
name and Cloudflare's country and region for the request; it never writes an
IP address. Events sent while offline are lost, not queued.

"How often" is read per visit, not per person: visits per day, how long a
visit lasts, hands per visit. Telling returning players apart would need an id
on the device, which is deliberately not done.

The dataset's columns are listed in `src/worker/play-stats.ts`. Analytics
Engine keeps three months and samples at high volume; the stats multiply by
`_sample_interval`, so the figures stay estimates of the true counts.

## Setting it up (owner, once)

1. **Analytics Engine.** Cloudflare dashboard, *Storage & databases*,
   *Analytics Engine*: *Set up* (enable it for the account). Do this before
   the change that binds `PLAY_STATS` deploys, or the deploy fails.
2. **A token to read it.** *My Profile*, *API Tokens*, *Create Token*,
   *Custom token*: permission *Account*, *Account Analytics*, *Read*, on this
   account. Save it as the repository secret `STATS_API_TOKEN` (GitHub,
   *Settings*, *Secrets and variables*, *Actions*). Every deploy hands it to
   its Worker, like the report tokens.
   Add one more secret, `STATS_VIEW_TOKEN`: a long password of your own
   choosing, which opens the `/stats` page.
3. **Web Analytics.** *Analytics & Logs*, *Web Analytics*, *Add a site*:
   the hostname `int.mah-jong.workers.dev`, with the manual JavaScript
   snippet. The snippet holds `"token": "<32 hex characters>"`; put that
   token in `WEB_ANALYTICS_TOKEN` in the top-level `vars` of `wrangler.jsonc`.
   Again for `int-dev.mah-jong.workers.dev`, into `env.dev.vars`. The token is
   public (it is in every page), so it lives in the repository.

The `/stats` page asks once for the stats password, the repository secret
`STATS_VIEW_TOKEN` (any long string the owner picks), and keeps it in that
browser only. The route also opens with the maintainer token
`REPORT_PHOTO_TOKEN`. Either site's page
can show either site's figures: both write to the one dataset
`int_maj_play`, and each event names its site (`int-maj` for testers,
`int-dev`).

A session reads the same figures as JSON from
`https://int-dev.mah-jong.workers.dev/api/stats?site=int-maj&days=30`
(`days` is 1, 7, 30 or 90): its environment's network secret for that host is
the maintainer token, as for report photos.

Players already on an installed copy get the beacon with the next build they
receive: the offline cache keeps the page it was installed with.
