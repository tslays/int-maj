/**
 * The 3D table's discard pinwheel: however long the hand runs, no two
 * discards overlap, every discard stays inside the walls, and none covers the
 * centre console. `app/src/layout.ts` is plain numbers, so this needs no
 * browser.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CONSOLE_TOP, RIICHI_STICK, STICK_SLOT, SIDEWAYS_EXTRA, breakFor, DRAWN_SLIDE, handTileStart, wallLook, wallPlan, discardRect, discardSlot, frameRect, handRects, latestPlate, pondExtent, pondPad, meldLayout, ROUND_LAYER, roundLayersWanted, roundLayerZ, handTiles, meldRects, claimsSeatAt, OWN_LANE_NEAR, TABLE, wallRects, WALL_INNER, W, H, EVEN_WALLS, wallStacksFor, wallTileCount, breakStyle, wallStanding, wallReserve, RESERVE_GAP, type WallStacks } from "../../app/src/layout.ts";

interface Rect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const EPSILON = 1e-6;
/** Half a tile's thickness: a standing hand reaches this far from its line. */
const D_HALF = 0.39;
// A whole hand rarely gives a seat more than about 23 discards; the corner
// row has room for 29 before it would reach the wall.
const MOST = 29;

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.minX < b.maxX - EPSILON &&
    b.minX < a.maxX - EPSILON &&
    a.minZ < b.maxZ - EPSILON &&
    b.minZ < a.maxZ - EPSILON
  );
}

const all: { rel: number; index: number; rect: Rect }[] = [];
for (let rel = 0; rel < 4; rel++) {
  for (let index = 0; index < MOST; index++) all.push({ rel, index, rect: discardRect(rel, index) });
}

/** One tile place from `meldLayout`. */
interface Spot {
  x: number;
  z: number;
  level: number;
  group: number;
}

