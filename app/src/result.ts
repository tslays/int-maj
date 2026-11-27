/**
 * The result card after a hand and the final standings after the last one.
 */

import { PAYMENT_NOTES, breakdownRows } from "./breakdown.ts";
import { familiar } from "./familiar.ts";
import { handNames, winReason } from "./hand-names.ts";
import { houseRules } from "./options.ts";
import { bookPages } from "./pages.ts";
import { askInstallAgain } from "./install.ts";
import { playExchange } from "./exchange.ts";
import { openingPref } from "./opening.ts";
import { pace } from "./pace.ts";
import { explainSettlement, paidSummary } from "./settlement.ts";
import { drawnDealerNote, instantLines, payoutLines, roundEndNote, singaporeDetails, taiRows, taiTotal, winDealerNote } from "./result-singapore.ts";
import { sound } from "./sound.ts";
import { statsHand } from "./stats.ts";
import { counterSet, countersFor, isChips, payable, stickColor } from "./sticks.ts";
import { showTip } from "./tips.ts";
import { discardFrom, rankSeats, winnerLine } from "./standings.ts";
import { tileOrder } from "./tiles.ts";
import { askNextHand, isOnline } from "./online.ts";
import type { OutcomePayload, Seat, Wind } from "engine";
import type { ScoreRow } from "./exchange.ts";
import type { BreakdownRow } from "./breakdown.ts";
import { $, type ApplyAnswer, board, companionRules, faceChip, onTable, request, scores, seatName, state, storage, toast, WIND_NAME } from "./shared.ts";

/** What the result card asks of the table (`main.ts`). */
export interface ResultHooks {
  callOut(seat: Seat, word: string, hold?: number): Promise<void>;
  apply: ApplyAnswer;
  run(): Promise<void>;
  hideChoices(): void;
  newGame(): Promise<void>;
}

let callOut: ResultHooks["callOut"] = async () => {};
let apply: ApplyAnswer = async () => {};
let run: ResultHooks["run"] = async () => {};
let hideChoices: ResultHooks["hideChoices"] = () => {};
let newGame: ResultHooks["newGame"] = async () => {};

/** The turn loop's pieces this screen needs (owned by main.js). */
export function installResult(hooks: ResultHooks): void {
  ({ callOut, apply, run, hideChoices, newGame } = hooks);
}

export async function showOutcome(): Promise<void> {
  const outcome = onTable().outcome;
  if (outcome === null) return;
  if ($("#result").dataset.hand === board.handId) return;
  $("#result").dataset.hand = String(board.handId);
  hideChoices();
  // Reloaded on the final standings: go straight back to them.
  if (outcome.gameOver && standingsOpen() === board.handId) {
    renderStandings();
    return;
  }
  statsHand({
    mode: state.online ? "online" : "bots",
    style: onTable().style,
    result: outcome.kind !== "win" || outcome.winner === null ? "drawn" : outcome.winner === onTable().seat ? "you" : "other",
    gameOver: outcome.gameOver === true,
    hands: onTable().view.handNumber,
  });
  if (outcome.kind === "win" && outcome.winner !== null) {
    sound.cue(outcome.winner === onTable().seat ? "win" : "lose");
    await callOut(outcome.winner, "Mah Jong", 1100);
  } else {
    sound.cue("drawn");
    await callOut(onTable().view.dealer, "Drawn", 900);
  }
  renderOutcome(outcome);
  if (onTable().style === "singapore") {
    showTip("sg-result", "Tap a seat to see who paid what, and why. The bites, sets and kongs paid during the hand stand, whether it was won or drawn.", "The result");
  } else showTip("result", "Tap a seat to see who paid what, and why.", "The result");
}

