/**
 * The world: scene composition, camera direction, and the simulation loop.
 *
 * The simulation is advanced here on a fixed timestep and read directly by
 * scene components each frame. React is not in the hot path — re-rendering a
 * component tree at 60 Hz to move a marshmallow would blow the entire frame
 * budget on reconciliation.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  advance,
  animalsPresent,
  bearingFromFire,
  clamp01,
  createClock,
  createPlayer,
  createWorld,
  describeArmful,
  describeTooEarly,
  distanceFromFire,
  eyePosition,
  gatherFuel,
  offered,
  patchAt,
  visitLandmark,
  sandwichHeight,
  terrainHeight,
  isEmberBed,
  lookDirection,
  lookAtSky,
  pointTorch,
  setPresence,
  stepPlayer,
  vec3,
  WOOD_TYPES,
  type Interactable,
  type MoveIntent,
  type PlayerState,
  type PresenceInput,
  type RitualStage,
  type RitualState,
  type WalkableWorld,
  tonightsUndergrowth,
} from '@somemore/sim';
/*
 * The step, and the actions the world itself offers.
 *
 * Alone at a campsite these are the `@somemore/sim` functions of the same
 * names. With other people at the fire, `stepRitual` hands the tick to the
 * shared timeline — which applies each replicated intent on the tick the
 * server stamped it with — and the rest become intents on the wire rather than
 * direct mutations (ADR-0006). See `net/shared.ts`.
 */
import { beginRoasting, layFuel, operateMachine, stepRitual, tendFire } from '../net/shared.js';
import { getEnvironment } from '@somemore/content';
import { LAYOUT, machineToWorld, hashSeed, campFurniture } from './layout.js';
import type { Campground } from './campground.js';
import { isPlantedAsWood, type Wood } from './wood.js';
// Re-exported because half the app imports them from here and the split is a
// tidying, not a change of address.
export { LAYOUT, machineToWorld, hashSeed, campFurniture };
import { Campsite } from './Campsite.js';
import { Fire } from './Fire.js';
import { Machine } from './Machine.js';
import { AssemblyTable, PlacedStack, RoastingStick, Sandwich } from './RitualObjects.js';
import {
  createCameraMotion,
  heldSwingOf,
  NO_SWING,
  rightOf,
  shakeCamera,
  stepCameraMotion,
  type HeldSwing,
} from './cameraMotion.js';
import { createHandGeometry, HELD_TURN, handTexture } from '../render/hand.js';
import { atMouth, createArm, stepArm, wristDrift } from './arm.js';
import { heldFrom, placeStick, roastEye, ROAST_FOV, ROAST_FOV_PORTRAIT, ROAST_LOOK_UP, stickLie } from './roast.js';
import { overWood } from '../render/firewood.js';
import { Radio } from './Radio.js';
import { Wildlife } from './Wildlife.js';
import { Shore } from './Shore.js';
import { Torch } from './Torch.js';
import { NightSky } from './NightSky.js';
import { reclineLift, skyAzimuth } from './skyAim.js';
import type { Vec3 } from '@somemore/sim';
import { arrangementNote, describeArrangement } from '@somemore/sim';
import { MARSHMALLOW_OBJECT_ID } from '../net/authority.js';
import { QUALITY, type QualityTier, type RenderSettings } from '../render/ps1.js';
import { createPs1Material } from '../render/ps1.js';
import { getTexture } from '../render/textures.js';
import type { Store } from '../state/store.js';
import { applyRoastPose, type RoastController } from '../interaction/roastControl.js';

/**
 * How close you have to come to the pit before you get down to it.
 *
 * Proximity rather than whatever the reach prompt currently offers: the stump
 * of marshmallows sits nearer the landing spot than the fire does, so a player
 * standing right over the coals was being told they were at the marshmallows
 * and left standing up straight over them.
 */
const CROUCH_AT_THE_FIRE = 1.4;

/**
 * How far a hand has to travel in toward the middle of the pit before it is
 * banking the fire rather than poking it.
 *
 * Twelve centimetres across a pit forty-two across: comfortably more than a
 * tap wanders and comfortably less than the width of the bed, so neither
 * gesture can be performed by accident while trying for the other.
 */
const BANK_SWEEP = 0.12;

/**
 * How close you have to be to pick a stick up off the ground.
 *
 * Matches the reach the walkable world gives a fuel patch, so what the prompt
 * offers and what a tap on the wood itself does are the same thing.
 */
const GATHER_REACH = 1.3;

/**
 * True when the player is close enough to put a hand in the pit.
 *
 * The same distance decides whether you are crouched over the fire and whether
 * you can touch it, because they are the same fact. Tapping the fire from
 * across the clearing is a *walk* — it is how you come to it — and until this
 * was checked that same tap also raked the coals, from two and a half metres
 * away, before the player had taken a step.
 */
function atThePit(player: PlayerState): boolean {
  return Math.hypot(player.position.x, player.position.z) < CROUCH_AT_THE_FIRE;
}

/**
 * How near you have to be for the body to notice something at your feet.
 *
 * Matches the reach that offers the prompt, so the stoop and the button arrive
 * together — the thing you are being told about comes up into frame at the
 * same moment you are told about it.
 */
const CURIO_STOOP_M = 1.35;

/** True when there is something small enough to miss right beside you. */
function atACurio(player: PlayerState, ritual: RitualState): boolean {
  for (const curio of ritual.curios) {
    if (Math.hypot(curio.x - player.position.x, curio.z - player.position.z) < CURIO_STOOP_M) return true;
  }
  return false;
}

/**
 * Whether the player's hands are free to be put in the fire.
 *
 * Adding a second pointer surface to the pit — drag a log, sweep the ash —
 * put it in competition with every other drag in the product, and the pit won:
 * a press that landed on the ash bed while a marshmallow was on the stick took
 * the gesture, stopped it reaching the roasting control, and left seventy
 * seconds of turning the stick doing nothing at all. You cannot rake a fire
 * you are holding a roasting stick over, and now the fire knows it.
 */
function handsFreeForTheFire(stage: RitualStage): boolean {
  return stage === 'at-fire' || stage === 'after';
}




/**
 * How far the player turns away from the fire to look at the sandwich.
 * Composing it against the flames washed the object out and read as
 * levitation.
 */
export const HOLD_TURN = 1.15;
/** Held high enough that the sight line clears the fire pit entirely. */
const HOLD_HEIGHT = 1.24;
const HOLD_RADIUS = 1.3;
/** Where a thing in your hand is, from the eye: metres out, down and to the right. */
export interface Hold {
  readonly reach: number;
  readonly below: number;
  readonly aside: number;
}
/** Held up to be looked at. Below the eye and to one side: hands are not on your forehead. */
const HELD_OUT: Hold = { reach: 0.3, below: 0.112, aside: 0.062 };
/** And at the mouth, which is as close as it gets. */
const HELD_TO_EAT: Hold = { reach: 0.165, below: 0.078, aside: 0.008 };

/**
 * How far to the side to hold it in a frame this shape.
 *
 * A phone held upright shows nine centimetres either side of the middle at
 * arm's length, and six of those to the right put half the s'more and all of
 * the hand off the edge of the glass. So it is held where there are eleven
 * left on that side, which is a s'more and the hand as far as the palm.
 */
export function asideFor(fov: number, aspect: number): number {
  const half = HELD_OUT.reach * Math.tan((fov * Math.PI) / 360) * aspect;
  return Math.max(-0.03, Math.min(HELD_OUT.aside, half - 0.115));
}

/** Camera offset around the fire, so the pit is never directly behind. */
const HOLD_VIEW_OFFSET = 0.38;

/**
 * Where the sandwich is held while being inspected and eaten.
 *
 * In your hands, which sounds obvious and was not the case. It used to be a
 * fixed point in the world, a metre and a third out from the pit on a fixed
 * bearing — chosen when the camera was flown to a composed shot that framed
 * exactly that spot. The camera is the player's eyes now, and the player
 * finishes the machine standing at the machine: so the finished sandwich, the
 * whole point of the product, was hanging in the air across the clearing
 * behind them while they stood looking into an empty freezer.
 *
 * It goes in front of the person holding it, a little below the eye and a
 * little to one side, which is where a thing you are holding and looking at
 * actually is. Eating then happens wherever you happen to be standing, which
 * is what the design always said it did.
 */
export function holdPointFor(
  player: PlayerState,
  swing: HeldSwing = NO_SWING,
  hold: Hold = HELD_OUT,
): [number, number, number] {
  const eye = eyePosition(player, holdScratch);
  /*
   * The bearing the hand is on, which is not the bearing the head is on.
   *
   * An arm hangs off a body and a body has mass, so when the head snaps round
   * the hand arrives late and goes slightly too far. Modelling that as a lag
   * on the *bearing* — rather than as a wobble applied to the finished
   * position — is what makes it read as an arm: the hand keeps its distance
   * from the eye throughout and simply orbits, exactly as a hand on the end of
   * a forearm does. A positional wobble would slide it toward and away from
   * the lens instead, which reads as a lens fault, not a body.
   */
  const bearing = player.facing + swing.yaw;
  const forward = Math.cos(bearing);
  const forwardZ = Math.sin(bearing);
  return [
    eye.x + forward * hold.reach - forwardZ * hold.aside + swing.right * -forwardZ,
    eye.y - hold.below + swing.up,
    eye.z + forwardZ * hold.reach + forward * hold.aside + swing.right * forward,
  ];
}



const STILL_WRIST = [0, 0] as const;

/** Reused so holding a sandwich allocates nothing per frame. */
const holdScratch = vec3(0, 0, 0);

