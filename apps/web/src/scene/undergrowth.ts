/**
 * Where everything low at a campsite grows.
 *
 * The catalogue says where, in words: bracken "thickest along the creek
 * path", salal that "holds the trail edge", moss "only in the warm ground
 * around the vents, in rings", weeds "through the sleeper gaps in a perfectly
 * straight line". All of it used to go down by one rule, clumps scattered over
 * a disc, so every campsite's planting was the same planting in a different
 * green. Here each kind has its own habit.
 *
 * Pure, like `wood.ts`, so that a test can say whether the moss is in rings.
 */

import { Rng, bankDistance, clamp01, hashString, inSpate, mixSeeds, smoothstep, type WaterBasin } from '@somemore/sim';
import { BRUSH_SPEC, BRUSH_VARIANTS, KIT_BRUSH } from '../render/brush.js';
import type { BrushKind } from '../render/brushAtlas.js';
import { WATERLINE, floods } from './layout.js';
import { TRAIL_BEARING } from './wood.js';

export interface BrushKit {
  readonly kitId: string;
  /** Plants per hundred square metres, where it grows. */
  readonly density: number;
  readonly minHeight: number;
  readonly maxHeight: number;
}

export interface Plant {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Against the height its shape was built at. */
  readonly scale: number;
  readonly rotation: number;
  /** Which way is up for it, as the level part of a unit vector. */
  readonly leanX: number;
  readonly leanZ: number;
  readonly variant: number;
  /** 0..1, its own shade among its neighbours. */
  readonly tone: number;
}

export interface Planting {
  readonly kitId: string;
  readonly kind: BrushKind;
  readonly plants: readonly Plant[];
}

export interface UndergrowthOptions {
  readonly seed: number;
  /** The walkable radius. Planted a little past it, like the wood. */
  readonly radius: number;
  readonly kits: readonly BrushKit[];
  /** The ground as it is drawn, which is what a mat has to lie on. */
  readonly ground: (x: number, z: number) => number;
  readonly basin?: WaterBasin;
  /** The water's surface, for what floats on it. */
  readonly surfaceY?: number;
  /** What stands over the ground: where, how thick, and how far its crown goes. */
  readonly trees?: readonly { readonly x: number; readonly z: number; readonly trunk: number; readonly crown: number }[];
  readonly keepOut?: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  /** And where there is none of it either, though everything else grows where it would have with something there. */
  readonly bare?: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  readonly landmarks?: readonly { readonly id: string; readonly x: number; readonly z: number }[];
  /** There is a line of rails through it. */
  readonly line?: boolean;
}

const TAU = Math.PI * 2;
/** How far past the fence it goes on. */
const BEYOND_FENCE_M = 5;
/** Nothing at all grows nearer the fire than this. People have camped here. */
export const TRODDEN_M = 3.4;
/** Half the width of the path in. */
const PATH_HALF_M = 1.15;
/** And of one of the smaller plants. */
const HALF_A_PLANT_M = 0.2;
/** Which way the wind has been blowing for the last few hundred years. */
const PREVAILING = 0.9;

/* -------------------------------------------------------------------------- */
/* A place, as a plant sees it                                                */
/* -------------------------------------------------------------------------- */

interface Site {
  readonly x: number;
  readonly z: number;
  /** Metres from the fire. */
  readonly out: number;
  /** Metres along the path from the fire, negative on the far side of it. */
  readonly along: number;
  /** Metres to the side of the middle of the path. */
  readonly aside: number;
  /** Metres from the water's edge: positive on land. Large where there is none. */
  readonly bank: number;
  /** 0 in the open, 1 at the edge of the trees, 0 again in the dark under them. */
  readonly fringe: number;
}

/** Smooth noise, 0..1, with patches about `metres` across. */
function patches(seed: number, metres: number): (x: number, z: number) => number {
  const at = (i: number, j: number): number => new Rng(mixSeeds(mixSeeds(seed, i + 4096), j + 4096)).next();
  const known = new Map<number, number>();
  const corner = (i: number, j: number): number => {
    const key = (i + 4096) * 8192 + j + 4096;
    let value = known.get(key);
    if (value === undefined) {
      value = at(i, j);
      known.set(key, value);
    }
    return value;
  };
  return (x, z) => {
    const u = x / metres;
    const v = z / metres;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = smoothstep(0, 1, u - i);
    const b = smoothstep(0, 1, v - j);
    const top = corner(i, j) * (1 - a) + corner(i + 1, j) * a;
    const bottom = corner(i, j + 1) * (1 - a) + corner(i + 1, j + 1) * a;
    return top * (1 - b) + bottom * b;
  };
}

