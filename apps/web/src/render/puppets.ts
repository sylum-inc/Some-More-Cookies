/**
 * Hands held up to a fire, and what they are forty feet away.
 *
 * Every shape here is a pair of hands somebody could make, seen from the light,
 * because that is all a shadow is. The fire is behind whoever is doing it, so
 * what they see of their own hand is very nearly what the light does.
 *
 * What the light does not get past is worked out here, corner by corner, into a
 * small picture of the hands with no grey in it. Each point of the ground beyond
 * looks back along its own light to see whether there was a hand in the way.
 */

import * as THREE from 'three';
import { HELD_WITHIN, type Puppet } from '@somemore/sim';
import { FIRELIGHT, FIRELIGHT_GLSL } from './firelight.js';
import { drawnTerrainHeight, type TerrainGrid } from './geometry.js';
import { handOf, type Finger, type Grip } from './hand.js';
import { LAND } from './skyline.js';
import type { Point } from './tubes.js';
import { WOODS } from './woodMap.js';

/** Written flat, as it is thrown: how far to the right, how far up, and a little of how far away. */
type Flat = readonly [right: number, up: number, away?: number];
const at = ([right, up, away = 0]: Flat): Point => [right, up, away];
const finger = (thick: number, back: Point, ...joints: [Flat, Flat, Flat, Flat]): Finger => ({ thick, back, joints: [at(joints[0]), at(joints[1]), at(joints[2]), at(joints[3])] });

const [INDEX, MIDDLE, RING, LITTLE, THUMB] = [0.0107, 0.0111, 0.0106, 0.0092, 0.0121];
const AWAY: Point = [0, 0, 1];
const TOWARDS: Point = [0, 0, -1];

export type Pose = 'hand' | 'hand-shut' | 'coyote' | 'coyote-open' | 'hare' | 'hare-back' | 'wing-up' | 'wing-down';

