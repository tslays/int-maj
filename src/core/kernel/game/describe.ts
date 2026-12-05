/**
 * One line of plain text per action and per event, for every style: the
 * events are the kernel's, so a Singapore game reads the same way (a tai
 * win, a bite's payment) without a style of its own.
 *
 * `describeEvent` is the omniscient text the replay tool prints: it names
 * every drawn and exchanged tile. `describeForSeat` is what one seat may
 * read: another seat's drawn, replacement and exchanged tiles, and its
 * fishing wait, stay hidden.
 * Anything sent to a player - the app's log, the console table - must use
 * `describeForSeat`.
 */

import type { Action } from "./actions.ts";
import type { Event } from "./events.ts";
import type { Seat } from "./state.ts";

/** Compact action summary for watch mode; events carry the detail. */
export function formatAction(action: Action): string {
  switch (action.type) {
    case "Draw":
      return `${action.seat} draws`;
    case "Discard":
      return `${action.seat} discards ${action.tile}`;
    case "Claim":
      return `${action.seat} claims ${action.kind} ${action.tiles.join(" ")}`;
    case "DeclareFishing":
      return `${action.seat} fishes ${action.wait.join(" ")}`;
    case "ConcealedKong":
      return `${action.seat} declares a concealed kong ${action.tile}`;
    case "AddedKong":
      return `${action.seat} adds to a kong ${action.tile}`;
    case "Pass":
      return `${action.seat} passes`;
    case "Win":
      return `${action.seat} declares mahjong (${action.kind})`;
    case "GoulashExchange":
      return `${action.seat} passes three tiles for the Goulash`;
    case "RequestReshuffle":
      return `${action.seat} asks for a reshuffle`;
    case "FalseMahJong":
      return `${action.seat} declares a false Mah Jong`;
    case "BouquetChoice":
      return `${action.seat} ${action.choice === "collect" ? "collects" : "keeps"} the ${action.bouquet} Bouquet`;
    case "Riichi":
      return `${action.seat} declares riichi, discarding ${action.tile}`;
    case "NineTerminals":
      return `${action.seat} ends the hand with nine terminals and honours`;
    case "ShowTenpai":
      return `${action.seat} ${action.show ? "shows a ready hand" : "is not ready"}`;
    default:
      return `${(action as Action).seat} ${(action as Action).type}`;
  }
}

/** Shared with bin/replay.ts: one printed line per public event. */
export function describeEvent(event: Event): string {
  switch (event.type) {
    case "Dealt":
      return `${event.seat} is dealt ${event.count} tiles`;
    case "Drew":
      return `${event.seat} draws ${event.tile}${event.end === "loose" ? " from the loose tiles" : ""}`;
    case "FlowerReplaced":
      return `${event.seat} replaces ${event.tile} with ${event.replacement}`;
    case "Discarded":
      return `${event.seat} discards ${event.tile}`;
    case "Promoted":
      return `${event.seat} takes the turn from ${event.from} (${event.kind})`;
    case "Claimed":
      return `${event.seat} claims ${event.kind} ${event.tiles.join(" ")} from ${event.from}`;
    case "KongDeclared":
      return `${event.seat} declares a ${event.kind} kong of ${event.tile}`;
    case "KongReplacementDrawn":
      return `${event.seat} draws the loose tile ${event.tile}`;
    case "KongRobbed":
      return `${event.by.join(" and ")} ${event.by.length === 1 ? "robs" : "rob"} ${event.seat}'s ${event.kind === "concealed" ? "concealed " : ""}kong of ${event.tile}`;
    case "FishingDeclared":
      return `${event.seat} announces fishing on ${event.wait.join(" ")} (${event.tier})`;
    case "FishingWithdrawn":
      return `${event.seat} takes the fish down`;
    case "BouquetDecided":
      return `${event.seat} ${event.choice === "collect" ? "collects the bonus for" : "keeps the doubles of"} the Bouquet of ${event.bouquet === "seasons" ? "Seasons" : "Flowers"}`;
    case "WinDeclared":
      return (
        `${event.seat} wins ${event.selfDrawn ? "self-drawn" : event.robbedKong === true ? `by robbing ${event.from}'s kong` : `on ${event.from}'s discard`}` +
        (event.tier === null
          ? ` with ${event.patternId} (${event.points} ${event.unit ?? "tai"})` // a style scored in tai or han has no tier
          : ` with ${event.patternId} (${event.tier}${event.points === null ? ", calculate" : ` ${event.points}`})`)
      );
    case "HandScored":
      if (event.tier === null) return `  score: ${event.patternName} — ${event.points} ${event.unit ?? "tai"}`;
      return (
        `  score: ${event.patternName} — ${event.tier}` +
        (event.points === null ? " (calculate)" : ` ${event.points}`)
      );
    case "Payments":
      return event.entries
        .map(
          (entry) =>
            `  ${entry.from} pays ${entry.to} ${entry.points === null ? "calculate" : entry.points} (${entry.reason})`,
        )
        .join("\n");
    case "GoulashExchanged":
      return `Goulash ${event.stage + 1}: ${event.a.seat} gives ${event.a.tiles.join(" ")}, ${event.b.seat} gives ${event.b.tiles.join(" ")}`;
    case "Reshuffled":
      return `${event.seat} asks for a reshuffle: hand ${event.hand} is dealt again`;
    case "DrawnHand":
      return `drawn hand: ${event.reason}`;
    case "NextDeal":
      return `next deal: hand ${event.hand}, dealer ${event.dealer}`;
    case "RiichiDeclared":
      return `${event.seat} declares ${event.double ? "double riichi" : "riichi"} with ${event.tile}`;
    case "RiichiStands":
      return `${event.seat}'s riichi stands: ${event.deposit} on the table`;
    case "DoraRevealed":
      return `dora indicator ${event.index + 1}: ${event.indicator}`;
    case "TenpaiShown":
      return event.tenpai ? `${event.seat} shows a ready hand: ${event.hand.join(" ")}` : `${event.seat} is not ready`;
    default:
      // A new event type must never break a log: name it rather than crash.
      return (event as Event).type;
  }
}

/** The text of `event` as `viewer` may read it: no other seat's hidden tile. */
export function describeForSeat(event: Event, viewer: Seat): string {
  switch (event.type) {
    case "Drew":
      if (event.seat === viewer) break;
      return `${event.seat} draws a tile${event.end === "loose" ? " from the loose tiles" : ""}`;
    case "FlowerReplaced":
      // The bonus tile goes face up on the table; its replacement does not.
      if (event.seat === viewer) break;
      return `${event.seat} sets aside ${event.tile} and draws a replacement`;
    case "KongReplacementDrawn":
      if (event.seat === viewer) break;
      return `${event.seat} draws a loose tile`;
    case "GoulashExchanged": {
      const own = [event.a, event.b].find((side) => side.seat === viewer);
      const other = [event.a, event.b].find((side) => side.seat !== viewer);
      if (own === undefined || other === undefined) {
        return `Goulash ${event.stage + 1}: ${event.a.seat} and ${event.b.seat} exchange three tiles`;
      }
      // You know what you gave and what you received; nobody else's tiles.
      return `Goulash ${event.stage + 1}: you give ${own.tiles.join(" ")} to ${other.seat} and receive ${other.tiles.join(" ")}`;
    }
    case "FishingDeclared":
      // The table sees the fish, not the wait (C p. 55).
      if (event.seat === viewer) break;
      return `${event.seat} is fishing`;
    default:
      break;
  }
  return describeEvent(event);
}
