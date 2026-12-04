/**
 * Hints for a style with its own scoring targets (Singapore in tai, Riichi in
 * han): the panel top right (`#closest`) and the sheet behind each row
 * (`#hand-detail`). The rows are the targets nearest to your own tiles (`GET
 * /api/closest`: each with its tai or han, the tiles still needed and a
 * chance band), worked out by the table from your own view only. There are
 * no pins and no hint styles here: those belong to the Western catalogue
 * (`hints.ts`).
 *
 * The sheet links to the target's entry in All hands (`handbook-singapore.ts`,
 * `handbook-riichi.ts`), which `handbook.ts` opens through `onTargetEntry`.
 * The words are `sg-hints.ts` (Singapore) and `yaku-words.ts` (Riichi).
 */

import type { HintTarget, StyleHintsAnswer } from "engine";
import { chanceBadge, chanceMark } from "./chance-ring.ts";
import { handNames } from "./hand-names.ts";
import { factChip, withLeft } from "./hint-tiles.ts";
import { awayWords, chanceNote, needNote, rowLabel, targetNote, taiWords, trendOf } from "./sg-hints.ts";
import { $, onTable, request, state } from "./shared.ts";
import { styleUi } from "./style-ui.ts";
import { hanWords, yakuTargetNote } from "./yaku-words.ts";

/** The style on the table counts in han (Riichi), not tai. */
const inHan = (target: HintTarget): boolean => target.han !== undefined;

/** What a target is worth: "2 han", "Yakuman", "4 tai", "Limit". */
function worth(target: HintTarget): string {
  return inHan(target) ? hanWords(target) : taiWords(target);
}

let builtFor: string | null = null; // the position the panel was last built for
let shown: readonly HintTarget[] = []; // the targets the panel shows now, for a problem report
let shownChance = new Map<string, number>(); // each target's chance as the panel shows it now
let previousChance = new Map<string, number>(); // and at your previous decision, for the arrows

const entryListeners: ((entry: string) => void)[] = [];
/** Call `listener(entry)` when a sheet's "See it in All hands" is pressed. */
export function onTargetEntry(listener: (entry: string) => void): void {
  entryListeners.push(listener);
}

/** The targets the panel shows right now (none while it is hidden): the report says what the player saw. */
export function targetHintsShown(): { id: string; tai: number; han?: number; away: number }[] {
  return $("#closest").hidden
    ? []
    : shown.map((target) => ({ id: target.id, tai: target.tai, ...(target.han === undefined ? {} : { han: target.han }), away: target.away }));
}

function closeSheet(): void {
  const sheet = $("#hand-detail");
  if (sheet.hidden) return;
  sheet.hidden = true;
  sheet.replaceChildren();
}

/** The panel and its sheet go away (Hints off, the hand over, another game). */
export function hideTargetHints(): void {
  const panel = $("#closest");
  if (!panel.hidden) closeSheet();
  panel.hidden = true;
  builtFor = null;
  shown = [];
}

/**
 * A target under the name the player chose (Settings, Hand names, a style
 * that has them: Singapore); the engine's English name stays for hands the
 * booklet gives no name.
 */
function named(target: HintTarget): HintTarget {
  if (!styleUi(onTable().style).handNames) return target;
  return { ...target, name: handNames.label(target.entry ?? target.id, target.name) };
}

function row(raw: HintTarget): HTMLLIElement {
  const target = named(raw);
  const key = `${state.payload?.game}|${target.id}`;
  shownChance.set(key, target.chance);
  const trend = trendOf(target.chance, previousChance.get(key));
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "closest-item";
  button.setAttribute("aria-label", rowLabel({ ...target, worth: worth(target) }, trend));
  const name = document.createElement("span");
  name.className = "closest-name";
  if (target.away > 0) name.append(chanceMark(target.chance, trend));
  name.append(target.name);
  const meta = document.createElement("span");
  meta.className = "closest-meta";
  const piece = (words: string, className?: string) => {
    const span = document.createElement("span");
    if (className !== undefined) span.className = className;
    span.textContent = words;
    return span;
  };
  meta.append(...(target.away === 0 ? [piece("Complete", "closest-done"), piece("·")] : []), piece(worth(target)));
  if (target.away > 0) meta.append(piece("·"), piece(awayWords(target.away)));
  button.append(name, meta);
  button.addEventListener("click", () => openSheet(target));
  item.append(button);
  return item;
}

function render(targets: readonly HintTarget[]): void {
  const panel = $("#closest");
  shown = targets;
  const title = document.createElement("p");
  title.className = "closest-title";
  title.textContent = styleUi(onTable().style).hintsTitle;
  if (targets.length === 0) {
    const empty = document.createElement("p");
    empty.className = "closest-empty";
    empty.textContent = "Nothing in reach that scores yet.";
    panel.replaceChildren(title, empty);
  } else {
    const list = document.createElement("ol");
    list.append(...targets.map(row));
    panel.replaceChildren(title, list);
  }
  panel.hidden = false;
}

