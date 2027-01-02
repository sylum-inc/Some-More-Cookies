/**
 * Where there is a roof over somebody: a hut beside a railway, or a tree that
 * has burned out at the bottom.
 *
 * No rain falls in there and no leaves blow through it, it sounds like what it
 * is, and nothing in it can be got at from the other side of its wall.
 */

/** Somewhere square with a roof on it, in the campsite's terms, metres. */
export interface Indoors {
  /** The middle of its floor, and which way is across it, radians. */
  readonly x: number;
  readonly z: number;
  readonly bearing: number;
  readonly halfWide: number;
  readonly halfDeep: number;
  /** How high up the top of it is. */
  readonly top: number;
  /** What it is, which is what it sounds like: four brick walls with an iron roof on, or the inside of a tree. */
  readonly of: 'hut' | 'tree';
}

/** Which of them that is in, if it is in any. Anything over the top of one is outside. */
export function indoorsAt(rooms: readonly Indoors[] | undefined, x: number, z: number, y = -Infinity): Indoors | null {
  for (const room of rooms ?? []) {
    if (y > room.top) continue;
    const [dx, dz] = [x - room.x, z - room.z];
    const [cos, sin] = [Math.cos(room.bearing), Math.sin(room.bearing)];
    if (Math.abs(dx * cos + dz * sin) < room.halfWide && Math.abs(dz * cos - dx * sin) < room.halfDeep) return room;
  }
  return null;
}