describe("3D table discard layout", () => {
  it("never overlaps two discards, within a seat or between seats", () => {
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        assert.equal(
          overlaps(all[i]!.rect, all[j]!.rect),
          false,
          `seat ${all[i]!.rel} discard ${all[i]!.index + 1} overlaps seat ${all[j]!.rel} discard ${all[j]!.index + 1}`,
        );
      }
    }
  });

  it("keeps every discard inside the walls and off the console", () => {
    const console: Rect = {
      minX: -TABLE.CENTER_HALF,
      maxX: TABLE.CENTER_HALF,
      minZ: -TABLE.CENTER_HALF,
      maxZ: TABLE.CENTER_HALF,
    };
    for (const { rel, index, rect } of all) {
      const label = `seat ${rel} discard ${index + 1}`;
      assert.ok(Math.max(Math.abs(rect.minX), Math.abs(rect.maxX)) <= WALL_INNER, `${label} reaches the wall`);
      assert.ok(Math.max(Math.abs(rect.minZ), Math.abs(rect.maxZ)) <= WALL_INNER, `${label} reaches the wall`);
      assert.equal(overlaps(rect, console), false, `${label} covers the console`);
    }
  });

  it("fills three rows of six, then runs the fourth row on to the right", () => {
    const first = discardSlot(0);
    const sixth = discardSlot(5);
    const seventh = discardSlot(6);
    assert.ok(sixth.x > first.x && Math.abs(sixth.z - first.z) < EPSILON, "a row runs left to right");
    assert.ok(seventh.z > first.z && Math.abs(seventh.x - first.x) < EPSILON, "the next row starts below");
    const nineteenth = discardSlot(18);
    const twentyFifth = discardSlot(24);
    assert.ok(Math.abs(twentyFifth.z - nineteenth.z) < EPSILON, "the fourth row stays one row");
    assert.ok(twentyFifth.x > discardSlot(17).x, "and continues past the sixth column");
  });

  it("keeps the walls clear of each other and of the opponents' hands", () => {
    assert.ok(TABLE.WALL_R >= TABLE.WALL_STACKS / 2 + H / 2, "pinwheel walls touch at the corners");
    // Singapore's long walls (19 stacks) still clear the corners.
    assert.ok(TABLE.WALL_R >= 19 / 2 + H / 2, "a 19-stack wall reaches the next wall");
    assert.ok(TABLE.HAND_Z - D_HALF > TABLE.WALL_R + H / 2, "a hand stands on its wall");
    assert.ok(TABLE.HAND_Z + 0.2 + (H / 2) < TABLE.TABLE_HALF, "a meld hangs over the rail");
    assert.ok(W > 0);
  });

  it("lays every seat's melds in its wall's lane, clear of walls, hands, discards and other melds", () => {
    // Groups as the table lays them: [bonus tiles?, melds...], with the hand that is left.
    const hands: { groups: number[]; bonusFirst: boolean; hand: number; fish?: boolean }[] = [
      { groups: [3], bonusFirst: false, hand: 10 },
      { groups: [2, 3], bonusFirst: true, hand: 10 },
      { groups: [3, 3], bonusFirst: false, hand: 7 },
      { groups: [4, 3, 3, 3], bonusFirst: true, hand: 4 },
      // Flowers and four melds are five groups, the case that needs a third row beside a full wall.
      { groups: [2, 3, 3, 3, 3], bonusFirst: true, hand: 1 },
      { groups: [4, 3, 3, 3, 3], bonusFirst: true, hand: 1 },
      { groups: [8, 4, 4, 4, 4], bonusFirst: true, hand: 1 },
      // With the pile a fishing bot's fish takes two more slots after its melds (never yours).
      { groups: [3, 3, 3, 2], bonusFirst: false, hand: 4, fish: true },
      // Every bonus tile and four pungs: a kong lies three tiles wide, so four kongs take no more room.
      { groups: [8, 3, 3, 3, 3, 2], bonusFirst: true, hand: 1, fish: true },
      // Singapore: eight flowers and four animals are one group of twelve (with four kongs too: each lies three wide).
      { groups: [12, 3, 3, 3, 3], bonusFirst: true, hand: 1 },
    ];
    // The wall never slides: stacks vanish where they stand, so what is left
    // can be the right end, a run in the middle or the left end alone. The
    // lane is bounded by the highest slot still standing (`wallExtent`).
    const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
    const standing: { name: string; slots: number[] }[] = [
      { name: "all 18", slots: range(0, 18) },
      { name: "right 16", slots: range(0, 16) },
      { name: "right 14", slots: range(0, 14) },
      { name: "right 12", slots: range(0, 12) },
      { name: "right 6", slots: range(0, 6) },
      { name: "middle 3-9", slots: range(3, 9) },
      { name: "left 12-18", slots: range(12, 18) },
      { name: "gapped 0-2 and 8-10", slots: [0, 1, 2, 8, 9, 10] },
      { name: "none", slots: [] },
    ];
    // Where the left end of the hand meets your lane's camera line after 1-4 claims, measured with the app's own cameras
    // (`handLeftAtLane`): a portrait phone or an iPad, and a landscape phone, whose hand reaches furthest.
    const reaches: { screen: string; at: (claims: number) => number | undefined }[] = [
      { screen: "no hand reach", at: () => undefined },
      { screen: "portrait", at: (claims) => [-12.4, -9.4, -6.4, -3.4][claims - 1] },
      { screen: "landscape", at: (claims) => [-20.3, -15.4, -10.4, -5.5][claims - 1] },
    ];
    // Western's four walls of 18, and Singapore's 19, 18, 19, 18 from the dealer (S-013), the dealer near or beside you.
    const builds: { build: string; stacks: WallStacks }[] = [
      { build: "western", stacks: EVEN_WALLS },
      { build: "singapore, dealer near", stacks: wallStacksFor("singapore", 0) },
      { build: "singapore, dealer right", stacks: wallStacksFor("singapore", 1) },
    ];
    for (const { build, stacks } of builds) {
    for (const { name, slots: listed } of standing) {
     // A whole wall is as long as that seat's wall.
     const slotsOf = (rel: number) => (name === "all 18" ? range(0, stacks[rel]!) : listed);
     const extentOf = (rel: number) => (slotsOf(rel).length === 0 ? 0 : Math.max(...slotsOf(rel)) + 1);
     for (const reach of reaches) {
      for (const { groups, bonusFirst, hand, fish } of hands) {
        // Twelve bonus tiles are Singapore's (eight flowers, four animals); a Western seat has at most eight.
        if (groups[0] === 12 && build === "western") continue;
        const claims = groups.length - (bonusFirst ? 1 : 0) - (fish ? 1 : 0);
        const handLeft = claims >= 1 ? reach.at(Math.min(claims, 4)) : undefined;
        const label = `${build}, wall ${name}, ${reach.screen}, groups ${groups.join("+")}`;
        const melds: { rel: number; rect: Rect }[] = [];
        const solid: { what: string; rect: Rect }[] = [];
        for (let rel = 0; rel < 4; rel++) {
          const laid = fish && rel === 0 ? groups.slice(0, -1) : groups;
          for (const rect of meldRects(rel, laid, extentOf(rel), hand, { bonusFirst, walls: stacks, ...(handLeft === undefined ? {} : { handLeft }) })) melds.push({ rel, rect });
          for (const rect of wallRects(rel, slotsOf(rel), stacks[rel])) solid.push({ what: `seat ${rel} wall`, rect });
          for (const rect of handRects(rel, hand)) solid.push({ what: `seat ${rel} hand`, rect });
        }
        for (const discard of all) solid.push({ what: `seat ${discard.rel} discard ${discard.index + 1}`, rect: discard.rect });
        for (const meld of melds) {
          const edge = TABLE.TABLE_HALF - 0.05;
          assert.ok(
            Math.max(Math.abs(meld.rect.minX), Math.abs(meld.rect.maxX), Math.abs(meld.rect.minZ), Math.abs(meld.rect.maxZ)) <= edge,
            `${label}: seat ${meld.rel} melds leave the table`,
          );
          for (const thing of solid) {
            assert.equal(overlaps(meld.rect, thing.rect), false, `${label}: seat ${meld.rel} melds cover ${thing.what}`);
          }
        }
        // A tap on any part of a seat's melds opens the claims sheet on that seat.
        const centres = melds.map((meld) => ({ rel: meld.rel, x: (meld.rect.minX + meld.rect.maxX) / 2, z: (meld.rect.minZ + meld.rect.maxZ) / 2 }));
        for (const meld of centres) {
          for (const [dx, dz] of [[0, 0], [-0.3, -0.3], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3]] as const) {
            assert.equal(claimsSeatAt(meld.x + dx, meld.z + dz, centres), meld.rel, `${label}: a tap on seat ${meld.rel}'s melds asks for another seat`);
          }
        }
        for (let i = 0; i < melds.length; i++) {
          for (let j = i + 1; j < melds.length; j++) {
            if (melds[i]!.rel === melds[j]!.rel) {
              assert.equal(overlaps(melds[i]!.rect, melds[j]!.rect), false, `${label}: seat ${melds[i]!.rel} melds overlap each other`);
            } else {
              assert.equal(overlaps(melds[i]!.rect, melds[j]!.rect), false, `${label}: seats ${melds[i]!.rel} and ${melds[j]!.rel} melds touch`);
            }
          }
        }
        // Below the camera line lies only what the hand leaves free: left of its end, and never without knowing it.
        for (const meld of melds) {
          if (meld.rel !== 0 || meld.rect.maxZ <= OWN_LANE_NEAR + 1e-6) continue;
          assert.ok(handLeft !== undefined && meld.rect.maxX <= handLeft - 0.5 + 1e-6, `${label}: a meld below the camera line reaches the hand (${meld.rect.maxX} against ${handLeft})`);
        }
      }
     }
    }
    }
  });

  it("starts in the left-hand corner and grows to the right, bonus tiles first", () => {
    // Once some of the wall in front of the player is used, the lane has room.
    const one = meldLayout([3], 12, 10).tiles;
    const two = meldLayout([3, 3], 12, 7).tiles;
    assert.ok(one[0]!.x < -12, "the first meld lies in the corner on the player's left");
    assert.deepEqual(two.slice(0, 3), one, "an earlier meld never moves when another is made");
    assert.ok(two[3]!.x > two[2]!.x, "the next meld goes to its right");
    const zs = (laid: { tiles: Spot[] }) => new Set(laid.tiles.map((t: Spot) => t.z)).size;
    assert.equal(zs(meldLayout([3, 3], 18, 7)), 1, "two melds beside a full wall are still one row");
    for (const rel of [1, 2, 3]) {
      assert.equal(zs(meldLayout([8, 4, 4, 4, 4], 0, 1, { bonusFirst: true, rel })), 1, "the other seats' lanes never wrap");
    }
    const withBonus = meldLayout([2, 3], 6, 10, { bonusFirst: true });
    const plain = meldLayout([2, 3], 6, 10);
    assert.ok(withBonus.tiles[2]!.x - withBonus.tiles[1]!.x > plain.tiles[2]!.x - plain.tiles[1]!.x, "a wider space after the bonus tiles");
    assert.ok(meldLayout([3, 3, 3, 3], 6, 1).scale >= 0.85, "four pungs stay large");
  });

  it("starts a second row for your own melds when the wall keeps the lane short, and never otherwise", () => {
    const rows = (sizes: number[], extent: number, options = {}) => {
      const laid = meldLayout(sizes, extent, 5, options);
      return { scale: laid.scale as number, tiles: laid.tiles as Spot[], zs: ([...new Set(laid.tiles.map((t: Spot) => t.z as number))] as number[]).sort((a: number, b: number) => a - b) };
    };
    // Beside a full wall the third claim used to shrink the row to a half; now it starts a second row.
    const three = rows([3, 3, 3], 18);
    assert.equal(three.zs.length, 2, "a third meld beside a full wall goes on a second row");
    assert.ok(three.scale >= 0.7, `the tiles stay large (${three.scale})`);
    assert.ok(rows([3, 3, 3, 3], 18).scale >= 0.7, "four pungs beside a full wall stay large");
    assert.ok(rows([3, 3, 3, 3], 18).scale > 0.52 + 0.2, "much larger than the one row they shared before");
    assert.equal(rows([3, 3, 3], 8).zs.length, 1, "a lane with room keeps a single row");
    assert.equal(rows([3, 3, 3, 3], 14).zs.length, 1, "a second row only starts when it clearly helps");
    // The groups run in order: the first row first, left to right, and a group is never split.
    const order = three.tiles;
    assert.deepEqual(order.map((t) => t.group), [0, 0, 0, 1, 1, 1, 2, 2, 2]);
    const upper = order.filter((t) => t.z === three.zs[0]);
    const lower = order.filter((t) => t.z === three.zs[1]);
    assert.ok(upper.length > 0 && lower.length > 0 && Math.max(...upper.map((t) => t.group)) < Math.min(...lower.map((t) => t.group)), "earlier groups fill the first row");
    // A kong keeps its raised fourth tile in either row.
    const kongs = rows([4, 4, 4], 18, { kongs: [0, 1, 2] });
    assert.equal(kongs.tiles.filter((t) => t.level === 1).length, 3);
    // Only your own lane: it takes no more room than before, by the camera's line and clear of the pond.
    for (const sizes of [[3, 3, 3], [4, 3, 3, 3], [2, 3, 3, 3], [8, 4, 4]]) {
      const laid = meldLayout(sizes, 18, 1, { bonusFirst: sizes[0] === 2 || sizes[0] === 8, kongs: [1, 2, 3] });
      const rects = meldRects(0, sizes, 18, 1, { bonusFirst: sizes[0] === 2 || sizes[0] === 8, kongs: [1, 2, 3] }) as Rect[];
      assert.ok(Math.max(...rects.map((r) => r.maxZ)) <= TABLE.WALL_R + 0.6 + (H * 0.9) / 2 + 1e-9, `${sizes}: the lanes stay above the hand strip (${laid.scale})`);
      assert.ok(Math.min(...rects.map((r) => r.minZ)) >= discardRect(0, 18).maxZ, `${sizes}: the lane stays clear of the fourth discard row`);
    }
  });

  it("lays Riichi sets by their shape without covering a wall, a hand, a discard or another set, even four added kans", () => {
    const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
    const upright = { turned: false, over: false };
    const turned = { turned: true, over: false };
    const added = { turned: true, over: true };
    // Chi (the called tile first), pon from across, called kan from the right, added kan, closed kan.
    const shapesOf: Record<string, readonly { turned: boolean; over: boolean }[]> = {
      chi: [turned, upright, upright],
      pon: [upright, turned, upright],
      kan: [upright, upright, upright, turned],
      added: [upright, upright, added],
      closed: [upright, upright, upright, upright],
    };
    const reaches = [undefined, (claims: number) => [-12.4, -9.4, -6.4, -3.4][claims - 1], (claims: number) => [-20.3, -15.4, -10.4, -5.5][claims - 1]];
    const mixes: string[][] = [["added", "added", "added", "added"], ["chi", "pon", "kan", "added"], ["closed", "added", "chi", "pon"], ["pon"], ["added"], ["kan", "closed"]];
    for (const stacks of [EVEN_WALLS, wallStacksFor("riichi", 0)]) {
      for (const extent of [stacks[0]!, 8, 0]) {
        for (const reach of reaches) {
          for (const mix of mixes) {
            const shapes = mix.map((name) => shapesOf[name]!);
            const sizes = shapes.map((shape) => shape.length + (shape.some((column) => column.over) ? 1 : 0));
            const handLeft = reach?.(mix.length);
            const label = `${mix.join("+")}, wall ${extent}, hand ${handLeft}`;
            const melds: { rel: number; rect: Rect }[] = [];
            const solid: { what: string; rect: Rect }[] = [];
            for (let rel = 0; rel < 4; rel++) {
              for (const rect of meldRects(rel, sizes, rel === 0 ? extent : stacks[rel]!, 13 - 3 * mix.length, { shapes, walls: stacks, ...(handLeft === undefined ? {} : { handLeft }) })) melds.push({ rel, rect });
              for (const rect of wallRects(rel, range(0, rel === 0 ? extent : stacks[rel]!), stacks[rel])) solid.push({ what: `seat ${rel} wall`, rect });
              for (const rect of handRects(rel, 13 - 3 * mix.length)) solid.push({ what: `seat ${rel} hand`, rect });
            }
            for (const discard of all) solid.push({ what: `seat ${discard.rel} discard ${discard.index + 1}`, rect: discard.rect });
            for (const meld of melds) {
              assert.ok(Math.max(Math.abs(meld.rect.minX), Math.abs(meld.rect.maxX), Math.abs(meld.rect.minZ), Math.abs(meld.rect.maxZ)) <= TABLE.TABLE_HALF - 0.05, `${label}: seat ${meld.rel} sets leave the table`);
              for (const thing of solid) assert.equal(overlaps(meld.rect, thing.rect), false, `${label}: seat ${meld.rel} sets cover ${thing.what}`);
            }
            for (let i = 0; i < melds.length; i++) {
              for (let j = i + 1; j < melds.length; j++) assert.equal(overlaps(melds[i]!.rect, melds[j]!.rect), false, `${label}: seat ${melds[i]!.rel} and ${melds[j]!.rel} sets touch`);
            }
          }
        }
      }
    }
  });

  it("puts a sideways tile where the shape says, keeping the row's near edge, and an added kan's tile beside it", () => {
    const shapes = [[{ turned: false, over: false }, { turned: true, over: false }, { turned: false, over: false }], [{ turned: false, over: false }, { turned: false, over: false }, { turned: true, over: true }]];
    const laid = meldLayout([3, 4], 18, 7, { shapes, rel: 1 });
    const tiles = laid.tiles as (Spot & { turned: boolean; index: number })[];
    const pon = tiles.filter((tile) => tile.group === 0);
    assert.deepEqual(pon.map((tile) => tile.turned), [false, true, false]);
    assert.equal(pon[0]!.z, pon[2]!.z, "upright tiles share a line");
    assert.ok(Math.abs(pon[1]!.z + (W * laid.scale) / 2 - (pon[0]!.z + (H * laid.scale) / 2)) < 1e-9, "the sideways tile keeps the row's near edge");
    // The sideways tile takes a tile's height of the row, so its neighbours are further apart than plain tiles are.
    assert.ok(pon[2]!.x - pon[0]!.x > 2 * (W + 0.03) * laid.scale + 1e-9);
    const added = tiles.filter((tile) => tile.group === 1);
    assert.deepEqual(added.map((tile) => tile.turned), [false, false, true, true]);
    assert.equal(added[2]!.x, added[3]!.x, "the added tile lies beside the called one, in the same column");
    assert.ok(Math.abs(added[2]!.z - added[3]!.z - W * laid.scale) < 1e-9, "one tile's width further in");
  });

  it("starts a third row when flowers and four melds still leave the tiles small beside a full wall", () => {
    const laidOut = (sizes: number[], extent: number, options = {}) => {
      const laid = meldLayout(sizes, extent, 1, options);
      const tiles = laid.tiles as Spot[];
      return { scale: laid.scale as number, tiles, zs: ([...new Set(tiles.map((t) => t.z))] as number[]).sort((a, b) => a - b) };
    };
    // The flowers' group and its wider gap used to leave two rows at about half size (0.54, 0.52, 0.42).
    for (const [sizes, was] of [[[2, 3, 3, 3, 3], 0.54], [[4, 3, 3, 3, 3], 0.52], [[8, 3, 3, 3, 3], 0.42]] as const) {
      const laid = laidOut([...sizes], 18, { bonusFirst: true });
      assert.equal(laid.zs.length, 3, `${sizes}: flowers and four melds go on three rows`);
      assert.ok(laid.scale >= was + 0.1, `${sizes}: ${laid.scale} is clearly larger than the two rows' ${was}`);
    }
    assert.ok(laidOut([2, 3, 3, 3, 3], 18, { bonusFirst: true }).scale >= 0.69, "flowers and four melds stay near the second row's size");
    assert.ok(laidOut([4, 4, 4, 4, 4], 18, { bonusFirst: true, kongs: [1, 2, 3, 4] }).scale >= 0.69, "four kongs too");
    // Only when it clearly helps: what two rows already lay at their best size stays on two rows.
    for (const [sizes, options] of [[[3, 3, 3], {}], [[3, 3, 3, 3], {}], [[2, 3, 3, 3], { bonusFirst: true }]] as const) {
      assert.equal(laidOut([...sizes], 18, options).zs.length, 2, `${sizes} stay on two rows`);
    }
    // Groups run in order and are never split: the top row first, left to right.
    const order = laidOut([4, 3, 3, 3, 3], 18, { bonusFirst: true });
    assert.deepEqual(order.tiles.map((t) => t.group), [0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]);
    const rowOf = (group: number) => order.zs.indexOf(order.tiles.find((t) => t.group === group)!.z);
    for (let group = 0; group < 5; group++) {
      assert.equal(new Set(order.tiles.filter((t) => t.group === group).map((t) => t.z)).size, 1, `group ${group} stays on one row`);
      if (group > 0) assert.ok(rowOf(group) >= rowOf(group - 1), `group ${group} is not above the one before`);
    }
    // The top row stops short of the left-hand seat's pond (its fourth row starts at x = -10), and every row keeps its distance from that seat's wall.
    for (const extent of [14, 15, 16, 17, 18]) {
      for (const [sizes, options] of [[[2, 3, 3, 3, 3], {}], [[4, 3, 3, 3, 3], {}], [[8, 3, 3, 3, 3], {}], [[8, 4, 4, 4, 4], { kongs: [1, 2, 3, 4] }]] as const) {
        const laid = laidOut([...sizes], extent, { bonusFirst: true, ...options });
        if (laid.zs.length < 3) continue;
        const top = laid.tiles.filter((t) => t.z === laid.zs[0]);
        const topEnd = Math.max(...top.map((t) => t.x + (W * laid.scale) / 2));
        assert.ok(topEnd < discardRect(3, 18).minX, `${sizes} at ${extent}: the top row ends before the left seat's fourth discard row`);
        const farEdge = (laid.zs[0] as number) - (H * laid.scale) / 2;
        const wallEnd = Math.max(...(wallRects(3, Array.from({ length: 18 }, (_, slot) => slot)) as Rect[]).map((r) => r.maxZ));
        assert.ok(farEdge > wallEnd + 0.2, `${sizes} at ${extent}: the top row keeps its distance from the left seat's wall (${farEdge} against ${wallEnd})`);
      }
    }
  });

  it("uses the felt the hand leaves free as claims shrink it: after one, two, three and four claims", () => {
    // Every claim takes three tiles from the hand: 14 on your turn, then 11, 8, 5 and 2.
    assert.deepEqual([0, 1, 2, 3, 4].map(handTiles), [14, 11, 8, 5, 2]);
    // Where that hand's left end meets the lane's camera line, per screen (see the proof above): the further right, the more felt is free.
    const screens = {
      portrait: [-12.4, -9.4, -6.4, -3.4],
      landscape: [-20.3, -15.4, -10.4, -5.5],
    };
    const lane = (claims: number, flowers: number, handLeft: number | undefined, extent = 18) => {
      const groups = [...(flowers > 0 ? [flowers] : []), ...Array(claims).fill(3)];
      const laid = meldLayout(groups, extent, handTiles(claims), { bonusFirst: flowers > 0, ...(handLeft === undefined ? {} : { handLeft }) });
      const tiles = laid.tiles as Spot[];
      const below = tiles.filter((t) => t.z + (H * laid.scale) / 2 > OWN_LANE_NEAR + 1e-6);
      return { scale: laid.scale as number, rows: new Set(tiles.map((t) => t.z)).size, below, tiles };
    };
    for (const flowers of [0, 2, 4]) {
      for (let claims = 1; claims <= 4; claims++) {
        const blind = lane(claims, flowers, undefined);
        assert.equal(blind.below.length, 0, "without the hand's reach nothing lies below the camera line");
        for (const [screen, ends] of Object.entries(screens)) {
          const aware = lane(claims, flowers, ends[claims - 1]);
          const label = `${flowers} flowers, ${claims} claims, ${screen}`;
          assert.ok(aware.scale >= blind.scale - 1e-9, `${label}: free felt never makes the tiles smaller`);
          for (const tile of aware.below) assert.ok(tile.x + (W * aware.scale) / 2 <= ends[claims - 1]! - 0.5 + 1e-6, `${label}: a tile below the line reaches the hand`);
        }
      }
    }
    // A portrait screen's hand has left the lane after two claims: flowers and two melds, or three melds, go back to nearly full size.
    assert.ok(lane(2, 2, screens.portrait[1]).scale >= 0.85 && lane(2, 2, screens.portrait[1]).below.length > 0, "flowers and two melds, portrait");
    assert.ok(lane(3, 0, screens.portrait[2]).scale >= 0.85, "three melds, portrait");
    assert.ok(lane(4, 4, screens.portrait[3]).scale >= 0.85, "flowers and four melds, portrait");
    // A landscape screen's hand still covers the lane after two claims, and frees it from the third on.
    assert.equal(lane(2, 2, screens.landscape[1]).below.length, 0, "two claims on a landscape screen: still hidden");
    assert.deepEqual(lane(2, 2, screens.landscape[1]).tiles.map((t) => [t.x, t.z]), lane(2, 2, undefined).tiles.map((t) => [t.x, t.z]));
    assert.ok(lane(4, 2, screens.landscape[3]).scale >= 0.85, "four claims, landscape");
    assert.ok(lane(3, 4, screens.landscape[2]).scale >= lane(3, 4, undefined).scale + 0.1, "three claims with flowers, landscape: clearly larger");
    // The first row keeps its place beside the wall; the rows below hang from it.
    const hung = lane(3, 0, screens.portrait[2]);
    assert.equal(Math.min(...hung.tiles.map((t) => t.z)), TABLE.WALL_R + 0.6, "the first row lies where a single row does");
    // Rows below the wall's front may run past the wall's end: only the hand stops them.
    const wide = lane(4, 4, screens.portrait[3]);
    assert.ok(wide.below.length > 0 && Math.max(...wide.below.map((t) => t.x)) > -9.43, "flowers and four melds: a lower row runs on past the wall's left end");
  });

  it("gives a fishing bot's fish two more slots after its last meld, on the table", () => {
    // With the pile, a bot that has shown its fish has it in its lane as a group of two.
    for (const rel of [1, 2, 3]) {
      for (const [groups, bonusFirst] of [[[2], false], [[3, 2], false], [[8, 4, 4, 4, 4, 2], true]] as const) {
        const lane = meldLayout([...groups], 0, 1, { bonusFirst, rel, kongs: bonusFirst ? [1, 2, 3, 4] : [] });
        const fish = lane.tiles.slice(-2);
        assert.ok(fish.every((t: Spot) => t.group === groups.length - 1), "the fish is the lane's last group");
        assert.ok(lane.tiles.slice(0, -2).every((t: Spot) => t.x < fish[0]!.x), "the fish lies after every meld");
        const rect = meldRects(rel, [...groups], 0, 1, { bonusFirst, kongs: bonusFirst ? [1, 2, 3, 4] : [] }).at(-1)!;
        const edge = TABLE.TABLE_HALF - 0.05;
        assert.ok(Math.max(Math.abs(rect.minX), Math.abs(rect.maxX), Math.abs(rect.minZ), Math.abs(rect.maxZ)) <= edge, "the fish stays on the table");
      }
    }
  });

  it("lays a kong as a pung with the fourth tile on top of the middle one", () => {
    const kong = meldLayout([4], 12, 10, { kongs: [0] }).tiles;
    const pung = meldLayout([3], 12, 10).tiles;
    assert.deepEqual(kong.map((t: Spot) => t.level), [0, 0, 0, 1]);
    assert.equal(kong[3]!.x, kong[1]!.x, "the fourth tile lies over the middle tile");
    assert.equal(kong[3]!.z, kong[1]!.z);
    assert.deepEqual(kong.slice(0, 3).map(({ x, z }: Spot) => ({ x, z })), pung.map(({ x, z }: Spot) => ({ x, z })), "it takes the room of a pung");
    const next = meldLayout([4, 3], 12, 7, { kongs: [0] }).tiles;
    const afterPung = meldLayout([3, 3], 12, 7).tiles;
    assert.equal(next[4]!.x, afterPung[3]!.x, "the next meld follows as after a pung");
  });

  it("keeps the pond pads apart, inside the walls and under the first three rows' tiles only", () => {
    const pads = [0, 1, 2, 3].map((rel) => ({ rel, rect: frameRect(rel, pondPad()) }));
    for (const pad of pads) {
      assert.ok(Math.max(Math.abs(pad.rect.minX), Math.abs(pad.rect.maxX), Math.abs(pad.rect.minZ), Math.abs(pad.rect.maxZ)) <= WALL_INNER, `pad ${pad.rel} reaches a wall`);
      for (const other of pads) if (other.rel > pad.rel) assert.equal(overlaps(pad.rect, other.rect), false, `pads ${pad.rel} and ${other.rel} touch`);
      for (let index = 0; index < 18; index++) {
        const tile = discardRect(pad.rel, index);
        assert.ok(tile.minX >= pad.rect.minX - 0.2 && tile.maxX <= pad.rect.maxX + 0.2 && tile.minZ >= pad.rect.minZ - 0.2 && tile.maxZ <= pad.rect.maxZ + 0.2, `discard ${index + 1} of seat ${pad.rel} stands on its pad`);
      }
    }
  });

  it("lays the latest-discard plate round its tile, away from every other pond", () => {
    for (let rel = 0; rel < 4; rel++) {
      for (let index = 0; index < MOST; index++) {
        const plate = frameRect(rel, latestPlate(index));
        const tile = discardRect(rel, index);
        assert.ok(plate.minX < tile.minX && plate.maxX > tile.maxX && plate.minZ < tile.minZ && plate.maxZ > tile.maxZ, "the plate frames its tile");
        const edge = Math.max(Math.abs(plate.minX), Math.abs(plate.maxX), Math.abs(plate.minZ), Math.abs(plate.maxZ));
        assert.ok(edge <= WALL_INNER + 0.2, `plate ${index + 1} of seat ${rel} stays on the felt inside the walls`);
        const consoleSquare = { minX: -TABLE.CENTER_HALF, maxX: TABLE.CENTER_HALF, minZ: -TABLE.CENTER_HALF, maxZ: TABLE.CENTER_HALF };
        assert.equal(overlaps(plate, consoleSquare), false, `plate ${index + 1} of seat ${rel} lies on the console`);
        for (const other of all) {
          if (other.rel === rel && other.index === index) continue;
          if (other.rel === rel) continue;
          // At a corner the margin may slide under a neighbour's tile (flat on the felt, hidden), no further.
          const core = { minX: other.rect.minX + 0.13, maxX: other.rect.maxX - 0.13, minZ: other.rect.minZ + 0.13, maxZ: other.rect.maxZ - 0.13 };
          assert.equal(overlaps(plate, core), false, `plate ${index + 1} of seat ${rel} reaches seat ${other.rel}'s discard ${other.index + 1}`);
        }
      }
    }
  });
});

