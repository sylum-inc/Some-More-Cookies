/**
 * The cairn that is ten metres further on.
 *
 * Nobody may ever see it go, or find two of it, or walk into one that is not
 * there. Whoever walks up to where it always is, in a fog, on a second visit,
 * finds heather; and it is told to them once they have gone on from there and
 * have it in front of them, and to nobody else.
 */

import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS } from '@somemore/content';
import { FOG_CLOSES_TO_M, LOCOMOTION, SIM_DT, angleDelta, arrive, bankDistance, createPlayer, nowAt, setPresence, sinceBegan, stepPlayer, stepRitual, vec3, type PlayerState, type WeatherKind } from '@somemore/sim';
import { LooksForIt, whatStrays } from '../src/scene/astray.js';
import { landmarksCover } from '../src/scene/landmarks.js';
import { plantUndergrowth } from '../src/scene/undergrowth.js';
import { TRAIL_BEARING } from '../src/scene/wood.js';
import { SEEDS, camp, gardenOf, type Camp } from './camp.js';
import { inAFog, settleAt } from './fog.js';

const HERE = 'foxglove_fells';
const LOST = 'ff_the_fog_takes_the_cairn';
const CAIRN = 'the_cairn';
/** How near the fog closes in there, metres, on a night that is as foggy as it gets. */
const CLOSES_TO_M = 6;

const far = (a: { readonly x: number; readonly z: number }, b: { readonly x: number; readonly z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

it('is the cairn, and there is no other campsite with one like it', () => {
  expect(ENVIRONMENTS.flatMap(({ id, secrets }) => (whatStrays(secrets) ? [[id, whatStrays(secrets)]] : []))).toEqual([[HERE, { secretId: LOST, what: CAIRN, onM: 10 }]]);
});

describe('where it is in a fog', () => {
  const MANY = [...SEEDS, ...Array.from({ length: 21 }, (_, i) => `another moor ${String(i)}`)];

  it.each(MANY)('is ten metres on from where it always is, with room round it (%s)', (seed) => {
    const { astray, world, ritual, standing } = camp(HERE, seed);
    const { own, then, placed } = astray!;
    expect(own).toBe(standing.find(({ id }) => id === CAIRN));
    expect(far(own, then)).toBeCloseTo(10, 6);
    // Straight on, or near enough that it is in front of somebody who has come from the fire.
    const [on, way] = [Math.atan2(own.z, own.x), Math.atan2(then.z - own.z, then.x - own.x)];
    expect(Math.abs(angleDelta(on, way))).toBeLessThan(0.6);
    expect(Math.hypot(placed.room.x, placed.room.z) + placed.room.radius).toBeLessThan(world.radius);
    // On dry land, whichever side of the beck that is.
    expect(bankDistance(world.basin!, placed.room.x, placed.room.z)).toBeGreaterThan(placed.room.radius);
    expect(Math.abs(angleDelta(Math.atan2(then.z, then.x), TRAIL_BEARING)) > 0.1 || Math.hypot(then.x, then.z) < 8).toBe(true);
    // And its back is to the moor, as it is where it always is.
    expect(Math.abs(angleDelta(then.rotation, Math.atan2(-then.z, -then.x)))).toBeLessThan(1e-9);
    for (const { id, x, z, radius } of world.obstacles) if (!id.startsWith(CAIRN)) expect(far({ x, z }, placed.room) - radius, id).toBeGreaterThan(placed.room.radius);
    for (const { id, x, z } of world.interactables) if (id !== CAIRN) expect(far({ x, z }, placed.room), id).toBeGreaterThan(placed.room.radius);
    expect(ritual.landmarks.find(({ id }) => id === CAIRN), 'and none of that is known to anybody yet').toMatchObject({ x: own.x, z: own.z });
  });

  it.each(SEEDS)('has nothing growing through it, and everything else where it grew before (%s)', (seed) => {
    const garden = gardenOf(HERE, seed);
    const [round] = landmarksCover([camp(HERE, seed).astray!.then]);
    const inIt = ({ x, z }: { readonly x: number; readonly z: number }): boolean => far({ x, z }, round!) < round!.radius;
    const [without, all] = [garden, { ...garden, bare: [] }].map((how) => plantUndergrowth(how).flatMap(({ plants }) => plants));
    expect(without!.filter(inIt)).toEqual([]);
    expect(all!.some(inIt), 'nothing would have').toBe(true);
    const left = new Set(without!.map(({ x, z }) => `${String(x)} ${String(z)}`));
    for (const plant of all!) if (far(plant, round!) > round!.radius + 0.25) expect(left.has(`${String(plant.x)} ${String(plant.z)}`)).toBe(true);
  });
});

/** Somebody's eyes, on a laptop, and the way they are facing. */
function eyesOf({ position, facing, pitch }: PlayerState): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 200);
  camera.position.set(position.x, position.y + LOCOMOTION.eyeHeight, position.z);
  camera.lookAt(position.x + Math.cos(facing), position.y + LOCOMOTION.eyeHeight + Math.sin(pitch), position.z + Math.sin(facing));
  camera.updateMatrixWorld();
  return camera;
}

