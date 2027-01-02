/**
 * The fishing rod: in a forked stick on the bank, or in their hand.
 *
 * What the line is doing is in the rod. It bends towards the float by how hard
 * the line is pulling, the tip knocks when something is interested, and the
 * reel goes round while they wind and backwards when the fish does. Nothing
 * here decides any of it: that is all `fishing.ts`.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CAST_SECONDS,
  terrainHeight,
  waveHeight,
  type FishingState,
  type PlayerState,
  type RitualState,
  type WalkableWorld,
} from '@somemore/sim';
import { createGripGeometry } from '../render/hand.js';
import {
  FISH_LOOKS,
  FORK_UP_M,
  GUIDES_M,
  REEL_AT,
  ROD_BUTT_M,
  ROD_TIP_M,
  bendRod,
  bentTo,
  createFishGeometry,
  createFloatGeometry,
  createForkGeometry,
  createReelGeometry,
  createRodGeometry,
  createSpoolGeometry,
  createWeedGeometry,
  kitTexture,
} from '../render/kit.js';
import { fadesInTheMist } from '../render/mist.js';
import { createPs1Material, type RenderSettings } from '../render/ps1.js';
import type { HeldSwing } from './cameraMotion.js';
import { LitInTheHand, type HandRig } from './HandLights.js';
import { holdPointFor } from './hold.js';

/** What everything carried is made of. One of them, for as long as the settings stand. */
export function useKitMaterial(settings: RenderSettings): THREE.Material {
  const material = useMemo(
    () =>
      createPs1Material({
        settings,
        tier: 'hero',
        map: kitTexture(),
        roughness: 0.55,
        sheen: 0.45,
        vertexColors: true,
        // Enough of its own that it can be found on a dark bank.
        emissive: 0xd8dce4,
        emissiveMap: kitTexture(),
        emissiveIntensity: 0.13,
      }),
    [settings],
  );
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

/** Over the shoulder, on the cork and the hand. +Z is away down the rod and +X to their left. */
const OVER_THE_ROD: HandRig = [
  { at: [0.14, 0.2, -0.12], colour: 0xffdcb4, strength: 0.34, reach: 0.8, decay: 1.5 },
  { at: [-0.12, 0.02, 0.16], colour: 0x9dc4e8, strength: 0.12, reach: 0.7, decay: 2 },
  { at: [0, 0, 0], colour: 0xffffff, strength: 0, reach: 1, decay: 2 },
];

/** Every corner of the line: out of the reel, through the rings, and across to the float. */
const TO_THE_FLOAT = 14;
const CORNERS = 1 + GUIDES_M.length + 1 + TO_THE_FLOAT;

interface RodParts {
  readonly rod: THREE.BufferGeometry;
  readonly straight: Float32Array;
  readonly reel: THREE.BufferGeometry;
  readonly spool: THREE.BufferGeometry;
  readonly float: THREE.BufferGeometry;
  readonly line: THREE.Line;
}

function useRod(): RodParts {
  const parts = useMemo<RodParts>(() => {
    const rod = createRodGeometry();
    // It is moved about by hand, a long way outside where it began.
    rod.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, ROD_TIP_M / 2), ROD_TIP_M);
    const run = new THREE.BufferGeometry();
    run.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CORNERS * 3), 3));
    // As bright as the sky behind it and a little over, or it is a white
    // thread hanging in the dark. The fog is the sky's colour already.
    const thread = fadesInTheMist(new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55, toneMapped: false, fog: false }));
    const line = new THREE.Line(run, thread);
    line.name = 'fishing-line';
    line.frustumCulled = false;
    line.onBeforeRender = (_renderer, scene) => {
      const { fog } = scene as THREE.Scene;
      if (fog) thread.color.copy(fog.color).multiplyScalar(1.5).addScalar(0.05);
    };
    return {
      rod,
      straight: Float32Array.from(rod.getAttribute('position').array),
      reel: createReelGeometry(),
      spool: createSpoolGeometry(),
      float: createFloatGeometry(),
      line,
    };
  }, []);
  useEffect(
    () => () => {
      for (const geometry of [parts.rod, parts.reel, parts.spool, parts.float, parts.line.geometry]) geometry.dispose();
      (parts.line.material as THREE.Material).dispose();
    },
    [parts],
  );
  return parts;
}

