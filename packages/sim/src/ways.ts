/**
 * How to get there from here, and where to stand once there.
 *
 * Somebody who presses a thing across the clearing walks to it. They walked
 * straight at it and slid along whatever was in between, or were steered round
 * it one thing at a time, and round one thing that is enough. But a log with a
 * freezer at the end of it is a corner, and a sheepfold is a row of stones: one
 * press in twenty ended with their nose against something and their feet going.
 *
 * So the way is worked out once, when there is somewhere new to go, and it is a
 * straight line whenever a straight line will do. Otherwise the ground is gone
 * over a quarter of a metre at a time (A*), and what comes out of that is pulled
 * tight: the few places to turn, with the place itself at the end.
 */

import {
  LOCOMOTION, STEP_UP_M, bankDistance, deckHeight, footing, keptIn, tooDeep, type Goal, type Interactable, type PlayerState,
  type WalkableWorld,
} from './locomotion.js';
import { indoorsAt } from './indoors.js';
import { offLine, onLine } from './rail.js';
import { vec3, type Vec3 } from './types.js';

interface At {
  readonly x: number;
  readonly z: number;
  /** How high their feet are, for whoever is starting from there. */
  readonly y?: number;
}

/** How finely the ground is gone over, metres. A body is a little more than two of these across. */
const CELL_M = 0.25;
/** Between a shoulder and a thing, where there is that much to leave. */
const ROOM_M = 0.05;
/** Further out into the water than this is wet to the ankles. */
const WET_M = -0.3;
/** Nobody wades who could go this many times as far and not. */
const WADES = 3;
/** What squeezing past costs, likewise. */
const SQUEEZES = 2;

/** How far inside the fence they are when they turn for it, or turn for the fire. */
const MOUTH_M = 3;

/** How far apart a line is looked at for what is under it. */
const LOOK_M = 0.2;

const deckedAt = (world: WalkableWorld, x: number, z: number): boolean => (world.decks ?? []).some((deck) => deckHeight(deck, x, z) !== null);
const wetAt = (world: WalkableWorld, x: number, z: number): boolean => world.basin !== undefined && bankDistance(world.basin, x, z) < WET_M && !deckedAt(world, x, z);
/** Something there that is higher than a step from here. */
const tooHigh = (world: WalkableWorld, x: number, z: number, feet: number): boolean =>
  (world.decks ?? []).some((deck) => {
    const top = deckHeight(deck, x, z);
    return top !== null && top - feet > STEP_UP_M;
  });

/** Whether that is out past the fence, on the way out. */
const outside = (world: WalkableWorld, { x, z }: At): boolean => world.line !== undefined && Math.hypot(x, z) > world.radius - LOCOMOTION.bodyRadius && keptIn(world, x, z) === null;

/** Whether that can be walked in a straight line, no nearer to anything than they are already or are going to be. */
export function straightTo(world: WalkableWorld, from: At, to: At): boolean {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const far = Math.hypot(dx, dz);
  if (far < 1e-6) return true;
  if (outside(world, from) || outside(world, to)) {
    // The corner between the campsite and the way out of it is not in either.
    for (let i = 1; i < far; i++) if (keptIn(world, from.x + (dx * i) / far, from.z + (dz * i) / far)) return false;
  }
  for (const { x, z, radius } of world.obstacles) {
    const room = radius + LOCOMOTION.bodyRadius + ROOM_M;
    const [cx, cz] = [x - from.x, z - from.z];
    const k = Math.min(1, Math.max(0, (cx * dx + cz * dz) / (far * far)));
    const near = Math.hypot(cx - dx * k, cz - dz * k);
    if (near < room && near < Math.min(Math.hypot(cx, cz), Math.hypot(x - to.x, z - to.z)) - 0.02) return false;
  }
  if (!world.decks?.length && !world.basin) return true;
  let feet = from.y ?? footing(world, from.x, from.z);
  const minds = world.basin !== undefined && !wetAt(world, from.x, from.z) && !wetAt(world, to.x, to.z);
  const steps = Math.ceil(far / LOOK_M);
  for (let i = 1; i <= steps; i++) {
    const [x, z] = [from.x + (dx * i) / steps, from.z + (dz * i) / steps];
    if ((minds && wetAt(world, x, z)) || tooDeep(world, x, z, feet)) return false;
    if (!world.decks?.length) continue;
    if (tooHigh(world, x, z, feet)) return false;
    feet = footing(world, x, z, feet);
  }
  return true;
}

