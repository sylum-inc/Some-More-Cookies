/**
 * Getting down to a rock pool: where the body goes, where the head goes, what
 * in the pool is behind a place on the glass, and what is said about any of it.
 */

import { LOCOMOTION, SHELF, bedAt, vec3, type PlayerState, type RitualState, type RockPool, type TidepoolEvent, type Vec3 } from '@somemore/sim';
import { seen, type Said } from './said.js';

/** What one of them is called among the things there are to reach for. */
export const poolId = (pool: number): string => `pool:${pool}`;

/** Which of them that is the name of, if it is one of them. */
export function poolNamed(ritual: Pick<RitualState, 'tidepools'>, id: string | null): number | null {
  if (!id?.startsWith('pool:')) return null;
  const pool = Number(id.slice(5));
  return ritual.tidepools?.pools[pool] ? pool : null;
}

/** This far from the middle of it, on whichever side of it they came to. */
function beside(player: PlayerState, pool: RockPool, off: number): { x: number; z: number } {
  const [dx, dz] = [player.position.x - pool.x, player.position.z - pool.z];
  const far = Math.hypot(dx, dz) || 1;
  return { x: pool.x + (dx / far) * off, z: pool.z + (dz / far) * off };
}

/** Where they get down: as near the edge of it as a body goes. */
export const besidePool = (player: PlayerState, pool: RockPool): { x: number; z: number } => beside(player, pool, pool.radiusM + LOCOMOTION.bodyRadius + 0.02);

/** And where their head is once they have, which is out over the edge. */
export function headOver(player: PlayerState, pool: RockPool): Vec3 {
  const { x, z } = beside(player, pool, pool.radiusM + 0.2);
  return vec3(x, SHELF.topM + 0.62, z);
}

/** How far down beside it they are, 0 to 1: nobody leans over a thing from across the rock. */
export function downAt(player: PlayerState, pool: RockPool): number {
  const far = Math.hypot(player.position.x - pool.x, player.position.z - pool.z) - pool.radiusM;
  return Math.min(1, Math.max(0, (1.05 - far) / 0.4));
}

/** Further than this from the edge of it, and they have gone. */
export const LEFT_IT_M = 1;

/** What lives there stands about this far off the bottom. */
const STANDS_UP_M = 0.025;

/**
 * What somebody is looking at in it, through the water, along this line.
 *
 * Not where the line goes in. Seen at this angle a thing on the bottom is a
 * hand's breadth further on than the water over it, so a finger that went to
 * the place on the water that was pressed came down beside everything.
 */
export function seenInPool(pool: RockPool, from: Vec3, along: Vec3): Vec3 | null {
  if (along.y > -0.05) return null;
  const at = vec3(0, 0, 0);
  const to = (metres: number): number => {
    at.x = from.x + along.x * metres;
    at.y = from.y + along.y * metres;
    at.z = from.z + along.z * metres;
    return at.y - bedAt(Math.hypot(at.x - pool.x, at.z - pool.z) / pool.radiusM) - STANDS_UP_M;
  };
  const wet = (SHELF.waterM - from.y) / along.y;
  if (wet < 0) return null;
  const step = 0.012;
  let metres = wet;
  let over = to(metres);
  while (over > 0) over = to((metres += Math.max(step, over * 0.5)));
  // And back up out of whatever that last step went into.
  for (let half = step / 2; metres > wet && half > 1e-3; half /= 2) metres += to(metres) > 0 ? half : -half;
  to(metres);
  return at;
}

/**
 * The nearest place in it to there, or the middle of it for somebody who is
 * looking at nothing. For a key or a button, which nobody has aimed.
 */
export function nearestIn({ x, z, radiusM }: RockPool, to: { readonly x: number; readonly z: number } | null): { x: number; z: number } {
  if (!to) return { x, z };
  const [dx, dz] = [to.x - x, to.z - z];
  const k = Math.min(1, (radiusM * 0.93) / Math.max(1e-6, Math.hypot(dx, dz)));
  return { x: x + dx * k, z: z + dz * k };
}

/** The first time, any other time, and how many seconds before there is one. */
interface Words {
  readonly first: string;
  readonly again?: string;
  readonly gapS: number;
  readonly seen?: true;
}
const ONCE = Infinity;
const SAID = {
  lifted: { first: 'it was very cold in there', gapS: ONCE },
  light: { first: 'the light goes over them, and one after another they shut', again: 'they shut', gapS: 12, seen: true },
  finger: { first: 'it shuts on the end of your finger, and holds on', again: 'it holds on', gapS: 9 },
  darted: { first: 'something the colour of the rock crosses to the other side', gapS: 25, seen: true },
  'was met': { first: 'a hermit crab, wearing a bottle cap', gapS: ONCE },
  'went in': { first: 'it goes in, and pulls the bottle cap down after it', gapS: 6, seen: true },
  'came out': { first: 'two eyes, and then the rest of it', gapS: 6, seen: true },
} as const satisfies Record<string, Words>;

/** As far off as anybody can see that a thing that size has shut. */
const SEEN_FROM_M = 4;

/** What to say about something that has happened in one, if it is worth saying. `said` is when each thing last was. */
export function saidOfPool(event: TidepoolEvent, ritual: RitualState, said: Map<string, number>): Said | null {
  const { kind } = event;
  const what = kind === 'shut' ? event.by : kind === 'crab' ? event.did : kind;
  if (!(what in SAID)) return null;
  if (what === 'light') {
    const { x, z } = ritual.tidepools!.pools[(event as { pool: number }).pool]!;
    const { position } = ritual.presence;
    if (Math.hypot(x - position.x, z - position.z) > SEEN_FROM_M) return null;
  }
  const { first, again = first, gapS, seen: there }: Words = SAID[what as keyof typeof SAID];
  const last = said.get(what);
  if (last !== undefined && event.at - last < gapS) return null;
  said.set(what, event.at);
  const words = last === undefined ? first : again;
  return there ? seen(words) : words;
}