const scratch = new THREE.Vector3();

/** Lays the line: down the rod as it is bent, and from its tip to `end` with this much slack in it. */
function layLine(line: THREE.Line, rod: THREE.Object3D, bend: readonly [number, number], end: THREE.Vector3, slackM: number, leastY: number): void {
  const position = line.geometry.getAttribute('position');
  let i = 0;
  for (const [y, z] of [[REEL_AT[1] + 0.018, REEL_AT[2]], ...GUIDES_M.map((z) => [-0.013, z]), [-0.002, ROD_TIP_M]] as [number, number][]) {
    scratch.set(...bentTo([0, y, z], bend)).applyMatrix4(rod.matrixWorld);
    position.setXYZ(i++, scratch.x, scratch.y, scratch.z);
  }
  const { x, y, z } = scratch;
  for (let k = 1; k <= TO_THE_FLOAT; k++) {
    const t = k / TO_THE_FLOAT;
    const drop = y + (end.y - y) * t - slackM * 4 * t * (1 - t);
    position.setXYZ(i++, x + (end.x - x) * t, Math.max(Math.min(leastY, end.y), drop), z + (end.z - z) * t);
  }
  position.needsUpdate = true;
}

/** Where the tip of it is, bent like this. */
function tipOf(rod: THREE.Object3D, bend: readonly [number, number], into: THREE.Vector3): THREE.Vector3 {
  return into.set(...bentTo([0, -0.002, ROD_TIP_M], bend)).applyMatrix4(rod.matrixWorld);
}

// --- On the bank -------------------------------------------------------------

/** How far out along the rod it lies in the fork, and how much line hangs off the tip. */
const IN_THE_FORK_M = 0.82;
const HANGS_M = 0.34;

export interface RodOnTheBankProps {
  /** Where it is kept, and which way the water is from there. */
  at: { readonly x: number; readonly z: number };
  bearing: number;
  walkable: WalkableWorld;
  material: THREE.Material;
  /** Nobody has it. The stick it leans in stays where it is. */
  there: boolean;
  onTouch?: (id: 'rod') => void;
}