describe("wall draw (I p. 18-19 rules 6-8, p. 62)", () => {
  const key = (t: { rel: number; slot: number; level: number }) => `${t.rel}:${t.slot}:${t.level}`;
  type Plan = ReturnType<typeof wallPlan>;

  it("covers all 144 tiles exactly once: the lifted stack and the rest of the ring", () => {
    for (const count of [2, 7, 12]) {
      const plan = wallPlan(2, count);
      const keys = new Set([
        ...plan.tiles.map(key),
        `${plan.lifted!.rel}:${plan.lifted!.slot}:0`,
        `${plan.lifted!.rel}:${plan.lifted!.slot}:1`,
      ]);
      assert.equal(keys.size, 144, `count ${count}`);
      assert.equal(plan.tiles.length, 142);
    }
  });

  it("covers Singapore's 148 tiles: 19 stacks for the dealer and opposite, 18 for the others (S-013)", () => {
    for (const dealer of [0, 1, 2, 3]) {
      const walls = wallStacksFor("singapore", dealer);
      assert.equal(wallTileCount(walls), 148);
      assert.equal(walls[dealer], 19);
      assert.equal(walls[(dealer + 2) % 4], 19);
      assert.equal(walls[(dealer + 1) % 4], 18);
      for (const builder of [0, 1, 2, 3]) {
        // Three dice: 3 to 18, the break between two stacks and nothing lifted (S-014).
        for (const count of [3, 11, 18]) {
          const plan = wallPlan(builder, count, walls, { lift: false });
          assert.equal(plan.lifted, null);
          const keys = new Set(plan.tiles.map(key));
          assert.equal(keys.size, 148, `dealer ${dealer}, builder ${builder}, count ${count}`);
          assert.equal(plan.tiles.length, 148);
          for (const tile of plan.tiles) assert.ok(tile.slot < walls[tile.rel]!, "every stack lies on its own wall");
        }
      }
    }
    assert.equal(wallTileCount(wallStacksFor("western", 2)), 144);
  });

  it("lifts the stack counted from the right-hand end and draws from just left of it, top tile first", () => {
    // Ten stacks counted from the right: slot 9 is the stack "10" of the book's detail.
    const plan = wallPlan(0, 10);
    assert.deepEqual(plan.lifted, { rel: 0, slot: 9 });
    assert.deepEqual(plan.tiles.slice(0, 4), [
      { rel: 0, slot: 10, level: 1 },
      { rel: 0, slot: 10, level: 0 },
      { rel: 0, slot: 11, level: 1 },
      { rel: 0, slot: 11, level: 0 },
    ]);
  });

  it("runs left to the wall's end, then into the wall on the builder's left", () => {
    const plan = wallPlan(0, 10);
    // 8 stacks remain left of the break: 16 tiles, then the next wall at its right end.
    assert.deepEqual(plan.tiles[15], { rel: 0, slot: 17, level: 0 });
    assert.deepEqual(plan.tiles[16], { rel: 3, slot: 0, level: 1 });
    // The left-hand neighbour of rel 1 is rel 0 (play runs E, S, W, N anticlockwise).
    assert.equal(wallPlan(1, 5).tiles[26]!.rel, 0);
  });

  it("ends beside the break on its right: that is where the replacements start", () => {
    const plan = wallPlan(0, 10);
    assert.deepEqual(plan.tiles.at(-1), { rel: 0, slot: 8, level: 0 });
    assert.deepEqual(plan.tiles.at(-2), { rel: 0, slot: 8, level: 1 });
  });

  /** The marker column and the height the whole wall shows at `r` replacements taken. */
  const look = (plan: Plan, r: number, front = 53) => {
    const held = 2 - (r % 2);
    const l = wallLook(plan, front, r, held);
    const m = l.markers;
    assert.equal(m.length, held);
    assert.ok(m.every((t: { rel: number; slot: number }) => t.rel === m[0]!.rel && t.slot === m[0]!.slot), "both loose tiles share one column");
    const standing = plan.tiles.slice(l.goneHead, plan.tiles.length - l.goneTail);
    const heights = new Map<string, number>();
    for (const t of standing) heights.set(`${t.rel}:${t.slot}`, (heights.get(`${t.rel}:${t.slot}`) ?? 0) + 1);
    for (const t of m) heights.set(`${t.rel}:${t.slot}`, (heights.get(`${t.rel}:${t.slot}`) ?? 0) + 1);
    return { rel: m[0]!.rel, slot: m[0]!.slot, high: heights.get(`${m[0]!.rel}:${m[0]!.slot}`)!, heights };
  };

  it("puts both loose tiles on the dead wall's column touching the break: 4 high at the start (#60)", () => {
    const plan = wallPlan(0, 10); // break at slot 9: the column touching it is slot 8
    const got = look(plan, 0);
    assert.deepEqual([got.rel, got.slot, got.high], [0, 8, 4]);
    assert.deepEqual(wallLook(plan, 53, 0, 2).markers, [
      { which: "far", rel: 0, slot: 8, level: 2 },
      { which: "near", rel: 0, slot: 8, level: 3 },
    ]);
    assert.equal(wallLook(plan, 53, 0, 2).goneTail, 0, "the dead wall has not been touched");
  });

  it("moves the marker away from the break one column per two replacements, r = 0..10, for several breaks", () => {
    for (const [rel, count] of [[0, 10], [0, 7], [1, 12], [2, 4], [3, 9]] as const) {
      const plan = wallPlan(rel, count);
      for (let r = 0; r <= 10; r++) {
        // The column floor(r / 2) away from the break, going away from it: slot count - 2 - k on the broken
        // wall, and across the corner onto the wall at the builder's right (its slot 17 downwards).
        const k = Math.floor(r / 2);
        const onWall = count - 2 - k;
        const want = onWall >= 0 ? { rel, slot: onWall } : { rel: (rel + 1) % 4, slot: 17 - (k - (count - 1)) };
        const got = look(plan, r);
        assert.deepEqual({ rel: got.rel, slot: got.slot }, want, `break ${count} on rel ${rel}, r ${r}`);
        assert.equal(got.high, r % 2 === 0 ? 4 : 3, `break ${count}, r ${r}: height`);
      }
    }
  });

  it("crosses the corner when the break is near it, still one marker column", () => {
    const plan = wallPlan(0, 3); // columns right of the break: slots 1, 0, then the next wall
    const slots = [0, 2, 4, 6].map((r) => look(plan, r)).map((g) => `${g.rel}:${g.slot}`);
    assert.deepEqual(slots, ["0:1", "0:0", "1:17", "1:16"]);
  });

  it("never shows a column other than the marker above 2 high, and the rest does not move", () => {
    for (const [rel, count] of [[0, 10], [0, 3], [2, 12]] as const) {
      const plan = wallPlan(rel, count);
      for (let r = 0; r <= 14; r++) {
        const got = look(plan, r);
        for (const [column, high] of got.heights) {
          if (column !== `${got.rel}:${got.slot}`) assert.ok(high <= 2, `break ${count} r ${r}: ${column} is ${high} high`);
        }
        assert.equal(wallLook(plan, 53, r, 2 - (r % 2)).goneHead, 53, "ordinary draws are unaffected");
      }
    }
  });

  it("leaves no tile over: ordinary draws and replacements meet and every tile is gone", () => {
    for (const count of [2, 6, 12]) {
      const plan = wallPlan(3, count);
      for (const used of [0, 10, 40, 140]) {
        const front = 142 - used;
        const l = wallLook(plan, front, used + 2, 0);
        assert.equal(plan.tiles.length - l.goneHead - l.goneTail, 0, `count ${count} used ${used}`);
      }
    }
  });

  it("never leaves a tile in the air, however far the wall is drawn from either end", () => {
    // A top tile (level 1) stands only on its own bottom tile; a loose tile only on a column as high as its level.
    const check = (plan: ReturnType<typeof wallPlan>, front: number, used: number, held: number, what: string) => {
      const look = wallLook(plan, front, used, held);
      const up = wallStanding(plan, look.goneHead, look.goneTail);
      const height = new Map<string, number>();
      const levels = new Set<string>();
      plan.tiles.forEach((tile, index) => {
        if (!up[index]) return;
        levels.add(`${tile.rel}:${tile.slot}:${tile.level}`);
        height.set(`${tile.rel}:${tile.slot}`, (height.get(`${tile.rel}:${tile.slot}`) ?? 0) + 1);
      });
      for (const key of levels) {
        const [rel, slot, level] = key.split(":");
        if (level === "1") assert.ok(levels.has(`${rel}:${slot}:0`), `${what}: ${rel}:${slot} top tile floats`);
      }
      for (const marker of look.markers) {
        assert.ok(marker.level <= (height.get(`${marker.rel}:${marker.slot}`) ?? 0) + (marker.which === "near" && held >= 2 ? 1 : 0), `${what}: loose tile floats`);
      }
    };
    for (const [rel, count] of [[0, 3], [1, 10], [3, 12]] as const) {
      const plan = wallPlan(rel, count);
      const total = plan.tiles.length;
      for (let used = 0; used <= 20; used++) {
        for (let front = 0; front + used <= total; front++) {
          check(plan, front, used, 2 - (used % 2), `western ${rel}/${count} front ${front} used ${used}`);
          check(plan, front, used, 0, `western ${rel}/${count} front ${front} used ${used}, none held`);
        }
      }
    }
    for (let dealer = 0; dealer < 4; dealer++) {
      const walls = wallStacksFor("singapore", dealer as 0 | 1 | 2 | 3);
      for (const [rel, count] of [[0, 3], [1, 10], [2, 18], [3, 1]] as const) {
        const plan = wallPlan(rel, count, walls, { lift: false });
        const total = plan.tiles.length;
        for (let used = 0; used <= 21; used++) {
          for (let front = 0; front + used + 2 <= total; front++) {
            check(plan, front, used, 2 - (used % 2), `singapore ${dealer} ${rel}/${count} front ${front} used ${used}`);
            check(plan, front, used, 0, `singapore ${dealer} ${rel}/${count} front ${front} used ${used}, none held`);
          }
        }
      }
    }
  });

  it("breaks a Singapore wall between stacks, on three dice (S-014)", () => {
    // The rule's own picture: a roll of 10 on an 18-stack wall leaves 8 stacks to the left, 10 to the right.
    const walls = wallStacksFor("singapore", 0); // you deal: your wall and the far one are 19, the sides 18
    const plan = wallPlan(1, 10, walls, { lift: false });
    assert.deepEqual(plan.tiles.slice(0, 2), [{ rel: 1, slot: 10, level: 1 }, { rel: 1, slot: 10, level: 0 }], "draws start just left of the break");
    assert.deepEqual(plan.tiles.slice(-2), [{ rel: 1, slot: 9, level: 1 }, { rel: 1, slot: 9, level: 0 }], "replacements start just right of it");
    const left = plan.tiles.filter((tile) => tile.rel === 1 && tile.slot >= 10).length / 2;
    const right = plan.tiles.filter((tile) => tile.rel === 1 && tile.slot < 10).length / 2;
    assert.deepEqual([left, right], [8, 10]);
    // The end of the dead wall is marked (#370): the stack touching the break is the loose pair,
    // set on its neighbour four high; three high after one replacement.
    const near = (level: number) => ({ which: "near", rel: 1, slot: 8, level });
    assert.deepEqual(wallLook(plan, 53, 0, 2), {
      goneHead: 53,
      goneTail: 2,
      markers: [{ which: "far", rel: 1, slot: 8, level: 2 }, near(3)],
    });
    assert.deepEqual(wallLook(plan, 53, 1, 1), { goneHead: 53, goneTail: 2, markers: [near(2)] });
    // The third tile taken: the two beneath are lifted onto the next stack, four high again.
    assert.deepEqual(wallLook(plan, 53, 2, 2).markers.map((m) => [m.slot, m.level]), [[7, 2], [7, 3]]);
    assert.deepEqual(wallLook(plan, 60, 3, 1), { goneHead: 60, goneTail: 4, markers: [{ which: "near", rel: 1, slot: 7, level: 2 }] });
    const start = wallStanding(plan, 53, 2);
    assert.deepEqual(start.slice(-4), [true, true, false, false], "the break stack is the loose pair; its neighbour stands");
    // Three dice: 3 to 18, picking the wall the same way round; the first two are a Western throw's.
    const sides = new Set<number>();
    for (let n = 0; n < 400; n++) {
      const three = breakFor(`k${n}`, 3);
      assert.equal(three.dice.length, 3);
      assert.deepEqual(three.dice.slice(0, 2), breakFor(`k${n}`).dice);
      assert.ok(three.total >= 3 && three.total <= 18);
      assert.equal(three.wallSeat, (three.total - 1) % 4);
      sides.add(three.wallSeat);
    }
    assert.equal(sides.size, 4);
    assert.deepEqual(breakStyle("singapore"), { dice: 3, lift: false });
    assert.deepEqual(breakStyle("western"), { dice: 2, lift: true });
  });

  it("marks the 15 tiles a Singapore hand never draws: the loose pair and the last standing tiles (#370, S-017)", () => {
    const walls = wallStacksFor("singapore", 0);
    const plan = wallPlan(1, 10, walls, { lift: false });
    const total = plan.tiles.length;
    // After the deal: the loose pair on the column next to the break, and 13 more tiles behind it.
    const look = wallLook(plan, 53, 0, 2);
    const up = wallStanding(plan, look.goneHead, look.goneTail);
    const reserve = wallReserve(plan, up, 2, 15);
    assert.equal(reserve.loose, 2);
    assert.equal(reserve.tiles.size, 13);
    assert.deepEqual([...reserve.tiles].sort((a, b) => a - b), Array.from({ length: 13 }, (_, i) => total - 15 + i));
    for (const index of reserve.tiles) assert.ok(up[index], "only standing tiles");
    // 13 tiles: six whole stacks and the bottom of a seventh, whose top is still to be drawn, so it does not move.
    assert.equal(reserve.gapRel, 1);
    assert.equal(reserve.shifted.size, 6);
    const first = plan.tiles[total - 15]!;
    assert.equal(first.level, 0);
    assert.ok(!reserve.shifted.has(`${first.rel}:${first.slot}`));
    assert.ok(RESERVE_GAP > 0 && RESERVE_GAP < 0.5);
    // Nothing kept back (Western), nothing marked.
    assert.equal(wallReserve(plan, up, 2, 0).tiles.size, 0);
    assert.equal(wallReserve(plan, up, 2, 0).gapRel, null);
    // Round the corner: only the stacks on the wall where the reserve begins slide.
    const corner = wallPlan(1, 3, walls, { lift: false });
    const cornerUp = wallStanding(corner, 53, wallLook(corner, 53, 0, 2).goneTail);
    const split = wallReserve(corner, cornerUp, 2, 15);
    for (const key of split.shifted) assert.equal(Number(key.split(":")[0]), split.gapRel);
    const rels = new Set([...split.tiles].map((index) => corner.tiles[index]!.rel));
    assert.ok(rels.size === 2, "this reserve spans the corner");
    // A wall holding only reserve, the live tiles round the corner: no gap to open.
    let lone = 0;
    for (let count = 1; count <= 18; count++) {
      const each = wallPlan(0, count, walls, { lift: false });
      for (let used = 0; used <= 8; used++) {
        const held = 2 - (used % 2);
        for (let front = 53; front + used + 17 <= each.tiles.length; front += 3) {
          const standing = wallStanding(each, front, wallLook(each, front, used, held).goneTail);
          const marked = wallReserve(each, standing, held, 15);
          const liveHere = each.tiles.some((tile, index) => standing[index] && !marked.tiles.has(index) && tile.rel === marked.gapRel);
          if (liveHere) continue;
          lone++;
          assert.equal(marked.shifted.size, 0, `count ${count} front ${front} used ${used}`);
        }
      }
    }
    assert.ok(lone > 0, "some wall holds only reserve");
  });

  it("breaks the wall the book's table names", () => {
    const seats = new Map<number, number>();
    for (let n = 0; n < 400; n++) {
      const b = breakFor(`k${n}`);
      assert.ok(b.total >= 2 && b.total <= 12 && b.count === b.total);
      assert.equal(b.dice.length, 2);
      assert.ok(b.dice.every((die: number) => Number.isInteger(die) && die >= 1 && die <= 6));
      assert.equal(b.dice[0]! + b.dice[1]!, b.total, "the two dice shown are the total thrown");
      const named = [0, 1, 2, 3].map((w) => [[5, 9], [2, 6, 10], [3, 7, 11], [4, 8, 12]][w]!.includes(b.total));
      assert.ok(named[b.wallSeat], `${b.total} -> ${b.wallSeat}`);
      seats.set(b.wallSeat, (seats.get(b.wallSeat) ?? 0) + 1);
    }
    assert.equal(seats.size, 4);
  });
});

