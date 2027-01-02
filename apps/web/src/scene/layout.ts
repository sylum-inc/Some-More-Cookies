/**
 * Where everything at a campsite stands.
 *
 * Split out of `World.tsx` because it is data and arithmetic with no React and
 * no three.js in it, and because three different layers now need to agree
 * about it: the scene that draws the props, the walkable world that decides
 * what you can bump into, and the simulation that has to place the campsite's
 * own landmarks somewhere that is not inside the freezer. One of those used to
 * be impossible without importing the renderer into the state layer.
 */

import { bankDistance, inSpate, type RadioPlace, type WaterBasin } from '@somemore/sim';

/** Where everything stands. The fire pit is the origin of the world. */
export const LAYOUT = {
  /** The player's bearing around the fire, radians. */
  playerBearing: 0.42,
  /** How far the player stands from the fire while roasting. */
  playerDistance: 1.5,
  /*
   * The stump. Off to one side of the way in: it stood exactly between the
   * trail and the pit, and the first thing anybody saw was a burning stump.
   */
  assemblyTable: [0.7, 0.34, 1.81] as [number, number, number],
  /** The log people sit on. */
  logSeat: [-1.5, 0, 0.9] as [number, number, number],
  /**
   * Where the radio has been left: its feet on top of the log, and its front to
   * the fire and whoever is round it. The top of the log is that high there.
   */
  radio: [-1.72, 0.364, 0.54] as [number, number, number],
  radioTurned: 1.99,
  /** The torch, lying on the same log. */
  torch: [-1.24, 0.4, 1.33] as [number, number, number],
  machine: [-2.75, 0, 1.75] as [number, number, number],
  /** Yaw so the machine's face (+Z in its local frame) looks into the clearing. */
  machineRotation: 1.03,
  trailStart: [7.5, 0, 6.2] as [number, number, number],
};

/** The radio on the log again, as the rules have it: where its feet are, and the bearing of its front. */
export const ON_THE_LOG: RadioPlace = { x: LAYOUT.radio[0], y: LAYOUT.radio[1], z: LAYOUT.radio[2], facing: Math.PI / 2 - LAYOUT.radioTurned };

/** As far out from the fire as the litter is laid, metres. */
export const LITTER_TO_M = 9.4;

/**
 * How low the ground is where the water covers it. Just above the surface,
 * which laps. Only where there is any water: see `isWater`.
 */
export const WATERLINE = -0.14;


/**
 * Whether there is water over this ground, rather than the ground being low.
 *
 * The land rolls, and in a hollow forty metres from any lake it goes further
 * down than the lake's surface does. Everything that kept out of the water by
 * asking only how low the ground was left those hollows bare, and the one
 * thing that looks for water, the duckweed, went and floated in them.
 */
export function isWater(basin: WaterBasin | undefined, x: number, z: number, ground: number): boolean {
  if (!basin || ground >= WATERLINE) return false;
  // As far up its own bank as the surface is drawn: `plan` in `Shore.tsx`.
  return bankDistance(basin, x, z) < (basin.halfWidthM === undefined ? 1.5 : 0.45);
}

/**
 * And whether there ever is, which is what anything that grows there goes by.
 *
 * A creek is wider on some evenings than on others, and what stands beside it
 * has been there through all of them: so it is out of the whole of its bed,
 * wherever the edge of the water happens to be tonight.
 */
export function floods(basin: WaterBasin | undefined, x: number, z: number, ground: number): boolean {
  if (basin?.fullHalfWidthM === undefined) return isWater(basin, x, z, ground);
  return bankDistance(inSpate(basin), x, z) < 0.05;
}

/** Transforms a point in the machine's local frame into world space. */
export function machineToWorld(local: [number, number, number]): [number, number, number] {
  const yaw = LAYOUT.machineRotation;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return [
    LAYOUT.machine[0] + local[0] * cos + local[2] * sin,
    LAYOUT.machine[1] + local[1],
    LAYOUT.machine[2] - local[0] * sin + local[2] * cos,
  ];
}

/**
 * Which way somebody working at the stump is facing: across it, at the fire.
 *
 * They used to stand between the two, with their back to the only thing worth
 * looking at, and build a s'more against a patch of dark ground.
 */
export const BENCH_FACING = Math.atan2(-LAYOUT.assemblyTable[2], -LAYOUT.assemblyTable[0]);

/**
 * The stump's own frame, which is that person's: +X is their right, −Z is away
 * from them, and nothing is the middle of the top of it. Everything on it is
 * written this way, and so is where a piece of a s'more has been put down.
 */
export const BENCH_YAW = Math.atan2(-Math.cos(BENCH_FACING), -Math.sin(BENCH_FACING));

