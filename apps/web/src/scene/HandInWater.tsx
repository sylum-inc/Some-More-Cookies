/**
 * A hand on something: in one of the rock pools, or a box of hot water by a
 * fire, or a finger to a sheet with a light behind it.
 *
 * The end of it is where the simulation has it. The rest of it comes in from
 * beside them, and is turned every frame to lie along whatever line there is
 * from the one to the other: from the elbow and not from the shoulder, because
 * somebody who is looking down their own arm sees a sleeve and no hand. Where
 * there is water, and it goes through the top of that, there are rings, and as
 * much of it as is in there is the colour that the water makes of it.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { PlayerState } from '@somemore/sim';
import type { RenderSettings } from '../render/ps1.js';
import type { SmallRings } from '../render/rings.js';
import type { Point } from '../render/tubes.js';
import { Dipped } from '../render/underwater.js';
import { LitInTheHand, type HandRig } from './HandLights.js';

/** From the eye: across, down and out. */
export interface FromTheEye {
  readonly aside: number;
  readonly below: number;
  readonly ahead: number;
}

/** Where the hand is before it is wanted, which is out of the picture. */
const PUT_BY: FromTheEye = { aside: 0.5, below: 0.42, ahead: 0.42 };
/** How often a hand going through it makes another ring. */
const RING_EVERY_S = 0.3;

/** What it is going to, and where on it or in it. */
export interface Dip {
  /** Where the end of the hand is wanted, in the world, written to `out`. False for not at all. */
  readonly wanted: (out: THREE.Vector3) => boolean;
  /** How high the top of the water is, if this is water, and how far under that a thing is as much the colour of it as it will be. */
  readonly waterY?: () => number;
  readonly deepM?: number;
  /** How far under where it is the lowest of it is, when that is not the end of a finger. */
  readonly below?: number;
  /** From there, going that way, how far it is to the edge of whatever holds it. Null, or not there, for nothing in the way. */
  readonly toEdge?: (x: number, z: number, ax: number, az: number) => number | null;
  /** How far from there it is to the nearest side, for rings, where they could be seen on the other side of it. */
  readonly room?: (x: number, z: number) => number;
  /** How high an arm has to be by then. */
  readonly clearY?: () => number;
  readonly elbow: () => FromTheEye;
}

export interface HandInWaterProps {
  name: string;
  dip: Dip;
  /** The hands there are for it, and which of them it is. */
  hands: readonly THREE.BufferGeometry[];
  which?: () => number;
  /** From the end of the hand, which way the arm is: `ARM_FROM_THE_FINGER`, or whichever hand's it is. */
  arm: Point;
  rig: HandRig;
  /** How far up each of the lamps in that is, when the hand is. */
  lit: (lamp: number) => number;
  /** Where it goes through the water. Whoever has them steps them. */
  rings?: SmallRings;
  /** Where the hand is, for whoever wants to stand something on it. */
  frameRef?: React.RefObject<THREE.Group | null>;
  player: PlayerState;
  settings: RenderSettings;
  material: THREE.Material;
  /** Written here: whether it is in the picture, and so whether anything else in that hand is not. */
  upRef: React.RefObject<boolean>;
}

/** Mounted after the world is, so that this runs after the head has moved and not before. */
export function HandInWater(props: HandInWaterProps): React.ReactElement | null {
  const [there, setThere] = useState(false);
  useEffect(() => setThere(true), []);
  return there ? <Hand {...props} /> : null;
}