/** A bump one unit high at `middle`, gone `width` either side of it. */
const near = (value: number, middle: number, width: number): number => {
  const d = (value - middle) / width;
  return Math.exp(-d * d);
};

/**
 * How a kind grows: how many times the catalogue's own density, by place.
 *
 * The catalogue's number is for ground the plant likes. In a thicket it is
 * several times that and between thickets it is nothing, which comes to about
 * the same number of plants and looks like somewhere instead of a sprinkling.
 */
interface Habit {
  readonly grows: (site: Site, tools: { noise: (metres: number) => (x: number, z: number) => number }) => number;
  /** The most `grows` can say. */
  readonly peak: number;
  /** How near the fire. Tall things stay back, or they are all you can see. */
  readonly from: number;
  /** Lies on the slope rather than standing up from it. */
  readonly lies?: boolean;
  /** Which way it is turned, when that is not up to chance. */
  readonly faces?: number;
  /** How evenly it is spaced: 1 is anywhere in its square, 0 is a grid. */
  readonly jitter?: number;
  readonly floats?: boolean;
}

/** Turns noise into patches with bare ground between them. */
const thicket = (noise: number, from: number, to: number): number => smoothstep(from, to, noise);

const HABITS: Partial<Record<BrushKind, Habit>> = {
  // "Wall to wall on the slope."
  swordfern: { from: 3.9, peak: 1.5, grows: (s, t) => 0.55 + s.fringe * 0.45 + t.noise(3.5)(s.x, s.z) * 0.5 },
  // "Along the wet seep. The trail carefully goes around it."
  devils_club: {
    from: 5.4,
    peak: 4.4,
    grows: (s, t) => (s.along > 0 && s.aside < 3 ? 0 : near(s.bank, 1.3, 1.7) * 4.2 * (0.5 + t.noise(3)(s.x, s.z)) + thicket(t.noise(6)(s.x, s.z), 0.72, 0.8) * 2),
  },
  // "Thickest along the creek path."
  bracken: {
    from: 4,
    peak: 2.8,
    grows: (s, t) => (thicket(t.noise(4.5)(s.x, s.z), 0.4, 0.62) * 1.25 + near(s.bank, 1.6, 2.4) * 2.2) * (0.6 + s.fringe * 0.5) + 0.12,
  },
  // "In the sheltered channels."
  rust_bracken: {
    from: 4.2,
    peak: 3.4,
    grows: (s, t) => {
      const channel = 1 - Math.abs(t.noise(9)(s.x, s.z) - 0.5) * 2;
      return thicket(channel, 0.86, 0.95) * 2.6 + near(s.bank, 1.2, 1.8) * 1.6;
    },
  },
  palmetto: { from: 5.2, peak: 2.4, grows: (s, t) => thicket(t.noise(5)(s.x, s.z), 0.44, 0.6) * 2.3 },
  // "Holds the trail edge."
  salal: {
    from: 5.6,
    peak: 5,
    grows: (s, t) =>
      (s.along > 4.5 ? near(s.aside, 3, 0.8) * 4.8 * (0.6 + 0.4 * t.noise(3)(s.x, s.z)) : 0) +
      thicket(t.noise(6)(s.x, s.z), 0.62, 0.74) * 2.6 * clamp01((s.bank - 3) / 3),
  },
  // "Wall to wall in every direction."
  heather: { from: TRODDEN_M, peak: 1.2, grows: (s, t) => 0.86 + t.noise(4)(s.x, s.z) * 0.34 },
  // "On the shelf above the tarn."
  alpine_heather: {
    from: 3.7,
    peak: 4,
    lies: true,
    grows: (s, t) => thicket(t.noise(4)(s.x, s.z), 0.5, 0.64) * 1.7 + near(s.bank, 3.2, 2.6) * 2.4 * t.noise(3)(s.x, s.z),
  },
  // Desert scrub keeps its distance from its neighbours: they share the water.
  blackbrush: { from: 4, peak: 1, jitter: 0.6, grows: () => 1 },
  rabbitbrush: { from: 4.4, peak: 2, grows: (s, t) => thicket(t.noise(6)(s.x, s.z), 0.34, 0.6) * 1.9 },
  lupine: { from: 3.8, peak: 4, grows: (s, t) => thicket(t.noise(5)(s.x, s.z), 0.58, 0.72) * 4 },
  // "Low mats in the rock hollows."
  lichen: { from: TRODDEN_M, peak: 2.4, lies: true, grows: (s, t) => thicket(t.noise(3.4)(s.x, s.z), 0.46, 0.62) * 2.2 + 0.1 },
  cotton_grass: { from: 3.8, peak: 2.6, grows: (s, t) => thicket(t.noise(5.5)(s.x, s.z), 0.48, 0.66) * 2.2 + near(s.bank, 1.4, 2) },
  dune_grass: {
    from: 3.9,
    peak: 2.2,
    grows: (s, t) => (0.2 + thicket(t.noise(6)(s.x, s.z), 0.42, 0.62) * 1.9) * clamp01((s.bank - 1.5) / 3.5),
  },
  // "Growing out of the gravel where the causeway was built up."
  salt_grass: { from: TRODDEN_M, peak: 5, grows: (s) => (s.along > 0 ? near(s.aside, 2, 1) * 4.6 : 0) + 0.5 },
  // "At the island margin, and nothing at all past twenty metres."
  pickleweed: { from: TRODDEN_M, peak: 7, grows: (s, t) => (s.out > 20 ? 0 : near(s.bank, 0.9, 1.5) * 6.5 * (0.4 + t.noise(2.5)(s.x, s.z)) + 0.35) },
  // The densest thing in the catalogue. Thin only where the gravel bar is.
  shortgrass: { from: TRODDEN_M, peak: 1.2, grows: (s, t) => (0.7 + t.noise(4)(s.x, s.z) * 0.5) * clamp01((s.bank - 0.4) / 2.4) },
  crust: { from: TRODDEN_M, peak: 2.4, lies: true, grows: (s, t) => thicket(t.noise(4)(s.x, s.z), 0.48, 0.6) * 2.3 },
  cushion: { from: TRODDEN_M, peak: 1.9, lies: true, grows: (s, t) => thicket(t.noise(2.6)(s.x, s.z), 0.4, 0.62) * 1.7 + 0.15 },
  krummholz: { from: 5, peak: 1, jitter: 0.7, faces: PREVAILING, grows: () => 1 },
  // A skin in rafts, not a lid: the black water is the reason to be here.
  duckweed: { from: 5, peak: 1.4, floats: true, grows: (s, t) => thicket(t.noise(4.2)(s.x, s.z), 0.52, 0.64) * 1.4 },
};

