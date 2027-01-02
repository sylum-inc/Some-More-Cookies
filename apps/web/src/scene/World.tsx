/**
 * The world: scene composition, camera direction, and the simulation loop.
 *
 * The simulation is advanced here on a fixed timestep and read directly by
 * scene components each frame. React is not in the hot path — re-rendering a
 * component tree at 60 Hz to move a marshmallow would blow the entire frame
 * budget on reconciliation.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addAfterEffect, addEffect, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  advance,
  animalsPresent,
  bearingFromFire,
  clamp,
  clamp01,
  createClock,
  createPlayer,
  createWorld,
  angleDelta,
  describeArmful,
  describeTooEarly,
  distanceFromFire,
  eyePosition,
  footing,
  gatherFuel,
  LOCOMOTION,
  lookInto,
  nowAt,
  offered,
  overTo,
  pointedAt,
  reachesMachine,
  visitLandmark,
  sandwichHeight,
  terrainHeight,
  lookDirection,
  lookAtSky,
  pointTorch,
  putHandsDown,
  putBackRegister,
  isReading,
  isListening,
  leaveTheWall,
  standsAt,
  setPresence,
  SHEET,
  SHELF,
  TUB,
  fromTheTub,
  inTheTub,
  standFromSeat,
  lieBack,
  climbOut,
  isClimbing,
  stanceTarget,
  stopLooking,
  leanIn,
  SIM_DT,
  seatOf,
  type Climb,
  stepPlayer,
  vec3,
  WOOD_TYPES,
  type Interactable,
  type MoveIntent,
  type PlayerState,
  type PresenceInput,
  type RitualStage,
  type RitualState,
  type MothSheetState,
  type ShadowPlayState,
  type RockPool,
  type WalkableWorld,
  tonightsUndergrowth,
  isUp,
  stepOffRail,
  walkTheRail,
  type RailEvent,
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
import { getEnvironment, inTurns } from '@somemore/content';
import {
  BENCH_STAND,
  LAYOUT,
  LITTER_TO_M,
  benchToWorld,
  campFurniture,
  hashSeed,
  machineStand,
  machineToWorld,
} from './layout.js';
import type { Campground } from './campground.js';
import type { Planting } from './undergrowth.js';
import { isPlantedAsWood } from './wood.js';
// Re-exported because half the app imports them from here and the split is a
// tidying, not a change of address.
export { LAYOUT, machineToWorld, hashSeed, campFurniture };
import { Campsite } from './Campsite.js';
import { Fire } from './Fire.js';
import { Machine } from './Machine.js';
import { Bench } from './Bench.js';
import { LooksForIt } from './astray.js';
import { benchEyeInWorld, overBench } from './bench.js';
import { Carried } from './Carried.js';
import { LAST_LOOK_S } from './carry.js';
import { Crumbs } from './Crumbs.js';
import { LeftOut } from './LeftOut.js';
import { createCrumbs, shed } from './crumbs.js';
import { Finds } from './Finds.js';
import { Seen, aimAt, awayFrom, downTo, facesIt, findsOn, footOf, hasLeftFind, isBelow, leftOn, lensOn, stanceFor, takes, upIt, type Free, type PlacedFind } from './finds.js';
import { feetOn, footOn, stepLadder, type OnLadder } from './ladder.js';
import { LISTENING_FOV, POOL_FOV, SHADOW_FOV, SHEET_FOV, STAGE_STANCE, approachFor, focusFor, isAnchored, isAtTheJob, lensFor, nearEnough } from './framing.js';
import { isBehindATrunk, litBy, seenBy } from './happenings.js';
import { closeEyes, createBlink, holdsStill, standsOnTheWay, stepBlink } from './blink.js';
import { HELD_OUT, HELD_TO_EAT, asideFor, holdPointFor } from './hold.js';
import { HandLights, HandLitContext, type HandLit } from './HandLights.js';
import { RoastingStick, Sandwich } from './RitualObjects.js';
import {
  createCameraMotion,
  heldSwingOf,
  NO_SWING,
  rightOf,
  shakeCamera,
  stepCameraMotion,
  type HeldSwing,
} from './cameraMotion.js';
import { ON_THE_TRAY } from '../render/chamber.js';
import { drawnTerrainHeight, onTheLitter, terrainGridFor } from '../render/geometry.js';
import { createHandGeometry, HELD_TURN, handTexture } from '../render/hand.js';
import { atMouth, createArm, stepArm, wristDrift } from './arm.js';
import { heldFrom, layStick, placeStick, roastEye, stickLie } from './roast.js';
import { overWood } from '../render/firewood.js';
import { OtherRadio, Radio } from './Radio.js';
import { otherSetOn } from './radios.js';
import { Moths } from './Moths.js';
import { Wildlife } from './Wildlife.js';
import { Shore } from './Shore.js';
import { RodInTheHand, useKitMaterial } from './Rod.js';
import { Torch } from './Torch.js';
import { CallingHands } from './Calling.js';
import { WhistlingHands } from './Whistle.js';
import { OnTheRungs } from './Ladder.js';
import { ArmsOut } from './Rail.js';
import { ShadowPlay } from './ShadowPlay.js';
import { hasLeftShadows, headBefore, lookBefore, seatFor, settledAt } from './shadowplay.js';
import { Listening } from './Listening.js';
import { facingAlong, foldAt, headAtWall, HEAD_TILT, lookAlong, upToWall, wallId } from './listening.js';
import { CHAIR, dugOut } from './line.js';
import { downTheLine, feetUp, headInChair, headUp, onTheChair, theRestOfIt } from './rail.js';
import { since } from '../state/log.js';
import { Register } from './Register.js';
import { hasLeftSeat, headAtSeat, overTheBook, registerId, satDown, seatToRead, type ReadingSeat } from './register.js';
import { PoolHand } from './PoolHand.js';
import { Soak } from './Soak.js';
import { besideTub, canReachTub, headOverTub, sitsIn, tubId, upToTub } from './soak.js';
import { TidePools } from './TidePools.js';
import { ME, type Tracks } from './tracks.js';
import { asDrawn, standLandmarks } from './landmarks.js';
import { LEFT_IT_M, besidePool, downAt, headOver, poolNamed } from './pools.js';
import { seen } from './said.js';
import { MothSheet } from './MothSheet.js';
import { backFromSheet, canReachSheet, hasLeftSheet, headAtSheet, isAtSheet, onSheet, upAtSheet, upToSheet, worthSeeing } from './mothsheet.js';
import { NightSky } from './NightSky.js';
import { reclineLift, skyAzimuth } from './skyAim.js';
import { floorByDay } from './skylines.js';
import type { Vec3 } from '@somemore/sim';
import { arrangementNote, describeArrangement } from '@somemore/sim';
import { MARSHMALLOW_OBJECT_ID } from '../net/authority.js';
import { weatherLook } from '../render/daylight.js';
import { QUALITY, type QualityTier } from '../render/ps1.js';
import { createPs1Material } from '../render/ps1.js';
import { sideAt } from '../render/smore.js';
import { isAPage, madeBy, type AppState, type Store } from '../state/store.js';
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

/** As a cosine: this near to straight in front of them, nobody turns their head to see a thing. */
const LOOKING_AT_IT = 0.8;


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
 * out, and the note it produced was "levitation". A third of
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

const biteEye = vec3(0, 0, 0);

function biteFraming(player: PlayerState, out: [number, number, number]): [number, number, number] {
  const eye = eyePosition(player, biteEye);
  // The fire is the campsite's origin, and is the only fixed light out here.
  const toFire = Math.atan2(-eye.z, -eye.x);
  const bearing = toFire + BITE_BEARING_OFF_FIRE;
  out[0] = eye.x + Math.cos(bearing) * HELD_OUT.reach;
  out[1] = eye.y - HELD_OUT.below;
  out[2] = eye.z + Math.sin(bearing) * HELD_OUT.reach;
  return out;
}

/** How close the marshmallow has to come to somebody, and for how long, to be offered. */
const HOLD_OUT_M = 1.0;
const HOLD_OUT_SECONDS = 0.6;
/** How quickly the head goes down over the coals and comes back up, per second. */
const LEAN_RATE = 3.2;
/** A player who is mid-interaction takes no movement input. */
/**
 * Movement ignored, posture still honoured.
 *
 * Replaces a frozen empty intent: the hands-busy stages must still be able to
 * kneel, so the one field that is not movement has to get through. Reused
 * rather than rebuilt so no frame allocates.
 */
const restingIntent: MoveIntent = {};

/** Whether they are turning their head themselves: a drag, or a key that is down. */
const isLooking = ({ look, lookRate }: MoveIntent): boolean =>
  Boolean(look && (look.yaw !== 0 || look.pitch !== 0)) || Boolean(lookRate && (lookRate.yaw !== 0 || lookRate.pitch !== 0));

/**
 * Less than this and it is a glance or half a step, which goes by itself
 * whoever it is. More, and somebody who is not to be swung about blinks.
 */
const A_GLANCE = { radians: 0.2, metres: 0.35, upM: 0.25, degrees: 8 } as const;
/** No walk the game sends anybody on takes them longer than this. */
const LONGEST_WALK = 15 / SIM_DT;

/**
 * Reused presence and places buffers.
 *
 * `setPresence` copies out of these, so nothing here allocates per frame —
 * ARCHITECTURE §10's "zero per-frame allocation in simulation hot paths".
 */
const presenceScratch: Partial<PresenceInput> = {};
const placesScratch: string[] = [];
const inSightScratch: string[] = [];
const watchedScratch: string[] = [];
const litScratch: string[] = [];
const NOTHING: readonly string[] = [];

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

/** Where a camera that nobody is carrying is, and what it is pointed at. */
interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

