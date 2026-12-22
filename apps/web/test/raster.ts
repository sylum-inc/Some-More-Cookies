/**
 * What is seen through a lens, worked out by hand.
 *
 * Most of what goes wrong with something held in front of the camera is only
 * wrong from the camera: a hole between two parts that touch, an arm that stops
 * short of the edge of the picture, a hand drawn over the thing it is holding.
 * None of that is in the vertices, and none of it needs a browser to find.
 */

import * as THREE from 'three';

export interface Drawn {
  readonly geometry: THREE.BufferGeometry;
  readonly world: THREE.Matrix4;
  /** The size of the sheet it is painted from. */
  readonly sheet: readonly [width: number, tall: number];
}

export interface Seen {
  /** Which of the things drawn each pixel shows, or -1. */
  readonly what: Int8Array;
  /** Which texel of that thing's sheet, counted along rows from the bottom one. */
  readonly texel: Int32Array;
}

/** Draws things the way a depth buffer does, back faces left out. */
export function look(camera: THREE.PerspectiveCamera, width: number, tall: number, things: readonly Drawn[]): Seen {
  camera.updateMatrixWorld(true);
  const what = new Int8Array(width * tall).fill(-1);
  const texel = new Int32Array(width * tall).fill(-1);
  const depth = new Float32Array(width * tall).fill(Infinity);
  const view = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const clip = new THREE.Matrix4();
  const v = new THREE.Vector4();
  things.forEach(({ geometry, world, sheet: [across, down] }, thing) => {
    clip.multiplyMatrices(view, world);
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let t = 0; t < count; t += 3) {
      const corner = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k)) as [number, number, number];
      const at = corner.map((i) => {
        v.set(position.getX(i), position.getY(i), position.getZ(i), 1).applyMatrix4(clip);
        return { x: ((v.x / v.w) * 0.5 + 0.5) * width, y: (0.5 - (v.y / v.w) * 0.5) * tall, z: v.z / v.w, w: v.w };
      });
      if (at.some((p) => p.w < 0.05)) continue;
      const [a, b, c] = at as [(typeof at)[0], (typeof at)[0], (typeof at)[0]];
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      // Only the side that faces the eye is drawn: y runs down the screen, so
      // that is the one that comes out negative.
      if (area >= 0) continue;
      const x1 = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
      const y1 = Math.min(tall - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
      for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y <= y1; y++) {
        for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x <= x1; x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const wb = ((px - a.x) * (c.y - a.y) - (py - a.y) * (c.x - a.x)) / area;
          const wc = ((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)) / area;
          const wa = 1 - wb - wc;
          if (wa < 0 || wb < 0 || wc < 0) continue;
          const z = wa * a.z + wb * b.z + wc * c.z;
          const i = y * width + x;
          if (z >= depth[i]!) continue;
          depth[i] = z;
          const tu = wa * uv.getX(corner[0]) + wb * uv.getX(corner[1]) + wc * uv.getX(corner[2]);
          const tv = wa * uv.getY(corner[0]) + wb * uv.getY(corner[1]) + wc * uv.getY(corner[2]);
          what[i] = thing;
          texel[i] = Math.min(down - 1, Math.floor(tv * down)) * across + Math.min(across - 1, Math.floor(tu * across));
        }
      }
    }
  });
  return { what, texel };
}

export interface Patch {
  readonly count: number;
  /** Whether it reaches the edge of the picture. */
  readonly edge: boolean;
}

/** Groups of touching pixels that pass, biggest first. */
export function patches(size: readonly [number, number], passes: (i: number) => boolean): Patch[] {
  const [width, tall] = size;
  const seenIt = new Uint8Array(width * tall);
  const found: Patch[] = [];
  for (let start = 0; start < width * tall; start++) {
    if (seenIt[start] || !passes(start)) continue;
    const queue = [start];
    seenIt[start] = 1;
    let edge = false;
    for (let q = 0; q < queue.length; q++) {
      const x = queue[q]! % width;
      const y = Math.floor(queue[q]! / width);
      if (x === 0 || y === 0 || x === width - 1 || y === tall - 1) edge = true;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= tall) continue;
        const next = ny * width + nx;
        if (seenIt[next] || !passes(next)) continue;
        seenIt[next] = 1;
        queue.push(next);
      }
    }
    found.push({ count: queue.length, edge });
  }
  return found.sort((a, b) => b.count - a.count);
}

/**
 * What is wrong with the way a solid is put together: triangles facing in, and
 * edges that do not have a triangle on each side of them.
 */
export function flaws(geometry: THREE.BufferGeometry): { inside: number; open: number } {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const p = new THREE.Vector3();
  const names = new Map<string, number>();
  const id = (i: number): number => {
    p.fromBufferAttribute(position, i);
    const key = `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)}`;
    let name = names.get(key);
    if (name === undefined) names.set(key, (name = names.size));
    return name;
  };
  const edges = new Map<string, number>();
  const normal = geometry.getAttribute('normal');
  const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  let inside = 0;
  for (let t = 0; t < count; t += 3) {
    const corner = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k)) as [number, number, number];
    const [i, j, k] = corner.map(id) as [number, number, number];
    if (i === j || j === k || k === i) continue;
    for (const [from, to] of [[i, j], [j, k], [k, i]] as const) {
      const forward = `${from}:${to}`;
      const back = `${to}:${from}`;
      if ((edges.get(back) ?? 0) > 0) edges.set(back, edges.get(back)! - 1);
      else edges.set(forward, (edges.get(forward) ?? 0) + 1);
    }
    a.fromBufferAttribute(position, corner[0]);
    b.fromBufferAttribute(position, corner[1]).sub(a);
    c.fromBufferAttribute(position, corner[2]).sub(a);
    n.fromBufferAttribute(normal, corner[0]);
    if (b.cross(c).dot(n) <= 0) inside++;
  }
  let open = 0;
  for (const left of edges.values()) open += left;
  return { inside, open };
}
