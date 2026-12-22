/**
 * Building a s'more on the stump: where the head goes, what a finger on the
 * stump means, and what the hand does with a piece.
 *
 * The pieces are where the model says they are, in the stump's own frame. See
 * `BENCH_FACING` in `layout.ts` for which way round that is.
 */

import * as THREE from 'three';
import type { AssemblyState } from '@somemore/sim';
import { PLATE_RADIUS, PLATE_WELL, STUMP_RADIUS } from '../render/bench.js';
import type { Point } from '../render/tubes.js';
import { BENCH_FACING, LAYOUT, benchToWorld, worldToBench } from './layout.js';
import { placeStick } from './roast.js';

/** How big each thing is: across, up and down, and across. */
export const PIECE_SIZE = {
  'graham-bottom': [0.064, 0.007, 0.064],
  chocolate: [0.055, 0.0045, 0.055],
  marshmallow: [0.05, 0.03, 0.05],
  'graham-top': [0.064, 0.007, 0.064],
} as const;

/* The head ------------------------------------------------------------------ */

/**
 * Where the eyes go, on the stump: how far back from the middle, and how high.
 *
 * An upright phone sees half as far to either side, so whoever is holding one
 * sits up a little, which gets the crackers and the lantern in.
 */
export function benchEye(aspect: number): Point {
  const upright = Math.max(0, Math.min(1, (1.15 - aspect) / 0.65));
  return [0, 0.3 + upright * 0.1, 0.5 + upright * 0.08];
}
/** What they are looking at: a little past the s'more, so the fire is in it. */
export const BENCH_LOOK: Point = [0, 0.04, -0.06];
export const BENCH_FOV = 46;
export const BENCH_FOV_PORTRAIT = 60;

/* A finger ------------------------------------------------------------------ */

/** How far from the middle still counts as the stump, for a finger. */
const TOUCHES = STUMP_RADIUS + 0.05;
/** How high off the stack something is while it is being put down. */
export const LOWERED = 0.01;
/** And how high it is drawn over that, clear of everything on the way. */
export const CARRIED_UP = 0.024;

const RAY = new THREE.Vector3();

/**
 * Where on the stump something on the screen is, or null if it is not on it.
 *
 * `up` is how high the thing being moved is held: a finger is on a piece, and
 * the piece is not on the wood.
 */
export function onBench(camera: THREE.Camera, ndcX: number, ndcY: number, up = 0): { x: number; z: number } | null {
  RAY.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position);
  const drop = LAYOUT.assemblyTable[1] + up - camera.position.y;
  if (RAY.y >= -1e-6 || drop >= 0) return null;
  const t = drop / RAY.y;
  const at = worldToBench(camera.position.x + RAY.x * t, camera.position.z + RAY.z * t);
  return Math.hypot(at.x, at.z) <= TOUCHES ? at : null;
}

/** Whether something let go of here lands on the plate, or stays in the hand. */
export function overPlate({ x, z }: { readonly x: number; readonly z: number }): boolean {
  return Math.hypot(x, z) < PLATE_RADIUS * 0.95;
}

/** As far off the middle of what is under it as a piece will stay on. */
const STAYS_ON = 0.03;

/**
 * Where a piece held over here would come to rest, or null off the plate.
 *
 * As crooked as anybody likes, and always on something: the model stacks one
 * thing on the next wherever they are, and a cracker put down on the rim of
 * the plate was a cracker hanging in the air beside the s'more.
 */
export function setDown(
  { components }: Pick<AssemblyState, 'components'>,
  at: { readonly x: number; readonly z: number },
): { x: number; z: number } | null {
  if (!overPlate(at)) return null;
  const under = components[components.length - 1]?.offset ?? { x: 0, z: 0 };
  const dx = at.x - under.x;
  const dz = at.z - under.z;
  const keep = Math.min(1, STAYS_ON / Math.max(1e-9, Math.hypot(dx, dz)));
  return { x: under.x + dx * keep, z: under.z + dz * keep };
}

/**
 * A step on the screen, as a step on the stump, for somebody facing this way.
 *
 * They can walk round it. Right has to go on being the right of the picture.
 */
export function stepOnBench(facing: number, right: number, away: number): { x: number; z: number } {
  const turned = facing - BENCH_FACING;
  const cos = Math.cos(turned);
  const sin = Math.sin(turned);
  return { x: right * cos + away * sin, z: right * sin - away * cos };
}

/** Whether the stump is within arm's length, from any side of it. */
export function atTheStump({ position }: { readonly position: { readonly x: number; readonly z: number } }): boolean {
  return Math.hypot(position.x - LAYOUT.assemblyTable[0], position.z - LAYOUT.assemblyTable[2]) < 1.2;
}

/* The hand ------------------------------------------------------------------ */

/** Seconds for the hand to come in with a piece, and to be gone without one. */
const COMES = 0.24;
const GOES = 0.34;
/** Seconds for a piece to go down on the ones under it. */
const DROPS = 0.12;

export interface BenchHand {
  /** What is in it, or was. */
  kind: AssemblyState['heldKind'];
  /** 0 gone, 1 there. */
  out: number;
  /** Whether it still has hold of something. */
  holding: boolean;
  /** Where it is, eased: on the stump, and how high. */
  x: number;
  y: number;
  z: number;
  turn: number;
}

export function createBenchHand(): BenchHand {
  return { kind: null, out: 0, holding: false, x: 0, y: 0.06, z: 0, turn: 0 };
}

/** How high off the plate the next piece goes, as what is there has settled. */
export function stackTop(assembly: Pick<AssemblyState, 'components'>): number {
  return stackOf(assembly.components).reduce((top, piece) => Math.max(top, piece.y + piece.height / 2), PLATE_WELL);
}

