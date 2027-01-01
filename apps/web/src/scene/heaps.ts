/**
 * Where the firewood at a campsite is, and every piece of it.
 *
 * Each campsite's file says where each of its woods is kept: stacked behind
 * the hut, in a can on the boards, down off one of the trees. What is kept by
 * something is where that says that it is (`Made.wood`). What came down off a
 * tree is under one of that kind. And whatever nobody has said anything about
 * lies where there is room, which is where all of it used to.
 */

import * as THREE from 'three';
import { Rng, WATER_Y, deckHeight, hashString, type FuelGrade, type FuelPatch } from '@somemore/sim';
import { KIT_SPECIES, trunkOf } from '../render/floraSpecies.js';
import type { KeptWood, WoodPlace } from '../render/landmarkMaker.js';
import { inRows, type Laid, type Lay } from '../render/laid.js';
import { AT_CAMP, WOODS } from '../render/woods.js';
import { landmarksInTheWay, landmarksUnderfoot, type StandingLandmark } from './landmarks.js';
import { TRAIL_BEARING, type WoodTree } from './wood.js';

/** Where there is some of one sort of one wood: the middle of it, and how high that is, metres. */
export interface FuelPlace {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly up: number;
  /** Which of the places it might have been in, if whatever keeps it has more than one. */
  readonly which?: number;
  /** Where it is kept, if something keeps it: within a stride of the middle of it, and the same however much of it there is this evening. */
  readonly kept?: { readonly x: number; readonly z: number };
}

/** What it lies on, and what there is for it to be kept by. */
export interface FuelSite {
  readonly environmentId: string;
  readonly seed: number;
  readonly standing: readonly StandingLandmark[];
  readonly ground: (x: number, z: number) => number;
}

/** Every piece that there was of it, in the world, in the order that they were put there; whether that is under a roof, and has a cord round it. */
export interface Heap {
  readonly pieces: readonly THREE.Matrix4[];
  readonly roofed: boolean;
  readonly corded: boolean;
}

type Lot = Pick<FuelPatch, 'id' | 'woodId' | 'grade' | 'stock'>;

/** Which of the named things has it, if one does, and everywhere that it might have it. */
function keeperOf(id: string, standing: readonly StandingLandmark[]): { readonly kept: KeptWood; readonly places: readonly WoodPlace[] } | null {
  for (const { x, y, z, rotation, made } of standing) {
    const kept = made.woods.get(id);
    if (!kept) continue;
    const front = new THREE.Matrix4().makeRotationY(Math.PI / 2 - rotation).setPosition(x, y, z);
    return { kept, places: kept.places.map((place) => ({ ...place, lies: front.clone().multiply(place.lies) })) };
  }
  return null;
}

const ONE = new THREE.Vector3(1, 1, 1);

/** One that has been put down, as what moves it there. */
const putThere = ({ at, yaw, tilt, roll }: Laid): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(roll, yaw, tilt, 'YZX')), ONE);

/** The pile by the fire, with the ends of it that way, on ground that somebody has made level. */
export function pileAtCamp(): THREE.Matrix4[] {
  const frame = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(1.7, 0, -0.9);
  return inRows()(12, AT_CAMP, { ground: () => 0, rng: new Rng(0) }).map((one) => putThere(one).premultiply(frame));
}

/** All of one lot: where whatever keeps it says, or about that place. */
export function heapOf(lot: Lot, place: Pick<FuelPlace, 'x' | 'z' | 'which'>, { environmentId, seed, standing, ground }: FuelSite): Heap {
  const sort = WOODS[environmentId]?.[lot.woodId]?.[lot.grade];
  if (!sort) return { pieces: [], roofed: false, corded: false };
  const keeper = keeperOf(lot.id, standing);
  const { lies, ...under } = keeper ? overTheFloor(keeper.places[place.which ?? 0]!, ground) : facingTheFire(place, ground);
  const lay: Lay = keeper?.kept.lay ?? sort.lies;
  const laid = lay(lot.stock, sort, { ...under, rng: new Rng(hashString(`${seed}:${lot.id}`)) });
  return { pieces: laid.map((one) => putThere(one).premultiply(lies)), roofed: keeper?.kept.roofed ?? false, corded: keeper?.kept.corded ?? false };
}

