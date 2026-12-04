/**
 * The words of Riichi's index of all hands and its Hints: what a yaku is
 * worth, closed and open. Pure, so the wording is tested on its own
 * (`test/app/yaku-words.test.ts`); `handbook-riichi.ts` and
 * `hints-targets.ts` draw them.
 */

/** The part of an index entry the words read (`RiichiHand` from the engine). */
export interface YakuFacts {
  readonly closed: number | null;
  readonly open: number | null;
  readonly yakuman: number;
  readonly limit: string | null;
  readonly each: boolean;
}

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The value in the card's corner: "1 han", "2 han", "1 han each", "Yakuman", "Mangan". */
export function yakuValue(hand: YakuFacts): string {
  if (hand.yakuman > 0) return "Yakuman";
  if (hand.limit !== null) return capital(hand.limit);
  return `${hand.closed ?? 0} han${hand.each ? " each" : ""}`;
}

/** The line at the card's foot: may the hand be open, and what is it worth then. */
export function openWords(hand: YakuFacts): string {
  if (hand.open === null) return "Closed hand only";
  if (hand.yakuman > 0 || hand.limit !== null) return "Open or closed";
  if (hand.open === hand.closed) return "Open or closed";
  return `Open: ${hand.open} han`;
}

/** The value filter's key: the han closed, "yakuman" or the limit. */
export function valueKey(hand: YakuFacts): string {
  if (hand.yakuman > 0) return "yakuman";
  if (hand.limit !== null) return hand.limit;
  return String(hand.closed ?? 0);
}

/** A hint line's worth: "2 han", or "Yakuman" for the thirteen orphans. */
export function hanWords(target: { readonly han?: number; readonly limit: boolean }): string {
  return target.limit ? "Yakuman" : `${target.han ?? 0} han`;
}

/**
 * What a Riichi hint's sheet says about its line, beyond the index's entry:
 * how this line is counted from the hand in front of you
 * (`src/core/styles/riichi/hints.ts`). The han are those the hand is sure of
 * now: its yaku, the value sets held and the dora it keeps.
 */
export function yakuTargetNote(target: { readonly id: string; readonly entry: string | null }): string {
  const counted = " The han shown are those you hold now: the yaku, any dragon or value-wind pung and your dora. Ura dora, tsumo and other luck can add more.";
  switch (target.id) {
    case "plain":
      if (target.entry === "riichi") {
        return "Any four sets and a pair, kept closed: once you are one tile from winning, declare riichi, and riichi is your yaku. Calling a tile ends this line." + counted;
      }
      if (target.entry === "menzen-tsumo") {
        return "Any four sets and a pair, kept closed. Riichi is out of reach now, so the hand wins only by drawing the tile yourself (menzen tsumo)." + counted;
      }
      return "An open hand needs a yaku of its own: here a pung of a dragon or of a value wind (yours or the round's), held or still to come from a pair." + counted;
    case "tanyao":
      return "Only the 2s to 8s: throw your 1s, 9s and honours. It counts in an open hand too, unless your table's rules make it closed only." + counted;
    case "honitsu":
      return "One suit plus honours. Closed it is 3 han, open 2." + counted;
    case "chinitsu":
      return "One suit only, no honours. Closed it is 6 han, open 5." + counted;
    case "toitoi":
      return "Every set a pung or a kong: calling a chow ends this line. Pungs you keep concealed can add more." + counted;
    case "chiitoitsu":
      return "Seven different pairs, closed only: a call ends this line. Always counted at 25 fu." + counted;
    case "kokushi":
      return "A yakuman: one of each 1, 9 and honour, plus a second of any of them. Closed only, so a call ends this line.";
    default:
      return counted.trim();
  }
}
