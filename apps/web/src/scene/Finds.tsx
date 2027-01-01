/**
 * The small things there are to find, drawn, and lit for whoever is down at one.
 *
 * What each is made of is `render/findModels.ts` and where it is `finds.ts`.
 * All of a campsite's are off the one sheet, so they are one material, and each
 * is one draw call however many pieces it comes out in.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeFinds, type When } from '../render/findMaker.js';
import { FINDS } from '../render/findModels.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import type { PlacedFind, Seen } from './finds.js';
import { LitInTheHand, type HandLamp, type HandRig } from './HandLights.js';
import { touch } from './Landmarks.js';

/** Smaller than this in the picture it is a dot, and not drawn: how big it is, over how far off. */
const A_DOT = 0.012;

/**
 * What there is to see it by: the night, or whatever is left of the day, and
 * the torch in their other hand. +Z is back to their eyes, and the further off
 * those are the further off all of this is.
 */
function seenBy(away: number): HandRig {
  const lamp = ([x, y, z]: readonly [number, number, number], colour: number, bright: number, decay: number): HandLamp => ({
    at: [x * away, y * away, z * away],
    colour,
    strength: bright * (Math.hypot(x, y, z) * away) ** decay,
    reach: away * 3.2,
    decay,
  });
  return [lamp([-0.5, 0.75, 0.6], 0xbfd0ea, 0.62, 1.5), lamp([0.65, -0.1, 0.6], 0xffd8b0, 0.24, 1.5), lamp([0.3, -0.25, 0.85], 0xffe0b0, 1.9, 1.3)];
}

/** The three of them for one of these, on the line from it to their eyes. */
function Light({ find, torchOn, daylight }: { find: PlacedFind; torchOn: () => boolean; daylight: () => number }): React.ReactElement {
  const [rig, turn] = useMemo(() => {
    const [at, eye] = [new THREE.Vector3(find.at.x, find.at.y, find.at.z), new THREE.Vector3(find.eye.x, find.eye.y, find.eye.z)];
    const turned = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, at, THREE.Object3D.DEFAULT_UP));
    return [seenBy(at.distanceTo(eye)), turned];
  }, [find]);
  return (
    <group position={[find.at.x, find.at.y, find.at.z]} quaternion={turn}>
      <LitInTheHand rig={rig} level={(lamp) => (lamp < 2 ? 1 - 0.55 * daylight() : torchOn() ? 1 : 0)} />
    </group>
  );
}

export interface FindsProps {
  readonly finds: readonly PlacedFind[];
  readonly settings: RenderSettings;
  /** What is written on some of them has to do with when this is. */
  readonly when: (id: string) => When;
  readonly seen: Seen;
  /** Which of them they are down at, or on their way down to. */
  readonly looking: () => string | null;
  readonly torchOn: () => boolean;
  readonly daylight: () => number;
  readonly onTouch: (id: string) => void;
}

export function Finds({ finds, settings, when, seen, looking, torchOn, daylight, onTouch }: FindsProps): React.ReactElement | null {
  const ids = finds.map(({ id }) => id).join(' ');
  const { made, sheet } = useMemo(() => makeFinds(Object.fromEntries(ids.split(' ').flatMap((id) => (FINDS[id] ? [[id, FINDS[id]]] : []))), when), [ids, when]);
  const material = useMemo(() => createPs1Material({ tier: 'hero', settings, map: sheet, roughness: 1, vertexColors: true }), [settings, sheet]);
  useEffect(
    () => () => {
      for (const { geometry } of made.values()) geometry.dispose();
      sheet.dispose();
    },
    [made, sheet],
  );
  useEffect(
    () => () => {
      releasePs1Material(material);
      material.dispose();
    },
    [material],
  );

  const meshes = useRef(new Map<string, THREE.Mesh>());
  const [at, setAt] = useState<string | null>(null);
  useFrame(({ camera }) => {
    const now = looking();
    if (now !== at) setAt(now);
    for (const find of finds) {
      const mesh = meshes.current.get(find.id);
      if (!mesh) continue;
      mesh.visible = Math.max(find.wide, find.high) > A_DOT * mesh.position.distanceTo(camera.position);
      if (mesh.visible) made.get(find.id)?.pose(seen.of(find.id));
    }
  });
  const lit = finds.find(({ id }) => id === at);

  return (
    <>
      {finds.map((find) => {
        const one = made.get(find.id);
        if (!one) return null;
        const id = `look:${find.id}`;
        return (
          <mesh
            key={find.id}
            ref={(mesh) => {
              if (mesh) meshes.current.set(find.id, mesh);
              else meshes.current.delete(find.id);
            }}
            name={id}
            geometry={one.geometry}
            material={material}
            position={new THREE.Vector3().setFromMatrixPosition(find.lies)}
            quaternion={new THREE.Quaternion().setFromRotationMatrix(find.lies)}
            receiveShadow
            {...touch(() => onTouch(id))}
          />
        );
      })}
      {lit && <Light find={lit} torchOn={torchOn} daylight={daylight} />}
    </>
  );
}
