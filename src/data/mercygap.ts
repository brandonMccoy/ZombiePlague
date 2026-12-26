import { p, type LevelDef, type PropPlacement, type Rect, type Road } from './level';
import type { PropId } from './props';
import { station } from './pumper';
import { town } from './town';
import type { ZombieId } from './zombies';

/**
 * The fourth level: off the highway behind the bridge and through a mining town that was dying long before the dead came, to its gas station.
 * Homes come first, up a hollow. The railway parts them from the main street, and what needs a parking lot stands out along the next road.
 * Woods shut everything that is not listed as open, so there is one way through. Yards, lots and alleys beside it are dead ends worth a look.
 */
/** Middles of the streets: the exit, the foot of the hollow and the road out from north to south, the highway, two rows of homes, Main Street and the road to the gas station from west to east. */
const EXIT = 24, HOLLOW = -50, OUT = 108, HIGHWAY = 0, LOWER = -62, UPPER = -112, MAIN = -162, STRIP = -208;
/** Metres from the middle of a street to the edge of its asphalt, to its kerb on Main Street, and to whatever shuts it in. */
const LANE = 4, KERB = 5.5, WALL = 9.5;
/** Metres from the middle of the highway to the woods. */
const VERGE = 10.5;
/** Where the lot of the gas station begins, and the station itself, whose boss is in the store. */
const GAS = 188, STATION = station('The Pump Jockey', GAS + 16, STRIP - 7);

/** The corners of the route, from the start to the gas station. */
export const ROUTE: readonly (readonly [x: number, z: number])[] = [
  [-28, HIGHWAY], [EXIT, HIGHWAY], [EXIT, LOWER], [HOLLOW, LOWER], [HOLLOW, UPPER], [EXIT, UPPER], [EXIT, MAIN], [OUT, MAIN], [OUT, STRIP], [GAS + 4, STRIP],
];

const BOUNDS: Rect = { x0: -76, z0: -250, x1: 222, z1: 22 };
const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });
const flat = (z: number, x0: number, x1: number, wide = LANE) => r(x0, z - wide, x1, z + wide);
const upright = (x: number, z0: number, z1: number, wide = LANE) => r(x - wide, z0, x + wide, z1);

const roads: Road[] = [
  { ...flat(HIGHWAY, -88, 90, 8.4), kind: 'highway' },
  { ...upright(EXIT, LOWER, -8.4), kind: 'country' },
  { ...flat(LOWER, -76, 54), kind: 'country' },
  { ...upright(HOLLOW, -136, LOWER), kind: 'country' },
  { ...flat(UPPER, HOLLOW, 54), kind: 'country' },
  { ...upright(EXIT, MAIN, UPPER), kind: 'country' },
  flat(MAIN, -8, 138, KERB),
  { ...upright(OUT, STRIP, MAIN - KERB), kind: 'country' },
  { ...flat(STRIP, 84, GAS), kind: 'country' },
];
const sidewalks: Rect[] = [r(-8, MAIN - WALL, 138, MAIN - KERB), r(-8, MAIN + KERB, 138, MAIN + WALL)];

/** The pieces of ground people lived and worked on. */
const TRAILERS = r(-39, -52.5, 7, -21), CHURCHYARD = r(14.5, -92, 33.5, -71.5), PULL_OUT = r(126, STRIP + WALL, 148, -186);
const LOWER_YARDS = r(-40.5, -87.6, 14.5, LOWER - WALL), UPPER_YARDS_SOUTH = r(-40.5, UPPER + WALL, 14.5, -87.6), UPPER_YARDS = r(-40.5, -135, 1.5, UPPER - WALL);
const RAILWAY = r(1.5, -141.4, 46.5, -134.6), TOWN_LOT = r(53.5, MAIN + WALL, 74.5, -137), CLUB_LOT = r(118, -234, 148, STRIP - WALL), BURGER_LOT = r(152, -242.5, 184.5, STRIP - WALL), GAS_LOT = r(GAS, STATION.z, STATION.lot.x1 + 1.5, STATION.lot.z1 + 2.5);
/** Between the shops of Main Street. */
const ALLEYS = [r(33, -182.5, 36.2, MAIN - WALL), r(70, -182.5, 74.4, MAIN - WALL)];