/**
 * Which way to be facing while eating, and why it is not "at your own hands".
 *
 * The camera has been the player's own eyes since the composed shots were
 * removed, which means the framing of the game's payoff shot is decided
 * entirely by which way the body happens to be pointing when the sandwich
 * arrives — and the sandwich arrives out of the SM-01, so the body is pointing
 * at the SM-01. Measured from the shipped capture: the machine sits 51 degrees
 * off the view axis with its door open and its chamber lit, in a 100-degree
 * lens. It is the brightest thing in the frame at the one moment the frame is
 * supposed to be about a small warm object in your hands.
 *
 * Aiming the head at the hold point could not fix that, because the hold point
 * is *in front of the current facing* — it is a pitch correction dressed as a
 * heading, and it steered the head down onto the sandwich while leaving the
 * body squared up to the freezer.
 *
 * So this turns the body instead, to a bearing derived from the fire rather
 * than from where the player was standing. Off the fire rather than at it:
 * composing the sandwich against the flames was tried and washed the object
 * out (see `HOLD_TURN`), and the note it produced was "levitation". A third of
 * a right angle off puts the fire low in one corner, throws warm light across
 * the near face of the thing being eaten, and leaves the sandwich's own
 * silhouette against the dark treeline where it can be read.
 *
 * Eased, not snapped, by the same spring that already brings the head up off
 * the freezer — so it plays as somebody turning away from a machine to eat
 * what came out of it, which is what a person does.
 */
const BITE_BEARING_OFF_FIRE = 0.55;
const biteScratch: [number, number, number] = [0, 0, 0];

function biteFraming(player: PlayerState, out: [number, number, number]): [number, number, number] {
  const eye = eyePosition(player, holdScratch);
  // The fire is the campsite's origin, and is the only fixed light out here.
  const toFire = Math.atan2(-eye.z, -eye.x);
  const bearing = toFire + BITE_BEARING_OFF_FIRE;
  out[0] = eye.x + Math.cos(bearing) * HELD_OUT.reach;
  out[1] = eye.y - HELD_OUT.below;
  out[2] = eye.z + Math.sin(bearing) * HELD_OUT.reach;
  return out;
}

/** Unit vector pointing out of the machine's face. */
const MACHINE_FRONT: [number, number] = [Math.sin(LAYOUT.machineRotation), Math.cos(LAYOUT.machineRotation)];

/** Field of view while exploring on foot. */
const EXPLORE_FOV = 68;
/**
 * Leaning in over something small. The old anchored roast pose used 44°.
 *
 * Per stage rather than one number, because the four close-work stages are not
 * looking at the same thing. Roasting, assembling and loading the machine are
 * done with your hands, and a hand needs the room around it in shot. The
 * reveal is not a task at all — it is one small object on a shelf, and it is
 * the shot the whole ritual builds to.
 *
 * That distinction had been lost. `poseFor`'s reveal case still carries the
 * composed pose that fixed defect #36 — "0.95 m at 28°, aimed down onto the
 * tray" — and since the camera stopped leaving the player's eyes (#27) that
 * pose has been dead for this stage, so the sandwich went back to being seen
 * from wherever the body happened to be standing, through the same 48° lens as
 * everything else. Measured: **3.4% of the frame's width**, where 8% was the
 * figure #36 called a defect. Nobody re-measured after removing the cuts, and
 * the plan still recorded #36 as fixed.
 *
 * The lens is the right instrument for it — the comment on the branch below
 * already says so: it "can do that part on its own while the camera stays
 * where it belongs, on the player's eyes". A body cannot get closer than the
 * machine's own collision radius allows, so the distance is fixed at about a
 * metre and a quarter and the lens has to carry the rest.
 */
const CLOSE_WORK_FOV = 48;
/** The reveal's own lens. See the note above; chosen by looking, not by arithmetic. */
const REVEAL_FOV = 30;
/** How close the marshmallow has to come to somebody, and for how long, to be offered. */
const HOLD_OUT_M = 1.0;
const HOLD_OUT_SECONDS = 0.6;
/** How quickly the head goes down over the coals and comes back up, per second. */
const LEAN_RATE = 3.2;
/** The same reveal on a frame taller than it is wide. */
const REVEAL_FOV_PORTRAIT = 44;
/** Roughly 7x glasses. Eyes only: the camera does not move. */
const BINOCULAR_FOV = 22;
const STAGE_FOV: Readonly<Partial<Record<RitualStage, number>>> = { reveal: REVEAL_FOV, roasting: ROAST_FOV };
const STAGE_FOV_PORTRAIT: Readonly<Partial<Record<RitualStage, number>>> = {
  reveal: REVEAL_FOV_PORTRAIT,
  roasting: ROAST_FOV_PORTRAIT,
};
/**
 * How close to the fire's centre you kneel to roast.
 *
 * The anchored camera this replaces sat at 0.78 m. A body cannot: the fire is a
 * soft obstacle of radius 0.55 and walking into it is meant to cost you. This
 * is as close as someone would actually kneel — near enough to read the
 * browning, far enough that the coals are not in your lap.
 */
const ROASTING_STAND_DISTANCE = 0.95;

/** A player who is mid-interaction takes no movement input. */
/**
 * Movement ignored, posture still honoured.
 *
 * Replaces a frozen empty intent: the hands-busy stages must still be able to
 * kneel, so the one field that is not movement has to get through. Reused
 * rather than rebuilt so no frame allocates.
 */
const restingIntent: MoveIntent = {};

/**
 * Reused presence and places buffers.
 *
 * `setPresence` copies out of these, so nothing here allocates per frame —
 * ARCHITECTURE §10's "zero per-frame allocation in simulation hot paths".
 */
const presenceScratch: Partial<PresenceInput> = {};
const placesScratch: string[] = [];

/** How close to the water counts as being at the water's edge. */
const SHORE_REACH_M = 2.2;

/**
 * The named places the player is currently standing in.
 *
 * Only two so far — the fireside and the water's edge — but they are what the
 * discovery model's `at-place` conditions read, and what tells the significance
 * model how long somebody spent by the water.
 */
function placesAt(player: PlayerState, walkable: WalkableWorld, out: string[]): string[] {
  out.length = 0;
  if (distanceFromFire(player) < 2.6) out.push('fireside');
  const basin = walkable.basin;
  if (basin) {
    const along = player.position.x * Math.cos(basin.bearing) + player.position.z * Math.sin(basin.bearing);
    if (along > basin.distanceM - SHORE_REACH_M) out.push('water-edge');
  }
  return out;
}

