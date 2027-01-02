/**
 * Where somebody goes for each part of the evening, what they look at when they
 * get there, and how wide a view they have of it.
 *
 * The camera is the player's own eyes all the way through, so this is what is
 * left of directing a shot: where the feet go, which way the head turns, and
 * the lens.
 */

import type { RitualStage } from '@somemore/sim';
import { ON_THE_TRAY } from '../render/chamber.js';
import { BENCH_FOV, BENCH_FOV_PORTRAIT, BENCH_LOOK } from './bench.js';
import { BENCH_STAND, LAYOUT, benchToWorld, machineStand, machineToWorld } from './layout.js';
import { ROAST_FOV, ROAST_FOV_PORTRAIT, roastLookUp } from './roast.js';

/** Field of view while exploring on foot. */
export const EXPLORE_FOV = 68;
/**
 * Leaning in over something small. The old anchored roast pose used 44°.
 *
 * Per stage rather than one number, because the four close-work stages are not
 * looking at the same thing. Roasting, assembling and loading the machine are
 * done with your hands, and a hand needs the room around it in shot. The
 * reveal is not a task at all — it is one small object on a shelf, and it is
 * the shot the whole ritual builds to.
 *
 * That distinction had been lost. Defect #36 was fixed by a composed pose,
 * "0.95 m at 28°, aimed down onto the tray", and when the camera stopped
 * leaving the player's eyes (#27) that pose went with it, so the sandwich went
 * back to being seen from wherever the body happened to be standing, through
 * the same 48° lens as everything else. Measured: **3.4% of the frame's
 * width**, where 8% was the figure #36 called a defect. Nobody re-measured
 * after removing the cuts, and the plan still recorded #36 as fixed.
 *
 * The lens is the right instrument for it: it can do that part on its own while
 * the camera stays where it belongs, on the player's eyes. A body cannot get
 * closer than the machine's own collision radius allows, so the distance is
 * fixed at about a metre and a half and the lens has to carry the rest.
 *
 * Each of them, and then the same on a frame taller than it is wide: what is
 * narrow enough on a wide one put the sandwich out of shot on two phones of
 * three.
 */
const STAGE_FOV: Readonly<Partial<Record<RitualStage, readonly [wide: number, upright: number]>>> = {
  roasting: [ROAST_FOV, ROAST_FOV_PORTRAIT],
  assembling: [BENCH_FOV, BENCH_FOV_PORTRAIT],
  // The whole of the SM-01, from far enough off to see the whole of it.
  machine: [46, 60],
  // Chosen by looking, not by arithmetic.
  reveal: [17, 26],
};
/**
 * Over a rock pool, the whole of one across a wide picture, and as much as there
 * is room for on an upright one. And up at a sheet with moths on it, some of
 * which are an inch across: four or five of them.
 */
export const POOL_FOV = [42, 66] as const;
export const SHEET_FOV = [38, 58] as const;
/** Along the ground that a shadow is on, from the fire end of it: all of it, from the wrist to the ears. */
export const SHADOW_FOV = [50, 60] as const;
/** With an ear to a wall: the stone in front of their nose, and all the way along the rest of them to the fire. */
export const LISTENING_FOV = [54, 66] as const;
/** Roughly 7x glasses. Eyes only: the camera does not move. */
const BINOCULAR_FOV = 22;

/** How wide a lens this is seen through. */
export function lensFor(stage: RitualStage, aspect: number, binoculars: boolean, closeTo?: readonly [wide: number, upright: number]): number {
  const work = STAGE_FOV[stage] ?? closeTo;
  if (work) return work[aspect < 1 ? 1 : 0];
  return binoculars ? BINOCULAR_FOV : EXPLORE_FOV;
}

/**
 * How far off somebody can still be looking and be looking at it, in radians.
 *
 * It was one angle for everything, a little over a degree: nothing through the
 * lens they walk about with, and a fifth of the way across a phone through the
 * one for the reveal. The head stopped short every time, and always on the same
 * side, so the s'more was never in the middle of its own picture. So it goes by
 * how wide a view they have, in degrees.
 */
export function nearEnough(lens: number, aspect: number): number {
  const half = Math.tan((lens * Math.PI) / 360) * Math.min(1, aspect);
  return Math.min(0.02, half * 0.03);
}

/**
 * How close to the fire's centre you kneel to roast.
 *
 * The anchored camera this replaces sat at 0.78 m. A body cannot: the fire is a
 * soft obstacle of radius 0.55 and walking into it is meant to cost you. This
 * is as close as someone would actually kneel — near enough to read the
 * browning, far enough that the coals are not in your lap.
 */
const ROASTING_STAND_DISTANCE = 0.95;

/**
 * Stages where the pointer belongs to the task instead of to looking around.
 *
 * Two of them, and both for the same reason: a drag means something other than
 * looking around. Roasting pulls the marshmallow over the coals; the reveal
 * lifts the sandwich off the tray with both hands. Everything else — placing
 * the assembly pieces, the machine's door and lever, eating — is a click on
 * something in front of you, and none of that needs movement taken away.
 *
 * A first pass at this listed roasting alone, on the strength of a grep saying
 * only `interaction/roastControl.ts` handled a drag. That was true and
 * misleading: the lift is a pointer handler on the sandwich mesh itself rather
 * than a named controller, so it did not turn up, and unanchoring the reveal
 * quietly set the lift fighting free-look over the same gesture — the identical
 * defect that splitting this predicate in two was supposed to have retired.
 * The grep answered "where are the drag controllers", which is not the same
 * question as "where does a drag mean something".
 *
 * The set used to hold six stages, and that was the whole reason the game read
 * as a slideshow: five sixths of the ritual was spent as a cursor in a composed
 * shot. Two is what is actually load-bearing.
 */