const POSES: Readonly<Record<Exclude<Pose, `wing-${string}`> | 'wing', Grip>> = {
  /** The back of it to the fire, with the fingers spread. */
  hand: {
    fingers: [
      finger(INDEX, TOWARDS, [-0.03, 0.044], [-0.04, 0.09], [-0.046, 0.115], [-0.05, 0.136]),
      finger(MIDDLE, TOWARDS, [-0.009, 0.05], [-0.012, 0.101], [-0.0135, 0.128], [-0.014, 0.15]),
      finger(RING, TOWARDS, [0.012, 0.046], [0.019, 0.093], [0.023, 0.118], [0.026, 0.139]),
      finger(LITTLE, TOWARDS, [0.031, 0.034], [0.044, 0.069], [0.051, 0.088], [0.056, 0.105]),
    ],
    thumb: finger(THUMB, TOWARDS, [-0.026, -0.02], [-0.055, 0.006], [-0.077, 0.029], [-0.094, 0.05]),
    wrist: [0.004, -0.047, 0],
    elbow: [0.075, -0.29, -0.04],
    back: TOWARDS,
    holding: [],
    reaching: 0.6,
  },
  'hand-shut': {
    fingers: [
      finger(INDEX, TOWARDS, [-0.03, 0.044], [-0.031, 0.09], [-0.03, 0.115], [-0.028, 0.136]),
      finger(MIDDLE, TOWARDS, [-0.009, 0.05], [-0.009, 0.101], [-0.0085, 0.128], [-0.0075, 0.15]),
      finger(RING, TOWARDS, [0.012, 0.046], [0.0125, 0.093], [0.0125, 0.118], [0.012, 0.139]),
      finger(LITTLE, TOWARDS, [0.031, 0.034], [0.033, 0.07], [0.0325, 0.09], [0.0315, 0.107]),
    ],
    thumb: finger(THUMB, TOWARDS, [-0.026, -0.02], [-0.045, 0.012], [-0.05, 0.04], [-0.049, 0.064]),
    wrist: [0.004, -0.047, 0],
    elbow: [0.075, -0.29, -0.04],
    back: TOWARDS,
    holding: [],
    reaching: 0.6,
  },
  /** The palm to the fire: three fingers are the top of the muzzle, the little one is the jaw, and the thumb is an ear. */
  coyote: {
    fingers: [
      finger(INDEX, AWAY, [-0.02, 0.037], [-0.047, 0.047], [-0.068, 0.037], [-0.081, 0.0265]),
      finger(MIDDLE, AWAY, [-0.03, 0.013], [-0.077, 0.0145], [-0.105, 0.0105], [-0.128, 0.004]),
      finger(RING, AWAY, [-0.028, -0.007], [-0.071, -0.0045], [-0.097, -0.005], [-0.118, -0.0075]),
      finger(LITTLE, AWAY, [-0.02, -0.026], [-0.054, -0.0235], [-0.075, -0.0225], [-0.093, -0.022]),
    ],
    thumb: finger(THUMB, AWAY, [0.026, 0.024], [0.013, 0.056], [0.01, 0.081], [0.018, 0.103]),
    wrist: [0.06, -0.02, 0],
    elbow: [0.17, -0.25, -0.03],
    back: AWAY,
    holding: [],
    reaching: 0.6,
  },
  'coyote-open': {
    fingers: [
      finger(INDEX, AWAY, [-0.02, 0.037], [-0.045, 0.052], [-0.067, 0.047], [-0.082, 0.039]),
      finger(MIDDLE, AWAY, [-0.03, 0.013], [-0.077, 0.02], [-0.105, 0.021], [-0.129, 0.0185]),
      finger(RING, AWAY, [-0.028, -0.007], [-0.071, 0.001], [-0.097, 0.0035], [-0.118, 0.004]),
      finger(LITTLE, AWAY, [-0.02, -0.027], [-0.048, -0.046], [-0.064, -0.06], [-0.078, -0.073]),
    ],
    thumb: finger(THUMB, AWAY, [0.026, 0.024], [0.021, 0.057], [0.024, 0.082], [0.037, 0.102]),
    wrist: [0.06, -0.02, 0],
    elbow: [0.17, -0.25, -0.03],
    back: AWAY,
    holding: [],
    reaching: 0.6,
  },
  /** The palm to the fire: two fingers up are the ears, and the other two are shut, with the thumb over them. Their knuckles are the brow and the nose. */
  hare: {
    fingers: [
      finger(INDEX, AWAY, [0.026, 0.036], [0.034, 0.076, 0.018], [0.041, 0.097, 0.032], [0.051, 0.115, 0.044]),
      finger(MIDDLE, AWAY, [0.006, 0.041], [0.005, 0.085, 0.018], [0.007, 0.109, 0.032], [0.013, 0.13, 0.044]),
      finger(RING, [-0.6, 0.8, 0], [-0.013, 0.033, -0.004], [-0.0525, 0.024, -0.01], [-0.0495, 0.0075, -0.032], [-0.027, 0.004, -0.034]),
      finger(LITTLE, [-0.9, 0.2, 0], [-0.026, 0.009, -0.004], [-0.0665, -0.0025, -0.008], [-0.0595, -0.0165, -0.027], [-0.036, -0.0165, -0.032]),
    ],
    thumb: finger(THUMB, [0, -0.6, -0.8], [0.022, -0.03, -0.004], [0.003, -0.028, -0.026], [-0.02, -0.018, -0.041], [-0.041, -0.007, -0.045]),
    wrist: [0.008, -0.05, 0],
    elbow: [0.09, -0.29, -0.03],
    back: AWAY,
    holding: [],
    reaching: 0.6,
  },
  'hare-back': {
    fingers: [
      finger(INDEX, AWAY, [0.026, 0.036], [0.055, 0.068, 0.012], [0.077, 0.081, 0.02], [0.1, 0.088, 0.026]),
      finger(MIDDLE, AWAY, [0.006, 0.041], [0.026, 0.082, 0.016], [0.043, 0.1, 0.028], [0.063, 0.111, 0.038]),
      finger(RING, [-0.6, 0.8, 0], [-0.013, 0.033, -0.004], [-0.0525, 0.024, -0.01], [-0.0495, 0.0075, -0.032], [-0.027, 0.004, -0.034]),
      finger(LITTLE, [-0.9, 0.2, 0], [-0.026, 0.009, -0.004], [-0.0665, -0.0025, -0.008], [-0.0595, -0.0165, -0.027], [-0.036, -0.0165, -0.032]),
    ],
    thumb: finger(THUMB, [0, -0.6, -0.8], [0.022, -0.03, -0.004], [0.003, -0.028, -0.026], [-0.02, -0.018, -0.041], [-0.041, -0.007, -0.045]),
    wrist: [0.008, -0.05, 0],
    elbow: [0.09, -0.29, -0.03],
    back: AWAY,
    holding: [],
    reaching: 0.6,
  },
  /** One of two, palm to the fire and crossed over the other, with the thumbs hooked: the one wing. */
  wing: {
    fingers: [
      finger(INDEX, AWAY, [-0.062, 0.034], [-0.107, 0.051], [-0.134, 0.06], [-0.158, 0.066]),
      finger(MIDDLE, AWAY, [-0.07, 0.0145], [-0.121, 0.0305], [-0.15, 0.038], [-0.176, 0.0415]),
      finger(RING, AWAY, [-0.069, -0.005], [-0.117, 0.0095], [-0.144, 0.0155], [-0.168, 0.0175]),
      finger(LITTLE, AWAY, [-0.06, -0.0225], [-0.097, -0.0095], [-0.119, -0.0045], [-0.139, -0.004]),
    ],
    thumb: finger(THUMB, AWAY, [-0.004, 0.022], [-0.013, 0.052], [-0.005, 0.077], [0.008, 0.094]),
    wrist: [0.016, -0.018, 0],
    elbow: [-0.012, -0.28, -0.02],
    back: AWAY,
    holding: [],
    reaching: 0.6,
  },
};