/** Camera pose per ritual stage. */
interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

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
const STAGE_STANCE: Readonly<Partial<Record<RitualStage, 'kneel' | 'crouch'>>> = {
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
function approachFor(
  stage: RitualStage,
  bearing: number,
): { x: number; z: number } | null {
  switch (stage) {
    case 'roasting':
      return { x: Math.cos(bearing) * ROASTING_STAND_DISTANCE, z: Math.sin(bearing) * ROASTING_STAND_DISTANCE };
    case 'assembling': {
      // Beside the table on the fire side, close enough to reach across it.
      const [tx, , tz] = LAYOUT.assemblyTable;
      const length = Math.hypot(tx, tz) || 1;
      return { x: tx - (tx / length) * 0.62, z: tz - (tz / length) * 0.62 };
    }
    case 'machine':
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
function focusFor(stage: RitualStage): [number, number, number] | null {
  switch (stage) {
    case 'roasting':
      return [0, ROAST_LOOK_UP, 0];
    case 'assembling':
      return LAYOUT.assemblyTable;
    case 'machine':
      // The controls, not the whole cabinet: the lever and the readout are what
      // you are there to work, and they sit above the chamber.
      return machineToWorld([0, 0.66, 0.32]);
    case 'reveal':
      // Onto the tray, where the sandwich actually is.
      return machineToWorld([0, 0.4, 0.16]);
    default:
      return null;
  }
}

/** Tasks framed on something small and close, so the lens narrows for them. */
const CLOSE_WORK_STAGES: ReadonlySet<RitualStage> = new Set<RitualStage>([
  'roasting',
  'assembling',
  'machine',
  'reveal',
]);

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

/**
 * Whether the camera has left the player's eyes. It no longer ever does.
 *
 * Kept as a named function rather than deleted because the answer being
 * permanently `false` is the point of this pass, and a reader coming to
 * `poseFor` and the composed poses it still contains deserves to find the
 * statement rather than infer it from an absence. Those poses are retained for
 * the arrival dolly, which is a title sequence and the one place a scripted
 * camera is honest.
 */
export function isCameraAnchored(_stage: RitualStage): boolean {
  return false;
}

function poseFor(
  stage: RitualStage,
  arrivalProgress: number,
  marshmallow?: Vec3,
  playerBearing = LAYOUT.playerBearing,
): CameraPose {
  const bearing = playerBearing;
  const px = Math.cos(bearing);
  const pz = Math.sin(bearing);

  switch (stage) {
    case 'arriving': {
      // Walking in along the trail — the whole opening image of the product.
      const t = arrivalProgress;
      const start = LAYOUT.trailStart;
      const end: [number, number, number] = [px * 2.4, 1.55, pz * 2.4];
      return {
        position: [
          start[0] + (end[0] - start[0]) * t,
          1.6 + Math.sin(t * 22) * 0.022 * (1 - t * 0.4),
          start[2] + (end[2] - start[2]) * t,
        ],
        target: [0, 0.35, 0],
        fov: 62,
      };
    }
    case 'at-fire':
      return { position: [px * 2.1, 1.42, pz * 2.1], target: [0, 0.32, 0], fov: 60 };
    case 'roasting': {
      // Leaning right in over the coals. Roasting is the tactile heart of the
      // product, so the marshmallow has to be large enough to read its
      // browning patch by patch — framed at arm's length, not surveyed from
      // standing height. The camera follows it, so moving it in and out keeps
      // both it and the coals beneath it in shot.
      const target: [number, number, number] = marshmallow
        ? [marshmallow.x * 0.82, marshmallow.y * 0.86, marshmallow.z * 0.82]
        : [px * 0.22, 0.14, pz * 0.22];
      return { position: [px * 0.78, 0.54, pz * 0.78], target, fov: 44 };
    }
    case 'assembling':
      return {
        position: [LAYOUT.assemblyTable[0] + 0.26, 0.86, LAYOUT.assemblyTable[2] + 0.34],
        target: [LAYOUT.assemblyTable[0], LAYOUT.assemblyTable[1], LAYOUT.assemblyTable[2]],
        fov: 42,
      };
    case 'machine':
      /*
       * Standing squarely in front of the unit — standing being the operative
       * word.
       *
       * This used to sit at 1.12 m and aim at 0.68 m, which is a crouch
       * looking down, and looking down puts the horizon above the top of the
       * frame. Six stages run through this pose, and an art review's verdict
       * on all six was the same: an object floating in a black void, reading
       * as an asset viewer rather than as a machine in a clearing. Nothing was
       * missing from the scene; the camera was simply pointed at a patch of
       * unlit ground with the sky out of shot.
       *
       * So: eye height, matching `at-fire`, aimed at the machine's own middle
       * rather than at its feet, and far enough back that the treeline comes
       * into the top of the frame and the fire's light on the ground comes
       * into the bottom. Still close enough for the controls to be reachable
       * and the placard legible, which is what the distance was protecting.
       */
      return {
        position: [
          LAYOUT.machine[0] + MACHINE_FRONT[0] * 2.05,
          1.44,
          LAYOUT.machine[2] + MACHINE_FRONT[1] * 2.05,
        ],
        target: [LAYOUT.machine[0], 0.92, LAYOUT.machine[2]],
        fov: 52,
      };
    case 'reveal': {
      // Square on the open chamber, slightly to the free-edge side and low
      // enough to see onto the tray. The door swings wide (see Machine.tsx),
      // so it no longer stands across this sight line.
      /*
       * Framed on the sandwich, not on the chamber.
       *
       * This was aimed at the geometric centre of the opening — 0.13 m above
       * where the sandwich actually sits — from 1.15 m at 36°, which put the
       * most important object in the product at about eight per cent of the
       * frame's width, low and small in a large grey box. The reveal is the
       * one shot the whole ritual is building to, and "does the sandwich look
       * delicious?" is not a question a picture can answer at that size.
       *
       * Pushed in and aimed down onto the tray, which also reads better: you
       * are looking *into* a freezer at something on a shelf. Deliberately not
       * pushed all the way in — the chamber mouth still frames it, because the
       * beat here is that it is in the machine. It is in your hands one beat
       * later, and that shot is the close-up.
       */
      const sandwich = machineToWorld([0, 0.4, 0.14]);
      return {
        position: machineToWorld([0.05, 0.6, 0.95]),
        target: sandwich,
        fov: 28,
      };
    }
    case 'eating':
    case 'after': {
      // Framed against the dark treeline. The camera sits off the sandwich's
      // own bearing and at nearly its height, so the line of sight passes
      // above and to one side of the pit rather than straight through it.
      // The composed pose is retained for the arrival dolly only; the hold it
      // frames is the old fixed one, and nothing flies to it any more.
      const angle = LAYOUT.playerBearing + HOLD_TURN;
      const hold: [number, number, number] = [
        Math.cos(angle) * HOLD_RADIUS,
        HOLD_HEIGHT,
        Math.sin(angle) * HOLD_RADIUS,
      ];
      const view = LAYOUT.playerBearing + HOLD_TURN + HOLD_VIEW_OFFSET;
      return {
        position: [Math.cos(view) * 1.62, HOLD_HEIGHT + 0.035, Math.sin(view) * 1.62],
        target: hold,
        fov: 19,
      };
    }
    default:
      return { position: [px * 2.2, 1.5, pz * 2.2], target: [0, 0.3, 0], fov: 60 };
  }
}

export interface WorldProps {
  store: Store;
  roastControl: RoastController;
  quality: QualityTier;
  onFrame?: (frameMs: number) => void;
  /** Set while the arrival walk is playing. */
  arrivalRef: React.MutableRefObject<number>;
  onSimStep?: (ritual: RitualState) => void;
  /** The player. Owned by the app so input handlers can steer it. */
  player: PlayerState;
  /** Movement intent for the current frame, refreshed by the app. */
  intentRef: React.MutableRefObject<MoveIntent>;
  /**
   * The thing being crouched over, if any.
   *
   * A ref, because the discovery model wants `presence.inspecting` written
   * every step and a re-render per frame is not a price a posture should
   * cost. World also clears it when the player walks away, which is the only
   * honest way to stop a look that has been abandoned.
   */
  inspectingRef?: React.MutableRefObject<string | null>;
  /** Walkable world, derived from the environment manifest. */
  walkable: WalkableWorld;
  /** The trees standing in it. The walkable world already has their trunks. */
  wood?: Wood;
  /** What stands at the campsite already, for the undergrowth to keep off. */
  keepOut: Campground['keepOut'];
  /** Reports what the player can act on, so the interface can offer it. */
  onReachChange?: (interactable: Interactable | null) => void;
  /**
   * A bite, taken on the sandwich itself.
   *
   * `Sandwich` has always known how to work out which of its eight sides a ray
   * hit; nothing had ever handed it somewhere to send the answer while the
   * thing was in the player's hands, so the only way to bite was the ring of
   * buttons in the HUD — which two art reviews then read as debris lying in
   * the middle of the payoff shot. The handler existed and the wire did not,
   * which is this codebase's favourite shape of bug.
   */
  onBite?: (position: number) => void;
  /**
   * The frame a stride bottoms out, so a footstep can be put exactly there.
   *
   * `cameraMotion` has reported this since the camera got a body, under a
   * comment saying it was reported rather than acted on so the audio layer
   * could use it. Nothing read it. An offline render of a player walking
   * measured the foley bus at exact digital silence, indistinguishable from
   * standing still — the footstep synthesiser exists, with five materials, and
   * had never once been called.
   */
  onFootfall?: (weight: number) => void;
  /** Acting on a thing by touching it, when it is within reach. Same path as the reach button. */
  onUse?: (id: string) => void;
  /**
   * Lifting the finished sandwich off the tray.
   *
   * Passed down because the act happens *on the sandwich*, in the chamber,
   * where the player is already looking — not on a button in the corner. It
   * used to be the latter, which is the same species of thing as the "Build"
   * button the product exists to not have (spec §1.3).
   */
  onLiftSandwich?: () => void;
  /**
   * The piece of fuel currently under a finger, or null.
   *
   * Written here, read by the input layer. Arranging the fire is a drag on a
   * five-centimetre object inside a scene where a drag otherwise turns your
   * head, and the two would fight over every gesture: r3f's `stopPropagation`
   * settles arguments between three.js objects, not between a canvas listener
   * and a React handler on the element around it. So the pit says out loud
   * when it has hold of something.
   */
  grabbedFuelRef?: React.MutableRefObject<string | null>;
}

export function World({
  store,
  roastControl,
  onLiftSandwich,
  quality,
  onFrame,
  arrivalRef,
  onSimStep,
  player,
  intentRef,
  inspectingRef,
  walkable,
  wood,
  keepOut,
  onReachChange,
  onBite,
  onFootfall,
  onUse,
  grabbedFuelRef,
}: WorldProps): React.ReactElement {
  const { camera, gl, size } = useThree();
  const clock = useMemo(() => createClock(), []);
  const state = store.state;
  const ritual = state.ritual;
  const settings = state.render;
  const qualitySettings = QUALITY[quality];

  const targetRef = useRef(new THREE.Vector3(0, 0.32, 0));
  const eyeScratch = useMemo(() => vec3(), []);
  const stickAt = useMemo(() => vec3(), []);
  const lookScratch = useMemo(() => vec3(), []);
  /*
   * The weight of a head.
   *
   * The camera is the player's own eyes and stays there — nothing here moves
   * it anywhere it was not already. What it adds is the part a real body does
   * for free and an inert camera does not: a stride, a lean into a turn, a
   * breath that never stops, and something a thrown log can kick. All of it
   * scales to exactly zero under reduced motion (spec §12), because head bob
   * is the most reliable way there is to make somebody motion-sick.
   */
  const motion = useMemo(() => createCameraMotion(), []);
  const lastFacing = useRef(0);
  const lastPitch = useRef(0);
  const lastVignette = useRef(-1);
  const lastEye = useRef<{ x: number; z: number } | null>(null);
  const cameraRight = useMemo(() => new THREE.Vector3(), []);
  const cameraForward = useMemo(() => new THREE.Vector3(), []);
  /**
   * The bearing the anchored framing uses. Captured when an interaction
   * begins and held for its duration, so the composed shot does not swing
   * around if the player happens to turn while roasting.
   */
  const anchorBearing = useRef(LAYOUT.playerBearing);
  /*
   * The composed close-ups are framings of *your* hands.
   *
   * The ritual's stage is shared — it is part of the world — but the camera is
   * not, and without the second half of this condition one person starting a
   * roast dragged every other client into an arm's-length shot of somebody
   * else's marshmallow: no fire, no machine, no person, just a stranger's
   * stick. Alone at a campsite there is no campfire session and this is exactly
   * `isAnchored(stage)`, as it always was.
   */
  const spectating = store.campfire?.spectating ?? false;
  // The shared stick is in one pair of hands at a time.
  const stickHolder = store.campfire?.authority.holderOf(MARSHMALLOW_OBJECT_ID) ?? null;
  const stickIsOurs = !spectating && (stickHolder === null || stickHolder === store.campfire?.accountId);
  /*
   * What this player's own hands are doing, which is what their body follows.
   *
   * Kneeling, walking up to a task, turning to look at it and narrowing the
   * lens all used to go by the shared stage: so when somebody else picked up a
   * stick you were put on your knees, walked to the fire and had your view
   * closed in on it. You are at the fire, watching, until it is handed to you.
   */
  const handsOn = (): RitualStage => ((store.campfire?.spectating ?? false) ? 'at-fire' : ritual.stage);
  /** Hands busy: the pointer drives the task, so movement intent is ignored. */
  const anchored = isAnchored(ritual.stage) && !spectating;
  /** Camera taken off the player entirely. Kneeling stages are deliberately not. */
  const cameraAnchored = isCameraAnchored(ritual.stage) && !spectating;
  const lastReach = useRef<string | null>(null);
  /** Where a hand closed on the sandwich, while it is being lifted out. */
  const liftFrom = useRef<{ x: number; y: number } | null>(null);
  const lastStage = useRef<RitualStage>(ritual.stage);
  const lastDoing = useRef<RitualStage>(handsOn());
  /** The hand and the s'more in it, moved every frame as the one thing they are. */
  const heldRef = useRef<THREE.Group>(null);
  const stickRef = useRef<THREE.Group>(null);
  /** How far the head has gone down over the coals, 0 to 1. */
  const lean = useRef(0);
  const handRef = useRef<THREE.Mesh>(null);
  /** The s'more, which can be turned round in the fingers. */
  const inFingersRef = useRef<THREE.Group>(null);
  const arm = useRef(createArm());
  /** The bites that can be seen in it: a bite shows once it has reached the mouth. */
  const [bitesDrawn, setBitesDrawn] = useState(ritual.bite.bites);
  const heldHeight = ritual.sandwich ? sandwichHeight(ritual.sandwich) : null;
  const handGeometry = useMemo(
    () => (heldHeight === null ? null : createHandGeometry(heldHeight)),
    [heldHeight],
  );
  /*
   * As dark as skin, and no darker.
   *
   * The s'more is what the player is looking at and has to be the brightest
   * thing in the hand; an art review once found it was not. Measured in the
   * finished shot the hand has to sit well under the s'more and well over
   * nothing, and it is the frame that says so: an eye comparing two dark
   * shapes in a small picture has been wrong about this both ways.
   *
   * Drawn at the s'more's own fidelity because it is touching it. At the
   * ordinary one its corners snap about and the fingers come off the cracker.
   */
  const handMaterial = useMemo(
    () =>
      createPs1Material({
        tier: 'hero',
        settings,
        map: handTexture(),
        roughness: 1,
        sheen: 0.35,
        vertexColors: true,
      }),
    [settings],
  );
  useEffect(() => () => handGeometry?.dispose(), [handGeometry]);
  /** What the player is turning to look at, or null once they have arrived. */
  const lookGoal = useRef<[number, number, number] | null>(null);
  /** Eye height last step, so a look goal is not abandoned while the stance is still moving. */
  const lastEyeY = useRef(0);
  /** The curio being looked at last frame, so the head is aimed once and not every frame. */
  const lastInspected = useRef<string | null>(null);
  const shake = useRef(0);
  /*
   * Last frame's held-object swing, kept in a ref because of frame ordering.
   *
   * `stepCameraMotion` runs inside the free-movement branch, which is *after*
   * the block that places the hand and whatever is in it. Reading last frame's
   * value rather than restructuring the callback is deliberate: the swing is a
   * spring that takes the better part of a second to settle, so one frame of
   * delay on it is somewhere around 2% of the effect and is not perceivable —
   * whereas moving the hand placement below the camera would put it after the
   * anchored branch returns, and the close-ups would lose their hand entirely.
   */
  const heldSwing = useRef<HeldSwing>(NO_SWING);
  const seedNumber = useMemo(() => hashSeed(state.campsiteSeed), [state.campsiteSeed]);
  const environment = useMemo(() => getEnvironment(state.environmentId), [state.environmentId]);
  /*
   * How thick the low scatter is tonight, from the ritual's own roll.
   *
   * The understorey is drawn and never simulated, so the multiplier has to
   * come back out of the simulation to reach it — the roll itself stays in
   * `packages/sim`, where it is deterministic and shared between two clients
   * at one fire (ADR-0006).
   */
  const undergrowth = useMemo(() => tonightsUndergrowth(ritual.variations), [ritual.variations]);
  /*
   * Everything that grows here and is not a tree.
   *
   * The line between the two used to be a height, two and a half metres, and
   * it lost five kinds of plant: a kit whose tallest example cleared the line
   * counted toward how many trees to draw and was then never drawn itself.
   * Spanish moss, alder, willow, young fir, dead juniper and devil's club were
   * all specified and none of them was ever anywhere. The question is whether
   * the wood plants it, so that is what is asked.
   *
   * And on a weak device, without the ones the catalogue says it can spare.
   */
  const undergrowthKits = useMemo(
    () =>
      (environment?.scene.vegetation ?? [])
        .filter((kit) => !isPlantedAsWood(kit.kitId) && !(quality === 'low' && kit.lowTierDrop))
        .map((kit) => ({
          kitId: kit.kitId,
          /*
           * Thicker or thinner tonight (§5.4).
           *
           * Seven campsites declare a variation that is about exactly this —
           * bracken density, grass height, Spanish moss coverage, the wrack
           * line's contents, leaf fall on the platform, foxglove spires, how
           * far the thermal moss rings reach — and the meltwater cirque
           * declares its inverse, in snow lying over the ground. All of them
           * rolled the same number every visit until now.
           */
          density: kit.density * undergrowth,
          minHeight: kit.heightRange.min,
          maxHeight: kit.heightRange.max,
        })),
    [environment, undergrowth, quality],
  );

  // Shadows are a quality-tier decision, applied once.
  useEffect(() => {
    gl.shadowMap.enabled = qualitySettings.enableShadows;
    gl.shadowMap.type = THREE.BasicShadowMap; // hard edges — crunchy, and cheap
  }, [gl, qualitySettings.enableShadows]);

  /*
   * Tone mapping.
   *
   * There was none, which means three.js clipped every value above 1.0 straight
   * to white — and next to a fire, a great deal is above 1.0. Measured: a
   * marshmallow the model had browned to 0.68 rendered as a *white* ball,
   * because golden albedo times a close point light clips to (1,1,1) and white
   * has no hue left to lose. Seventy seconds of browning, invisible.
   *
   * It had already cost the project once without being diagnosed: the fire-ring
   * stones carry a hand-darkened albedo and a comment reading "raw stone albedo
   * next to a fire blows out to paper white", which is this bug, worked around
   * one object at a time.
   *
   * Reinhard rather than ACES on purpose. ACES is the filmic default and it
   * deliberately desaturates highlights toward white, which is exactly the
   * thing being fixed here. Reinhard's x/(1+x) roll-off compresses the range
   * while holding hue, so a brightly lit golden marshmallow stays golden.
   *
   * The PS1 quantise and dither run at `dithering_fragment`, which is after
   * tone mapping in three's chain — so the 5-bit palette is applied to the
   * mapped image rather than to raw clipped values, which is the right order
   * and was accidentally correct before.
   */
  useEffect(() => {
    gl.toneMapping = THREE.ReinhardToneMapping;
    gl.toneMappingExposure = 1.35;
  }, [gl]);

  const marshmallowBagMaterial = useMemo(
    () => createPs1Material({ settings, map: getTexture('canvas', { size: 64 }), roughness: 1 }),
    [settings],
  );

  /**
   * Arriving puts the player at the fireside wherever they were before, so
   * every route into the campsite lands the same way — including tests and
   * links that skip the walk.
   *
   * Called from inside the step, *before* the world is asked where the player
   * is. It used to run after the step, so the first step at the fire ran with
   * the player still at the trail head: the place model read a position
   * twenty metres out, decided you had just walked somewhere new, and put its
   * remark about the lie of the land across the fire on the very first
   * frame — every session.
   */
  /*
   * Touching a thing is reaching for it.
   *
   * The torch, the stones, the rod and the radio could only be reached
   * through a button that appeared once you had wandered within reach;
   * tapping the object itself did nothing. Now a tap on the thing is the same
   * act as the button, gated the same way: only when it is what is in reach,
   * so a tap from across the clearing is not a teleport.
   */
  const touchIfInReach = (id: string): void => {
    if (lastReach.current === id) onUse?.(id);
  };

  /*
   * Handing the stick over by holding it out.
   *
   * The only way to pass the marshmallow was a panel button next to "Block".
   * Now the drag is the act: bring the marshmallow to within arm's reach of
   * somebody standing beside you and keep it there for a moment, and it is
   * offered — the same `offer` the panel makes, through the same authority
   * rule, so it can still be refused. Once per person until the stick moves
   * away again.
   */
  const heldOutSeconds = useRef(0);
  const heldOutTo = useRef<string | null>(null);
  const holdOut = (dt: number): void => {
    const fire = store.campfire;
    if (fire === null || !fire.joined || fire.authority.holderOf(MARSHMALLOW_OBJECT_ID) !== fire.accountId) return;
    const mm = ritual.marshmallow.position;
    let near: { accountId: string; name: string } | null = null;
    for (const person of fire.roster.everyone) {
      if (person.phase !== 'here') continue;
      if (Math.hypot(mm.x - person.position.x, mm.z - person.position.z) < HOLD_OUT_M) {
        near = person;
        break;
      }
    }
    if (near === null) {
      heldOutSeconds.current = 0;
      heldOutTo.current = null;
      return;
    }
    if (near.accountId === heldOutTo.current) return;
    heldOutSeconds.current += dt;
    if (heldOutSeconds.current < HOLD_OUT_SECONDS) return;
    heldOutTo.current = near.accountId;
    if (fire.offer(MARSHMALLOW_OBJECT_ID, 'marshmallow', near.accountId)) {
      store.setSubtitle(`[you hold it out to ${near.name}]`);
    }
  };

  const landed = useRef(false);
  const landAtTheFire = (): void => {
    const bearing = LAYOUT.playerBearing;
    player.position.x = Math.cos(bearing) * 2.4;
    player.position.z = Math.sin(bearing) * 2.4;
    player.position.y = terrainHeight(player.position.x, player.position.z, walkable.seed, walkable.amplitude);
    player.facing = Math.atan2(-player.position.z, -player.position.x);
    /*
     * Looking at the fire, not over it.
     *
     * At a level pitch the pit sits on the very bottom edge of the frame
     * from the landing spot — the opening image was trees and sky with the
     * one thing you came for cut off at the chin, and the ground between
     * you and it was off screen entirely, so a tap could not even walk you
     * in. The eye is at one metre and a half and the fire is two and a
     * half metres out; this is roughly where a person would be looking.
     */
    player.pitch = -0.32;
    player.velocity.x = 0;
    player.velocity.z = 0;
    player.moveTarget = null;
  };

  useFrame((_, delta) => {
    const frameStart = typeof performance !== 'undefined' ? performance.now() : 0;

    // --- Simulation ------------------------------------------------------
    advance(clock, delta, (dt) => {
      if (ritual.stage === 'arriving') landed.current = false;
      else if (!landed.current) {
        landed.current = true;
        landAtTheFire();
      }
      // The player moves in every stage; the anchored stages simply stop
      // taking movement input, so the world keeps simulating around them.
      /*
       * Posture is decided by what the player is doing, not by a key they hold:
       * starting to roast kneels you down, finishing stands you back up.
       *
       * It has to survive the hands-busy branch, which is the whole point --
       * roasting ignores movement intent and still needs the body to lower, so
       * the resting intent carries posture and nothing else.
       */
      const doing = handsOn();
      const stance = STAGE_STANCE[doing];
      /*
       * And squatting down at the fire, which is not a stage but a place you
       * are standing.
       *
       * The pit is eighty centimetres across and the eye is at one metre six.
       * From up there the whole of the fire — how the wood is stacked, what is
       * steaming, whether the coals are under ash — is a smudge at the bottom
       * of the frame, and every one of those is now something the player is
       * meant to read and act on. Nobody tends a fire standing over it. This
       * gets them down to it, and eases back up the moment they step away.
       */
      const atTheFire = (ritual.stage === 'at-fire' || ritual.stage === 'after') && atThePit(player);
      /*
       * And crouching over a curio, which is the fire's problem again and
       * worse.
       *
       * The eye is at one metre and a half; a tin on its side is sixteen
       * centimetres tall. From standing, at the range that offers the prompt,
       * it is not a smudge at the bottom of the frame — it is twenty degrees
       * *below* the bottom of the frame, off screen entirely. The first build
       * of this put a button reading "Look closely at the tin in the creek"
       * over an empty patch of ground, which is the same failure the curios
       * were written to fix, moved one step later: a thing authored, placed,
       * and impossible to see.
       *
       * So the body goes down to it. Coming within reach is a stoop, the way
       * the pit is; actually looking is a kneel, and the head is aimed at the
       * thing by the goal below.
       */
      const inspecting = inspectingRef?.current ?? null;
      const overACurio = inspecting !== null || atACurio(player, ritual);
      intentRef.current.kneel = stance === 'kneel' || inspecting !== null;
      intentRef.current.crouch = stance === 'crouch' || atTheFire || overACurio;
      restingIntent.kneel = stance === 'kneel' || inspecting !== null;
      restingIntent.crouch = stance === 'crouch' || atTheFire || overACurio;
      /*
       * Aim the head at what you have just crouched over.
       *
       * The same easing the ritual's own tasks use, and for the same reason
       * its comment gives: walking to the right spot is only half of it, and
       * a body that arrives at a thing looks at the thing. Any look input
       * abandons the goal immediately, so this puts the tin in front of you
       * once and never holds you there.
       */
      if (inspecting !== lastInspected.current) {
        lastInspected.current = inspecting;
        const curio = inspecting === null ? undefined : ritual.curios.find((c) => c.secretId === inspecting);
        if (curio) {
          lookGoal.current = [
            curio.x,
            // The thing itself, a hand's breadth up: a tin on its side is
            // sixteen centimetres tall and a stake's tag is at thirty-six.
            terrainHeight(curio.x, curio.z, walkable.seed, walkable.amplitude, walkable.basin) + 0.18,
            curio.z,
          ];
        }
      }
      stepPlayer(player, walkable, anchored ? restingIntent : intentRef.current, dt);

      /*
       * Turn toward the task, unless the player is already looking somewhere.
       *
       * Eased rather than snapped: a head that jumps to a new heading is a cut
       * by another name, and cuts are what this whole pass exists to remove.
       * Any look input at all abandons the goal, so this can steer you toward
       * the machine and never away from wherever you decide to look instead.
       */
      /*
       * While it is in your hands, the thing you are looking at is your hands.
       *
       * Refreshed rather than snapshotted: the machine is worked from a stoop
       * and the sandwich comes out of it as you stand up, so a heading taken at
       * the moment the stage changed was aimed at where your hands were when
       * you were forty centimetres lower — and left you looking at the ground
       * in front of the freezer. Any look input still abandons it below, so
       * this steers your head onto the sandwich once and never holds it there.
       */
      if (doing === 'eating' && lookGoal.current !== null) {
        lookGoal.current = biteFraming(player, biteScratch);
      }
      const goal = lookGoal.current;
      if (goal) {
        const look = intentRef.current.look;
        if (look && (look.yaw !== 0 || look.pitch !== 0)) {
          lookGoal.current = null;
        } else {
          // From where the head is going to be, not from where the neck is.
          const eye = doing === 'roasting' ? roastEye(bearingFromFire(player)) : eyePosition(player, eyeScratch);
          const wantFacing = Math.atan2(goal[2] - eye.z, goal[0] - eye.x);
          const flat = Math.hypot(goal[0] - eye.x, goal[2] - eye.z);
          const wantPitch = Math.atan2(goal[1] - eye.y, Math.max(0.05, flat));
          const rate = 1 - Math.exp(-5 * dt);
          let turn = wantFacing - player.facing;
          while (turn > Math.PI) turn -= Math.PI * 2;
          while (turn < -Math.PI) turn += Math.PI * 2;
          player.facing += turn * rate;
          player.pitch += (wantPitch - player.pitch) * rate;
          /*
           * Reached, and the body has stopped moving. The goal used to clear
           * the moment the head was on it, while the stance was still
           * settling — so the eye kept rising after the aim was fixed and the
           * reveal opened on the chamber wall above the sandwich.
           */
          const eyeSettled = Math.abs(eye.y - lastEyeY.current) < 0.002;
          lastEyeY.current = eye.y;
          if (eyeSettled && Math.abs(turn) < 0.02 && Math.abs(wantPitch - player.pitch) < 0.02) {
            lookGoal.current = null;
          }
        }
      }

      if (ritual.stage === 'roasting') {
        // The marshmallow is held from wherever the player is standing, so
        // walking round the fire genuinely changes the roast.
        applyRoastPose(
          roastControl,
          ritual,
          bearingFromFire(player),
          state.accessibility.autoRotate <= 0,
        );
        holdOut(dt);
      }
      // The torch is aimed where the player is looking. This is the *real*
      // light sweep: the model measures how fast the beam is moving and the
      // wildlife feel that. `lightSweep` used to be invented here from walking
      // speed, which meant walking about with no torch at all emptied the
      // treeline, and holding a lit torch perfectly still cost nothing.
      pointTorch(ritual, player.facing, player.pitch);

      // And looking at the sky is looking at the sky. Lying back tips the head
      // up — that is what lying back *is* — so the aim the stargazing model
      // reads is the player's own facing and pitch plus the recline. Without
      // this, "lie back and look up" left the camera staring at the fire and
      // the constellations were unreachable except through a test hook.
      lookAtSky(ritual, skyAzimuth(player.facing), player.pitch + reclineLift(ritual));

      // What the client knows and the simulation cannot see: where the player
      // is, how fast, whether they are sitting down, and which named places
      // they are standing in. The world systems read this — it is what makes
      // standing still matter, and what makes sitting down matter more.
      presenceScratch.speed = player.speed;
      presenceScratch.position = player.position;
      presenceScratch.seated = player.seated;
      presenceScratch.seatId = player.seated ? 'log-seat' : null;
      presenceScratch.places = placesAt(player, walkable, placesScratch);
      /*
       * What is being crouched over, written every step.
       *
       * `stepDiscovery` asks for this held continuously, so it has to be
       * re-asserted rather than set once — and dropped honestly the moment
       * the player walks out of reach of the thing or stands up, or the world
       * would keep finding a secret for somebody who has wandered off. The
       * reach is a little wider than the one that offered it, so a small step
       * while crouching does not cancel the look.
       */
      const looking = inspectingRef?.current ?? null;
      if (looking !== null) {
        const curio = ritual.curios.find((c) => c.secretId === looking);
        const gone =
          curio === undefined ||
          player.seated ||
          Math.hypot(curio.x - player.position.x, curio.z - player.position.z) > 1.9;
        if (gone && inspectingRef) inspectingRef.current = null;
      }
      presenceScratch.inspecting = inspectingRef?.current ?? null;
      setPresence(ritual, presenceScratch);
      stepRitual(ritual, dt);
      onSimStep?.(ritual);
    });

    /*
     * The hand goes where the arm puts it, including where the arm is still
     * catching up to: `swing` is last frame's lag, see `heldSwing`.
     *
     * Turned about its own axes in the order a body turns them. In the default
     * order the tip came last and was about the world's x axis, so it was a
     * tip when the player faced one way and a lean when they faced another.
     */
    const held = heldRef.current;
    if (held) {
      const swing = heldSwing.current;
      stepArm(arm.current, ritual.bite, settings.reducedMotion, delta);
      if (arm.current.drawn !== bitesDrawn) setBitesDrawn(arm.current.drawn);
      const lens = camera as THREE.PerspectiveCamera;
      const near = atMouth(arm.current);
      const aside = asideFor(lens.fov, lens.aspect);
      const [hx, hy, hz] = holdPointFor(player, swing, {
        reach: HELD_OUT.reach + (HELD_TO_EAT.reach - HELD_OUT.reach) * near,
        below:
          HELD_OUT.below + (HELD_TO_EAT.below - HELD_OUT.below) * near + arm.current.lowered ** 2 * 0.36,
        aside: aside + (HELD_TO_EAT.aside - aside) * near,
      });
      const [turn, roll] = settings.reducedMotion ? STILL_WRIST : wristDrift(arm.current);
      held.position.set(hx, hy, hz);
      held.rotation.order = 'YXZ';
      held.rotation.y = -(player.facing + swing.yaw) + Math.PI / 2 + turn;
      // Tipped a little with the head, and behind it by the wrist's own lag.
      held.rotation.x = -((player.pitch + 0.35) * 0.3 + swing.pitch);
      // The forearm rolls into a turn the way a wrist does. Bounded, because
      // past about fifteen degrees this stops being a wrist and starts being a
      // broken one.
      held.rotation.z = Math.max(-0.26, Math.min(0.26, swing.yaw * 0.85)) + roll;
      // Put away, not taken out of the scene: the three small lights that go
      // with a s'more are counted by every material there is, and dropping
      // them would have all of them compiled again.
      const gone = arm.current.lowered >= 1;
      if (handRef.current) handRef.current.visible = !gone;
      if (inFingersRef.current) {
        inFingersRef.current.visible = !gone;
        inFingersRef.current.rotation.y = arm.current.turn - HELD_TURN;
      }
    }

    // A look delta is consumed once, not once per simulation step.
    intentRef.current.look = undefined;

    // Offer whatever is in reach. Only pushed to React when it changes, so
    // walking around does not re-render the tree every frame.
    if (!anchored) {
      const target = offered(ritual, player, walkable);
      const id = target?.id ?? null;
      if (id !== lastReach.current) {
        lastReach.current = id;
        onReachChange?.(target);
      }
    } else if (lastReach.current !== null) {
      lastReach.current = null;
      onReachChange?.(null);
    }

    const doing = handsOn();
    if (doing !== lastDoing.current) {
      // Arriving puts the player at the fireside wherever they were before.
      // Done here rather than at the end of the walk-in animation so that
      // every route into the campsite lands the same way — including tests
      // and links that skip the walk.
      // Capture where the player was standing as the interaction begins.
      if (isAnchored(doing) && !isAnchored(lastDoing.current)) {
        anchorBearing.current = bearingFromFire(player);
      }

      /*
       * Kneeling down is not enough on its own: you have to come closer.
       *
       * The first attempt at removing the anchored roast camera lowered the eye
       * and left the player standing where they were, two metres out, and the
       * marshmallow became a dozen pixels over a distant pit. The old composed
       * pose was 0.78 m from the fire, and that proximity was doing as much
       * work as the height was.
       *
       * So the body closes the distance too, by walking: a move target on the
       * player's own bearing, near enough to work over the coals but outside
       * the fire's soft obstacle. Locomotion carries them in and collision
       * still applies, which is what keeps this a movement rather than the
       * teleport it is replacing.
       */
      const approach = approachFor(doing, bearingFromFire(player));
      if (approach) player.moveTarget = vec3(approach.x, 0, approach.z);
      // And what to turn toward once there. Cleared the moment the player
      // looks anywhere themselves.
      lookGoal.current = focusFor(doing);
      /*
       * And look at what you have just taken out.
       *
       * `focusFor` cannot answer this one, because where the sandwich is
       * depends on where you are standing: you finish the machine with your
       * head down in its chamber, and the thing you came for is now in your
       * hands. Snapshotted rather than followed — the ease only has to bring
       * your head up off the freezer, and after that you are looking at it.
       */
      if (doing === 'eating') lookGoal.current = biteFraming(player, biteScratch);
      lastDoing.current = doing;
    }
    if (ritual.stage !== lastStage.current) {
      lastStage.current = ritual.stage;
      store.setStageFromRitual();
    }

    // --- Camera ----------------------------------------------------------
    const perspective = camera as THREE.PerspectiveCamera;

    if (!cameraAnchored && ritual.stage !== 'arriving') {
      // The camera is the player's own eyes. No easing — a first person view
      // that lags its own head is nauseating. This branch now also carries the
      // kneeling stages, where the hands are busy but the body is still the
      // player's own: the eye height comes down through `stance`, so leaning in
      // over the coals is a movement rather than a cut to a composed pose.
      eyePosition(player, eyeScratch);
      lookDirection(player, lookScratch);
      // Lying back: the same head, tipped up. The pitch limits in locomotion
      // are a standing neck's, so the recline is added here rather than there.
      const lift = reclineLift(ritual);
      if (lift > 0) {
        const pitch = Math.min(1.45, player.pitch + lift);
        const cosPitch = Math.cos(pitch);
        lookScratch.x = Math.cos(player.facing) * cosPitch;
        lookScratch.y = Math.sin(pitch);
        lookScratch.z = Math.sin(player.facing) * cosPitch;
      }
      /*
       * The body under the eyes.
       *
       * Computed before the camera is placed and applied as an offset *along
       * the camera's own axes*, so the bob is always relative to where the
       * player is looking rather than to the world — walking north and walking
       * east have to feel the same.
       */
      let turnRate = player.facing - lastFacing.current;
      // Shortest way round, or crossing the seam at ±π reads as a violent turn.
      while (turnRate > Math.PI) turnRate -= Math.PI * 2;
      while (turnRate < -Math.PI) turnRate += Math.PI * 2;
      lastFacing.current = player.facing;
      // The same for the vertical, which whips just as fast on a flick of the
      // pointer and had no weight at all.
      const pitchRate = delta > 0 ? (player.pitch - lastPitch.current) / delta : 0;
      lastPitch.current = player.pitch;
      // The camera's own right and forward, from the look direction. Up is
      // world up: a bob that tilts with the pitch feels like a broken neck.
      cameraForward.set(lookScratch.x, 0, lookScratch.z).normalize();
      const right = rightOf(cameraForward.x, cameraForward.z);
      cameraRight.set(right.x, 0, right.z);

      /*
       * Sidestepping, measured rather than asked for.
       *
       * The move intent knows whether a key said "strafe", but the pointer
       * path has no such thing — it walks toward a tapped point, and walking
       * sideways round the fire is exactly the case worth leaning into. So
       * this is the real lateral displacement projected onto the camera's own
       * right, which covers both input paths and cannot disagree with what the
       * body actually did.
       */
      let strafe = 0;
      if (lastEye.current && delta > 0) {
        const dx = eyeScratch.x - lastEye.current.x;
        const dz = eyeScratch.z - lastEye.current.z;
        const travelled = Math.hypot(dx, dz);
        if (travelled > 1e-5) strafe = (dx * cameraRight.x + dz * cameraRight.z) / travelled;
      }
      lastEye.current = { x: eyeScratch.x, z: eyeScratch.z };

      /*
       * Things that hit the camera.
       *
       * The scene has always known when a log lands and when the SM-01's
       * compressor kicks; the camera never felt any of it. These are the
       * moments a body would actually register, and nothing else — a shake for
       * every event is a shake for none of them.
       */
      if (ritual.machine.events.includes('compressor-start')) shakeCamera(motion, 0.5);
      if (ritual.machine.events.includes('latch-clunk')) shakeCamera(motion, 0.3);
      if (ritual.machine.events.includes('pressure-equalise')) shakeCamera(motion, 0.24);
      // A storm arriving, once, on the step the weather turns over.
      if (ritual.weather.changedTo === 'storm') shakeCamera(motion, 0.45);

      const sway = stepCameraMotion(
        motion,
        {
          speed: player.speed,
          turnRate: delta > 0 ? turnRate / delta : 0,
          pitchRate,
          strafe,
          settled: player.seated || ritual.stargazing.posture === 'reclined',
          scale: settings.reducedMotion ? 0 : 1,
        },
        delta,
      );

      /*
       * The view trailing the head.
       *
       * Rebuilt from angles rather than nudged as a vector, because the lag is
       * an angle and adding it to the direction would shorten it — and a look
       * vector that changes length changes the framing as well as the aim.
       * `lookScratch` is already unit length and already carries the recline,
       * so the angles come back out of it rather than out of the player, which
       * is what keeps lying back and looking round from fighting each other.
       */
      if (sway.yaw !== 0 || sway.pitch !== 0) {
        const flat = Math.hypot(lookScratch.x, lookScratch.z);
        const yaw = Math.atan2(lookScratch.z, lookScratch.x) + sway.yaw;
        // Clamped short of straight up: at the pole the yaw stops meaning
        // anything and the horizon spins.
        const pitch = clampPitch(Math.atan2(lookScratch.y, flat) + sway.pitch);
        const cos = Math.cos(pitch);
        lookScratch.x = Math.cos(yaw) * cos;
        lookScratch.y = Math.sin(pitch);
        lookScratch.z = Math.sin(yaw) * cos;
      }

      /*
       * Leaning in over the coals.
       *
       * The feet stay where the fire lets them. This is the head going forward
       * and down from there, eased like a stance, and only once they have got
       * near enough for it to be a lean and not a neck.
       */
      const near = Math.min(1, Math.max(0, (1.9 - distanceFromFire(player)) / 0.6));
      const leaning = doing === 'roasting' ? near : 0;
      lean.current += (leaning - lean.current) * (1 - Math.exp(-LEAN_RATE * delta));
      if (lean.current > 1e-3) {
        const over = roastEye(bearingFromFire(player));
        eyeScratch.x += (over.x - eyeScratch.x) * lean.current;
        eyeScratch.y += (over.y - eyeScratch.y) * lean.current;
        eyeScratch.z += (over.z - eyeScratch.z) * lean.current;
      }

      camera.position.set(
        eyeScratch.x + cameraRight.x * sway.right + cameraForward.x * sway.forward,
        eyeScratch.y + sway.up,
        eyeScratch.z + cameraRight.z * sway.right + cameraForward.z * sway.forward,
      );
      if (stickRef.current) {
        const { marshmallow } = ritual;
        // The stick goes on being held when there is nothing left on it.
        const at = marshmallow.fallen && stickIsOurs ? ritual.roastInput.position : marshmallow.position;
        const from = heldFrom(at);
        // Carried in with the player and put out over the coals as they get
        // down to it. The model has it there from the start, two metres ahead
        // of whoever is supposed to be holding it.
        const carried = stickIsOurs ? 1 - lean.current : 0;
        stickAt.x = at.x + (camera.position.x + cameraForward.x * 0.56 + cameraRight.x * 0.1 - at.x) * carried;
        stickAt.y = at.y + (camera.position.y - 0.36 - at.y) * carried;
        stickAt.z = at.z + (camera.position.z + cameraForward.z * 0.56 + cameraRight.z * 0.1 - at.z) * carried;
        stickAt.y = Math.max(stickAt.y, overWood(ritual.fire.logs, stickAt.x, stickAt.z, marshmallow.radius));
        placeStick(stickRef.current, stickAt, from, stickLie(size.width / size.height));
      }
      targetRef.current.set(
        camera.position.x + lookScratch.x,
        camera.position.y + lookScratch.y,
        camera.position.z + lookScratch.z,
      );
      /*
       * Close work narrows the lens, and nothing else.
       *
       * The old anchored roast pose bought its readability with a 44° framing
       * the camera flew to. The lens can do that part on its own while the
       * camera stays where it belongs — on the player's eyes — so what is left
       * of that composed shot is the part that never needed to cost agency.
       */
      /*
       * The reveal on a phone held upright: a 30° lens on a portrait frame is
       * narrow enough that on two of three phones the door opened on a bare
       * chamber wall with the sandwich out of shot. Wider when the frame is
       * taller than it is wide. And the binoculars are a lens too — they used
       * to darken the HUD and change nothing in view.
       */
      const portrait = size.height > size.width;
      const fovTarget = CLOSE_WORK_STAGES.has(doing)
        ? ((portrait ? STAGE_FOV_PORTRAIT[doing] : undefined) ?? STAGE_FOV[doing] ?? CLOSE_WORK_FOV)
        : ritual.stargazing.binoculars
          ? BINOCULAR_FOV
          : EXPLORE_FOV;
      camera.lookAt(targetRef.current);
      // Roll last, because `lookAt` rebuilds the whole orientation from world
      // up and would throw away anything applied before it.
      if (sway.roll !== 0) camera.rotateZ(sway.roll);
      if (Math.abs(perspective.fov - (fovTarget + sway.fov)) > 0.01) {
        perspective.fov += (fovTarget + sway.fov - perspective.fov) * (1 - Math.exp(-9 * delta));
        perspective.updateProjectionMatrix();
      }
      publishVignette(lastVignette, sway.vignette);
      // Weight, not just timing: creeping up on something should not thud, and
      // `moving` is already the term the dip is scaled by.
      if (sway.footfall) onFootfall?.(Math.min(1, player.speed / 1.4));
      // Handed to next frame's hand placement. See `heldSwing`'s comment for
      // why this is a ref and not a local.
      heldSwing.current = heldSwingOf(sway);
      if (onFrame && typeof performance !== 'undefined') onFrame(performance.now() - frameStart);
      return;
    }

    // Composed stages have no body under them, so nothing is squeezing the
    // frame. Released rather than left where the last playable frame put it.
    publishVignette(lastVignette, 0);
    // And the arm stops trailing, for the same reason: a composed shot is not
    // being held by anybody. Zeroed outright rather than eased, because the
    // stage change is already a cut in framing and easing one term across it
    // would be the only thing still moving.
    if (heldSwing.current.yaw !== 0) heldSwing.current = NO_SWING;

    const pose = poseFor(ritual.stage, arrivalRef.current, ritual.marshmallow.position, anchorBearing.current);
    // Reduced motion damps the ease rather than removing it — an instant cut
    // between stages is more disorienting, not less.
    const ease = settings.reducedMotion ? 6 : 2.6;
    const factor = 1 - Math.exp(-ease * delta);

    camera.position.x += (pose.position[0] - camera.position.x) * factor;
    camera.position.y += (pose.position[1] - camera.position.y) * factor;
    camera.position.z += (pose.position[2] - camera.position.z) * factor;

    targetRef.current.x += (pose.target[0] - targetRef.current.x) * factor;
    targetRef.current.y += (pose.target[1] - targetRef.current.y) * factor;
    targetRef.current.z += (pose.target[2] - targetRef.current.z) * factor;

    if (Math.abs(perspective.fov - pose.fov) > 0.05) {
      perspective.fov += (pose.fov - perspective.fov) * factor;
      perspective.updateProjectionMatrix();
    }

    // A small shake when the compressor kicks in — physical, never violent.
    if (ritual.machine.events.includes('compressor-start')) shake.current = 1;
    shake.current = Math.max(0, shake.current - delta * 2.2);
    if (shake.current > 0 && !settings.reducedMotion) {
      const s = shake.current * 0.006;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
    }

    camera.lookAt(targetRef.current);

    if (onFrame && typeof performance !== 'undefined') onFrame(performance.now() - frameStart);
  });

  const showStick = ritual.stage === 'roasting';
  const showAssembly = ritual.stage === 'assembling';
  const showSandwichOnTray = ritual.stage === 'reveal' && ritual.sandwich !== null;
  const showSandwichInHand = (ritual.stage === 'eating' || ritual.stage === 'after') && ritual.sandwich !== null;
  const embers = isEmberBed(ritual.fire);

  const px = Math.cos(anchorBearing.current);
  const pz = Math.sin(anchorBearing.current);

  return (
    <>
      <Campsite
        seed={seedNumber}
        weather={ritual.weather}
        // The hour the simulation is actually at. Six hours of real sky run
        // across a session and, until this line, none of it reached the screen.
        sky={ritual.stargazing.sky}
        settings={settings}
        // The environment's own draw distance, capped by the quality tier so
        // a generous site cannot blow the budget on a weak device.
        drawDistance={Math.min(qualitySettings.drawDistance, environment?.scene.drawDistanceM ?? 30)}
        {...(environment ? { environmentId: environment.id, clearDistance: environment.scene.drawDistanceM } : {})}
        // The world is drawn at least as far as it can be walked.
        walkableRadius={walkable.radius}
        fuelPatches={ritual.gathering.patches}
        landmarks={ritual.landmarks}
        curios={ritual.curios}
        onLookCloser={(secretId) => touchIfInReach(`look:${secretId}`)}
        onVisitLandmark={(id) => {
          // Reachable only from where you are standing, for the same reason
          // the firewood is: a tap on something across the clearing is a walk.
          const landmark = ritual.landmarks.find((l) => l.id === id);
          if (!landmark) return;
          const reach = landmark.kind === 'natural' ? 2 : 1.5;
          if (Math.hypot(player.position.x - landmark.x, player.position.z - landmark.z) > reach) return;
          const met = visitLandmark(ritual, id);
          if (!met) return;
          if (met.telling) store.setNotice(met.telling);
          store.touch();
        }}
        onGather={(patchId) => {
          /*
           * Same act as reaching for it on foot — but only if you are on foot
           * and there.
           *
           * A tap on a stick across the clearing is a *walk*, the same as a
           * tap on the fire is. Without this check it was also a pickup, so
           * the armful filled itself on the way over and the walk that was
           * meant to be the cost of the wood cost nothing at all.
           */
          const patch = patchAt(ritual.gathering, patchId);
          if (!patch) return;
          if (Math.hypot(player.position.x - patch.x, player.position.z - patch.z) > GATHER_REACH) return;
          const result = gatherFuel(ritual, patchId);
          if (result.full) store.setNotice('Your arms are full. Take it back to the fire first.');
          else if (result.empty) store.setNotice('Nothing left here worth carrying.');
          else if (result.taken) store.setNotice(result.introduction ?? describeArmful(ritual.gathering));
          store.touch();
        }}
        onTakeWood={(woodId) => {
          tendFire(ritual, { type: 'add-log', woodId });
          /*
           * The wood introduces itself, once, as you put it on.
           *
           * Which log you take has always decided how the next ten minutes of
           * fire behave -- pine catches from almost nothing and leaves almost
           * nothing, mesquite will not light on a cold fire and leaves a bed
           * worth roasting over -- and the player was never told any of it. The
           * line is sensory rather than numeric on purpose: the point is to end
           * up knowing that the heavy dark one makes the better coals, and to
           * know it from having handled it rather than from having read a burn
           * rate off a panel.
           */
          const wood = WOOD_TYPES[woodId];
          if (wood) store.setNotice(`${wood.label}. ${wood.note}`);
          store.touch();
        }}
        {...(walkable.basin ? { basin: walkable.basin } : {})}
        {...(wood ? { wood } : {})}
        {...(environment
          ? {
              palette: {
                ground: environment.scene.nightPalette.ground,
                foliage: environment.scene.nightPalette.foliage,
                fog: environment.scene.fog.colour,
                sky: environment.scene.nightPalette.zenith,
              },
              // Which wood this campsite offers, in the order the pile shows it.
              fuelIds: environment.fuel.sources.map((source) => source.woodId),
              understorey: undergrowthKits,
              keepOut,
            }
          : {})}
      />

      <Radio
        radio={ritual.radio}
        settings={settings}
        campsiteSeed={state.campsiteSeed}
        position={LAYOUT.radio}
        rotationY={-0.7}
        onTouch={touchIfInReach}
      />

      {/* The water, where the manifest actually has any. Absent entirely at a
          salt flat, a mesa or a rail siding. */}
      <Shore
        ritual={ritual}
        settings={settings}
        walkable={walkable}
        waterColour={environment?.scene.nightPalette.water ?? null}
        environmentId={environment?.id}
        quality={quality}
        onTouch={touchIfInReach}
      />

      {/* The named constellations, at the real altitude and azimuth for the
          session's date, and whatever is streaking across them. */}
      <NightSky ritual={ritual} still={settings.reducedMotion} />

      {/* The torch. One spot light, and only while it is lit. */}
      <Torch
        torch={ritual.torch}
        player={player}
        settings={settings}
        restPosition={LAYOUT.torch}
        onTouch={touchIfInReach}
      />

      <Wildlife ritual={ritual} settings={settings} walkable={walkable} />

      <Fire
        fire={ritual.fire}
        settings={settings}
        maxParticles={qualitySettings.maxParticles}
        /*
         * The fire casts only on `high`, not wherever shadows are on at all.
         *
         * A point light's shadow is a cube: six faces, so the whole scene is
         * re-rendered six times for it. Measured, turning this on took the
         * worst-case sweep from about 74 draw calls to 232 against a budget of
         * 133 — it is the single most expensive thing added this session, and
         * it was added for a good reason (a campfire is the only light at
         * night, and nothing in the clearing had a shadow) but not a good
         * enough one to spend three times the frame on.
         *
         * On `high` only, and the tier is the whole point.
         *
         * ARCHITECTURE §10 budgets 120 draw calls **on the mid tier**, in as
         * many words, and `probeQualityTier` picks a tier from the device's
         * cores and memory. The measurement that got this turned off in the
         * first place was taken with the trees still casting into the sun's
         * shadow map, and I wrote at the time that gating to `high` "did not
         * help, because the tier the budget is measured at is `high`". That
         * was wrong: this runner has four cores, so the probe returns `mid`,
         * the gate was working, and the whole of the 238-to-89 improvement
         * came from the wood no longer casting. Two changes at once and the
         * credit went to the wrong one.
         *
         * So the fire may cast on `high` without touching the budget §10
         * actually states — high-tier hardware pays for high-tier shadows —
         * and a campfire being the only light in a clearing at night is worth
         * paying for there. `mid` and `low` keep the sun's directional shadow,
         * which is one pass rather than a cube's six.
         */
        shadows={quality === 'high'}
        onWorkBed={({ x, z, inward }) => {
          if (!atThePit(player)) return;
          /*
           * Which way your hand went, and what is in the other one.
           *
           * Swept inward, you are pulling ash over the coals: that is banking,
           * and it is the answer to rain coming and to going to bed. Raked
           * outward — or just poked — you are opening the bed back up. And if
           * your arms are full of wood, touching the fire means putting a
           * piece down exactly where you pointed. No modes, no controls: the
           * gesture and your hands say everything.
           */
          if (inward > BANK_SWEEP) {
            tendFire(ritual, { type: 'bank' });
            store.setNotice('Ash over the coals. They will keep.');
          } else if (ritual.gathering.armful.length > 0) {
            const before = describeArrangement(ritual.fire);
            if (layFuel(ritual, { spot: { x, z } })) {
              const after = describeArrangement(ritual.fire);
              store.setNotice(after !== before ? arrangementNote(after) : describeArmful(ritual.gathering));
            }
          } else {
            tendFire(ritual, { type: 'rake' });
          }
          store.touch();
        }}
        onMoveLog={(logId, x, z) => {
          if (!atThePit(player)) return;
          /*
           * A tepee and the same three logs raked flat looked alike under the
           * flames, and the vocabulary written for exactly this — "It draws
           * like a chimney." — was exported and read by nobody. Said when the
           * arrangement changes, and only then.
           */
          const before = describeArrangement(ritual.fire);
          tendFire(ritual, { type: 'move-log', logId, spot: { x, z } });
          const after = describeArrangement(ritual.fire);
          if (after !== before) store.setNotice(arrangementNote(after));
          store.touch();
        }}
        canTouch={() => atThePit(player) && handsFreeForTheFire(ritual.stage)}
        {...(environment ? { glow: environment.scene.nightPalette.fireGlow } : {})}
        {...(grabbedFuelRef ? { grabbedRef: grabbedFuelRef } : {})}
      />

      <group position={LAYOUT.machine} rotation={[0, LAYOUT.machineRotation, 0]}>
        <Machine
          machine={ritual.machine}
          settings={settings}
          onAction={(action) => {
            // Synchronous: a control the player physically operates must
            // respond within the same frame (ARCHITECTURE §10).
            operateMachine(ritual, action);
            store.touch();
          }}
          hintEnabled={ritual.stage === 'machine' || ritual.stage === 'reveal'}
        />
      </group>

      {/* The bag of marshmallows — where roasting begins */}
      <group position={[LAYOUT.assemblyTable[0] - 0.16, LAYOUT.assemblyTable[1] + 0.02, LAYOUT.assemblyTable[2] - 0.16]}>
        <mesh
          material={marshmallowBagMaterial}
          castShadow
          onClick={(event) => {
            event.stopPropagation();
            if (ritual.nightOver) store.setNotice(describeTooEarly());
            else if (ritual.stage === 'at-fire' || ritual.stage === 'after') {
              beginRoasting(ritual);
              store.touch();
            }
          }}
          onPointerOver={() => {
            if (typeof document !== 'undefined') document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            if (typeof document !== 'undefined') document.body.style.cursor = 'auto';
          }}
        >
          <boxGeometry args={[0.11, 0.07, 0.08]} />
        </mesh>
      </group>

      {showStick && (
        <RoastingStick
          marshmallow={ritual.marshmallow}
          settings={settings}
          stickRef={stickRef}
          logs={ritual.fire.logs}
          ours={stickIsOurs}
        />
      )}

      {showAssembly && <AssemblyTable assembly={ritual.assembly} settings={settings} position={LAYOUT.assemblyTable} />}

      {/* The s'more on the tray, from the moment it is put in until the door
          opens on what it became. Visible through the smoked window while the
          machine works on it. */}
      {ritual.stage === 'machine' && ritual.machine.stage !== 'idle' && (
        <group position={machineToWorld([0, 0.372, 0.14])} rotation={[0, LAYOUT.machineRotation, 0]}>
          <PlacedStack components={ritual.assembly.components} settings={settings} scale={0.85} />
        </group>
      )}

      {showSandwichOnTray && ritual.sandwich && (
        <group
          position={machineToWorld([0, 0.372, 0.14])}
          /*
           * Picked up by taking hold of it and lifting.
           *
           * `onPointerDown` and not `onClick`, because a click is a press and a
           * release in the same place and this is a *lift*: the hand closes on
           * it and it comes away.
           *
           * The capture below is the thing this comment already claimed and the
           * code did not do. Without it `onPointerMove` only arrives while the
           * cursor is still over the sandwich, so a lift has to travel 34 px
           * without leaving an object that is about 30 px tall on screen — it
           * worked only because the composed shot this replaces framed the
           * sandwich enormous. The first frame of the reveal from a standing
           * body made it small enough to expose the bug, which is a fair
           * description of what a smaller screen would have done anyway.
           */
          onPointerDown={(event) => {
            event.stopPropagation();
            liftFrom.current = { x: event.clientX, y: event.clientY };
            try {
              (event.target as Element | null)?.setPointerCapture(event.pointerId);
            } catch {
              // Capture is a convenience; the lift still works while the
              // pointer happens to stay over the sandwich.
            }
          }}
          onPointerMove={(event) => {
            const from = liftFrom.current;
            if (from === null) return;
            // Far enough that a tap on it is not a lift, close enough that
            // nobody has to drag it across the room.
            if (Math.hypot(event.clientX - from.x, event.clientY - from.y) < 34) return;
            liftFrom.current = null;
            onLiftSandwich?.();
          }}
          onPointerUp={(event) => {
            liftFrom.current = null;
            try {
              (event.target as Element | null)?.releasePointerCapture(event.pointerId);
            } catch {
              /* Nothing was captured. */
            }
          }}
        >
          <Sandwich sandwich={ritual.sandwich} bite={null} settings={settings} />
        </group>
      )}

      {/*
        In your hand, and following it.

        Positioned in the frame loop rather than from a prop: a React render
        happens when the store says something changed, and a thing you are
        holding has to keep up with your feet, not with the store.

        One group for the hand and the s'more. They were two, placed by two
        sums that had to agree, and the s'more turned on the spot above the
        knuckles like something in a shop window.

        The hand is not cast into the shadow map: this close, its shadow lands
        on the lens and on nothing a player would want to see.
      */}
      {showSandwichInHand && ritual.sandwich && handGeometry && (
        <group ref={heldRef} name="held">
          <mesh ref={handRef} name="hand" geometry={handGeometry} material={handMaterial} castShadow={false} />
          {/* A quarter turn, so side 0 is the near one and its key light is on
              the side the player is looking at. And stood up straight: a stack
              that leans on a tray has a thumb under it here. */}
          <group rotation={[0, Math.PI / 2, -ritual.sandwich.appearance.lean]}>
            <Sandwich
              sandwich={ritual.sandwich}
              bite={ritual.bite}
              bites={bitesDrawn}
              settings={settings}
              turnedRef={inFingersRef}
              {...(onBite === undefined ? {} : { onBite })}
            />
          </group>
        </group>
      )}

      {/*
        And on the ground, where you left it.

        Drawn from the record the offering carries rather than from a generic
        prop, because it is the s'more you made: the same browning, the same
        crooked stack, the same chocolate. A placeholder here would quietly
        undo the whole reason the ritual bothers to derive an appearance.

        Set down flat and not spinning — it is sitting in the duff, not being
        presented — and it disappears the moment something takes it.
      */}
      {ritual.offering && (
        <group name="offering" position={[ritual.offering.x, 0.02, ritual.offering.z]}>
          <Sandwich sandwich={ritual.offering.sandwich} bite={null} settings={settings} />
        </group>
      )}

      {/* Ember glow reflected on the ground: a quiet cue that the coals are
          ready, which is the roasting discovery the spec wants unlabelled. */}
      {embers && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
          <circleGeometry args={[0.9, 16]} />
          <meshBasicMaterial color={0xff5f18} transparent opacity={0.06} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}



/** A neck's limit, and far enough from the pole that the horizon cannot spin. */
function clampPitch(pitch: number): number {
  return pitch < -1.45 ? -1.45 : pitch > 1.45 ? 1.45 : pitch;
}

/**
 * How hard the frame is closing in, handed to CSS rather than to React.
 *
 * This changes every frame, and a `useState` that changes every frame re-runs
 * the whole HUD sixty times a second to move one gradient. A custom property
 * on the root element is read by the compositor, costs nothing, and is exactly
 * as testable — so the write is gated on a visible change and otherwise the
 * DOM is not touched at all.
 */
function publishVignette(last: { current: number }, value: number): void {
  if (typeof document === 'undefined') return;
  const next = Math.round(value * 100) / 100;
  if (next === last.current) return;
  last.current = next;
  document.documentElement.style.setProperty('--motion-vignette', String(next));
}
