/**
 * The campsite as somewhere to walk: what is in the way and what you can reach.
 *
 * Built from the same `LAYOUT` the scene draws from and the same planted wood,
 * so what you bump into and what you can put a hand on are derived from where
 * things actually are rather than maintained separately. A function rather
 * than a hook, so that "can you still get to everything" is a question a test
 * can ask.
 */

import { getEnvironment } from '@somemore/content';
import {
  SHEET,
  TUB,
  WALL,
  bankDistance,
  basinFor,
  besideWall,
  createWorld,
  curioAt,
  hashString,
  inSpate,
  mixSeeds,
  outOfFrame,
  terrainHeight,
  type DiscoveryState,
  type Interactable,
  type MothSheetState,
  type Obstacle,
  type PlacedLandmark,
  type RitualState,
  type WalkableWorld,
} from '@somemore/sim';
import { campsiteRadiusM } from '../state/worldContent.js';
import { furtherOn, isAstray, whatStrays, type Astray } from './astray.js';
import { otherSetOn, otherToReach, toReach, type OtherSet } from './radios.js';
import { layTrunks, trunksInTheWay, type Trunk } from './fallen.js';
import { landmarksCover, landmarksInTheWay, landmarksIndoors, landmarksKeepClear, landmarksUnderfoot, standLandmarks, type StandingLandmark } from './landmarks.js';
import { findsOn, type PlacedFind } from './finds.js';
import { ON_TREES, findsInTheWood, roomBeforeTrees } from './findsInTheWood.js';
import { placedBefore, placedUnderTrees, type FuelPlace } from './heaps.js';
import { BAG_AT, LAYOUT, benchToWorld, campFurniture, hashSeed } from './layout.js';
import { foldAt, troddenBeside } from './listening.js';
import { CHAIR, WAY_OUT, walkedAt } from './line.js';
import { FOLDED_AT, sheetId } from './mothsheet.js';
import { poolId } from './pools.js';
import { BESIDE_IT_M, frontOfTub, tubId } from './soak.js';
import { bareRockBefore } from './shadowplay.js';
import { layStones, rockOf, stonesInTheWay, type Stone } from './stones.js';
import { TRAIL_BEARING, namedTrunks, plantWood, type Wood } from './wood.js';

/** As far as anybody leans, or looks down at anything from, metres. What is any further off than that is across the water. */
const NEAR_ENOUGH_M = 3;
/** How far off most of them are to be had from, metres. */
const HAD_FROM_M = 1.5;

export interface Campground {
  readonly world: WalkableWorld;
  /** The trees, or null somewhere the catalogue does not know. */
  readonly wood: Wood | null;
  /** The trees that are down, and the rocks. */
  readonly fallen: readonly Trunk[];
  readonly stones: readonly Stone[];
  /** The named things, and what they are in the way of. Only the plan of them: there is nothing here to draw. */
  readonly standing: readonly StandingLandmark[];
  /** What there is to find on them tonight, and how it is looked at. */
  readonly finds: readonly PlacedFind[];
  /** Where each lot of firewood is. */
  readonly fuel: readonly FuelPlace[];
  /** Everything standing or reachable here, and the room each needs. */
  readonly keepOut: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  /** The one of them that is further on in a fog, where there is one. */
  readonly astray: Astray | null;
  /** And the radio that somebody left on. */
  readonly otherSet: OtherSet | null;
}

/**
 * What there is to reach for where there is some wood, which the same list of
 * places has drawn there: and how wet what you pick up is goes by what it is.
 */
function woodAt({ id, x, z, up }: FuelPlace, label: string): Interactable {
  return { id, x, z, reach: 1.3, arc: 1.4, up, label };
}

/** What there is to reach for where a thing to find is. */
function lookedAt({ id, label, at, eye, stand, rungs, reach = HAD_FROM_M }: PlacedFind): Interactable {
  // Something a long way off is got to by going to where it can be seen from.
  const away = Math.hypot(at.x - stand.x, at.z - stand.z);
  const near = Math.min(1, NEAR_ENOUGH_M / away);
  return {
    id: `look:${id}`,
    x: stand.x + (at.x - stand.x) * near,
    z: stand.z + (at.z - stand.z) * near,
    // And from a step further off than it is got down to, if that is more.
    reach: Math.max(reach, away * near + 0.5),
    arc: 1.3,
    stand: { ...stand, lookAtY: eye.y + (at.y - eye.y) * near },
    ...(rungs ? { climbs: true as const } : {}),
    label,
  };
}

