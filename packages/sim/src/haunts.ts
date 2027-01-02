/**
 * Where the animals are to be found, and how they get about.
 *
 * `wildlife.ts` decides who comes, how near, and for how long. This is the
 * rest of what each one's note says: that the lark sits on the fence wire and
 * the loon is out on the water, that a fox goes round a tree and a swallow
 * does not walk. Until there was somewhere for it to be written down, a seal
 * came up the beach on a straight line from forty metres off and stood on dry
 * sand, and so did everything else.
 *
 * It takes the campsite to say any of it: where the trees stand, what there is
 * to sit on, which side the water is. Whoever built one hands it over as a
 * `WildlifeCountry`. Without it an animal comes in on a line and goes out on
 * the same one.
 *
 * An animal here is always on its way along a few stretches, each with its own
 * way of going: down a trunk, across the ground, up onto a stone. What it does
 * is only which stretches it is given.
 */

import { WATER_Y, bankDistance, creekWander, footing, terrainHeight, wayRound, type WalkableWorld } from './locomotion.js';
import { angleDelta, approach, clamp, lerp, moveToward, smoothstep, TAU } from './math.js';
import { hashString, type Rng } from './rng.js';
import { vec3, type Vec3 } from './types.js';

/** What an animal keeps to, and how it goes about there: its note, in numbers. */
export interface WildlifeHaunt {
  /** What it is on or in. `unseen` is one that is only heard, or only leaves signs. */
  readonly on: 'ground' | 'perch' | 'trunk' | 'shallows' | 'water' | 'air' | 'unseen';
  /** What it sits on or stays beside: a landmark here, or one of `HAUNTS_ANYWHERE`. */
  readonly by?: string;
  /** What it comes in past, if it comes further in than that. */
  readonly from?: string;
  /** Never nearer the fire than this, metres, however bold it is. */
  readonly offM?: number;
  /** How high up it sits or flies, metres, or how far up out of the water it keeps, if it keeps to the edge of that. */
  readonly upM?: number;
  /** How deep the water it stands in is, metres. */
  readonly wadesM?: number;
  /** Metres a second, when nothing is the matter. */
  readonly pace: number;
  /** How far it potters about from where it stopped, metres. None, and it stays put. */
  readonly roamsM?: number;
  /** How many of them go about together. */
  readonly many?: number;
  /**
   * There are far too many to be anybody: lights all through the wood, a column
   * over each of whatever it is by, or a carpet on the ground. See `swarm.ts`.
   */
  readonly swarms?: 'lights' | 'column' | 'carpet';
  readonly flies?: boolean;
  /** Goes in rushes, and stops dead between them. */
  readonly darts?: boolean;
  /** It goes by, and is gone. */
  readonly passes?: boolean;
  /** Comes up out of the ground or the water where it is, and goes back down into it. */
  readonly hides?: boolean;
  /** Lives here and is never anywhere else: there before you, and there again soon if you frighten it. */
  readonly always?: boolean;
  /** The landmark that it lives in, if that is one with a way in: where it comes from, and where it goes when it has had enough. */
  readonly home?: string;
}

/** The things an animal can be by that are not a landmark. */
export const HAUNTS_ANYWHERE = ['tree', 'rock', 'vent', 'log', 'trail', 'shore', 'the-line'] as const;

/** Somewhere to sit, or to stay beside. */
export interface Place {
  /** A landmark's id, or one of `HAUNTS_ANYWHERE`. */
  readonly of: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way something sitting here faces, if it has no say in it, radians. Either way along. */
  readonly along?: number;
  /** It is a trunk, this big round, and `y` is the foot of it. */
  readonly trunk?: number;
  /** It is out on a limb, and this is where the limb leaves the trunk. */
  readonly fork?: { readonly x: number; readonly z: number };
  /** It is in some water, and `y` is the top of the water. */
  readonly wet?: true;
  /** It is a way into something, and this is how something small gets in by it: from the ground, up the outside of that, and in. */
  readonly inBy?: readonly Vec3[];
  /** It is up on something that can be walked up, and this is the way: from the ground to here. */
  readonly upBy?: readonly Vec3[];
}

/** The campsite, as far as an animal is concerned. */
export interface WildlifeCountry {
  readonly world: WalkableWorld;
  readonly places: readonly Place[];
  /** How high what grows at a place is, metres. */
  readonly cover?: (x: number, z: number) => number;
}

/** One stretch of the way to somewhere. */
export interface Stretch {
  readonly by: 'feet' | 'wings' | 'wheeling' | 'climbing' | 'swimming' | 'sinking';
  readonly to: Vec3;
  /** Metres a second. */
  readonly speed: number;
  /** How long it stops there before it goes on, seconds, if it does. */
  readonly stopsS?: number;
}

/** Where an animal has come to, and what it is in the middle of. */
export interface Way {
  readonly post: Vec3;
  /** Which way it faces there, if that is not up to it. */
  readonly postFacing: number | null;
  /** Where it goes up to it and comes down from it, if it does not fly. */
  readonly fork: { readonly x: number; readonly z: number } | null;
  readonly stretches: Stretch[];
  /** Where the stretch it is on began, and how far along it has got. */
  readonly from: Vec3;
  gone: number;
  /** And how long it has been at the end of that, seconds. */
  stopped: number;
  /** Seconds until it moves again of its own accord. */
  wait: number;
  /** Seconds it has been about. */
  clock: number;
  /** How many times it has made up its mind to go somewhere else. */
  turn: number;
  /** Somebody called it, and it has come to look at them. */
  called?: boolean;
  /** It has got up and gone for something. */
  errand?: Errand;
}

/** Something it has gone off to do, for reasons of its own, and how far it has got with that. */
export interface Errand {
  /** What it is after. */
  readonly what: string;
  /** The way up to where it is going to put it, from the ground. */
  readonly upBy: readonly Vec3[];
  does: 'looking' | 'bringing' | 'sitting' | 'leaving';
  /** How long it goes on sitting there, seconds. */
  sitsS: number;
}

/** What it has in its mouth, if it has anything. */
export const inItsMouth = ({ way }: Pick<Goer, 'way'>): string | null => (way?.errand?.does === 'bringing' ? way.errand.what : null);

/** How far down its nose is, nought to one: right down where it stops and looks, and where it puts it, and some of the way on the way from one place to look to the next. */
export const noseDown = ({ way }: Pick<Goer, 'way'>): number => {
  const does = way?.errand?.does;
  if (!way || (does !== 'looking' && does !== 'bringing')) return 0;
  return way.stopped > 0 ? 1 : does === 'looking' ? 0.45 : 0;
};