/** Three ages, by share, and where in the catalogue's range of heights each is. */
const AGES = [
  { share: 0.3, low: 0, high: 0.2 },
  { share: 0.52, low: 0.36, high: 0.6 },
  { share: 0.18, low: 0.84, high: 1 },
] as const;

export function plantUndergrowth(options: UndergrowthOptions): Planting[] {
  const { basin, ground } = options;
  // What grows beside a creek grows beside the whole of its bed, whatever there is in it tonight.
  const spate = basin && inSpate(basin);
  const reach = options.radius + BEYOND_FENCE_M;
  const keepOut = options.keepOut ?? [];
  const bare = options.bare ?? [];
  const trees = options.trees ?? [];
  const fringe = fringeOf(trees, reach);
  const trunks = bins(trees, reach);
  const cosT = Math.cos(TRAIL_BEARING);
  const sinT = Math.sin(TRAIL_BEARING);

  const siteAt = (x: number, z: number): Site => ({
    x,
    z,
    out: Math.hypot(x, z),
    along: x * cosT + z * sinT,
    aside: Math.abs(-x * sinT + z * cosT),
    bank: spate ? bankDistance(spate, x, z) : 1e3,
    fringe: fringe(x, z),
  });

  /** Whether anything may grow here at all, with `room` metres to spare. */
  const open = (site: Site, from: number, room: number, rng: Rng): boolean => {
    if (site.out < from || site.out > reach) return false;
    // The clearing thins out rather than stopping, or it reads as mown.
    if (rng.next() > 0.12 + 0.88 * clamp01((site.out - from) / 2.2)) return false;
    if (site.along > 0 && site.aside < PATH_HALF_M + room + rng.range(-0.15, 0.35)) return false;
    for (const thing of keepOut) if (Math.hypot(thing.x - site.x, thing.z - site.z) < thing.radius + room) return false;
    // On the way in it is `aside`. The line is beside that, and is no better.
    if (room > 0 && options.line && Math.abs(-site.x * sinT + site.z * cosT - TRACK.offsetM) < BALLAST_M + room * 0.6) return false;
    return !trunks(site.x, site.z, room * 0.3);
  };

  return options.kits.flatMap((kit): Planting[] => {
    const kind = KIT_BRUSH[kit.kitId];
    if (!kind) return [];
    const spec = BRUSH_SPEC[kind];
    const seed = mixSeeds(options.seed, hashString(kit.kitId));
    const rng = new Rng(seed);
    const fields = new Map<number, (x: number, z: number) => number>();
    const noise = (metres: number): ((x: number, z: number) => number) => {
      let field = fields.get(metres);
      if (!field) {
        field = patches(mixSeeds(seed, Math.round(metres * 10)), metres);
        fields.set(metres, field);
      }
      return field;
    };
    const plants: Plant[] = [];
    const habit = HABITS[kind];
    const stand: SpecialTools['stand'] = (x, z, o = {}) => {
      const floor = ground(x, z);
      // On the water or beside it. Nothing here does both.
      if (floods(basin, x, z, floor) !== (habit?.floats === true)) return false;
      let roll = rng.next();
      let age: (typeof AGES)[number] = AGES[2];
      for (const each of AGES) {
        if (roll < each.share) {
          age = each;
          break;
        }
        roll -= each.share;
      }
      const height = kit.minHeight + (kit.maxHeight - kit.minHeight) * rng.range(Math.max(age.low, o.from ?? 0), Math.max(age.high, o.from ?? 0));
      // A mat lies along the slope under it. Everything else grows up.
      const slope = o.lies ? slopeAt(ground, x, z) : [rng.range(-0.07, 0.07), rng.range(-0.07, 0.07)];
      const plant: Plant = {
        x,
        // Proud of the surface by more than the ripples on still water.
        y: habit?.floats ? (options.surfaceY ?? WATERLINE) + 0.035 : floor + (o.lies ? 0.012 : -0.015),
        z,
        scale: height / spec.nominalM,
        rotation: o.rotation ?? rng.range(0, TAU),
        leanX: slope[0] as number,
        leanZ: slope[1] as number,
        variant: rng.int(0, BRUSH_VARIANTS - 1),
        tone: rng.next(),
      };
      if (!bare.some((place) => Math.hypot(place.x - x, place.z - z) < place.radius + HALF_A_PLANT_M)) plants.push(plant);
      return true;
    };

    const special = SPECIAL[kind];
    if (special) {
      special({ kit, rng, options, stand, siteAt, open, reach });
      return [{ kitId: kit.kitId, kind, plants }];
    }
    if (!habit) return [];

    /*
     * A square of ground each, and a plant somewhere in it if it likes it
     * there. Thrown down at random instead, half of a field "wall to wall" in
     * heather is doubled up and the other half is bare.
     */
    const step = Math.sqrt(100 / (kit.density * habit.peak));
    const half = Math.ceil(reach / step);
    const loose = habit.jitter ?? 1;
    const room = Math.min(0.7, kit.maxHeight * 0.4);
    for (let i = -half; i <= half; i++) {
      for (let j = -half; j <= half; j++) {
        const x = (i + 0.5 + rng.range(-0.5, 0.5) * loose) * step;
        const z = (j + 0.5 + rng.range(-0.5, 0.5) * loose) * step;
        const lot = rng.next();
        const site = siteAt(x, z);
        if (site.out > reach || lot * habit.peak > habit.grows(site, { noise })) continue;
        if (!open(site, habit.from, room, rng)) continue;
        stand(x, z, {
          ...(habit.lies ? { lies: true } : {}),
          ...(habit.faces === undefined ? {} : { rotation: -habit.faces + rng.range(-0.3, 0.3) }),
        });
      }
    }
    return [{ kitId: kit.kitId, kind, plants }];
  });
}

