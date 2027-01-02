/**
 * The wall of the fold at Foxglove Fells, from as near as an ear is to it:
 * whether it is a wall, whether every gap in it can be got at and seen, what a
 * finger on the picture has hold of, and what is said about what there is to
 * hear.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS } from '@somemore/content';
import {
  EAR,
  LEANS_AT,
  LOCOMOTION,
  STRAIGHTEN_UP,
  WALL,
  alongWall,
  besideWall,
  createListening,
  createPlayer,
  fromWall,
  offered,
  putEarTo,
  standsAt,
  vec3,
  type ListeningEvent,
  type ListeningState,
  type PlacedLandmark,
} from '@somemore/sim';
import { createNearWall, GRIT_SHEET, LAID, paintGritstone, settled, Wool } from '../src/render/listening.js';
import { lensFor, LISTENING_FOV } from '../src/scene/framing.js';
import {
  besideTheStones,
  facingAlong,
  foldAt,
  goesOn,
  headAtWall,
  HEAD_TILT,
  hintAtWall,
  lookAlong,
  onTheFace,
  pulledBy,
  pullsOn,
  saidOfWall,
  stoneAt,
  upToWall,
  wallId,
  type SaidOfWall,
} from '../src/scene/listening.js';
import { camp, groundOf, inWords, models, SEEDS, undergrowth } from './camp.js';

const FELLS = 'foxglove_fells';
/** The shapes of picture there are: a wide one, one the shape of a tablet, and two phones held upright. */
const ASPECTS = [16 / 9, 852 / 393, 4 / 3, 390 / 844, 360 / 640];

