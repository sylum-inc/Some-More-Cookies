/**
 * The s'more somebody has set down, where they set it.
 *
 * Drawn from the record that went down with it and not from a stock one,
 * because it is the one they made: the same browning, the same crooked stack.
 * It is gone the moment something takes it.
 */

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import type { RitualState } from '@somemore/sim';

import type { RenderSettings } from '../render/ps1.js';
import { Sandwich } from './RitualObjects.js';

/** How long it takes to put a thing down without dropping it. */
const DOWN_S = 0.55;

export function LeftOut({ offering, height, heldAt, settings }: {
  offering: NonNullable<RitualState['offering']>;
  /** How high what it lies on is there. */
  height: number;
  /** Where it was in this person's hand, or null when it was in somebody else's. */
  heldAt: THREE.Vector3 | null;
  settings: RenderSettings;
}): React.ReactElement {
  const moving = useRef<THREE.Group>(null);
  const [x, y, z] = [offering.x, height + 0.005, offering.z];
  const from = useRef(heldAt && !settings.reducedMotion ? heldAt.clone().sub(new THREE.Vector3(x, y, z)) : null);
  const since = useRef(0);
  useFrame((_, delta) => {
    if (!moving.current || !from.current) return;
    since.current += Math.min(0.1, delta);
    const t = Math.min(1, since.current / DOWN_S);
    // Away quickly and down gently, the last of it nearly straight.
    const across = (1 - t) ** 3;
    const above = 1 - t * t * (3 - 2 * t);
    moving.current.position.set(from.current.x * across, from.current.y * above, from.current.z * across);
    moving.current.rotation.set(0.5 * above, 1.2 * above, 0);
    if (t === 1) from.current = null;
  });
  return (
    <group name="offering" position={[x, y, z]}>
      <group ref={moving} {...(from.current ? { position: from.current.toArray() } : {})}>
        <Sandwich sandwich={offering.sandwich} bite={null} settings={settings} lit={false} />
      </group>
    </group>
  );
}
