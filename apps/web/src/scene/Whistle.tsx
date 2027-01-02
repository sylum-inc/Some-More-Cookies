/**
 * Two thumbs, and a blade of grass between them.
 *
 * Up where it can be blown on, which is also where it can be looked at: what it
 * does there is the whole of what there is to go by for anybody who cannot hear
 * it. Slack, it hangs over and flaps. Tight, it stands up. Nearly right, it is a
 * blur. Whether there is a note in that is `whistle.ts`, and nothing here is.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { PICK_S, type PlayerState, type RitualState } from '@somemore/sim';
import { Blade, bladeTexture } from '../render/blade.js';
import { createWhistlingGeometry } from '../render/hand.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import type { HeldSwing } from './cameraMotion.js';
import { LitInTheHand, type HandRig } from './HandLights.js';
import { holdPointFor, type Hold } from './hold.js';

/** Where the slot between the thumbs is from the eye, held up to be looked at and up at the mouth. */
const HELD = { reach: 0.205, below: 0.084 };
const BLOWN = { reach: 0.178, below: 0.08 };
/** A frame as wide as this has words down the left of it, and they are held this much to the right of those. */
const WIDE = 1.2;
const ASIDE_M = 0.042;
/** And one that is a good deal taller than it is wide has room for both of them from this much further off, and words under them. */
const TALL = 0.75;
const FURTHER = 1.24;
/** The buttons are down the right of that one, and a slack blade hangs over to the right. */
const BACK_M = -0.01;

/** Where they are from the eye, in a picture that shape, this near to being blown on. */
export function whereHeld(aspect: number, near: number): Hold {
  const { lerp } = THREE.MathUtils;
  return {
    reach: lerp(HELD.reach, BLOWN.reach, near) * (aspect < TALL ? FURTHER : 1),
    below: lerp(HELD.below, BLOWN.below, near),
    aside: aspect > WIDE ? ASIDE_M : aspect < TALL ? BACK_M : 0,
  };
}

/** How much further apart they are when it has slipped. */
const JUMPS_M = 0.0045;

/** +Z is away and +X to their left. The fire is behind them or beside them, and the rest of it is the night. */
const UP_AT_IT: HandRig = [
  { at: [-0.17, 0.17, -0.13], colour: 0xffdcb8, strength: 0.2, reach: 0.8, decay: 1.5 },
  { at: [0.13, 0.2, 0.1], colour: 0xa9c0e4, strength: 0.17, reach: 0.8, decay: 1.5 },
  { at: [0, 0, 0], colour: 0xffffff, strength: 0, reach: 1, decay: 2 },
];

export interface WhistlingHandsProps {
  ritual: RitualState;
  player: PlayerState;
  settings: RenderSettings;
  swing: React.RefObject<HeldSwing>;
  handMaterial: THREE.Material;
  /** Written here: whether these are in the picture, and so whether anything else in a hand is not. */
  upRef: React.RefObject<boolean>;
}

/** Mounted after the world is, so that this runs after the head has moved and not before. */
export function WhistlingHands(props: WhistlingHandsProps): React.ReactElement | null {
  const [there, setThere] = useState(false);
  useEffect(() => setThere(true), []);
  return there ? <Hands {...props} /> : null;
}

function Hands({ ritual, player, settings, swing, handMaterial, upRef }: WhistlingHandsProps): React.ReactElement {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const both = useRef<THREE.Group>(null);
  const hands = useRef<(THREE.Mesh | null)[]>([]);
  const geometries = useMemo(() => (['right', 'left'] as const).map(createWhistlingGeometry), []);
  const blade = useMemo(() => new Blade(), []);
  const grass = useMemo(() => createPs1Material({ tier: 'hero', settings, map: bladeTexture(), roughness: 0.85, sheen: 0.3, vertexColors: true }), [settings]);
  useEffect(
    () => () => {
      releasePs1Material(grass);
      grass.dispose();
    },
    [grass],
  );
  useEffect(
    () => () => {
      for (const geometry of [...geometries, blade]) geometry.dispose();
    },
    [geometries, blade],
  );
  useEffect(
    () => () => {
      upRef.current = false;
    },
    [upRef],
  );
  /** 0 down out of the picture, 1 up. How far to the mouth, and how far apart. */
  const at = useRef({ up: 0, near: 0, gap: 0, tight: 0.3, frame: 0 });

  useFrame(({ clock }, delta) => {
    const group = both.current;
    const { whistle } = ritual;
    if (!group || !whistle) return;
    const dt = Math.min(0.1, delta);
    const now = at.current;
    const { reducedMotion } = settings;
    const to = (from: number, target: number, rate: number): number => (reducedMotion ? target : target + (from - target) * Math.exp(-rate * dt));
    // Down among the grass for as long as it takes to pull one up.
    const picking = whistle.readyS > PICK_S * 0.55;
    const wanted = whistle.idleS !== null && !picking;
    now.up = to(now.up, wanted ? 1 : 0, wanted ? 11 : 6);
    now.near = to(now.near, whistle.breath, 9);
    now.gap = to(now.gap, whistle.slipped && whistle.breath > 0.3 ? 1 : 0, 26);
    now.tight = to(now.tight, whistle.tight, 20);
    now.frame += 1;

    group.visible = now.up > 0.02;
    upRef.current = group.visible;
    if (!group.visible) return;

    const seconds = clock.elapsedTime;
    const { breath, shakes, speaks } = whistle;
    // A note is quicker than there are pictures of it, so it is somewhere else in every one.
    const blur = (now.frame % 2 === 0 ? 1 : -1) * (0.7 + 0.3 * Math.sin(seconds * 37));
    const flaps = Math.sin(seconds * 53);
    blade.lie({
      tight: now.tight,
      breath: now.near,
      shake: reducedMotion ? 0 : shakes * (speaks > 0.5 ? blur : flaps * 0.6),
      flap: reducedMotion ? 0 : breath * (speaks > 0.5 ? blur * 0.3 : flaps * (0.25 + 0.75 * (1 - now.tight))),
    });

    const lag = swing.current;
    const { reach, below, aside } = whereHeld(camera.aspect, now.near);
    const [x, y, z] = holdPointFor(player, lag, { reach, below: below + (1 - now.up) * 0.2, aside }, player.pitch);
    group.position.set(x, y, z);
    // Turned to them, wherever it is that they are held.
    group.rotation.set(-player.pitch + (1 - now.up) * 0.5, Math.PI / 2 - (player.facing + lag.yaw) - Math.atan2(aside, reach), 0, 'YXZ');
    hands.current.forEach((hand, i) => {
      if (!hand) return;
      const out = i === 0 ? -1 : 1;
      hand.position.x = out * now.gap * JUMPS_M;
      // It is pulled tight by bending both of them back.
      hand.rotation.z = out * (now.tight - 0.3) * -0.11;
    });
  });

  return (
    <group ref={both} name="whistling-hands" visible={false}>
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
      <mesh name="blade" geometry={blade.geometry} material={grass} castShadow={false} frustumCulled={false} />
      <LitInTheHand rig={UP_AT_IT} level={() => at.current.up} />
    </group>
  );
}
