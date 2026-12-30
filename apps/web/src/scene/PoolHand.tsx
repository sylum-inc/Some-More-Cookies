/**
 * A hand in one of the rock pools.
 *
 * The end of its finger is where the simulation has the finger, down on
 * whatever is there. The rest of it comes in from beside them, and is turned
 * every frame to lie along whatever line there is from the one to the other:
 * from the elbow and not from the shoulder, because somebody who is looking
 * down their own arm sees a sleeve and no hand. Where it goes through the top
 * of the water there are rings.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SHELF, outOfFrame, type PlayerState, type RitualState } from '@somemore/sim';
import { ARM_FROM_THE_FINGER, createPointingGeometry } from '../render/hand.js';
import type { RenderSettings } from '../render/ps1.js';
import { createRingsGeometry, createRingsMaterial } from '../render/rings.js';
import { restsAt } from '../render/tidepools.js';
import { LitInTheHand, type HandRig } from './HandLights.js';

/** From the eye: across, down and out. And where the hand is before it is wanted, which is out of the picture. */
const ELBOW = { aside: 0.42, below: 0.5, ahead: 0.24 };
const PUT_BY = { aside: 0.5, below: 0.42, ahead: 0.42 };
/** An arm is this thick, and there is a rim to get it over. */
const CLEAR_M = SHELF.topM + 0.05;

/** +Z is out along the arm and +X to their left. The night, mostly: whatever fire there is is twenty paces off. */
const OVER_THE_WATER: HandRig = [
  { at: [0.16, 0.3, -0.12], colour: 0xc4d4ec, strength: 0.2, reach: 0.9, decay: 1.5 },
  { at: [-0.2, 0.2, -0.2], colour: 0xffdcb8, strength: 0.08, reach: 0.8, decay: 1.5 },
  // The torch, from the other hand.
  { at: [0.3, 0.42, -0.3], colour: 0xffc27a, strength: 0.42, reach: 1.3, decay: 1.4 },
];

/** What there is of the sky to see in the side of a ripple. */
const BY_DAY = new THREE.Color(0.2, 0.225, 0.25);

/** The rings on a lake are as wide as a hand. These are as wide as a finger. */
const RING = { scale: 0.13, many: 6, lastsS: 1.4, every: 0.3 };

export interface PoolHandProps {
  ritual: RitualState;
  player: PlayerState;
  settings: RenderSettings;
  handMaterial: THREE.Material;
  /** Written here: whether it is in the picture, and so whether anything else in that hand is not. */
  upRef: React.RefObject<boolean>;
}

/** Mounted after the world is, so that this runs after the head has moved and not before. */
export function PoolHand(props: PoolHandProps): React.ReactElement | null {
  const [there, setThere] = useState(false);
  useEffect(() => setThere(true), []);
  return there ? <Hand {...props} /> : null;
}

