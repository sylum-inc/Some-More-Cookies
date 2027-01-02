/**
 * What has just been built, on its way to the SM-01. See `carry.ts` for when
 * it is where.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { PlayerState, RitualState } from '@somemore/sim';
import { PLATE_WELL } from '../render/bench.js';
import { ON_THE_TRAY as MIDDLE_OF_THE_TRAY } from '../render/chamber.js';
import { createHandGeometry } from '../render/hand.js';
import type { RenderSettings } from '../render/ps1.js';
import { PlacedStack } from './Bench.js';
import { stackTop } from './bench.js';
import type { HeldSwing } from './cameraMotion.js';
import { CARRIED_OVER, LitInTheHand } from './HandLights.js';
import { armPitch, carriedAt, createCarry, handOff, stepCarry, type Place, type Whereabouts } from './carry.js';
import { holdPointFor } from './hold.js';
import { BENCH_YAW, LAYOUT, benchToWorld, machineToWorld } from './layout.js';

const [PLATE_X, PLATE_Y, PLATE_Z] = benchToWorld([0, PLATE_WELL, 0]);
const ON_THE_PLATE: Place = { x: PLATE_X, y: PLATE_Y, z: PLATE_Z, yaw: BENCH_YAW, size: 1 };
const [TRAY_X, TRAY_Y, TRAY_Z] = machineToWorld([...MIDDLE_OF_THE_TRAY]);
const ON_THE_TRAY: Place = { x: TRAY_X, y: TRAY_Y, z: TRAY_Z, yaw: LAYOUT.machineRotation, size: 0.85 };

export interface CarriedProps {
  ritual: RitualState;
  settings: RenderSettings;
  player: PlayerState;
  /** How far behind the head the arm is, this frame. */
  swing: React.MutableRefObject<HeldSwing>;
  /** Whether it is this player's to carry. Somebody else's stays on the plate until it is in. */
  ours: boolean;
  /** Whether they have had their look at it. */
  lookedAt: () => boolean;
  handMaterial: THREE.Material;
}

export function Carried({
  ritual,
  settings,
  player,
  swing,
  ours,
  lookedAt,
  handMaterial,
}: CarriedProps): React.ReactElement {
  const { assembly, machine, marshmallow } = ritual;
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const carry = useRef(createCarry());
  const smoreRef = useRef<THREE.Group>(null);
  const handRef = useRef<THREE.Group>(null);
  const inHand = useMemo<Place>(() => ({ ...ON_THE_PLATE }), []);
  const height = useMemo(() => stackTop(assembly) - PLATE_WELL, [assembly]);
  const hand = useMemo(() => createHandGeometry(height), [height]);
  useEffect(() => () => hand.dispose(), [hand]);

  useFrame((_, delta) => {
    const where: Whereabouts = machine.loaded ? 'tray' : ours && lookedAt() ? 'hand' : 'plate';
    // Round about the way the hand holding anything else goes: see `World.tsx`.
    const facing = player.facing + swing.current.yaw;
    const [x, y, z] = holdPointFor(player, swing.current, carriedAt(camera.fov, camera.aspect), armPitch(player.pitch));
    const away = Math.PI / 2 - facing;
    Object.assign(inHand, { x, y, z, yaw: away + Math.PI });
    const to = where === 'tray' ? ON_THE_TRAY : where === 'hand' ? inHand : ON_THE_PLATE;
    stepCarry(carry.current, where, to, settings.reducedMotion, delta);

    const { at } = carry.current;
    if (smoreRef.current) {
      smoreRef.current.position.set(at.x, at.y, at.z);
      smoreRef.current.rotation.y = at.yaw;
      smoreRef.current.scale.setScalar(at.size);
    }
    if (handRef.current) {
      const off = handOff(carry.current);
      // On what it is holding, and then where that was.
      const by = where === 'hand' ? at : inHand;
      const cos = Math.cos(facing);
      const sin = Math.sin(facing);
      handRef.current.visible = carry.current.away < 1;
      handRef.current.position.set(
        by.x - sin * off.right - cos * off.back,
        by.y - off.down,
        by.z + cos * off.right - sin * off.back,
      );
      handRef.current.rotation.y = away;
    }
  });

  return (
    <>
      <group ref={smoreRef} name="carried">
        <PlacedStack components={assembly.components} marshmallow={marshmallow} settings={settings} />
        {ours && <LitInTheHand rig={CARRIED_OVER} level={() => 1 - carry.current.away} />}
      </group>
      {ours && (
        <group ref={handRef} visible={false}>
          <mesh name="hand" geometry={hand} material={handMaterial} castShadow={false} />
        </group>
      )}
    </>
  );
}
