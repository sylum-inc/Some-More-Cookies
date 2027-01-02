/**
 * What a gale carries through a clearing.
 *
 * It was the rain's lines with the colour changed: four hundred of them, a foot
 * long, straight, all one tan, and as bright in the dark as beside the fire. On
 * a windy night the whole picture looked scratched, and at Sweetgrass Coulee
 * one night in four is windy.
 *
 * These are leaves, or needles or ash, whichever the ground there is covered in.
 * Each has a crease down it and turns over as it goes, they wear the material
 * everything lying on the ground wears, and so they are dark in the dark and
 * light up as they go past the fire.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getEnvironment, type GroundMaterial } from '@somemore/content';
import type { WeatherState } from '@somemore/sim';

import { weatherLook } from '../render/daylight.js';
import { createPs1Material, type RenderSettings } from '../render/ps1.js';
import { GALE_M, HANDFUL, leavesBlow } from './falling.js';

/** Bark over a leaf the colour of the ground was a leaf nobody could see. */
const PLAIN = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
PLAIN.needsUpdate = true;

/** Its colour lying in the sun, and how wide it is for its length. */
const LOOSE: Readonly<Record<GroundMaterial, { readonly colour: number; readonly width: number }>> = {
  'pine-duff': { colour: 0xc07a44, width: 0.34 },
  'moss-duff': { colour: 0x8a7a44, width: 0.5 },
  'granite-slab': { colour: 0xa89c80, width: 0.4 },
  'shield-rock': { colour: 0xc89a3c, width: 0.7 },
  'river-cobble': { colour: 0xb08a48, width: 0.6 },
  'fine-sand': { colour: 0xd0bc84, width: 0.3 },
  'red-dust': { colour: 0xc47c50, width: 0.4 },
  'gravel-pad': { colour: 0xcaa040, width: 0.8 },
  'volcanic-ash': { colour: 0x6a6460, width: 0.8 },
  'grass-thatch': { colour: 0xd8bc70, width: 0.3 },
  'boardwalk-plank': { colour: 0x8c9478, width: 0.4 },
  'salt-crust': { colour: 0xc8c0b4, width: 0.7 },
  'peat-moss': { colour: 0x94606e, width: 0.4 },
  'packed-snow': { colour: 0xc8c8cc, width: 0.6 },
  'cracked-clay': { colour: 0xb08a5c, width: 0.4 },
};

/**
 * Creased down the middle, and the same from underneath.
 *
 * Twenty centimetres, which is two or three leaves long. A pixel is two and a
 * half centimetres across at five metres, and one drawn the size it is falls
 * between them: a hundred and thirty of those were in the air and none in the
 * picture.
 */
function leaf(width: number): THREE.BufferGeometry {
  const [stem, tip] = [[0, 0, -0.1], [0, 0.01, 0.1]] as const;
  const half = 0.1 * width;
  const [left, right] = [[-half, 0.034, 0.01], [half, 0.034, -0.01]] as const;
  const sides = [
    [stem, right, tip, 1.15],
    [stem, tip, left, 0.72],
    [stem, tip, right, 1.0],
    [stem, left, tip, 0.62],
  ] as const;
  const [at, uv, tone] = [[] as number[], [] as number[], [] as number[]];
  for (const [a, b, c, lit] of sides) {
    at.push(...a, ...b, ...c);
    uv.push(0.2, 0.1, 0.5, 0.9, 0.8, 0.4);
    for (let i = 0; i < 3; i += 1) tone.push(lit * 1.06, lit, lit * 0.9);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const AT = new THREE.Vector3();
const HOW_BIG = new THREE.Vector3();
const TURN = new THREE.Euler();
const TURNED = new THREE.Quaternion();
const PUT = new THREE.Matrix4();

export interface BlownProps {
  environmentId: string | undefined;
  weather: WeatherState;
  settings: RenderSettings;
  drawDistance: number;
  over: (x: number, z: number) => boolean;
}

export function Blown({ environmentId, weather, settings, drawDistance, over }: BlownProps): React.ReactElement {
  const loose = LOOSE[getEnvironment(environmentId ?? '')?.scene.ground ?? 'pine-duff'];
  const geometry = useMemo(() => leaf(loose.width), [loose]);
  // The sprigs' own material but for the colour, so that a gale getting up is
  // not a new kind of thing to draw and nobody waits for it.
  const material = useMemo(
    () =>
      createPs1Material({
        settings,
        map: PLAIN,
        color: loose.colour,
        roughness: 1,
        vertexColors: true,
      }),
    [settings, loose],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const handfuls = drawDistance < 26 ? 12 : drawDistance < 36 ? 18 : 24;
  const count = handfuls * HANDFUL;
  const [flurries, leaves] = useMemo(() => {
    const middles = new Float32Array(handfuls * 2);
    // Any two of them a long way apart, with no pattern to where they are.
    for (let f = 0; f < handfuls; f += 1) {
      middles[f * 2] = (((f * 0.7548776) % 1) - 0.5) * GALE_M;
      middles[f * 2 + 1] = (((f * 0.5698402) % 1) - 0.5) * GALE_M;
    }
    return [middles, new Float32Array(handfuls * HANDFUL * 4)];
  }, [handfuls]);

  const mesh = useRef<THREE.InstancedMesh>(null);
  useFrame((state, delta) => {
    if (!mesh.current) return;
    /*
     * Keyed on `gale`, which is the kind of weather it is, and never on how hard
     * it happens to be blowing. The simulation's gusts swing to one and a half
     * times the wind, so a clear night used to have things flying through it
     * several times a minute.
     */
    const look = weatherLook(weather);
    const blowing = weather.precipitation < 0.02 ? Math.min(1, Math.max(0, (look.gale - 0.6) / 0.35)) : 0;
    mesh.current.visible = blowing > 0;
    if (blowing === 0) return;
    const seconds = state.clock.elapsedTime;
    leavesBlow(flurries, leaves, state.camera.position, Math.min(delta, 0.1), {
      // Somebody who has asked for less motion gets a breeze.
      speed: (1.2 + blowing * 4.6) * (settings.reducedMotion ? 0.25 : 1),
      bearing: weather.windDirection,
      seconds,
      over,
    });
    const turning = settings.reducedMotion ? 1.5 : 7;
    for (let i = 0; i < count; i += 1) {
      const own = (i * 0.618) % 1;
      TURN.set(seconds * turning * (0.5 + own) + own * 40, own * 25 + seconds * 1.3, seconds * turning * (1.2 - own));
      PUT.compose(
        AT.set(leaves[i * 4]!, leaves[i * 4 + 1]!, leaves[i * 4 + 2]!),
        TURNED.setFromEuler(TURN),
        HOW_BIG.setScalar(leaves[i * 4 + 3]! * blowing),
      );
      mesh.current.setMatrixAt(i, PUT);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      key={`${geometry.uuid}-${material.uuid}-${count}`}
      ref={mesh}
      name="blown-leaves"
      args={[geometry, material, count]}
      visible={false}
      frustumCulled={false}
      castShadow={false}
      receiveShadow
    />
  );
}