/** Beaten from the wrist, which is where the thumbs are and those stay hooked. */
function beaten(grip: Grip, by: number): Grip {
  const [cos, sin] = [Math.cos(by), Math.sin(by)];
  const round = ([right, up, away]: Point): Point => [HINGE + (right - HINGE) * cos - up * sin, (right - HINGE) * sin + up * cos, away];
  return { ...grip, fingers: grip.fingers.map((one) => ({ ...one, joints: one.joints.map(round) })) as unknown as Grip['fingers'] };
}
const HINGE = -0.012;

export const puppetHand = (pose: Pose, side: 'right' | 'left' = 'right'): THREE.BufferGeometry =>
  handOf(pose === 'wing-up' ? beaten(POSES.wing, -0.2) : pose === 'wing-down' ? beaten(POSES.wing, 0.5) : POSES[pose], side);

// --- Two hands, on their way from one thing to another ----------------------

/** What each of them is at rest, and what that is worked into. */
const WORKED: Readonly<Record<Puppet, readonly [rest: Pose, worked: Pose]>> = {
  hand: ['hand', 'hand-shut'],
  coyote: ['coyote', 'coyote-open'],
  hare: ['hare', 'hare-back'],
  bird: ['wing-up', 'wing-down'],
};
/** How far down the left one is while it is not wanted, metres, and how fast fingers get to where they are going. */
const OUT_OF_THE_WAY_M = 0.42;
const FINGERS_PER_S = 15;

interface Shape {
  readonly position: Float32Array;
  readonly color: Float32Array;
}

const shapeOf = (pose: Pose, side: 'right' | 'left'): Shape & { readonly geometry: THREE.BufferGeometry } => {
  const geometry = puppetHand(pose, side);
  return { geometry, position: geometry.getAttribute('position').array as Float32Array, color: geometry.getAttribute('color').array as Float32Array };
};

/**
 * The pair of them.
 *
 * Every pose is the same hand with its joints somewhere else, so it has the same
 * corners in the same order, and one becomes another by each corner going to
 * where that is. Whatever they were in the middle of, they go from there.
 */
export class PuppetHands {
  readonly right: THREE.BufferGeometry;
  readonly left: THREE.BufferGeometry;
  /** 0..1 how far up the other one is. There is nothing of it to draw at nothing. */
  other = 0;
  /** How they are thrown, which is on its way from the one to the other with everything else. */
  readonly thrown: { -readonly [part in keyof Throw]: number } = { ...throwOf('hand', false) };
  private readonly shapes = new Map<Pose, Shape>();
  private readonly lefts = new Map<Pose, Shape>();
  private settled = false;