/** Where something keeps it, which was there before the needles came down: and the wood is on those. */
function overTheFloor({ lies, ground: under, solid }: WoodPlace, ground: FuelSite['ground']): WoodPlace {
  const at = new THREE.Vector3();
  return {
    lies,
    solid,
    ground: (lx, lz) => {
      at.set(lx, 0, lz).applyMatrix4(lies);
      return Math.max(under(lx, lz), ground(at.x, at.z) - at.y);
    },
  };
}

/** Out on the ground with its front to the fire, which is where whoever comes for it has come from. */
function facingTheFire({ x, z }: Pick<FuelPlace, 'x' | 'z'>, ground: FuelSite['ground']): Omit<WoodPlace, 'solid'> {
  const y = ground(x, z);
  const lies = new THREE.Matrix4().makeRotationY(Math.atan2(-x, -z)).setPosition(x, y, z);
  const at = new THREE.Vector3();
  return {
    lies,
    ground: (lx, lz) => {
      at.set(lx, 0, lz).applyMatrix4(lies);
      return ground(at.x, at.z) - y;
    },
  };
}

/** Where the middle of it is. */
function middleOf(id: string, { pieces }: Heap, ground: FuelSite['ground']): Omit<FuelPlace, 'which'> | null {
  if (pieces.length === 0) return null;
  const middle = new THREE.Vector3();
  for (const piece of pieces) middle.add(new THREE.Vector3().setFromMatrixPosition(piece));
  const { x, y, z } = middle.divideScalar(pieces.length);
  return { id, x, z, up: Math.max(0.05, y - ground(x, z)) };
}

/** Somewhere that something else is, and how much room that wants, metres. */
interface Taken {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** How far it is from the middle of one lot to the middle of the next, if nobody has stacked them side by side; how much room a lot wants; and where whoever comes for it stands, and has come from. */
const APART_M = 1.3;
const LOT_M: Readonly<Record<FuelGrade, number>> = { log: 0.7, kindling: 0.45, tinder: 0.4 };
const IN_FRONT_M = [1.05, 1.8];
/** What there is most of is put down first. */
const FIRST: readonly FuelGrade[] = ['log', 'kindling', 'tinder'];

/**
 * Everything that is where it is before there is a wood: what is kept by
 * something, and what nobody has said anything about. What might be in several
 * places is in the first of them that is not in the water or on the way in,
 * that has nothing else in it, and that somebody can stand in front of.
 */
export function placedBefore(patches: readonly FuelPatch[], site: FuelSite, { taken, radius }: { readonly taken: readonly Taken[]; readonly radius: number }): FuelPlace[] {
  const { standing, ground } = site;
  const [solid, decks] = [landmarksInTheWay(standing), landmarksUnderfoot(standing)];
  const placed: FuelPlace[] = [];
  const [tc, ts] = [Math.cos(TRAIL_BEARING), Math.sin(TRAIL_BEARING)];
  /** How high the top of anything there is over the ground. */
  const raised = (x: number, z: number): number => Math.max(0, ...decks.map((deck) => (deckHeight(deck, x, z) ?? -Infinity) - ground(x, z)));
  /** Nothing stays on the side of a bank. */
  const isSteep = (x: number, z: number): boolean => [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]].some(([dx, dz]) => Math.abs(ground(x + dx!, z + dz!) - ground(x, z)) > 0.2);
  const clear = (x: number, z: number, room: number): boolean => solid.every((stop) => Math.hypot(stop.x - x, stop.z - z) > stop.radius + room);
  const isFree = ({ lies: { elements: e } }: WoodPlace, room: number): boolean => {
    const [x, z] = [e[12]!, e[14]!];
    if (Math.hypot(x, z) > radius - 1.2 || ground(x, z) < WATER_Y + 0.04) return false;
    if (x * tc + z * ts > 0 && Math.abs(z * tc - x * ts) < 1.3) return false;
    if (!clear(x, z, LOT_M.kindling) || raised(x, z) > 0.02 || isSteep(x, z)) return false;
    for (const out of IN_FRONT_M) {
      const [fx, fz] = [x + e[8]! * out, z + e[10]! * out];
      if (!clear(fx, fz, 0.3) || raised(fx, fz) > 0.45) return false;
    }
    // By where the others are kept, and not by the middle of what there is of them tonight, or a stick more of one would put the next somewhere else.
    return taken.every((thing) => Math.hypot(thing.x - x, thing.z - z) > thing.radius + room) && placed.every(({ kept, ...other }) => Math.hypot((kept ?? other).x - x, (kept ?? other).z - z) > APART_M);
  };
  for (const patch of [...patches].sort((a, b) => FIRST.indexOf(a.grade) - FIRST.indexOf(b.grade))) {
    const keeper = keeperOf(patch.id, standing);
    if (!keeper) {
      if (!isUnderATree(patch)) placed.push({ id: patch.id, x: patch.x, z: patch.z, up: 0.1 });
      continue;
    }
    const which = keeper.places.length > 1 ? Math.max(0, keeper.places.findIndex((place) => isFree(place, LOT_M[patch.grade]))) : 0;
    const middle = middleOf(patch.id, heapOf(patch, { x: patch.x, z: patch.z, which }, site), ground);
    const { elements: e } = keeper.places[which]!.lies;
    if (middle) placed.push({ ...middle, ...(which > 0 ? { which } : {}), kept: { x: e[12]!, z: e[14]! } });
  }
  return placed;
}