/** What is moved about here, which is any animal there is. */
export interface Goer {
  readonly position: Vec3;
  /** Which way it faces: its nose is along (cos, sin) in x and z. */
  facing: number;
  /** How steeply it is holding itself, radians, nose up. */
  steep: number;
  /** 0 on something, 1 in the air. */
  aloft: number;
  way: Way | null;
}

/** What it takes to say where one of them would go. */
export interface Arrival {
  readonly haunt: WildlifeHaunt;
  readonly individual: { readonly id: string; readonly persistent: boolean };
  /** How near the fire it would like to be. */
  readonly comfortM: number;
  /** How far off nobody can see it. */
  readonly awayM: number;
}

/** Anything lower than this can be seen over, however small it is that is standing in it. */
const LOW_M = 0.12;
/** How far down something goes that goes down. */
const UNDER_M = 0.42;
/** What it leaves between itself and whatever is standing there. */
const ROOM_M = 0.28;
/** How high it comes in and goes out, on wings. */
const OVER_THE_TREES_M = 8;
/** How far up a tree it takes to be out of sight. */
const INTO_THE_CROWN_M = 6;
/** Slower than this and it was never going to walk in from the trees. */
const CRAWL_MS = 0.3;
/** As slowly as anything goes up a tree, and how steep a thing has to be to be gone up and not along, radians. */
const CLIMBS_MS = 1.3;
const STEEP = 0.8;
/** How long it is in the way in to where it lives: looking out, before it comes out of that, and half in, before there is none of it to be seen. Seconds, and how far in that is. */
const LOOKS_OUT_S = 1.3;
const HALF_IN = { s: 0.7, by: 0.15 } as const;
/**
 * On an errand: how long it has its nose down at each place it looks, which are this far apart, and
 * how long it takes to put down what it has found. Then it sits there and looks at whoever there is.
 * Seconds, and metres. It does not hang about on the way there.
 */
const NOSES_S = [1.1, 1.5, 2.3] as const;
const NOSES_APART_M = 1.1;
const PUTS_DOWN_S = 1.3;
const SITS_S = 6;
const SETS_OFF = 1.5;
/** Higher than this is a hop, and not a step. */
const A_HOP_M = 0.3;
/** How near is there, for something that has walked up to a thing. */
const AT_IT_M = 0.4;
/** How fast it gets up a step, or down one, metres a second. */
export const HOPS_MS = 2.4;
/** How far it goes along the edge of the water in one line. */
const ALONG_IT_M = 1.2;
/** How high up a branch is best, where there is a choice: any higher and nobody looks. */
const EYE_LEVEL_M = 2.2;

/** Nothing takes longer than this to get here, seconds. */
const LONGEST_WAY_S = 120;

type Spot = { readonly x: number; readonly z: number };

const out = (bearing: number, far: number, y = 0): Vec3 => vec3(Math.cos(bearing) * far, y, Math.sin(bearing) * far);
const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
const fromFire = (p: Spot): number => Math.hypot(p.x, p.z);
const towards = (a: Spot, b: Spot): number => Math.atan2(b.z - a.z, b.x - a.x);
const FIRE: Spot = { x: 0, z: 0 };

/* -------------------------------------------------------------------------- */
/* The lie of the land                                                        */
/* -------------------------------------------------------------------------- */

/** Metres back from the edge of the water, on the fire's side of it. Negative in it and beyond it. */
export function dryBy({ basin }: WalkableWorld, x: number, z: number): number {
  if (!basin) return Infinity;
  const [cos, sin] = [Math.cos(basin.bearing), Math.sin(basin.bearing)];
  const wander = basin.halfWidthM === undefined ? 0 : creekWander(z * cos - x * sin);
  return basin.distanceM + wander - (x * cos + z * sin);
}

/** This far past the edge of the water, and this far along it from the place nearest the fire. */
export function offShore({ basin }: WalkableWorld, past: number, along: number): Vec3 {
  if (!basin) return vec3();
  const [cos, sin] = [Math.cos(basin.bearing), Math.sin(basin.bearing)];
  const to = basin.distanceM + (basin.halfWidthM === undefined ? 0 : creekWander(along)) + past;
  return vec3(cos * to - sin * along, WATER_Y, sin * to + cos * along);
}

const alongShore = ({ basin }: WalkableWorld, { x, z }: Spot): number => (basin ? z * Math.cos(basin.bearing) - x * Math.sin(basin.bearing) : 0);

/** How far apart along the bank it is looked for, and from how far out to how far back, metres. */
const EVERY_M = 0.5;
const LOOKED_FOR_M = [6, -2] as const;
const edges = new WeakMap<WalkableWorld, Map<number, number>>();

/**
 * How far past the bank the water comes up to, along there, or the place where
 * the ground is still this high over it.
 *
 * They are not the same. The bank is as far as the clearing was drawn, and the
 * ground there is up to half a metre over the water, and goes on going down for
 * another two or three. A flock that was running the edge of the waves was
 * running along the top of the beach.
 */
export function edgeOf(world: WalkableWorld, along: number, upM = 0): number {
  const { basin } = world;
  if (!basin) return 0;
  let known = edges.get(world);
  if (!known) edges.set(world, (known = new Map()));
  const cm = Math.round(upM * 100);
  const at = (k: number): number => {
    const key = k * 1000 + cm;
    let past = known.get(key);
    if (past !== undefined) return past;
    // From the water in, and not from the land out: there are hollows behind the bank that are lower than either.
    for (past = Math.min(LOOKED_FOR_M[0], basin.halfWidthM ?? Infinity); past > LOOKED_FOR_M[1]; past -= 0.05) {
      const { x, z } = offShore(world, past, k * EVERY_M);
      if (terrainHeight(x, z, world.seed, world.amplitude, basin) >= WATER_Y + cm / 100) break;
    }
    known.set(key, past);
    return past;
  };
  const k = Math.floor(along / EVERY_M);
  return lerp(at(k), at(k + 1), along / EVERY_M - k);
}

/** Metres back from where the water comes up to, and negative in it. */
export const offTheWater = (world: WalkableWorld, x: number, z: number): number => dryBy(world, x, z) + edgeOf(world, alongShore(world, { x, z }));

/** At the edge of the water, along there, or in it as far past the bank as this, if that is further out. */
function inTheShallows(world: WalkableWorld, haunt: WildlifeHaunt, past: number, along: number): Vec3 {
  return animalFooting(world, haunt, offShore(world, Math.max(past, edgeOf(world, along, (haunt.upM ?? 0) - (haunt.wadesM ?? 0))), along));
}

