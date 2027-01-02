/**
 * The rings something makes when it touches the water.
 *
 * Each was a flat grey hoop that grew: a sixth as wide as it was across, so ten
 * metres out it was a road. A ripple is as wide when it gets to you as it was
 * when it set off. There is one behind it and one behind that, each fainter,
 * and what you see of them is not the water but the sky in the side of it.
 */

import * as THREE from 'three';
import { fadesInTheMist } from './mist.js';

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
  return fadesInTheMist(material, 'rings');
}

/** What there is of the sky to see in the side of a small one, by night and by day. */
const BY_NIGHT = [0.05, 0.065, 0.085] as const;
const BY_DAY = [0.2, 0.225, 0.25] as const;
/** The rings on a lake are as wide as a hand. These are as wide as a finger. */
const SMALL = 0.13;
const LASTS_S = 1.4;

/**
 * The few there are at once on a small piece of water: a pool in a rock, or a
 * box. Each is dropped somewhere, and goes out from there and is gone.
 */
export class SmallRings {
  readonly mesh: THREE.InstancedMesh;
  private readonly rings: { x: number; z: number; age: number; much: number; room: number }[];
  private next = 0;
  private readonly one = new THREE.Object3D();
  private readonly colour = new THREE.Color();

  constructor(name: string, many: number) {
    this.mesh = new THREE.InstancedMesh(createRingsGeometry(), createRingsMaterial(), many);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    // Laid flat, so that their y is the world's z.
    this.mesh.rotation.x = Math.PI / 2;
    this.mesh.scale.setScalar(SMALL);
    this.rings = Array.from({ length: many }, () => ({ x: 0, z: 0, age: Infinity, much: 0, room: 0 }));
  }

  /** The last one there was: where, and how long ago. */
  get last(): { readonly x: number; readonly z: number; readonly age: number } {
    return this.rings[(this.next + this.rings.length - 1) % this.rings.length]!;
  }

  /** `room` is how far it can go before there is no more water. */
  drop(x: number, z: number, much = 1, room = Infinity): void {
    Object.assign(this.rings[this.next]!, { x, z, age: 0, much, room });
    this.next = (this.next + 1) % this.rings.length;
  }

  /** `waterY` is what they are on, and `daylight` 0..1. */
  step(dt: number, waterY: number, daylight: number): void {
    const { mesh, one, colour } = this;
    mesh.position.y = waterY + 0.002;
    let there = 0;
    for (const ring of this.rings) {
      ring.age += dt;
      const across = 0.12 + ring.age * 1.5;
      const k = Math.max(ring.age / LASTS_S, (across * SMALL) / ring.room);
      if (!(k < 1)) continue;
      one.position.set(ring.x, ring.z, 0).divideScalar(SMALL);
      one.scale.setScalar(across);
      one.updateMatrix();
      mesh.setMatrixAt(there, one.matrix);
      const much = ring.much * Math.max(0, 1 - k) ** 1.5;
      const [r, g, b] = [0, 1, 2].map((c) => (BY_NIGHT[c]! + (BY_DAY[c]! - BY_NIGHT[c]!) * daylight) * much) as [number, number, number];
      mesh.setColorAt(there++, colour.setRGB(r, g, b));
    }
    mesh.count = there;
    mesh.visible = there > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