/** An evening there, a step at a time, in whatever weather it is said to be. */
class Evening {
  readonly player: PlayerState;
  readonly told: string[] = [];
  readonly looks = new LooksForIt();
  weather: { kind: WeatherKind; next: WeatherKind; over: number } = { kind: 'fog', next: 'fog', over: 1 };
  aPageIsUp = false;

  constructor(readonly site: Camp) {
    const { own } = site.astray!;
    this.player = createPlayer(vec3(own.x * 0.14, 0, own.z * 0.14), Math.atan2(own.z, own.x));
    arrive(site.ritual);
  }

  get isGone(): boolean {
    return sinceBegan(this.site.ritual.discovery, LOST) !== null;
  }

  step(target?: { readonly x: number; readonly z: number }): void {
    const { ritual, world, astray } = this.site;
    const { kind, next, over } = this.weather;
    const thick = kind === 'fog' ? (next === 'fog' ? 1 : 1 - over) : 0;
    settleAt(CLOSES_TO_M, thick);
    Object.assign(ritual.weather, { kind, nextKind: next, transition: over, secondsUntilTransition: 1e6, fog: 0.9 * thick, precipitation: 0 });
    stepPlayer(this.player, world, target ? { target: vec3(target.x, 0, target.z) } : {}, SIM_DT);
    const [inSight, watched]: [string[], string[]] = [[], []];
    this.looks.ask(astray!, ritual.discovery, this.player, eyesOf(this.player), this.aPageIsUp, inSight, watched);
    setPresence(ritual, { position: this.player.position, facing: this.player.facing, inSight, watched });
    const { length } = ritual.discoveryEvents;
    stepRitual(ritual, SIM_DT);
    for (const event of ritual.discoveryEvents.slice(length)) if (event.secretId === LOST) this.told.push(event.kind);
  }

  wait(seconds: number, until: () => boolean = () => false): void {
    for (let s = 0; s < seconds && !until(); s += SIM_DT) this.step();
  }

  /** Walks there, or as near as they get in so many seconds. */
  walk(to: { readonly x: number; readonly z: number }, seconds = 40, until: () => boolean = () => false): void {
    for (let s = 0; s < seconds && far(this.player.position, to) > 0.25 && !until(); s += SIM_DT) this.step(to);
  }
}

