/**
 * What there is in the box at Ashfall that moves.
 *
 * The box is wood, and a landmark like any other. This is the water in it, as
 * high as it stands and going from one end to the other when somebody gets in;
 * what comes out of the pipe; the plug, which is in or is hanging over the side
 * by its chain; and the only part of themselves that somebody sitting in it can
 * see, which is their knees.
 *
 * All of it is in the box's own frame and from the middle of it (`TUB`).
 */

import * as THREE from 'three';
import { TUB, waterAt } from '@somemore/sim';
import { HAND_CELLS, HAND_SHEET } from './hand.js';
import { CELLS, LANDMARK_SHEET } from './landmarkSheet.js';
import { Solid, add, between, sub, unit, type Point, type Ring } from './tubes.js';

/** Inside the boards. */
const INSIDE = { wide: TUB.wideM - TUB.sideM * 2, deep: TUB.deepM - TUB.sideM * 2 };

/** Where it comes up from, along the box and across it, and how much. */
export const OFF_THE_WATER: readonly { readonly at: Point; readonly much: number }[] = [
  [-0.6, -0.24, 0.5], [-0.3, 0.26, 0.62], [0.04, -0.28, 0.64], [0.34, 0.22, 0.6], [0.62, -0.12, 0.5],
].map(([x, z, much]) => ({ at: [x!, 0, z!], much: much! }));

/** How long it takes to go from one end to the other and back, which is up to how long the box is and how deep. */
const SLOPS = Math.PI / ((INSIDE.wide) / Math.sqrt(9.81 * 0.52));
const SLOP_M = 0.034;

/** The top of the water. Its corners are as high over the boards as the water is deep, which is how the water material asks for them. */
export function createTubWater(): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(INSIDE.wide, INSIDE.deep, 6, 4).rotateX(-Math.PI / 2);
  geometry.setAttribute('aBed', new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count), 1));
  // It is never far from where it is, and this is not worth working out again every time it moves.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TUB.fullM / 2, 0), 1.2);
  return geometry;
}

/** The water this high over the boards there, going from end to end. */
export const slopAt = (stir: number, x: number, seconds: number): number => stir * stir * SLOP_M * Math.sin(seconds * SLOPS) * ((x * 2) / INSIDE.wide);

export function fillTub(geometry: THREE.BufferGeometry, level: number, stir: number, seconds: number): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const deep = waterAt(level) - TUB.floorM;
  for (let i = 0; i < position.count; i++) position.setY(i, Math.max(0.002, deep + slopAt(stir * Math.min(1, deep * 4), position.getX(i), seconds)));
  position.needsUpdate = true;
}

// --- What is on the end of the pipe, and what is on the end of the chain ---

/** How thick it is on the way down: as wide as the pipe, drawn in by falling, and broken up. */
const RUNS: readonly (readonly [down: number, thick: number])[] = [[0, 0.021], [0.12, 0.0165], [0.4, 0.0135], [0.72, 0.0145], [1, 0.02]];
const RUN_SIDES = 5;
const LINKS = 11;
/** Up over the side on its way from one to the other, which is the only way there is. */
const OVER_M = 0.34;

const HOOK: Point = [TUB.drain.x, TUB.highM + 0.034, TUB.deepM / 2 - 0.02];
const IN_THE_HOLE: Point = [TUB.drain.x, TUB.floorM + 0.03, TUB.drain.z];

/** This far along the chain, with the plug in and with the plug out. */
function chainAt(t: number, out: boolean): Point {
  if (!out) {
    const [a, b] = [add(HOOK, [0, -0.02, -0.04]), IN_THE_HOLE];
    // Slack, so it lies in towards the hole and does not go straight at it.
    return t < 0.08 ? between(HOOK, a, t / 0.08) : add(between(a, b, (t - 0.08) / 0.92), [0, -0.05 * Math.sin(Math.PI * t), 0.02 * Math.sin(Math.PI * t)]);
  }
  const edge = add(HOOK, [0, 0, 0.065]);
  return t < 0.12 ? between(HOOK, edge, t / 0.12) : add(edge, [0.012 * Math.sin(t * 9), -(t - 0.12) * 0.52, 0.004]);
}