function renderOutcome(outcome: OutcomePayload): void {
  const panel = $("#result");
  const card = document.createElement("div");
  card.className = "result-card";
  const main = document.createElement("div");
  main.className = "result-main";
  const side = document.createElement("div");
  side.className = "result-side";
  const win = outcome.kind === "win" && outcome.winner !== null;
  // A hand the player built is a hand they know: the panel leans away from it.
  if (win && outcome.winner === onTable().seat && onTable().style === "western") familiar.recordBuilt(outcome.patternId);

  const head = document.createElement("p");
  head.className = "result-kicker";
  head.textContent = win
    ? `${seatName(outcome.winner!)} ${outcome.winner === onTable().seat ? "win" : "wins"} · ${
        outcome.selfDrawn ? "self-drawn" : `on ${discardFrom(outcome.from!, onTable().seat, seatName)}`
      } · Hand ${onTable().view.handNumber}`
    : `Hand ${onTable().view.handNumber} · drawn`;
  const title = document.createElement("h2");
  // Singapore: the hand by the name the player chose (Settings, Hand names).
  const handTitle = outcome.patternName ?? "Mah Jong";
  title.textContent = win ? (onTable().style === "singapore" ? handNames.label(outcome.patternId, handTitle) : handTitle) : "Drawn hand";
  main.append(head, title);

  if (win && outcome.patternDescription) {
    const description = document.createElement("p");
    description.className = "result-description";
    description.textContent = outcome.patternDescription;
    const cited = bookPages(outcome.patternPages, companionRules());
    if (cited !== "") {
      const pages = document.createElement("span");
      pages.className = "result-pages";
      pages.textContent = ` ${cited}`;
      description.append(pages);
    }
    main.append(description);
  } else if (!win) {
    const reason = document.createElement("p");
    reason.className = "result-description";
    reason.textContent = outcome.reason;
    main.append(reason);
    const singapore = onTable().style === "singapore";
    for (const text of singapore ? [drawnDealerNote(outcome.details, seatName), roundEndNote(outcome.details)] : []) {
      if (text === null) continue;
      const note = document.createElement("p");
      note.className = "result-description";
      note.textContent = text;
      main.append(note);
    }
  }

  if (win) {
    const tiles = document.createElement("div");
    tiles.className = "result-tiles";
    if (outcome.hand !== null) {
      // The winning combination's own groups when it has them, so a mixed chow
      // stays together; otherwise one sorted row.
      const groups = outcome.arrangement ?? [[...outcome.hand].sort((a, b) => tileOrder(a) - tileOrder(b))];
      for (const keys of groups) {
        const concealed = document.createElement("span");
        concealed.className = "result-group";
        for (const key of keys) concealed.append(faceChip(key));
        tiles.append(concealed);
      }
    }
    for (const meld of outcome.melds ?? []) {
      const group = document.createElement("span");
      group.className = "result-group";
      for (const key of meld.tiles) group.append(faceChip(key));
      tiles.append(group);
    }
    if (outcome.hand === null && outcome.winningTile) {
      const group = document.createElement("span");
      group.className = "result-group result-winning";
      group.append(faceChip(outcome.winningTile));
      tiles.append(group);
    }
    main.append(tiles);

    const sums = document.createElement("dl");
    sums.className = "result-sums";
    const line = (label: string, value: string) => {
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.textContent = value;
      sums.append(term, detail);
      return detail;
    };
    let scoreDetail: HTMLElement | null = null;
    const power = (n: number) => String(n).replace(/\d/g, (digit) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(digit)]!);
    if (outcome.ground !== null) {
      const raw = outcome.raw ?? outcome.ground;
      scoreDetail = line(
        "Score",
        outcome.doubles
          ? `${outcome.ground} × 2${power(outcome.doubles)} = ${raw.toLocaleString("en")}`
          : String(outcome.ground),
      );
    }
    if (outcome.tier && outcome.tier !== "calculate") line("Hand", `${outcome.tier} limit`);
    const tai = onTable().style === "singapore" ? singaporeDetails(outcome.details) : null;
    if (tai !== null) {
      line("Tai", taiTotal(tai));
    } else if (outcome.points !== null && onTable().style !== "western") {
      line("Tai", String(outcome.points));
    } else if (outcome.points !== null) {
      const capped = outcome.raw !== null && outcome.raw > outcome.points;
      const each = paidSummary({ outcome, dealer: onTable().view.dealer, name: seatName });
      line("Paid", `${each ?? outcome.points.toLocaleString("en")}${capped ? ` (limit ${outcome.limit.toLocaleString("en")})` : ""}`);
    }
    main.append(sums);
    if (tai !== null) main.append(singaporeSheet(outcome, tai));
    const sheet = outcome.ground !== null ? breakdownRows(outcome.items, { cite: !companionRules() }) : null;
    if (sheet !== null) {
      const details = document.createElement("details");
      details.className = "result-breakdown";
      const summary = document.createElement("summary");
      summary.textContent = "Ground score and doubles";
      details.append(summary);
      const part = (heading: string, rows: readonly BreakdownRow[], total: string) => {
        if (rows.length === 0) return;
        const head = document.createElement("h4");
        head.textContent = `${heading}${total}`;
        const list = document.createElement("ul");
        for (const entry of rows) {
          const item = document.createElement("li");
          const what = document.createElement("span");
          what.textContent = entry.what;
          const value = document.createElement("b");
          value.textContent = entry.value;
          item.append(what, value);
          if (entry.cite) {
            const cite = document.createElement("i");
            cite.textContent = entry.cite;
            item.append(cite);
          }
          list.append(item);
        }
        details.append(head, list);
      };
      part("Ground score", sheet.ground, ` = ${outcome.ground}`);
      part("Doubles", sheet.doubles, ` = ${outcome.doubles}`);
      const notes = document.createElement("div");
      notes.className = "result-notes";
      for (const text of PAYMENT_NOTES) {
        const note = document.createElement("p");
        note.textContent = text;
        notes.append(note);
      }
      details.append(notes);
      main.append(details);
      // The Score figure opens the breakdown: the question "how is that found?" arises right there.
      if (scoreDetail !== null) {
        const open = document.createElement("button");
        open.type = "button";
        open.className = "result-score-open";
        open.setAttribute("aria-expanded", "false");
        open.textContent = scoreDetail.textContent;
        open.append(Object.assign(document.createElement("span"), { className: "result-chevron", textContent: "›" }));
        open.addEventListener("click", () => {
          details.open = !details.open;
          if (details.open) details.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
        });
        details.addEventListener("toggle", () => open.setAttribute("aria-expanded", String(details.open)));
        scoreDetail.replaceChildren(open);
      }
    }
  }

  // Singapore: the bites, sets and kongs paid during the hand stand, won or drawn.
  if (onTable().style === "singapore") {
    const during = instantSheet(outcome);
    if (during !== null) main.append(during);
  }

  // Singapore's payments name the hand in English ("Sequence Hand, 4 tai"); show the chosen name instead.
  const settled =
    onTable().style === "singapore"
      ? {
          ...outcome,
          ledger: outcome.ledger.map((entry) => ({ ...entry, reason: winReason(entry.reason, outcome.patternId, outcome.patternName, handNames.id) })),
        }
      : outcome;
  const account = explainSettlement({
    outcome: settled,
    you: onTable().seat,
    dealer: onTable().view.dealer,
    name: seatName,
    fishing: onTable().view.fishing.map((entry) => entry.seat),
    cite: !companionRules(),
    style: onTable().style,
  });
  const table = document.createElement("div");
  table.className = "result-scores";
  const totals = scores();
  const rows: Partial<Record<Seat, ScoreRow & { row: HTMLButtonElement }>> = {};
  for (const entry of onTable().table) {
    const seatBox = document.createElement("div");
    seatBox.className = "result-seat";
    // By default only the result: the change in green or red, and the total.
    // Tapping a seat opens its payments, each with the reason for it.
    const row = document.createElement("button");
    row.type = "button";
    row.className = "result-row";
    row.setAttribute("aria-expanded", "false");
    const delta = outcome.totals[entry.seat] ?? 0;
    const name = document.createElement("span");
    name.textContent = `${WIND_NAME[entry.wind] ?? entry.wind}${entry.seat === onTable().seat ? " (you)" : ""}`;
    const change = document.createElement("span");
    change.className = delta > 0 ? "gain" : delta < 0 ? "loss" : "";
    change.textContent = delta === 0 ? "±0" : `${delta > 0 ? "+" : "−"}${Math.abs(delta).toLocaleString("en")}`;
    const total = document.createElement("span");
    total.className = "total";
    total.textContent = totals[entry.seat].toLocaleString("en");
    row.append(name, change, total);
    rows[entry.seat] = { row, change, total };
    if (outcome.winner === entry.seat) row.classList.add("is-winner");

    const why = document.createElement("ul");
    why.className = "result-why";
    why.hidden = true;
    for (const line of account[entry.seat]) {
      const item = document.createElement("li");
      item.className = `why-${line.dir}`;
      const text = document.createElement("span");
      text.className = "why-text";
      text.textContent = line.text;
      item.append(text);
      if (line.points > 0) item.append(stickChips(line.points));
      if (line.why) {
        const reason = document.createElement("span");
        reason.className = "why-reason";
        reason.textContent = line.why;
        item.append(reason);
      }
      why.append(item);
    }
    row.addEventListener("click", () => {
      const open = why.hidden;
      for (const other of table.querySelectorAll<HTMLElement>(".result-row")) other.setAttribute("aria-expanded", "false");
      for (const other of table.querySelectorAll<HTMLElement>(".result-why")) other.hidden = true;
      why.hidden = !open;
      row.setAttribute("aria-expanded", String(open));
    });
    seatBox.append(row, why);
    table.append(seatBox);
  }
  side.append(table);

  let exchange: ReturnType<typeof playExchange> | null = null;

  const next = document.createElement("button");
  next.type = "button";
  next.className = "act act-win result-next";
  next.textContent = outcome.gameOver ? "Final standings" : "Next hand";
  next.addEventListener("click", async () => {
    exchange?.finish();
    if (outcome.gameOver) {
      standingsOpen(board.handId);
      renderStandings();
      return;
    }
    panel.hidden = true;
    panel.replaceChildren();
    // At a room the next hand comes when everyone has asked.
    if (isOnline()) {
      askNextHand();
      return;
    }
    // After a first hand in a phone's browser, the install steps come once more, before the deal.
    await askInstallAgain();
    state.busy = true;
    try {
      await apply(await request("/api/next", { game: onTable().game, houseRules: houseRules() }), { animated: false, opening: true });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      state.busy = false;
    }
    void run();
  });
  side.append(next);
  // Playing a hand again would take back the other players' turns.
  if (!isOnline()) side.append(againLink(panel));
  card.append(main, side);
  panel.replaceChildren(card);
  panel.hidden = false;

  // The counters are thrown across the table, over the card, from each payer
  // to the receiver; a tap anywhere skips to the end, and Settings › Table
  // animations › Skip leaves them out.
  const before = Object.fromEntries(
    onTable().table.map((entry) => [entry.seat, totals[entry.seat] - (outcome.totals[entry.seat] ?? 0)]),
  ) as Record<Seat, number>;
  // Singapore: the instant payments already flew as chips during the hand, so
  // the rows start with them and only the settlement is thrown.
  const set = counterSet(onTable().style);
  const already: Partial<Record<Seat, number>> = {};
  if (isChips(set)) {
    for (const entry of outcome.ledger) {
      if (entry.during !== true || entry.points === null) continue;
      already[entry.to] = (already[entry.to] ?? 0) + entry.points;
      already[entry.from] = (already[entry.from] ?? 0) - entry.points;
    }
  }
  exchange = playExchange({
    host: panel,
    rows,
    ledger: isChips(set) ? outcome.ledger.filter((entry) => entry.during !== true) : outcome.ledger,
    before,
    deltas: outcome.totals,
    side: (seat) => board.rel(seat),
    set,
    already,
    animate: openingPref.enabled,
    scale: (ms) => pace.scale(ms),
    onLand: (value, pan) => sound.cue(isChips(set) ? "chip" : "stick", { value, pan }),
    onKnock: () => sound.cue("stickKnock"),
  });
}

