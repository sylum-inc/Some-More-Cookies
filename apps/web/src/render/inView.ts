/**
 * Draws only the copies that are in front of the camera.
 *
 * An instanced mesh is all or nothing: with one fern in view, a thousand are
 * sent. Whichever way you face at a campsite about two thirds of what grows
 * there is behind you, so two thirds of the triangles were spent on nothing,
 * and that, rather than the look of a fern, was what decided how many
 * triangles a fern could have.
 *
 * So every copy keeps its place in a `Field`, and before each picture the ones
 * in view are packed to the front of the mesh's own buffers. Nothing is sent
 * while the camera is still, which at a campfire is most of the time.
 */

import * as THREE from 'three';

/** Every copy of one shape, whether or not it is being drawn. */
export interface Field {
  readonly count: number;
  /** Sixteen numbers each. */
  readonly matrices: Float32Array;
  /** Three each: its own shade among its neighbours. */
  readonly colours: Float32Array;
  /** Where each one is and how much room it takes up: x, y, z, radius. */
  readonly spheres: Float32Array;
}

/**
 * Lays a field out.
 *
 * `place` poses the object and the colour for one item. `sway` is how far it
 * can move from where it was put, in wind, before it might be cut off at the
 * edge of the picture.
 */
export function buildField<T>(
  geometry: THREE.BufferGeometry,
  items: readonly T[],
  sway: number,
  place: (item: T, object: THREE.Object3D, colour: THREE.Color) => void,
): Field {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const own = geometry.boundingSphere as THREE.Sphere;
  const matrices = new Float32Array(items.length * 16);
  const colours = new Float32Array(items.length * 3);
  const spheres = new Float32Array(items.length * 4);
  const object = new THREE.Object3D();
  const colour = new THREE.Color();
  const sphere = new THREE.Sphere();
  items.forEach((item, i) => {
    place(item, object, colour);
    object.updateMatrix();
    object.matrix.toArray(matrices, i * 16);
    colour.toArray(colours, i * 3);
    sphere.copy(own).applyMatrix4(object.matrix);
    spheres.set([sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius + sway], i * 4);
  });
  return { count: items.length, matrices, colours, spheres };
}

/** How far the camera goes, and turns, before what is in view is worked out again. */
const SETTLE_M = 0.4;
const SETTLE_RAD = 0.045;

interface Entry {
  readonly mesh: THREE.InstancedMesh;
  readonly field: Field;
  readonly reach: number;
}

export class InView {
  private readonly entries = new Set<Entry>();
  private stale = true;
  private readonly at = new THREE.Vector3();
  private readonly facing = new THREE.Quaternion();
  private readonly lens = new THREE.Vector2();
  private readonly eye = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();

  /** Takes over which copies `mesh` draws. Returns the way to stop. */
  add(mesh: THREE.InstancedMesh, field: Field, reach = Infinity): () => void {
    // The mesh's own test is on the whole field, which is always in view.
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (!mesh.instanceColor) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(field.count * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    const entry = { mesh, field, reach };
    this.entries.add(entry);
    this.stale = true;
    return () => {
      this.entries.delete(entry);
    };
  }

  /**
   * Works out what `camera` can see, if it has moved enough to matter.
   *
   * What it was last worked out for is widened by as much as it is allowed to
   * have moved, so nothing is missing at the edge in between.
   */
  update(camera: THREE.Camera): void {
    camera.matrixWorld.decompose(this.eye, this.turn, this.scale);
    // The two that say how wide and how tall the picture is.
    const wide = camera.projectionMatrix.elements[0] as number;
    const tall = camera.projectionMatrix.elements[5] as number;
    if (
      !this.stale &&
      wide === this.lens.x &&
      tall === this.lens.y &&
      this.eye.distanceToSquared(this.at) < SETTLE_M * SETTLE_M &&
      this.turn.angleTo(this.facing) < SETTLE_RAD
    ) {
      return;
    }
    this.stale = false;
    this.at.copy(this.eye);
    this.facing.copy(this.turn);
    this.lens.set(wide, tall);

    const m = camera.matrixWorld.elements as unknown as number[];
    const across = Math.atan(1 / wide) + SETTLE_RAD;
    const up = Math.atan(1 / tall) + SETTLE_RAD;
    const cosA = Math.cos(across);
    const sinA = Math.sin(across);
    const cosU = Math.cos(up);
    const sinU = Math.sin(up);
    const [rx, ry, rz] = [m[0]!, m[1]!, m[2]!];
    const [ux, uy, uz] = [m[4]!, m[5]!, m[6]!];
    // A camera looks down its own -Z.
    const [fx, fy, fz] = [-m[8]!, -m[9]!, -m[10]!];
    const { x: ex, y: ey, z: ez } = this.eye;

    for (const { mesh, field, reach } of this.entries) {
      const { count, matrices, colours, spheres } = field;
      const intoMatrices = mesh.instanceMatrix.array as Float32Array;
      const intoColours = (mesh.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;
      const far = (reach + SETTLE_M) ** 2;
      let n = 0;
      for (let i = 0; i < count; i++) {
        const dx = (spheres[i * 4] as number) - ex;
        const dy = (spheres[i * 4 + 1] as number) - ey;
        const dz = (spheres[i * 4 + 2] as number) - ez;
        if (dx * dx + dz * dz > far) continue;
        const r = (spheres[i * 4 + 3] as number) + SETTLE_M;
        const ahead = dx * fx + dy * fy + dz * fz;
        if (ahead < -r) continue;
        if (Math.abs(dx * rx + dy * ry + dz * rz) * cosA - ahead * sinA > r) continue;
        if (Math.abs(dx * ux + dy * uy + dz * uz) * cosU - ahead * sinU > r) continue;
        for (let k = 0; k < 16; k++) intoMatrices[n * 16 + k] = matrices[i * 16 + k] as number;
        for (let k = 0; k < 3; k++) intoColours[n * 3 + k] = colours[i * 3 + k] as number;
        n++;
      }
      mesh.count = n;
      for (const [attribute, size] of [[mesh.instanceMatrix, 16], [mesh.instanceColor as THREE.InstancedBufferAttribute, 3]] as const) {
        attribute.clearUpdateRanges();
        if (n > 0) attribute.addUpdateRange(0, n * size);
        attribute.needsUpdate = n > 0;
      }
    }
  }
}