  constructor() {
    for (const [rest, worked] of Object.values(WORKED)) for (const pose of [rest, worked]) this.shapes.set(pose, shapeOf(pose, 'right'));
    for (const pose of WORKED.bird) this.lefts.set(pose, shapeOf(pose, 'left'));
    const live = (pose: Pose, side: 'right' | 'left'): THREE.BufferGeometry => {
      const { geometry } = shapeOf(pose, side);
      for (const name of ['position', 'color']) (geometry.getAttribute(name) as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
      return geometry;
    };
    this.right = live('hand', 'right');
    this.left = live('wing-up', 'left');
  }

  /** On towards being that, that far worked. All at once, for the first of them or for somebody who would rather. */
  step(being: Puppet, worked: number, dt: number, { atOnce = false, upright = false } = {}): void {
    const by = atOnce || !this.settled ? 1 : 1 - Math.exp(-FINGERS_PER_S * dt);
    this.settled = true;
    this.other += ((being === 'bird' ? 1 : 0) - this.other) * by;
    if (being !== 'bird' && this.other < 0.01) this.other = 0;
    const { thrown } = this;
    const to = throwOf(being, upright);
    for (const part of Object.keys(to) as (keyof Throw)[]) thrown[part] += (to[part] - thrown[part]) * by;
    towards(this.right, this.shapes, WORKED[being], worked, by);
    if (this.other > 0) towards(this.left, this.lefts, WORKED.bird, worked, 1);
  }

  /** How far down the left one is from where it belongs, metres. */
  get downM(): number {
    return (1 - this.other) * OUT_OF_THE_WAY_M;
  }

  /** The next time they go up they start as whatever that is. */
  forget(): void {
    this.settled = false;
    this.other = 0;
  }

  dispose(): void {
    this.right.dispose();
    this.left.dispose();
  }
}

function towards(geometry: THREE.BufferGeometry, shapes: ReadonlyMap<Pose, Shape>, [rest, worked]: readonly [Pose, Pose], much: number, by: number): void {
  const [from, to] = [shapes.get(rest)!, shapes.get(worked)!];
  for (const name of ['position', 'color'] as const) {
    const attribute = geometry.getAttribute(name) as THREE.BufferAttribute;
    const [now, a, b] = [attribute.array as Float32Array, from[name], to[name]];
    for (let i = 0; i < now.length; i++) now[i]! += (a[i]! + (b[i]! - a[i]!) * much - now[i]!) * by;
    attribute.needsUpdate = true;
  }
}

// --- What the light sees of them --------------------------------------------

/**
 * How one of them is thrown, which is not quite how it would be.
 *
 * An arm is not long enough. A hand held where it can be seen is a metre and a
 * half from the flames, and what that throws is smaller in the picture than the
 * hand is. So it is thrown as if it were `nearM` from the light, which is a hand
 * held just clear of the stones, and turned a little back towards it at the
 * top, as anybody does until it looks right.
 */
export interface Throw {
  readonly nearM: number;
  /** How much of its height is left by the way it is turned, and how much nearer the top is than the bottom. */
  readonly squat: number;
  readonly lean: number;
  /** How far it is all to the right, for each metre out. */
  readonly aside: number;
  /** How far up the highest corner of it is, for each metre out: what is put just short of the end of the rock. */
  readonly top: number;
}
const WIDE: Readonly<Record<Puppet, Pick<Throw, 'nearM' | 'aside' | 'top'>>> = {
  hand: { nearM: 0.55, aside: 0, top: 0.2305 },
  coyote: { nearM: 0.55, aside: 0, top: 0.1577 },
  hare: { nearM: 0.55, aside: 0, top: 0.1855 },
  bird: { nearM: 0.55, aside: 0, top: 0.1459 },
};
/** There is not the room for as much of them on an upright picture, and there are buttons down the right-hand side of it. */
const UPRIGHT: typeof WIDE = {
  hand: { nearM: 0.78, aside: -0.045, top: 0.1683 },
  coyote: { nearM: 0.86, aside: -0.012, top: 0.1052 },
  hare: { nearM: 0.78, aside: -0.045, top: 0.1395 },
  bird: { nearM: 1, aside: -0.014, top: 0.0834 },
};
export const throwOf = (being: Puppet, upright: boolean): Throw => ({ ...(upright ? UPRIGHT : WIDE)[being], squat: upright ? 0.8 : 0.75, lean: 0.3 });

/** Where that is: this far off, over level ground. */
const ENDS_M = 16.6;
/** How much less of it there is for being lifted, a metre. All the way up there is two thirds. */
const FURTHER_OFF = 4.5;

/**
 * Which way from the light a corner of a hand is: how far to the right, and how
 * far up, for each metre out. `x`, `y` and `z` are the hand's own, whose left is
 * its +X.
 *
 * Its highest corner is as far off as there is any rock, so there is nowhere
 * for it to be lifted to. It is taken further from the light instead, and what
 * is there of it goes away towards the horizon and gets smaller, all in one
 * piece. A bird that this is done to while it is beating its wings has left.
 */
export function fromTheLight(
  [x, y, z]: Point,
  { nearM, squat, lean, aside, top }: Throw,
  { across, up }: { readonly across: number; readonly up: number },
  into: { x: number; y: number } = { x: 0, y: 0 },
): { x: number; y: number } {
  const out = Math.max(0.12, nearM + z - lean * y);
  const less = 1 / (1 + Math.max(0, up) * FURTHER_OFF);
  into.x = (-x / out) * less + aside + across;
  into.y = ((y * squat) / out - top) * less - LIGHT_M / ENDS_M + Math.min(0, up);
  return into;
}

/** What part of everything the light can see is kept, each way in the same measure, and how finely. */
export const SHADE = { left: -0.66, right: 0.66, low: -0.42, high: 0.06, wide: 352, tall: 176 } as const;

/** The dark part of it: one byte to a point, and nothing between dark and light. */
export class Shade {
  readonly data = new Uint8Array(SHADE.wide * SHADE.tall);
  readonly texture: THREE.DataTexture;
  private corners = new Float32Array(0);