/**
 * A Singapore win's tai, element by element (with the tile it names), the
 * total and the cap, then how it was paid: open, as the list is short.
 */
function singaporeSheet(outcome: OutcomePayload, tai: NonNullable<ReturnType<typeof singaporeDetails>>): HTMLElement {
  const details = document.createElement("details");
  details.className = "result-breakdown result-tai";
  details.open = true;
  const summary = document.createElement("summary");
  summary.textContent = "Tai and payment";
  details.append(summary);
  const list = document.createElement("ul");
  for (const row of taiRows(tai)) {
    const item = document.createElement("li");
    if (row.howWon) item.className = "result-howwon";
    const what = document.createElement("span");
    if (row.tile !== null) what.append(faceChip(row.tile));
    what.append(row.what);
    const value = document.createElement("b");
    value.textContent = row.value;
    item.append(what, value);
    list.append(item);
  }
  details.append(list);
  const notes = document.createElement("div");
  notes.className = "result-notes";
  if (outcome.winner !== null) {
    for (const text of payoutLines({
      details: tai,
      ledger: outcome.ledger,
      winner: outcome.winner,
      from: outcome.from,
      selfDrawn: outcome.selfDrawn,
      name: seatName,
    })) {
      const note = document.createElement("p");
      note.textContent = text;
      notes.append(note);
    }
    for (const text of [winDealerNote(outcome.details, outcome.winner, seatName), roundEndNote(outcome.details)]) {
      if (text === null) continue;
      const note = document.createElement("p");
      note.textContent = text;
      notes.append(note);
    }
  }
  details.append(notes);
  return details;
}