export function buildCampground(
  environmentId: string,
  campsiteSeed: string,
  ritual: Pick<RitualState, 'gathering' | 'landmarks' | 'curios' | 'water' | 'tidepools' | 'soak' | 'mothSheet' | 'shadowPlay' | 'listening' | 'rail' | 'leftHere' | 'options' | 'discovery' | 'radio' | 'otherSet'>,
): Campground {
  const environment = getEnvironment(environmentId);
  const seed = hashSeed(campsiteSeed);
  const radius = campsiteRadiusM(environment);
  // Where the water is, if this campsite has any. Everything at the water —
  // the shore you walk to, the stones you reach down for, the rod leaning on
  // the bank — hangs off this one point, and it is the simulation's own, which
  // is what the water is drawn from. Worked out again here, it was somewhere
  // else at a shared fire, whose seed is a number on one side and that number
  // written down on the other.
  const { spec, shore } = ritual.water ?? {};
  const basin = spec && shore ? basinFor(spec, shore) : null;
  // And a creek at its fullest. What grows here, and what lies about, is where
  // it is every evening, and goes by nothing that is only so tonight: how wide
  // the creek is, how much firewood there is, what has been found already. By
  // those, half the wood was somewhere else each time that they came back.
  const spate = basin && inSpate(basin);
  const shoreX = shore ? Math.cos(shore.bearing) * (shore.distanceM - 0.7) : 0;
  const shoreZ = shore ? Math.sin(shore.bearing) * (shore.distanceM - 0.7) : 0;

  const bag = benchToWorld(BAG_AT);
  const fold = foldAt(ritual);

  const ground = (x: number, z: number): number => terrainHeight(x, z, seed, 0.7, basin ?? undefined);
  // What was built here, or fell here with a name, was here before the wood was.
  const plan = (landmarks: readonly PlacedLandmark[]): StandingLandmark[] => standLandmarks({ environmentId, seed, radius, basin: basin ?? undefined, ground, landmarks, leftHere: ritual.leftHere, planOnly: true });
  const standing = plan(ritual.landmarks);
  const finds = findsOn(standing, ritual.curios);
  /** And everything there ever is to find on them. */
  const ever = findsOn(standing, standing.flatMap(({ made }) => made.finds.map(({ id }) => ({ secretId: id, label: '' }))));
  const { patches } = ritual.gathering;
  // Everything at the water only exists where there is water.
  const atTheWater: readonly Interactable[] = shore && spec
    ? [
        { id: 'water-edge', x: shoreX, z: shoreZ, reach: 1.9, up: 0 },
        ...(spec.skippable
          ? [
              {
                id: 'stones',
                x: shoreX - Math.sin(shore.bearing) * 0.6,
                z: shoreZ + Math.cos(shore.bearing) * 0.6,
                reach: 1.2,
                up: 0,
              },
            ]
          : []),
        ...(spec.fishable
          ? [
              {
                id: 'rod',
                x: shoreX + Math.sin(shore.bearing) * 0.7,
                z: shoreZ - Math.cos(shore.bearing) * 0.7,
                reach: 1.2,
                up: 0.7,
              },
            ]
          : []),
      ]
    : [];
  const kits = (environment?.scene.vegetation ?? []).map((kit) => ({ kitId: kit.kitId, density: kit.density, minHeight: kit.heightRange.min, maxHeight: kit.heightRange.max }));
  // What there is to do there, and what there is to find, has the place to itself. So have the trees with names, one of which is seven metres through.
  const taken = [
    ...namedTrunks({ seed, kits, landmarks: ritual.landmarks, ...(basin ? { basin } : {}) }),
    ...atTheWater.map(({ x, z }) => ({ x, z, radius: 0.6 })),
    ...ever.flatMap(({ at, stand }) => [{ x: at.x, z: at.z, radius: 0.4 }, { ...stand, radius: 0.5 }]),
    ...(ritual.tidepools?.pools ?? []).map(({ x, z, radiusM }) => ({ x, z, radius: radiusM + 0.4 })),
  ];
  const fuel = placedBefore(patches, { environmentId, seed, standing, ground }, { taken, radius });
  const named = new Map(patches.map(({ id, label }) => [id, label]));
  const toGather = (places: readonly FuelPlace[]): Interactable[] => places.map((place) => woodAt(place, named.get(place.id)!));

  const interactables: Interactable[] = [
    /*
     * The way out, which is the way you came in.
     *
     * §5.4 says every player must eventually be able to discover every
     * core environment and that region never locks content; the device
     * was pinned to one of twelve for the life of a localStorage entry.
     * It needed a diegetic exit, and the spec forbids the obvious ones —
     * no menus, no maps, no level select, no quest markers. Cedar
     * Switchback's own manifest is explicit that the trail sign carries
     * "distances in miles to places you will not be going. The game never
     * shows those places."
     *
     * So you leave the way you arrived: up the trail, at the edge of the
     * clearing, on the bearing the arrival walk brought you down. It sits
     * at the fence rather than at a fixed distance, so it moves outward
     * with the campsite's authored radius instead of standing in the
     * middle of a larger world.
     */
    {
      id: 'trailhead',
      x: Math.cos(TRAIL_BEARING) * (radius - 1.4),
      z: Math.sin(TRAIL_BEARING) * (radius - 1.4),
      reach: 1.6,
      arc: 1.5,
      up: 1.5,
      label: 'the trail out',
    },
    { id: 'fire', x: 0, z: 0, reach: 1.45, up: 0.1 },
    // An arc, so "Take a log" is offered only while facing the pile: it
    // was offered with the pile behind you and out of the frame.
    { id: 'woodpile', x: 1.7, z: -0.9, reach: 1.15, arc: 1.4 },
    { id: 'machine', x: LAYOUT.machine[0], z: LAYOUT.machine[2], reach: 1.5, up: 0.95 },
    { id: 'marshmallows', x: bag[0], z: bag[2], reach: 1.1 },
    { id: 'plate', x: LAYOUT.assemblyTable[0], z: LAYOUT.assemblyTable[2], reach: 1.1 },
    { id: 'log-seat', x: -1.5, z: 0.9, reach: 1.0 },
    { id: 'radio', x: LAYOUT.radio[0], z: LAYOUT.radio[2], reach: 0.95 },
    // The torch lives on the log with the radio. You pick it up by
    // reaching for it, the same as everything else here.
    // A little more reach than the radio: the torch lies low on the log,
    // and at 0.9 m you are standing over it and looking past it.
    { id: 'torch', x: LAYOUT.torch[0], z: LAYOUT.torch[2], reach: 1.35 },
    ...atTheWater,
    // The places where there is wood, but for what has come down off a tree that is not planted yet.
    ...toGather(fuel),
    /*
     * And the named things that make this campsite this campsite.
     *
     * Reachable for the same reason the firewood is: the catalogue wrote a
     * sentence about each of them, and a sentence nobody can get to is not
     * content, it is a comment.
     */
    ...ritual.landmarks.map((landmark) => ({
      id: landmark.id,
      x: landmark.x,
      z: landmark.z,
      reach: landmark.kind === 'natural' ? 2 : 1.5,
      label: landmark.label,
      // Low enough that one on the ground is in the picture as well as a sign is.
      up: standing.find(({ id }) => id === landmark.id)?.made.lookedUpAt ?? 1,
      // One that is got into is got into over the side of it, from right beside it.
      ...(landmark.id === tubId(ritual) ? { ...frontOfTub(ritual.soak!), reach: BESIDE_IT_M, up: TUB.fullM } : {}),
    })),
    // The one with a wall to listen to can be come upon from the side as well.
    ...(fold ? [{ id: fold.id, ...besideWall(fold, WALL.long / 2, 0), reach: 1.9, label: fold.label, up: 0.8 }] : []),
    /*
     * And the small things you only find by looking at them.
     *
     * Prefixed, because a curio's id is its *secret's* id and the id space
     * has to stay disjoint from the landmarks, the fuel patches and the
     * fixed names above. An arc, because a thing this size is not
     * something you notice with your back to it.
     */
    ...finds.map(lookedAt),
    // And what somebody has stood where the line stops, four hundred metres off.
    ...(ritual.rail ? [{ id: CHAIR.id, x: CHAIR.x, z: CHAIR.z, reach: 2.7, arc: 1, up: 2, label: 'a kitchen chair' }] : []),
    // And the rock pools, on a night when there are any: from the edge of one, and looking at it.
    ...(ritual.tidepools?.pools ?? []).map(({ x, z, radiusM }, i) => ({ id: poolId(i), x, z, reach: radiusM + 0.8, arc: 1.2, up: 0, label: 'a rock pool' })),
  ];

  /*
   * The trees, which are planted here because this is where they can be
   * bumped into.
   *
   * Last, so that they can keep out of the way of everything you can reach:
   * a trunk is planted round the firewood and the bear box, not through
   * them. The scene draws this same list.
   */
  const reachables = [
    ...interactables.filter(({ id }) => !named.has(id) && !id.startsWith('look:')),
    ...fuel.map(({ x, z, kept }) => kept ?? { x, z }),
    ...ever.map(lookedAt),
  ].map(({ x, z }) => ({ x, z, radius: 0.9 }));
  const inTheWay = landmarksInTheWay(standing);
  const clear = [...reachables, ...landmarksKeepClear(standing), ...roomBeforeTrees(ritual.landmarks)];
  const wood = environment
    ? plantWood({
        seed,
        radius,
        cover: environment.character.treeCover,
        skyOpenness: environment.scene.skyOpenness,
        kits,
        ...(basin ? { basin } : {}),
        keepOut: clear,
        landmarks: ritual.landmarks,
      })
    : null;

  // What grows low can grow on the line and in the wash, and does.
  const keepOut = [...reachables, ...landmarksCover(standing), ...campFurniture(), ...(ritual.shadowPlay ? bareRockBefore(ritual.shadowPlay) : []), ...(fold ? troddenBeside(fold) : [])];
  const inUse = [...clear, ...keepOut];
  /** Whether something this wide could lie there: not in the water, not on the way in, not in the machine. */
  const free = (x: number, z: number, room: number): boolean => {
    if (spate && bankDistance(spate, x, z) < room) return false;
    const along = x * Math.cos(TRAIL_BEARING) + z * Math.sin(TRAIL_BEARING);
    if (along > 0 && Math.abs(z * Math.cos(TRAIL_BEARING) - x * Math.sin(TRAIL_BEARING)) < room + 0.7) return false;
    return inUse.every((thing) => Math.hypot(thing.x - x, thing.z - z) > thing.radius + room);
  };
  const offTrees = placedUnderTrees(patches, { trees: wood?.trees ?? [], radius, free }, fuel);
  fuel.push(...offTrees);
  const under = offTrees.map(({ x, z }) => ({ x, z, radius: 0.9 }));
  inUse.push(...under);
  keepOut.push(...under);
  const stones = layStones({ seed: mixSeeds(seed, hashString(environmentId)), rock: rockOf(environmentId), ground, free });
  const fallen = layTrunks({ seed, wood, ground, free });
  const obstacles: readonly Obstacle[] = [
    { id: 'fire', x: 0, z: 0, radius: 0.62, soft: true },
    { id: 'machine', x: LAYOUT.machine[0], z: LAYOUT.machine[2], radius: 0.62 },
    { id: 'stump', x: LAYOUT.assemblyTable[0], z: LAYOUT.assemblyTable[2], radius: 0.3 },
    { id: 'log', x: -1.5, z: 0.9, radius: 0.4 },
    { id: 'woodpile', x: 1.7, z: -0.9, radius: 0.35 },
    ...inTheWay,
    ...(wood?.obstacles ?? []),
    ...stonesInTheWay(stones, ground),
    ...trunksInTheWay(fallen),
  ];
  // And what is on one of the trees, now that there are some.
  const onAnyTree = findsInTheWood(ON_TREES, { seed, radius, ...(spate ? { basin: spate } : {}), trees: wood?.trees ?? [], obstacles, ground });
  keepOut.push(...onAnyTree.map(({ stand }) => ({ ...stand, radius: 0.5 })));
  const onTrees = onAnyTree.flatMap((find): PlacedFind[] => {
    const curio = curioAt(ritual.curios, find.id);
    return curio ? [{ ...find, label: curio.label }] : [];
  });
  // The radio has had the log in the plan of all this, and is wherever they have put it.
  const otherSet = otherSetOn(standing, ritual);
  const inReach = [...interactables.map((thing) => (thing.id === 'radio' ? toReach(ritual.radio) : thing)), ...(otherSet ? [otherToReach(otherSet)] : []), ...toGather(offTrees), ...onTrees.map(lookedAt)];
  const world = createWorld({ seed, radius, ...(basin ? { basin } : {}), obstacles, interactables: inReach, decks: landmarksUnderfoot(standing), indoors: landmarksIndoors(standing), ...(ritual.rail ? { line: { ...WAY_OUT, topAt: (along: number, aside: number) => walkedAt(ground, along, aside) } } : {}) });


  /*
   * And where the cairn is in a fog, which is wherever there is room for it once
   * everything else here is down. Nothing has to keep off the place for it: it
   * is not there on any other evening.
   */
  const strays = whatStrays(ritual.discovery.secrets.map(({ secret }) => secret));
  const own = strays && ritual.landmarks.find(({ id }) => id === strays.what);
  const placed = own ? furtherOn(own, strays.onM, (x, z, roomM) => Math.hypot(x, z) + roomM < radius - 1 && free(x, z, roomM) && obstacles.every((thing) => Math.hypot(thing.x - x, thing.z - z) > thing.radius + roomM)) : null;
  const then = placed && plan([placed])[0];
  const astray = then ? { secretId: strays!.secretId, own: standing.find(({ id }) => id === placed.id)!, then, placed } : null;

  return {
    wood, stones, fallen, standing, fuel, finds: [...finds, ...onTrees], keepOut, astray, otherSet,
    world: ritual.mothSheet ? withSheet(world, ritual.mothSheet, sheetId(ritual)!) : astray ? withAstray(world, astray, ritual.discovery) : world,
  };
}