/* -------------------------------------------------------------------------- */
/* The ones that grow in a shape                                              */
/* -------------------------------------------------------------------------- */

interface SpecialTools {
  readonly kit: BrushKit;
  readonly rng: Rng;
  readonly options: UndergrowthOptions;
  /** Puts one down, and says whether it could stand there. */
  readonly stand: (x: number, z: number, o?: { lies?: boolean; rotation?: number; from?: number }) => boolean;
  readonly siteAt: (x: number, z: number) => Site;
  readonly open: (site: Site, from: number, room: number, rng: Rng) => boolean;
  readonly reach: number;
}

/** Nothing with a woody stem has got up through that much stone. Half the width of it, metres. */
const BALLAST_M = 1.75;
/** How far the line is the campsite's own, and what grows on it is planted with everything else. */
const ITS_OWN_M = 38;

/**
 * And out beside it, as far as it goes: the same weeds in the same row, and the
 * brush, for as far to either side as any of it is drawn. In the plantings that
 * are there already, because each of those is two things to draw however many
 * there are in it.
 */
export function growAlong(plantings: readonly Planting[], { seed, kits, farM, height }: {
  readonly seed: number;
  readonly kits: readonly BrushKit[];
  /** How far the line goes. */
  readonly farM: number;
  /** How high the ground is, so far along it and so far to the side of the middle. */
  readonly height: (along: number, aside: number) => number;
}): Planting[] {
  const [c, s] = [Math.cos(TRACK.bearing), Math.sin(TRACK.bearing)];
  return plantings.map((planting) => {
    const { kind } = planting;
    const kit = kits.find(({ kitId }) => kitId === planting.kitId);
    if (!kit || (kind !== 'track_weed' && kind !== 'rabbitbrush')) return planting;
    const rng = new Rng(mixSeeds(seed, hashString(`${kit.kitId}/along`)));
    const thick = patches(mixSeeds(seed, 0x11e), 9);
    const more: Plant[] = [];
    const put = (along: number, aside: number, height01: number): void => {
      const across = TRACK.offsetM + aside;
      more.push({
        x: c * along - s * across,
        y: height(along, aside) - 0.015,
        z: s * along + c * across,
        scale: (kit.minHeight + (kit.maxHeight - kit.minHeight) * height01) / BRUSH_SPEC[kind].nominalM,
        rotation: rng.range(0, TAU),
        leanX: rng.range(-0.07, 0.07),
        leanZ: rng.range(-0.07, 0.07),
        variant: rng.int(0, BRUSH_VARIANTS - 1),
        tone: rng.next(),
      });
    };
    for (const way of [-1, 1]) {
      if (kind === 'track_weed') {
        for (let along = ITS_OWN_M; along < farM; along += TRACK.sleeperM) {
          for (const [row, chance] of [[0, 0.82], [-0.42, 0.26], [0.42, 0.26], [-1.05, 0.34], [1.05, 0.34]] as const) {
            if (rng.chance(chance)) put(way * (along + rng.range(-0.1, 0.1)), row + rng.range(-0.07, 0.07), rng.next() ** 1.4);
          }
        }
        continue;
      }
      // Thinner the further from the line, because from the line that is how it looks the same.
      const cell = 2.3;
      for (let along = ITS_OWN_M; along < farM + 40; along += cell) {
        for (let k = 0; k < 15; k++) {
          for (const side of [-1, 1]) {
            const [a, b] = [along + rng.range(0, cell), 2.9 + (k + rng.next()) * cell];
            const lot = rng.next();
            const grows = clamp01((thick(way * a, side * b) - 0.3) * 3.2) * (1 - 0.6 * clamp01(b / 34));
            if (lot < grows) put(way * a, side * b, rng.next() ** 1.2);
          }
        }
      }
    }
    return { ...planting, plants: [...planting.plants, ...more] };
  });
}

