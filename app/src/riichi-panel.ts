/**
 * Settings, Rules for a Riichi game: the three presets and, under Custom, its
 * ten switches in three groups (Table, Hands, Events). The choices live in
 * `riichi-rules.ts`; this module draws them (the Custom controls are built
 * here, from the list below, so the page holds only the preset row) and
 * sends the taps back.
 */

import { RIICHI_CHOICES, startPointsOf, type RiichiBase, type RiichiRules, type RiichiSwitches, type createRiichiRules } from "./riichi-rules.ts";
import { $ } from "./shared.ts";

type Store = ReturnType<typeof createRiichiRules>;

/** One Custom switch: its label, what it does, and a name for each value it takes. */
interface Spec<K extends keyof RiichiSwitches = keyof RiichiSwitches> {
  readonly key: K;
  readonly label: string;
  readonly note: string;
  readonly names: Readonly<Record<string, string>>;
}

const spec = <K extends keyof RiichiSwitches>(entry: Spec<K>): Spec => entry as unknown as Spec;

const GROUPS: readonly { readonly title: string; readonly switches: readonly Spec[] }[] = [
  {
    title: "Table",
    switches: [
      spec({ key: "gameLength", label: "Game length", note: "An East and a South round, or the East round only.", names: { hanchan: "East and South", tonpuusen: "East only" } }),
      spec({
        key: "scoring",
        label: "Scoring table",
        note: "Casual: 25,000 start, a bonus to first place and an uma of 20 and 10. Tournament: 30,000 start, no bonus, an uma of 15 and 5.",
        names: { casual: "Casual", tournament: "Tournament" },
      }),
    ],
  },
  {
    title: "Hands",
    switches: [
      spec({ key: "redFives", label: "Red fives", note: "One five of each suit is red and counts as a dora.", names: { true: "On", false: "Off" } }),
      spec({ key: "openTanyao", label: "Open tanyao", note: "All simples counts in an open hand too.", names: { true: "Allowed", false: "Closed only" } }),
      spec({ key: "kiriage", label: "Kiriage mangan", note: "4 han 30 fu and 3 han 60 fu count as a mangan.", names: { true: "On", false: "Off" } }),
      spec({
        key: "doubleYakuman",
        label: "Double yakuman",
        note: "Kokushi musou on a 13-sided wait, Suuankou on a pair wait, Daisuushii and Junsei chuuren pay a double yakuman.",
        names: { true: "On", false: "Off" },
      }),
    ],
  },
  {
    title: "Events",
    switches: [
      spec({
        key: "severalRons",
        label: "Several rons",
        note: "When more than one player wins on a discard: two win and three abort the hand, all win, or only the first after the discarder wins.",
        names: { two: "Two win", all: "All win", "head-bump": "First only" },
      }),
      spec({ key: "abortiveDraws", label: "Abortive draws", note: "Nine terminals, four kongs, four winds and four riichi end the hand.", names: { true: "On", false: "Off" } }),
      spec({ key: "nagashi", label: "Nagashi mangan", note: "A hand drawn with only terminals and honours thrown, none of them called, is paid as a mangan.", names: { true: "On", false: "Off" } }),
      spec({
        key: "earlyEnd",
        label: "Ending early",
        note: "The game ends at once when a player drops below zero, and a leading dealer stops in the last hand.",
        names: { true: "On", false: "Off" },
      }),
    ],
  },
];

const PRESET_NOTE: Readonly<Record<string, string>> = {
  casual: "The default. Red fives, open tanyao, double yakuman, two winners on one discard, East and South, 25,000 start.",
  tournament: "The European Mahjong Association's 2025 rules: no red fives, all winners on one discard, kiriage mangan, 30,000 start, no early end.",
  custom: "Start from Casual or Tournament and change the rules you like.",
};

const BASE_NAME: Readonly<Record<RiichiBase, string>> = { casual: "Casual", tournament: "Tournament" };

let built = false;

