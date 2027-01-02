/**
 * The small things there are to find, drawn, and lit for whoever is down at one.
 *
 * What each is made of is in `render/found/` and where it is in `finds.ts`. All
 * of a campsite's are off the one sheet, so they are one material, and each is
 * one draw call however many pieces it comes out in. With them is whatever is
 * there instead of one that somebody found on an earlier evening, for good.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeFinds, type FindModel, type When } from '../render/findMaker.js';
import { FINDS, LEFT } from '../render/findModels.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import type { LeftBehind, PlacedFind, Seen } from './finds.js';
import { LitInTheHand, type HandLamp, type HandRig } from './HandLights.js';
import { touch } from './Landmarks.js';

/** Smaller than this in the picture it is a dot, and not drawn: how big it is, over how far off. */
const A_DOT = 0.012;

/** And no lamp is ever any further from a thing than that, metres, however far off it is looked at from. */
const LAMPS_M = 2.2;

/**
 * What there is to see it by: the night, or whatever is left of the day, and
 * the torch in their other hand. +Z is back to their eyes, and the further off
 * those are the further off all of this is.
 */
function seenBy(off: number): HandRig {
  const away = Math.min(off, LAMPS_M);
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
  readonly left: readonly LeftBehind[];
  readonly settings: RenderSettings;
  /** What is written on some of them has to do with when this is. */
  readonly when: (id: string) => When;
  /** How many there are of one that there gets to be more of: none, to begin with. */
  readonly many: (id: string) => number;
  readonly seen: Seen;
  /** Which of them they are down at, or on their way down to. */
  readonly looking: () => string | null;
  readonly torchOn: () => boolean;
  readonly daylight: () => number;
  /** How wet everything out here is, 0 to 1. */
  readonly damp: () => number;
  readonly onTouch: (id: string) => void;
}

export function Finds({ finds, left, settings, when, many, seen, looking, torchOn, daylight, damp, onTouch }: FindsProps): React.ReactElement | null {
  const [ids, others] = [finds.map(({ id }) => id).join(' '), left.map(({ id }) => id).join(' ')];
  const { made, sheet } = useMemo(() => {
    const among = (models: typeof FINDS, names: string): (readonly [string, FindModel])[] => names.split(' ').flatMap((id) => (models[id] ? [[id, models[id]] as const] : []));
    return makeFinds(Object.fromEntries([...among(FINDS, ids), ...among(LEFT, others)]), when);
  }, [ids, others, when]);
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
  useFrame(({ camera, clock }) => {
    const seconds = settings.reducedMotion ? 0 : clock.elapsedTime;
    const now = looking();
    if (now !== at) setAt(now);
    for (const find of finds) {
      const mesh = meshes.current.get(find.id);
      if (!mesh) continue;
      const there = many(find.id);
      mesh.visible = there > 0 && Math.max(find.wide, find.high) > A_DOT * mesh.position.distanceTo(camera.position);
      // What there is none of yet is not to be pressed, either.
      if (mesh.visible || there === 0) made.get(find.id)?.pose(seen.of(find.id), seconds, there);
    }
    for (const { id } of left) {
      const mesh = meshes.current.get(id);
      if (!mesh) continue;
      mesh.visible = 2 * (mesh.geometry.boundingSphere?.radius ?? 1) > A_DOT * mesh.position.distanceTo(camera.position);
      // Nobody gets down to it again, and what is under water never keeps still.
      if (mesh.visible) made.get(id)?.pose(0, seconds);
    }
    // As much darker and shinier in the rain as what it is on.
    const wet = damp();
    material.color.setScalar(1 - 0.34 * wet);
    material.roughness = 1 - 0.55 * wet;
  });
  const lit = finds.find(({ id }) => id === at);
  const keep = (id: string) => (mesh: THREE.Mesh | null): void => {
    if (mesh) meshes.current.set(id, mesh);
    else meshes.current.delete(id);
  };

  return (
    <>
      {finds.map((find) => {
        const one = made.get(find.id);
        if (!one) return null;
        const id = `look:${find.id}`;
        return (
          <mesh
            key={find.id}
            ref={keep(find.id)}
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
      {left.map(({ id, lies }) => {
        const one = made.get(id);
        return one ? <mesh key={id} ref={keep(id)} name={`left:${id}`} geometry={one.geometry} material={material} position={new THREE.Vector3().setFromMatrixPosition(lies)} quaternion={new THREE.Quaternion().setFromRotationMatrix(lies)} castShadow receiveShadow /> : null;
      })}
      {lit && <Light find={lit} torchOn={torchOn} daylight={daylight} />}
    </>
  );
}