const buildings = [
  // ---- the trailer park, end on to the street, with a lane down the middle
  town('trailer', -33, -47.5, 90, 1), town('trailer', -23.5, -47, 90), town('trailer', -5.5, -47.5, -90, 2), town('trailer', 3, -47.3, -90, 3),
  town('trailer', -30, -26, 0, 2), town('trailer', -1.6, -26, 0, 1), town('shed', -12, -24, 0),
  // ---- the lower row, west to east, and the church at the head of the exit road
  town('house', -34, -74.1, 0), town('tallhouse', -20.6, -74.4, 0, 1), town('burnthouse', -7, -74, 0), town('cabin', 7.6, -75.1, 0, 2), town('shed', -24.6, -85.8, 0),
  town('church', EXIT, -77.6, 0),
  // ---- the upper row, on both sides of its street
  town('cabin', -35.5, -99, 180, 1), town('house', -21.5, -100, 180, 2), town('carport', -11.4, -100, 180), town('house', 4.6, -100.1, 180, 3),
  town('tallhouse', -34, -124.3, 0, 2), town('house', -19.6, -124, 0, 1), town('burnthouse', -5.4, -124.2, 0, 1),
  // ---- Main Street, north side
  town('storefront', 14.5, -174.7, 0), town('bar', 26, -175.2, 0), town('gunstore', 42.2, -174.7, 0), town('storefront', 52.7, -174.7, 0, 1), town('liquor', 63.7, -174.7, 0),
  town('weedshop', 79.4, -174.2, 0), town('bar', 91.4, -175.2, 0, 1),
  // And south, their backs to the camera.
  town('storefront', 38, -147.5, 180, 2), town('storefront', 47.5, -147.5, 180, 3), town('storefront', 79, -147.5, 180, 1), town('storefront', 88.5, -147.5, 180, 2),
  // ---- out along the road
  town('stripclub', 133, -227.2, 0), town('burgers', 168, -227.2, 0),
];

/** What of the map nobody can get to, as few rectangles as it takes. */
function shutIn(open: readonly Rect[], all: Rect): Rect[] {
  const cuts = (from: number, to: number, list: number[]) => [...new Set([from, to, ...list.filter((v) => v > from && v < to)])].sort((a, b) => a - b);
  const zs = cuts(all.z0, all.z1, open.flatMap((o) => [o.z0, o.z1])), out: Rect[] = [];
  for (let i = 1; i < zs.length; i++) {
    const [z0, z1] = [zs[i - 1], zs[i]], here = open.filter((o) => o.z0 < z1 && o.z1 > z0).sort((a, b) => a.x0 - b.x0);
    let x = all.x0;
    for (const o of [...here, r(all.x1, 0, all.x1, 0)]) {
      const x1 = Math.min(o.x0, all.x1);
      if (x1 - x > 0.01) {
        const above = out.find((w) => w.z1 === z0 && w.x0 === x && w.x1 === x1);
        if (above) above.z1 = z1; else out.push(r(x, z0, x1, z1));
      }
      x = Math.max(x, o.x1);
    }
  }
  return out;
}
/** Metres past the map that is still seen. */
const EDGE = 12;
const wild = shutIn([
  flat(HIGHWAY, -88, 218, VERGE), upright(EXIT, -71.5, -VERGE, WALL), flat(LOWER, -88, 54, WALL), upright(HOLLOW, -140, LOWER, WALL), flat(UPPER, HOLLOW, 54, WALL), upright(EXIT, MAIN, UPPER, WALL),
  flat(MAIN, -8, 138, WALL), upright(OUT, STRIP, MAIN, WALL), flat(STRIP, 84, GAS, WALL),
  TRAILERS, CHURCHYARD, PULL_OUT, LOWER_YARDS, UPPER_YARDS_SOUTH, UPPER_YARDS, RAILWAY, TOWN_LOT, CLUB_LOT, BURGER_LOT, GAS_LOT, STATION.store, ...ALLEYS, ...buildings.map(({ x0, z0, x1, z1 }) => r(x0, z0, x1, z1)),
], r(BOUNDS.x0 - EDGE, BOUNDS.z0 - EDGE, BOUNDS.x1 + EDGE, BOUNDS.z1 + EDGE));

