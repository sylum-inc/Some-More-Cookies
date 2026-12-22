/**
 * The rings something makes when it touches the water.
 *
 * Each was a flat grey hoop that grew: a sixth as wide as it was across, so ten
 * metres out it was a road. A ripple is as wide when it gets to you as it was
 * when it set off. There is one behind it and one behind that, each fainter,
 * and what you see of them is not the water but the sky in the side of it.
 */

import * as THREE from 'three';

/** How far behind the first each one is, how wide, and how much of it there is. */
const CRESTS = [
  { behind: 0, wide: 0.075, strength: 1 },
  { behind: 0.26, wide: 0.06, strength: 0.5 },
  { behind: 0.5, wide: 0.05, strength: 0.24 },
] as const;
const ROUND = 30;

/** Flat, on the unit circle. `aIn` is how far inside that each corner is, in metres and not in radii. */
export function createRingsGeometry(): THREE.BufferGeometry {
  const position: number[] = [];
  const inside: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  for (const { behind, wide, strength } of CRESTS) {
    // Bright along the middle and nothing at either edge.
    for (const [across, light] of [[-0.5, 0], [0, strength], [0.5, 0]] as const) {
      for (let k = 0; k < ROUND; k++) {
        const angle = (k / ROUND) * Math.PI * 2;
        position.push(Math.cos(angle), Math.sin(angle), 0);
        inside.push(behind + across * wide);
        color.push(light, light, light);
      }
    }
    const first = position.length / 3 - ROUND * 3;
    for (let band = 0; band < 2; band++) {
      for (let k = 0; k < ROUND; k++) {
        const [a, b] = [first + band * ROUND + k, first + band * ROUND + ((k + 1) % ROUND)];
        index.push(a, b, b + ROUND, a, b + ROUND, a + ROUND);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aIn', new THREE.Float32BufferAttribute(inside, 1));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
}

export function createRingsMaterial(): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aIn;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          transformed.xy *= max(0.0, 1.0 - aIn / max(0.001, length(instanceMatrix[0].xyz)));
        #endif`,
      );
  };
  material.customProgramCacheKey = () => 'rings';
  return material;
}