export interface Settled {
  readonly piece: AssemblyState['components'][number];
  /** The middle of it, and how tall it is now. */
  readonly y: number;
  readonly height: number;
  /** How far down it still has to come. */
  readonly drop: number;
}

/**
 * Where every piece that has been put down is.
 *
 * Each comes down the last of the way on its own, and the marshmallow gives
 * under it. The model stops counting how long they have lain there once the
 * lid is on, so what has gone by since is `since`. `still` is reduced motion:
 * the same stack, already there.
 */
export function stackOf(
  components: readonly AssemblyState['components'][number][],
  from = PLATE_WELL,
  still = true,
  since = 0,
): readonly Settled[] {
  const lid = components.find((piece) => piece.kind === 'graham-top');
  let y = from;
  return components.filter((piece) => piece.placed).map((piece) => {
    const rested = piece.restedFor + since;
    const landed = still ? 1 : Math.min(1, rested / DROPS);
    let height: number = PIECE_SIZE[piece.kind][1];
    if (piece.kind === 'marshmallow') {
      // Round, until it has lain there a moment; then as flat as the lid makes it.
      const slumped = still ? 1 : smooth(rested / 0.5);
      const pressed = lid ? (still ? 1 : smooth((lid.restedFor + since - DROPS) / 0.2)) : 0;
      height = 0.046 + (height - 0.046) * slumped;
      height *= 1 - piece.squish * 0.45 * pressed;
    } else {
      height *= 1 - piece.squish * 0.45;
    }
    const at = y + height / 2;
    y += height;
    return { piece, y: at, height, drop: (1 - landed * landed) * 0.026 };
  });
}

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/** `still` is reduced motion: everything happens, and nothing travels. */
export function stepBenchHand(hand: BenchHand, assembly: AssemblyState, still: boolean, dt: number): void {
  const step = Math.max(0, Math.min(0.1, dt));
  const top = stackTop(assembly);
  if (assembly.heldKind) {
    const fresh = !hand.holding || hand.kind !== assembly.heldKind;
    hand.kind = assembly.heldKind;
    hand.holding = true;
    // Carried a hand's breadth up, and close over the stack to be set down.
    const y = top + CARRIED_UP + assembly.heldOffset.y * 0.5;
    if (fresh || still) Object.assign(hand, { x: assembly.heldOffset.x, y, z: assembly.heldOffset.z, turn: assembly.heldRotation });
    if (fresh) hand.out = 0;
    hand.out = still ? 1 : Math.min(1, hand.out + step / COMES);
    const ease = 1 - Math.exp(-26 * step);
    hand.x += (assembly.heldOffset.x - hand.x) * ease;
    hand.y += (y - hand.y) * ease;
    hand.z += (assembly.heldOffset.z - hand.z) * ease;
    hand.turn += (assembly.heldRotation - hand.turn) * ease;
  } else {
    hand.holding = false;
    hand.out = still ? 0 : Math.max(0, hand.out - step / GOES);
  }
}

/** How far off its mark the hand is, on its way in or out: from below, on the right. */
export function handAway(hand: BenchHand): Point {
  const k = 1 - smooth(hand.out);
  return [k * 0.2, k * (hand.holding ? -0.02 : 0.05), k * 0.24];
}

/* The stick ----------------------------------------------------------------- */

const LAID = new THREE.Object3D();
/**
 * Left across the edge of the stump, with what is on it well clear of the
 * plate. An upright phone cannot see that far round to the right of the plate,
 * so there it is nearer, where the plate is narrower.
 */
function layDown(stick: THREE.Object3D, aspect: number): void {
  const upright = Math.max(0, Math.min(1, (1.15 - aspect) / 0.65));
  placeStick(stick, { x: 0.146 - upright * 0.024, y: 0.026, z: 0.02 + upright * 0.055 }, Math.PI / 2, {
    out: 0.884,
    right: 0.468,
    up: -0.13,
  });
}

/** Which way it lies from the plate back to the hand. An upright phone has less room on the right. */
function stickOver(aspect: number): { out: number; right: number; up: number } {
  const right = Math.max(0.16, Math.min(0.5, 0.42 * aspect - 0.06));
  return { out: 0.66, right, up: 0.42 };
}
/** And so which way round what came off it is lying. */
export const STICK_LIES = Math.atan2(-0.5, -0.66);

/** Puts the stick where it is: on the stump, over the plate, or on its way out. */
export function layStick(stick: THREE.Object3D, hand: BenchHand, held: boolean, aspect: number): void {
  if (!held) {
    layDown(stick, aspect);
    return;
  }
  const lie = stickOver(aspect);
  const out = smooth(hand.out);
  // Off along itself, once what was on it is on something else.
  const gone = hand.holding ? 0 : ((1 - out) * 0.5) / Math.hypot(lie.out, lie.right, lie.up);
  placeStick(
    stick,
    { x: hand.x + lie.right * gone, y: hand.y + 0.026 + lie.up * gone, z: hand.z + lie.out * gone },
    Math.PI / 2,
    lie,
  );
  if (!hand.holding) return;
  layDown(LAID, aspect);
  stick.position.lerpVectors(LAID.position, stick.position, out);
  stick.quaternion.slerpQuaternions(LAID.quaternion, stick.quaternion.clone(), out);
}

/* Getting there ------------------------------------------------------------- */

/** How far the head has any business being over the stump, 0..1, from here. */
export function overBench(x: number, z: number): number {
  const at = worldToBench(x, z);
  const far = Math.hypot(at.x, at.z - 0.66);
  return Math.max(0, Math.min(1, (0.7 - far) / 0.4));
}

/** Where the eyes are with the head all the way in. */
export function benchEyeInWorld(aspect: number): [number, number, number] {
  return benchToWorld(benchEye(aspect));
}