/** How far from the middle of a vent each ring of moss is, and how whole it is. */
export const MOSS_RINGS = [[1.3, 1], [2.3, 0.8], [3.5, 0.5]] as const;

/** How far the old track passes from the fire, and which way it runs: beside the way in, which is how you find a halt. */
export const TRACK = { bearing: TRAIL_BEARING, offsetM: -7.4, gaugeM: 1.44, sleeperM: 0.75 } as const;

const SPECIAL: Partial<Record<BrushKind, (tools: SpecialTools) => void>> = {
  /**
   * "Growing through the sleeper gaps in a perfectly straight line for four
   * hundred metres, which is the single most effective piece of storytelling
   * in the environment." The line is the point: one row between the rails and
   * one outside each, a plant to a gap, missing where a gap has none.
   */
  track_weed: ({ rng, stand, siteAt, open, reach }) => {
    const c = Math.cos(TRACK.bearing);
    const s = Math.sin(TRACK.bearing);
    const gaps = Math.ceil(reach / TRACK.sleeperM);
    for (let i = -gaps; i <= gaps; i++) {
      for (const [row, chance] of [[0, 0.94], [-0.42, 0.55], [0.42, 0.55], [-1.05, 0.5], [1.05, 0.5]] as const) {
        if (!rng.chance(chance)) continue;
        const along = (i + 0.5) * TRACK.sleeperM + rng.range(-0.1, 0.1);
        const across = TRACK.offsetM + row + rng.range(-0.07, 0.07);
        const site = siteAt(c * along - s * across, s * along + c * across);
        if (open(site, TRODDEN_M, 0, rng)) stand(site.x, site.z);
      }
    }
  },

  /**
   * "Growing only in the warm ground around the vents, in rings."
   *
   * A hot bare middle, then a ring at each distance the heat has settled at,
   * and bare ash between them. Wide enough apart to be seen between, or three
   * rings are one green blot.
   */
  thermal_moss: ({ kit, rng, options, stand, siteAt, open }) => {
    for (const vent of ventsOf(options)) {
      for (const [radius, weight] of MOSS_RINGS) {
        const count = Math.round((kit.density / 40) * radius * TAU * 3.1);
        // The outer ones are broken, where the ground has gone cold.
        const cold = rng.range(0, TAU);
        for (let i = 0; i < count; i++) {
          const a = ((i + rng.range(-0.3, 0.3)) / count) * TAU;
          const warmth = 0.5 + 0.5 * Math.cos(a - cold) + 0.3 * Math.sin(a * 3 + cold);
          if (warmth < (1 - weight) * 1.1) continue;
          const r = radius + rng.range(-0.13, 0.13);
          const site = siteAt(vent.x + Math.cos(a) * r, vent.z + Math.sin(a) * r);
          if (open(site, TRODDEN_M, 0.1, rng)) stand(site.x, site.z, { lies: true, from: weight * 0.5 });
        }
      }
    }
  },

  /** "Along the wall base and in the lee of the hags." */
  foxglove: ({ kit, rng, options, stand, siteAt, open, reach }) => {
    const total = Math.round((kit.density / 100) * Math.PI * reach * reach);
    const walls = (options.landmarks ?? []).filter((l) => l.id === 'the_fold' || l.id === 'the_gate');
    // In companies, because a foxglove seeds where it stood.
    const companies: { x: number; z: number; spread: number; size: number }[] = walls.map((l) => ({ x: l.x, z: l.z, spread: 2.1, size: 9 }));
    for (let i = 0; i < Math.round(total / 7); i++) {
      const a = rng.range(0, TAU);
      const r = rng.range(5.4, reach);
      companies.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, spread: 0.9, size: rng.int(2, 7) });
    }
    for (const company of companies) {
      // A few goes each: a wall is a thing to keep out of, and so is the path.
      let standing = 0;
      for (let go = 0; go < company.size * 4 && standing < company.size; go++) {
        const a = rng.range(0, TAU);
        const r = company.spread * rng.range(0.55, 1.1);
        const site = siteAt(company.x + Math.cos(a) * r, company.z + Math.sin(a) * r);
        if (open(site, 4.6, 0.3, rng) && stand(site.x, site.z)) standing++;
      }
    }
  },
};