/** One beside another of a flock that is strung out along the edge of the water: as far from that as the other one is. */
export function besideAtTheEdge(world: WalkableWorld, { upM = 0, wadesM = 0 }: WildlifeHaunt, at: Spot, beside: Spot): { x: number; z: number } {
  const to = { x: at.x + beside.x, z: at.z + beside.z };
  if (!world.basin) return to;
  const [from, along] = [alongShore(world, at), alongShore(world, to)];
  const edge = edgeOf(world, from, upM - wadesM);
  // Those that are out in the middle of it have nothing to keep to.
  if (Math.abs(-dryBy(world, at.x, at.z) - edge) > 1) return to;
  return offShore(world, -dryBy(world, to.x, to.z) + edgeOf(world, along, upM - wadesM) - edge, along);
}

/** Whether something could stand here: on dry ground, and not in the middle of anything. */
export function clearAt(world: WalkableWorld, x: number, z: number, room = ROOM_M): boolean {
  if (dryBy(world, x, z) < 0.5) return false;
  return world.obstacles.every((thing) => Math.hypot(thing.x - x, thing.z - z) > thing.radius + room);
}

/** How high something is that is standing here: on the ground, on a deck, or up to its knees. */
export function animalFooting(world: WalkableWorld, haunt: WildlifeHaunt, { x, z }: Spot, from = Infinity): Vec3 {
  const ground = footing(world, x, z, from);
  const wet = haunt.on !== 'ground' && world.basin !== undefined && bankDistance(world.basin, x, z) < 0;
  return vec3(x, wet ? Math.max(ground, WATER_Y - (haunt.wadesM ?? 0)) : ground, z);
}

/* -------------------------------------------------------------------------- */
/* Where it will be                                                           */
/* -------------------------------------------------------------------------- */

/** One of the first few: the same one every visit, for an animal that is the same animal every visit. */
function pick<T>(from: readonly T[], { individual }: Arrival, rng: Rng): T | undefined {
  const count = Math.max(1, Math.min(from.length, 4));
  const rolled = rng.int(0, count - 1);
  return from[individual.persistent ? hashString(individual.id) % count : rolled];
}

/** Everything called this that is not too near the fire, whichever suits it best first. */
function placesFor({ haunt, comfortM }: Arrival, { places }: WildlifeCountry, of: string): Place[] {
  const off = Math.max(haunt.offM ?? 0, comfortM);
  const amiss = (place: Place): number => Math.abs(fromFire(place) - off) + (haunt.on === 'perch' ? Math.abs(place.y - (haunt.upM ?? EYE_LEVEL_M)) * 0.6 : 0);
  const wades = haunt.on === 'water' || haunt.on === 'shallows';
  return places
    .filter((place) => place.of === of && !place.inBy && !place.upBy && (place.trunk !== undefined) === (haunt.on === 'trunk') && (place.wet === true) === wades && fromFire(place) >= (haunt.offM ?? 0) - 0.5)
    .sort((a, b) => amiss(a) - amiss(b));
}

/** How much of something small on the ground here is lost in what grows there, or between it and the fire, metres. */
function lostAt({ cover }: WildlifeCountry, spot: Spot): number {
  if (!cover) return 0;
  const [cos, sin] = [Math.cos(towards(spot, FIRE)), Math.sin(towards(spot, FIRE))];
  return Math.max(...[0, 0.3, 0.65].map((near) => cover(spot.x + cos * near, spot.z + sin * near) - LOW_M - near * 0.2), 0);
}

/** The first of these it could be seen in, or else whichever hides the least of it. */
function inTheOpen(country: WildlifeCountry, tries: number, offer: (i: number) => Spot | null): Spot | null {
  let best: Spot | null = null;
  let least = Infinity;
  for (let i = 0; i < tries && least > 0; i++) {
    const spot = offer(i);
    if (!spot) continue;
    const lost = lostAt(country, spot);
    if (lost < least) [best, least] = [spot, lost];
  }
  return best;
}

type Post = Pick<Way, 'post' | 'postFacing' | 'fork'>;

/** On the bark of a tree, this far up it, and facing this way out from it. */
function onBark({ x, y, z, trunk = 0 }: Place, up: number, facing: number): Post {
  const post = vec3(x + Math.cos(facing) * trunk, y + up, z + Math.sin(facing) * trunk);
  return { post, postFacing: facing, fork: post };
}

function postFor(arrival: Arrival, country: WildlifeCountry, rng: Rng): Post {
  const { haunt, comfortM, awayM } = arrival;
  const { world } = country;
  const off = Math.max(haunt.offM ?? 0, comfortM);
  const free = (post: Vec3): Post => ({ post, postFacing: null, fork: null });

  if (haunt.on === 'unseen') return free(out(rng.range(0, TAU), awayM));

  if (haunt.by !== undefined && haunt.by !== 'shore') {
    const place = pick(placesFor(arrival, country, haunt.by), arrival, rng);
    // On whichever side of it can be seen from the fire.
    if (place?.trunk !== undefined) return onBark(place, haunt.upM ?? 1.6, towards(place, FIRE) + rng.range(-0.9, 0.9));
    if (place && haunt.on !== 'ground') return { post: vec3(place.x, place.y + (haunt.on === 'air' ? (haunt.upM ?? 0) : 0), place.z), postFacing: place.along ?? null, fork: place.fork ?? null };
    // Beside it, and as near as there is room to be.
    const beside = inTheOpen(country, place ? 24 : 0, (i) => {
      const round = out(towards(place!, FIRE) + rng.range(-1, 1) * (0.5 + i * 0.13), 0.45 + i * 0.06);
      const spot = { x: place!.x + round.x, z: place!.z + round.z };
      return clearAt(world, spot.x, spot.z, 0.12) ? spot : null;
    });
    if (beside) return free(animalFooting(world, haunt, beside));
  }

  if ((haunt.on === 'water' || haunt.on === 'shallows' || haunt.by === 'shore') && world.basin) {
    const past = off - world.basin.distanceM;
    const along = (): number => rng.range(-1, 1) * Math.min(9, 3 + Math.abs(past) * 0.5);
    if (haunt.on === 'ground') return free(animalFooting(world, haunt, inTheOpen(country, 16, () => offShore(world, Math.min(-0.7, past), along()))!));
    if (haunt.on === 'shallows') return free(inTheShallows(world, haunt, past, along()));
    const spot = offShore(world, Math.max(0.8, past), along());
    if (haunt.on === 'air') spot.y += haunt.upM ?? 2;
    return free(spot);
  }

  // Out in the open, on the way in from somewhere if it has somewhere to be from.
  const from = haunt.from === undefined ? undefined : placesFor({ ...arrival, haunt: { ...haunt, on: 'ground', offM: 0 } }, country, haunt.from)[0];
  const bearing = from ? Math.atan2(from.z, from.x) : rng.range(0, TAU);
  const spot = inTheOpen(country, 40, (i) => {
    const near = out(bearing + rng.range(-1, 1) * (from ? 0.15 + i * 0.05 : Math.PI), off + rng.next() * (0.3 + i * 0.05));
    return clearAt(world, near.x, near.z) ? near : null;
  });
  const post = animalFooting(world, haunt, spot ?? out(bearing, off));
  if (haunt.on === 'air') post.y += haunt.upM ?? 3;
  return free(post);
}