/**
 * Work the panel out when you have a decision to make (`force`); it then stays
 * as it is while the bots play, as the Western panel does. With Hints off, or
 * once the hand is over, there is no panel.
 */
export async function refreshTargetHints(on: boolean, force: boolean): Promise<void> {
  const panel = $("#closest");
  if (!on || state.payload === null || onTable().outcome !== null || onTable().view.phase === "finished") {
    hideTargetHints();
    return;
  }
  if (!force && builtFor !== null && !panel.hidden) return;
  const player = onTable().view.player;
  const melds = player.melds.map((meld) => meld.tiles.join()).join("/");
  const bonus = [...player.flowers, ...player.seasons, ...(player.animals ?? [])].join();
  const key = `${onTable().game}|${player.hand.join()}|${melds}|${bonus}`;
  if (!force && key === builtFor) return;
  // A new position: what the panel showed so far is what the arrows compare with.
  if (key !== builtFor) {
    previousChance = shownChance;
    shownChance = new Map();
  }
  builtFor = key;
  try {
    const answer = await request<StyleHintsAnswer>(`/api/closest?game=${encodeURIComponent(onTable().game)}&limit=3`);
    if (builtFor !== key) return;
    render(answer.targets);
  } catch {
    panel.hidden = true;
  }
}

function openSheet(raw: HintTarget): void {
  const target = named(raw);
  const sheet = $("#hand-detail");
  const card = document.createElement("div");
  card.className = "detail-card hand-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", target.name);

  const close = document.createElement("button");
  close.type = "button";
  close.className = "detail-close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";
  close.addEventListener("click", closeSheet);
  const heading = document.createElement("h2");
  heading.textContent = target.name;
  const actions = document.createElement("div");
  actions.className = "detail-actions";
  actions.append(close);
  const head = document.createElement("div");
  head.className = "detail-head";
  head.append(heading, actions);

  // What it pays, how far it is, and the chance (its band opens a note on what it means).
  const facts = document.createElement("div");
  facts.className = "detail-facts";
  facts.append(factChip(inHan(target) ? "Worth" : "Pays", worth(target)));
  let note: HTMLElement | null = null;
  if (target.away === 0) {
    const done = factChip(null, "Complete");
    done.classList.add("detail-done");
    facts.append(done);
  } else {
    facts.append(factChip(null, awayWords(target.away)));
    const far = document.createElement("button");
    far.type = "button";
    far.className = "detail-fact detail-chance";
    far.setAttribute("aria-expanded", "false");
    far.setAttribute("aria-controls", "hand-chance-note");
    const chevron = document.createElement("span");
    chevron.className = "rule-chevron";
    chevron.setAttribute("aria-hidden", "true");
    far.append(chanceBadge(target.chance), chevron);
    note = document.createElement("p");
    note.className = "detail-note";
    note.id = "hand-chance-note";
    note.hidden = true;
    note.textContent = chanceNote(target.chance);
    const shown = note;
    far.addEventListener("click", () => {
      shown.hidden = !shown.hidden;
      far.setAttribute("aria-expanded", String(!shown.hidden));
    });
    facts.append(far);
  }

  const lede = document.createElement("p");
  lede.className = "detail-lede";
  lede.textContent = inHan(target) ? yakuTargetNote(target) : targetNote(target);

  card.append(head, facts);
  if (note !== null) card.append(note);
  card.append(lede);

  // Then, apart, your own hand: the tiles that bring this line nearer.
  const yours = document.createElement("section");
  yours.className = "detail-yours";
  const title = document.createElement("h3");
  title.textContent = target.away === 0 ? "Your hand" : "Tiles that bring it nearer";
  yours.append(title);
  if (target.away > 0) {
    const need = document.createElement("span");
    need.className = "closest-need detail-need";
    for (const key of target.need) {
      const group = document.createElement("span");
      group.className = "need-pick";
      group.append(withLeft(key, 1, target.unseen[key]));
      need.append(group);
    }
    yours.append(need);
  }
  const words = document.createElement("p");
  words.className = "detail-muted need-note";
  words.textContent = needNote(target.away);
  yours.append(words);
  card.append(yours);

  const entry = target.entry;
  if (entry !== null) {
    const link = document.createElement("button");
    link.type = "button";
    link.className = "detail-link";
    link.textContent = "See it in All hands";
    link.addEventListener("click", () => {
      closeSheet();
      for (const listener of entryListeners) listener(entry);
    });
    card.append(link);
  }

  sheet.replaceChildren(card);
  sheet.hidden = false;
  close.focus();
}