describe("hand tile entrance", () => {
  it("slides a drawn tile in from the right only when animating", () => {
    assert.deepEqual(handTileStart(5, true, true), { x: 5 + DRAWN_SLIDE, y: 0.9 });
    assert.deepEqual(handTileStart(5, false, true), { x: 5, y: 0.9 });
  });

  it("puts every tile straight in its place when nothing is animated, the drawn one too", () => {
    // A dealt, resumed or undone hand must not leave the drawn tile at the
    // slide's start, which is past the screen's right edge.
    assert.deepEqual(handTileStart(5, true, false), { x: 5, y: 0 });
    assert.deepEqual(handTileStart(5, false, false), { x: 5, y: 0 });
  });
});

describe("pond extent (the zoomed view's square)", () => {
  it("covers every discard lying, and stays inside the walls", () => {
    for (const counts of [[0, 0, 0, 0], [6, 7, 12, 18], [19, 18, 18, 18], [18, 24, 18, 21], [26, 26, 26, 26]]) {
      const extent = pondExtent(counts);
      assert.ok(extent <= WALL_INNER, `${counts}: inside the walls`);
      counts.forEach((count, rel) => {
        for (let index = 0; index < count; index++) {
          const rect = discardRect(rel, index);
          assert.ok(Math.max(-rect.minX, rect.maxX, -rect.minZ, rect.maxZ) <= extent + 1e-9, `${counts}: seat ${rel} discard ${index + 1}`);
        }
      });
    }
  });

  it("does not move until a fourth row starts, then takes it in", () => {
    const rows = pondExtent([0, 0, 0, 0]);
    assert.equal(pondExtent([18, 18, 18, 18]), rows);
    assert.ok(pondExtent([18, 19, 18, 18]) > rows);
    assert.ok(pondExtent([18, 26, 18, 18]) >= pondExtent([18, 19, 18, 18]));
  });
});

