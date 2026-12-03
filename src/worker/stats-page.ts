/**
 * The page at `/stats` (`stats-view.ts`): the owner's play statistics. It is
 * served by the Worker, not built into the app, so players never download it
 * and the offline cache never holds it. It carries no data: it asks for the
 * stats password, keeps it in this browser only, and reads `/api/stats`.
 */

export const STATS_PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Play stats</title>
<style>
  :root {
    --bg: #fcfcfb; --card: #ffffff; --ink: #1c1c1a; --ink-2: #55554f; --ink-3: #8a8a83;
    --line: #e6e5e0; --bar: #2a78d6; --bar-hover: #1c5fae; --focus: #2a78d6;
    color-scheme: light;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #121211; --card: #1a1a19; --ink: #ecebe6; --ink-2: #b4b3ac; --ink-3: #85847d;
      --line: #2e2e2b; --bar: #3987e5; --bar-hover: #66a3ee; --focus: #66a3ee; color-scheme: dark; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink);
    font: 15px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 980px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 15px; margin: 0 0 12px; color: var(--ink-2); font-weight: 600; }
  .sub { color: var(--ink-3); margin: 0 0 20px; font-size: 13px; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 20px; }
  select, button, input { font: inherit; color: var(--ink); background: var(--card); border: 1px solid var(--line);
    border-radius: 8px; padding: 6px 10px; }
  button { cursor: pointer; }
  button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
  .spacer { flex: 1; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin-bottom: 20px; }
  .tile, .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
  .tile .label { color: var(--ink-2); font-size: 13px; }
  .tile .value { font-size: 26px; font-weight: 650; font-variant-numeric: tabular-nums; margin-top: 2px; }
  .tile .note { color: var(--ink-3); font-size: 12px; }
  .grid { display: grid; grid-template-columns: 1fr; gap: 12px; }
  @media (min-width: 760px) { .grid.two { grid-template-columns: 1fr 1fr; } }
  .card { margin-bottom: 12px; overflow: hidden; }
  .chart { position: relative; }
  .chart svg { display: block; width: 100%; height: 200px; }
  .chart .axis { fill: var(--ink-3); font-size: 11px; }
  .chart .grid-line { stroke: var(--line); stroke-width: 1; }
  .chart rect.bar { fill: var(--bar); }
  .chart g.slot:hover rect.bar { fill: var(--bar-hover); }
  .chart rect.hit { fill: transparent; }
  .tip { position: absolute; pointer-events: none; background: var(--ink); color: var(--bg); font-size: 12px;
    padding: 6px 8px; border-radius: 6px; white-space: nowrap; transform: translate(-50%, -100%); display: none; }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; font-size: 14px; }
  th, td { text-align: right; padding: 6px 8px; border-bottom: 1px solid var(--line); }
  th:first-child, td:first-child { text-align: left; }
  th { color: var(--ink-2); font-weight: 600; font-size: 13px; }
  .scroll { max-height: 360px; overflow: auto; }
  .hbar { display: grid; grid-template-columns: 110px 1fr 60px; gap: 8px; align-items: center; margin: 6px 0; font-size: 14px; }
  .hbar .track { height: 12px; }
  .hbar .fill { height: 12px; background: var(--bar); border-radius: 0 4px 4px 0; min-width: 2px; }
  .hbar .n { text-align: right; font-variant-numeric: tabular-nums; color: var(--ink-2); }
  .login { max-width: 420px; }
  .login input { width: 100%; margin: 8px 0 12px; }
  .error { color: #d03b3b; }
  .muted { color: var(--ink-3); }
  details summary { cursor: pointer; color: var(--ink-2); font-size: 13px; margin-top: 8px; }
</style>
</head>
<body>
<main>
  <h1>Play stats</h1>
  <p class="sub">Anonymous: no cookies, no player ids, nothing kept on players' phones. One visit = the game opened once. Times count only while the game is on screen.</p>

  <section class="card login" id="login" hidden>
    <h2>Stats password</h2>
    <p class="muted">The repository secret <code>STATS_VIEW_TOKEN</code>. It is kept in this browser only.</p>
    <form id="login-form">
      <input id="token" type="password" autocomplete="off" aria-label="Stats password" />
      <button type="submit">Open stats</button>
    </form>
  </section>

  <div id="view" hidden>
    <div class="controls">
      <label>Site <select id="site"><option value="int-maj">int (testers)</option><option value="int-dev">int-dev</option></select></label>
      <label>Range <select id="days"><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option></select></label>
      <span class="spacer"></span>
      <button id="forget" type="button">Forget password</button>
    </div>
    <p id="status" class="muted"></p>
    <div class="tiles" id="tiles"></div>
    <section class="card">
      <h2>Visits per day</h2>
      <div class="chart" id="chart-visits"></div>
      <details><summary>Show as a table</summary><div class="scroll"><table id="days-table"></table></div></details>
    </section>
    <section class="card">
      <h2>Minutes played per day</h2>
      <div class="chart" id="chart-minutes"></div>
    </section>
    <div class="grid two">
      <section class="card"><h2>How long a visit lasts</h2><div id="lengths"></div></section>
      <section class="card"><h2>Who won the hands</h2><div id="results"></div></section>
    </div>
    <div class="grid two">
      <section class="card"><h2>Where players are</h2><div class="scroll"><table id="countries"></table></div></section>
      <section class="card"><h2>Devices</h2><table id="devices"></table></section>
    </div>
    <section class="card"><h2>The course</h2><div class="scroll"><table id="course"></table></div></section>
  </div>
</main>
<script>
(function () {
  var KEY = "int-maj-stats-token";
  var store = null;
  try { store = window.localStorage; } catch (e) { store = null; }
  function getToken() { try { return store ? store.getItem(KEY) : null; } catch (e) { return null; } }
  function setToken(v) { try { if (store) { if (v) store.setItem(KEY, v); else store.removeItem(KEY); } } catch (e) {} }
  var memoryToken = getToken();
  var $ = function (id) { return document.getElementById(id); };
  var fmt = new Intl.NumberFormat();
  var names = (typeof Intl.DisplayNames === "function") ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    for (var k in (attrs || {})) node.setAttribute(k, attrs[k]);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function svg(tag, attrs) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  }
  function duration(seconds) {
    seconds = Math.round(seconds);
    if (seconds < 60) return seconds + " s";
    var minutes = Math.round(seconds / 60);
    if (minutes < 60) return minutes + " min";
    var hours = seconds / 3600;
    return (hours < 10 ? hours.toFixed(1) : fmt.format(Math.round(hours))) + " h";
  }
  function n(value) { return fmt.format(Math.round(value)); }
  function country(code) {
    if (!code || code === "unknown") return "Unknown";
    if (code === "T1") return "Tor";
    try { return (names && names.of(code)) || code; } catch (e) { return code; }
  }

  function showLogin(message) {
    $("view").hidden = true;
    $("login").hidden = false;
    var old = document.querySelector("#login .error");
    if (old) old.remove();
    if (message) $("login").appendChild(el("p", { class: "error" }, message));
    $("token").focus();
  }

  function tile(label, value, note) {
    var box = el("div", { class: "tile" });
    box.appendChild(el("div", { class: "label" }, label));
    box.appendChild(el("div", { class: "value" }, value));
    if (note) box.appendChild(el("div", { class: "note" }, note));
    return box;
  }

  /** A round step for four grid lines: 1, 2 or 5 times a power of ten. */
  function niceStep(value) {
    if (value <= 0) return 1;
    var power = Math.pow(10, Math.floor(Math.log10(value)));
    var options = [1, 2, 5, 10];
    for (var i = 0; i < options.length; i++) if (options[i] * power >= value) return Math.max(1, options[i] * power);
    return 10 * power;
  }

  /** One series of bars over the days: thin bars, rounded tops, a tooltip on hover. */
  function barChart(host, points, label, show) {
    host.textContent = "";
    if (points.length === 0) { host.appendChild(el("p", { class: "muted" }, "No data in this range yet.")); return; }
    // Drawn at the width it is shown at, so the labels keep their size on a phone.
    var W = Math.max(280, Math.round(host.clientWidth || 900)), H = 200, left = 40, right = 8, top = 10, bottom = 24;
    var max = 4 * niceStep(Math.max.apply(null, points.map(function (p) { return p.value; })) / 4);
    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": label });
    var plotW = W - left - right, plotH = H - top - bottom;
    for (var g = 0; g <= 4; g++) {
      var y = top + plotH - (plotH * g) / 4;
      root.appendChild(svg("line", { class: "grid-line", x1: left, x2: W - right, y1: y, y2: y }));
      var t = svg("text", { class: "axis", x: left - 6, y: y + 4, "text-anchor": "end" });
      t.textContent = show((max * g) / 4, true);
      root.appendChild(t);
    }
    var slot = plotW / points.length;
    var bw = Math.max(2, Math.min(24, slot - 2));
    var tip = el("div", { class: "tip" });
    var every = Math.ceil(points.length / Math.max(2, Math.floor(plotW / 70)));
    points.forEach(function (p, i) {
      var x = left + slot * i + (slot - bw) / 2;
      var h = (plotH * p.value) / max;
      var group = svg("g", { class: "slot" });
      var r = Math.min(4, bw / 2, h);
      var y0 = top + plotH;
      var path = "M" + x + "," + y0 + " V" + (y0 - h + r) + " Q" + x + "," + (y0 - h) + " " + (x + r) + "," + (y0 - h) +
        " H" + (x + bw - r) + " Q" + (x + bw) + "," + (y0 - h) + " " + (x + bw) + "," + (y0 - h + r) + " V" + y0 + " Z";
      if (h > 0) group.appendChild(svg("path", { d: path, class: "bar", fill: "var(--bar)" }));
      group.appendChild(svg("rect", { class: "hit", x: left + slot * i, y: top, width: slot, height: plotH }));
      group.addEventListener("pointerenter", function () {
        tip.textContent = p.day + ": " + show(p.value, false);
        var box = root.getBoundingClientRect();
        tip.style.left = ((left + slot * i + slot / 2) / W) * box.width + "px";
        tip.style.top = ((y0 - h) / H) * box.height - 6 + "px";
        tip.style.display = "block";
      });
      group.addEventListener("pointerleave", function () { tip.style.display = "none"; });
      root.appendChild(group);
      if (i % every === 0) {
        var lab = svg("text", { class: "axis", x: left + slot * i + slot / 2, y: H - 6, "text-anchor": "middle" });
        lab.textContent = p.day.slice(5);
        root.appendChild(lab);
      }
    });
    host.appendChild(root);
    host.appendChild(tip);
  }

  function hbars(host, rows, emptyText) {
    host.textContent = "";
    var total = rows.reduce(function (s, r) { return s + r.value; }, 0);
    if (total === 0) { host.appendChild(el("p", { class: "muted" }, emptyText)); return; }
    var max = Math.max.apply(null, rows.map(function (r) { return r.value; }));
    rows.forEach(function (r) {
      var row = el("div", { class: "hbar" });
      row.appendChild(el("span", {}, r.label));
      var track = el("div", { class: "track" });
      var fill = el("div", { class: "fill" });
      fill.style.width = (100 * r.value) / max + "%";
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el("span", { class: "n" }, Math.round((100 * r.value) / total) + "%"));
      host.appendChild(row);
    });
  }

  function table(host, head, rows) {
    host.textContent = "";
    var tr = el("tr");
    head.forEach(function (h) { tr.appendChild(el("th", {}, h)); });
    var thead = el("thead"); thead.appendChild(tr); host.appendChild(thead);
    var body = el("tbody");
    if (rows.length === 0) { var r0 = el("tr"); var c = el("td", { colspan: String(head.length), class: "muted" }, "No data in this range yet."); r0.appendChild(c); body.appendChild(r0); }
    rows.forEach(function (cells) { var r = el("tr"); cells.forEach(function (c) { r.appendChild(el("td", {}, c)); }); body.appendChild(r); });
    host.appendChild(body);
  }

  /** Every day of the range, with the days that had no visits as zero. */
  function fillDays(byDay, days) {
    var map = {};
    byDay.forEach(function (d) { map[d.day] = d; });
    var out = [];
    var count = Math.max(days, 1);
    var today = new Date();
    for (var i = count - 1; i >= 0; i--) {
      var d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
      var key = d.toISOString().slice(0, 10);
      out.push(map[key] || { day: key, visits: 0, games: 0, hands: 0, playSeconds: 0 });
    }
    return out;
  }

  var lastData = null;
  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (lastData) render(lastData); }, 150);
  });

  function render(data) {
    lastData = data;
    var t = data.totals;
    var tiles = $("tiles"); tiles.textContent = "";
    tiles.appendChild(tile("Visits", n(t.visits), "times the game was opened"));
    tiles.appendChild(tile("Time played", duration(t.playSeconds), "on screen, all visits"));
    tiles.appendChild(tile("Average visit", duration(t.averageVisitSeconds)));
    tiles.appendChild(tile("Games started", n(t.gamesStarted)));
    tiles.appendChild(tile("Games finished", n(t.gamesFinished), t.gamesFinished ? "avg " + duration(t.averageFinishedGameSeconds) + ", " + t.averageHandsPerFinishedGame.toFixed(1) + " hands" : ""));
    tiles.appendChild(tile("Hands played", n(t.hands), t.visits ? (t.hands / t.visits).toFixed(1) + " per visit" : ""));

    var days = fillDays(data.byDay, data.days);
    barChart($("chart-visits"), days.map(function (d) { return { day: d.day, value: d.visits }; }), "Visits per day",
      function (v, axis) { return axis ? n(v) : n(v) + " visits"; });
    barChart($("chart-minutes"), days.map(function (d) { return { day: d.day, value: d.playSeconds / 60 }; }), "Minutes played per day",
      function (v, axis) { return axis ? n(v) : n(v) + " min"; });
    table($("days-table"), ["Day (UTC)", "Visits", "Games", "Hands", "Played"],
      days.slice().reverse().map(function (d) { return [d.day, n(d.visits), n(d.games), n(d.hands), duration(d.playSeconds)]; }));

    hbars($("lengths"), data.visitLengths.map(function (b) { return { label: b.label, value: b.visits }; }), "No visits yet.");
    var res = { you: 0, other: 0, drawn: 0 };
    data.results.forEach(function (r) { if (r.result in res) res[r.result] += r.hands; });
    hbars($("results"), [
      { label: "by the player", value: res.you },
      { label: "by someone else", value: res.other },
      { label: "drawn", value: res.drawn },
    ], "No hands yet.");

    table($("countries"), ["Country", "Visits", "Games", "Played"],
      data.byCountry.map(function (c) { return [country(c.country), n(c.visits), n(c.games), duration(c.playSeconds)]; }));
    table($("course"), ["Style", "Lesson", "Started", "Finished", "Left before the end"],
      (data.course || []).map(function (c) { return [c.style || "?", c.lesson || "?", n(c.started), n(c.finished), n(c.stopped)]; }));
    table($("devices"), ["Device", "From home screen", "Visits"],
      data.devices.sort(function (a, b) { return b.visits - a.visits; }).map(function (d) {
        return [d.device === "touch" ? "Phone / tablet" : d.device === "mouse" ? "Computer" : "Unknown",
          d.installed === "yes" ? "yes" : d.installed === "no" ? "no" : "?", n(d.visits)];
      }));
  }

  function load() {
    if (!memoryToken) { showLogin(); return; }
    $("login").hidden = true;
    $("view").hidden = false;
    $("status").textContent = "Loading...";
    var url = "/api/stats?site=" + encodeURIComponent($("site").value) + "&days=" + encodeURIComponent($("days").value);
    fetch(url, { headers: { authorization: "Bearer " + memoryToken } })
      .then(function (response) {
        if (response.status === 404) { setToken(null); memoryToken = null; showLogin("That password did not open the stats."); return null; }
        return response.json().then(function (body) {
          if (!response.ok) throw new Error(body.error || ("HTTP " + response.status));
          return body;
        });
      })
      .then(function (data) {
        if (!data) return;
        $("status").textContent = "Updated " + new Date().toLocaleTimeString() + ". Counts may be estimates at high volume (Analytics Engine samples).";
        render(data);
      })
      .catch(function (error) { $("status").textContent = "Could not load: " + error.message; });
  }

  $("login-form").addEventListener("submit", function (event) {
    event.preventDefault();
    memoryToken = $("token").value.trim();
    setToken(memoryToken);
    $("token").value = "";
    load();
  });
  $("forget").addEventListener("click", function () { setToken(null); memoryToken = null; showLogin(); });
  $("site").addEventListener("change", load);
  $("days").addEventListener("change", load);
  if (location.hostname.indexOf("int-dev") === 0 || location.hostname.indexOf("-int-dev") > 0) $("site").value = "int-dev";
  load();
})();
</script>
</body>
</html>
`;
