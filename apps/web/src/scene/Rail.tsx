/**
 * Their arms, out to either side.
 *
 * Which is how anybody goes along the top of anything, and it is most of what
 * there is to go by up there. They go down on the side that is going over, and
 * on the side that somebody puts their weight, and level is what steady looks
 * like. For whoever has asked for the picture not to tip, it is all there is.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { isUp, type PlayerState, type RitualState } from '@somemore/sim';
import { ARM_FROM_THE_PALM, createOpenHandGeometry } from '../render/hand.js';
import type { RenderSettings } from '../render/ps1.js';
import { LitInTheHand, type HandRig } from './HandLights.js';
import { armsRound } from './rail.js';

/**
 * From between the eyes: how far out to the side a hand is, how far under, and
 * how far in front, and how far down it goes from there and how far up with
 * somebody right over. And an elbow. They are up as high as that so as to be
 * over the words, which come up from the bottom on the left.
 */
const HAND = { aside: 0.52, below: 0.055, ahead: 0.52, drops: 0.2, rises: 0.2 } as const;
const ELBOW = { below: 0.24, ahead: 0.35 } as const;
/** The same, in a picture that is so much taller than it is wide that there is no side to it for them to be out at. They are down by the bottom of it already. */
const TALL_HAND = { aside: 0.5, below: 0.35, ahead: 0.74, drops: 0.1, rises: 0.24 } as const;
const TALL_ELBOW = { below: 0.45, ahead: 0.5 } as const;
const TALL = 0.8;
/** An elbow is this much of the way out that the hand is. */
const HALF_WAY = 0.5;
/** No further across the picture than this, whatever shape it is: half of it is one. */
const ACROSS = 0.78;

/**
 * Where one of them is to somebody looking straight ahead, and where its elbow
 * is: +Z is away and +X to their left. `round` is as `armsRound` has it, and
 * `out` is 0..1 how far up they have got.
 */
export function armAt(side: 'right' | 'left', { fov, aspect }: { readonly fov: number; readonly aspect: number }, round: number, out: number): { hand: [number, number, number]; elbow: [number, number, number] } {
  const [hand, elbow] = aspect < TALL ? [TALL_HAND, TALL_ELBOW] : [HAND, ELBOW];
  const widest = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect * hand.ahead * ACROSS;
  const way = side === 'right' ? 1 : -1;
  const aside = -way * Math.min(hand.aside, widest);
  const over = way * round;
  const drops = over * (over > 0 ? hand.drops : hand.rises) + (1 - out) * 0.4;
  return { hand: [aside, -hand.below - drops, hand.ahead], elbow: [aside * HALF_WAY, -elbow.below - drops * 0.35, elbow.ahead] };
}

/** Over the two of them, and there is nothing out there for it to come from but the sky. +Z is away and +X to their left. */
const UNDER_THE_SKY: HandRig = [
  { at: [-0.3, 0.3, 0.3], colour: 0xb4c4e0, strength: 0.16, reach: 0.9, decay: 1.4 },
  { at: [0.3, 0.3, 0.3], colour: 0xb4c4e0, strength: 0.16, reach: 0.9, decay: 1.4 },
  { at: [0, 0.05, -0.1], colour: 0xffd9b0, strength: 0.1, reach: 1, decay: 1.4 },
];

export interface ArmsOutProps {
  ritual: RitualState;
  player: PlayerState;
  settings: RenderSettings;
  handMaterial: THREE.Material;
  /** Written here: whether these are in the picture, and so whether anything else in the right hand is not. */
  upRef: React.RefObject<boolean>;
}

/** Mounted after the world is, so that this runs after the head has moved and not before. */
export function ArmsOut(props: ArmsOutProps): React.ReactElement | null {
  const [there, setThere] = useState(false);
  useEffect(() => setThere(true), []);
  return there ? <Arms {...props} /> : null;
}

const SIDES = ['right', 'left'] as const;

function Arms({ ritual, player, settings, handMaterial, upRef }: ArmsOutProps): React.ReactElement {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const both = useRef<THREE.Group>(null);
  const hands = useRef<(THREE.Mesh | null)[]>([]);
  const geometries = useMemo(() => SIDES.map((side) => createOpenHandGeometry(0, side)), []);
  useEffect(
    () => () => {
      for (const geometry of geometries) geometry.dispose();
    },
    [geometries],
  );
  useEffect(
    () => () => {
      upRef.current = false;
    },
    [upRef],
  );
  const lies = useMemo(() => {
    const [right, up, away] = ARM_FROM_THE_PALM;
    return [new THREE.Vector3(-right, up, away), new THREE.Vector3(right, up, away)];
  }, []);
  const arm = useMemo(() => new THREE.Vector3(), []);
  /** 0 down by their sides, 1 out. And how far round they have got. */
  const at = useRef({ out: 0, round: 0 });

  useFrame(({ clock }, delta) => {
    const group = both.current;
    const { rail, torch } = ritual;
    if (!group || !rail) return;
    const now = at.current;
    const dt = Math.min(0.1, delta);
    const { reducedMotion } = settings;
    const wanted = isUp(rail) ? 1 : 0;
    now.out = reducedMotion ? wanted : wanted + (now.out - wanted) * Math.exp(-(wanted ? 6 : 9) * dt);
    group.visible = now.out > 0.02;
    upRef.current = group.visible;
    if (!group.visible) return;
    now.round += (armsRound(rail, player.facing) - now.round) * (1 - Math.exp(-14 * dt));

    group.position.copy(camera.position);
    group.rotation.set(0, Math.PI / 2 - player.facing, 0);
    const seconds = clock.elapsedTime;
    const shakes = reducedMotion ? 0 : 0.3 + Math.min(1, Math.abs(rail.speed));
    hands.current.forEach((hand, i) => {
      if (!hand) return;
      // The torch is in the left one, and that is where it stays.
      hand.visible = i === 0 || !torch.held;
      const at = armAt(SIDES[i]!, camera, now.round, now.out);
      hand.position.fromArray(at.hand);
      hand.position.y += (Math.sin(seconds * 2.3 + i * 2.1) * 0.007 + Math.sin(seconds * 3.7 + i) * 0.005) * shakes;
      arm.fromArray(at.elbow).sub(hand.position).normalize();
      hand.quaternion.setFromUnitVectors(lies[i]!, arm);
    });
  });

  return (
    <group ref={both} name="arms-out" visible={false}>
      {geometries.map((geometry, i) => (
        <mesh
          key={i}
          ref={(mesh) => {
            hands.current[i] = mesh;
          }}
          geometry={geometry}
          material={handMaterial}
          castShadow={false}
          frustumCulled={false}
        />
      ))}
      <LitInTheHand rig={UNDER_THE_SKY} level={() => at.current.out} />
    </group>
  );
}