/** Draw the Custom controls once: a base row, then each group's switches. */
function build(store: Store, onChange: () => void): void {
  if (built) return;
  built = true;
  const host = $("#riichi-custom");
  const base = document.createElement("div");
  base.className = "option-group";
  base.innerHTML = `<div class="setting"><div class="setting-text"><b id="riichi-base-label">Start from</b><small>Choosing one sets every switch to its values</small></div>
    <div class="seg" id="riichi-base" role="radiogroup" aria-labelledby="riichi-base-label">
      <button type="button" role="radio" aria-checked="true" data-riichi-base="casual">Casual</button>
      <button type="button" role="radio" aria-checked="false" data-riichi-base="tournament">Tournament</button>
    </div></div>`;
  host.append(base);
  for (const group of GROUPS) {
    const box = document.createElement("div");
    box.className = "option-group";
    const heading = document.createElement("h3");
    heading.textContent = group.title;
    box.append(heading);
    for (const entry of group.switches) {
      const row = document.createElement("div");
      row.className = "setting";
      const text = document.createElement("div");
      text.className = "setting-text";
      const label = document.createElement("b");
      label.id = `riichi-${entry.key}-label`;
      label.textContent = entry.label;
      const note = document.createElement("small");
      note.textContent = entry.note;
      text.append(label, note);
      const seg = document.createElement("div");
      seg.className = "seg";
      seg.id = `riichi-${entry.key}`;
      seg.setAttribute("role", "radiogroup");
      seg.setAttribute("aria-labelledby", label.id);
      for (const value of RIICHI_CHOICES[entry.key] as readonly (string | boolean)[]) {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("role", "radio");
        button.setAttribute("aria-checked", "false");
        button.dataset.riichiValue = String(value);
        button.textContent = entry.names[String(value)] ?? String(value);
        seg.append(button);
      }
      seg.addEventListener("click", (event) => {
        const button = (event.target as Element).closest<HTMLElement>("[data-riichi-value]");
        if (button === null) return;
        const choice = (RIICHI_CHOICES[entry.key] as readonly unknown[]).find((offered) => String(offered) === button.dataset.riichiValue);
        if (choice !== undefined && store.setSwitch(entry.key, choice)) onChange();
      });
      row.append(text, seg);
      box.append(row);
    }
    host.append(box);
  }
  base.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-riichi-base]");
    if (button !== null && store.setBase(button.dataset.riichiBase)) onChange();
  });
}

/** Wire the preset row; the Custom controls are built on first show. */
export function installRiichiRules(store: Store, onChange: () => void): void {
  build(store, onChange);
  $("#riichi-preset").addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[data-riichi-preset]");
    if (button !== null && store.setPreset(button.dataset.riichiPreset)) onChange();
  });
}

/** Show the chosen preset, and under Custom its base and switches. */
export function showRiichiRules(store: Store): void {
  const rules: RiichiRules = store.rules;
  for (const button of document.querySelectorAll<HTMLElement>("#riichi-preset [data-riichi-preset]")) {
    button.setAttribute("aria-checked", String(button.dataset.riichiPreset === rules.preset));
  }
  const points = startPointsOf(rules).toLocaleString("en");
  $("#riichi-preset-note").textContent = `${PRESET_NOTE[rules.preset]}${rules.preset === "custom" ? ` Now: ${BASE_NAME[rules.base]} base, ${points} points.` : ""} In a room, the player who starts the game brings their rules.`;
  $("#riichi-custom").hidden = rules.preset !== "custom";
  for (const button of document.querySelectorAll<HTMLElement>("#riichi-base [data-riichi-base]")) {
    button.setAttribute("aria-checked", String(button.dataset.riichiBase === rules.base));
  }
  for (const group of GROUPS) {
    for (const { key } of group.switches) {
      for (const button of document.querySelectorAll<HTMLElement>(`#riichi-${key} [data-riichi-value]`)) {
        button.setAttribute("aria-checked", String(button.dataset.riichiValue === String(rules.switches[key])));
      }
    }
  }
}