/** How far round from their own side of it somebody will go for room to stand, the nearest first. */
const ROUND_IT = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.6, -1.6, 2, -2, 2.5, -2.5, Math.PI];

/**
 * Where to stand to use a thing, rather than on top of it: on their own side of
 * it, or as near round from there as there is somewhere clear and dry.
 *
 * It was their own side of it whatever was there, and pressing the radio from
 * across the stump walked somebody into the end of the log and left them there,
 * a hand's breadth short of it.
 */
export function approachPoint(target: Interactable, from: PlayerState, standoff = 0.85, world?: WalkableWorld): Vec3 {
  const side = Math.atan2(from.position.z - target.z, from.position.x - target.x);
  const beside = (round: number): Vec3 => vec3(target.x + Math.cos(side + round) * standoff, 0, target.z + Math.sin(side + round) * standoff);
  if (world) {
    const fence = world.radius - LOCOMOTION.bodyRadius;
    for (const round of ROUND_IT) {
      const place = beside(round);
      if (Math.hypot(place.x, place.z) >= fence || wetAt(world, place.x, place.z)) continue;
      if (world.obstacles.every(({ x, z, radius }) => Math.hypot(place.x - x, place.z - z) >= radius + LOCOMOTION.bodyRadius)) return place;
    }
  }
  return beside(0);
}

/** How high off the ground a thing is, that does not say. */
const UP_M = 0.4;

/** Off to use a thing: where to stand for it, and what to be looking at by the time they are there. */
export function overTo(target: Interactable, from: PlayerState, world: WalkableWorld): Goal {
  const { x, z, reach, up = UP_M, stand } = target;
  if (stand) return { ...vec3(stand.x, 0, stand.z), at: vec3(x, stand.lookAtY, z) };
  return { ...approachPoint(target, from, Math.max(0.7, reach * 0.62), world), at: vec3(x, footing(world, x, z) + up, z) };
}

/**
 * Where somebody means who points at the ground there: over to whatever stands
 * on it, or else the place itself. What is the other side of a wall from there
 * is not what they mean, however near the wall it is.
 */
export function pointedAt(at: Vec3, from: PlayerState, world: WalkableWorld): Goal {
  const under = indoorsAt(world.indoors, at.x, at.z);
  let [nearest, off]: [Interactable | null, number] = [null, Infinity];
  for (const thing of world.interactables) {
    const far = Math.hypot(thing.x - at.x, thing.z - at.z);
    if (far < off && far < Math.max(0.9, thing.reach * 0.8) && indoorsAt(world.indoors, thing.x, thing.z) === under) [nearest, off] = [thing, far];
  }
  return nearest ? overTo(nearest, from, world) : at;
}

interface Grid {
  /** Cells to a side, and metres from the middle to the edge. */
  readonly across: number;
  readonly half: number;
  /** Between somebody standing there and whatever is nearest to them, metres. Under nothing, nobody can. */
  readonly room: Float32Array;
  readonly decked: Uint8Array;
}

/** What stands in a campsite hardly ever changes, so this is gone over once for each way that it can be. */
const grids = new WeakMap<WalkableWorld['obstacles'], Grid>();