type Way = 'N' | 'S' | 'E' | 'W';
/** Shuts a street from side to side, `away` metres from a crossroads. Its front faces the crossroads. */
function shut(x: number, z: number, way: Way, pieces: [PropId, PropId] | [PropId, PropId, PropId], away = 11): PropPlacement[] {
  const rot = { N: 0, S: 180, E: -90, W: 90 }[way], at = pieces.length === 2 ? [-4.5, 4.5] : [-7, 0, 7];
  const turn = (i: number) => rot + (i === 1 && pieces.length === 2 && pieces[0] === pieces[1] && ['bodypile', 'trashfire', 'polesdown', 'coaltruck'].includes(pieces[0]) ? 180 : 0);
  return pieces.map((prop, i) => (way === 'N' || way === 'S' ? p(prop, x + at[i], z + (way === 'N' ? -away : away), turn(i)) : p(prop, x + (way === 'W' ? -away : away), z + at[i], turn(i))));
}
/** A row of fence from one spot to another, along x or z. `long` is the length of a piece. */
function fence(prop: PropId, x0: number, z0: number, x1: number, z1: number, long = 6): PropPlacement[] {
  const far = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(far / long)), step = far / n, dx = (x1 - x0) / far, dz = (z1 - z0) / far;
  return Array.from({ length: n }, (_, i) => p(prop, +(x0 + dx * step * (i + 0.5)).toFixed(2), +(z0 + dz * step * (i + 0.5)).toFixed(2), dz ? 90 : 0));
}
/** Lamps lean over the road. Out here most streets have few. */
const lampsX = (z: number, side: number, ...xs: number[]) => xs.map((x) => p('lamp', x, z + side * 6.4, side > 0 ? 180 : 0));
const lampsZ = (x: number, side: number, ...zs: number[]) => zs.map((z) => p('lamp', x + side * 6.4, z, side > 0 ? -90 : 90));
const row = (prop: PropId, ...at: [x: number, z: number, rot?: number][]) => at.map(([x, z, rot]) => p(prop, x, z, rot));
const pack = (zombie: ZombieId, ...at: [x: number, z: number][]) => at.map(([x, z]) => ({ zombie, x, z }));