describe("round layers (phones)", () => {
  it("are on for every iPhone held sideways and off from the smallest iPad up", () => {
    for (const [width, height] of [[667, 375], [844, 390], [932, 430], [956, 440], [390, 844]] as const) assert.ok(roundLayersWanted(width, height), `${width}x${height}`);
    for (const [width, height] of [[1133, 744], [1180, 820], [1366, 1024], [1280, 800], [1920, 1080]] as const) assert.ok(!roundLayersWanted(width, height), `${width}x${height}`);
  });

  it("lie above their tile's face at every size of the expansion, a later one above an earlier one", () => {
    const D = 0.78;
    for (const scale of [1, 1.5, ROUND_LAYER.SCALE]) {
      for (let order = 0; order < 4; order++) {
        // The card's face sits at D / 2 in the layer's own frame, scaled with it.
        const face = roundLayerZ(scale, order) + (scale * D) / 2;
        assert.ok(face > D / 2 + 0.05, `scale ${scale} order ${order}`);
        if (order > 0) assert.ok(face > roundLayerZ(scale, order - 1) + (scale * D) / 2);
      }
    }
    assert.ok(ROUND_LAYER.SCALE > 1);
  });
});

describe("claims taps", () => {
  it("leave the ponds to the pond zoom and give every point from the walls to the rail to one seat", () => {
    for (let rel = 0; rel < 4; rel++) {
      for (let index = 0; index < 30; index++) {
        const rect = discardRect(rel, index);
        assert.equal(claimsSeatAt((rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2), null, `discard ${index + 1} of seat ${rel}`);
      }
    }
    const reach = TABLE.TABLE_HALF;
    for (let x = -reach; x <= reach; x += 0.5) {
      for (let z = -reach; z <= reach; z += 0.5) {
        const inside = Math.abs(x) < WALL_INNER && Math.abs(z) < WALL_INNER;
        const seat = claimsSeatAt(x, z);
        assert.equal(seat === null, inside, `(${x}, ${z})`);
      }
    }
    // Your second meld row reaches a little inside the walls: a tap on its tiles asks for the
    // claims, while a tap on any discard beside them stays the pond zoom's.
    const second = (meldRects(0, [3, 3, 3, 3], 11, 1) as Rect[]).map((r) => ({ rel: 0, x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 }));
    for (const tile of second) assert.equal(claimsSeatAt(tile.x, tile.z, second), 0, "a tap on a second-row tile");
    for (let rel = 0; rel < 4; rel++) {
      for (let index = 0; index < 30; index++) {
        const rect = discardRect(rel, index);
        assert.equal(claimsSeatAt((rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2, second), null, `discard ${index + 1} of seat ${rel} beside the second row`);
      }
    }
    // Off the melds, the side of the table decides.
    assert.equal(claimsSeatAt(0, WALL_INNER + 1), 0);
    assert.equal(claimsSeatAt(WALL_INNER + 1, 0), 1);
    assert.equal(claimsSeatAt(0, -WALL_INNER - 1), 2);
    assert.equal(claimsSeatAt(-WALL_INNER - 1, 0), 3);
    assert.equal(claimsSeatAt(0, TABLE.TABLE_HALF + 3), null, "off the table");
    // Over your hand strip's headroom only a tap near a laid-out tile counts.
    const mine = [{ rel: 0, x: -13, z: 11.6 }];
    assert.equal(claimsSeatAt(-13, 12, mine, { nearOnly: true }), 0);
    assert.equal(claimsSeatAt(5, 12, mine, { nearOnly: true }), null);
    assert.equal(claimsSeatAt(5, 12, mine), 0);
  });
});

describe("the riichi discard turned sideways", () => {
  it("takes its row's room without touching any other discard, at any place in any seat's pond", () => {
    for (let at = 0; at < MOST; at++) {
      const rects: { rel: number; index: number; rect: Rect }[] = [];
      // Every seat declared at the same place: the worst case for the corners where ponds meet.
      for (let rel = 0; rel < 4; rel++) for (let index = 0; index < MOST; index++) rects.push({ rel, index, rect: discardRect(rel, index, at) });
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          assert.equal(overlaps(rects[i]!.rect, rects[j]!.rect), false, `sideways ${at + 1}: seat ${rects[i]!.rel} discard ${rects[i]!.index + 1} overlaps seat ${rects[j]!.rel} discard ${rects[j]!.index + 1}`);
        }
      }
    }
  });

  it("stays inside the walls and off the console", () => {
    for (let at = 0; at < MOST; at++) {
      for (let index = 0; index < MOST; index++) {
        const rect = discardRect(0, index, at);
        assert.ok(Math.max(Math.abs(rect.minX), Math.abs(rect.maxX)) <= WALL_INNER, `sideways ${at + 1}: discard ${index + 1} reaches the wall`);
        assert.ok(rect.minZ >= TABLE.CENTER_HALF, `sideways ${at + 1}: discard ${index + 1} covers the console`);
      }
    }
  });

  it("leaves the other rows and the tiles before it where they were, and pushes the rest of its row on by the room it takes", () => {
    const at = 8; // the third tile of the second row
    for (let index = 0; index < MOST; index++) {
      const plain = discardSlot(index);
      const here = discardRect(0, index, at);
      const sameRow = Math.floor(index / 6) === Math.floor(at / 6);
      if (!sameRow || index < at) assert.deepEqual(discardRect(0, index, at), discardRect(0, index), `tile ${index + 1} stays`);
      else if (index > at) assert.ok(Math.abs(here.minX - (discardRect(0, index).minX + SIDEWAYS_EXTRA)) < 1e-9, `tile ${index + 1} moves on`);
      assert.ok(plain.z > 0);
    }
    const turned = discardRect(0, at, at);
    const plain = discardRect(0, at);
    assert.ok(Math.abs(turned.maxX - turned.minX - H * 1.15) < 1e-9, "it lies a tile's height along the row");
    assert.ok(Math.abs(turned.minZ - plain.minZ) < 1e-9, "on its row's edge towards the console");
  });

  it("is framed by the latest plate when it is the latest discard", () => {
    const plate = latestPlate(8, 8);
    assert.ok(plate.width > latestPlate(8).width && plate.depth < latestPlate(8).depth);
  });
});