function gridOf(world: WalkableWorld): Grid {
  const known = grids.get(world.obstacles);
  if (known) return known;
  const across = Math.ceil((world.radius * 2) / CELL_M);
  const half = (across * CELL_M) / 2;
  const room = new Float32Array(across * across).fill(1);
  const decked = new Uint8Array(across * across);
  const over = (x: number, z: number, reach: number, each: (cell: number, x: number, z: number) => void): void => {
    const first = (v: number): number => Math.max(0, Math.floor((v - reach + half) / CELL_M));
    const last = (v: number): number => Math.min(across - 1, Math.floor((v + reach + half) / CELL_M));
    for (let j = first(z); j <= last(z); j++) for (let i = first(x); i <= last(x); i++) each(j * across + i, (i + 0.5) * CELL_M - half, (j + 0.5) * CELL_M - half);
  };
  for (const { x, z, radius } of world.obstacles) {
    const body = radius + LOCOMOTION.bodyRadius;
    over(x, z, body + 1, (cell, cx, cz) => {
      room[cell] = Math.min(room[cell]!, Math.hypot(cx - x, cz - z) - body);
    });
  }
  for (const deck of world.decks ?? []) {
    over(deck.x, deck.z, Math.hypot(deck.halfLong, deck.halfWide), (cell, cx, cz) => {
      if (deckHeight(deck, cx, cz) !== null) decked[cell] = 1;
    });
  }
  if (world.basin?.deepensM !== undefined) over(0, 0, world.radius, (cell, cx, cz) => void (tooDeep(world, cx, cz) && (room[cell] = -Infinity)));
  const made = { across, half, room, decked };
  grids.set(world.obstacles, made);
  return made;
}

/** The nearest first. */
class Nearest {
  private readonly cells: number[] = [];
  private readonly costs: number[] = [];
  get size(): number {
    return this.cells.length;
  }
  push(cell: number, cost: number): void {
    const { cells, costs } = this;
    let i = cells.length;
    cells.push(cell);
    costs.push(cost);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (costs[up]! <= cost) break;
      [cells[i], costs[i]] = [cells[up]!, costs[up]!];
      i = up;
    }
    [cells[i], costs[i]] = [cell, cost];
  }
  pop(): number {
    const { cells, costs } = this;
    const first = cells[0]!;
    const [cell, cost] = [cells.pop()!, costs.pop()!];
    const many = cells.length;
    if (many === 0) return first;
    let i = 0;
    for (;;) {
      let down = i * 2 + 1;
      if (down >= many) break;
      if (down + 1 < many && costs[down + 1]! < costs[down]!) down++;
      if (costs[down]! >= cost) break;
      [cells[i], costs[i]] = [cells[down]!, costs[down]!];
      i = down;
    }
    [cells[i], costs[i]] = [cell, cost];
    return first;
  }
}

const NEXT_TO = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** That, or as far that way as they can go for the water. */
function asFarAs(world: WalkableWorld, from: At, to: At): { x: number; z: number } {
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  for (let short = 0; short < far; short += CELL_M) {
    const [x, z] = [to.x + ((from.x - to.x) * short) / far, to.z + ((from.z - to.z) * short) / far];
    if (!tooDeep(world, x, z)) return { x, z };
  }
  return { x: to.x, z: to.z };
}