/** The hand's instant payments, one line each, or null when there were none. */
function instantSheet(outcome: OutcomePayload): HTMLElement | null {
  const lines = instantLines(outcome.ledger);
  if (lines.length === 0) return null;
  const details = document.createElement("details");
  details.className = "result-breakdown result-instant";
  details.open = outcome.kind !== "win";
  const summary = document.createElement("summary");
  summary.textContent = `Paid during the hand (${lines.length})`;
  details.append(summary);
  const list = document.createElement("ul");
  for (const line of lines) {
    const item = document.createElement("li");
    const what = document.createElement("span");
    what.textContent = `${line.what}: ${seatName(line.to)}`;
    const value = document.createElement("b");
    value.textContent = `+${line.points.toLocaleString("en")}`;
    item.append(what, stickChips(line.points), value);
    list.append(item);
  }
  details.append(list);
  if (outcome.kind !== "win") {
    const note = document.createElement("p");
    note.className = "result-notes";
    note.textContent = "They stand although nobody won.";
    details.append(note);
  }
  return details;
}

/** A payment as the counters that make it, largest first: small dyed sticks, or Singapore's poker chips. */
function stickChips(points: number): HTMLElement {
  const set = counterSet(onTable().style);
  const round = isChips(set);
  const chips = document.createElement("span");
  chips.className = round ? "stick-chips pchip-row" : "stick-chips";
  chips.setAttribute("aria-hidden", "true");
  const counters = countersFor(payable(points, set), set);
  // A long run of chips is cut short: the number beside it says the rest.
  for (const value of round ? counters.slice(0, 12) : counters) {
    const chip = document.createElement("span");
    chip.className = round ? `pchip-mini pchip-${stickColor(value, set)}` : `stick-chip stick-${stickColor(value)}`;
    chips.append(chip);
  }
  return chips;
}

