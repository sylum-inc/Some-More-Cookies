/**
 * Where each of the small things to find is, and how somebody looks at it.
 *
 * Each is on, in or under one of the named things, and the model of that says
 * where (`Made.find`): under the table, behind the sign, wedged beneath the
 * stone that wobbles. This puts it into the campsite's own terms, and says how
 * near and how wide a look at it is.
 */

import * as THREE from 'three';
import { clamp, clamp01, curioAt, lerp, smoothstep, vec3, type Curio, type PlayerState, type RitualState, type Vec3 } from '@somemore/sim';
import type { Rungs } from '../render/landmarkMaker.js';
import type { StandingLandmark } from './landmarks.js';

export interface PlacedFind {
  /** What its campsite's file calls it. */
  readonly id: string;
  readonly label: string;
  /** What they look at, where their eyes are for it, and where their feet are. */
  readonly at: Vec3;
  readonly eye: Vec3;
  readonly stand: { readonly x: number; readonly z: number };
  /** Where on it they begin, if it is taller than a look at it is, and go up it from. */
  readonly first?: Vec3;
  /** The ladder they climb to it, from where their feet are, if it is up one. */
  readonly rungs?: Rungs<Vec3>;
  /** How much of it there is to see, metres. */
  readonly wide: number;
  readonly high: number;
  /** From how far off it is to be had, metres, if that is not as it is for the rest of them. */
  readonly reach?: number;
  /** The frame it is made in, in the world. */
  readonly lies: THREE.Matrix4;
  /** It is on one of the trees, and those stand where they were planted, whatever the ground under them is drawn like. */
  readonly onATree?: true;
}

const frameOf = ({ x, y, z, rotation }: StandingLandmark): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(Math.PI / 2 - rotation).setPosition(x, y, z);

const through = (frame: THREE.Matrix4, [x, y, z]: readonly [number, number, number]): Vec3 => {
  const p = new THREE.Vector3(x, y, z).applyMatrix4(frame);
  return vec3(p.x, p.y, p.z);
};

/** Each of the things there is to find tonight that has a place of its own. */
export function findsOn(standing: readonly StandingLandmark[], curios: readonly Pick<Curio, 'secretId' | 'label'>[]): PlacedFind[] {
  return standing.flatMap((one) =>
    one.made.finds.flatMap((find): PlacedFind[] => {
      const curio = curios.find(({ secretId }) => secretId === find.id);
      // From here, or from wherever it can be seen from.
      const other = standing.find(({ made }) => made.lookouts.some(({ id }) => id === find.id));
      const [from, { eye, stand }] = other ? [other, other.made.lookouts.find(({ id }) => id === find.id)!] : [one, find];
      if (!curio || !eye || !stand) return [];
      const [frame, theirs] = [frameOf(one), frameOf(from)];
      const { x, z } = through(theirs, [stand[0], 0, stand[1]]);
      return [{ id: find.id, label: curio.label, at: through(frame, find.at), eye: through(theirs, eye), stand: { x, z }, ...(find.first ? { first: through(frame, find.first) } : {}), ...(find.rungs ? { rungs: { ...find.rungs, low: through(frame, find.rungs.low), top: through(frame, find.rungs.top) } } : {}), wide: find.wide, high: find.high, ...(find.reach ? { reach: find.reach } : {}), lies: frame.clone().multiply(find.lies) }];
    }),
  );
}

/** What there is where something was found on some other evening, that is only ever found the once. */
export interface LeftBehind {
  /** Whose it is; and where there are two things, what the second of them is. */
  readonly id: string;
  readonly lies: THREE.Matrix4;
}

/** All there is of that here: wherever it was taken to, or else where it was. What there is to read of it is not in this, and is looked at like anything there is to find. */
export function leftOn(standing: readonly StandingLandmark[], { leftHere, curios }: Pick<RitualState, 'leftHere' | 'curios'>): LeftBehind[] {
  const where = (of: 'kept' | 'finds', secretId: string): LeftBehind[] =>
    standing.flatMap((one) => one.made[of].filter(({ id }) => id === secretId || id.startsWith(`${secretId}/`)).map(({ id, lies }) => ({ id, lies: frameOf(one).multiply(lies) })));
  return leftHere.flatMap(({ secretId }) => {
    if (curioAt(curios, secretId)) return [];
    const kept = where('kept', secretId);
    return kept.length > 0 ? kept : where('finds', secretId);
  });
}