export function RodOnTheBank({ at, bearing, walkable, material, there, onTouch }: RodOnTheBankProps): React.ReactElement {
  const parts = useRod();
  const fork = useMemo(() => createForkGeometry(), []);
  useEffect(() => () => fork.dispose(), [fork]);
  const cos = Math.cos(bearing);
  const sin = Math.sin(bearing);

  const lies = useMemo(() => {
    const ground = (x: number, z: number): number => terrainHeight(x, z, walkable.seed, walkable.amplitude, walkable.basin);
    const stick = new THREE.Vector3(at.x - cos * 0.2, 0, at.z - sin * 0.2);
    stick.y = ground(stick.x, stick.z);
    const rest = stick.y + FORK_UP_M + 0.012;
    // The butt is on the ground, wherever that is by then.
    let lift = 0.5;
    let butt = 0;
    for (let i = 0; i < 4; i++) {
      const back = (IN_THE_FORK_M + ROD_BUTT_M) * Math.cos(lift);
      butt = ground(stick.x - cos * back, stick.z - sin * back) + 0.012;
      lift = Math.asin(Math.max(0.12, Math.min(0.95, (rest - butt) / (IN_THE_FORK_M + ROD_BUTT_M))));
    }
    const back = IN_THE_FORK_M * Math.cos(lift);
    return { stick, lift, grip: new THREE.Vector3(stick.x - cos * back, butt + ROD_BUTT_M * Math.sin(lift), stick.z - sin * back) };
  }, [at.x, at.z, cos, sin, walkable]);

  const rodRef = useRef<THREE.Group>(null);
  const floatRef = useRef<THREE.Mesh>(null);
  useEffect(() => {
    const rod = rodRef.current;
    const float = floatRef.current;
    if (!rod || !float) return;
    const droop = [0, -0.05] as const;
    bendRod(parts.rod, parts.straight, droop);
    rod.updateWorldMatrix(true, false);
    tipOf(rod, droop, float.position).y -= HANGS_M;
    layLine(parts.line, rod, droop, float.position.clone().setY(float.position.y + 0.07), 0, -Infinity);
  }, [parts, lies]);

  return (
    <group name="rod-on-the-bank">
      <mesh name="rod-fork" geometry={fork} material={material} position={lies.stick} rotation={[0, Math.PI / 2 - bearing, 0]} castShadow />
      <group visible={there}>
        <group ref={rodRef} position={lies.grip} rotation={new THREE.Euler(-lies.lift, Math.PI / 2 - bearing, 0, 'YXZ')}>
          <mesh
            name="rod"
            geometry={parts.rod}
            material={material}
            castShadow
            onClick={(event) => {
              if (!there) return;
              event.stopPropagation();
              onTouch?.('rod');
            }}
          />
          <mesh name="reel" geometry={parts.reel} material={material} />
          <mesh name="spool" geometry={parts.spool} material={material} position={[...REEL_AT]} />
        </group>
        <mesh ref={floatRef} name="float" geometry={parts.float} material={material} />
        <primitive object={parts.line} />
      </group>
    </group>
  );
}

// --- In the hand -------------------------------------------------------------

/** How far up it is held, in radians, by what is going on. */
const LIFT: Readonly<Record<FishingState['phase'], number>> = {
  stowed: 0.6,
  ready: 0.66,
  casting: 0.3,
  soaking: 0.3,
  nibble: 0.36,
  playing: 0.62,
  landed: 0.92,
};
/** As far across as the tip is ever pulled, in metres. */
const MOST_BEND_M = 0.62;
/** What is on the end of the line hangs this far under the tip. */
const FISH_HANGS_M = 0.2;

/**
 * How far through a cast the rod is, 0 straight back over the shoulder to 1
 * down at the water, given how much of it has gone by.
 */
export function castSwing(gone: number): number {
  if (gone < 0.42) return -Math.sin((gone / 0.42) * (Math.PI / 2));
  const t = Math.min(1, (gone - 0.42) / 0.2);
  return -1 + 2 * t * t * (3 - 2 * t);
}
/** And when the line has left it. */
const LET_GO = 0.56;

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

export interface RodInTheHandProps {
  ritual: RitualState;
  player: PlayerState;
  settings: RenderSettings;
  swing: React.RefObject<HeldSwing>;
  material: THREE.Material;
  handMaterial: THREE.Material;
  /** Whether both hands are wanted for something else just now. */
  busy: () => boolean;
}