/** How far past the bank it has to be, to be as far from the fire as it ever wants. */
const pastIt = ({ basin }: WalkableWorld, { offM = 0 }: WildlifeHaunt): number => offM - (basin?.distanceM ?? 0);

/** The way from one place to another for something with feet, which if it is at the edge of the water is along that. */
function onFoot(world: WalkableWorld, haunt: WildlifeHaunt, from: Spot, to: Vec3, speed: number): Stretch[] {
  const last: Stretch = { by: 'feet', to, speed };
  if (haunt.on !== 'shallows' || !world.basin) return [last];
  const [a, b] = [alongShore(world, from), alongShore(world, to)];
  const turns = Math.floor(Math.abs(b - a) / ALONG_IT_M);
  return [...Array.from({ length: turns }, (_, i): Stretch => ({ by: 'feet', to: inTheShallows(world, haunt, pastIt(world, haunt), lerp(a, b, (i + 1) / (turns + 1))), speed })), last];
}

/** Somewhere out past the trees, about this way, that can be walked to without swimming. */
function awayOnFoot(from: Vec3, bearing: number, awayM: number, haunt: WildlifeHaunt, { world }: WildlifeCountry, rng: Rng): Vec3 {
  if (haunt.on === 'shallows' && world.basin) {
    // Along the edge of it, whichever way that is more.
    const side = Math.sin(bearing - world.basin.bearing) < 0 ? -1 : 1;
    return inTheShallows(world, haunt, pastIt(world, haunt), alongShore(world, from) + side * awayM);
  }
  const lean = rng.range(-0.5, 0.5);
  // Further out than it is now, or a coyote that keeps its distance would come and go by way of the fire.
  const off = Math.max(awayM, apart(from, FIRE) + 9);
  for (let i = 0; i < 24; i++) {
    const p = out(bearing + lean + (i % 2 === 0 ? 1 : -1) * i * 0.13, off);
    if (clearAt(world, p.x, p.z, 0.1)) return animalFooting(world, haunt, p);
  }
  return out(bearing + Math.PI, off);
}

/** The way in to where it lives, from the ground, if there is such a thing here. */
const wayHome = ({ home }: WildlifeHaunt, { places }: WildlifeCountry): readonly Vec3[] | undefined =>
  home === undefined ? undefined : places.find(({ of, inBy }) => of === home && inBy)?.inBy;

/* -------------------------------------------------------------------------- */
/* Coming                                                                     */
/* -------------------------------------------------------------------------- */

/** Puts an animal where it comes from, on its way to where it is going to be. */
export function setOut(animal: Goer, arrival: Arrival, country: WildlifeCountry, rng: Rng): void {
  const { haunt, awayM } = arrival;
  const { world, places } = country;
  const where = postFor(arrival, country, rng);
  const { post, postFacing, fork } = where;
  const way: Way = { ...where, stretches: [], from: vec3(), gone: 0, stopped: 0, wait: rng.range(2.5, 6), clock: 0, turn: 0 };
  const { pace } = haunt;
  animal.way = way;
  animal.aloft = 0;
  animal.steep = 0;
  const start = (from: Vec3, by: Stretch['by'], facing = towards(from, post), speed = pace): void => {
    Object.assign(animal.position, from);
    Object.assign(way.from, from);
    animal.facing = facing;
    way.stretches.push({ by, to: post, speed });
  };

  if (haunt.on === 'unseen') {
    start(post, 'sinking', 0);
  } else if (haunt.passes && haunt.hides) {
    // It comes up, goes over, and is down again.
    const along = (world.basin?.bearing ?? 0) + (rng.chance(0.5) ? 1 : -1) * (Math.PI / 2 + rng.range(-0.5, 0.5));
    const back = out(along, -pace * 2);
    start(vec3(post.x + back.x, post.y, post.z + back.z), 'swimming');
  } else if (haunt.passes) {
    const rail = haunt.by === 'the-line' ? places.find((place) => place.of === 'the-line') : undefined;
    const beside = haunt.by === 'shore' && world.basin ? world.basin.bearing : Math.atan2(post.z, post.x);
    const along = (rail?.along ?? beside + Math.PI / 2) + (rng.chance(0.5) ? Math.PI : 0);
    const half = out(along, Math.max(16, awayM * 0.95));
    const by = haunt.flies ? 'wings' : 'feet';
    const [from, to] = [-1, 1].map((k) => {
      const end = vec3(post.x + half.x * k, post.y, post.z + half.z * k);
      return haunt.flies ? end : animalFooting(world, haunt, end);
    }) as [Vec3, Vec3];
    start(from, by, along);
    way.stretches.push({ by, to, speed: pace });
    animal.aloft = haunt.flies ? 1 : 0;
  } else if (haunt.hides) {
    start(vec3(post.x, post.y - UNDER_M, post.z), 'sinking', postFacing ?? towards(post, FIRE) + rng.range(-0.6, 0.6), 0.5);
  } else if (haunt.flies && pace < CRAWL_MS) {
    // A cloud of something. There is one, and then there was one all along.
    start(post, 'wheeling', 0);
  } else if (fork && !haunt.flies && wayHome(haunt, country)) {
    // Out of where it lives, with a look round first, head first down the outside of that, and up into the tree.
    const [inside, mouth, ...down] = [...wayHome(haunt, country)!].reverse() as [Vec3, Vec3, ...Vec3[]];
    Object.assign(animal.position, inside);
    Object.assign(way.from, inside);
    animal.facing = towards(inside, mouth);
    const speed = Math.max(pace, CLIMBS_MS);
    way.stretches.push({ by: 'climbing', to: mouth, speed, stopsS: LOOKS_OUT_S }, ...down.map((to): Stretch => ({ by: 'climbing', to, speed })));
    way.stretches.push(...wayTo(animal, haunt, country, post, pace));
  } else if (fork && (haunt.on === 'trunk' || !haunt.flies)) {
    // Out of the top of the tree.
    start(vec3(fork.x, post.y + INTO_THE_CROWN_M - 1, fork.z), 'climbing', postFacing ?? towards(post, FIRE));
    way.stretches.unshift({ by: 'climbing', to: vec3(fork.x, post.y, fork.z), speed: pace });
  } else if (haunt.flies || haunt.on === 'air') {
    start(out(Math.atan2(post.z, post.x) + rng.range(-0.8, 0.8), awayM, OVER_THE_TREES_M + rng.range(0, 3)), haunt.on === 'air' ? 'wheeling' : 'wings');
    animal.aloft = 1;
  } else if (haunt.on === 'perch') {
    // Up onto it from behind.
    const behind = out(towards(FIRE, post) + rng.range(-0.5, 0.5), 1.5);
    start(animalFooting(world, haunt, { x: post.x + behind.x, z: post.z + behind.z }), 'feet');
  } else if (haunt.on === 'water') {
    start(offShore(world, Math.max(0, awayM - (world.basin?.distanceM ?? 0)), rng.range(-14, 14)), 'swimming');
  } else if (pace < CRAWL_MS) {
    // It has been here all the time. You have only just seen it.
    const along = haunt.by === 'trail' ? Math.atan2(post.z, post.x) + Math.PI / 2 : rng.range(0, TAU);
    const near = [1.3, 0.8, 0.4].map((back) => ({ x: post.x - Math.cos(along) * back, z: post.z - Math.sin(along) * back }));
    start(animalFooting(world, haunt, near.find(({ x, z }) => clearAt(world, x, z, 0.05)) ?? post), 'feet', along);
  } else {
    const from = awayOnFoot(post, towards(FIRE, post), awayM * rng.range(0.7, 1), haunt, country, rng);
    start(from, 'feet');
    way.stretches.splice(0, 1, ...onFoot(world, haunt, from, post, pace));
  }
}