/** The chain and the plug, one way or the other. The same corners in the same order either way. */
function chain(out: boolean): THREE.BufferGeometry {
  const built = new Solid(LANDMARK_SHEET);
  for (let i = 0; i < LINKS; i++) {
    const [a, b] = [chainAt(i / LINKS, out), chainAt((i + 1) / LINKS, out)];
    const [wide, deep] = i % 2 ? [0.0045, 0.0125] : [0.0125, 0.0045];
    const ring = (at: Point): Ring => ({ at, wide, deep });
    // One link flat and the next on edge, which is all there is to see of a chain from any way off.
    built.tint = i % 2 ? [0.6, 0.42, 0.2] : [1.25, 0.92, 0.48];
    built.tube({ rings: [ring(between(a, b, -0.12)), ring(between(a, b, 1.12))], back: [1, 0, 0.001], sides: 4, cell: CELLS.steel, closed: true, closedAtStart: true });
  }
  const end = chainAt(1, out);
  const way: Point = [0, -1, 0];
  const ring = (down: number, thick: number): Ring => ({ at: add(end, way, down), wide: thick, deep: thick });
  built.tint = [1.5, 1.42, 1.36];
  built.tube({ rings: [ring(-0.006, 0.012), ring(0, 0.04), ring(0.014, 0.04), ring(0.034, 0.03)], back: [0, 0, 1], sides: 8, cell: CELLS.black, closed: true, closedAtStart: true });
  return built.finish(0);
}

/**
 * The running water and the chain, as one thing to draw: there is one of each,
 * they are made of the same sheet, and a draw call apiece is a lot for them.
 */
export class Plumbing {
  readonly geometry: THREE.BufferGeometry;
  private readonly plugged: Float32Array;
  private readonly hung: Float32Array;
  private readonly run: Float32Array;
  private last = '';