/** The cairn is in the way, and to be walked up to, where it is now. Two lists again, and never one of them changed. */
function withAstray(world: WalkableWorld, astray: Astray, discovery: DiscoveryState): WalkableWorld {
  const { own, then } = astray;
  const [stays, goes] = [new Set(landmarksInTheWay([own]).map(({ id }) => id)), landmarksInTheWay([then])];
  const obstacles = [...world.obstacles.filter(({ id }) => id === undefined || !stays.has(id)), ...goes];
  const interactables = world.interactables.map((thing) => (thing.id === own.id ? { ...thing, x: then.x, z: then.z } : thing));
  const isNow = (): boolean => isAstray(astray, discovery);
  return {
    ...world,
    get obstacles() {
      return isNow() ? obstacles : world.obstacles;
    },
    get interactables() {
      return isNow() ? interactables : world.interactables;
    },
  };
}

/**
 * The sheet at Pine Hollow is in nobody's way until somebody has hung it, and
 * then it is, like a wall as wide as it is. There are two lists of what is in
 * the way here and not one that is added to, because the ways round everything
 * are remembered by the list they were worked out from (`ways.ts`).
 *
 * And until then, what there is to walk up to is the end of the line that it is
 * folded over. Stood in front of the middle of the line, on a telephone, there
 * was a cord, and the wood, and no sheet to be seen.
 */
function withSheet(world: WalkableWorld, sheet: MothSheetState, line: string): WalkableWorld {
  const { halfM, z } = SHEET;
  const across = 7;
  const cloth = Array.from({ length: across }, (_, i): Obstacle => ({ id: `sheet-${i}`, ...outOfFrame(sheet, halfM * ((2 * i) / (across - 1) - 1), z), radius: 0.15 }));
  const [without, hung] = [world.obstacles, [...world.obstacles, ...cloth]];
  // From anywhere along the line, all the same.
  const folded = world.interactables.map((thing) => (thing.id === line ? { ...thing, ...outOfFrame(sheet, FOLDED_AT.x, z), up: FOLDED_AT.up, reach: 2 } : thing));
  return {
    ...world,
    get obstacles() {
      return sheet.up ? hung : without;
    },
    get interactables() {
      return sheet.up ? world.interactables : folded;
    },
  };
}