/**
 * A quiet text link under the main button: play this hand again from its
 * deal, to try other hands or another line of play. The same wall and tiles,
 * the scores from before the hand kept; the result just shown is dropped.
 */
function againLink(panel: HTMLElement): HTMLButtonElement {
  const link = document.createElement("button");
  link.type = "button";
  link.className = "result-again";
  link.textContent = "Play this hand again";
  link.addEventListener("click", async () => {
    panel.hidden = true;
    panel.replaceChildren();
    state.busy = true;
    try {
      // The board rebuilds from the deal; the result card may show again at the end.
      board.handId = null;
      panel.dataset.hand = "";
      standingsOpen(null);
      hideChoices();
      await apply(await request("/api/retry", { game: onTable().game }), { animated: false });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      state.busy = false;
    }
    void run();
  });
  return link;
}

/**
 * The final standings after the last hand: the seats ranked by total score.
 * Which hand's standings are open is kept in storage, so a reload resumes them.
 */
const STANDINGS_KEY = "int-maj.standings";

/** With no argument, the hand whose standings are open; with one, opens them for it (null: closes them). */
function standingsOpen(handId?: string | null): string | null {
  try {
    if (handId === undefined) return storage()?.getItem(STANDINGS_KEY) ?? null;
    if (handId === null) storage()?.removeItem(STANDINGS_KEY);
    else storage()?.setItem(STANDINGS_KEY, handId);
  } catch {
    // Storage can be blocked; the standings simply do not survive a reload.
  }
  return null;
}

function renderStandings(): void {
  const panel = $("#result");
  const totals = scores();
  const ranking = rankSeats(totals);
  const windOf = Object.fromEntries(onTable().table.map((entry) => [entry.seat, entry.wind])) as Partial<Record<Seat, Wind>>;
  const windName = (seat: Seat) => WIND_NAME[windOf[seat] ?? ""] ?? seat;
  const name = (seat: Seat) => (seat === onTable().seat ? "You" : windName(seat));

  const card = document.createElement("div");
  card.className = "result-card standings-card";
  const kicker = document.createElement("p");
  kicker.className = "result-kicker";
  kicker.textContent = "Final standings";
  const title = document.createElement("h2");
  const line = winnerLine(ranking, name);
  title.textContent = line.replace(/^You wins/, "You win");
  const list = document.createElement("ol");
  list.className = "standings-list";
  for (const entry of ranking) {
    const row = document.createElement("li");
    row.className = `standings-row${entry.winner ? " is-winner" : ""}`;
    const rank = document.createElement("span");
    rank.className = "standings-rank";
    rank.textContent = `${entry.tied ? "=" : ""}${entry.rank}`;
    const who = document.createElement("span");
    who.textContent = `${windName(entry.seat)}${entry.seat === onTable().seat ? " (you)" : ""}`;
    const total = document.createElement("span");
    total.className = "total";
    total.textContent = entry.total.toLocaleString("en");
    row.append(rank, who, total);
    list.append(row);
  }
  const again = document.createElement("button");
  again.type = "button";
  again.className = "act act-win result-next";
  again.textContent = "New game";
  again.addEventListener("click", async () => {
    standingsOpen(null);
    panel.hidden = true;
    panel.replaceChildren();
    await newGame();
  });
  card.append(kicker, title, list, again);
  panel.replaceChildren(card);
  panel.hidden = false;
}