const ANCHORED_STAGES: ReadonlySet<RitualStage> = new Set<RitualStage>(['roasting', 'reveal']);

/**
 * How low the body goes for each task, as a posture rather than a camera move.
 *
 * These heights are the ones the old composed poses used, because that framing
 * was good and worth keeping — 0.54 m over the coals, 0.86 m over the assembly
 * table, and enough of a stoop at the machine to see onto its tray. What has
 * changed is who is doing it: the camera used to fly to those heights, and now
 * the player's own body arrives at them, which means you can look up, walk
 * round, or stand and leave at any point in any of them.
 */
export const STAGE_STANCE: Readonly<Partial<Record<RitualStage, 'kneel' | 'crouch'>>> = {
  // Over the coals, at arm's length from the marshmallow.
  roasting: 'kneel',
  // The assembly table is a 0.34 m stump; you work at it from a squat.
  assembling: 'crouch',
  // The chamber's mouth is at 0.56 m, so seeing onto the tray is a stoop.
  reveal: 'crouch',
};

/**
 * Where the body has to be for each task, and how close.
 *
 * Removing a cut is not just leaving the camera alone: the ritual used to
 * advance the stage and fly the camera to whatever the next task was, so the
 * player was never required to be anywhere. Now they are, which means the
 * approach has to be walked. These are the spots to walk to, offset out from
 * each object toward the clearing so you end up facing it.
 */
export function approachFor(
  stage: RitualStage,
  bearing: number,
  aspect: number,
): { x: number; z: number } | null {
  switch (stage) {
    case 'roasting':
      return { x: Math.cos(bearing) * ROASTING_STAND_DISTANCE, z: Math.sin(bearing) * ROASTING_STAND_DISTANCE };
    case 'assembling':
      // The far side of the stump, with the fire beyond it.
      return { x: BENCH_STAND[0], z: BENCH_STAND[2] };
    case 'machine': {
      // Back far enough to see what it is. Half a step nearer and the sign,
      // the readout and the lever were never in the picture together.
      const [x, , z] = machineStand(aspect);
      return { x, z };
    }
    case 'reveal': {
      /*
       * In front of the unit and off to the door's free side.
       *
       * Standing dead centre put the open door across the sight line and the
       * reveal became a picture of a grey panel with the sandwich nowhere in
       * frame. The pose this replaces knew that — its comment says "slightly to
       * the free-edge side... the door swings wide, so it no longer stands
       * across this sight line" — and the offset was the whole reason it was
       * written that way. Removing the camera was never a reason to throw away
       * what the camera had learned.
       *
       * The door hinges at local x = -0.29 and opens to that side, so the free
       * edge is local +x. A body has arms, so it stands closer than the old
       * camera's 1.55 m.
       */
      const [x, , z] = machineToWorld([0.34, 0, 1.1]);
      return { x, z };
    }
    default:
      // Eating and everything after it are done on your feet, wherever you
      // happen to be standing. A s'more is not a task with a location.
      return null;
  }
}

/** Whether this is a tap on what they are in the middle of working at. */
export function isAtTheJob(stage: RitualStage, { x, z }: { readonly x: number; readonly z: number }): boolean {
  if (stage !== 'assembling' && stage !== 'machine') return false;
  const [jobX, , jobZ] = stage === 'machine' ? LAYOUT.machine : LAYOUT.assemblyTable;
  return Math.hypot(x - jobX, z - jobZ) < 1.3;
}

/**
 * What the player turns to look at when they arrive at a task.
 *
 * Walking to the right spot is only half of replacing a composed shot. The
 * pose that used to be flown to carried a *target* as well as a position, and
 * dropping it left the reveal facing the machine's open door with the sandwich
 * out of frame entirely — the same class of mistake as unanchoring the roast
 * and leaving the marshmallow a dozen pixels away, which is to say: keeping the
 * part of the old framing that was easy and discarding the part that was doing
 * the work.
 *
 * This is eased into over the approach walk rather than snapped, and any look
 * input from the player abandons it immediately. Turning to face the thing you
 * have just walked up to is something a body does; being unable to look away
 * from it is not.
 */
export function focusFor(stage: RitualStage, aspect: number): [number, number, number] | null {
  switch (stage) {
    case 'roasting':
      return [0, roastLookUp(aspect), 0];
    case 'assembling':
      return benchToWorld(BENCH_LOOK);
    case 'machine':
      // The middle of the front of it, so that the hood over the sign and the
      // ground at its feet are both in the picture. Lower on a phone held
      // upright, where there is room under it for what is in the hand.
      return machineToWorld([0.02, aspect < 1 ? 0.5 : 0.69, 0]);
    case 'reveal':
      // Over the middle of the tray, where the sandwich actually is.
      return machineToWorld([ON_THE_TRAY[0], 0.43, ON_THE_TRAY[2]]);
    default:
      return null;
  }
}

/**
 * Whether the pointer belongs to the task rather than to looking around.
 *
 * Two different questions were being answered by this one predicate: "are the
 * player's hands busy" and "has the camera left the player's eyes". They used
 * to have the same answer everywhere, so one name did both jobs — and then
 * unanchoring roasting silently changed the input model too, which set the
 * withdraw gesture fighting free-look over the same drag. Two names now.
 *
 * This is the input one, and it is what every call site in `App.tsx` means:
 * while you are holding a roasting stick, a drag pulls the marshmallow, not
 * your head.
 */
export function isAnchored(stage: RitualStage): boolean {
  return ANCHORED_STAGES.has(stage);
}
