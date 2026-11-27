/**
 * Hand names: whether Singapore's hands are shown by their English names
 * (Sequence Hand), in pinyin (Pínghú) or as characters with pinyin
 * (平胡 pínghú). A display preference kept on the device, never part of the
 * game: each player at a table may read the hands their own way, and the
 * engine keeps its English names and stable element ids (`TAI_ELEMENTS` in
 * `src/core/styles/singapore/tai.ts`), so nothing saved or replayed changes.
 *
 * The names are those of the club booklet v1.4 (section 8, the scoring
 * tables), keyed by element id. The booklet prints none for the bonus tiles
 * and the wind and dragon pongs, so those stay English (`ENGLISH_ONLY`).
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

export const HAND_NAMES_KEY = "int-maj.hand-names";

export interface HandNamesEntry {
  readonly id: "english" | "pinyin" | "characters";
  readonly label: string;
  readonly about: string;
}

export const HAND_NAME_STYLES: readonly HandNamesEntry[] = [
  { id: "english", label: "English", about: "Sequence Hand, Half Flush, ..." },
  { id: "pinyin", label: "Pinyin", about: "Pínghú, Hùn Yīsè, ..." },
  { id: "characters", label: "Characters", about: "平胡 pínghú, 混一色 hùn yīsè, ..." },
];

export type HandNamesId = HandNamesEntry["id"];

/** Characters and pinyin of an element, as the booklet prints them. */
interface ChineseName {
  readonly han: string;
  readonly py: string;
}

const N = (han: string, py: string): ChineseName => ({ han, py });

/** By element id. The two composed flush hands join the booklet's two names (rules S-075, S-076). */
export const CHINESE_NAMES: Readonly<Record<string, ChineseName>> = {
  sequence: N("平胡", "pínghú"),
  "lesser-sequence": N("臭平胡", "chòu pínghú"),
  triplets: N("碰碰胡", "pèngpèng hú"),
  "half-flush": N("混一色", "hùn yīsè"),
  "full-flush": N("清一色", "qīng yīsè"),
  "mixed-terminals": N("混幺九", "hùn yāojiǔ"),
  "three-lesser-scholars": N("小三元", "xiǎo sānyuán"),
  "four-lesser-blessings": N("小四喜", "xiǎo sìxǐ"),
  "pure-green": N("绿一色", "lǜ yīsè"),
  "pure-terminals": N("清幺九", "qīng yāojiǔ"),
  "all-honours": N("字一色", "zì yīsè"),
  "three-great-scholars": N("大三元", "dà sānyuán"),
  "four-great-blessings": N("大四喜", "dà sìxǐ"),
  "hidden-treasure": N("坎坎胡", "kǎnkǎn hú"),
  "eighteen-arhats": N("十八罗汉", "shíbā luóhàn"),
  "nine-gates": N("九莲宝灯", "jiǔlián bǎodēng"),
  "thirteen-wonders": N("十三幺", "shísān yāo"),
  "eight-flowers": N("八仙过海", "bāxiān guò hǎi"),
  "robbing-the-eighth": N("七抢一", "qī qiǎng yī"),
  heavenly: N("天胡", "tiānhú"),
  earthly: N("地胡", "dìhú"),
  "flower-replacement": N("花上", "huāshàng"),
  "kong-replacement": N("杠上开花", "gàngshàng kāihuā"),
  "kong-on-kong": N("杠上杠", "gàngshàng gàng"),
  "robbing-kong": N("抢杠", "qiǎnggàng"),
  "fully-concealed": N("门清", "ménqīng"),
  "last-tile": N("海底捞月", "hǎidǐ lāoyuè"),
  "full-flush-sequence": N("清一色平胡", "qīng yīsè pínghú"),
  "full-flush-triplets": N("清一色碰碰胡", "qīng yīsè pèngpèng hú"),
  // A win no element names ("Winning hand"): the booklet's word for a winning hand (7.1).
  singapore: N("胡", "hú"),
};

/** Elements the booklet gives no name of their own: they keep their English names in every mode. */
export const ENGLISH_ONLY: readonly string[] = [
  "animal",
  "all-animals",
  "own-flower",
  "flower-set",
  "season-set",
  "dragon-pong",
  "seat-wind",
  "prevailing-wind",
];

/** "qīng yīsè" to "Qīng Yīsè". */
function titleCase(words: string): string {
  return words.replace(/(^|\s)(\S)/g, (_, space: string, letter: string) => space + letter.toUpperCase());
}

/**
 * The name of an element in a mode. `english` is the engine's own name, which
 * is what an element with no Chinese name (and any unknown id) keeps.
 */
export function handLabel(id: string | null | undefined, english: string, mode: HandNamesId): string {
  if (mode === "english" || id === null || id === undefined) return english;
  const name = Object.hasOwn(CHINESE_NAMES, id) ? CHINESE_NAMES[id] : undefined;
  if (name === undefined) return english;
  return mode === "pinyin" ? titleCase(name.py) : `${name.han} ${name.py}`;
}

/**
 * The engine words its payments "<hand name>, 4 tai (shooter)". This puts the
 * chosen name in place of the English one at the start, leaving the rest.
 */
export function winReason(reason: string, id: string | null | undefined, english: string | null | undefined, mode: HandNamesId): string {
  if (english === null || english === undefined || english === "" || !reason.startsWith(`${english},`)) return reason;
  return handLabel(id, english, mode) + reason.slice(english.length);
}

export function createHandNames({ storage = browserStorage }: { storage?: StorageSource } = {}) {
  const stored = storedString(HAND_NAMES_KEY, storage);
  const find = (id: string | null) => HAND_NAME_STYLES.find((entry) => entry.id === id);
  let current = find(stored.read()) ?? HAND_NAME_STYLES[0]!;
  const listeners: ((id: HandNamesId) => void)[] = [];

  return {
    get id(): HandNamesId {
      return current.id;
    },
    /** The name of an element in the chosen mode. */
    label(id: string | null | undefined, english: string): string {
      return handLabel(id, english, current.id);
    },
    /** Choose a mode by id and remember it; an unknown id changes nothing. */
    set(id: string): boolean {
      const next = find(id);
      if (next === undefined) return false;
      current = next;
      stored.write(next.id);
      for (const listener of listeners) listener(next.id);
      return true;
    },
    /** Back to English, the default. */
    reset(): boolean {
      return this.set("english");
    },
    onChange(listener: (id: HandNamesId) => void): void {
      listeners.push(listener);
    },
  };
}

export const handNames = createHandNames();