/** From one to the other, the places to turn and then the place itself. As near to it as there is, for somewhere nobody can stand. */
export function wayTo(world: WalkableWorld, from: At, goal: At): { x: number; z: number }[] {
  const to = asFarAs(world, from, goal);
  const there = { x: to.x, z: to.z };
  if (straightTo(world, from, to)) return [there];
  if (outside(world, from) !== outside(world, to)) {
    // By way of where the line goes out through the fence, which is a little way in along it.
    const far = onLine(world.line!, ...((outside(world, from) ? [from.x, from.z] : [to.x, to.z]) as [number, number])).along;
    const mouth = offLine(world.line!, Math.sign(far) * (Math.sqrt(Math.max(0, world.radius ** 2 - world.line!.offsetM ** 2)) - MOUTH_M), 0);
    return outside(world, from) ? [mouth, ...wayTo(world, mouth, to)] : [...wayTo(world, from, mouth), there];
  }
  const { across, half, room, decked } = gridOf(world);
  const at = (cell: number): { x: number; z: number } => ({ x: ((cell % across) + 0.5) * CELL_M - half, z: (Math.floor(cell / across) + 0.5) * CELL_M - half });
  const fence = world.radius - LOCOMOTION.bodyRadius;
  const stands = (cell: number): boolean => {
    if (room[cell]! < -0.01) return false;
    const { x, z } = at(cell);
    return Math.hypot(x, z) < fence;
  };
  /** The cells within so many of a place. */
  const round = (place: At, cells: number): number[] => {
    const [i, j] = [Math.floor((place.x + half) / CELL_M), Math.floor((place.z + half) / CELL_M)];
    const found: number[] = [];
    for (let b = Math.max(0, j - cells); b <= Math.min(across - 1, j + cells); b++) for (let a = Math.max(0, i - cells); a <= Math.min(across - 1, i + cells); a++) found.push(b * across + a);
    return found;
  };
  const offTo = (cell: number): number => {
    const { x, z } = at(cell);
    return Math.hypot(x - to.x, z - to.z);
  };

  // As near to it as anybody can stand, which for the middle of a rock is beside the rock.
  let nearest = Infinity;
  for (let cells = 1; cells <= 12 && nearest === Infinity; cells *= 2) for (const cell of round(to, cells)) if (stands(cell)) nearest = Math.min(nearest, offTo(cell));
  const near = nearest + CELL_M * 0.75;

  const cost = new Float32Array(across * across).fill(Infinity);
  const came = new Int32Array(across * across).fill(-1);
  /** How high their feet were there, where that was not the ground. */
  const feet = new Map<number, number>();
  const open = new Nearest();
  const begin = round(from, 2).filter(stands);
  const clear = begin.filter((cell) => straightTo(world, from, at(cell)));
  const standing = from.y ?? footing(world, from.x, from.z);
  for (const cell of clear.length > 0 ? clear : begin) {
    const { x, z } = at(cell);
    if (decked[cell]) feet.set(cell, footing(world, x, z, standing));
    cost[cell] = Math.hypot(x - from.x, z - from.z);
    open.push(cell, cost[cell]! + offTo(cell));
  }

  const done = new Uint8Array(across * across);
  let best = -1;
  let bestOff = Infinity;
  while (open.size > 0) {
    const cell = open.pop();
    if (done[cell]) continue;
    done[cell] = 1;
    const off = offTo(cell);
    if (off < bestOff) [best, bestOff] = [cell, off];
    if (off <= near) break;
    const [i, j] = [cell % across, Math.floor(cell / across)];
    for (const [di, dj] of NEXT_TO) {
      const [a, b] = [i + di, j + dj];
      if (a < 0 || b < 0 || a >= across || b >= across) continue;
      const next = b * across + a;
      if (done[next] || !stands(next)) continue;
      const { x, z } = at(next);
      let high = 0;
      if (decked[next]) {
        const here = at(cell);
        const now = feet.get(cell) ?? footing(world, here.x, here.z);
        if (tooHigh(world, x, z, now)) continue;
        high = footing(world, x, z, now);
      }
      const dear = 1 + (room[next]! < ROOM_M ? SQUEEZES : 0) + (wetAt(world, x, z) ? WADES : 0);
      const all = cost[cell]! + CELL_M * (di !== 0 && dj !== 0 ? Math.SQRT2 : 1) * dear;
      if (all >= cost[next]!) continue;
      cost[next] = all;
      came[next] = cell;
      if (decked[next]) feet.set(next, high);
      open.push(next, all + offTo(next));
    }
  }
  if (best < 0) return [there];

  const path: { x: number; z: number; y?: number }[] = [];
  for (let cell = best; cell >= 0; cell = came[cell]!) path.push({ ...at(cell), ...(feet.has(cell) ? { y: feet.get(cell)! } : {}) });
  path.reverse();
  // Pulled tight: on to the last of them that can be seen from here, and again from there.
  const turns: { x: number; z: number }[] = [];
  let here: At = from;
  for (let i = 0; i < path.length; ) {
    if (straightTo(world, here, there)) break;
    let far = i;
    while (far + 1 < path.length && straightTo(world, here, path[far + 1]!)) far++;
    here = path[far]!;
    turns.push({ x: here.x, z: here.z });
    i = far + 1;
  }
  turns.push(there);
  return turns;
}