export const MERCY_GAP: LevelDef = {
  goal: { reach: { x0: GAS + 1.5, z0: STRIP - 6, x1: GAS + 14, z1: STRIP + 6 }, name: 'the gas station', gate: { x: GAS, z0: STRIP - 5.4, z1: STRIP + 5.4, sign: 'GAS', east: true } },
  station: STATION,
  // A bloater's acid would shut the narrow places. Alligators and deer stay in their woods.
  without: ['bloater', 'gator', 'deer'],
  sends: { dog: 1, runner: 1 },
  headStart: 90,
  wake: 30,
  bounds: BOUNDS,
  start: { x: -28, z: 0, facing: 90 },
  roads, sidewalks,
  lots: [TOWN_LOT, CLUB_LOT, BURGER_LOT, { ...GAS_LOT, plain: true }, { ...STATION.store, plain: true }],
  parks: [CHURCHYARD, LOWER_YARDS, UPPER_YARDS_SOUTH, UPPER_YARDS],
  gravel: [TRAILERS, RAILWAY, PULL_OUT, ...ALLEYS],
  wild, buildings,

  props: [
    // ---- the highway: the bridge lies behind the wrecks in the west
    p('pileup', -40, -5, 90), p('pileup', -40, 5, -90), p('semi', 43, -2.6, 84), p('rubblesmall', 42.4, 8.4, -90),
    ...fence('guardrail', -46, 10, 58, 10, 4), ...fence('guardrail', -46, -10, 12.4, -10, 4), ...fence('guardrail', 35.6, -10, 58, -10, 4),
    p('sedan', -21, 5.4, 4), p('bus', -10, -5.4, 3), p('burntcar', -3, 1.4, 22), p('pickup', 8, 6, -8), p('taxi', 12, -4.6, 160), p('ambulance', 31, 4.4, -28), p('police', 34, -4.8, 60), p('sawhorse', 29, -1.4, 80), p('sawhorse', 29.6, 1.6, 96),
    p('sandbags', 33.6, 0.4, 88), p('barrel', 2.4, -3.8), p('fueldrum', 36.6, 1.8), p('roadsign', 16.2, -14, 0),

    // ---- the exit road, down through the trees
    p('townsign', 16.8, -27, 0), p('sedan', 26.2, -20, 82), p('blockcar', 31, -30, 20), p('pickup', 21.8, -37.6, 101), p('billboard', 31, -46.6, -50), p('yardjunk', 17, -42), p('couch', 31.6, -38, 70), p('barrel', 27.4, -41), p('trash', 18.6, -33), p('stump', 16.6, -20),
    p('burntcar', 26, -51, 60), p('mailbox', 18.6, -51.4), p('mailbox', 18.6, -50.4),
    // The street goes on to the east, behind a truck that turned over with its coal.
    ...shut(EXIT, LOWER, 'E', ['coaltruck', 'polesdown'], 12),

    // ---- the lower row: trailers on one side, houses on the other
    ...fence('chainlink', 7, -52.5, 14.4, -52.5),
    p('camper', -15, -28.6, 25), p('blockcar', -28.4, -36.6, 84), p('pickup', -14.4, -46, 97), p('couch', -19, -39.4, 90), p('whitegoods', 8, -56, 10), p('lpgtank', -28.3, -45, 90), p('lpgtank', -1.2, -46.6, 90), p('swingset', -19.4, -32.4, 20), p('dish', -10.6, -34.6), p('yardjunk', -11, -39, 60),
    p('firebarrel', -17, -35.4), p('propane', -9.6, -48), p('propane', -20, -47.6), p('yardjunk', -36.4, -31.6), p('trash', -38, -53), p('mailbox', -27, -56), p('mailbox', -9.2, -56.4), p('dumpster', -37, -54.4, 0),
    p('picketfence', -7, -67.4, 2), p('picketfence', 8.4, -67.2, -3),
    ...fence('chainlink', -27.2, -71.6, -27.2, -83), ...fence('chainlink', -14, -71.6, -14, -84), ...fence('chainlink', 0.8, -71.6, 0.8, -87),
    ...fence('woodfence', -40.5, -87.6, 14.5, -87.6), ...fence('chainlink', -40.5, -71.6, -40.5, -87.6), ...fence('chainlink', -40.5, -87.6, -40.5, -102.4),
    p('sedan', 9, -63.8, 6), p('blockcar', -33, -67.2, 6), p('pickup', -11, -59.8, 172), p('burntcar', -24, -64.4, -24), p('couch', -37.6, -67.6, 8), p('whitegoods', -13, -67.6, 80), p('swingset', 5, -84.2, 10), p('yardjunk', -26, -71.4, 90), p('yardjunk', 2.4, -75, 90), p('mailbox', -28, -68), p('mailbox', -14.4, -68), p('mailbox', 1.4, -68),
    p('barrel', -6, -65.6), p('propane', -31, -80.4), p('lpgtank', 10, -83.6, 0), p('trash', -2.4, -69), p('sandbags', -36, -61, 85), p('fueldrum', -39, -64.4), p('barrier', -18.6, -59, 70),
    // Round the church.
    p('bench', 17.4, -76.6, 90), p('tree', 16.4, -88.6), p('tree', 31.6, -87.4), p('deadwood', 31, -77), p('sedan', 31.4, -73, 85),
    // Up the hollow, and past it to the west.
    ...shut(HOLLOW, LOWER, 'W', ['trashfire', 'trashfire']),

    // ---- the foot of the hollow
    p('pickup', -52.4, -76, 96), p('sedan', -47.6, -88, 78), p('fallentree', -54.4, -95, 60), p('barrier', -48, -97.6, 8), p('yardjunk', -57, -83), p('whitegoods', -43, -80.4, 95), p('couch', -57.6, -72.4, 82), p('barrel', -50.6, -83), p('fueldrum', -45.6, -93.4), p('trash', -42.6, -91),
    ...shut(HOLLOW, UPPER, 'N', ['rubble', 'rubble'], 12),

    // ---- the upper row
    p('picketfence', -21.6, -106.8, 3), p('picketfence', 3, -106.9, -2),
    ...fence('chainlink', -29, -102.4, -29, -88), ...fence('chainlink', -1.6, -102.4, -1.6, -88),
    p('picketfence', -34, -117.4, 2), p('picketfence', -4, -117, -4), ...fence('chainlink', -27, -121.6, -27, -134.4), ...fence('chainlink', -12.4, -121.6, -12.4, -134.4),
    p('sedan', -36, -109.8, -8), p('burntcar', -22.4, -114, 30), p('pickup', -5, -109.4, 176), p('camper', 7, -115, 12), p('police', 13, -110.4, 40), p('couch', -27.4, -117.8, 5), p('whitegoods', -8, -100, 60), p('swingset', 12.2, -99, 80), p('yardjunk', -30.6, -101, 90), p('yardjunk', -3, -131), p('dish', -28.6, -130),
    p('lpgtank', -25.8, -133, 90), p('propane', -13.6, -130.4), p('barrel', -30.4, -113), p('fueldrum', -14.6, -111.4), p('barrel', 2.6, -112.4), p('trash', -16.6, -119), p('sandbags', 14, -115, 86), p('firebarrel', -28.4, -119), p('mailbox', -29.4, -106.4), p('mailbox', -13.4, -106.4), p('mailbox', -0.6, -117.4),
    ...shut(EXIT, UPPER, 'E', ['roadblock', 'roadblock']),

    // ---- over the railway, between two trains
    ...[5, 11, 17, 23, 29, 35, 41].map((x) => p('rails', x, -138)), p('hopper', 7.6, -138), p('hopper', 40, -138, 1),
    p('crossbuck', 18.4, -132.6), p('crossbuck', 29.6, -143.4, 180), p('sedan', 25.4, -127, 80), p('pickup', 21.4, -144.8, 65), p('barrier', 27, -148.6, 10), p('barrel', 30.6, -131), p('fueldrum', 20.4, -149.6), p('dumpster', 32, -124, 90), p('trash', 16, -146), p('yardjunk', 31.4, -148),

    // ---- Main Street
    ...shut(EXIT, MAIN, 'W', ['barricade', 'buswreck', 'barricade'], 17),
    p('taxi', 33, -165.6, 6), p('sedan', 41.6, -158, -12), p('pickup', 50, -165, 14), p('burntcar', 57.4, -160.2, 48), p('ambulance', 67, -165.2, 176), p('police', 77.4, -159, 150), p('sedan', 88, -165.4, 5), p('burntcar', 96, -158.6, -20),
    p('barrier', 45.4, -161.4, 84), p('sandbags', 45.8, -164.8, 95), p('sandbags', 83, -162, 88), p('barrier', 71.6, -159.6, 80), p('bench', 48.4, -169), p('bench', 86, -153.6, 180), p('icebox', 58.6, -169.1), p('shoppingcart', 61, -168.4, 30), p('shoppingcart', 66.8, -156, 70), p('hydrant', 37.6, -168), p('hydrant', 81, -155.4),
    p('dumpster', 34.9, -180.4, 90), p('crate', 71.2, -181.4), p('trash', 72.6, -173.6), p('trash', 17, -168.6), p('trash', 93, -168.6), p('firebarrel', 75.4, -168.6), p('firebarrel', 31, -154.4),
    p('barrel', 40.6, -163.6), p('propane', 55.2, -169), p('fueldrum', 64, -161.4), p('barrel', 79.6, -164.4), p('barrel', 80.3, -165), p('propane', 90.6, -155),
    p('powerunit', 20.8, -168.8), p('powerunit', 69, -153.6, 180),
    // The parking lot in the gap where a shop burnt down.
    p('sedan', 56.4, -141, 90), p('blockcar', 60, -140.6, 86), p('pickup', 71.4, -142, 92), p('shoppingcart', 65, -146.6, 10), p('dumpster', 55, -149.6, 90), p('fueldrum', 68.4, -140),
    ...shut(OUT, MAIN, 'E', ['bodypile', 'bodypile'], 12),

    // ---- out of town
    p('sedan', 106, -175, 84), p('camper', 114.4, -184, 80), p('burntcar', 109.6, -190, 118), p('barrier', 104.4, -183.4, -6), p('billboard', 100.6, -188.6, 62), p('barrel', 111, -179), p('fueldrum', 104.6, -196), p('yardjunk', 101.4, -178), p('deadwood', 114, -197), p('roadsign', 114.4, -172.6),
    ...shut(OUT, STRIP, 'W', ['polesdown', 'coaltruck'], 12),

    // ---- the strip: the club first
    p('polesignclub', 120.4, -214.8), p('sedan', 121, -223.4, 90), p('pickup', 126.4, -215, 8), p('burntcar', 141, -215.4, -10), p('pickup', 145.4, -222.6, 90), p('sedan', 131, -210.2, -14), p('barrier', 137, -205.4, 82), p('trash', 143.6, -229), p('firebarrel', 136.8, -219.2), p('barrel', 136.4, -212.4), p('dumpster', 119.4, -229, 90),
    // A place where trucks used to stop.
    p('camper', 138.4, -190.4, 20), p('couch', 146.4, -189, 160), p('firebarrel', 146, -192.4), p('yardjunk', 129.6, -189.4), p('lpgtank', 127.6, -193, 85), p('propane', 141.4, -195.6),
    // Burgers, with a lane round the back.
    p('polesignburgers', 154.4, -214.8), p('sedan', 155.8, -230, 84), p('taxi', 179.8, -228.6, 98), p('burntcar', 162.4, -217, 12), p('sedan', 174.4, -216.6, -6), p('dumpster', 160.4, -241.4), p('shoppingcart', 177.6, -221, 50), p('trash', 176.6, -239.6), p('barrel', 158, -221), p('propane', 178.6, -240.6),
    p('bus', 160, -206, 172), p('police', 172, -210.6, 28), p('sandbags', 178.6, -206, 92), p('sandbags', 178.4, -210.6, 86), p('fueldrum', 167.6, -204.4), p('barrel', 151, -209.6),
    // The gas station: a fence on three sides, low enough to look over. The pumps and the store come from STATION.
    p('polesigngas', 184.6, -200.6), ...fence('chainlink', GAS, STRIP - WALL, GAS, STRIP - 5.6, 4), ...fence('chainlink', GAS, STRIP + 5.6, GAS, STRIP + WALL, 4),
    ...fence('chainlink', GAS, STATION.lot.z1 + 0.2, STATION.lot.x1 + 0.2, STATION.lot.z1 + 0.2), ...fence('chainlink', STATION.lot.x1 + 0.2, STATION.z, STATION.lot.x1 + 0.2, STATION.lot.z1 + 0.2, 5),
    p('lamp', 195, STATION.lot.z1 + 0.7, 180), p('lamp', 214, STATION.lot.z1 + 0.7, 180),

    // ---- light. Two lamps in three went out with the mine.
    ...lampsX(LOWER, 1, 12, -30), ...lampsX(LOWER, -1, -10), ...lampsZ(EXIT, -1, -14, -47), ...lampsZ(HOLLOW, -1, -80, -104), ...lampsX(UPPER, 1, -26, 10), ...lampsX(UPPER, -1, -8), ...lampsZ(EXIT, 1, -127), ...lampsZ(EXIT, -1, -149),
    ...lampsX(MAIN, -1, 36, 62, 88), ...lampsX(MAIN, 1, 49, 76, 100), ...lampsZ(OUT, 1, -186), ...lampsX(STRIP, 1, 121, 164), ...lampsX(STRIP, -1, 150), p('lamp', 64, -138.4, 180), p('lamp', -15.8, -22.4, 180),
    p('lamp', -14, -9.2), p('lamp', 6, 9.2, 180),
    // The wires hang from one to the next.
    ...row('utilitypole', [32, -16], [32, -54], [14, -54], [-19.4, -55], [-41.4, -54]),
    ...row('utilitypole', [-41.6, -76], [-41.6, -103.6]), ...row('utilitypole', [-41.2, -119.6], [-13, -119.6], [13.6, -119.6]),
    ...row('utilitypole', [100, -176], [100, -199.6]), ...row('utilitypole', [116.4, -199.4], [132, -199.4], [158, -199.4], [183, -199.4]),
  ],

  weapons: [
    { weapon: 'shotgun', x: -16, z: -24.6 }, // Behind the trailers.
    { weapon: 'smg', x: -20.8, z: -89.6 },
    { weapon: 'flamethrower', x: 72.2, z: -179 },
    { weapon: 'rifle', x: 65.6, z: -140 }, // Across the road from the gun store, whose shelves are empty.
    { weapon: 'minigun', x: 168, z: -239.8 },
  ],
  throwables: [
    { throwable: 'frag', x: 29.6, z: -34.4 }, { throwable: 'molotov', x: -38.2, z: -30.4 }, { throwable: 'ice', x: 5.4, z: -30.6 }, { throwable: 'frag', x: -22, z: -86 }, { throwable: 'molotov', x: 2.4, z: -78 },
    { throwable: 'frag', x: -30.4, z: -97 }, { throwable: 'ice', x: -39.5, z: -133 }, { throwable: 'molotov', x: 0.6, z: -132 }, { throwable: 'frag', x: 31.4, z: -90 }, { throwable: 'ice', x: 34.4, z: -174 }, { throwable: 'frag', x: 73, z: -139 },
    { throwable: 'molotov', x: 130.4, z: -218.8 }, { throwable: 'ice', x: 134.4, z: -187.4 }, { throwable: 'frag', x: 154, z: -240 }, { throwable: 'molotov', x: 182.6, z: -236 },
  ],
  items: [
    { item: 'ammo', x: 15, z: 7 }, { item: 'medkit', x: 30.8, z: -25 }, { item: 'ammo', x: 17.4, z: -44 },
    { item: 'medkit', x: -38, z: -36 }, { item: 'ammo', x: -11.4, z: -28 }, { item: 'armor', x: 5.6, z: -34 }, { item: 'ammo', x: 12, z: -69 }, { item: 'medkit', x: 17, z: -90.4 }, { item: 'ammo', x: -12, z: -86 }, { item: 'medkit', x: -26, z: -77 }, { item: 'armor', x: 13, z: -85 },
    { item: 'ammo', x: -56.6, z: -88 }, { item: 'medkit', x: -43, z: -100.6 }, { item: 'ammo', x: -26.6, z: -89.4 }, { item: 'medkit', x: 12, z: -89.4 }, { item: 'ammo', x: -6, z: -89.6 }, { item: 'armor', x: -26, z: -128.6 }, { item: 'ammo', x: -13.6, z: -133.4 },
    { item: 'medkit', x: 16, z: -124 }, { item: 'ammo', x: 32, z: -145 }, { item: 'medkit', x: 34.4, z: -177 }, { item: 'ammo', x: 43, z: -168.9 }, { item: 'ammo', x: 72.4, z: -176 }, { item: 'medkit', x: 58, z: -146 }, { item: 'armor', x: 55, z: -146 }, { item: 'ammo', x: 97, z: -154 },
    { item: 'medkit', x: 115, z: -177 }, { item: 'ammo', x: 101.4, z: -194 }, { item: 'medkit', x: 146.4, z: -227.6 }, { item: 'ammo', x: 122, z: -228 }, { item: 'armor', x: 143, z: -188 }, { item: 'ammo', x: 154, z: -236 }, { item: 'medkit', x: 183, z: -224 }, { item: 'ammo', x: 172, z: -239.6 }, { item: 'medkit', x: 183, z: -203.4 },
  ],

  zombies: [
    // The highway, quiet but for those who left their cars.
    ...pack('walker', [-13, 1], [-5, -2.4], [3, 2], [10, -0.6], [18, 3]), ...pack('runner', [20, -6]),
    // The exit road.
    ...pack('walker', [23, -24], [26, -30], [21, -44], [28, -55]), ...pack('dog', [29, -43], [30, -44.6], [28.4, -45.6]), ...pack('runner', [19, -39]),
    // The trailer park, whose people never left.
    ...pack('walker', [-15.6, -50], [-16.6, -41], [-28, -31], [-12.6, -32], [0, -31.4], [-37, -40]), ...pack('runner', [-20, -29.4], [5.4, -34.6]), ...pack('brute', [-8, -29.8]),
    // The lower row.
    ...pack('walker', [12, -60], [5, -66], [0, -61], [-8, -62], [-17, -65], [-27, -60], [-34, -65]), ...pack('runner', [-18, -68], [12.6, -68.4], [-21, -58]), ...pack('dog', [-22, -68], [-23.6, -69], [-21.6, -66.8]), ...pack('brute', [-30, -62]), ...pack('walker', [31, -80], [17, -80]), ...pack('matron', [-10.4, -86]),
    // The foot of the hollow.
    ...pack('walker', [-50, -74], [-54, -80], [-47, -83], [-51, -99.8], [-45, -98]), ...pack('runner', [-55, -90], [-44, -87]), ...pack('dog', [-56, -100], [-55, -101.6], [-57, -102]), ...pack('brute', [-50, -106]),
    // The upper row.
    ...pack('walker', [-38, -113], [-31, -108], [-26, -110], [-17, -115], [-9, -113], [0, -109], [6, -110]), ...pack('runner', [-25, -118], [-9, -105], [11, -118]), ...pack('matron', [-15.4, -106]), ...pack('brute', [-1.6, -115]), ...pack('dog', [10.8, -104], [12.2, -105], [11.4, -106.6]), ...pack('walker', [-28, -92], [-14, -90], [-28.4, -131]),
    // The crossing.
    ...pack('walker', [22, -122], [27, -121], [24, -134], [21, -140], [28, -141]), ...pack('runner', [30, -138], [18, -128]), ...pack('brute', [24, -146]),
    // Main Street, where the bars had been full.
    ...pack('walker', [29, -161], [33, -168.6], [37, -160], [44, -168], [48, -159], [54, -163], [61, -167], [70, -161], [75, -165], [82, -157], [87, -161], [94, -167]), ...pack('runner', [39, -166], [52, -156], [66, -159], [88.4, -167.4], [97, -163]), ...pack('brute', [42, -155], [73, -168]), ...pack('matron', [60, -156.4], [92, -160]), ...pack('dog', [67, -149], [68.6, -148], [66, -147.4]), ...pack('walker', [58, -149], [63, -143]), ...pack('runner', [70, -145.6]),
    // Out of town.
    ...pack('walker', [107, -169], [110, -174], [105, -187], [112, -193], [107, -200]), ...pack('runner', [103, -191], [113, -188]), ...pack('dog', [115, -193], [115.6, -195], [114, -194.4]), ...pack('brute', [108, -196]),
    // The club empties.
    ...pack('walker', [118, -210], [124, -206], [123, -218.4], [133, -213], [139.4, -218.6], [138, -207]), ...pack('runner', [128, -218.6], [144.6, -212], [133, -194]), ...pack('matron', [130, -204]), ...pack('brute', [133.6, -217]), ...pack('walker', [143, -194]),
    // The last supper.
    ...pack('walker', [152, -204], [156, -212], [158, -215.6], [167, -211], [170, -217], [177, -214], [175, -202]), ...pack('runner', [158, -225], [181, -221], [165, -200.6]), ...pack('dog', [181, -231.6], [182, -233], [180.6, -234]), ...pack('matron', [168, -218.6]), ...pack('brute', [180, -208], [163, -209]), ...pack('walker', [156, -238.6], [178, -237]),
  ],

  spawns: [
    // Behind the player, or where nothing shows them come: at the ends of the streets, between the homes, in the alleys.
    { x: -33, z: 0 }, { x: 37.6, z: -1 }, { x: 18, z: -16 }, { x: 30, z: -57 }, { x: 31, z: -64 },
    { x: -36, z: -22.1 }, { x: 5, z: -22.1 }, { x: -19.4, z: -23 }, { x: -28.6, z: -51 }, { x: -12.9, z: -82 }, { x: -26, z: -74.4 }, { x: 13, z: -75.6 }, { x: 32, z: -91 }, { x: 16, z: -87 },
    { x: -57, z: -62 }, { x: -58, z: -78 }, { x: -50, z: -118 }, { x: -58, z: -110 }, { x: -31, z: -89.6 }, { x: -15.4, z: -89 }, { x: 0, z: -89.4 }, { x: -39.5, z: -126 }, { x: -13.5, z: -126 }, { x: 0.4, z: -126 },
    { x: 31, z: -112 }, { x: 17, z: -106 }, { x: 16, z: -138 }, { x: 32, z: -135 }, { x: 15, z: -154 }, { x: 16, z: -168 }, { x: 35.4, z: -173 }, { x: 73, z: -181 }, { x: 62.6, z: -140.4 }, { x: 73, z: -146 }, { x: 113, z: -157 }, { x: 113.6, z: -164 },
    { x: 100, z: -181 }, { x: 116, z: -188.6 }, { x: 101, z: -203 }, { x: 101, z: -212 }, { x: 122, z: -232 }, { x: 144, z: -231.6 }, { x: 131.6, z: -187.4 }, { x: 135.6, z: -196 }, { x: 153.4, z: -233 }, { x: 183, z: -240 }, { x: 164.6, z: -240 }, { x: 183.6, z: -215 },
  ],
};
