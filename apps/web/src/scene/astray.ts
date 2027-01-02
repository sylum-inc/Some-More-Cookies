/**
 * One of the named things, further on than it is.
 *
 * "You walk up to the rise in thick fog and the waymark cairn is not on it. Ten
 * metres further on, it is." That was told to whoever was here for long enough
 * on a second visit, in any weather, with the cairn where it always is. It is a
 * thing that happens to somebody who walks up there, so now it does: in a fog it
 * is ten metres further on. What there is of it to see, to walk into and to walk
 * up to is all over there, and where it ought to be there is a gap in the heather
 * with nothing in it.
 *
 * It has not moved, as far as anybody is ever to know: they misjudged it. So it
 * only goes, and only comes back, when nobody could see that, and it is told to
 * somebody who has been to where it ought to be and then has it in front of them.
 */

import * as THREE from 'three';
import { sinceBegan, type DiscoveryState, type PlacedLandmark, type PlayerState, type SecretDefinition } from '@somemore/sim';
import { seenThroughIt } from '../render/mist.js';
import type { StandingLandmark } from './landmarks.js';

/** Where there is one of those here. */
export interface Astray {
  /** What is taking place for as long as it is further on. */
  readonly secretId: string;
  /** The plan of it where it always is, and of the same one where it is then. */
  readonly own: StandingLandmark;
  readonly then: StandingLandmark;
  /** And for whoever builds it there as it is drawn. What has been said about it is not kept on this one. */
  readonly placed: PlacedLandmark;
}

/** Which of what takes place here that is, and how far on. */
export function whatStrays(secrets: readonly SecretDefinition[]): { readonly secretId: string; readonly what: string; readonly onM: number } | null {
  for (const { id, happens } of secrets) if (happens?.strays) return { secretId: id, ...happens.strays };
  return null;
}

/** How far to either side of straight on it is looked for, a bit at a time, radians: from where it ought to be it is still in front of them. */
const ROUND = 0.07;
const TRIES = 17;
/** And how much room there has to be at the front of it to stand in. */
const STANDS_M = 0.6;

/** That much further on for somebody who comes from the fire, and as nearly straight on as there is room. */
export function furtherOn(own: PlacedLandmark, onM: number, isFree: (x: number, z: number, roomM: number) => boolean): PlacedLandmark | null {
  const on = Math.atan2(own.z, own.x);
  const behind = Math.hypot(own.room.x - own.x, own.room.z - own.z);
  for (let i = 0; i < TRIES; i++) {
    const way = on + Math.ceil(i / 2) * ROUND * (i % 2 === 0 ? 1 : -1);
    const [x, z] = [own.x + Math.cos(way) * onM, own.z + Math.sin(way) * onM];
    const out = Math.hypot(x, z);
    const room = { x: x * (1 + behind / out), z: z * (1 + behind / out), radius: own.room.radius };
    if (isFree(x, z, STANDS_M) && isFree(room.x, room.z, room.radius)) return { ...own, x, z, rotation: Math.atan2(-z, -x), room };
  }
  return null;
}

/** Whether it is there now, and not where it ought to be. */
export const isAstray = ({ secretId }: Pick<Astray, 'secretId'>, discovery: DiscoveryState): boolean => sinceBegan(discovery, secretId) !== null;

/** Nobody is this near to either of the two places when it goes from one to the other, metres. In the thickest fog there is they would see it. */
const BESIDE_IT_M = 9;
/** And this near to where it ought to be they have come to it, and it is not there. */
const COME_TO_IT_M = 5;
/** There is a trace of something that is further off than it can be made out, and enough of it to know it by. */
const SHOWS = { trace: 0.01, known: 0.25 } as const;
/** From its foot to the middle of it, metres. */
const HALF_WAY_UP_M = 1.2;
/** How far from the middle of a picture is still in it: what is at the very edge has not been seen, and may be seen in a moment. */
const IN_THE_PICTURE = { seen: 0.92, nearly: 1.35 } as const;

const AT = new THREE.Vector3();
/** How far off the middle of the picture that is, where the edge is 1. Behind them it is nowhere near it. */
function offTheMiddle(camera: THREE.Camera, { x, y, z }: StandingLandmark): number {
  AT.set(x, y + HALF_WAY_UP_M, z).applyMatrix4(camera.matrixWorldInverse);
  if (AT.z > -0.05) return Infinity;
  AT.applyMatrix4(camera.projectionMatrix);
  return Math.max(Math.abs(AT.x), Math.abs(AT.y));
}

/** What somebody has seen of it, over one evening. */
export class LooksForIt {
  /** They have come to where it ought to be since it went. */
  private hasComeToIt = false;

  /**
   * What the rules want to know about that, added to what there is: whether it
   * would come or go in front of them, in `watched`, and whether they have it
   * before them and know that it is further on, in `inSight`.
   */
  ask(astray: Astray, discovery: DiscoveryState, { position }: Pick<PlayerState, 'position'>, camera: THREE.Camera, aPageIsUp: boolean, inSight: string[], watched: string[]): void {
    const { secretId, own, then } = astray;
    const toIt = ({ x, z }: StandingLandmark): number => Math.hypot(x - position.x, z - position.z);
    const shows = ({ x, z }: StandingLandmark): number => seenThroughIt(Math.hypot(x - camera.position.x, z - camera.position.z));
    const isNow = isAstray(astray, discovery);
    this.hasComeToIt = isNow && (this.hasComeToIt || toIt(own) < COME_TO_IT_M);
    if (this.hasComeToIt && !aPageIsUp && shows(then) > SHOWS.known && offTheMiddle(camera, then) < IN_THE_PICTURE.seen) inSight.push(secretId);
    // Before it goes, they only have to turn round to have it in front of them.
    const before = (one: StandingLandmark): boolean => toIt(one) < BESIDE_IT_M || (shows(one) > SHOWS.trace && (!isNow || offTheMiddle(camera, one) < IN_THE_PICTURE.nearly));
    // And it does not go in a fog so thin that somebody who stood where it ought to be would see it from there.
    const isPlain = !isNow && seenThroughIt(Math.hypot(then.x - own.x, then.z - own.z)) > SHOWS.known;
    if (isPlain || before(own) || before(then)) watched.push(secretId);
  }
}