  constructor() {
    const [plugged, hung] = [chain(false), chain(true)];
    const stream = new Solid(LANDMARK_SHEET);
    stream.tint = [0.78, 0.9, 0.96];
    stream.tube({
      rings: RUNS.map(([down, thick]) => ({ at: [0, -down, 0] as Point, wide: thick, deep: thick })),
      back: [0, 0, 1], sides: RUN_SIDES, cell: CELLS.salt,
    });
    const run = stream.finish(0);
    const at = (of: THREE.BufferGeometry): Float32Array => of.getAttribute('position').array as Float32Array;
    [this.plugged, this.hung, this.run] = [at(plugged), at(hung), at(run)];
    this.geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]] as const) {
      const both = new Float32Array([...(plugged.getAttribute(name).array as Float32Array), ...(run.getAttribute(name).array as Float32Array)]);
      this.geometry.setAttribute(name, new THREE.Float32BufferAttribute(both, size));
    }
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0.1), 1);
    for (const made of [plugged, hung, run]) made.dispose();
    this.set(0, TUB.fullM, 0);
  }

  /** `out` is 0 for the plug in and 1 for it over the side. `turn` is which of the twelve pictures a second of running water this is. */
  set(out: number, waterM: number, turn: number): void {
    const now = `${out.toFixed(3)} ${waterM.toFixed(3)} ${turn}`;
    if (now === this.last) return;
    this.last = now;
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const to = position.array as Float32Array;
    const [from, over, run] = [this.plugged, this.hung, this.run];
    const lift = Math.sin(Math.PI * out) * OVER_M;
    for (let i = 0; i < from.length; i += 3) {
      to[i] = from[i]! + (over[i]! - from[i]!) * out;
      // The far end of it goes up, and the end that is on the hook stays there.
      const hangs = Math.min(1, Math.max(0, (HOOK[1] - from[i + 1]!) / 0.4));
      to[i + 1] = from[i + 1]! + (over[i + 1]! - from[i + 1]!) * out + lift * hangs;
      to[i + 2] = from[i + 2]! + (over[i + 2]! - from[i + 2]!) * out;
    }
    const falls = TUB.pipe.up - waterM + 0.012;
    // A different turn of a thing with five sides to it, and it is a little thicker and thinner: that is what running looks like.
    const spun = turn * 2.4;
    const [cos, sin] = [Math.cos(spun), Math.sin(spun)];
    for (let i = 0; i < run.length; i += 3) {
      const [x, y, z] = [run[i]!, run[i + 1]!, run[i + 2]!];
      const swell = 1 + 0.22 * Math.sin(turn * 1.9 + y * 11);
      to[from.length + i] = TUB.pipe.x + (x * cos - z * sin) * swell;
      to[from.length + i + 1] = TUB.pipe.up + y * falls;
      to[from.length + i + 2] = TUB.pipe.z + (x * sin + z * cos) * swell;
    }
    position.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

// --- Whoever is in it ------------------------------------------------------

/** Off the middle of where they are sitting, how high, and how far towards the front of the box. */
const LEG = {
  hip: [0.1, 0.17, -0.3], knee: [0.185, 0.585, -0.05], ankle: [0.1, 0.17, 0.17], toes: [0.14, 0.085, 0.36],
} as const satisfies Record<string, Point>;

/** Both of their legs, from the hip down, sitting with their knees up. */
export function createKnees(): THREE.BufferGeometry {
  const built = new Solid(HAND_SHEET);
  const tubes: { rings: Ring[]; dark: boolean; back: Point; down?: number[] }[] = [];
  for (const side of [-1, 1]) {
    const on = ([aside, up, ahead]: Point): Point => [TUB.seat.x + aside * side, up, ahead];
    const [hip, knee, ankle, toes] = [on(LEG.hip), on(LEG.knee), on(LEG.ankle), on(LEG.toes)];
    const ring = (at: Point, wide: number, deep = wide): Ring => ({ at, wide, deep });
    const front = unit(sub(knee, between(hip, ankle, 0.5)));
    // Shorts, which come down nearly to the knee and stand off it, and what comes out of them.
    tubes.push({ dark: true, back: front, rings: [ring(hip, 0.105, 0.09), ring(between(hip, knee, 0.4), 0.096, 0.086), ring(between(hip, knee, 0.76), 0.085, 0.078), ring(between(hip, knee, 0.8), 0.088, 0.081)], down: [0, 0.4, 0.68, 1] });
    tubes.push({
      dark: false, back: front,
      rings: [
        ring(between(hip, knee, 0.48), 0.068, 0.066), ring(between(hip, knee, 0.8), 0.06, 0.056), ring(add(between(hip, knee, 0.93), front, 0.004), 0.058, 0.052),
        // Over the top of it, where there is a bone, and in again under that.
        ring(add(knee, front, 0.02), 0.047, 0.036), ring(add(between(knee, ankle, 0.1), front, 0.016), 0.05, 0.046), ring(between(knee, ankle, 0.24), 0.043, 0.046),
        ring(between(knee, ankle, 0.42), 0.049, 0.054), ring(between(knee, ankle, 0.78), 0.036, 0.04), ring(ankle, 0.034, 0.038),
      ],
    });
    tubes.push({ dark: false, back: [0, 1, 0.4], rings: [ring(add(ankle, [0, 0.01, -0.02]), 0.034, 0.036), ring(between(ankle, toes, 0.5), 0.042, 0.032), ring(toes, 0.04, 0.016)] });
  }
  for (const { rings, dark, back, down } of tubes) {
    // A hand has lamps of its own. All that these have is what there is.
    built.tint = dark ? [1.2, 1.2, 1.2] : [1.75, 1.7, 1.66];
    built.tube({ rings, back, sides: 8, cell: dark ? HAND_CELLS.shorts : HAND_CELLS.leg, closed: true, down });
    built.block(rings);
  }
  return built.finish();
}
