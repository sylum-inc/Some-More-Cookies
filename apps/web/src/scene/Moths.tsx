/** Whatever this campsite says comes to a light, round a light. See `moths.ts`. */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getEnvironment } from '@somemore/content';
import type { WeatherState } from '@somemore/sim';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { CORNERS, FIRE, LANTERN, drawMoth } from './moths.js';

const PLAIN = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
PLAIN.needsUpdate = true;
const HERE = new THREE.Vector3();

export interface MothsProps {
  environmentId: string | undefined;
  /** Which light this is. They only come to one of them. */
  by: 'lantern' | 'fire';
  /** 0..1, how bright it is just now. */
  lit: () => number;
  weather: WeatherState;
  settings: RenderSettings;
}

export function Moths({ environmentId, by, lit, weather, settings }: MothsProps): React.ReactElement | null {
  const drawn = getEnvironment(environmentId ?? '')?.ambience.atALight;
  const many = drawn && (drawn.by ?? 'lantern') === by ? drawn.many : 0;
  const { geometry, material, out } = useMemo(() => {
    const out = { at: new Float32Array(many * CORNERS * 3), facing: new Float32Array(many * CORNERS * 3), tone: new Float32Array(many * CORNERS * 3) };
    const geometry = new THREE.BufferGeometry();
    for (const [name, array] of [['position', out.at], ['normal', out.facing], ['color', out.tone]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(array, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(many * CORNERS * 2).fill(0.5), 2));
    return { geometry, out, material: createPs1Material({ settings, map: PLAIN, roughness: 1, vertexColors: true }) };
  }, [many, settings]);
  useEffect(
    () => () => {
      geometry.dispose();
      releasePs1Material(material);
      material.dispose();
    },
    [geometry, material],
  );

  const mesh = useRef<THREE.Mesh>(null);
  /** How much of each of them has come. */
  const here = useRef<number[]>([]);
  useFrame(({ clock, camera }, delta) => {
    if (!mesh.current || !drawn) return;
    const bright = lit();
    // The size it is to somebody working at the lantern, and larger than life
    // from the log, where the size it is would be one dot.
    const larger = THREE.MathUtils.clamp(mesh.current.getWorldPosition(HERE).distanceTo(camera.position) / 1.3, 1, 1.9);
    // They do not fly in rain, or in anything of a wind.
    const kept = weather.precipitation > 0.12 || weather.windSpeed > 5.5;
    let some = false;
    for (let i = 0; i < many; i++) {
      const wanted = !kept && bright > 0.16 + i * 0.03 ? 1 : 0;
      const much = (here.current[i] = THREE.MathUtils.clamp((here.current[i] ?? wanted) + Math.sign(wanted - (here.current[i] ?? wanted)) * delta * 0.7, 0, 1));
      drawMoth(out, i * CORNERS, drawn.of, i, clock.elapsedTime, by === 'fire' ? FIRE : LANTERN, { much: much * larger, slow: settings.reducedMotion });
      some ||= much > 0;
    }
    mesh.current.visible = some;
    for (const name of ['position', 'normal', 'color']) geometry.getAttribute(name).needsUpdate = true;
  });

  if (many === 0) return null;
  return <mesh ref={mesh} name={`moths-at-the-${by}`} geometry={geometry} material={material} frustumCulled={false} />;
}