/** "Fumaroles in a rough triangle around the site." One of them has a name. */
export function ventsOf(options: Pick<UndergrowthOptions, 'landmarks' | 'seed'>): { x: number; z: number }[] {
  const named = options.landmarks?.find((l) => l.id === 'steam_vents');
  const rng = new Rng(mixSeeds(options.seed, 0x7e47));
  const first = named ? Math.atan2(named.z, named.x) : rng.range(0, TAU);
  return [0, 1, 2].map((k) => {
    if (k === 0 && named) return { x: named.x, z: named.z };
    const a = first + (k / 3) * TAU + rng.range(-0.3, 0.3);
    const r = rng.range(7.5, 11);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
}

/* -------------------------------------------------------------------------- */
/* The wood overhead                                                          */
/* -------------------------------------------------------------------------- */

/**
 * How much of an edge there is overhead, 0..1.
 *
 * A hump rather than a ramp: nothing much grows in the open and nothing much
 * grows under a closed stand, and the fringe between is where a wood is
 * impassable. On a two-metre lattice, which is finer than anybody can see and
 * costs a write a tree instead of a tree a plant.
 */
function fringeOf(trees: NonNullable<UndergrowthOptions['trees']>, reach: number): (x: number, z: number) => number {
  if (trees.length === 0) return () => 0;
  const step = 2;
  const cells = Math.ceil((reach * 2) / step) + 2;
  const half = (cells * step) / 2;
  const shade = new Float32Array(cells * cells);
  for (const tree of trees) {
    const crown = Math.min(6, Math.max(step, tree.crown));
    for (let i = Math.max(0, Math.floor((tree.x - crown + half) / step)); i <= Math.min(cells - 1, Math.floor((tree.x + crown + half) / step)); i++) {
      for (let j = Math.max(0, Math.floor((tree.z - crown + half) / step)); j <= Math.min(cells - 1, Math.floor((tree.z + crown + half) / step)); j++) {
        const d = Math.hypot((i + 0.5) * step - half - tree.x, (j + 0.5) * step - half - tree.z);
        if (d < crown) shade[j * cells + i] = (shade[j * cells + i] as number) + (1 - d / crown);
      }
    }
  }
  return (x, z) => {
    const i = Math.min(cells - 1, Math.max(0, Math.floor((x + half) / step)));
    const j = Math.min(cells - 1, Math.max(0, Math.floor((z + half) / step)));
    return Math.sin(Math.min(1, (shade[j * cells + i] as number) / 2.2) * Math.PI);
  };
}

/** Whether a point is inside a trunk, without asking every tree. */
function bins(trees: NonNullable<UndergrowthOptions['trees']>, reach: number): (x: number, z: number, room: number) => boolean {
  const step = 4;
  const key = (i: number, j: number): number => i * 1000 + j;
  const at = (v: number): number => Math.floor((v + reach + 8) / step);
  const boxes = new Map<number, { x: number; z: number; trunk: number }[]>();
  for (const tree of trees) {
    if (tree.trunk <= 0) continue;
    for (let i = at(tree.x - tree.trunk - 1); i <= at(tree.x + tree.trunk + 1); i++) {
      for (let j = at(tree.z - tree.trunk - 1); j <= at(tree.z + tree.trunk + 1); j++) {
        const box = boxes.get(key(i, j));
        if (box) box.push(tree);
        else boxes.set(key(i, j), [tree]);
      }
    }
  }
  return (x, z, room) => (boxes.get(key(at(x), at(z))) ?? []).some((tree) => Math.hypot(tree.x - x, tree.z - z) < tree.trunk * 1.12 + room);
}

/** The level part of the ground's own normal. */
function slopeAt(ground: (x: number, z: number) => number, x: number, z: number): [number, number] {
  const d = 0.45;
  const nx = (ground(x - d, z) - ground(x + d, z)) / (2 * d);
  const nz = (ground(x, z - d) - ground(x, z + d)) / (2 * d);
  const l = Math.hypot(nx, 1, nz);
  return [nx / l, nz / l];
}