function Hand({ ritual, player, settings, handMaterial, upRef }: PoolHandProps): React.ReactElement {
  const camera = useThree((state) => state.camera);
  const group = useRef<THREE.Group>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(createPointingGeometry, []);
  const ringGeometry = useMemo(createRingsGeometry, []);
  const ringMaterial = useMemo(createRingsMaterial, []);
  useEffect(() => () => [geometry, ringGeometry, ringMaterial].forEach((made) => made.dispose()), [geometry, ringGeometry, ringMaterial]);
  useEffect(
    () => () => {
      upRef.current = false;
    },
    [upRef],
  );
  const at = useRef({ up: 0, tip: new THREE.Vector3(), wet: false, sinceRing: 0, next: 0, ring: Array.from({ length: RING.many }, () => ({ x: 0, z: 0, age: Infinity, much: 0 })) });
  const scratch = useMemo(
    () => ({ to: new THREE.Vector3(), end: new THREE.Vector3(), arm: new THREE.Vector3(), lies: new THREE.Vector3(), turn: new THREE.Quaternion(), one: new THREE.Object3D(), colour: new THREE.Color() }),
    [],
  );

  useFrame((_, delta) => {
    const [hand, water] = [group.current, rings.current];
    const { tidepools, stargazing } = ritual;
    if (!hand || !water || !tidepools) return;
    const now = at.current;
    const dt = Math.min(0.1, delta);
    const pool = tidepools.over === null ? undefined : tidepools.pools[tidepools.over];
    const finger = pool ? tidepools.finger : null;
    const { reducedMotion } = settings;
    const { to, end, arm, lies, turn, one, colour } = scratch;

    if (finger && pool) {
      const { x, z } = outOfFrame({ ...pool, rotation: tidepools.rotation }, finger.x, finger.z);
      to.set(x, restsAt(pool, finger.x, finger.z), z);
      // From nowhere it comes to the place. Already in, it is drawn through the water to it.
      if (now.up < 0.05 || reducedMotion) now.tip.copy(to);
      else now.tip.lerp(to, 1 - Math.exp(-18 * dt));
    }
    now.up = reducedMotion ? (finger ? 1 : 0) : THREE.MathUtils.clamp(now.up + dt * (finger ? 5.5 : -3.6), 0, 1);
    hand.visible = now.up > 0;
    upRef.current = hand.visible;

    const [cos, sin] = [Math.cos(player.facing), Math.sin(player.facing)];
    const fromEye = ({ aside, below, ahead }: typeof ELBOW, out: THREE.Vector3): THREE.Vector3 =>
      out.set(camera.position.x + cos * ahead - sin * aside, camera.position.y - below, camera.position.z + sin * ahead + cos * aside);
    if (hand.visible) {
      const k = now.up * now.up * (3 - 2 * now.up);
      fromEye(PUT_BY, end).lerp(now.tip, k);
      // And over the edge on the way, not through it.
      end.y += Math.sin(Math.PI * k) * 0.1;
      fromEye(ELBOW, arm).sub(end);
      if (pool) {
        // High enough to be over the edge of it by the time it gets there.
        const flat = Math.hypot(arm.x, arm.z);
        const [ax, az] = [arm.x / flat, arm.z / flat];
        const [ox, oz] = [end.x - pool.x, end.z - pool.z];
        const along = ox * ax + oz * az;
        const edge = -along + Math.sqrt(Math.max(0, along * along + pool.radiusM ** 2 - ox * ox - oz * oz));
        arm.y = Math.max(arm.y, (flat * (CLEAR_M - end.y)) / Math.max(0.05, edge));
      }
      arm.normalize();
      hand.position.copy(end);
      hand.rotation.set(0, Math.PI / 2 - player.facing, 0);
      const [right, up, away] = ARM_FROM_THE_FINGER;
      lies.set(-right, up, away).applyQuaternion(hand.quaternion);
      hand.quaternion.premultiply(turn.setFromUnitVectors(lies, arm));
    }

    // Where it goes through the top of the water, going in, coming out and being moved.
    const wet = hand.visible && end.y < SHELF.waterM;
    now.sinceRing += dt;
    const through = wet && arm.y > 0.05 ? (SHELF.waterM - end.y) / arm.y : 0;
    const [x, z] = [end.x + arm.x * through, end.z + arm.z * through];
    const last = now.ring[(now.next + RING.many - 1) % RING.many]!;
    const moved = wet && now.wet && now.sinceRing > RING.every && Math.hypot(last.x - x, last.z - z) > 0.03;
    if (wet !== now.wet || moved) {
      Object.assign(now.ring[now.next]!, { x, z, age: 0, much: moved ? 0.6 : 1 });
      now.next = (now.next + 1) % RING.many;
      now.sinceRing = 0;
    }
    now.wet = wet;
    colour.setRGB(0.05, 0.065, 0.085).lerp(BY_DAY, stargazing.sky.sun.daylight);
    const shade = [colour.r, colour.g, colour.b] as const;
    let any = false;
    now.ring.forEach((ring, i) => {
      ring.age += dt;
      const k = ring.age / RING.lastsS;
      any ||= k < 1;
      one.position.set(ring.x, ring.z, 0).divideScalar(RING.scale);
      one.scale.setScalar(k < 1 ? 0.12 + ring.age * 1.5 : 0);
      one.updateMatrix();
      water.setMatrixAt(i, one.matrix);
      const much = ring.much * Math.max(0, 1 - k) ** 1.5;
      water.setColorAt(i, colour.setRGB(shade[0] * much, shade[1] * much, shade[2] * much));
    });
    water.visible = any;
    water.instanceMatrix.needsUpdate = true;
    if (water.instanceColor) water.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <group ref={group} name="pool-hand" visible={false}>
        <mesh geometry={geometry} material={handMaterial} castShadow={false} frustumCulled={false} />
        <LitInTheHand rig={OVER_THE_WATER} level={(lamp) => (lamp < 2 || (ritual.torch.held && ritual.torch.on) ? at.current.up : 0)} />
      </group>
      {/* Laid flat, so that their y is the world's z. */}
      <group position={[0, SHELF.waterM + 0.002, 0]} rotation={[Math.PI / 2, 0, 0]} scale={RING.scale}>
        <instancedMesh ref={rings} name="pool-rings" args={[ringGeometry, ringMaterial, RING.many]} frustumCulled={false} renderOrder={2} />
      </group>
    </>
  );
}