/* -------------------------------------------------------------------------- */
/* Going                                                                      */
/* -------------------------------------------------------------------------- */

const scratch = vec3();

/** How it goes, against how fast: evenly, or all at once and then not at all. */
const rush = ({ darts }: WildlifeHaunt, clock: number): number => (darts ? (clock % 1.7 < 0.75 ? 2 : 0) : 1);

const turnTo = (animal: Goer, heading: number, most: number): void => {
  animal.facing += clamp(angleDelta(animal.facing, heading), -most, most);
};

/** Moves it along whatever stretch it is on. True once there is no more of it. */
export function follow(animal: Goer, haunt: WildlifeHaunt, { world }: WildlifeCountry, dt: number, hurry = 1): boolean {
  const { way, position: p } = animal;
  const stretch = way?.stretches[0];
  if (!way || !stretch) return true;
  const { by, to } = stretch;
  const onLegs = by === 'feet' || by === 'climbing';
  way.clock += dt;
  const speed = stretch.speed * hurry * (onLegs ? rush(haunt, way.clock) : 1);
  let there: boolean;

  if (by === 'feet' || by === 'swimming') {
    const heading = towards(p, wayRound(p, to, world.obstacles, scratch));
    const step = Math.min(apart(p, to), speed * dt);
    const swims = by === 'swimming';
    // A boat turns as it goes. Anything with feet turns, and then goes.
    if (apart(p, to) > 1e-3) turnTo(animal, heading, (swims ? 1.2 : 9) * dt);
    p.x += Math.cos(swims ? animal.facing : heading) * step;
    p.z += Math.sin(swims ? animal.facing : heading) * step;
    const left = apart(p, to);
    if (swims) p.y = WATER_Y;
    else {
      const ground = animalFooting(world, haunt, p, p.y).y;
      // Up onto it at the end, if it is up. And up a step in no time, but not in none.
      p.y = moveToward(p.y, to.y > ground + 0.08 ? lerp(to.y, ground, smoothstep(0.05, 0.5, left)) : ground, Math.max(HOPS_MS, speed) * dt);
    }
    animal.aloft = approach(animal.aloft, 0, 8, dt);
    animal.steep = approach(animal.steep, 0, 8, dt);
    there = left < (swims ? Math.max(0.05, stretch.speed * 0.9) : 0.03);
  } else if (by === 'wheeling') {
    // Never straight at it: round, as quickly as it can turn.
    turnTo(animal, towards(p, to), 2.1 * dt);
    p.x += Math.cos(animal.facing) * speed * dt;
    p.z += Math.sin(animal.facing) * speed * dt;
    const climb = clamp((to.y - p.y) * 1.1, -speed * 0.55, speed * 0.4);
    p.y += climb * dt;
    animal.steep = approach(animal.steep, Math.atan2(climb, speed), 5, dt);
    animal.aloft = 1;
    way.gone += dt;
    there = apart(p, to) < 1.6 || way.gone > 9;
  } else {
    // In a line, wherever it leads: down a trunk, up out of a hole, or from one tree to the next.
    const { from } = way;
    const long = Math.max(1e-6, Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z));
    const wings = by === 'wings';
    const straight = !wings || haunt.passes === true;
    way.gone = Math.min(long, way.gone + speed * (straight ? 1 : clamp(0.4 + Math.min(way.gone, long - way.gone) / 3, 0.4, 1)) * dt);
    const t = way.gone / long;
    const over = straight ? 0 : Math.min(1.4, long * 0.08);
    const height = (k: number): number => lerp(from.y, to.y, straight ? k : k * k * (3 - 2 * k)) + over * 4 * k * (1 - k);
    p.x = lerp(from.x, to.x, t);
    p.y = height(t);
    p.z = lerp(from.z, to.z, t);
    const level = apart(from, to);
    if (wings) {
      if (level > 0.3) turnTo(animal, towards(from, to), 7 * dt);
      const [a, b] = [Math.max(0, t - 0.02), Math.min(1, t + 0.02)];
      animal.steep = approach(animal.steep, Math.atan2(height(b) - height(a), Math.max(0.05, level * (b - a))), 6, dt);
      animal.aloft = approach(animal.aloft, t < 1 ? 1 : 0, 10, dt);
    } else if (by === 'climbing') {
      animal.aloft = 0;
      if (level > 0.15 || Math.abs(to.y - from.y) < 0.05) {
        turnTo(animal, towards(from, to), 9 * dt);
        // Out along a limb it is on its feet. Up a trunk that leans, it is as steep as that is, and so is anything that walks up a bank.
        const rise = Math.atan2(to.y - from.y, level);
        animal.steep = approach(animal.steep, haunt.on === 'ground' || Math.abs(rise) > STEEP ? rise : 0, 9, dt);
      } else {
        // Belly to the bark: head first down it, or up it.
        const up = to.y > from.y;
        const face = way.postFacing ?? towards(way.fork ?? p, way.post) + Math.PI;
        animal.facing = up ? face + Math.PI : face;
        animal.steep = up ? Math.PI / 2 : -Math.PI / 2;
      }
    } else {
      animal.aloft = 0;
    }
    there = t >= 1;
  }

  if (!there || (stretch.stopsS !== undefined && (way.stopped += dt) < stretch.stopsS)) return false;
  way.stretches.shift();
  way.gone = way.stopped = 0;
  Object.assign(way.from, p);
  return way.stretches.length === 0;
}