export function benchToWorld([right, up, near]: readonly [number, number, number]): [number, number, number] {
  const cos = Math.cos(BENCH_FACING);
  const sin = Math.sin(BENCH_FACING);
  return [
    LAYOUT.assemblyTable[0] - sin * right - cos * near,
    LAYOUT.assemblyTable[1] + up,
    LAYOUT.assemblyTable[2] + cos * right - sin * near,
  ];
}

/** And back: where on it this is, as (right, near). */
export function worldToBench(x: number, z: number): { x: number; z: number } {
  const cos = Math.cos(BENCH_FACING);
  const sin = Math.sin(BENCH_FACING);
  const dx = x - LAYOUT.assemblyTable[0];
  const dz = z - LAYOUT.assemblyTable[2];
  return { x: -sin * dx + cos * dz, z: -cos * dx - sin * dz };
}

/** On the stump, in its own frame. */
export const LANTERN_AT = [-0.15, 0, -0.112] as const;
export const BAG_AT = [0.152, 0, -0.11] as const;

/** Where the feet go for each of the two jobs that have a place. */
export const BENCH_STAND = benchToWorld([0, 0, 0.66]);

/**
 * Far enough back to see all of it at once, which is what a machine with a
 * dozen things to do on it needs. A phone held upright sees half as wide, so it
 * is held from further back still.
 */
export function machineStand(aspect: number): [number, number, number] {
  const upright = Math.max(0, Math.min(1, (1.15 - aspect) / 0.65));
  return machineToWorld([0.06 - upright * 0.04, 0, 1.98 + upright * 0.27]);
}

/**
 * The things that stand at every campsite, whatever environment it is, and the
 * two places somebody has to be able to stand.
 *
 * One list, used for what you can walk into and for where a landmark may not
 * be put. They were two lists until a bear box was placed inside the SM-01.
 */
export function campFurniture(): readonly { id?: string; x: number; z: number; radius: number }[] {
  return [
    { x: 0, z: 0, radius: 0.62 },
    { id: 'machine', x: LAYOUT.machine[0], z: LAYOUT.machine[2], radius: 0.9 },
    { x: LAYOUT.assemblyTable[0], z: LAYOUT.assemblyTable[2], radius: 0.5 },
    { x: LAYOUT.logSeat[0], z: LAYOUT.logSeat[2], radius: 1.1 },
    { x: 1.7, z: -0.9, radius: 0.6 },
    { x: BENCH_STAND[0], z: BENCH_STAND[2], radius: 0.4 },
    ...[1.6, 0.5].map((aspect) => ({ x: machineStand(aspect)[0], z: machineStand(aspect)[2], radius: 0.4 })),
  ];
}

/** Stable numeric seed from a campsite id. Shared with the app. */
export function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/* -------------------------------------------------------------------------- */
/* How closed the horizon is                                                  */
/* -------------------------------------------------------------------------- */

/** The catalogue's six-step canopy axis. */
export type TreeCover = 'none' | 'sparse' | 'open' | 'moderate' | 'dense' | 'canopy';

/**
 * How many trees each step of `character.treeCover` means.
 *
 * The renderer used to derive its treeline by summing the density of every
 * vegetation kit over 2.5 m tall, which is a reasonable-sounding rule that
 * quietly contradicted the axis the catalogue actually grades campsites on:
 *
 *     cedar_switchback   canopy     36 trees
 *     loonwater_narrows  moderate   77 trees
 *     pine_hollow        dense      65 trees
 *     lantern_mesa       none        2 trees
 *
 * A temperate rainforest drawn half as closed-in as a lake shore, and a mesa
 * with two trees on it. The kits are the authority on *what grows here* — how
 * tall, how dense underfoot, which of them a weak device may drop — and they
 * are still what the understorey is built from. They were never the authority
 * on how much sky is left, and `treeCover` always was.
 *
 * Bands rather than fixed counts, so the kits still have a say: a campsite
 * sits low in its band or high in it according to how much canopy vegetation
 * its manifest declares. Two `dense` campsites are not the same wood.
 */
const COVER_BAND: Record<TreeCover, { min: number; max: number }> = {
  none: { min: 0, max: 0 },
  sparse: { min: 4, max: 13 },
  open: { min: 19, max: 34 },
  moderate: { min: 40, max: 58 },
  dense: { min: 62, max: 82 },
  canopy: { min: 86, max: 106 },
};

/**
 * The treeline for a campsite.
 *
 * `canopyDensity` is the summed density of the manifest's tall vegetation
 * kits, in instances per hundred square metres — the old rule's own input,
 * kept as the position within the band rather than thrown away.
 */
export function treesForCover(cover: TreeCover, canopyDensity: number): number {
  const band = COVER_BAND[cover];
  if (band.max === 0) return 0;
  // Forty per hundred square metres is a thick stand; past that the axis has
  // already said everything there is to say.
  const within = Math.min(1, Math.max(0, canopyDensity / 40));
  return Math.round(band.min + (band.max - band.min) * within);
}
