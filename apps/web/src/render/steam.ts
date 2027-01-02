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
import { GUST, GUST_GLSL } from './gust.js';
import { VENTS_STOP_S } from './measures.js';
import { MIST } from './mist.js';
import type { Point } from './tubes.js';

export const STEAM = {
  /** What colour it is this frame, ready for the screen. */
  uSteamTint: { value: new THREE.Color(0.2, 0.22, 0.26) } as THREE.IUniform<THREE.Color>,
  uSteamTime: { value: 0 } as THREE.IUniform<number>,
  /** Metres a second, as x and z, and none of a line of it that is on its way over. */
  uSteamWind: { value: new THREE.Vector2(0, 0) } as THREE.IUniform<THREE.Vector2>,
  /** Where the middle of the flames is, and how much of their light there is to see on anything. */
  uSteamFire: { value: new THREE.Vector4(0, 0.5, 0, 0) } as THREE.IUniform<THREE.Vector4>,
  /** Nothing comes out of a vent between these two, by the same clock. Mostly there is no time between them. */
  uSteamStops: { value: new THREE.Vector2(1e6, -1e6) } as THREE.IUniform<THREE.Vector2>,
};

/**
 * "All three fumaroles stop, together, for about ninety seconds." Nothing more
 * comes out of the ground, and what was in the air already goes on up and comes
 * to nothing. `since` is how long ago that was, if it was. With the clock
 * stopped there is no going on up, and it is there or it is not.
 */
export function stopTheVents(since: number | null, time: number, still: boolean): void {
  const { value } = STEAM.uSteamStops;
  if (since === null || (still && since >= VENTS_STOP_S)) value.set(1e6, -1e6);
  else if (still) value.set(-1e6, 1e6);
  else value.set(time - since, time - since + VENTS_STOP_S);
}

/** How many puffs are on their way up from each hole at once. */
const PUFFS = 14;

/** `much` of one is a vent you would keep your hand away from, and a `vent` is one of those that the ground can stop. */
export function createSteamGeometry(from: readonly { readonly at: Point; readonly much: number; readonly vent?: boolean }[]): THREE.BufferGeometry {
  const at: number[] = [];
  const puff: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  from.forEach(({ at: [x, y, z], much, vent }, k) => {
    for (let i = 0; i < PUFFS; i++) {
      const first = at.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
        at.push(x, y, z);
        puff.push((i + k * 0.37) / PUFFS, (i * 0.618 + k * 0.29) % 1, much, vent ? 1 : 0);
        uv.push(u, v);
      }
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setAttribute('aPuff', new THREE.Float32BufferAttribute(puff, 4));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/** `much` is how much there is of all of it, from anything that is not always as hot as it is now. */
export function createSteamMaterial(much: THREE.IUniform<number> = { value: 1 }): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map: puffTexture(), transparent: true, depthWrite: false, fog: false, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, STEAM, GUST, { uSteamMuch: much, uMist: MIST.uMist, uMistReach: MIST.uMistReach });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aPuff;\nuniform float uSteamTime;\nuniform vec2 uSteamWind;\nuniform vec2 uSteamStops;\nuniform vec4 uSteamFire;\nuniform float uSteamMuch;\nvarying float vThin;\nvarying vec2 vTorn;\nvarying vec4 vFire;\nuniform vec3 uMist;\nuniform vec2 uMistReach;\n${GUST_GLSL}`)
      .replace(
        '#include <project_vertex>',
        `float pace = 0.13 + 0.05 * aPuff.y;
        float life = fract(aPuff.x + uSteamTime * pace);
        /* When it came out. None did while the vents had stopped, and the first to come out again had all of that behind them. */
        float out1 = uSteamTime - life / pace;
        float none = aPuff.w * step(uSteamStops.x, out1) * step(out1, uSteamStops.y);
        float pent = aPuff.w * step(uSteamStops.y, out1) * exp(-0.5 * max(0.0, out1 - uSteamStops.y));
        float tall = (1.5 + 1.1 * aPuff.y) * aPuff.z * (0.5 + 0.5 * uSteamMuch) * (1.0 + 0.45 * pent);
        vec3 mouth = (modelMatrix * vec4(position, 1.0)).xyz;
        /* Straight up out of the hole, and then the wind has it: whatever wind there is there. */
        vec2 wind = uSteamWind - uGust.xy * gustAt(mouth.xz);
        mouth.y += tall * (1.0 - pow(1.0 - life, 1.6)) / (1.0 + 0.14 * max(0.0, length(wind) - 3.0));
        mouth.xz += wind * life * life * 0.55;
        mouth.xz += 0.16 * life * vec2(sin(aPuff.y * 40.0 + uSteamTime * 0.5), cos(aPuff.y * 57.0 + uSteamTime * 0.4));
        float wide = mix(0.17, 0.62, life) * (0.7 + 0.5 * aPuff.y) * aPuff.z * (1.0 + 0.3 * pent);
        vec4 mvPosition = viewMatrix * vec4(mouth, 1.0);
        /* Wisps, which run into each other, and not balls, which do not. */
        mvPosition.xy += (uv - 0.5) * 2.0 * wide * vec2(0.85, 1.6);
        gl_Position = mix(projectionMatrix * mvPosition, vec4(0.0, 0.0, 2.0, 1.0), none);
        vThin = (1.0 - none) * smoothstep(0.0, 0.3, life) * pow(1.0 - life, 1.2) * smoothstep(0.35, 1.1, -mvPosition.z) * uSteamMuch;
        /* And in thick fog it is one white thing in another. */
        vThin *= 1.0 - uMist.x * smoothstep(uMistReach.x, uMistReach.y, length(mvPosition.xyz));
        /* Which way the fire is from this one, and how much of it gets here. */
        vec3 lit = uSteamFire.xyz - mouth;
        float range = length(lit);
        vFire = vec4((viewMatrix * vec4(lit / range, 0.0)).xyz, uSteamFire.w * 9.0 / (9.0 + range * range));
        vTorn = vec2(1.2, 0.55) * uv + vec2(aPuff.y * 7.3, aPuff.x * 5.1 - uSteamTime * 0.07);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSteamTint;\nvarying float vThin;\nvarying vec2 vTorn;\nvarying vec4 vFire;')
      .replace(
        '#include <map_fragment>',
        `float puff = texture2D(map, vMapUv).a * (0.25 + texture2D(map, fract(vTorn)).a);
        /*
         * Lit on the side the fire is, as something round would be. And looked
         * through at the fire it is brighter than from anywhere else, because
         * most of the light that goes into it comes out going the same way.
         */
        vec2 out2 = vMapUv * 2.0 - 1.0;
        vec3 round3 = vec3(out2, sqrt(max(0.0, 1.0 - dot(out2, out2))));
        float turned = 0.35 + 0.65 * max(0.0, dot(round3, vFire.xyz)) + 0.8 * pow(max(0.0, -vFire.z), 4.0);
        float glow = turned * vFire.w;
        diffuseColor = vec4(uSteamTint + vec3(1.0, 0.47, 0.16) * glow, puff * vThin * (0.36 + 0.3 * min(1.0, glow)));`,
      );
  };
  material.customProgramCacheKey = () => 'steam';
  return material;
}