function Hand({ name, dip, hands, which, arm: armLies, rig, lit, rings, frameRef, player, settings, material, upRef }: HandInWaterProps): React.ReactElement {
  const camera = useThree((state) => state.camera);
  const own = useRef<THREE.Group>(null);
  const group = frameRef ?? own;
  const mesh = useRef<THREE.Mesh>(null);
  useEffect(
    () => () => {
      upRef.current = false;
    },
    [upRef],
  );
  const at = useRef({ up: 0, tip: new THREE.Vector3(), wet: false });
  const dipped = useMemo(() => new Map(dip.waterY && dip.deepM ? hands.map((made) => [made, new Dipped(made)] as const) : []), [dip, hands]);
  const scratch = useMemo(
    () => ({ to: new THREE.Vector3(), end: new THREE.Vector3(), arm: new THREE.Vector3(), lies: new THREE.Vector3(), turn: new THREE.Quaternion() }),
    [],
  );

  useFrame((_, delta) => {
    const hand = group.current;
    if (!hand || !mesh.current) return;
    const now = at.current;
    const dt = Math.min(0.1, delta);
    const { reducedMotion } = settings;
    const { to, end, arm, lies, turn } = scratch;

    const wanted = dip.wanted(to);
    if (wanted) {
      // From nowhere it comes to the place. Already in, it is drawn through the water to it.
      if (now.up < 0.05 || reducedMotion) now.tip.copy(to);
      else now.tip.lerp(to, 1 - Math.exp(-18 * dt));
      // The one it went in as is the one it comes out as.
      if (now.up === 0) mesh.current.geometry = hands[which?.() ?? 0]!;
    }
    now.up = reducedMotion ? (wanted ? 1 : 0) : THREE.MathUtils.clamp(now.up + dt * (wanted ? 5.5 : -3.6), 0, 1);
    hand.visible = now.up > 0;
    upRef.current = hand.visible;

    const [cos, sin] = [Math.cos(player.facing), Math.sin(player.facing)];
    const fromEye = ({ aside, below, ahead }: FromTheEye, out: THREE.Vector3): THREE.Vector3 =>
      out.set(camera.position.x + cos * ahead - sin * aside, camera.position.y - below, camera.position.z + sin * ahead + cos * aside);
    if (hand.visible) {
      const k = now.up * now.up * (3 - 2 * now.up);
      fromEye(PUT_BY, end).lerp(now.tip, k);
      // And over the edge on the way, not through it.
      end.y += Math.sin(Math.PI * k) * 0.1;
      fromEye(dip.elbow(), arm).sub(end);
      const flat = Math.hypot(arm.x, arm.z) || 1e-3;
      const edge = dip.toEdge?.(end.x, end.z, arm.x / flat, arm.z / flat) ?? null;
      // High enough to be over the edge of it by the time it gets there.
      if (edge !== null) arm.y = Math.max(arm.y, (flat * ((dip.clearY?.() ?? end.y) - end.y)) / Math.max(0.05, edge));
      arm.normalize();
      hand.position.copy(end);
      hand.rotation.set(0, Math.PI / 2 - player.facing, 0);
      const [right, up, away] = armLies;
      lies.set(-right, up, away).applyQuaternion(hand.quaternion);
      hand.quaternion.premultiply(turn.setFromUnitVectors(lies, arm));
      const inIt = dipped.get(mesh.current.geometry);
      if (inIt) {
        hand.updateMatrixWorld();
        inIt.in(mesh.current.matrixWorld, dip.waterY!(), dip.deepM!);
      }
    }

    // Where it goes through the top of the water, going in, coming out and being moved.
    if (!rings || !dip.waterY) return;
    const top = dip.waterY();
    const wet = hand.visible && end.y - (dip.below ?? 0) < top;
    const through = wet && arm.y > 0.05 ? (top - end.y) / arm.y : 0;
    const [x, z] = [end.x + arm.x * through, end.z + arm.z * through];
    const { last } = rings;
    const moved = wet && now.wet && last.age > RING_EVERY_S && Math.hypot(last.x - x, last.z - z) > 0.03;
    if (wet !== now.wet || moved) rings.drop(x, z, moved ? 0.6 : 1, dip.room?.(x, z));
    now.wet = wet;
  });

  return (
    <group ref={group} name={name} visible={false}>
      <mesh ref={mesh} geometry={hands[0]!} material={material} castShadow={false} frustumCulled={false} />
      <LitInTheHand rig={rig} level={(lamp) => at.current.up * lit(lamp)} />
    </group>
  );
}
