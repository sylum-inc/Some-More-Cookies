/**
 * What there is to see of a lamp in somebody else's hand.
 *
 * It is not a light: there are as many of those at a campsite as there is room
 * for (see the note at the top of `Campfire.tsx`). It is the glare where the
 * glass is, which is most of all when it is pointing at you, and a pale patch
 * on the ground a few steps in front of whoever is carrying it. All of the
 * lamps there are go in one mesh, with nothing in it by day.
 */

import * as THREE from 'three';
import { clamp } from '@somemore/sim';
import { seenThroughIt } from '../render/mist.js';

/** A bulb behind a slightly yellow glass, and the flash of a camera. */
const LAMP = [1, 0.8, 0.52] as const;
const FLASH = [0.92, 0.96, 1] as const;
/** The glare of one, metres across for every metre it is away, and no less and no more than these. */
const GLARE = { each: 0.062, least: 0.16, most: 0.85 } as const;
/** The patch: how far off the ground, how wide, how much longer than that it is, and how bright. Squares along and across. */
const PATCH = { overM: 0.03, wideM: 0.62, long: 1.5, bright: 0.034, squares: 5, nearM: 1.1, farM: 3.6 } as const;
const DOTS = 32;

/** The glare on the left of it, all middle and soft edges, and the patch on the right, which is much the same all over. */
export function paintLampLight(): Uint8Array {
  const texels = new Uint8Array(DOTS * 2 * DOTS * 4);
  for (let y = 0; y < DOTS; y++) {
    for (let x = 0; x < DOTS * 2; x++) {
      const far = Math.hypot(((x % DOTS) + 0.5) / (DOTS / 2) - 1, (y + 0.5) / (DOTS / 2) - 1);
      const inside = clamp(1 - far, 0, 1);
      const light = x < DOTS ? 0.3 * inside ** 1.6 + (far < 0.17 ? 0.7 : 0.7 * inside ** 7) : inside ** 0.8 * (0.75 + 0.25 * inside);
      const v = Math.round(255 * clamp(light, 0, 1));
      texels.set([v, v, v, 255], (y * DOTS * 2 + x) * 4);
    }
  }
  return texels;
}

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const;
/** Triangles of it there can be to a lamp: the glare of it, the patch, and one flash. */
const EACH = 6 * (2 + PATCH.squares ** 2);

export class LampLights {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private at = 0;

  constructor(most: number) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['color', 3], ['uv', 2]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(most * EACH * size), size).setUsage(THREE.DynamicDrawUsage));
    const map = new THREE.DataTexture(paintLampLight(), DOTS * 2, DOTS, THREE.RGBAFormat);
    map.needsUpdate = true;
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    this.mesh.name = 'lamps';
    // It is all over the place, and there is next to nothing of it.
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  /** Puts all of them out, to be lit again one at a time. */
  begin(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.at = 0;
  }

  /** One in somebody's hand, seen from where the picture is taken from. */
  shine({ at, way }: { readonly at: Readonly<THREE.Vector3>; readonly way: Readonly<THREE.Vector3> }, dark: number, groundAt: (x: number, z: number) => number): void {
    const { eye } = this;
    const far = Math.hypot(eye.x - at.x, eye.y - at.y, eye.z - at.z) || 1;
    const towards = ((eye.x - at.x) * way.x + (eye.y - at.y) * way.y + (eye.z - at.z) * way.z) / far;
    // From behind it there is only what the glass spills.
    const through = seenThroughIt(far);
    const bright = (0.12 + 0.88 * clamp((towards - 0.1) / 0.8, 0, 1) ** 2) * dark * through;
    this.glare(at, clamp(far * GLARE.each, GLARE.least, GLARE.most) * (0.5 + 0.5 * bright), LAMP, bright);

    // Where it comes down.
    const flat = Math.hypot(way.x, way.z);
    if (flat < 0.05) return;
    const out = clamp(way.y < -0.02 ? ((at.y - groundAt(at.x, at.z)) / -way.y) * flat : PATCH.farM, PATCH.nearM, PATCH.farM);
    const [ax, az] = [way.x / flat, way.z / flat];
    const [x, z] = [at.x + ax * out, at.z + az * out];
    const [wide, long] = [PATCH.wideM * (0.6 + 0.16 * out), PATCH.wideM * PATCH.long * (0.6 + 0.16 * out)];
    const corner = (across: number, along: number): readonly [number, number, number] => {
      const [px, pz] = [x + ax * along * long - az * across * wide, z + az * along * long + ax * across * wide];
      return [px, groundAt(px, pz) + PATCH.overM, pz];
    };
    const { squares } = PATCH;
    for (let i = 0; i < squares; i++) {
      for (let j = 0; j < squares; j++) {
        for (const [u, v] of CORNERS) {
          const [across, along] = [((i + (u + 1) / 2) / squares) * 2 - 1, ((j + (v + 1) / 2) / squares) * 2 - 1];
          this.put(corner(across, along), 0.75 + across * 0.25, 0.5 + along * 0.5, LAMP, PATCH.bright * dark * through);
        }
      }
    }
  }

  /** The flash of a camera, for the one or two pictures there is any of it. */
  flash(at: Readonly<THREE.Vector3>): void {
    this.glare(at, 0.7, FLASH, 0.9);
  }

  end(): void {
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, this.at);
    this.mesh.visible = this.at > 0;
    if (this.at > 0) for (const name of ['position', 'color', 'uv']) geometry.getAttribute(name).needsUpdate = true;
  }

  private glare(at: Readonly<THREE.Vector3>, wide: number, ink: readonly [number, number, number], bright: number): void {
    const { right, up } = this;
    for (const [u, v] of CORNERS) {
      const [a, b] = [u * wide * 0.5, v * wide * 0.5];
      this.put([at.x + right.x * a + up.x * b, at.y + right.y * a + up.y * b, at.z + right.z * a + up.z * b], 0.25 + u * 0.25, 0.5 + v * 0.5, ink, bright);
    }
  }

  private put([x, y, z]: readonly [number, number, number], u: number, v: number, [r, g, b]: readonly [number, number, number], bright: number): void {
    const { geometry } = this.mesh;
    const position = geometry.getAttribute('position');
    if (this.at >= position.count) return;
    position.setXYZ(this.at, x, y, z);
    geometry.getAttribute('color').setXYZ(this.at, r * bright, g * bright, b * bright);
    geometry.getAttribute('uv').setXY(this.at, u, v);
    this.at++;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