/** From this near to where it is looked at from, somebody's head is on its way there, metres, and from this near it is there. */
const COMES_TO_IT_M = 1;
const IS_AT_IT_M = 0.6;
/** And further off than this they have gone. */
export const LEFT_FIND_M = 1.1;

const fromStand = ({ stand }: PlacedFind, { position }: PlayerState): number => Math.hypot(stand.x - position.x, stand.z - position.z);

/** How near the top of the ladder, metres, their head begins to go over to it. */
const TOP_RUNG_M = 0.2;

/** How far down to it they are to be, 0 to 1, for where they have got to: and if it is up a ladder, not until they are up that. */
export const downTo = (find: PlacedFind, player: PlayerState): number =>
  clamp01((COMES_TO_IT_M - fromStand(find, player)) / (COMES_TO_IT_M - IS_AT_IT_M)) * (find.rungs ? clamp01(1 - (find.rungs.top.y - player.position.y) / TOP_RUNG_M) : 1);

/** Whether they are where their feet are to be for it, or can take hold of the ladder up to it. */
export const isBelow = (find: PlacedFind, player: PlayerState): boolean => fromStand(find, player) < IS_AT_IT_M;

/** Any further round than this from the thing they have climbed to, radians, and what they are looking at is the view. */
const AT_THE_VIEW = 0.6;

/** Whether what they have before them is that and not whatever else there is to be seen from there. Down on their knees at something there is nothing else. */
export function facesIt({ rungs, at, eye }: PlacedFind, { facing, pitch }: PlayerState): boolean {
  if (!rungs) return true;
  const [x, y, z] = [at.x - eye.x, at.y - eye.y, at.z - eye.z];
  const along = (x * Math.cos(facing) + z * Math.sin(facing)) * Math.cos(pitch) + y * Math.sin(pitch);
  return along > Math.cos(AT_THE_VIEW) * Math.hypot(x, y, z);
}

export const hasLeftFind = (find: PlacedFind, player: PlayerState): boolean => player.seated || fromStand(find, player) > LEFT_FIND_M;

/** How far off it is, once they are there. */
export const awayFrom = ({ at, eye }: PlacedFind): number => Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);

/** How they get down to it, by how high off whatever they are standing on that has their eyes. */
export function stanceFor({ eye, rungs }: PlacedFind, groundY: number): 'stand' | 'crouch' | 'kneel' {
  const up = eye.y - (rungs?.top.y ?? groundY);
  return up < 0.78 ? 'kneel' : up < 1.25 ? 'crouch' : 'stand';
}