interface There {
  readonly fold: PlacedLandmark;
  readonly state: ListeningState;
  readonly ground: (x: number, z: number) => number;
  readonly near: THREE.Mesh;
}
const theres = new Map<string, There>();
/** Beside it, with nobody listening yet. */
function beside(seed: string): There {
  const { ritual } = camp(FELLS, seed);
  const state = createListening(ritual.listening!.wall);
  const known = theres.get(seed);
  if (known) return { ...known, state };
  const fold = foldAt(ritual)!;
  const ground = groundOf(FELLS, seed);
  const near = new THREE.Mesh(createNearWall(state.wall, onTheFace(fold, ground)), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const made = { fold, state, ground, near };
  theres.set(seed, made);
  return made;
}
const inReach = ({ wall }: ListeningState): number[] => wall.gaps.flatMap(({ along, up }, i) => (along >= EAR.from && along <= EAR.to && up >= EAR.low && up <= EAR.high ? [i] : []));
const ray = (from: THREE.Vector3, to: THREE.Vector3): THREE.Raycaster => new THREE.Raycaster(from, to.clone().sub(from).normalize());
const at = ([x, y, z]: readonly [number, number, number]): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** Their eye with an ear there, looking the way that they look, in a picture of that shape. */
function lens({ fold, state, ground }: There, along: number, up: number, aspect: number, tilt = HEAD_TILT): THREE.PerspectiveCamera {
  state.ear = { along, up };
  const camera = new THREE.PerspectiveCamera(lensFor('at-fire', aspect, false, LISTENING_FOV), aspect, 0.05, 200);
  const { x, y, z } = headAtWall(state, fold, ground, aspect);
  camera.position.set(x, y, z);
  camera.lookAt(...lookAlong(state, fold, ground, aspect));
  camera.rotateZ(-tilt);
  camera.updateMatrixWorld();
  return camera;
}

describe('the wall, from beside it', () => {
  it('is at the one campsite that has one', () => {
    const with_ = ENVIRONMENTS.filter(({ id }) => camp(id, 'hollow').ritual.listening !== null).map(({ id }) => id);
    expect(with_).toEqual([FELLS]);
    expect(wallId(camp(FELLS, 'hollow').ritual)).toBe('the_fold');
    expect(wallId(camp('pine_hollow', 'hollow').ritual)).toBeNull();
    expect(foldAt(camp('pine_hollow', 'hollow').ritual)).toBeNull();
  });

  it.each(SEEDS)('is all stones, and stands in front of the one that is seen from the fire: %s', (seed) => {
    const { fold, ground, near } = beside(seed);
    const { made, x, y, z, rotation } = models(FELLS, seed).find(({ id }) => id === fold.id)!;
    const far = new THREE.Mesh(made.finish(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    far.position.set(x, y, z);
    far.rotation.set(0, Math.PI / 2 - rotation, 0);
    far.updateMatrixWorld();
    const face = onTheFace(fold, ground);
    let faces = 0;
    let rays = 0;
    for (let along = -0.9; along < WALL.long + 0.9; along += 0.12) {
      for (let up = 0.08; up < WALL.high; up += 0.09) {
        const straight = ray(at(face(along, up, 0.8)), at(face(along, up, 0)));
        const [hit] = straight.intersectObject(near);
        expect(hit, `${along.toFixed(2)} along and ${up.toFixed(2)} up`).toBeDefined();
        const [behind] = straight.intersectObject(far);
        if (behind) expect(behind.distance, `${along.toFixed(2)} along and ${up.toFixed(2)} up: the painted one comes through it`).toBeGreaterThan(hit!.distance);
        // A face of one and not the dark between them.
        if (hit!.distance < 0.8 + 0.03) faces++;
        rays++;
      }
    }
    expect(faces / rays, 'and most of a wall is stones').toBeGreaterThan(0.75);
    expect(faces / rays, 'and not all of it').toBeLessThan(0.98);
    // The row along the top is on edge, one against the next, with nothing behind it but the fold.
    const along = Array.from({ length: 60 }, (_, i) => -0.6 + i * 0.06);
    const top = along.filter((a) => ray(at(face(a, 1.18, 0.8)), at(face(a, 1.18, 0))).intersectObject(near).length > 0);
    expect(top.length / along.length).toBeGreaterThan(0.8);
  });

  it('does not cost more than somebody beside it has to spend', () => {
    for (const seed of SEEDS) {
      const { near, state } = beside(seed);
      expect(near.geometry.getAttribute('position').count / 3, seed).toBeLessThan(13_500);
      const wool = new Wool(state.wall, () => [0, 0, 0]);
      expect(wool.geometry.getAttribute('position').count / 3, seed).toBeLessThan(8_000);
      wool.dispose();
    }
  });

  it('is only there for somebody who is beside it, on the outside', () => {
    const { fold } = beside('hollow');
    const is = (along: number, out: number): boolean => {
      const { x, z } = besideWall(fold, along, out);
      return besideTheStones(fold, { position: vec3(x, 0, z) });
    };
    expect(is(1.4, 0.4)).toBe(true);
    expect(is(1.4, 3)).toBe(true);
    expect(is(-0.6, 1)).toBe(true);
    expect(is(1.4, 4)).toBe(false);
    expect(is(1.4, -1), 'inside it').toBe(false);
    expect(besideTheStones(fold, { position: vec3(0, 0, 1.6) }), 'at the fire').toBe(false);
  });

  it('is painted all over, and moss is green and stone is not', () => {
    // The first row of it is the bottom one.
    const paint = paintGritstone();
    expect(paint).toHaveLength(GRIT_SHEET * GRIT_SHEET * 4);
    for (let i = 3; i < paint.length; i += 4) expect(paint[i]).toBe(255);
    const mean = (x0: number, x1: number, y0: number, y1: number): number[] => {
      const sum = [0, 0, 0];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) sum[c]! += paint[((GRIT_SHEET - 1 - y) * GRIT_SHEET + x) * 4 + c]!;
      return sum.map((s) => s / ((x1 - x0) * (y1 - y0)));
    };
    const [stone, moss] = [mean(0, 200, 0, 190), mean(228, 256, 200, 256)];
    expect(moss[1]! - moss[0]!).toBeGreaterThan(8);
    expect(Math.abs(stone[1]! - stone[0]!)).toBeLessThan(14);
    expect(stone[0]!).toBeGreaterThan(moss[0]! * 1.2);
  });
});

describe('somebody with an ear to it', () => {
  it.each(SEEDS)('has room to stand all the way along it, with nothing growing between their nose and the stones: %s', (seed) => {
    const there = beside(seed);
    const { fold, ground } = there;
    const { world } = camp(FELLS, seed);
    const offFrom = (eye: { x: number; z: number }, plant: { x: number; z: number }): number => Math.hypot(eye.x - plant.x, eye.z - plant.z);
    const plants = undergrowth(FELLS, seed).flatMap(({ kitId, plants: all }) => all.map((plant) => ({ kitId, ...plant })));
    for (let along: number = EAR.from; along <= EAR.to; along += 0.1) {
      const { x, z } = standsAt(fold, along);
      for (const { x: ox, z: oz, radius } of world.obstacles) {
        expect(Math.hypot(x - ox, z - oz), `${along.toFixed(1)} along: something is stood where they stand`).toBeGreaterThan(radius + LOCOMOTION.bodyRadius - 0.02);
      }
      there.state.ear = { along, up: 0.6 };
      for (const aspect of ASPECTS) {
        const eye = headAtWall(there.state, fold, ground, aspect);
        const nearest = plants.reduce((a, b) => (offFrom(eye, b) < offFrom(eye, a) ? b : a));
        expect(offFrom(eye, nearest), `${nearest.kitId} up their nose, ${along.toFixed(1)} along`).toBeGreaterThan(0.3);
      }
    }
  });

  it('is over the ground and clear of the stones, with the wall going away from them on their right', () => {
    for (const seed of SEEDS) {
      const { fold, state, ground } = beside(seed);
      for (const up of [EAR.low, 0.6, EAR.high]) {
        for (const along of [EAR.from, 1.3, EAR.to]) {
          state.ear = { along, up };
          for (const aspect of ASPECTS) {
            const eye = headAtWall(state, fold, ground, aspect);
            expect(eye.y - ground(eye.x, eye.z)).toBeGreaterThan(0.2);
            expect(fromWall(fold, eye).out).toBeGreaterThan(0.14);
            // Turned in to it from along it, and by less than a right angle.
            const turned = facingAlong(state, fold, aspect) - alongWall(fold, along);
            expect(turned).toBeGreaterThan(0.2);
            expect(turned).toBeLessThan(0.9);
          }
        }
      }
    }
  });

  it('has the one they are at in front of them, clear of the buttons, in a picture of any shape', () => {
    for (const seed of SEEDS) {
      const there = beside(seed);
      const face = onTheFace(there.fold, there.ground);
      for (const gap of inReach(there.state)) {
        const { along, up } = there.state.wall.gaps[gap]!;
        for (const aspect of ASPECTS) {
          for (const tilt of [0, HEAD_TILT]) {
            const seen = at(face(along, settled(along, up), 0)).project(lens(there, along, up, aspect, tilt));
            const what = `${seed}, ${gap}, ${aspect.toFixed(2)}, ${tilt}: ${seen.x.toFixed(2)}, ${seen.y.toFixed(2)}`;
            // The buttons are down the right of it: the last sixth of a wide one, and the last third of an upright one.
            expect(seen.x, what).toBeGreaterThan(-0.35);
            expect(seen.x, what).toBeLessThan(aspect < 1 ? 0.3 : 0.6);
            expect(Math.abs(seen.y), what).toBeLessThan(0.4);
          }
        }
      }
    }
  });

  it('has another of them further along in front of them as well, however little of it there is to be seen', () => {
    for (const seed of SEEDS) {
      const there = beside(seed);
      const face = onTheFace(there.fold, there.ground);
      for (const aspect of ASPECTS) {
        const camera = lens(there, 1.6, 0.8, aspect);
        const further = there.state.wall.gaps.filter(({ along, up }) => {
          const { x, y } = at(face(along, settled(along, up), 0)).project(camera);
          return 1.6 - along > 0.12 && 1.6 - along < 1.2 && Math.abs(x) < 0.94 && Math.abs(y) < 0.7;
        });
        expect(further.length, `${seed} ${aspect.toFixed(2)}`).toBeGreaterThan(aspect < 1 ? 2 : 6);
      }
    }
  });

  it('can see a finger go up to any of them: no stone stands out in front of it', () => {
    for (const seed of SEEDS) {
      const there = beside(seed);
      const face = onTheFace(there.fold, there.ground);
      let hidden = 0;
      const gaps = inReach(there.state);
      for (const gap of gaps) {
        const { along, up } = there.state.wall.gaps[gap]!;
        const { position } = lens(there, along, up, 16 / 9);
        // The nail of one that is right over it.
        const end = at(face(along + 0.004, settled(along, up), 0.012));
        const [hit] = ray(position, end).intersectObject(there.near);
        if (hit && hit.distance < position.distanceTo(end) - 0.004) hidden++;
      }
      expect(hidden / gaps.length, seed).toBeLessThan(0.08);
    }
  });

  it('is on the way there until they are there', () => {
    const { fold, state } = beside('hollow');
    putEarTo(state);
    const stood = standsAt(fold, LEANS_AT.along);
    expect(upToWall(state, fold, { position: vec3(stood.x, 0, stood.z) })).toBe(1);
    expect(upToWall(state, fold, { position: vec3(0, 0, 1.6) })).toBe(0);
  });
});

describe('a finger on the picture', () => {
  it('comes to the stone that is under it, and to nothing where there is none', () => {
    for (const seed of SEEDS) {
      const there = beside(seed);
      const { fold, ground } = there;
      const face = onTheFace(fold, ground);
      const camera = lens(there, 2.2, 0.8, 16 / 9);
      const { position } = camera;
      const toward = (to: THREE.Vector3): ReturnType<typeof stoneAt> => stoneAt(fold, position, to.clone().sub(position).normalize(), ground);
      // As far as there is any of it to be seen before it has gone round out of sight.
      for (const [along, up] of [[2.3, 0.9], [2.1, 0.8], [1.6, 0.6], [1.25, 0.95], [1.4, 0.2]] as const) {
        const stone = toward(at(face(along, up, 0)));
        expect(stone, `${along}, ${up}`).not.toBeNull();
        expect(stone!.along).toBeCloseTo(along, 2);
        // The ground is not flat, and the wall goes along it.
        expect(Math.abs(stone!.up - up)).toBeLessThan(0.03);
      }
      const { x, y, z } = position;
      expect(toward(new THREE.Vector3(x, y + 1, z)), 'straight up').toBeNull();
      expect(toward(new THREE.Vector3(0, 0.3, 0)), 'the fire').toBeNull();
      const out = besideWall(fold, 2, 3);
      expect(toward(new THREE.Vector3(out.x, y, out.z)), 'away from it').toBeNull();
      // And what is on the picture is what the picture shows: a stone to the right of the middle of it, and the moor to the left.
      const through = (sx: number, sy: number): ReturnType<typeof stoneAt> => stoneAt(fold, position, new THREE.Vector3(sx, sy, 0.5).unproject(camera).sub(position).normalize(), ground);
      expect(through(0.5, 0)).not.toBeNull();
      expect(through(-0.8, 0.5)).toBeNull();
    }
  });

  it('takes the stones along with it, and gets somewhere on a phone', () => {
    for (const aspect of ASPECTS) {
      const [wide, tall] = aspect > 1 ? [480 * aspect, 480] : [390, 390 / aspect];
      const right = pulledBy(wide, 0, tall, aspect);
      expect(right.along, 'pulled towards them, and so they go further along').toBeLessThan(-0.5);
      expect(right.along).toBeGreaterThan(-2.5);
      expect(right.up).toBeCloseTo(0, 9);
      const down = pulledBy(0, tall / 2, tall, aspect);
      expect(down.up, 'pulled down, and so they go up').toBeGreaterThan(0.35);
      expect(down.along).toBeCloseTo(0, 9);
    }
  });

  it('sends them on when it is let go of still going, and not when it had stopped', () => {
    for (const every of [1 / 120, 1 / 60, 1 / 20]) {
      const pull = { along: 0, up: 0, at: 10 };
      let now = 10;
      for (let t = 0; t < 0.3; t += every) {
        now += every;
        pullsOn(pull, { along: -0.8 * every, up: 0.1 * every }, now);
      }
      const on = goesOn(pull, now + 0.01)!;
      expect(on.along, `${every}`).toBeLessThan(-0.25);
      expect(on.along, `${every}`).toBeGreaterThan(-0.33);
      expect(on.up).toBeGreaterThan(0);
      expect(goesOn(pull, now + 0.3), 'it had stopped').toBeNull();
    }
    // Two of them at the same instant are not somebody going at the speed of light.
    const pull = { along: 0, up: 0, at: 1 };
    pullsOn(pull, { along: -0.02, up: 0 }, 1);
    expect(Math.abs(goesOn(pull, 1)!.along)).toBeLessThan(0.3);
  });
});

describe('wool', () => {
  const box = (geometry: THREE.BufferGeometry): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
  const flat = (along: number, up: number, out: number): [number, number, number] => [along, up, out];

  it('hangs where there is nothing coming through, and is blown out of where there is', () => {
    const { state } = beside('hollow');
    const wool = new Wool(state.wall, flat);
    wool.step(1, 0);
    const still = box(wool.geometry).max.z;
    wool.step(1, 9);
    const blown = box(wool.geometry).max.z;
    expect(blown).toBeGreaterThan(still + 0.01);
    expect(blown, 'and it is still a tuft and not a flag').toBeLessThan(0.09);
    wool.dispose();
  });

  it('goes still in the one that whistles when there is a finger over that, and nowhere else', () => {
    const { state } = beside('hollow');
    const wool = new Wool(state.wall, flat);
    const { along } = state.wall.gaps[state.wall.whistler]!;
    const moves = (covered: number): [there: number, elsewhere: number] => {
      const shot = (seconds: number): Float32Array => {
        wool.step(seconds, 6, { covered, gap: state.wall.whistler });
        return (wool.geometry.getAttribute('position').array as Float32Array).slice();
      };
      const [a, b] = [shot(1), shot(1.04)];
      let [there, elsewhere] = [0, 0];
      for (let i = 0; i < a.length; i += 3) {
        const by = Math.hypot(a[i]! - b[i]!, a[i + 1]! - b[i + 1]!, a[i + 2]! - b[i + 2]!);
        const isThere = Math.abs(a[i]! - along) < 0.05 && Math.abs(a[i + 1]! - state.wall.gaps[state.wall.whistler]!.up) < 0.07;
        if (isThere) there = Math.max(there, by);
        else elsewhere = Math.max(elsewhere, by);
      }
      return [there, elsewhere];
    };
    const [open, shut] = [moves(0), moves(1)];
    expect(open[0]).toBeGreaterThan(0.004);
    expect(shut[0]).toBeLessThan(open[0] * 0.05);
    expect(shut[1]).toBeCloseTo(open[1], 6);
    wool.dispose();
  });

  it('hardly moves for somebody who would rather that nothing did', () => {
    const { state } = beside('hollow');
    const wool = new Wool(state.wall, flat);
    const between = (most: number): number => {
      wool.step(1, 6, { most });
      const a = (wool.geometry.getAttribute('position').array as Float32Array).slice();
      wool.step(1.04, 6, { most });
      const b = wool.geometry.getAttribute('position').array;
      return a.reduce((sum, v, i) => Math.max(sum, Math.abs(v - b[i]!)), 0);
    };
    expect(between(0.3)).toBeLessThan(between(1) * 0.45);
    wool.dispose();
  });
});

describe('what is said of it', () => {
  const event = (over: object): ListeningEvent => ({ at: 0, ...over }) as ListeningEvent;
  const words = (state: ListeningState): ((over: object) => string | null) => {
    const last: SaidOfWall = { hz: 0 };
    return (over) => inWords(saidOfWall(event(over), state, last));
  };

  it('is what each of them is like, and then how it is next to the last one', () => {
    const { state } = beside('hollow');
    const byPitch = inReach(state).filter((i) => i !== state.wall.whistler).sort((a, b) => state.wall.gaps[a]!.hz - state.wall.gaps[b]!.hz);
    const [low, high] = [byPitch[0]!, byPitch.at(-1)!];
    const say = words(state);
    expect(say({ kind: 'leant' })).toBe('you put your ear to the wall');
    // Which anybody can see. What there is to hear in it they may not.
    expect(saidOfWall(event({ kind: 'leant' }), state, { hz: 0 })).toEqual({ seen: 'you put your ear to the wall' });
    expect(typeof saidOfWall(event({ kind: 'heard', gap: low, loud: 1, past: null }), state, { hz: 0 })).toBe('string');
    expect(say({ kind: 'heard', gap: low, loud: 1, past: null })).toMatch(/^(low|a low hum)/);
    expect(say({ kind: 'heard', gap: low, loud: 1, past: null })).toBe('the same note');
    expect(say({ kind: 'heard', gap: high, loud: 1, past: null })).toMatch(/high/);
    const hz = (i: number): number => state.wall.gaps[i]!.hz;
    // One a tone or so above another that is like it in every other way.
    const [lower, higher] = byPitch.flatMap((a, k) => byPitch.slice(k + 1).flatMap((b) => (hz(b) / hz(a) > 1.05 && hz(b) / hz(a) < 1.15 && hz(b) < 370 && hz(a) > 225 ? [[a, b] as const] : [])))[0]!;
    say({ kind: 'heard', gap: lower, loud: 1, past: null });
    expect(say({ kind: 'heard', gap: higher, loud: 1, past: null })).toBe('a little higher');
    expect(say({ kind: 'heard', gap: lower, loud: 1, past: null })).toBe('a little lower');
  });

  it('says so when there is nothing, whether or not there is a finger over it', () => {
    const { state } = beside('hollow');
    const say = words(state);
    expect(say({ kind: 'heard', gap: 1, loud: 0.02, past: null })).toMatch(/nothing.*more wind/);
    expect(say({ kind: 'stopped', gap: 1, loud: 0.02 })).toBe('still nothing');
    expect(say({ kind: 'stopped', gap: 1, loud: 0.6 })).toBe('it goes up, and stops');
    expect(say({ kind: 'stopped', gap: state.wall.whistler, loud: 0.6 })).toBe('it goes up, and up, and stops');
  });

  it('says which way the whistle is until they have been to it, and not after that', () => {
    const { state } = beside('hollow');
    const say = words(state);
    const [gap] = inReach(state).filter((i) => i !== state.wall.whistler);
    const from = (along: number, up: number): string | null => say({ kind: 'heard', gap, loud: 1, past: { along, up } });
    expect(from(-0.4, 0.1)).toMatch(/\. And a whistle, further along$/);
    expect(from(0.4, 0.1)).toMatch(/back the way you came$/);
    expect(from(0.05, 0.2)).toMatch(/further up$/);
    expect(from(0.05, -0.2)).toMatch(/lower down$/);
    expect(say({ kind: 'found', first: true })).toBe('this one whistles');
    state.finds = 1;
    expect(from(-0.4, 0.1)).not.toMatch(/whistle/);
    expect(say({ kind: 'found', first: false })).toBe('there it is');
    expect(say({ kind: 'answered', bearing: 0, farM: 60, second: false })).toMatch(/curlew/);
    expect(say({ kind: 'answered', bearing: 0, farM: 120, second: true })).toMatch(/another/);
    expect(say({ kind: 'stood' })).toMatch(/straighten up/);
  });

  it('says what to do with it a thing at a time, and then leaves them to it', () => {
    const { ritual } = camp(FELLS, 'hollow');
    const listening = createListening(ritual.listening!.wall);
    const line = (events: object[], keys = false): string | null => hintAtWall({ ...ritual, listening, listeningEvents: events.map(event) }, keys);
    expect(line([])).toBeNull();
    putEarTo(listening);
    expect(line([])).toBe('{drag} along the wall, or up');
    expect(line([], true)).toBe('{arrows} along the wall, or up');
    const heard = [{ kind: 'heard', gap: 3 }, { kind: 'heard', gap: 4 }];
    expect(line(heard.slice(1)), 'the first of them they were put down at').toMatch(/^\{drag\}/);
    expect(line(heard)).toBe('{hold} a finger over the gap');
    expect(line(heard, true)).toBe('{hold H} a finger over the gap');
    expect(line([{ kind: 'heard', gap: 3 }, { kind: 'found', first: true }])).toMatch(/^\{hold\}/);
    expect(line([...heard, { kind: 'stopped', gap: 4 }])).toBe('');
  });
});

describe('getting to it', () => {
  it('can be come upon from the side of it or from the front, and is one thing', () => {
    for (const seed of SEEDS) {
      const { ritual, world } = camp(FELLS, seed);
      const { fold } = beside(seed);
      const both = world.interactables.filter(({ id }) => id === fold.id);
      expect(both, seed).toHaveLength(2);
      expect(new Set(both.map(({ label }) => label)).size).toBe(1);
      const from = (x: number, z: number, facing: number): string | undefined => offered({ ...ritual, stage: 'at-fire' }, createPlayer(vec3(x, 0, z), facing), world)?.id;
      const front = Math.cos(fold.rotation);
      expect(from(fold.x + front * 1.1, fold.z + Math.sin(fold.rotation) * 1.1, fold.rotation + Math.PI), `${seed}: from in front of the way in`).toBe(fold.id);
      for (const along of [0.4, 1.4, 2.4]) {
        const { x, z } = besideWall(fold, along, 0.9);
        const { x: tx, z: tz } = besideWall(fold, along, 0);
        expect(from(x, z, Math.atan2(tz - z, tx - x)), `${seed}: ${along} along it`).toBe(fold.id);
      }
    }
  });

  it('is what there is to do about it that is offered, with an ear to it', () => {
    const { ritual, world } = camp(FELLS, 'hollow');
    const listening = createListening(ritual.listening!.wall);
    putEarTo(listening);
    expect(offered({ ...ritual, stage: 'at-fire', listening }, createPlayer(vec3(), 0), world)).toBe(STRAIGHTEN_UP);
  });

  it('is laid from behind whoever is listening to past the end of what there is to hear', () => {
    expect(LAID.from).toBeLessThan(EAR.from - 1);
    expect(LAID.to).toBeGreaterThan(EAR.to + 1);
  });
});