/** Gives it something else to do, from where it is. */
function redirect(animal: Goer, stretches: readonly Stretch[]): void {
  const { way } = animal;
  if (!way) return;
  way.stretches.splice(0, way.stretches.length, ...stretches);
  way.gone = way.stopped = 0;
  Object.assign(way.from, animal.position);
}

/** How it gets from where it is to there. */
function wayTo(animal: Goer, haunt: WildlifeHaunt, { world }: WildlifeCountry, to: Vec3, speed: number): Stretch[] {
  if (haunt.flies || haunt.on === 'air') return [{ by: 'wings', to, speed: Math.max(speed, haunt.pace * 0.7) }];
  if (haunt.on === 'water') return [{ by: 'swimming', to, speed }];
  const { way, position: p } = animal;
  if (!way?.fork) return [{ by: 'feet', to, speed }];
  // Down the tree it is in, and back up it afterwards.
  const { fork, post } = way;
  const top = vec3(fork.x, post.y, fork.z);
  const foot = animalFooting(world, haunt, fork);
  const climb = Math.max(speed, CLIMBS_MS);
  const limb: Stretch[] = apart(fork, post) > 0.1 ? [{ by: 'climbing', to: post, speed: climb }] : [];
  if (apart(to, post) < 0.05 && to.y === post.y) return [{ by: 'feet', to: foot, speed }, { by: 'climbing', to: top, speed: climb }, ...limb];
  const up = p.y > foot.y + 0.3 && apart(p, post) < apart(fork, post) + 0.2;
  return [...(up ? [...(limb.length ? [{ by: 'climbing', to: top, speed: climb } as const] : []), { by: 'climbing', to: foot, speed: climb } as const] : []), { by: 'feet', to, speed }];
}

/**
 * Has it get up and go and find something, somewhere between where things are washed up and where it is going
 * to put it. False if there is no way for it to do that here, and then it stays where it is.
 */
export function goFor(animal: Goer, haunt: WildlifeHaunt, country: WildlifeCountry, { what, from, to }: { readonly what: string; readonly from: string; readonly to: string }, rng: Rng): boolean {
  const { way } = animal;
  const { world, places } = country;
  const there = places.find(({ of }) => of === from);
  const upBy = places.find((place) => place.of === to && place.upBy)?.upBy;
  const foot = upBy?.[0];
  if (!way || !there || !foot) return false;
  // Nose down here, and here, and here, and each of them nearer to where it is going.
  const on = towards(there, foot);
  const begins = rng.range(0, Math.max(0, Math.min(2.5, apart(there, foot) - NOSES_APART_M * 3)));
  const looks = NOSES_S.map((stopsS, i): Stretch => {
    const along = begins + i * NOSES_APART_M * rng.range(0.85, 1.15);
    const aside = rng.range(-0.2, 0.2);
    const spot = { x: there.x + Math.cos(on) * along - Math.sin(on) * aside, z: there.z + Math.sin(on) * along + Math.cos(on) * aside };
    return { by: 'feet', to: animalFooting(world, haunt, spot), speed: haunt.pace * (i === 0 ? SETS_OFF : 0.8), stopsS };
  });
  way.errand = { what, upBy, does: 'looking', sitsS: SITS_S };
  redirect(animal, looks);
  return true;
}

/** Goes on with that. Says when it has put down what it went for, and when there is no more of it to do. */
export function runErrand(animal: Goer, haunt: WildlifeHaunt, country: WildlifeCountry, player: Spot, dt: number): 'put it down' | 'done' | null {
  const { way, position: p } = animal;
  const errand = way?.errand;
  if (!way || !errand) return 'done';
  const { upBy } = errand;
  const top = upBy.length - 1;
  /** From one of the places on the way up to one that is next to it. */
  const climbs = (from: number, to: number): Stretch => ({ by: 'climbing', to: upBy[to]!, speed: Math.abs(upBy[to]!.y - upBy[from]!.y) > A_HOP_M ? HOPS_MS : haunt.pace });
  if (errand.does === 'sitting') {
    way.clock += dt;
    errand.sitsS -= dt;
    animal.steep = approach(animal.steep, 0, 6, dt);
    // It is you that it is looking at, and it turns as much of itself as that wants.
    const round = angleDelta(animal.facing, towards(p, player));
    if (Math.abs(round) > 0.5) turnTo(animal, towards(p, player), 0.9 * dt);
    if (errand.sitsS > 0) return null;
    errand.does = 'leaving';
    redirect(animal, upBy.slice(1).map((_, i) => climbs(top - i, top - i - 1)));
    return null;
  }
  if (!follow(animal, haunt, country, dt)) return null;
  if (errand.does === 'looking') {
    errand.does = 'bringing';
    const up = upBy.slice(1).map((_, i) => climbs(i, i + 1));
    redirect(animal, [{ by: 'feet', to: upBy[0]!, speed: haunt.pace }, ...up.slice(0, -1), { ...up[top - 1]!, stopsS: PUTS_DOWN_S }]);
    return null;
  }
  if (errand.does === 'bringing') {
    errand.does = 'sitting';
    return 'put it down';
  }
  delete way.errand;
  return 'done';
}

/** Whether it would go that near for anything. */
export const wouldGoTo = (haunt: WildlifeHaunt, object: Spot): boolean =>
  haunt.on !== 'unseen' && haunt.on !== 'water' && haunt.on !== 'air' && haunt.passes !== true && fromFire(object) >= (haunt.offM ?? 0) - 1;

/** Off after something somebody has left lying about. True once it has got to it. */
export function visit(animal: Goer, haunt: WildlifeHaunt, country: WildlifeCountry, object: Vec3, speed: number, dt: number): boolean {
  const { way, position: p } = animal;
  if (!way) return true;
  if (apart(p, object) < AT_IT_M && (haunt.flies ? p.y < object.y + 0.12 : p.y < object.y + 0.6)) return true;
  const last = way.stretches[way.stretches.length - 1];
  if (last?.to.x !== object.x || last.to.z !== object.z) {
    redirect(animal, wayTo(animal, haunt, country, haunt.flies ? vec3(object.x, object.y, object.z) : animalFooting(country.world, haunt, object, 0.5), speed));
  }
  return follow(animal, haunt, country, dt);
}

/** How far round from facing them something is that has come to be looked at as much as to look. */
const SIDE_ON = 1.15;

