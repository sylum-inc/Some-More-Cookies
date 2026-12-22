/**
 * Steam off warm water and out of warm ground.
 *
 * One drawing for every puff of it. Each puff is a square that knows when it
 * set off and which way it leans, and the card works out where it has got to:
 * nothing is moved about by hand every frame, and with the clock stopped it
 * hangs there, which is what reduced motion asks of it.
 */

import * as THREE from 'three';
import { puffTexture } from './chamber.js';
import type { Point } from './tubes.js';

export const STEAM = {
  /** What colour it is this frame, ready for the screen. */
  uSteamTint: { value: new THREE.Color(0.2, 0.22, 0.26) } as THREE.IUniform<THREE.Color>,
  uSteamTime: { value: 0 } as THREE.IUniform<number>,
  /** Metres a second, as x and z. */
  uSteamWind: { value: new THREE.Vector2(0, 0) } as THREE.IUniform<THREE.Vector2>,
};

/** How many puffs are on their way up from each hole at once. */
const PUFFS = 14;

/** `much` of one is a vent you would keep your hand away from. */
export function createSteamGeometry(from: readonly { readonly at: Point; readonly much: number }[]): THREE.BufferGeometry {
  const at: number[] = [];
  const puff: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  from.forEach(({ at: [x, y, z], much }, k) => {
    for (let i = 0; i < PUFFS; i++) {
      const first = at.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
        at.push(x, y, z);
        puff.push((i + k * 0.37) / PUFFS, (i * 0.618 + k * 0.29) % 1, much);
        uv.push(u, v);
      }
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('aPuff', new THREE.Float32BufferAttribute(puff, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

export function createSteamMaterial(): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map: puffTexture(), transparent: true, depthWrite: false, fog: false, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, STEAM);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aPuff;\nuniform float uSteamTime;\nuniform vec2 uSteamWind;\nvarying float vThin;\nvarying vec2 vTorn;')
      .replace(
        '#include <project_vertex>',
        `float life = fract(aPuff.x + uSteamTime * (0.13 + 0.05 * aPuff.y));
        float tall = (1.5 + 1.1 * aPuff.y) * aPuff.z;
        vec3 mouth = (modelMatrix * vec4(position, 1.0)).xyz;
        /* Straight up out of the hole, and then the wind has it. */
        mouth.y += tall * (1.0 - pow(1.0 - life, 1.6));
        mouth.xz += uSteamWind * life * life * 0.55;
        mouth.xz += 0.16 * life * vec2(sin(aPuff.y * 40.0 + uSteamTime * 0.5), cos(aPuff.y * 57.0 + uSteamTime * 0.4));
        float wide = mix(0.17, 0.62, life) * (0.7 + 0.5 * aPuff.y) * aPuff.z;
        vec4 mvPosition = viewMatrix * vec4(mouth, 1.0);
        /* Wisps, which run into each other, and not balls, which do not. */
        mvPosition.xy += (uv - 0.5) * 2.0 * wide * vec2(0.85, 1.6);
        gl_Position = projectionMatrix * mvPosition;
        vThin = smoothstep(0.0, 0.3, life) * pow(1.0 - life, 1.2) * smoothstep(0.35, 1.1, -mvPosition.z);
        vTorn = vec2(1.2, 0.55) * uv + vec2(aPuff.y * 7.3, aPuff.x * 5.1 - uSteamTime * 0.07);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSteamTint;\nvarying float vThin;\nvarying vec2 vTorn;')
      .replace(
        '#include <map_fragment>',
        `float puff = texture2D(map, vMapUv).a * (0.25 + texture2D(map, fract(vTorn)).a);
        diffuseColor = vec4(uSteamTint, puff * vThin * 0.36);`,
      );
  };
  material.customProgramCacheKey = () => 'steam';
  return material;
}