/** Mounted when it is picked up, so that this runs after the head has moved and not before. */
export function RodInTheHand({ ritual, player, settings, swing, material, handMaterial, busy }: RodInTheHandProps): React.ReactElement {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const parts = useRod();
  const hand = useMemo(() => createGripGeometry(), []);
  useEffect(() => () => hand.dispose(), [hand]);
  const rodRef = useRef<THREE.Group>(null);
  const spoolRef = useRef<THREE.Mesh>(null);
  const floatRef = useRef<THREE.Mesh>(null);
  const fishRef = useRef<THREE.Mesh>(null);
  const now = useRef({ lift: 0.9, turn: 0, bend: [0, 0] as [number, number], bent: [9, 9] as [number, number], out: 0, seconds: 0 });
  const tip = useMemo(() => new THREE.Vector3(), []);
  const pull = useMemo(() => new THREE.Vector3(), []);
  const away = useMemo(() => new THREE.Quaternion(), []);
  const line = useMemo(() => new THREE.Vector3(), []);

  /** What came up, by name: there is only ever one thing on the line. */
  const landed = ritual.fishing.phase === 'landed' ? (ritual.fishing.caught.at(-1)?.label ?? null) : null;
  const fish = useMemo(() => {
    if (landed === null) return null;
    const made = FISH_LOOKS[landed];
    return made ? createFishGeometry(made) : createWeedGeometry();
  }, [landed]);
  useEffect(() => () => fish?.dispose(), [fish]);

  useFrame((_, delta) => {
    const rod = rodRef.current;
    const float = floatRef.current;
    const water = ritual.water;
    if (!rod || !float || !water) return;
    const dt = Math.min(0.1, delta);
    const { fishing } = ritual;
    const { phase } = fishing;
    const pose = now.current;
    pose.seconds += dt;
    const still = settings.reducedMotion;
    const away1 = busy();
    rod.visible = !away1;

    // --- Where the arm has it ---
    const out = phase === 'soaking' || phase === 'nibble' || phase === 'playing';
    const gone = phase === 'casting' ? 1 - fishing.castSeconds / CAST_SECONDS : 1;
    const load = fishing.hooked ? Math.min(1.1, fishing.hooked.tension) : 0;
    let lift = LIFT[phase] + (phase === 'playing' ? load * 0.12 : 0) + player.pitch * 0.45;
    if (phase === 'casting' && !still) {
      const swung = castSwing(gone);
      lift = swung < 0 ? 0.66 - swung * 1.15 : 0.66 - swung * 0.42;
    }
    const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    const [hx, hy, hz] = holdPointFor(
      player,
      swing.current,
      { reach: 0.44, below: 0.255, aside: Math.min(0.205, 0.44 * wide * 0.74) },
      player.pitch * 0.8,
    );
    const facing = player.facing + swing.current.yaw;
    const at = Math.atan2(fishing.floatZ - hz, fishing.floatX - hx);
    const turn = out ? Math.max(-0.9, Math.min(0.9, wrap(at - facing))) * 0.6 - 0.05 : -0.13;
    const ease = 1 - Math.exp(-(phase === 'casting' ? 30 : 7) * dt);
    const was = pose.lift;
    pose.lift += (lift - pose.lift) * ease;
    pose.turn += (turn - pose.turn) * ease;
    rod.position.set(hx, hy, hz);
    rod.rotation.set(-pose.lift, Math.PI / 2 - (facing + pose.turn), 0, 'YXZ');
    rod.updateWorldMatrix(true, false);

    // --- What it is doing about it ---
    const [across, up] = pose.bend;
    tipOf(rod, [across, up], tip);
    pull.set(fishing.floatX, water.shore.surfaceY, fishing.floatZ).sub(tip).normalize();
    rod.getWorldQuaternion(away).invert();
    pull.applyQuaternion(away);
    // Straight down the line of the rod it cannot be bent any further.
    const side = Math.hypot(pull.x, pull.y);
    let bentBy = load ** 1.25 * MOST_BEND_M * Math.min(1, side * 1.5);
    if (phase === 'nibble') bentBy += fishing.bob * 0.05 * (still ? 0.6 : 0.55 + 0.45 * Math.sin(pose.seconds * 23));
    let wantX = (pull.x / (side || 1)) * bentBy;
    let wantY = (pull.y / (side || 1)) * bentBy - 0.012;
    if (phase === 'casting' && !still) wantY -= Math.max(-0.42, Math.min(0.42, ((pose.lift - was) / Math.max(0.004, dt)) * 0.045));
    if (phase === 'landed') {
      wantX = 0;
      wantY = landed === null ? -0.05 : -0.1 - (FISH_LOOKS[landed]?.longM ?? 0.2) * 0.34;
    }
    const whip = 1 - Math.exp(-(phase === 'casting' || phase === 'nibble' ? 34 : 9) * dt);
    pose.bend = [across + (wantX - across) * whip, up + (wantY - up) * whip];
    if (Math.hypot(pose.bend[0] - pose.bent[0], pose.bend[1] - pose.bent[1]) > 0.0008) {
      bendRod(parts.rod, parts.straight, pose.bend);
      pose.bent = [...pose.bend];
    }
    tipOf(rod, pose.bend, tip);

    // --- The float, and the line to it ---
    const ride = water.shore.surfaceY + waveHeight(water, fishing.floatX, fishing.floatZ);
    const flying = phase === 'casting' ? (still ? gone : Math.max(0, (gone - LET_GO) / (1 - LET_GO))) : 0;
    let slack = 0;
    float.rotation.set(0, 0, 0);
    if (out) {
      // Under altogether when something has it, and leaning after the line.
      float.position.set(fishing.floatX, ride + 0.03 - fishing.bob * 0.11 - Math.min(1, load) * 0.045, fishing.floatZ);
      if (load > 0) {
        float.rotation.set(0, Math.PI / 2 - at, 0, 'YXZ');
        float.rotation.x = -0.7 * Math.min(1, load + 0.2);
      }
      slack = tip.distanceTo(float.position) * (phase === 'playing' ? 0.012 / (0.3 + load) : 0.075);
    } else if (flying > 0) {
      const [x, y, z] = [tip.x, tip.y, tip.z];
      float.position.set(
        x + (fishing.floatX - x) * flying,
        y + (ride - y) * flying + fishing.castDistanceM * 0.42 * flying * (1 - flying),
        z + (fishing.floatZ - z) * flying,
      );
      slack = -fishing.castDistanceM * 0.02 * flying;
    } else {
      float.position.set(tip.x, tip.y - HANGS_M, tip.z);
    }
    line.copy(float.position);
    const caught = fishRef.current;
    if (caught) {
      line.set(tip.x, tip.y - FISH_HANGS_M, tip.z);
      caught.position.copy(line);
      const dx = player.position.x - tip.x;
      const dz = player.position.z - tip.z;
      // Its side to them, turning a little one way and the other.
      caught.rotation.set(0, Math.atan2(-dz, dx) + 0.35 + (still ? 0 : Math.sin(pose.seconds * 1.7) * 0.4), 0);
      caught.visible = !away1;
    }
    float.visible = caught === null && (out || !away1);
    parts.line.visible = !away1;
    if (float.visible) line.y += 0.075;
    layLine(parts.line, rod, pose.bend, line, slack, ride + 0.01);

    // --- The reel ---
    const spool = spoolRef.current;
    if (spool) {
      const run = fishing.hooked ? fishing.hooked.distanceM : pose.out;
      if (fishing.hooked) spool.rotation.x += (fishing.effort * dt * 9 + (pose.out - run) * 14) * (still ? 0.4 : 1);
      pose.out = run;
    }
  });

  return (
    <group name="rod-in-the-hand">
      <group ref={rodRef} name="rod-held">
        <mesh name="hand" geometry={hand} material={handMaterial} castShadow={false} />
        <mesh name="rod" geometry={parts.rod} material={material} frustumCulled={false} castShadow={false} />
        <mesh name="reel" geometry={parts.reel} material={material} castShadow={false} />
        <mesh ref={spoolRef} name="spool" geometry={parts.spool} material={material} position={[...REEL_AT]} castShadow={false} />
        <LitInTheHand rig={OVER_THE_ROD} level={() => (busy() ? 0 : 1)} />
      </group>
      <mesh ref={floatRef} name="float" geometry={parts.float}>
        <meshBasicMaterial map={kitTexture()} toneMapped={false} />
      </mesh>
      {fish && <mesh ref={fishRef} name="fish" geometry={fish} material={material} castShadow={false} />}
      <primitive object={parts.line} />
    </group>
  );
}