/** What it does with itself once it has come. */
export function potter(animal: Goer, haunt: WildlifeHaunt, country: WildlifeCountry, player: Spot, dt: number, rng: Rng): void {
  const { way, position: p } = animal;
  if (!way) return;
  const { world, places } = country;
  const roams = way.called ? 0 : (haunt.roamsM ?? 0);
  if (way.stretches.length > 0) {
    if (follow(animal, haunt, country, dt)) way.wait = haunt.on === 'air' ? 0 : rng.range(1.5, 6) * (haunt.on === 'shallows' && haunt.pace > 1.5 ? 0.25 : 1);
    return;
  }
  way.clock += dt;
  way.wait -= dt;

  if (haunt.on === 'unseen') return;
  // Back to where it was, if something took it away from there.
  if (roams === 0 && !way.called && Math.hypot(apart(p, way.post), p.y - way.post.y) > 0.12) {
    redirect(animal, wayTo(animal, haunt, country, way.post, haunt.pace));
    return;
  }
  animal.aloft = approach(animal.aloft, haunt.on === 'air' ? 1 : 0, 10, dt);
  animal.steep = haunt.on === 'trunk' ? -Math.PI / 2 : approach(animal.steep, 0, 6, dt);

  if (roams === 0 || way.wait > 0) {
    if (way.postFacing !== null) {
      const other = way.postFacing + Math.PI;
      const nearer = haunt.on === 'trunk' || Math.abs(angleDelta(animal.facing, way.postFacing)) < Math.PI / 2 ? way.postFacing : other;
      turnTo(animal, nearer, 5 * dt);
    } else if (roams === 0 && (way.called || way.wait < -1.5)) {
      // What it is watching is you. Something afloat lies side on to do it, and
      // turns its head: end on, a bird on the water is a dot with an eye in it.
      const at = towards(p, player);
      const afloat = way.called && haunt.on === 'water';
      const side = angleDelta(animal.facing, at) > 0 ? -SIDE_ON : SIDE_ON;
      turnTo(animal, afloat ? at + side : at, (afloat ? 0.8 : 1.4) * dt);
    }
    return;
  }

  way.turn += 1;
  way.wait = 0.2;
  const { post } = way;
  if (haunt.on === 'air') {
    // From one side of where it hunts to the other, and low every so often.
    const far = out(Math.atan2(p.z - post.z, p.x - post.x) + Math.PI + rng.range(-0.9, 0.9), roams);
    const to = animalFooting(world, haunt, { x: post.x + far.x, z: post.z + far.z });
    to.y += (haunt.upM ?? 3) * (way.turn % 4 === 3 ? 0.45 : 1) * rng.range(0.85, 1.2);
    redirect(animal, [{ by: 'wheeling', to, speed: haunt.pace }]);
  } else if (haunt.on === 'shallows' || haunt.on === 'water') {
    // Along the edge of it one way, and then the other.
    const past = haunt.on === 'water' ? -dryBy(world, post.x, post.z) + rng.range(0, roams * 0.4) : pastIt(world, haunt);
    const along = alongShore(world, post) + (way.turn % 2 === 0 ? -1 : 1) * roams * rng.range(0.3, 1);
    redirect(animal, haunt.on === 'water' ? [{ by: 'swimming', to: offShore(world, past, along), speed: haunt.pace }] : onFoot(world, haunt, p, inTheShallows(world, haunt, past, along), haunt.pace));
  } else if (haunt.on === 'perch') {
    // On to the next one like it.
    const near = places.filter((place) => place.of === haunt.by && place.trunk === undefined && apart(place, post) < roams && apart(place, p) > 0.4 && fromFire(place) > (haunt.offM ?? 0) - 1);
    const next = near[rng.int(0, Math.max(0, near.length - 1))];
    if (next) redirect(animal, wayTo(animal, haunt, country, vec3(next.x, next.y, next.z), haunt.pace));
  } else {
    const spot = inTheOpen(country, 12, () => {
      const step = out(rng.range(0, TAU), roams * Math.sqrt(rng.next()));
      const near = { x: post.x + step.x, z: post.z + step.z };
      return fromFire(near) < Math.max(haunt.offM ?? 0, fromFire(post) - 0.8) || !clearAt(world, near.x, near.z) ? null : near;
    });
    if (!spot) return;
    const to = animalFooting(world, haunt, spot);
    if (haunt.flies && haunt.upM !== undefined) {
      // Straight up, and down again somewhere else.
      const top = vec3(lerp(p.x, to.x, 0.12), p.y + haunt.upM, lerp(p.z, to.z, 0.12));
      redirect(animal, [{ by: 'wings', to: top, speed: haunt.pace }, { by: 'wings', to, speed: haunt.pace * 0.45 }]);
    } else redirect(animal, [{ by: 'feet', to, speed: haunt.flies ? 0.4 : haunt.pace }]);
  }
}

/**
 * Brings one that is on the water in to this far off the bank, opposite whoever
 * called it. If it is only now coming up, that is where it comes up.
 */
export function comeNearer(animal: Goer, haunt: WildlifeHaunt, { world }: WildlifeCountry, player: Spot, offM: number): void {
  const { way, position: p } = animal;
  if (!way || !world.basin || haunt.on !== 'water') return;
  const to = offShore(world, offM, clamp(alongShore(world, player), -12, 12));
  way.called = true;
  if (p.y < WATER_Y - 0.1) {
    Object.assign(p, to, { y: WATER_Y - UNDER_M });
    animal.facing = towards(to, player) + SIDE_ON;
  }
  const under = p.y < WATER_Y - 0.1;
  Object.assign(way.post, to);
  redirect(animal, [under ? { by: 'sinking', to, speed: 0.5 } : { by: 'swimming', to, speed: haunt.pace * 1.5 }]);
}

/** How high up somebody's eyes are, near enough, and those of something that has come to look at them. */
const THEIRS_M = 1.5;
const ITS_OWN_M = 0.5;

/** Whether somebody at one of these could see the eyes of something at the other, for what is standing in between, and growing there, and the ground. */
export function inSight({ world, cover }: WildlifeCountry, from: Spot, to: Spot): boolean {
  const far = apart(from, to) || 1;
  const [cos, sin] = [(to.x - from.x) / far, (to.z - from.z) / far];
  const past = world.obstacles.every(({ x, z, radius }) => {
    const along = clamp((x - from.x) * cos + (z - from.z) * sin, 0, far);
    // What they are up against themselves is not in the way of it.
    return along < 1.2 || Math.hypot(from.x + cos * along - x, from.z + sin * along - z) > radius + 0.2;
  });
  if (!past) return false;
  const [high, low] = [footing(world, from.x, from.z) + THEIRS_M, footing(world, to.x, to.z) + ITS_OWN_M];
  for (let along = 1.5; along <= far; along += 1.5) {
    const [x, z] = [from.x + cos * along, from.z + sin * along];
    if (footing(world, x, z) + (cover?.(x, z) ?? 0) > lerp(high, low, along / far)) return false;
  }
  return true;
}

/** How far it has still to come when anybody could first have seen it, and how far round from there. */
const COMES_UP_M = 5;
/** How far to the left of where they are facing it would sooner be. What it was called with is in the middle, in both of their hands. */
const LEFT_OF_IT = 0.17;