/**
 * Walking in along the trail: the opening image of the whole thing, and the one
 * place a scripted camera is honest. After it the camera is the player's own
 * eyes and never leaves them.
 */
function arrivalPose(t: number): CameraPose {
  const start = LAYOUT.trailStart;
  const end: [number, number, number] = [
    Math.cos(LAYOUT.playerBearing) * 2.4,
    1.55,
    Math.sin(LAYOUT.playerBearing) * 2.4,
  ];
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

export interface WorldProps {
  store: Store;
  /**
   * How things were when whoever asks for this was drawn, and so the state that
   * `campground` is of. The canvas draws this again by itself when it changes
   * size, and before it has been given anything new: what it reads in the store
   * then is the next campsite, on the ground of the last one.
   */
  state: AppState;
  roastControl: RoastController;
  quality: QualityTier;
  /**
   * After every frame, once it has been handed over to be drawn.
   *
   * `gapMs` is how long since the one before it began. `costMs` waits for the
   * drawing to be finished, which stops everything else, and says how long the
   * whole frame took.
   */
  onFrame?: (gapMs: number, costMs: () => number) => void;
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
  /** Where on the page there is nothing over that. */
  freeRef?: React.RefObject<Free | null>;
  /** What is holding a finger in a rock pool, or a hand in the box, that is not a finger: a key, or a button. */
  dippingRef?: React.RefObject<number | 'key' | null>;
  /** The plug of a box of water, by its chain. */
  onPlug?: () => void;
  /** Something they have just put down. Taken, and looked at once. */
  glanceRef?: React.MutableRefObject<{ x: number; z: number } | null>;
  /** What is standing at the campsite, and the walkable world derived from it. */
  campground: Campground;
  /** Where everybody's feet have been. */
  tracks: Tracks;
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
  onFootfall?: (weight: number, on?: 'iron') => void;
  /** Lightning, and how near. */
  onStrike?: (near: number) => void;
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
  /**
   * Whether the press going on is on the SM-01. Written here, on the way down,
   * and read when it turns out to have been a tap.
   */
  onTheMachineRef?: React.MutableRefObject<boolean>;
  /** And on the s'more in their hand: which side of it, and whose press. */
  onTheSmoreRef?: React.MutableRefObject<{ side: number; pointerId: number } | null>;
}

export function World({
  store,
  state,
  roastControl,
  onLiftSandwich,
  quality,
  onFrame,
  arrivalRef,
  onSimStep,
  player,
  intentRef,
  inspectingRef,
  freeRef,
  dippingRef,
  onPlug,
  glanceRef,
  campground,
  tracks,
  onReachChange,
  onFootfall,
  onStrike,
  onUse,
  grabbedFuelRef,
  onTheMachineRef,
  onTheSmoreRef,
}: WorldProps): React.ReactElement {
  const { camera, gl, size } = useThree();
  const clock = useMemo(() => createClock(), []);
  const ritual = state.ritual;
  const settings = state.render;
  const qualitySettings = QUALITY[quality];
  const { world: walkable, wood, keepOut, stones, fallen, astray } = campground;
  const [plantings, setPlantings] = useState<readonly Planting[]>([]);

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
  /*
   * Whose the one being made is.
   *
   * `ritual.stage` is what this player is in the middle of, and all of what
   * their body does goes by it: kneeling, walking up to a task, turning to look
   * at it, narrowing the lens. There is only one s'more in the making, though,
   * and everybody at a shared fire can see it. `ritual.making` is how far along
   * that is, and it is drawn by that, in the hands of whoever is making it.
   */
  const maker = store.campfire?.maker ?? null;
  const ours = ritual.whose === 'ours';
  /** Whether there has been a picture yet. */
  const opened = useRef(false);
  /** Seconds since the s'more was finished, or for ever if it was not here. */
  const sinceBuilt = useRef(Infinity);
  /** What they are in the middle of, as far as where their head goes is concerned. */
  const handsOn = (): RitualStage => {
    // The top cracker has just gone on. Nobody looks away from that.
    if (ritual.stage === 'machine' && ritual.machine.stage === 'idle' && sinceBuilt.current < LAST_LOOK_S) {
      return 'assembling';
    }
    return ritual.stage;
  };
  /** Hands busy: the pointer drives the task, so movement intent is ignored. */
  const anchored = isAnchored(ritual.stage);
  /** Camera taken off the player entirely. Kneeling stages are deliberately not. */
  const lastReach = useRef<string | null>(null);
  /** Where a hand closed on the sandwich, while it is being lifted out. */
  const liftFrom = useRef<{ x: number; y: number } | null>(null);
  const lastStage = useRef<RitualStage>(ritual.stage);
  const lastDoing = useRef<RitualStage>(handsOn());
  /** The hand and the s'more in it, moved every frame as the one thing they are. */
  const heldRef = useRef<THREE.Group>(null);
  const stickRef = useRef<THREE.Group>(null);
  /** How far it is from the marshmallow to the hand it is in, when that is somebody else's. */
  const theirReach = useRef(0);
  /** How far the head has gone down over the coals, 0 to 1, and over the stump. */
  const lean = useRef(0);
  const bend = useRef(0);
  /** And over a rock pool, or the side of a box of water, and where that puts the head. */
  const down = useRef(0);
  const lastOver = useRef<(() => Vec3) | null>(null);
  /** How far over their head is, with an ear to something. */
  const tilt = useRef(0);
  /** What they were last getting into or out of. */
  const lastClimb = useRef<Climb | null>(null);
  /** How far that has taken the head, for whatever is held beside it: metres, and `w` how much of the way. */
  const leaningOut = useRef(new THREE.Vector4());
  /** Where the game is taking them just now, which is not a walk of their own. */
  const sentTo = useRef<Vec3 | null>(null);
  /** Off to where a job is done from, if there is such a place. */
  const setOff = (place: { x: number; z: number } | null): boolean => {
    if (place) player.moveTarget = sentTo.current = vec3(place.x, 0, place.z);
    return place !== null;
  };
  /** For somebody who has asked not to be swung about. See `blink.ts`. */
  const blink = useRef(createBlink());
  const lastBlink = useRef(-1);
  /** Everything the game was last asking of their head and their feet. */
  const lastAsked = useRef<readonly unknown[]>([]);
  /** Where along the trail they are standing, if they are not to be moved along it. */
  const onTheWay = useRef(0);
  /** How far back their head is, lying down: radians. */
  const tipped = useRef(0);
  const handRef = useRef<THREE.Mesh>(null);
  /** The s'more, which can be turned round in the fingers. */
  const inFingersRef = useRef<THREE.Group>(null);
  const arm = useRef(createArm());
  /** What has come off it, and as of which bite. */
  const crumbs = useMemo(createCrumbs, []);
  const lastShed = useRef(0);
  const crumbFrom = useMemo(() => new THREE.Vector3(), []);
  /** Where it was in the hand, for as long as it has been in one. */
  const heldAt = useRef<THREE.Vector3 | null>(null);
  const glanced = useRef<{ x: number; z: number } | null>(null);
  /** Where the radio was last frame: nowhere, while they had it with them. */
  const lastStands = useRef(ritual.radio.stands);
  /** The bites that can be seen in it: a bite shows once it has reached the mouth. */
  const [bitesDrawn, setBitesDrawn] = useState(ritual.bite.bites);
  const showSandwichInHand = (ritual.stage === 'eating' || ritual.stage === 'after') && ritual.sandwich !== null;
  // The one that they have, or are about to: the hand is made to fit while it is still on the tray.
  const toHold = showSandwichInHand ? ritual.sandwich : ritual.onTray;
  const heldHeight = toHold ? sandwichHeight(toHold) : null;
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
  /** The rock pool they are down beside, if they are. */
  const poolBeside = (): RockPool | null => {
    const pool = poolNamed(ritual, inspectingRef?.current ?? null);
    return pool === null ? null : ritual.tidepools!.pools[pool]!;
  };
  /** The sheet, if it is that they have their nose to. */
  const sheetBefore = (): MothSheetState | null => (isAtSheet(ritual, inspectingRef?.current ?? null) ? ritual.mothSheet : null);
  /** Their hands, if they are holding them up to the fire. */
  const handsUp = (): ShadowPlayState | null => (ritual.shadowPlay?.being ? ritual.shadowPlay : null);
  /** Where they sit with the book out of the tin, at the one campsite that has one, and whether they have it out. */
  const readingSeat = useMemo(() => (ritual.register && walkable.basin ? seatToRead(ritual, walkable.basin.bearing) : null), [ritual, walkable]);
  const reading = (): ReadingSeat | null => (isReading(ritual) ? readingSeat : null);
  /** The fold that has a wall to listen to, at the one campsite that has one. */
  const fold = useMemo(() => foldAt(ritual), [ritual]);
  /** How much has been seen of each of the small things there are to find. */
  const seenOf = useRef(new Seen());
  /** And what they have seen of the one that is further on than it is. */
  const looksForIt = useRef(new LooksForIt());
  /** Which of them they are down at. */
  const findBefore = (): PlacedFind | null => finds.find(({ id }) => id === (inspectingRef?.current ?? null)) ?? null;
  /** The ladder they are on, if what they are on is a ladder. */
  const ladder = useRef<OnLadder | null>(null);
  const footWasOn = useRef(0);
  /** Whether there is any of one still to go, up it or down it. */
  const hasRungsToGo = (): boolean => {
    const [find, on] = [findBefore(), ladder.current];
    return find?.rungs ? on?.id !== find.id || on.up < find.rungs.many : on !== null;
  };
  /** Which of them is before their eyes. What is up a ladder is not that until they are, and not while they look at the view. */
  const findAtHand = (): PlacedFind | null => {
    const find = findBefore();
    return find && (!find.rungs || (downTo(find, player) > 0 && facesIt(find, player))) ? find : null;
  };
  /** Up from it. */
  const leaveFind = (): void => {
    if (inspectingRef) inspectingRef.current = null;
    stopLooking(ritual);
  };
  /** Back to where the whole of it can be seen from, and looking at it. */
  const standBackFrom = (sheet: MothSheetState): void => {
    const [to, look] = [backFromSheet(sheet, player), onSheet(sheet, SHEET.middle, groundAt(sheet.x, sheet.z))];
    if (setOff(to)) {
      player.goingTo = vec3(...look);
      delete intentRef.current.target;
    } else lookGoal.current = look;
  };
  /** What there is to bend down over, or up close to, and how far they are to be: 0 to 1. */
  const bentOver = (doing: RitualStage): { readonly head: () => Vec3; readonly much: number } | null => {
    if (doing === 'roasting' || doing === 'assembling') return null;
    const pool = poolBeside();
    if (pool) return { head: () => headOver(player, pool), much: downAt(player, pool) };
    const sheet = sheetBefore();
    if (sheet) return { head: () => headAtSheet(sheet, player, groundAt(sheet.x, sheet.z)), much: upAtSheet(sheet, player) };
    const find = findBefore();
    if (find) return { head: () => find.eye, much: downTo(find, player) };
    const hands = handsUp();
    if (hands) return { head: () => headBefore(hands, player.position.y), much: settledAt(hands, player) };
    const seat = reading();
    if (seat) return { head: () => headAtSeat(seat, groundAt(seat.head.x, seat.head.z)), much: satDown(seat, player) };
    if (fold && isListening(ritual)) {
      const listening = ritual.listening!;
      return { head: () => (listening.ear ? headAtWall(listening, fold, groundAt, size.width / size.height, wallEye.current) : wallEye.current), much: upToWall(listening, fold, player) };
    }
    if (ritual.rail && onTheChair(player)) return { head: () => headInChair(groundAt), much: 1 };
    const { soak } = ritual;
    // A hand in it from beside it, and not from in it.
    return soak?.hand && !player.climb ? { head: () => headOverTub(player, soak), much: 1 } : null;
  };
  /** Where the head is going to be for this, not where the neck is. */
  const eyeAt = (doing: RitualStage): Vec3 => {
    if (doing === 'roasting') return roastEye(bearingFromFire(player));
    const over = bentOver(doing);
    // On the way up a ladder they look up at what is at the top of it, from where they have got to.
    if (over && (over.much > 0 || !findBefore()?.rungs)) return over.head();
    if (doing !== 'assembling') return eyePosition(player, eyeScratch);
    const [x, y, z] = benchEyeInWorld(size.width / size.height);
    eyeScratch.x = x;
    eyeScratch.y = y;
    eyeScratch.z = z;
    return eyeScratch;
  };
  /** How wide a view they have of whatever they are doing. */
  const lensNow = (doing: RitualStage): number => {
    const find = bentOver(doing) && findAtHand();
    if (find) return lensOn(find, size, freeRef?.current ?? null, seenOf.current.of(find.id), settings.reducedMotion);
    const closeTo = poolBeside() ? POOL_FOV : ritual.mothSheet?.close ? SHEET_FOV : handsUp() ? SHADOW_FOV : isListening(ritual) ? LISTENING_FOV : undefined;
    return lensFor(doing, size.width / size.height, ritual.stargazing.binoculars, closeTo);
  };
  const isSent = (): boolean => player.moveTarget !== null && player.moveTarget === sentTo.current;
  /** Whether all of what is being asked of them comes to more than a glance. */
  const isFar = (doing: RitualStage): boolean => {
    // Off it or not, it is back down a ladder first.
    if (hasRungsToGo()) return true;
    // Off somewhere of their own accord, they are not being sent anywhere.
    const { move } = intentRef.current;
    if (!anchored && (move?.forward || move?.strafe || (player.moveTarget && !isSent()))) return false;
    if (isClimbing(player)) return true;
    if (Math.abs(lensNow(doing) - (camera as THREE.PerspectiveCamera).fov) > A_GLANCE.degrees) return true;
    if (Math.abs(reclineLift(ritual) - tipped.current) > A_GLANCE.radians) return true;
    if (Math.abs(stanceTarget(player) - player.stance) * LOCOMOTION.eyeHeight > A_GLANCE.upM) return true;
    if (Math.abs((bentOver(doing)?.much ?? 0) - down.current) > 0.5) return true;
    if (isSent() && Math.hypot(sentTo.current!.x - player.position.x, sentTo.current!.z - player.position.z) > A_GLANCE.metres) return true;
    const goal = lookGoal.current;
    if (!goal) return false;
    const eye = eyeAt(doing);
    const [dx, dy, dz] = [goal[0] - eye.x, goal[1] - eye.y, goal[2] - eye.z];
    return Math.hypot(angleDelta(player.facing, Math.atan2(dz, dx)), Math.atan2(dy, Math.hypot(dx, dz)) - player.pitch) > A_GLANCE.radians;
  };
  /** Somebody who is not to be swung about blinks, if they have just been asked to do anything new. */
  const blinkIfSent = (doing: RitualStage): void => {
    if (!settings.reducedMotion) return;
    const asked = [doing, lensNow(doing), lookGoal.current, sentTo.current, player.climb, player.seated, ritual.stargazing.posture, bentOver(doing) !== null];
    const before = lastAsked.current;
    lastAsked.current = asked;
    if (asked.some((one, i) => one !== before[i]) && isFar(doing)) closeEyes(blink.current);
  };
  /**
   * And their eyes are shut, so they are where they were being sent.
   *
   * By going there, only all at once: it is the place the walk would have ended
   * in. Whatever their hands are asking for meanwhile waits until they can see.
   */
  const putThere = (moveBody: (dt: number) => void): void => {
    const { move, lookRate } = intentRef.current;
    Object.assign(intentRef.current, { move: undefined, look: undefined, lookRate: undefined });
    for (let i = 0; i < LONGEST_WALK; i += 1) {
      moveBody(SIM_DT);
      if (!lookGoal.current && !player.goingTo && !isSent() && !isClimbing(player) && !hasRungsToGo() && Math.abs(stanceTarget(player) - player.stance) < 0.002) break;
    }
    Object.assign(intentRef.current, { move, lookRate });
  };
  /** Eye height last step, so a look goal is not abandoned while the stance is still moving. */
  const lastEyeY = useRef(0);
  /** How the box was last frame, for the same. */
  const lastAtTub = useRef<{ readonly hand: boolean; readonly plugged: boolean } | null>(null);
  const lastAtSheet = useRef<{ readonly up: boolean; readonly stood: boolean } | null>(null);
  const lastHandsUp = useRef(false);
  const lastOnRail = useRef(false);
  const lastOnChair = useRef(false);
  const lastRailEvent = useRef<RailEvent | null>(null);
  const lastReading = useRef(false);
  /** Which way along the wall was last frame, with an ear to it, and where that had their head. */
  const lastAlong = useRef<number | null>(null);
  const wallEye = useRef(vec3());
  /** The curio being looked at last frame, so the head is aimed once and not every frame. */
  const lastInspected = useRef<string | null>(null);
  /** Which of the small things they were last turned to, what of the page was free for it, and how far up it; and whether they have looked somewhere of their own since. */
  const aimed = useRef<{ at: PlacedFind | null; free: Free | null; up: number; away: boolean }>({ at: null, free: null, up: 1, away: false });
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
  // Asked once, as they arrive: whoever keeps the tally does that when there is nobody about.
  const marked = useMemo(() => madeBy(ritual.machine.identity.serial, state.passport.entries), [ritual]);
  // The environment's own draw distance, capped by the quality tier so a
  // generous site cannot blow the budget on a weak device.
  const drawDistance = Math.min(qualitySettings.drawDistance, environment?.scene.drawDistanceM ?? 30);
  /** The ground as it is worked out, which is what everything that was built here stands on. */
  const groundAt = useCallback(
    (x: number, z: number): number => terrainHeight(x, z, walkable.seed, walkable.amplitude, walkable.basin),
    [walkable],
  );
  /** And as it is drawn, which is flat between one corner of it and the next. */
  const drawnGrid = useMemo(() => {
    const grid = terrainGridFor(walkable.seed, Math.max(drawDistance, walkable.radius), walkable.basin);
    return walkable.line ? dugOut(grid) : grid;
  }, [walkable, drawDistance]);
  /** What there is to find on the named things, standing on the ground as it is drawn; and what there is of what was found here before, for good. */
  const [finds, left, otherSet] = useMemo(() => {
    const standing = standLandmarks({
      environmentId: state.environmentId,
      seed: walkable.seed,
      radius: walkable.radius,
      basin: walkable.basin,
      ...asDrawn(drawnGrid),
      landmarks: ritual.landmarks,
      leftHere: ritual.leftHere,
      planOnly: true,
    });
    return [[...findsOn(standing, ritual.curios), ...campground.finds.filter(({ onATree }) => onATree)], leftOn(standing, ritual), otherSetOn(standing, ritual)] as const;
  }, [state.environmentId, walkable, drawnGrid, ritual.landmarks, ritual.curios, ritual.leftHere, campground.finds]);
  /**
   * How high a thing lies here: on the ground as it is drawn with the litter on
   * it, or on what is on that. Under the litter there are a good many crumbs,
   * which went out of sight as they came down.
   */
  const liesAt = useCallback(
    (x: number, z: number, from = player.position.y): number => {
      const ground = terrainHeight(x, z, walkable.seed, walkable.amplitude, walkable.basin);
      const top = footing(walkable, x, z, from);
      return top !== ground ? top : onTheLitter((ax, az) => drawnTerrainHeight(ax, az, drawnGrid), LITTER_TO_M)(x, z);
    },
    [walkable, drawnGrid, player],
  );
  /** And their radio: on the log, or wherever they have put it down. */
  const { stands, home } = ritual.radio;
  const radioAt = useMemo(() => stands && ([stands.x, stands === home ? stands.y : liesAt(stands.x, stands.z, stands.y), stands.z] as const), [stands, home, liesAt]);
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
  /** Which woods there are here, in the order the pile shows them. The same list each time, or it is another pile each time. */
  const fuelIds = useMemo(() => environment?.fuel.sources.map(({ woodId }) => woodId), [environment]);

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
    const inReach = lastReach.current === id;
    footwork(id, inReach);
    if (inReach) onUse?.(id);
  };

  /** The torch, wherever it is. Stood behind the sheet, it is taken back from beside that. */
  const touchTorch = (id: string): void => {
    const { torch, mothSheet } = ritual;
    if (!torch.stood || !mothSheet) touchIfInReach(id);
    else if (canReachSheet(mothSheet, player)) {
      footwork(id, true);
      onUse?.(id);
    } else footwork(ritual.options.world.mothSheet!.at, false);
  };

  /**
   * What their feet do about a thing they pressed.
   *
   * The finger lifts before it is a click, and by then the ground behind the
   * thing has been taken for where they want to go: picking the torch up off
   * the log walked them a metre and a half past it, and pressing the bear box
   * from over by the fire had them walking at the back of it from the front.
   * Within reach it is a hand, and nobody goes anywhere. From further off it is
   * the way over to it, and to it is as far as they go.
   */
  const footwork = (id: string, inReach: boolean): void => {
    // The whole of the glass is their hands then, or the stones, and whatever is behind the shadow is not what was pressed.
    if (handsUp() || reading() || isListening(ritual)) return;
    const intent = intentRef.current;
    const thing = walkable.interactables.find((it) => it.id === id);
    if (inReach) {
      intent.target = null;
      intent.sit = player.seated;
    } else if (id === tubId(ritual)) {
      // Whichever side of it they are on, round to the front, and up to it rather than within reach of it.
      const soak = ritual.soak!;
      const [to, water] = [besideTub(soak, player), inTheTub(soak, 0, 0)];
      const top = terrainHeight(soak.x, soak.z, walkable.seed, walkable.amplitude, walkable.basin) + TUB.fullM;
      intent.target = { ...vec3(to.x, 0, to.z), at: vec3(water.x, top, water.z) };
    } else if (thing) {
      intent.target = overTo(thing, player, walkable);
    }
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
    if (fire === null || !fire.joined) return;
    const mm = ritual.marshmallow.position;
    let near: { accountId: string; name: string } | null = null;
    for (const person of fire.roster.everyone) {
      if (!fire.canHandTo(person.accountId)) continue;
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
      store.report(seen(`you hold it out to ${near.name}`));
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
    player.climb = null;
  };

  /*
   * Timed from outside: from before anything has moved to after it is all drawn.
   *
   * This was a clock round the step below, which is a few milliseconds on any
   * device there is.
   */
  useEffect(() => {
    if (!onFrame) return undefined;
    const context = gl.getContext();
    const pixel = new Uint8Array(4);
    let began = 0;
    let gap = 0;
    const before = addEffect(() => {
      const now = performance.now();
      gap = began > 0 ? now - began : 0;
      began = now;
    });
    const after = addAfterEffect(() => {
      onFrame(gap, () => {
        // Reading one pixel back is the only question a graphics card cannot
        // answer until it has finished everything it was given.
        context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
        return performance.now() - began;
      });
    });
    return () => {
      before();
      after();
    };
  }, [gl, onFrame]);

  useFrame((_, delta) => {
    const aspect = size.width / size.height;
    tracks.follow(camera.position, Math.min(delta, 0.25));
    const opening = !opened.current;
    opened.current = true;
    if (ritual.stage === 'machine' && lastStage.current === 'assembling') sinceBuilt.current = 0;
    else sinceBuilt.current += delta;

    // --- A blink ---------------------------------------------------------
    /** Their eyes are shut, and this is the picture to put them there in. */
    const there = stepBlink(blink.current, delta);
    /** How much of the way something goes in this picture that gets there by itself. None, while they could see it. */
    const eased = (rate: number): number => (there ? 1 : holdsStill(blink.current) ? 0 : 1 - Math.exp(-rate * delta));
    publish('--motion-blink', lastBlink, blink.current.shut);

    if (ritual.stage === 'arriving') landed.current = false;
    else if (!landed.current) {
      // The last of the way in, and it is a blink like the rest of it.
      if (settings.reducedMotion && !opening && !there) closeEyes(blink.current);
      else {
        landed.current = true;
        landAtTheFire();
        // They came down the trail, and it shows.
        tracks.arrives(ME, player.position);
      }
    }

    // --- Simulation ------------------------------------------------------
    let jolt = 0;
    /** Their body, and which way it is turned. */
    const moveBody = (dt: number): void => {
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
       * And getting down to whatever they are looking at, which is the fire's
       * problem again and worse.
       *
       * The eye is at a metre and a half, and a tin on its side is sixteen
       * centimetres tall. From standing it is off the bottom of the picture
       * altogether, and a button that reads "Look closely at the tackle cans"
       * over an empty patch of ground is offering something nobody can see.
       * So the body goes down to it, as far as it is low, and the head is
       * aimed at it by the goal below.
       */
      const inspecting = inspectingRef?.current ?? null;
      const find = findBefore();
      const how = find && stanceFor(find, footing(walkable, find.stand.x, find.stand.z));
      // A sheet on a line is where a head is already.
      const kneels = find ? how === 'kneel' : inspecting !== null && sheetBefore() === null;
      const getsDown = find ? how !== 'stand' : kneels;
      const onRail = ritual.rail !== null && ritual.rail.on !== null;
      const crouches = !onRail && (stance === 'crouch' || atTheFire || getsDown || handsUp() !== null);
      intentRef.current.kneel = restingIntent.kneel = stance === 'kneel' || kneels;
      intentRef.current.crouch = restingIntent.crouch = crouches;
      // Stepping up to the open door is done looking in through it. Turning to
      // face the step put what was in there at the edge of the picture.
      intentRef.current.watching = restingIntent.watching = doing === 'reveal';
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
        const from = ritual.mothSheet;
        if (from && isAtSheet(ritual, lastInspected.current) && player.moveTarget === null && upAtSheet(from, player) > 0.5) {
          standBackFrom(from);
        }
        lastInspected.current = inspecting;
        const pool = poolBeside();
        if (pool) {
          // Down at the edge of it, on whichever side of it they came to.
          setOff(besidePool(player, pool));
          delete intentRef.current.target;
          lookGoal.current = [pool.x, SHELF.waterM - 0.04, pool.z];
        }
        const sheet = sheetBefore();
        if (sheet) {
          const at = worthSeeing(sheet, player);
          setOff(upToSheet(sheet, at.x));
          delete intentRef.current.target;
          lookGoal.current = onSheet(sheet, at, groundAt(sheet.x, sheet.z));
        }
        if (find) {
          if (ladder.current?.id !== find.id) setOff(find.stand);
          delete intentRef.current.target;
        }
      } else if (find) {
        // Anywhere they go now is up and away from there.
        const { move, target } = intentRef.current;
        if (target || move?.forward || move?.strafe) leaveFind();
      }
      // It goes where nothing lies over it. That is somewhere else if the phone is turned round, or there is one more button.
      const free = freeRef?.current ?? null;
      const up = find ? upIt(find, seenOf.current.of(find.id), settings.reducedMotion) : 1;
      if (find !== aimed.current.at) aimed.current.away = false;
      // And if it is a tall one they go up it, for as long as that is where they are looking.
      if (find && (aimed.current.at !== find || aimed.current.free !== free || (aimed.current.up !== up && !aimed.current.away))) lookGoal.current = aimAt(find, size, free, up);
      Object.assign(aimed.current, { at: find, free, up });
      if (player.climb !== lastClimb.current) {
        lastClimb.current = player.climb;
        // They sit down in it facing the fire, whichever side they came in over, and with the water in front of them.
        if (player.climb && !player.climb.out) lookGoal.current = [player.climb.to.x / 2, 0.1, player.climb.to.z / 2];
      }
      if (ritual.mothSheet) {
        const { mothSheet: sheet, torch } = ritual;
        const before = lastAtSheet.current ?? { up: sheet.up, stood: torch.stood !== null };
        lastAtSheet.current = { up: sheet.up, stood: torch.stood !== null };
        // What they have just hung, or put a light behind: and it is something to stand back from.
        if ((sheet.up && !before.up) || (torch.stood && !before.stood)) standBackFrom(sheet);
      }
      if (ritual.soak) {
        // A key does it whichever way they are facing, and then they look round at what it did.
        const { soak } = ritual;
        const before = lastAtTub.current ?? { hand: false, plugged: soak.plugged };
        const [handIn, chain] = [soak.hand !== null && !before.hand, soak.plugged !== before.plugged];
        lastAtTub.current = { hand: soak.hand !== null, plugged: soak.plugged };
        if ((handIn || chain) && !player.climb && canReachTub(soak, player)) {
          // A step nearer, for somebody who was only just near enough.
          if (fromTheTub(soak, player.position) > 0.62 && player.moveTarget === null) setOff(upToTub(soak, player));
          const { x, z } = handIn ? inTheTub(soak, soak.hand!.x, soak.hand!.z) : inTheTub(soak, TUB.drain.x, TUB.drain.z);
          const turn = Math.atan2(z - player.position.z, x - player.position.x) - player.facing;
          if (Math.cos(turn) < LOOKING_AT_IT) lookGoal.current = [x, terrainHeight(soak.x, soak.z, walkable.seed, walkable.amplitude, walkable.basin) + TUB.fullM, z];
        }
      }
      const hands = handsUp();
      if (hands && !lastHandsUp.current) {
        // Round to the side of the fire that it is all thrown from, and down, with their back to it.
        setOff(seatFor(hands));
        delete intentRef.current.target;
        if (player.seated) {
          intentRef.current.sit = player.seated = false;
          standFromSeat(ritual);
        }
        lookGoal.current = lookBefore(hands, LOCOMOTION.eyeHeight * 0.55 + player.position.y, aspect);
      } else if (hands) {
        // Anywhere they go now is up and away from there.
        const { move, target } = intentRef.current;
        if (target || move?.forward || move?.strafe || hasLeftShadows(hands, player)) putHandsDown(ritual);
      }
      if (!hands && lastHandsUp.current && lookGoal.current && player.moveTarget) {
        // Down before they had got there.
        player.moveTarget = lookGoal.current = null;
      }
      lastHandsUp.current = hands !== null;
      const seat = reading();
      if (seat && !lastReading.current) {
        // Round to the seat, and on to it, with what everybody who signed it was looking at over the top of the book.
        setOff(seat);
        delete intentRef.current.target;
        lookGoal.current = overTheBook(seat, groundAt(seat.head.x, seat.head.z), aspect);
      } else if (seat) {
        const { move, target } = intentRef.current;
        if (target || move?.forward || move?.strafe || hasLeftSeat(seat, player)) putBackRegister(ritual);
      }
      if (!seat && lastReading.current && lookGoal.current && player.moveTarget) player.moveTarget = lookGoal.current = null;
      lastReading.current = seat !== null;
      if (fold && ritual.listening) {
        const { listening } = ritual;
        if (listening.ear && lastAlong.current === null) {
          // Round to the side of it, and down to the stones, with the rest of the wall in front of them.
          setOff(standsAt(fold, listening.ear.along));
          delete intentRef.current.target;
          lookGoal.current = lookAlong(listening, fold, groundAt, aspect);
        } else if (listening.ear) {
          const { move, target } = intentRef.current;
          if (target || move?.forward || move?.strafe) leaveTheWall(ritual);
        } else if (lastAlong.current !== null && lookGoal.current && player.moveTarget) player.moveTarget = lookGoal.current = null;
        const facing = listening.ear ? facingAlong(listening, fold, aspect) : null;
        if (listening.ear && facing !== null && lastAlong.current !== null && player.moveTarget === null) {
          // It goes round as they go along it, and so do they.
          player.facing += angleDelta(lastAlong.current, facing);
          Object.assign(player.position, standsAt(fold, listening.ear.along));
        }
        lastAlong.current = facing;
      }
      const { rail } = ritual;
      if (rail) {
        const up = isUp(rail);
        const { move, target } = intentRef.current;
        if (up && !lastOnRail.current) {
          // Along it, and at where it goes.
          player.moveTarget = player.goingTo = null;
          delete intentRef.current.target;
          if (inspectingRef) inspectingRef.current = null;
          lookGoal.current = downTheLine(rail, player.facing, groundAt);
        } else if (up && target) stepOffRail(ritual);
        else if (up) walkTheRail(ritual, move?.forward ?? 0, move?.strafe ?? 0);
        lastOnRail.current = isUp(rail);
        if (rail.on !== null) intentRef.current.carried = feetUp(rail, walkable, groundAt);
        // Sat down out at the end of it, they are looking at what the chair is.
        const sat = onTheChair(player);
        if (sat && !lastOnChair.current) lookGoal.current = theRestOfIt(groundAt);
        lastOnChair.current = sat;
      }
      // What is up a ladder is climbed to, and climbed down from before they are anywhere else.
      if (find?.rungs && !ladder.current && !player.moveTarget && isBelow(find, player)) ladder.current = { id: find.id, rungs: find.rungs, from: { ...player.position }, up: 0 };
      if (ladder.current) {
        delete intentRef.current.sit;
        stepLadder(ladder.current, ladder.current.id === find?.id, dt);
        if (ladder.current.up > 0) intentRef.current.carried = feetOn(ladder.current);
        else ladder.current = null;
      }
      // Nobody walks off with a stick in the fire, then or when it is done.
      if (anchored) delete intentRef.current.target;
      else if (!player.climb && (player.seated || ritual.stargazing.posture === 'reclined')) {
        // Nor sitting down, or on their back. However they set off, that gets them up.
        const { move, target } = intentRef.current;
        if (target || move?.forward || move?.strafe) {
          lieBack(ritual, false);
          intentRef.current.sit = player.seated = false;
          standFromSeat(ritual);
        }
      }
      const tapped = intentRef.current.target;
      if (tapped && isAtTheJob(doing, tapped)) {
        // Going back to it is going back to where it is done from.
        setOff(approachFor(doing, bearingFromFire(player), aspect));
        delete intentRef.current.target;
      }
      if (!there) {
        blinkIfSent(doing);
        if (holdsStill(blink.current)) return;
      }
      // Looking anywhere of their own is where they look. Asked before the step, which uses it up.
      if (!anchored && isLooking(intentRef.current)) {
        lookGoal.current = null;
        aimed.current.away = true;
      }
      // What there is to look at for a job is looked at before what was only walked over to.
      if (lookGoal.current) player.goingTo = null;
      stepPlayer(player, walkable, anchored ? restingIntent : intentRef.current, dt);

      /*
       * Turn toward the task, unless the player is already looking somewhere.
       *
       * Eased rather than snapped: a head that jumps to a new heading is a cut
       * by another name, and cuts are what this whole pass exists to remove.
       * Any look input at all abandons the goal (above), so this can steer you
       * toward the machine and never away from wherever you decide to look
       * instead.
       */
      /*
       * While it is in your hands, the thing you are looking at is your hands.
       *
       * Refreshed rather than snapshotted: the machine is worked from a stoop
       * and the sandwich comes out of it as you stand up, so a heading taken at
       * the moment the stage changed was aimed at where your hands were when
       * you were forty centimetres lower — and left you looking at the ground
       * in front of the freezer. Any look input still abandons it, so this
       * steers your head onto the sandwich once and never holds it there.
       */
      if (doing === 'eating' && lookGoal.current !== null && poolBeside() === null) {
        lookGoal.current = biteFraming(player, biteScratch);
      }
      const goal = lookGoal.current;
      if (goal) {
        const eye = eyeAt(doing);
        const wantFacing = Math.atan2(goal[2] - eye.z, goal[0] - eye.x);
        const flat = Math.hypot(goal[0] - eye.x, goal[2] - eye.z);
        // No further down than a neck goes, nor up, or it is never got to.
        const wantPitch = clamp(Math.atan2(goal[1] - eye.y, Math.max(0.05, flat)), LOCOMOTION.minPitch, LOCOMOTION.maxPitch);
        const rate = 1 - Math.exp(-5 * dt);
        const turn = angleDelta(player.facing, wantFacing);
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
        // And they are there: somebody walking is looking where they are going.
        // A thing with words on it is as large as there is room for, so there is less to spare at the sides of it.
        const near = nearEnough(lensNow(doing), aspect) * (findBefore() ? 0.4 : 1);
        if (eyeSettled && !player.moveTarget && !isClimbing(player) && !hasRungsToGo() && Math.abs(turn) < near && Math.abs(wantPitch - player.pitch) < near) {
          lookGoal.current = null;
        }
      }
    };
    if (there) putThere(moveBody);
    // What of all that is going on they can see, in the picture that is in front of them. It is not told to somebody who has a page over it.
    const isBehind = (way: THREE.Vector3): boolean => isBehindATrunk(wood?.obstacles ?? [], camera.position, way);
    const aPageIsUp = isAPage(store.state.overlay);
    seenBy(camera as THREE.PerspectiveCamera, isBehind, inSightScratch);
    if (aPageIsUp) inSightScratch.length = 0;
    watchedScratch.length = 0;
    if (astray) looksForIt.current.ask(astray, ritual.discovery, player, camera, aPageIsUp, inSightScratch, watchedScratch);
    presenceScratch.inSight = inSightScratch;
    presenceScratch.watched = watchedScratch;
    presenceScratch.lit = ritual.torch.held && ritual.torch.on && !ritual.torch.ultraviolet ? litBy(ritual.torch, litScratch) : NOTHING;

    advance(clock, delta, (dt) => {
      if (!holdsStill(blink.current)) moveBody(dt);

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
      presenceScratch.eye = camera.position;
      presenceScratch.facing = player.facing;
      presenceScratch.pitch = player.pitch;
      presenceScratch.seated = player.seated;
      presenceScratch.seatId = ritual.rail && onTheChair(player) ? CHAIR.id : seatOf(player);
      presenceScratch.onLadder = ladder.current !== null;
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
      const upTo = sheetBefore();
      const find = findBefore();
      if (upTo) {
        if (player.seated || hasLeftSheet(upTo, player)) inspectingRef!.current = null;
      } else if (find) {
        if (hasLeftFind(find, player) && !isSent()) leaveFind();
      } else if (looking !== null) {
        const pool = poolBeside();
        const gone = pool === null || player.seated || Math.hypot(pool.x - player.position.x, pool.z - player.position.z) > pool.radiusM + LEFT_IT_M;
        if (gone && inspectingRef) inspectingRef.current = null;
      }
      const pool = poolNamed(ritual, inspectingRef?.current ?? null);
      if (ritual.tidepools) lookInto(ritual.tidepools, pool);
      const sheet = sheetBefore();
      if (ritual.mothSheet) leanIn(ritual.mothSheet, sheet !== null && upAtSheet(sheet, player) > 0.5);
      presenceScratch.inspecting = pool === null && sheet === null ? (inspectingRef?.current ?? null) : null;
      // It is looked at from when their head is there, and not from when they set out for it.
      const at = findBefore();
      const isThere = at !== null && down.current > 0.9 && lastOver.current !== null;
      if (at && !isThere) presenceScratch.inspecting = null;
      seenOf.current.step(dt, at && isThere ? at.id : null, at ? takes(ritual, at.id) : 1);
      if (ritual.looking !== null && ritual.looking !== (inspectingRef?.current ?? null)) stopLooking(ritual);
      setPresence(ritual, presenceScratch);
      // At a shared fire this can be two steps of the world, or none, and there
      // are things that are only true for one.
      stepRitual(ritual, dt, () => {
        onSimStep?.(ritual);
        jolt = Math.max(jolt, joltOf(ritual));
      });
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
      const bitten = arm.current.drawn > lastShed.current;
      lastShed.current = arm.current.drawn;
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
      const gone = arm.current.lowered >= 1;
      if (handRef.current) handRef.current.visible = !gone;
      if (inFingersRef.current) {
        inFingersRef.current.visible = !gone;
        inFingersRef.current.rotation.y = arm.current.turn - HELD_TURN;
        inFingersRef.current.getWorldPosition((heldAt.current ??= new THREE.Vector3()));
      }
      if (bitten && inFingersRef.current) {
        // From the side of it that is at the mouth.
        inFingersRef.current.getWorldPosition(crumbFrom).lerp(camera.position, 0.2);
        shed(crumbs, crumbFrom, { x: Math.cos(player.facing), z: Math.sin(player.facing) }, ritual.bite);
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
      if (setOff(approachFor(doing, bearingFromFire(player), aspect))) {
        // The tap that started this was on the ground as well, and is not
        // somewhere to be sent back to once the job is done.
        delete intentRef.current.target;
        if (player.seated || player.climb) {
          if (player.climb) climbOut(player);
          player.seated = false;
          standFromSeat(ritual);
        }
      }
      // And what to turn toward once there. Cleared the moment the player
      // looks anywhere themselves.
      lookGoal.current = focusFor(doing, aspect);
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
      const put = glanceRef?.current;
      if (put && put !== glanced.current) {
        glanced.current = put;
        lookGoal.current = [put.x, liesAt(put.x, put.z), put.z];
      }
      lastDoing.current = doing;
    }
    // And after the radio, when they have put that down: it is at their feet, and they were looking where they were going.
    const stoodAt = ritual.radio.stands;
    if (stoodAt !== lastStands.current) {
      const { move } = intentRef.current;
      if (lastStands.current === null && stoodAt && !player.seated && !move?.forward && !move?.strafe) lookGoal.current = [stoodAt.x, stoodAt.y + 0.06, stoodAt.z];
      lastStands.current = stoodAt;
    }
    if (!there) blinkIfSent(doing);
    lastStage.current = ritual.stage;
    // Every frame, because it is a comparison. It used to wait for a change of
    // stage, and somebody who had arrived before there was a world to arrive in
    // was left looking at the title.
    store.setStageFromRitual();

    // --- Camera ----------------------------------------------------------
    const perspective = camera as THREE.PerspectiveCamera;

    if (landed.current) {
      // The camera is the player's own eyes. No easing — a first person view
      // that lags its own head is nauseating. This branch now also carries the
      // kneeling stages, where the hands are busy but the body is still the
      // player's own: the eye height comes down through `stance`, so leaning in
      // over the coals is a movement rather than a cut to a composed pose.
      eyePosition(player, eyeScratch);
      lookDirection(player, lookScratch);
      // Lying back: the same head, tipped up. The pitch limits in locomotion
      // are a standing neck's, so the recline is added here rather than there.
      tipped.current += (reclineLift(ritual) - tipped.current) * eased(LEAN_RATE);
      if (tipped.current > 1e-3) {
        const pitch = Math.min(1.45, player.pitch + tipped.current);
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
      shakeCamera(motion, jolt);
      // A joint going down under one foot, and both of them coming down in the ballast.
      for (const event of since(ritual.railEvents, lastRailEvent)) {
        if (event.kind === 'step' && event.joint) shakeCamera(motion, 0.2);
        if (event.kind === 'off' && event.fell) shakeCamera(motion, 0.42);
      }
      const upOnRail = ritual.rail !== null && ritual.rail.on !== null;

      const sway = stepCameraMotion(
        motion,
        {
          // Up on a rail it is one foot in front of the other, and those are counted there; and up a ladder it is one above the other.
          speed: upOnRail || ladder.current ? 0 : player.speed,
          turnRate: delta > 0 ? turnRate / delta : 0,
          pitchRate,
          strafe,
          settled: player.seated || ritual.stargazing.posture === 'reclined',
          braced: doing === 'reveal' ? 1 : Math.max(bend.current, down.current),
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
      lean.current += (leaning - lean.current) * eased(LEAN_RATE);
      if (lean.current > 1e-3) {
        const over = roastEye(bearingFromFire(player));
        eyeScratch.x += (over.x - eyeScratch.x) * lean.current;
        eyeScratch.y += (over.y - eyeScratch.y) * lean.current;
        eyeScratch.z += (over.z - eyeScratch.z) * lean.current;
      }

      // And over the stump, the same way. Two of them, so that going from one
      // to the other is standing up out of the first and not a jump between.
      const bending = doing === 'assembling' ? overBench(player.position.x, player.position.z) : 0;
      bend.current += (bending - bend.current) * eased(LEAN_RATE);
      if (bend.current > 1e-3) {
        const [x, y, z] = benchEyeInWorld(aspect);
        eyeScratch.x += (x - eyeScratch.x) * bend.current;
        eyeScratch.y += (y - eyeScratch.y) * bend.current;
        eyeScratch.z += (z - eyeScratch.z) * bend.current;
      }

      // And out over the edge of a rock pool, or a box.
      const bent = bentOver(doing);
      if (bent) lastOver.current = bent.head;
      down.current += ((bent?.much ?? 0) - down.current) * eased(LEAN_RATE);
      const out4 = leaningOut.current.set(0, 0, 0, 0);
      if (down.current > 1e-3 && lastOver.current) {
        const over = lastOver.current();
        out4.set(over.x - eyeScratch.x, over.y - eyeScratch.y, over.z - eyeScratch.z, 1).multiplyScalar(down.current);
        eyeScratch.x += out4.x;
        eyeScratch.y += out4.y;
        eyeScratch.z += out4.z;
      }

      // And over to one side, with nothing under that foot.
      const over = ritual.rail && !settings.reducedMotion ? headUp(ritual.rail, player.facing) : null;
      if (over) {
        eyeScratch.x += over.x;
        eyeScratch.z += over.z;
      }

      camera.position.set(
        eyeScratch.x + cameraRight.x * sway.right + cameraForward.x * sway.forward,
        eyeScratch.y + sway.up,
        eyeScratch.z + cameraRight.z * sway.right + cameraForward.z * sway.forward,
      );
      if (stickRef.current) {
        const { marshmallow } = ritual;
        // The stick goes on being held when there is nothing left on it.
        const at = marshmallow.fallen && ours ? ritual.roastInput.position : marshmallow.position;
        const from = heldFrom(at);
        // Carried in with the player and put out over the coals as they get
        // down to it. The model has it there from the start, two metres ahead
        // of whoever is supposed to be holding it.
        const carried = ours ? 1 - lean.current : 0;
        stickAt.x = at.x + (camera.position.x + cameraForward.x * 0.56 + cameraRight.x * 0.1 - at.x) * carried;
        stickAt.y = at.y + (camera.position.y - 0.36 - at.y) * carried;
        stickAt.z = at.z + (camera.position.z + cameraForward.z * 0.56 + cameraRight.z * 0.1 - at.z) * carried;
        stickAt.y = Math.max(stickAt.y, overWood(ritual.fire.logs, stickAt.x, stickAt.z, marshmallow.radius));
        // Theirs is in their hand, and there is none of it to see until they are down by the fire with it.
        const theirs = ours ? null : (store.campfire?.roster.get(maker ?? '')?.hand ?? null);
        stickRef.current.visible = ours || theirs !== null;
        if (theirs) theirReach.current = layStick(stickRef.current, stickAt, theirs);
        else placeStick(stickRef.current, stickAt, from, stickLie(aspect));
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
      const fovTarget = lensNow(doing);
      camera.lookAt(targetRef.current);
      // Roll last, because `lookAt` rebuilds the whole orientation from world
      // up and would throw away anything applied before it.
      tilt.current += ((bent && isListening(ritual) && !settings.reducedMotion ? HEAD_TILT * bent.much : 0) - tilt.current) * eased(LEAN_RATE);
      if (sway.roll !== 0 || Math.abs(tilt.current) > 1e-3 || over) camera.rotateZ(sway.roll - tilt.current - (over?.roll ?? 0));
      if (over) camera.rotateX(over.nod);
      if (Math.abs(perspective.fov - (fovTarget + sway.fov)) > 0.01) {
        // On what came out of the machine it closes slowly, along with the step
        // up to it. Everywhere else it is only the eyes settling on the work.
        perspective.fov += (fovTarget + sway.fov - perspective.fov) * eased(doing === 'reveal' && !settings.reducedMotion ? 1.8 : 9);
        perspective.updateProjectionMatrix();
      }
      publish('--motion-vignette', lastVignette, sway.vignette);
      // Weight, not just timing: creeping up on something should not thud, and
      // `moving` is already the term the dip is scaled by.
      if (sway.footfall) {
        tracks.step(ME, player.position, player.facing);
        onFootfall?.(Math.min(1, player.speed / 1.4));
      }
      const rung = footOn(ladder.current);
      if (rung !== footWasOn.current) onFootfall?.(0.75, rung > 0 ? 'iron' : undefined);
      footWasOn.current = rung;
      // Handed to next frame's hand placement. See `heldSwing`'s comment for
      // why this is a ref and not a local.
      heldSwing.current = heldSwingOf(sway);
      return;
    }

    // Composed stages have no body under them, so nothing is squeezing the
    // frame. Released rather than left where the last playable frame put it.
    publish('--motion-vignette', lastVignette, 0);
    // And the arm stops trailing, for the same reason: a composed shot is not
    // being held by anybody. Zeroed outright rather than eased, because the
    // stage change is already a cut in framing and easing one term across it
    // would be the only thing still moving.
    if (heldSwing.current.yaw !== 0) heldSwing.current = NO_SWING;

    // Walked in, or stood in one place after another along the way, for
    // somebody who has asked not to be moved: see `blink.ts`.
    const along = settings.reducedMotion ? standsOnTheWay(arrivalRef.current) : arrivalRef.current;
    if (settings.reducedMotion && along !== onTheWay.current && !there && !opening) closeEyes(blink.current);
    else onTheWay.current = along;
    const pose = arrivalPose(onTheWay.current);
    // Before the first picture there is nowhere to ease from: the canvas starts
    // its camera on the ground, and the game opened with a head coming up off it.
    const factor = opening || settings.reducedMotion ? 1 : 1 - Math.exp(-2.6 * delta);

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

    camera.lookAt(targetRef.current);
  });

  /** What year it is, which is written on some of what there is to find, and how long the rest has been there. */
  const whenItIs = useCallback(
    (id: string) => ({ year: new Date(ritual.stargazing.epochMs).getUTCFullYear(), ago: ritual.leftHere.find(({ secretId }) => secretId === id)?.ago ?? 0, visit: ritual.options.visitIndex ?? 1 }),
    [ritual],
  );
  const inHand = useRef([]) as HandLit;
  /** Both hands are on something, or in front of the eyes, and what else they had is put by. */
  const callingRef = useRef(false);
  const whistlingRef = useRef(false);
  const shadowRef = useRef(false);
  const bookRef = useRef(false);
  /** 0..1 how far their eyes are used to having their back to the fire. */
  const outwardRef = useRef(0);
  const fingerRef = useRef(false);
  const armsOutRef = useRef(false);
  const handsBusy = (): boolean => anchored || ritual.stage === 'arriving' || ritual.stargazing.binoculars || callingRef.current || whistlingRef.current || shadowRef.current || bookRef.current || isListening(ritual);
  /** The s'more is held in the right one, and so is the rod. */
  const rightHandBusy = (): boolean =>
    handsBusy() ||
    fingerRef.current ||
    armsOutRef.current ||
    ladder.current !== null ||
    ritual.stage === 'machine' ||
    ritual.stage === 'reveal' ||
    (showSandwichInHand && arm.current.lowered < 1);
  const kitMaterial = useKitMaterial(settings);
  // One that nobody has is not hanging in the air over the coals.
  const showStick = ritual.making === 'roasting' && ritual.whose !== 'nobodys';

  return (
    <HandLitContext.Provider value={inHand}>
      <HandLights />

      <Campsite
        seed={seedNumber}
        {...(onStrike ? { onStrike } : {})}
        weather={ritual.weather}
        place={ritual.place}
        discovery={ritual.discovery}
        flames={() => ({ bright: Math.min(1, ritual.fire.flame) * settings.fireBrightness, highM: ritual.fire.flameHeight })}
        torch={ritual.torch}
        lending={() => (isReading(ritual) ? registerId(ritual) : null)}
        // The hour the simulation is actually at. Six hours of real sky run
        // across a session and, until this line, none of it reached the screen.
        sky={ritual.stargazing.sky}
        settings={settings}
        drawDistance={drawDistance}
        {...(environment ? { environmentId: environment.id, clearDistance: environment.scene.drawDistanceM, machineStands: environment.machine.stands } : {})}
        // The world is drawn at least as far as it can be walked.
        walkableRadius={walkable.radius}
        fuelPatches={ritual.gathering.patches}
        fuelPlaces={campground.fuel}
        landmarks={ritual.landmarks}
        leftHere={ritual.leftHere}
        astray={astray}
        onGrown={setPlantings}
        onVisitLandmark={(id) => {
          // Reachable only from where you are standing, for the same reason
          // the firewood is: a tap on something across the clearing is a walk.
          const landmark = ritual.landmarks.find((l) => l.id === id);
          if (!landmark) return;
          // What can be got into is that as well as something to be told about.
          if (id === tubId(ritual)) {
            if (!sitsIn(ritual, player)) touchIfInReach(id);
            return;
          }
          // And so is what there is something in, or something to hear.
          if (id === registerId(ritual) || id === wallId(ritual)) {
            touchIfInReach(id);
            return;
          }
          const reach = landmark.kind === 'natural' ? 2 : 1.5;
          const now = nowAt(walkable, landmark);
          const inReach = Math.hypot(player.position.x - now.x, player.position.z - now.z) <= reach;
          footwork(id, inReach);
          if (!inReach) return;
          const met = visitLandmark(ritual, id);
          if (!met) return;
          store.tell(id, met.telling ? inTurns(met.telling) : []);
          store.touch();
        }}
        onGoIn={(at) => {
          // The ground behind it, which is what a tap is taken for, is round the back of the wall.
          if (!handsUp() && !reading() && !isListening(ritual)) Object.assign(intentRef.current, { target: pointedAt(at, player, walkable), sit: false });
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
          const there = campground.fuel.find(({ id }) => id === patchId);
          if (!there) return;
          const inReach = Math.hypot(player.position.x - there.x, player.position.z - there.z) <= GATHER_REACH;
          footwork(patchId, inReach);
          if (!inReach) return;
          const result = gatherFuel(ritual, patchId);
          if (result.full) store.setNotice('Your arms are full. Take it back to the fire first.');
          else if (result.empty) store.setNotice('Nothing left here worth carrying.');
          else if (result.introduction) store.setNotice(result.introduction);
          else if (result.taken) store.report(seen(describeArmful(ritual.gathering)));
          store.touch();
        }}
        onTakeWood={(woodId) => {
          footwork('woodpile', lastReach.current === 'woodpile');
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
          if (wood) store.tell(`wood:${woodId}`, inTurns(`${wood.label}. ${wood.note}`));
          store.touch();
        }}
        {...(walkable.basin ? { basin: walkable.basin } : {})}
        {...(wood ? { wood } : {})}
        stones={stones}
        fallen={fallen}
        {...(environment
          ? {
              palette: {
                ground: environment.scene.nightPalette.ground,
                foliage: environment.scene.nightPalette.foliage,
                fog: environment.scene.fog.colour,
                sky: environment.scene.nightPalette.zenith,
                ...(environment.scene.nightPalette.water ? { water: environment.scene.nightPalette.water } : {}),
              },
              ...(fuelIds ? { fuelIds } : {}),
              understorey: undergrowthKits,
              keepOut,
            }
          : {})}
      />

      <Radio radio={ritual.radio} settings={settings} campsiteSeed={state.campsiteSeed} position={radioAt} rotationY={Math.PI / 2 - (stands?.facing ?? 0)} onTouch={touchIfInReach} />
      {otherSet && ritual.otherSet && (
        <OtherRadio radio={ritual.radio} settings={settings} campsiteSeed={state.campsiteSeed} on={ritual.otherSet.on} station={ritual.otherSet.station} stands={otherSet} onTouch={touchIfInReach} />
      )}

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

      {ritual.tidepools && (
        <TidePools
          ritual={ritual}
          settings={settings}
          water={environment?.scene.nightPalette.water ?? '#16242c'}
          seed={seedNumber}
          onTouch={touchIfInReach}
          // Nobody puts the hand with the s'more in it into the sea.
          canTouch={() => !anchored && !(showSandwichInHand && arm.current.lowered < 1)}
          {...(dippingRef ? { dippingRef } : {})}
          {...(grabbedFuelRef ? { grabbedRef: grabbedFuelRef } : {})}
        />
      )}

      {ritual.soak && (
        <Soak
          ritual={ritual}
          player={player}
          settings={settings}
          water={environment?.scene.nightPalette.water ?? '#16242c'}
          groundY={terrainHeight(ritual.soak.x, ritual.soak.z, walkable.seed, walkable.amplitude, walkable.basin)}
          handMaterial={handMaterial}
          onTouch={touchIfInReach}
          onPlug={onPlug}
          canTouch={() => !anchored && !(showSandwichInHand && arm.current.lowered < 1)}
          {...(dippingRef ? { dippingRef } : {})}
          {...(grabbedFuelRef ? { grabbedRef: grabbedFuelRef } : {})}
          upRef={fingerRef}
        />
      )}

      <Finds
        finds={finds}
        left={left}
        settings={settings}
        when={whenItIs}
        many={(id) => (ritual.gift?.secretId === id ? ritual.gift.there : Infinity)}
        seen={seenOf.current}
        looking={() => findAtHand()?.id ?? null}
        torchOn={() => ritual.torch.held && ritual.torch.on}
        daylight={() => ritual.stargazing.sky.sun.daylight}
        damp={() => weatherLook(ritual.weather).wet}
        // Pressed while they are looking at it, it is only their finger on it.
        onTouch={(id) => (findBefore() && id === `look:${findBefore()!.id}` ? footwork(id, true) : touchIfInReach(id))}
      />

      {ritual.mothSheet && (
        <MothSheet
          ritual={ritual}
          player={player}
          settings={settings}
          ground={groundAt}
          handMaterial={handMaterial}
          onTouch={touchIfInReach}
          canTouch={() => !anchored && !(showSandwichInHand && arm.current.lowered < 1)}
          {...(dippingRef ? { dippingRef } : {})}
          {...(grabbedFuelRef ? { grabbedRef: grabbedFuelRef } : {})}
          upRef={fingerRef}
        />
      )}

      {/* The named constellations, at the real altitude and azimuth for the
          session's date, and whatever is streaking across them. */}
      <NightSky ritual={ritual} still={settings.reducedMotion} flicker={settings.flicker} />

      {/* What is in their hands besides the s'more: the torch in the left, the rod in the right. */}
      <Torch
        torch={ritual.torch}
        player={player}
        settings={settings}
        restPosition={LAYOUT.torch}
        ground={groundAt}
        swing={heldSwing}
        leanRef={leaningOut}
        closeTo={() => {
          const find = findAtHand();
          return find && { away: awayFrom(find), across: Math.max(find.wide, find.high) * 0.62, foot: footOf(find, size, freeRef?.current ?? null) };
        }}
        handMaterial={handMaterial}
        busy={handsBusy}
        onTouch={touchTorch}
      />
      {ritual.calling.place && (
        <CallingHands ritual={ritual} player={player} settings={settings} swing={heldSwing} handMaterial={handMaterial} upRef={callingRef} />
      )}
      {ritual.whistle && (
        <WhistlingHands ritual={ritual} player={player} settings={settings} swing={heldSwing} handMaterial={handMaterial} upRef={whistlingRef} />
      )}
      {ritual.rail && <ArmsOut ritual={ritual} player={player} settings={settings} handMaterial={handMaterial} upRef={armsOutRef} />}
      {finds.some(({ rungs }) => rungs) && (
        <OnTheRungs ladderRef={ladder} settings={settings} handMaterial={handMaterial} oneHanded={() => ritual.torch.held} isThere={() => findAtHand() !== null} />
      )}
      {ritual.shadowPlay && (
        <ShadowPlay
          play={ritual.shadowPlay}
          player={player}
          settings={settings}
          swing={heldSwing}
          leanRef={leaningOut}
          grid={drawnGrid}
          outwardRef={outwardRef}
          upRef={shadowRef}
        />
      )}
      {ritual.register && readingSeat && walkable.basin && (
        <Register
          ritual={ritual}
          register={ritual.register}
          player={player}
          settings={settings}
          seat={readingSeat}
          towards={walkable.basin.bearing}
          textScale={state.accessibility.textScale}
          named={state.accessibility.highContrast}
          handMaterial={handMaterial}
          {...(dippingRef ? { dippingRef } : {})}
          {...(grabbedFuelRef ? { grabbedRef: grabbedFuelRef } : {})}
          upRef={bookRef}
        />
      )}
      {ritual.listening && fold && (
        <Listening
          ritual={ritual}
          fold={fold}
          player={player}
          settings={settings}
          ground={groundAt}
          handMaterial={handMaterial}
          upRef={fingerRef}
          outwardRef={outwardRef}
        />
      )}
      {ritual.tidepools?.low && <PoolHand ritual={ritual} player={player} settings={settings} handMaterial={handMaterial} upRef={fingerRef} />}
      {ritual.fishing.phase !== 'stowed' && (
        <RodInTheHand
          ritual={ritual}
          player={player}
          settings={settings}
          swing={heldSwing}
          material={kitMaterial}
          handMaterial={handMaterial}
          busy={rightHandBusy}
        />
      )}

      <Wildlife ritual={ritual} settings={settings} campground={campground} plantings={plantings} tracks={tracks} most={quality === 'low' ? 90 : 600} />

      <group position={[0, 0.45, 0]}>
        <Moths environmentId={environment?.id} by="fire" lit={() => ritual.fire.flame * (1 - ritual.stargazing.sky.sun.daylight)} weather={ritual.weather} settings={settings} />
      </group>
      <Fire
        fire={ritual.fire}
        wind={ritual.weather}
        daylight={() => ritual.stargazing.sky.sun.daylight}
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
        outwardRef={outwardRef}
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
            store.explain('ash over the coals', 'Ash over the coals. They will keep.');
          } else if (ritual.gathering.armful.length > 0) {
            const before = describeArrangement(ritual.fire);
            if (layFuel(ritual, { spot: { x, z } })) {
              const after = describeArrangement(ritual.fire);
              if (after !== before) store.explain(`wood laid ${after}`, arrangementNote(after));
              else store.report(seen(describeArmful(ritual.gathering)));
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
          if (after !== before) store.explain(`wood laid ${after}`, arrangementNote(after));
          store.touch();
        }}
        canTouch={() => atThePit(player) && handsFreeForTheFire(ritual.stage)}
        {...(environment ? { glow: environment.scene.nightPalette.fireGlow } : {})}
        {...(grabbedFuelRef ? { grabbedRef: grabbedFuelRef } : {})}
      />

      <group
        position={LAYOUT.machine}
        rotation={[0, LAYOUT.machineRotation, 0]}
        onPointerDown={() => {
          if (onTheMachineRef) onTheMachineRef.current = true;
        }}
      >
        <Machine
          machine={ritual.machine}
          settings={settings}
          onAction={(action) => {
            // From further off than that it is the way over to it, and not a
            // hand on it: see `handleTap`. It was both, and its door came open
            // for somebody on the other side of the fire.
            if (!reachesMachine(ritual, player, walkable)) return;
            // Synchronous: a control the player physically operates must
            // respond within the same frame (ARCHITECTURE §10).
            operateMachine(ritual, action);
            store.touch();
          }}
          hintEnabled={ritual.stage === 'machine' || ritual.stage === 'reveal'}
          darkness={() => 1 - ritual.stargazing.sky.sun.daylight}
          stands={environment?.machine.stands}
          shows={environment?.machine.shows}
          weathered={environment?.machine.weathered}
          mine={marked}
          mud={floorByDay(environment?.id)}
          water={environment?.scene.nightPalette.water ?? undefined}
          wet={() => weatherLook(ritual.weather).wet}
        />
      </group>

      <Bench
        ritual={ritual}
        settings={settings}
        onBag={() => {
          if (ritual.nightOver) store.setNotice(describeTooEarly());
          else if (ritual.stage === 'at-fire' || ritual.stage === 'after') {
            beginRoasting(ritual);
            store.touch();
          }
        }}
      />

      {showStick && (
        <RoastingStick
          marshmallow={ritual.marshmallow}
          settings={settings}
          stickRef={stickRef}
          logs={ritual.fire.logs}
          ours={ours}
          reachRef={theirReach}
        />
      )}

      {/* The s'more they have just built: in their hand on the way over, and on
          the tray from the moment it is put in until the door opens on what it
          became. Visible through the smoked window while the machine works.
          Somebody else's is on the stump until then, and one that whoever built
          it has walked off with is not here. */}
      {ritual.making === 'machine' && (ritual.machine.loaded || ritual.whose !== 'nobodys') && (
        <Carried
          ritual={ritual}
          settings={settings}
          player={player}
          swing={heldSwing}
          ours={ours}
          lookedAt={() => sinceBuilt.current >= LAST_LOOK_S && !holdsStill(blink.current)}
          handMaterial={handMaterial}
        />
      )}

      {ritual.onTray && (
        <group
          position={machineToWorld([...ON_THE_TRAY])}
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
          <Sandwich sandwich={ritual.onTray} bite={null} settings={settings} />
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
        <group
          ref={heldRef}
          name="held"
          onPointerDown={(event) => {
            event.stopPropagation();
            if (!onTheSmoreRef || !inFingersRef.current) return;
            // Which side was pressed becomes which side is bitten.
            const { x, z } = inFingersRef.current.worldToLocal(event.point.clone());
            onTheSmoreRef.current = { side: sideAt(x, z), pointerId: event.pointerId };
          }}
        >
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
            />
          </group>
        </group>
      )}

      <Crumbs crumbs={crumbs} settings={settings} floor={liesAt} />

      {ritual.offering && (
        <LeftOut
          offering={ritual.offering}
          height={liesAt(ritual.offering.x, ritual.offering.z)}
          heldAt={isNear(glanceRef?.current, ritual.offering) ? heldAt.current : null}
          settings={settings}
        />
      )}

    </HandLitContext.Provider>
  );
}

/**
 * How hard this step jolts whoever is standing there: the compressor pulling in,
 * the latch, the machine letting its breath go, a storm arriving.
 *
 * Asked every step, because every one of them is there for one step and a
 * picture can be several. Asked once a picture, it was whichever came last.
 */
function joltOf({ machine: { events }, weather }: RitualState): number {
  if (events.includes('compressor-start')) return 0.5;
  if (weather.changedTo === 'storm') return 0.45;
  if (events.includes('latch-clunk')) return 0.3;
  return events.includes('pressure-equalise') ? 0.24 : 0;
}

/** The same place, give or take the edge of the pit it was moved out of. */
function isNear(a: { x: number; z: number } | null | undefined, b: { x: number; z: number }): boolean {
  return a != null && Math.hypot(a.x - b.x, a.z - b.z) < 0.6;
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
function publish(property: '--motion-vignette' | '--motion-blink', last: { current: number }, value: number): void {
  if (typeof document === 'undefined') return;
  const next = Math.round(value * 100) / 100;
  if (next === last.current) return;
  last.current = next;
  document.documentElement.style.setProperty(property, String(next));
}