/** What there is of the page that nothing lies over, between what is said and what can be pressed, in its own pixels. */
export interface Free {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface Page {
  readonly width: number;
  readonly height: number;
}

/** How far in from the edges of that a thing keeps, pixels of the page. */
const CLEAR_PX = 8;
/** And as much of the page, each way, as it has at the least. With letters as large as they come there may be less than that free, and then some of them are over it. */
const LEAST = 0.3;
/** How much wider a view of it they begin with than they end with. */
const FROM = 1.5;
/** No lens is any narrower than that, nor wider than this, degrees. */
const LENS = [8.5, 84] as const;
const DEGREES = 180 / Math.PI;

/** Where the middle of something that long goes, between those two: as near the middle of the picture as there is room for. */
const middleBetween = (from: number, to: number, long: number, middle: number): number =>
  long > to - from ? (from + to) / 2 : clamp(middle, from + long / 2, to - long / 2);

/** From one edge of what it has to the other. */
function between(from: number, to: number, page: number): [number, number] {
  const short = Math.max(0, page * LEAST - (to - from - 2 * CLEAR_PX)) / 2;
  return [from + CLEAR_PX - short, to - CLEAR_PX + short];
}

/** How near a look they end with, degrees, and how far that has the thing from the middle of the picture, metres to the right and up. */
function framed(find: PlacedFind, { width, height }: Page, free: Free | null): { readonly lens: number; readonly right: number; readonly up: number } {
  const [left, right] = between(free?.left ?? 0, free?.right ?? width, width);
  const [top, bottom] = between(free?.top ?? 0, free?.bottom ?? height, height);
  const away = awayFrom(find);
  const fits = Math.min((right - left) / find.wide, (bottom - top) / find.high);
  const lens = clamp(2 * Math.atan(height / (2 * fits * away)) * DEGREES, ...LENS);
  const pxPerM = height / (2 * Math.tan(lens / 2 / DEGREES) * away);
  return {
    lens,
    right: (middleBetween(left, right, find.wide * pxPerM, width / 2) - width / 2) / pxPerM,
    up: (height / 2 - middleBetween(top, bottom, find.high * pxPerM, height / 2)) / pxPerM,
  };
}

/**
 * How wide a view they have of it, in degrees, when they have seen this much.
 *
 * It closes in on the thing while they go on looking, which is the one sign there
 * is that going on is what does it, until it fills what is free of the page. So
 * a thing with words on it can be read by the end, whatever shape the screen is
 * and however large the letters over it. Somebody who is not to be moved about
 * has the whole of it at once.
 */
export const lensOn = (find: PlacedFind, page: Page, free: Free | null, seen: number, still: boolean): number =>
  clamp(framed(find, page, free).lens * (still ? 1 : FROM + (1 - FROM) * smoothstep(0, 0.85, seen)), ...LENS);

/** How far up something tall their eyes have got, 0 to 1, when they have seen this much of it. Somebody who is not to be moved about looks at the top of it. */
export const upIt = ({ first }: PlacedFind, seen: number, still: boolean): number => (first && !still ? smoothstep(0.12, 0.7, seen) : 1);

/**
 * What they look at, to have it there.
 *
 * Not at the thing. What is said is under it in a wide picture, and all a thumb
 * can do is beside it, so the middle of what is left is not the middle.
 */
export function aimAt(find: PlacedFind, page: Page, free: Free | null, upTo = 1): [number, number, number] {
  const framing = framed(find, page, free);
  const { eye, first = find.at } = find;
  const at = { x: lerp(first.x, find.at.x, upTo), y: lerp(first.y, find.at.y, upTo), z: lerp(first.z, find.at.z, upTo) };
  const away = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
  // So far across the picture is further across what is further off.
  const [right, up] = [framing.right, framing.up].map((m) => (m * away) / awayFrom(find)) as [number, number];
  const [x, y, z] = [(at.x - eye.x) / away, (at.y - eye.y) / away, (at.z - eye.z) / away];
  const flat = Math.hypot(x, z);
  return [at.x + (z / flat) * right + ((x * y) / flat) * up, at.y - flat * up, at.z - (x / flat) * right + ((z * y) / flat) * up];
}

/** How far down from where they are looking the foot of it is, for each metre off: whatever they hold up to it is to be under that. */
export function footOf(find: PlacedFind, page: Page, free: Free | null): number {
  return (find.high / 2 - framed(find, page, free).up) / awayFrom(find);
}

/** How long it takes to be looked at all over, as a share of how long it takes to be found: what is said of it comes when it can all be seen. */
const ALL_SEEN = 0.85;
/** And how long it takes to go back how it was, seconds. */
const PUT_BACK_S = 1.6;
/** Where there is nothing to be found, and only something to read: as long as it takes to pick it up, seconds. */
const TO_READ_S = 6;

/** How long it takes to find that one, seconds, for whoever keeps looking at it. */
export const takes = ({ curios, discovery }: Pick<RitualState, 'curios' | 'discovery'>, id: string): number =>
  curioAt(curios, id)?.reads ? TO_READ_S : (discovery.secrets.find(({ secret }) => secret.id === id)?.requiredSeconds ?? 8);

/** How much of each of them has been seen: what is shut is open by the end, and what is wedged is out. */
export class Seen {
  private readonly shares = new Map<string, number>();

  of(id: string): number {
    return this.shares.get(id) ?? 0;
  }

  /** So many more seconds of looking at this one, which takes that many to find, and so of everything else being put back. */
  step(dt: number, looking: string | null, takes: number): void {
    for (const [id, share] of this.shares) {
      if (id === looking) continue;
      if (share <= dt / PUT_BACK_S) this.shares.delete(id);
      else this.shares.set(id, share - dt / PUT_BACK_S);
    }
    if (looking !== null) this.shares.set(looking, Math.min(1, this.of(looking) + dt / (takes * ALL_SEEN)));
  }
}