/**
 * Has one that keeps its distance come to where it can get a look at whoever
 * that was. It keeps that distance. But it comes the way that they are facing,
 * and to where there is nothing in between, because the two of them are going
 * to look at each other.
 */
export function comeToLook(animal: Goer, haunt: WildlifeHaunt, country: WildlifeCountry, player: Spot, facing: number, rng: Rng): void {
  const { way } = animal;
  const { world } = country;
  if (!way || haunt.on !== 'ground' || haunt.flies) return;
  const off = haunt.offM ?? 0;
  let spot: Spot | null = null;
  for (let i = 0; i < 60 && !spot; i++) {
    const round = facing - LEFT_OF_IT + rng.range(-1, 1) * (0.09 + i * 0.05);
    const far = off + rng.range(0, 3);
    const near = { x: player.x + Math.cos(round) * far, z: player.z + Math.sin(round) * far };
    if (fromFire(near) > off * 0.75 && clearAt(world, near.x, near.z) && inSight(country, player, near)) spot = near;
  }
  const post = animalFooting(world, haunt, spot ?? way.post);
  Object.assign(way, { called: true, fork: null, postFacing: null });
  Object.assign(way.post, post);
  const from = towards(player, post) + (rng.next() < 0.5 ? -1 : 1) * 1.3;
  Object.assign(animal.position, animalFooting(world, haunt, { x: post.x + Math.cos(from) * COMES_UP_M, z: post.z + Math.sin(from) * COMES_UP_M }));
  redirect(animal, [{ by: 'feet', to: post, speed: haunt.pace }]);
}

/** Turns it for home, or for wherever it goes instead: what has been given a fright goes whichever way is away. */
export function turnBack(animal: Goer, haunt: WildlifeHaunt, country: WildlifeCountry, player: Spot, awayM: number, speed: number, rng: Rng, frightened = false): void {
  const { way, position: p } = animal;
  // Going is all it was ever doing.
  if (!way || (haunt.passes && !haunt.hides)) return;
  // Whatever it has in its mouth goes with it.
  if (way.errand?.does !== 'bringing') delete way.errand;
  const { world, places } = country;
  const away = apart(p, player) > 0.5 ? towards(player, p) : Math.atan2(p.z, p.x);
  const ahead = (far: number): Vec3 => vec3(p.x + Math.cos(animal.facing) * far, p.y, p.z + Math.sin(animal.facing) * far);

  const home = frightened ? undefined : wayHome(haunt, country);
  if (home) {
    const [foot, ...up] = home as [Vec3, ...Vec3[]];
    const [mouth, inside] = up.slice(-2) as [Vec3, Vec3];
    const upIt = (to: Vec3, stopsS?: number): Stretch => ({ by: 'climbing', to, speed: Math.max(speed, CLIMBS_MS), ...(stopsS === undefined ? {} : { stopsS }) });
    const halfIn = vec3(lerp(mouth.x, inside.x, HALF_IN.by), lerp(mouth.y, inside.y, HALF_IN.by), lerp(mouth.z, inside.z, HALF_IN.by));
    redirect(animal, [...wayTo(animal, haunt, country, foot, speed), ...up.slice(0, -1).map((to) => upIt(to)), upIt(halfIn, HALF_IN.s), upIt(inside)]);
  } else if (haunt.on === 'unseen') {
    redirect(animal, []);
  } else if (haunt.hides) {
    redirect(animal, [haunt.passes ? { by: 'swimming', to: ahead(haunt.pace * 2.6), speed: haunt.pace } : { by: 'sinking', to: vec3(p.x, p.y - UNDER_M, p.z), speed: 0.8 }]);
  } else if (haunt.on === 'trunk' && haunt.flies) {
    // Across to another tree in one line, and up out of sight.
    const next = places
      .filter((place) => place.trunk !== undefined && apart(place, p) > 6 && apart(place, p) < 20 && Math.cos(angleDelta(towards(p, place), towards(p, FIRE))) > -0.3)
      .sort((a, b) => apart(a, p) - apart(b, p))[rng.int(0, 2)];
    if (next) {
      const { post } = onBark(next, Math.max(0.8, p.y - next.y - apart(next, p) * 0.36), towards(next, p));
      redirect(animal, [{ by: 'wings', to: post, speed: 7 }, { by: 'climbing', to: vec3(post.x, post.y + INTO_THE_CROWN_M, post.z), speed: 2.4 }]);
    } else redirect(animal, [{ by: 'climbing', to: vec3(p.x, p.y + INTO_THE_CROWN_M, p.z), speed: 2.4 }]);
  } else if (haunt.flies || haunt.on === 'air') {
    redirect(animal, [{ by: 'wings', to: out(away + rng.range(-0.6, 0.6), awayM + 1, OVER_THE_TREES_M + rng.range(0, 3)), speed: Math.max(speed, haunt.pace) }]);
  } else if (way.fork && apart(p, way.post) < 0.3) {
    const fork = vec3(way.fork.x, p.y, way.fork.z);
    const up = Math.max(speed * 0.7, 1.6);
    redirect(animal, [{ by: 'climbing', to: fork, speed: up }, { by: 'climbing', to: vec3(fork.x, p.y + INTO_THE_CROWN_M, fork.z), speed: up }]);
  } else if (haunt.on === 'water') {
    redirect(animal, [{ by: 'swimming', to: offShore(world, awayM, rng.range(-10, 10)), speed }]);
  } else if (haunt.pace < CRAWL_MS) {
    redirect(animal, [{ by: 'feet', to: ahead(1.4), speed: haunt.pace }]);
  } else {
    redirect(animal, onFoot(world, haunt, p, awayOnFoot(p, away, awayM + 1, haunt, country, rng), speed));
  }
}

/**
 * The whole of a visit that nobody was there for: in from wherever it comes
 * from, about for so many seconds, and home again. `at` is told of every step,
 * which is how there come to be prints of something that has gone.
 */
export function cameAndWent(arrival: Arrival, country: WildlifeCountry, staysS: number, dt: number, rng: Rng, at: (animal: Goer) => void): void {
  const { haunt, awayM } = arrival;
  const animal: Goer = { position: vec3(), facing: 0, steep: 0, aloft: 0, way: null };
  const goes = (): void => {
    for (let s = 0; s < LONGEST_WAY_S && !follow(animal, haunt, country, dt); s += dt) at(animal);
  };
  setOut(animal, arrival, country, rng);
  goes();
  for (let s = 0; s < staysS; s += dt) {
    potter(animal, haunt, country, FIRE, dt, rng);
    at(animal);
  }
  turnBack(animal, haunt, country, FIRE, awayM, haunt.pace, rng);
  goes();
}