/** Whether it is kept by something that only the wood has: a kind of tree, or a tree with a name. */
const isUnderATree = ({ by }: FuelPatch): boolean => by !== undefined;

/** How far off the trunk the middle of it is, and how much room there is to be for it, metres. */
const OFF_THE_TRUNK_M: Readonly<Record<FuelGrade, number>> = { log: 1.3, kindling: 0.85, tinder: 0.65 };
const ROOM_M = 0.5;
/** Round from the side of the tree that the fire is on, radians: not in front of it, and not behind it where nobody would look. */
const ROUND_IT = [0.85, -0.85, 1.25, -1.25, 0.5, -0.5, 1.7, -1.7, 2.2, -2.2];

/** What came down off a tree, under one of that kind: the nearest to where it would have lain that there is room beside. */
export function placedUnderTrees(
  patches: readonly FuelPatch[],
  { trees, radius, free }: { readonly trees: readonly WoodTree[]; readonly radius: number; readonly free: (x: number, z: number, room: number) => boolean },
  placed: readonly FuelPlace[],
): FuelPlace[] {
  const found: FuelPlace[] = [];
  const trunks = trees.map((tree) => ({ x: tree.x, z: tree.z, radius: trunkOf(tree) }));
  for (const patch of patches) {
    if (placed.some(({ id }) => id === patch.id)) continue;
    found.push({ id: patch.id, ...(besideOne(patch) ?? { x: patch.x, z: patch.z }), up: 0.1 });
  }
  return found;

  function besideOne({ by, grade, x, z }: FuelPatch): { x: number; z: number } | null {
    const wanted = trees
      .filter((tree) => tree.landmarkId === by || tree.species === KIT_SPECIES[by ?? ''])
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (const tree of wanted) {
      const [fire, out] = [Math.atan2(-tree.z, -tree.x), trunkOf(tree) + OFF_THE_TRUNK_M[grade]];
      for (const round of ROUND_IT) {
        const at = { x: tree.x + Math.cos(fire + round) * out, z: tree.z + Math.sin(fire + round) * out };
        const off = Math.hypot(at.x, at.z);
        if (off < 3 || off > radius - 1.2 || !free(at.x, at.z, ROOM_M)) continue;
        if (trunks.some((trunk) => Math.hypot(trunk.x - at.x, trunk.z - at.z) < trunk.radius + ROOM_M)) continue;
        if (found.some((other) => Math.hypot(other.x - at.x, other.z - at.z) < APART_M)) continue;
        return at;
      }
    }
    return null;
  }
}