describe('an evening in the fog there', () => {
  afterEach(() => settleAt(CLOSES_TO_M, 0));

  /** One that it has gone on, and they are still by the fire. */
  const gone = (seed: string): Evening => {
    const evening = new Evening(camp(HERE, seed, [], 2));
    evening.wait(120, () => evening.isGone);
    expect(evening.isGone).toBe(true);
    return evening;
  };

  it('is not where it always is, and then it is, and only then is there anything to say', () => {
    const evening = gone('up on the rise');
    const { astray, world, landmarks } = evening.site;
    const { own, then, placed } = astray!;
    const always = landmarks.find(({ id }) => id === CAIRN)!;
    expect(evening.told).toEqual(['began']);

    // Right over the middle of where there are two metres of stone on any other night.
    evening.walk(always.room);
    expect(far(evening.player.position, always.room)).toBeLessThan(0.3);
    expect(evening.told).toEqual(['began']);
    expect(nowAt(world, always)).toMatchObject({ x: then.x, z: then.z });

    // And on, and there it is, and it is as hard to walk through as it ever was.
    let toldAt = Infinity;
    evening.walk(placed.room, 20, () => {
      if (toldAt === Infinity && evening.told.includes('discovered')) toldAt = far(evening.player.position, then);
      return false;
    });
    expect(toldAt).toBeGreaterThan(1);
    expect(toldAt).toBeLessThan(6);
    expect(far(evening.player.position, placed.room)).toBeGreaterThan(1.1);
    expect(evening.told).toEqual(['began', 'discovered']);
    expect(far(own, then)).toBeCloseTo(10, 6);
  });

  it('is back where it was when the fog has gone, and they have, and never in front of them', () => {
    const evening = gone('back down again');
    const { astray, world, landmarks } = evening.site;
    const { own, then, placed } = astray!;
    const always = landmarks.find(({ id }) => id === CAIRN)!;
    evening.walk(always.room);
    evening.walk(placed.room, 12);
    for (let over = 0; over < 1; over += 0.05) {
      evening.weather = { kind: 'fog', next: 'high-cloud', over };
      evening.wait(2);
      expect(evening.isGone).toBe(true);
    }
    evening.weather = { kind: 'high-cloud', next: 'high-cloud', over: 1 };
    evening.wait(20);
    // They turn round and go down past where it ought to be, and it is not there yet.
    evening.walk(own, 12);
    expect(evening.isGone).toBe(true);
    let was = evening.isGone;
    evening.walk({ x: 0, z: -2.5 }, 30, () => {
      const { player } = evening;
      if (was && !evening.isGone) {
        const camera = eyesOf(player);
        for (const one of [own, then]) {
          expect(far(player.position, one)).toBeGreaterThan(9);
          expect(new THREE.Vector3(one.x, 1.2, one.z).applyMatrix4(camera.matrixWorldInverse).z, 'behind them').toBeGreaterThan(0);
        }
      }
      was = evening.isGone;
      return false;
    });
    expect(evening.isGone).toBe(false);
    expect(nowAt(world, always)).toMatchObject({ x: own.x, z: own.z });
  });

  it('stays where it is for as long as somebody has the one place or the other in front of them, from however far off', () => {
    const evening = gone('from the fire');
    const { own } = evening.site.astray!;
    const away = Math.hypot(own.x, own.z);
    // They have come back down, and have it behind them, and turn round.
    Object.assign(evening.player.position, { x: own.x * (4 / away), z: own.z * (4 / away) });
    evening.player.facing = Math.atan2(own.z, own.x);
    evening.weather = { kind: 'high-cloud', next: 'high-cloud', over: 1 };
    evening.wait(30);
    expect(evening.isGone).toBe(true);
    evening.player.facing += Math.PI;
    evening.wait(2);
    expect(evening.isGone).toBe(false);
  });

  it('is somewhere they have not been looking for it, if they come on it by another way', () => {
    const evening = gone('round by the beck');
    const { own, then } = evening.site.astray!;
    // Six metres to one side of both of them, all the way out, and then in from there.
    const [dx, dz] = [(then.x - own.x) / 10, (then.z - own.z) / 10];
    const aside = (along: number, off: number): { x: number; z: number } => ({ x: own.x + dx * along - dz * off, z: own.z + dz * along + dx * off });
    evening.player.position.x = aside(8, 7).x;
    evening.player.position.z = aside(8, 7).z;
    evening.walk(aside(9, 2), 20);
    evening.wait(20);
    expect(far(evening.player.position, then)).toBeLessThan(3);
    expect(evening.told).toEqual(['began']);
  });

  it('does not go anywhere on a first evening', () => {
    const evening = new Evening(camp(HERE, 'never been here'));
    evening.wait(400, () => evening.isGone);
    expect(evening.isGone).toBe(false);
    expect(evening.told).toEqual([]);
  });
});

describe('whether anybody would see it go', () => {
  const site = camp(HERE, 'nobody is looking', [], 2);
  const { own, then } = site.astray!;
  const [there, back] = [Math.atan2(own.z, own.x), Math.atan2(-own.z, -own.x)];
  /** What somebody who stands that far along the way to it has to do with it. */
  const at = (out: number, facing: number, aPageIsUp = false, looks = new LooksForIt()): { inSight: string[]; watched: boolean } => {
    const [inSight, watched]: [string[], string[]] = [[], []];
    const player = createPlayer(vec3(Math.cos(there) * out, 0, Math.sin(there) * out), facing);
    looks.ask(site.astray!, site.ritual.discovery, player, eyesOf(player), aPageIsUp, inSight, watched);
    return { inSight, watched: watched.includes(LOST) };
  };

  it('is not by the fire, in a fog, and is anywhere at all on a clear night', () => {
    inAFog(CLOSES_TO_M, () => {
      for (const facing of [there, back]) expect(at(2, facing).watched).toBe(false);
    });
    for (const facing of [there, back]) expect(at(2, facing).watched).toBe(true);
  });

  it('is, in a fog that is no more than a mist, because then it can be seen from where it ought to be', () => {
    inAFog(FOG_CLOSES_TO_M, () => expect(at(2, back).watched).toBe(true));
  });

  it('is up there by either of the two places, whichever way they are facing and with a page up in front of them', () => {
    inAFog(CLOSES_TO_M, () => {
      const [first, last] = [Math.hypot(own.x, own.z), Math.hypot(then.x, then.z)];
      for (const out of [first - 8, first, last - 1, last + 3]) {
        for (const facing of [there, back]) for (const page of [false, true]) expect(at(out, facing, page).watched, `${String(out)} out`).toBe(true);
      }
    });
  });
});
