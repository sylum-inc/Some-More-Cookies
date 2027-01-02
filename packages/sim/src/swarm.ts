/**
 * What comes in its hundreds: the fireflies, and two kinds of fly.
 *
 * Nobody meets a firefly. One of these is not an animal that comes and goes
 * but something an evening does, so what there is to say about it is how much
 * of it is out, whether anything has put it off, and, for the ones with a
 * light, how nearly they are in step.
 *
 * "The synchrony almost happens. It never quite does." They have a beat between
 * them, and each has a place of its own in it. Left alone in the dark those
 * places draw together until the whole wood goes on and off very nearly at
 * once, and then somebody gets it wrong and the rest go with them.
 */

import { animalFooting, offShore, type WildlifeCountry, type WildlifeHaunt } from './haunts.js';
import { approach, lerp, smoothstep, TAU } from './math.js';
import type { Rng } from './rng.js';
import { vec3, type Vec3 } from './types.js';

export interface Swarm {
  readonly speciesId: string;
  readonly haunt: WildlifeHaunt;
  /** The middle of each lot of them, once there is a campsite for them to be about in. */
  about: readonly Vec3[];
  /** 0..1, how many of them the hour has brought out. Null until there has been an hour. */
  out: number | null;
  /** 0..1, how far something has put them off. */
  hushed: number;
  /** How many times round the beat it has been. */
  beat: number;
  /** How far apart in it they are. At 1 they are anywhere in it, and at 0 they would all go at once. */
  apart: number;
  gathering: boolean;
  /** Seconds they have kept it up. */
  held: number;
  /** Somebody has seen them this evening. */
  met: boolean;
}

/** What sort of an evening they are having. */
export interface SwarmEvening {
  /** 0..1 of them are out at this hour. */
  readonly hour: number;
  /** 0..1, the most there is of anything they cannot stand. */
  readonly minds: number;
  /** 0..1, how quiet it is and how dark. */
  readonly still: number;
}

/** Once round the beat, seconds. */
const BEAT_S = 2.7;
/** As near together as they ever get, and as near as they get with somebody walking about. */
const NEARLY = 0.13;
const HARDLY = 0.55;
/** Where one lot of fireflies stops and the next might be. */
const LOT_M = 2.6;
const LOTS = 16;

export function createSwarm(speciesId: string, haunt: WildlifeHaunt): Swarm {
  return { speciesId, haunt, about: [], out: null, hushed: 0, beat: 0, apart: 1, gathering: true, held: 0, met: false };
}

/** 0..1, how much of it there is to see. */
export const showing = ({ out, hushed }: Swarm): number => (out ?? 0) * (1 - hushed);

export function stepSwarm(swarm: Swarm, { hour, minds, still }: SwarmEvening, dt: number): void {
  const lit = swarm.haunt.swarms === 'lights';
  // They were here before you were. After that they come and go a few at a time.
  swarm.out = swarm.out === null ? hour : approach(swarm.out, hour, 1 / 40, dt);
  // A light puts lights out at once. It takes half a gale to do it to a fly.
  const put = lit ? smoothstep(0.04, 0.3, minds) : smoothstep(0.4, 0.9, minds);
  swarm.hushed = approach(swarm.hushed, put, put > swarm.hushed ? 2.6 : 0.09, dt);
  if (!lit) return;

  swarm.beat += dt / BEAT_S;
  const nearest = lerp(HARDLY, NEARLY, still * (1 - swarm.hushed));
  if (swarm.gathering) {
    swarm.apart = approach(swarm.apart, nearest, 1 / 13, dt);
    if (swarm.apart < nearest + 0.05) swarm.held += dt;
    if (swarm.held > 9) swarm.gathering = false;
  } else {
    // A good deal quicker than it came together.
    swarm.apart = approach(swarm.apart, 1.1, 1 / 4, dt);
    if (swarm.apart < 1) return;
    Object.assign(swarm, { gathering: true, held: 0, apart: 1 });
  }
}

/** Which way one of them is out of step with the rest, and what it makes of this time round: both 0..1. */
const own = (which: number, turn: number): number => {
  const mixed = Math.sin(which * 12.9898 + turn * 78.233) * 43758.5453;
  return mixed - Math.floor(mixed);
};

/** How bright one of them is just now, 0..1, and how long it has been since it lit, as a part of the beat. */
export function glow({ beat, apart }: Swarm, which: number, x: number, z: number): { bright: number; since: number } {
  // There are always a few who have not got it.
  const place = (own(which, 0) - 0.5) * (own(which, 1) < 0.07 ? Math.max(apart, 0.7) : apart);
  // Half way to being together, it goes through the wood in waves.
  const at = beat + place + apart ** 2 * (1 - apart) * 1.5 * Math.sin(x * 0.31 + z * 0.19);
  const turn = Math.floor(at);
  const since = at - turn;
  // And nobody goes every time.
  if (own(which, turn + 2) < 0.05 + apart * 0.13) return { bright: 0, since };
  return { bright: smoothstep(0, 0.04, since) * (1 - smoothstep(0.07, 0.4, since)), since };
}

/** Where they are to be found, which is in a number of places at once. */
export function lotsOf(haunt: WildlifeHaunt, country: WildlifeCountry, rng: Rng): Vec3[] {
  const { world, places } = country;
  const up = haunt.upM ?? 0;
  const off = Math.max(haunt.offM ?? 0, 4.6);
  const raised = (x: number, z: number): Vec3 => {
    const at = animalFooting(world, haunt, { x, z });
    return vec3(x, at.y + up, z);
  };

  if (haunt.swarms === 'column') return places.filter(({ of }) => of === haunt.by).map(({ x, y, z }) => vec3(x, y + up, z));
  if (haunt.swarms === 'carpet') {
    const edge: Vec3[] = [];
    for (let along = -13; along <= 13; along += 1.3) {
      const { x, z } = offShore(world, -0.4, along);
      if (Math.hypot(x, z) >= (haunt.offM ?? 0) - 0.5) edge.push(raised(x, z));
    }
    return edge;
  }

  // Under the trees first, wherever there are trees, and then wherever there are not.
  const lots: Vec3[] = [];
  const add = (x: number, z: number): void => {
    const far = Math.hypot(x, z);
    if (far > off && far < 17 && lots.length < LOTS && lots.every((lot) => Math.hypot(lot.x - x, lot.z - z) > LOT_M)) lots.push(raised(x, z));
  };
  const trunks = places.filter(({ of, trunk }) => of === 'tree' && trunk !== undefined);
  for (let i = 0; i < 60 && trunks.length > 0; i++) {
    const { x, z } = trunks[rng.int(0, trunks.length - 1)]!;
    const [round, out] = [rng.range(0, TAU), rng.range(0.8, 2.2)];
    if (lots.length < LOTS * 0.75) add(x + Math.cos(round) * out, z + Math.sin(round) * out);
  }
  for (let i = 0; i < 120; i++) {
    const [round, out] = [rng.range(0, TAU), Math.sqrt(rng.range(off ** 2, 14 ** 2))];
    add(Math.cos(round) * out, Math.sin(round) * out);
  }
  return lots;
}