describe("the riichi stick's slot on the console", () => {
  it("lies inside the console's rim, short of every discard row, with the stick inside the slot", () => {
    const half = TABLE.CENTER_HALF;
    assert.ok(STICK_SLOT.z + STICK_SLOT.width / 2 < half - 0.1, "the slot stays inside the rim");
    assert.ok(STICK_SLOT.length / 2 < half - 0.2, "and clear of the corners");
    assert.ok(RIICHI_STICK.length <= STICK_SLOT.length && RIICHI_STICK.width <= STICK_SLOT.width, "the stick fits its slot");
    assert.ok(CONSOLE_TOP > 0 && RIICHI_STICK.thick < 0.3, "a thin stick on the console's top");
    for (const rel of [0, 1, 2, 3]) {
      const slot = frameRect(rel, { x: 0, z: STICK_SLOT.z, width: STICK_SLOT.length, depth: STICK_SLOT.width });
      for (let index = 0; index < MOST; index++) {
        const tile = discardRect(rel, index);
        assert.equal(overlaps(slot, tile), false, `seat ${rel}'s slot is under its discard ${index + 1}`);
      }
      assert.ok(Math.max(Math.abs(slot.minX), Math.abs(slot.maxX), Math.abs(slot.minZ), Math.abs(slot.maxZ)) < half, "inside the console");
    }
  });
});