  constructor() {
    this.texture = new THREE.DataTexture(this.data, SHADE.wide, SHADE.tall, THREE.RedFormat, THREE.UnsignedByteType);
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }

  clear(): void {
    this.data.fill(0);
    this.texture.needsUpdate = true;
  }

  /** Puts something in the way. `seen` says which way from the light each corner of it is. */
  cast(positions: ArrayLike<number>, seen: (x: number, y: number, z: number, into: { x: number; y: number }) => void): void {
    const count = positions.length / 3;
    if (this.corners.length < count * 2) this.corners = new Float32Array(count * 2);
    const { corners, data } = this;
    const { left, right, low, high, wide, tall } = SHADE;
    for (let i = 0; i < count; i++) {
      seen(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!, SEEN);
      corners[i * 2] = ((SEEN.x - left) / (right - left)) * wide - 0.5;
      corners[i * 2 + 1] = ((SEEN.y - low) / (high - low)) * tall - 0.5;
    }
    for (let i = 0; i + 5 < count * 2; i += 6) {
      const [ax, ay, bx, by, cx, cy] = [corners[i]!, corners[i + 1]!, corners[i + 2]!, corners[i + 3]!, corners[i + 4]!, corners[i + 5]!];
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (area > -1e-6 && area < 1e-6) continue;
      const [x0, x1] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx))), Math.min(wide - 1, Math.floor(Math.max(ax, bx, cx)))];
      const [y0, y1] = [Math.max(0, Math.ceil(Math.min(ay, by, cy))), Math.min(tall - 1, Math.floor(Math.max(ay, by, cy)))];
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
          const c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
          if (b >= 0 && c >= 0 && b + c <= 1) data[y * wide + x] = 255;
        }
      }
    }
    this.texture.needsUpdate = true;
  }

  /** Whether there is something in the way, that way. */
  at(x: number, y: number): boolean {
    const { left, right, low, high, wide, tall } = SHADE;
    const [i, j] = [Math.floor(((x - left) / (right - left)) * wide), Math.floor(((y - low) / (high - low)) * tall)];
    return i >= 0 && j >= 0 && i < wide && j < tall && this.data[j * wide + i]! > 0;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
const SEEN = { x: 0, y: 0 };

// --- And what it falls on ----------------------------------------------------

/** How high the light is that throws it. The brightest of a flame and not the top of one. */
export const LIGHT_M = 0.6;
/** From how near the fire to how far off, and how far round to either side. Past that it has gone, or there is no hand that could be there. */
export const FALLS = { fromM: 1.15, toM: 17, halfAngle: 0.59 } as const;
/** Everything that lies on the ground here is lower than this. */
const OVER_M = 0.05;

/**
 * The ground on that side of the fire, once more, for a shadow to lie on.
 *
 * Fine enough to go where the ground goes and far enough over it that no part
 * of what is there comes through. Nobody can see that it is: they are sitting
 * still, looking along it from the one place.
 */
export function createShadowGround(toward: number, grid: TerrainGrid): THREE.BufferGeometry {
  const { fromM, toM, halfAngle } = FALLS;
  const rows: number[] = [];
  for (let out: number = fromM; out < toM; out += Math.min(0.62, 0.14 + out * 0.09)) rows.push(out);
  rows.push(toM);
  const ACROSS = 18;
  const position: number[] = [];
  const index: number[] = [];
  rows.forEach((out, i) => {
    for (let k = 0; k <= ACROSS; k++) {
      const angle = toward + ((k / ACROSS) * 2 - 1) * halfAngle;
      const [x, z] = [Math.cos(angle) * out, Math.sin(angle) * out];
      position.push(x, drawnTerrainHeight(x, z, grid) + OVER_M, z);
      if (i === 0 || k === 0) continue;
      const [a, b, c, d] = [(i - 1) * (ACROSS + 1) + k - 1, (i - 1) * (ACROSS + 1) + k, i * (ACROSS + 1) + k - 1, i * (ACROSS + 1) + k];
      index.push(a, b, d, a, d, c);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export type ShadowMaterial = THREE.ShaderMaterial & {
  uniforms: {
    /** How much there is of it, 0..1. */
    readonly uMuch: THREE.IUniform<number>;
    /** The light that throws it, and which way that is all thrown. */
    readonly uFrom: THREE.IUniform<THREE.Vector3>;
    readonly uToward: THREE.IUniform<THREE.Vector2>;
  };
};

/** Next to that much firelight the night looks blacker than it is. This is by how much. */
const BLACKER = 0.42;

/**
 * Where there is a hand in the way.
 *
 * It takes off what is there by just as much of it as was firelight, and leaves
 * the night: nearly all of it close to the fire, and less and less further out.
 * All of that is known, being the lamps the rest of the world is lit by, and
 * each colour is taken off by itself, so what is left is blue.
 */
export function createThrownShadow(shade: THREE.Texture): ShadowMaterial {
  const { left, right, low, high } = SHADE;
  return new THREE.ShaderMaterial({
    name: 'thrown-shadow',
    uniforms: {
      ...FIRELIGHT,
      uNight: LAND.uLandHere,
      uFloor: WOODS.uWoodsFloor,
      uMuch: { value: 0 },
      uFrom: { value: new THREE.Vector3(0, LIGHT_M, 0) },
      uToward: { value: new THREE.Vector2(1, 0) },
      uShade: { value: shade },
    },
    vertexShader: /* glsl */ `
      uniform vec3 uFrom;
      uniform vec2 uToward;
      varying vec3 vWay;
      varying vec3 vAt;
      void main() {
        vec3 from = position - uFrom;
        // How far to the right, how far up, and how far out.
        vWay = vec3(dot(from.xz, vec2(-uToward.y, uToward.x)), from.y, dot(from.xz, uToward));
        vAt = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uMuch;
      uniform vec3 uNight;
      uniform vec3 uFloor;
      uniform sampler2D uShade;
      varying vec3 vWay;
      varying vec3 vAt;
      ${FIRELIGHT_GLSL}
      vec3 shown(vec3 light) {
        vec3 colour = uFloor * 0.318310 * light;
        #ifdef TONE_MAPPING
          colour = toneMapping(colour);
        #endif
        return max(linearToOutputTexel(vec4(colour, 1.0)).rgb, vec3(0.004));
      }
      void main() {
        vec2 way = vWay.xy / max(vWay.z, 0.01);
        vec2 at = (way - vec2(${left.toFixed(4)}, ${low.toFixed(4)})) / vec2(${(right - left).toFixed(4)}, ${(high - low).toFixed(4)});
        if (min(at.x, at.y) < 0.0 || max(at.x, at.y) > 1.0 || texture2D(uShade, at).r < 0.5) discard;
        vec3 stays = shown(uNight * ${BLACKER.toFixed(2)}) / shown(uNight + fireOnLevel(vAt - uFireAt));
        gl_FragColor = vec4(mix(vec3(1.0), min(stays, vec3(1.0)), uMuch), 1.0);
      }
    `,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: false,
  }) as unknown as ShadowMaterial;
}

/** How far a hand could be dragged, for tests to go all the way round. */
export const ALL_ROUND = [
  [0, 0],
  [-HELD_WITHIN.across, 0],
  [HELD_WITHIN.across, 0],
  [0, HELD_WITHIN.up],
  [0, -HELD_WITHIN.down],
] as const;
