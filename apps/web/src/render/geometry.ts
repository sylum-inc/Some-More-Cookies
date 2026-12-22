/**
 * Code-authored low-poly geometry (ADR-0002).
 *
 * PS1 geometry is simple enough that generating it in code is practical, and
 * doing so lets the marshmallow's patch grid and the sandwich's bite state map
 * directly onto vertices — the simulation drives the mesh rather than
 * selecting between canned meshes.
 */

import * as THREE from 'three';
import {
  BITE_POSITIONS,
  clamp01,
  creekWander,
  patchColor,
  sandwichLayers,
  terrainHeight,
  type BiteState,
  type MarshmallowState,
  type Patch,
  type SandwichRecord,
  type WaterBasin,
} from '@somemore/sim';

// --- Marshmallow -----------------------------------------------------------

export interface MarshmallowMesh {
  geometry: THREE.BufferGeometry;
  /** Updates vertex colours and sag from simulation state. */
  update(marshmallow: MarshmallowState): void;
  dispose(): void;
}

/**
 * Builds a marshmallow whose vertices correspond 1:1 with simulation patches,
 * so browning, charring and flame appear exactly where the model put them.
 *
 * Non-indexed with flat shading: faceted is correct for the art direction and
 * lets each quad take its own patch colour without bleeding into neighbours.
 */
export function createMarshmallowMesh(marshmallow: MarshmallowState): MarshmallowMesh {
  const columns = countColumns(marshmallow.patches);
  const rows = countRows(marshmallow.patches);
  const radius = marshmallow.radius;
  const halfLength = marshmallow.halfLength;

  // One extra ring at each end closes the capsule.
  const ringCount = rows + 2;
  const quadCount = columns * (ringCount - 1);
  const vertexCount = quadCount * 6;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  // Which patch each vertex reads its colour from.
  const patchIndex = new Int32Array(vertexCount);
  // Base positions, kept so sag can be re-applied from the original shape.
  const basePositions = new Float32Array(vertexCount * 3);

  /** Axial position (-1..1) of a ring. */
  const ringAxial = (ring: number): number => {
    if (ring === 0) return -1.12;
    if (ring === ringCount - 1) return 1.12;
    const t = rows === 1 ? 0.5 : (ring - 1) / (rows - 1);
    return -1 + t * 2;
  };

  /** Marshmallow profile: a cylinder with softly rounded ends. */
  const profile = (axial: number): number => {
    const a = Math.min(1, Math.abs(axial));
    return radius * Math.pow(Math.max(0, 1 - Math.pow(a, 5)), 0.34);
  };

  const patchFor = (ring: number, column: number): number => {
    const row = Math.min(rows - 1, Math.max(0, ring - 1));
    return row * columns + (column % columns);
  };

  let v = 0;
  const write = (ring: number, column: number): void => {
    const axial = ringAxial(ring);
    const theta = (column / columns) * Math.PI * 2;
    const r = profile(axial);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const y = axial * halfLength;

    positions[v * 3] = x;
    positions[v * 3 + 1] = y;
    positions[v * 3 + 2] = z;
    basePositions[v * 3] = x;
    basePositions[v * 3 + 1] = y;
    basePositions[v * 3 + 2] = z;

    const nl = Math.hypot(x, z) || 1;
    normals[v * 3] = x / nl;
    normals[v * 3 + 1] = axial > 1 || axial < -1 ? Math.sign(axial) : 0;
    normals[v * 3 + 2] = z / nl;

    uvs[v * 2] = column / columns;
    uvs[v * 2 + 1] = (axial + 1.2) / 2.4;

    patchIndex[v] = patchFor(ring, column);
    colors[v * 3] = 1;
    colors[v * 3 + 1] = 1;
    colors[v * 3 + 2] = 1;
    v++;
  };

  for (let ring = 0; ring < ringCount - 1; ring++) {
    for (let column = 0; column < columns; column++) {
      const next = (column + 1) % columns;
      write(ring, column);
      write(ring + 1, column);
      write(ring + 1, next);
      write(ring, column);
      write(ring + 1, next);
      write(ring, next);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

  const scratch: [number, number, number] = [0, 0, 0];

  return {
    geometry,
    update(state: MarshmallowState) {
      const colorAttr = geometry.getAttribute('color') as THREE.BufferAttribute;
      const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
      const patches = state.patches;
      const sag = state.sag;

      for (let i = 0; i < vertexCount; i++) {
        const patch = patches[patchIndex[i] as number];
        if (patch) {
          patchColor(patch, scratch);
          // Blisters read as a slight darkening and swelling.
          const bulge = 1 + patch.blister * 0.08;
          colorAttr.setXYZ(i, scratch[0], scratch[1], scratch[2]);

          const bx = basePositions[i * 3] as number;
          const by = basePositions[i * 3 + 1] as number;
          const bz = basePositions[i * 3 + 2] as number;
          // Melting droops the marshmallow downward, most at the ends.
          const droop = sag * 0.5 * (0.35 + Math.abs(by / halfLength));
          posAttr.setXYZ(i, bx * bulge, by - droop * radius, bz * bulge);
        }
      }
      colorAttr.needsUpdate = true;
      posAttr.needsUpdate = true;
      geometry.computeBoundingSphere();
    },
    dispose() {
      geometry.dispose();
    },
  };
}

function countColumns(patches: readonly Patch[]): number {
  let max = 0;
  for (const p of patches) if (p.column > max) max = p.column;
  return max + 1;
}

function countRows(patches: readonly Patch[]): number {
  let max = 0;
  for (const p of patches) if (p.row > max) max = p.row;
  return max + 1;
}

// --- Sandwich --------------------------------------------------------------

/** Perimeter segments used to build each layer. Multiple of BITE_POSITIONS. */
export const SANDWICH_SEGMENTS = BITE_POSITIONS * 4;

/**
 * Rounded-square perimeter radius at an angle — graham crackers are square,
 * so a plain cylinder would read as a cake rather than a sandwich.
 */
export function squareRadius(angle: number, half: number, cornerRadius = 0.28): number {
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  const square = half / Math.max(c, s);
  const circle = half * Math.SQRT2 * 0.72;
  return square * (1 - cornerRadius) + circle * cornerRadius;
}

/**
 * Bite depth at an arbitrary angle, interpolated between the eight recorded
 * bite positions so the removed geometry has smooth edges.
 */
export function biteDepthAtAngle(bite: BiteState | null, angle: number): number {
  if (!bite) return 0;
  const normalised = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const position = (normalised / (Math.PI * 2)) * BITE_POSITIONS;
  const i0 = Math.floor(position) % BITE_POSITIONS;
  const i1 = (i0 + 1) % BITE_POSITIONS;
  const t = position - Math.floor(position);
  const d0 = bite.depths[i0] ?? 0;
  const d1 = bite.depths[i1] ?? 0;
  // Smoothstep between bite positions: a bite is a curve, not a facet.
  const smooth = t * t * (3 - 2 * t);
  return d0 + (d1 - d0) * smooth;
}

export interface SandwichLayerMesh {
  geometry: THREE.BufferGeometry;
  kind: 'graham' | 'chocolate' | 'cream';
  offsetX: number;
  offsetZ: number;
  y: number;
  thickness: number;
}

/**
 * Builds the five layers of a sandwich, with bites actually removed from the
 * geometry (spec deviation D3) rather than swapped between bite-state meshes.
 */
export function buildSandwichGeometry(
  sandwich: SandwichRecord,
  bite: BiteState | null,
  halfWidth = 0.032,
): SandwichLayerMesh[] {
  const layers = sandwichLayers(sandwich);
  const meshes: SandwichLayerMesh[] = [];
  let y = 0;

  for (const layer of layers) {
    // The cream layer bulges outward where it was squished.
    const bulge = layer.kind === 'cream' ? 1 + sandwich.appearance.edgeBulge * 0.09 : 1;
    const geometry = buildBittenPrism(halfWidth * bulge, layer.thickness, bite);
    meshes.push({
      geometry,
      kind: layer.kind,
      offsetX: layer.offsetX,
      offsetZ: layer.offsetZ,
      y: y + layer.thickness / 2,
      thickness: layer.thickness,
    });
    y += layer.thickness;
  }
  return meshes;
}

/** A rounded-square prism with bites carved out of its perimeter. */
function buildBittenPrism(half: number, thickness: number, bite: BiteState | null): THREE.BufferGeometry {
  const segments = SANDWICH_SEGMENTS;
  const halfThickness = thickness / 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const radiusAt = (i: number): number => {
    const angle = (i / segments) * Math.PI * 2;
    const depth = biteDepthAtAngle(bite, angle);
    // A bite removes up to 82% of the radius at its centre.
    return squareRadius(angle, half) * (1 - depth * 0.82);
  };

  const pointAt = (i: number): [number, number] => {
    const angle = (i / segments) * Math.PI * 2;
    const r = radiusAt(i);
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  };

  const pushVertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, vv: number) => {
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
    uvs.push(u, vv);
  };

  for (let i = 0; i < segments; i++) {
    const [x0, z0] = pointAt(i);
    const [x1, z1] = pointAt(i + 1);
    const u0 = i / segments;
    const u1 = (i + 1) / segments;

    // Top face (fan from centre).
    pushVertex(0, halfThickness, 0, 0, 1, 0, 0.5, 0.5);
    pushVertex(x0, halfThickness, z0, 0, 1, 0, u0, 1);
    pushVertex(x1, halfThickness, z1, 0, 1, 0, u1, 1);

    // Bottom face.
    pushVertex(0, -halfThickness, 0, 0, -1, 0, 0.5, 0.5);
    pushVertex(x1, -halfThickness, z1, 0, -1, 0, u1, 0);
    pushVertex(x0, -halfThickness, z0, 0, -1, 0, u0, 0);

    // Side wall.
    const nx = (x0 + x1) * 0.5;
    const nz = (z0 + z1) * 0.5;
    const nl = Math.hypot(nx, nz) || 1;
    const sx = nx / nl;
    const sz = nz / nl;
    pushVertex(x0, -halfThickness, z0, sx, 0, sz, u0, 0);
    pushVertex(x1, -halfThickness, z1, sx, 0, sz, u1, 0);
    pushVertex(x1, halfThickness, z1, sx, 0, sz, u1, 1);
    pushVertex(x0, -halfThickness, z0, sx, 0, sz, u0, 0);
    pushVertex(x1, halfThickness, z1, sx, 0, sz, u1, 1);
    pushVertex(x0, halfThickness, z0, sx, 0, sz, u0, 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

// --- Campsite props --------------------------------------------------------

/** Red, green and blue multipliers, in linear light. */
type Tone = readonly [number, number, number];

interface Surfaces {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
}

/** One triangle, with its own flat normal and a tone at each corner. */
function pushTriangle(
  surfaces: Surfaces,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  au: number, av: number,
  bu: number, bv: number,
  cu: number, cv: number,
  toneA: Tone,
  toneB: Tone,
  toneC: Tone,
): void {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz) || 1;
  nx /= length;
  ny /= length;
  nz /= length;
  surfaces.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  surfaces.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  surfaces.uvs.push(au, av, bu, bv, cu, cv);
  surfaces.colors.push(
    toneA[0], toneA[1], toneA[2],
    toneB[0], toneB[1], toneB[2],
    toneC[0], toneC[1], toneC[2],
  );
}

/**
 * A box that is a surface rather than a primitive.
 *
 * Everything built out of boxes in this world — the bear box, the site post,
 * the ruined frame, the survey stake, the shelf — used `BoxGeometry` straight,
 * and `BoxGeometry` lays 0..1 UVs across every face whatever size the face is.
 * That is the same defect the ground had, at a smaller scale and with the same
 * result: a metre-wide face carrying a sixty-four pixel tile magnified to a
 * centimetre and a half a texel, which is not a texture, it is a wash. An art
 * review picked exactly one object out of a dusk frame and called it "a plain
 * grey rectangle... an untextured box", and it was untextured in every way
 * that matters.
 *
 * Two things fix it and neither costs a triangle:
 *
 *   - **UVs in metres.** Each face is scaled by its own real dimensions, so
 *     one tile is `tile` metres whichever face it lands on and a big face gets
 *     more texture rather than a bigger texture.
 *   - **A weathering tint.** A vertex colour that darkens the undersides,
 *     lifts the top, and runs a gradient down each side — the dirt line every
 *     object that has stood outdoors has, and the single cheapest thing that
 *     separates a made object from a rendered cuboid.
 */
export function createBoxGeometry(
  width: number,
  height: number,
  depth: number,
  options: { tile?: number; seed?: number; index?: number; tone?: number } = {},
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const tile = options.tile ?? 0.45;
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;

  /*
   * `BoxGeometry` builds its faces in a fixed order — +x, -x, +y, -y, +z, -z —
   * four vertices each at one segment. Each face's UV runs across two of the
   * three dimensions, and which two is what this table says.
   */
  const spans: readonly [number, number][] = [
    [depth, height], [depth, height],
    [width, depth], [width, depth],
    [width, height], [width, height],
  ];
  for (let face = 0; face < 6; face++) {
    const [su, sv] = spans[face] as [number, number];
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      if (i >= uv.count) break;
      uv.setXY(i, uv.getX(i) * (su / tile), uv.getY(i) * (sv / tile));
    }
  }
  uv.needsUpdate = true;

  const seed = options.seed ?? 1;
  const index = options.index ?? 0;
  const base = options.tone ?? 1;
  const colors = new Float32Array(position.count * 3);
  const half = height / 2;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const ny = geometry.getAttribute('normal')?.getY(i) ?? 0;
    // Top faces catch the sky, undersides get nothing at all.
    const facing = ny > 0.5 ? 1.16 : ny < -0.5 ? 0.68 : 1;
    // And every vertical face is dirtier at the bottom than at the top.
    const up = half > 0 ? clamp01((y + half) / (height || 1)) : 1;
    const grime = ny > -0.5 && ny < 0.5 ? 0.8 + up * 0.26 : 1;
    // A per-part nudge, so a box built out of seven boxes is not seven
    // identical values.
    const nudge = 0.94 + latticeValue(index + 1, i >> 2, seed) * 0.12;
    const value = base * facing * grime * nudge;
    colors[i * 3] = value * 1.02;
    colors[i * 3 + 1] = value;
    colors[i * 3 + 2] = value * 0.96;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** An irregular low-poly rock. */
/**
 * A rock, and the bug that made every one of them a pile of loose triangles.
 *
 * `IcosahedronGeometry` is **non-indexed**: twenty faces are stored as sixty
 * separate corners, so the twelve corners of the solid appear five times each.
 * This function used to draw a fresh random scale per *index* — sixty draws for
 * twelve corners — which moved all three corners of every face independently
 * and burst the solid into twenty free-floating triangles. `computeVertexNormals`
 * then gave each shard a flat normal pointing wherever it happened to end up,
 * and about half of them faced away from whatever was lighting the scene and
 * shaded to nothing.
 *
 * That is every rock in the game: the fire ring, the four scatter rocks in the
 * clearing, the curio stones, and the stumps, rootballs and cairn stones in
 * `landmarks.ts`. An art director described the result without seeing any code
 * — "hard-edged angular wedges whose undersides are solid near-black, reading
 * as z-fighting shards or folded card, silhouette all sharp points" — which is
 * exactly what twenty disconnected triangles look like.
 *
 * The fix is one line of principle: **displace by direction, not by index.**
 * Corners that share a position share a direction, so they get the same draw
 * and stay welded, and the hull stays closed. Same rng, same sequence, same
 * character of lump — a rock is still irregular, it is just still a rock.
 */
export function createRockGeometry(seed: number, size = 0.4): THREE.BufferGeometry {
  const rng = mulberry(seed);
  const geometry = new THREE.IcosahedronGeometry(size, 0);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;

  /*
   * One draw per distinct corner, keyed by its direction.
   *
   * Rounded to three decimals before it is used as a key, because the corner
   * coordinates are computed rather than tabulated and the five copies of a
   * corner are equal to within floating-point noise rather than exactly equal.
   * Three decimals on a unit vector is about a fifth of a degree — far finer
   * than the gap between any two icosahedron corners, and far coarser than the
   * noise.
   */
  const scales = new Map<string, number>();
  const scaleFor = (x: number, y: number, z: number): number => {
    const length = Math.hypot(x, y, z) || 1;
    const key = `${(x / length).toFixed(3)},${(y / length).toFixed(3)},${(z / length).toFixed(3)}`;
    let scale = scales.get(key);
    if (scale === undefined) {
      scale = 0.65 + rng() * 0.6;
      scales.set(key, scale);
    }
    return scale;
  };

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const scale = scaleFor(x, y, z);
    // Squat, because a stone that has been sitting somewhere is wider than it
    // is tall and a tall one reads as a shard.
    position.setXYZ(i, x * scale, y * scale * 0.7, z * scale);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const tint = groundTint(position, seed);
  // Pale on top, where the sky gets at it, and dark round the foot, where the
  // ground does. A stone the colour of the ground it lies on is otherwise not
  // there: at Meltwater there were nine and you could not find one.
  for (let i = 0; i < position.count; i++) {
    const up = position.getY(i) / (size * 0.7);
    const t = Math.min(1, Math.max(0, (up + 0.55) / 1.35));
    const lit = 0.4 + 0.82 * t * t * (3 - 2 * t);
    tint.setXYZ(i, tint.getX(i) * lit, tint.getY(i) * lit, tint.getZ(i) * lit);
  }
  geometry.setAttribute('color', tint);
  return geometry;
}

/**
 * The ground's own variation, as vertex colour.
 *
 * The terrain is a metre-and-three-quarters to a quad, and until now every
 * quad was the same flat brown differing only by its normal — which is exactly
 * what an art review meant by "a visible patchwork of brown quads" and "flat
 * brown paper polygons". The polygon size is not the problem and making it
 * smaller would only make more, smaller patches; the problem is that a real
 * forest floor is never one colour twice in a row.
 *
 * So each vertex gets a tint, and the flat shading that was showing off the
 * mesh now shows off the ground instead. Three things go into it:
 *
 *   - **Two octaves of value noise**, the low one at about eight metres for
 *     broad patches of duff and bare soil, the high one at two for the grain
 *     inside them.
 *   - **Height**, slightly. Ridges catch more light and dry out; hollows hold
 *     needles and stay dark. Only a few per cent, but it is the term that
 *     makes the shape of the ground readable rather than just noisy.
 *   - **A hue tilt with it**, warm on the high ground and cool in the damp,
 *     which is the cheapest possible second colour and the thing the palette
 *     was accused of not having.
 *
 * Multiplied against the material's own colour, so the hour still moves the
 * whole ground together — this varies it, it does not repaint it.
 */
function groundTint(position: THREE.BufferAttribute, seed: number): THREE.BufferAttribute {
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const broad = valueNoise2D(x / 8.2, z / 8.2, seed);
    const fine = valueNoise2D(x / 2.1, z / 2.1, seed ^ 0x5bd1);
    // Centred on 1, so a vertex with average noise is exactly the colour the
    // manifest asked for and nothing shifts the campsite's identity.
    const tone = 1 + (broad - 0.5) * 0.26 + (fine - 0.5) * 0.12;

    /*
     * The worn ring is not here any more, and that is the point.
     *
     * It used to be a term in this function: a brightening between 1.35 and
     * 3.4 metres, on a mesh whose quads are a metre and three quarters across.
     * Two vertices wide is not a ring, it is a smudge — and it was never drawn
     * at all, because nothing ever attached this attribute to the terrain.
     * `createGroundCoverGeometry` draws it properly now, on its own radial
     * mesh at ten times the vertex density and in its own tile, and it covers
     * every metre this term used to reach. Computing it twice and drawing it
     * once is exactly the pattern this project keeps being bitten by.
     */
    const lift = Math.max(-1, Math.min(1, y * 1.4));

    /*
     * And the fourth thing, which used to be somewhere it could not work.
     *
     * `Campsite` multiplied this whole mesh's material by a flat 0.88 to put
     * it "under the canopy edge rather than under the sky". A material colour
     * is one colour, so what that actually produced was a step at the mat's
     * rim and then nothing: six metres of clearing floor at one value, which
     * is most of the bottom half of most frames and is exactly the "one brown
     * wash" three art directors reported independently. See `clearingShade`.
     */
    const canopy = clearingShade(Math.hypot(x, z));
    const shaded = 1 - (canopy - 1) / CLEARING_LIFT;
    const shadedTone = tone * canopy;
    colors[i * 3] = shadedTone * (1 + lift * 0.05 - shaded * 0.045);
    colors[i * 3 + 1] = shadedTone * (1 + lift * 0.015);
    colors[i * 3 + 2] = shadedTone * (1 - lift * 0.045 + shaded * 0.06);
  }
  return new THREE.BufferAttribute(colors, 3);
}

/** Bilinear value noise on a lattice. Deterministic in `seed`, no allocation. */
function valueNoise2D(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  // Smoothstep, so the lattice does not show as a grid of diamonds.
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = latticeValue(x0, z0, seed);
  const b = latticeValue(x0 + 1, z0, seed);
  const c = latticeValue(x0, z0 + 1, seed);
  const d = latticeValue(x0 + 1, z0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function latticeValue(x: number, z: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ (seed | 0);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 0xffffffff;
}

/** A split log for the fire and the woodpile. */
export function createLogGeometry(length = 0.5, radius = 0.07): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius * 0.92, length, 7, 1);
  geometry.rotateZ(Math.PI / 2);
  return geometry;
}

/** Merges geometries without pulling in an addon. */
export function mergeGeometries(geometries: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = new THREE.BufferGeometry();
  let totalVertices = 0;
  /*
   * Vertex colour is carried through only if something in the batch has it.
   *
   * This used to drop the attribute on the floor, which is a silent failure of
   * exactly the wrong kind: a tinted conifer merged into a wood came out the
   * material's flat green with no error anywhere, and the tint had cost real
   * work to compute. Parts without a colour are filled with white, which is
   * the identity under the multiply the shader does — so mixing a tinted part
   * with an untinted one leaves the untinted one looking as it did.
   */
  let anyColor = false;
  for (const g of geometries) {
    const nonIndexed = g.index ? g.toNonIndexed() : g;
    totalVertices += (nonIndexed.getAttribute('position') as THREE.BufferAttribute).count;
    if (g.getAttribute('color')) anyColor = true;
    if (nonIndexed !== g) nonIndexed.dispose();
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);
  const colors = anyColor ? new Float32Array(totalVertices * 3).fill(1) : null;
  let offset = 0;

  for (const g of geometries) {
    const source = g.index ? g.toNonIndexed() : g;
    const p = source.getAttribute('position') as THREE.BufferAttribute;
    const n = source.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const u = source.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const c = source.getAttribute('color') as THREE.BufferAttribute | undefined;
    for (let i = 0; i < p.count; i++) {
      positions[(offset + i) * 3] = p.getX(i);
      positions[(offset + i) * 3 + 1] = p.getY(i);
      positions[(offset + i) * 3 + 2] = p.getZ(i);
      if (n) {
        normals[(offset + i) * 3] = n.getX(i);
        normals[(offset + i) * 3 + 1] = n.getY(i);
        normals[(offset + i) * 3 + 2] = n.getZ(i);
      }
      if (u) {
        uvs[(offset + i) * 2] = u.getX(i);
        uvs[(offset + i) * 2 + 1] = u.getY(i);
      }
      if (colors && c) {
        colors[(offset + i) * 3] = c.getX(i);
        colors[(offset + i) * 3 + 1] = c.getY(i);
        colors[(offset + i) * 3 + 2] = c.getZ(i);
      }
    }
    offset += p.count;
    if (source !== g) source.dispose();
  }

  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/** One part of a merged assembly, in the assembly's own frame. */
export interface PlacedPart {
  readonly geometry: THREE.BufferGeometry;
  readonly position?: readonly [number, number, number];
  readonly rotation?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
}

/**
 * Merges parts that sit at different places, which {@link mergeGeometries}
 * cannot do — it takes bare geometries and would stack every box at the
 * origin.
 *
 * This is what turns a cabinet built from thirty-seven boxes on three shared
 * materials into three meshes. It is only ever correct for parts whose
 * transforms are *static*: a merged part cannot move again, because its
 * position is baked into the vertices. Anything animated (the door, the
 * lever, the latch) stays its own object, and so does anything that has to be
 * a separate raycast target for a pointer handler.
 *
 * Normals are recomputed by `mergeGeometries` as face normals, which sounds
 * like it should change the shading and does not: every PS1 material is
 * created with `flatShading: true` (`ps1.ts`), so three derives normals per
 * fragment and ignores the attribute entirely. A merge is therefore expected
 * to be pixel-identical, which is what makes the visual baselines a real test
 * of it rather than a rubber stamp.
 */
export function mergePlaced(parts: readonly PlacedPart[]): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();

  const moved = parts.map((part) => {
    const geometry = part.geometry.clone();
    const [px, py, pz] = part.position ?? [0, 0, 0];
    const [rx, ry, rz] = part.rotation ?? [0, 0, 0];
    const [sx, sy, sz] = part.scale ?? [1, 1, 1];
    position.set(px, py, pz);
    euler.set(rx, ry, rz);
    quaternion.setFromEuler(euler);
    scale.set(sx, sy, sz);
    geometry.applyMatrix4(matrix.compose(position, quaternion, scale));
    return geometry;
  });

  const merged = mergeGeometries(moved);
  // The clones have been copied into `merged`; the sources belong to whoever
  // made them and are left alone.
  for (const geometry of moved) geometry.dispose();
  return merged;
}

/** Small deterministic PRNG for geometry variation (not simulation state). */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Terrain grid with seeded undulation. Deliberately low-resolution: PS1
 * ground was coarse, and a coarse grid is also what makes vertex jitter read
 * as authentic rather than as noise.
 */
export function createTerrainGeometry(
  size = 40,
  segments = 24,
  seed = 1,
  amplitude = 0.6,
  basin?: WaterBasin,
  outskirts: readonly number[] = [],
): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  if (outskirts.length > 0) addOutskirts(geometry, size, segments, outskirts);
  const grid: TerrainGrid = { size, segments, seed, amplitude, ...(basin ? { basin } : {}) };
  const creek = addCreek(geometry, grid);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;

  // Heights come from `terrainHeight`, the same analytic function the
  // simulation walks on.
  //
  // This used to be a separate formula with per-vertex `mulberry` randomness,
  // which meant the drawn ground and the walked ground disagreed — measured at
  // up to 0.40 m on the shipping campsite, which is a floating or sunken
  // camera as soon as anybody walks off the flat. `locomotion.ts` already
  // says analytic terrain is why the two can never disagree; it was only true
  // of one of them.
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    position.setY(i, i < creek ? terrainHeight(x, z, seed, amplitude, uncut(basin)) : creekHeight(x, z, grid));
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  /*
   * And the tint, which was computed and never attached.
   *
   * `groundTint` was written for this mesh — its own comment says "the
   * terrain is a metre-and-three-quarters to a quad" — and the only caller it
   * ever had was `createRockGeometry`. `Campsite` then built the ground
   * material with `vertexColors: true` and a comment saying "the per-vertex
   * tint `createTerrainGeometry` bakes in", against a geometry that had no
   * colour attribute at all. So the broad patches, the height tilt and the
   * worn ring around the fire were all dead code, and a fourth art review
   * described the ground as one flat field for the fourth time.
   *
   * It is worse than merely absent, too: `MeshStandardMaterial` carries no
   * `defaultAttributeValues`, so a missing `color` attribute leaves the shader
   * reading the generic vertex attribute — whatever the driver last left
   * there, with (0,0,0,1) the specified default. A ground that renders is not
   * evidence that the multiply was 1.
   */
  geometry.setAttribute('color', groundTint(position, seed));
  if (basin) wetTheEdge(geometry, basin);
  return geometry;
}

/** Ground is dark where water has been over it: the margin, and the bed you can see through it. */
function wetTheEdge(geometry: THREE.BufferGeometry, basin: WaterBasin): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const color = geometry.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const { out } = creekFrame(basin, position.getX(i), position.getZ(i));
    // Hollows a long way from any water are dry, however low they are.
    if ((basin.halfWidthM === undefined ? -out : Math.abs(out) - basin.halfWidthM) > 1.5) continue;
    const dry = Math.min(1, Math.max(0, (position.getY(i) + 0.13) / 0.12));
    const value = 0.56 + 0.44 * dry;
    color.setXYZ(i, color.getX(i) * value, color.getY(i) * value, color.getZ(i) * value);
  }
}

/**
 * A creek, as ground of its own.
 *
 * The grid is a metre and more to a square and a creek is two metres across,
 * so drawn by the grid it was a row of dents, some of them under water. The
 * grid goes over it now as if it were not there, the squares above it are taken
 * out, and a strip as fine as the water's own is let into the hole, following
 * the ground the simulation walks on. The strip runs a little under the edges
 * of what is left, so there is no join to see through.
 */
export const CREEK = {
  /** How far it goes each way from the point nearest the fire, metres. */
  halfLengthM: 44,
  /** How far out from the middle its banks reach the level, as a share of half its width. */
  banks: 1.3,
} as const;

/** The same ground with the creek filled in. A lake is wide enough for the grid. */
function uncut(basin: WaterBasin | undefined): WaterBasin | undefined {
  return basin?.halfWidthM === undefined ? basin : { ...basin, depthM: 0 };
}

/** How far along the creek a point is and how far out from the middle of it. */
function creekFrame(basin: WaterBasin, x: number, z: number): { along: number; out: number } {
  const cos = Math.cos(basin.bearing);
  const sin = Math.sin(basin.bearing);
  const along = z * cos - x * sin;
  const out = x * cos + z * sin - basin.distanceM;
  return { along, out: basin.halfWidthM === undefined ? out : out - creekWander(along) - basin.halfWidthM };
}

function inCreek(basin: WaterBasin | undefined, x: number, z: number): boolean {
  if (basin?.halfWidthM === undefined) return false;
  const { along, out } = creekFrame(basin, x, z);
  return Math.abs(out) < basin.halfWidthM * CREEK.banks && Math.abs(along) < CREEK.halfLengthM;
}

function creekHeight(x: number, z: number, grid: TerrainGrid): number {
  const own = terrainHeight(x, z, grid.seed, grid.amplitude ?? 0.6, grid.basin);
  return inCreek(grid.basin, x, z) ? own : Math.min(own, drawnTerrainHeight(x, z, grid)) - 0.02;
}

/** Lines along a creek: close together where the player comes to it. */
export function creekLines(step: number): number[] {
  const side = [0];
  let next = step;
  while (side[side.length - 1]! < CREEK.halfLengthM) {
    side.push(Math.min(CREEK.halfLengthM, side[side.length - 1]! + next));
    if (side[side.length - 1]! > 9) next = Math.min(2.6, next * 1.13);
  }
  return [...side.slice(1).reverse().map((v) => -v), ...side];
}

/** Takes the squares over the creek out and puts the strip in. Returns the strip's first vertex. */
function addCreek(geometry: THREE.BufferGeometry, grid: TerrainGrid): number {
  const { basin } = grid;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  if (basin?.halfWidthM === undefined) return position.count;
  const half = basin.halfWidthM;
  const step = grid.size / grid.segments;
  const cos = Math.cos(basin.bearing);
  const sin = Math.sin(basin.bearing);

  const kept: number[] = [];
  const index = geometry.getIndex() as THREE.BufferAttribute;
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const at = corners.map((corner) => creekFrame(basin, position.getX(corner), position.getZ(corner)));
    const low = Math.min(...at.map((p) => p.out));
    const high = Math.max(...at.map((p) => p.out));
    const over = low < half * CREEK.banks && high > -half * CREEK.banks;
    if (!over || at.some((p) => Math.abs(p.along) > CREEK.halfLengthM - step * 1.5)) kept.push(...corners);
  }

  const first = position.count;
  const positions = Array.from(position.array);
  const uvs = Array.from((geometry.getAttribute('uv') as THREE.BufferAttribute).array);
  const wide = half * CREEK.banks + step * 1.5 + 0.2;
  const bank = [1.299, 1.12, 0.96, 0.8, 0.62, 0.3];
  const outs = [-wide, ...bank.map((v) => -v * half), 0, ...bank.reverse().map((v) => v * half), wide];
  const alongs = creekLines(0.6);
  for (const out of outs) {
    for (const along of alongs) {
      const reach = basin.distanceM + half + creekWander(along) + out;
      const x = cos * reach - sin * along;
      const z = sin * reach + cos * along;
      positions.push(x, 0, z);
      uvs.push(x / grid.size + 0.5, 0.5 - z / grid.size);
    }
  }
  for (let row = 0; row < outs.length - 1; row++) {
    for (let column = 0; column < alongs.length - 1; column++) {
      const a = first + row * alongs.length + column;
      const b = a + alongs.length;
      kept.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));
  geometry.setIndex(kept);
  return first;
}

/**
 * The ground past the edge of the grid, out to where the painting takes over.
 *
 * The grid's own edge was six metres beyond the fence, so from the fence you
 * could see the world stop. Each of its border vertices goes on outward, once
 * for each distance in `reach` (half the side of the square it ends at): a
 * thousand triangles for ten times the ground, at the size a hill is worth.
 *
 * They are added after the grid's own vertices, which stay as they were.
 */
function addOutskirts(geometry: THREE.BufferGeometry, size: number, segments: number, reach: readonly number[]): void {
  const grid = geometry.getAttribute('position') as THREE.BufferAttribute;
  const across = segments + 1;
  const border: number[] = [];
  for (let i = 0; i < segments; i++) border.push(i);
  for (let i = 0; i < segments; i++) border.push(i * across + segments);
  for (let i = segments; i > 0; i--) border.push(segments * across + i);
  for (let i = segments; i > 0; i--) border.push(i * across);

  const positions = Array.from(grid.array);
  const uvs = Array.from((geometry.getAttribute('uv') as THREE.BufferAttribute).array);
  const index = Array.from((geometry.getIndex() as THREE.BufferAttribute).array);
  let inner = border;
  for (const half of reach) {
    const first = positions.length / 3;
    for (const corner of border) {
      const x = (grid.getX(corner) * half) / (size / 2);
      const z = (grid.getZ(corner) * half) / (size / 2);
      positions.push(x, 0, z);
      // The tile goes on at its own size.
      uvs.push(x / size + 0.5, 0.5 - z / size);
    }
    const outer = border.map((_, i) => first + i);
    for (let i = 0; i < border.length; i++) {
      const next = (i + 1) % border.length;
      index.push(inner[i]!, inner[next]!, outer[i]!, inner[next]!, outer[next]!, outer[i]!);
    }
    inner = outer;
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));
  geometry.setIndex(index);
}

/** How `createTerrainGeometry` was called, so its drawn surface can be sampled. */
export interface TerrainGrid {
  readonly size: number;
  readonly segments: number;
  readonly seed: number;
  readonly amplitude?: number;
  readonly basin?: WaterBasin;
}

/**
 * The height of the ground *as drawn*, which is not the height of the ground.
 *
 * `terrainHeight` is the analytic surface the player walks on; the mesh is a
 * grid of flat triangles through samples of it, and between those samples the
 * two disagree — measured on the shipping campsite at up to 9 cm, with the
 * mesh *above* the function about as often as below.
 *
 * Nine centimetres is nothing to a walk cycle and everything to anything laid
 * on top of the ground. A mat placed at the analytic height and lifted a
 * centimetre and a half is swallowed by the drawn terrain across a good
 * fraction of its area, in patches, which reads as holes torn in the clearing
 * floor. So anything that lies *on* the ground is placed on the surface that
 * is actually there.
 *
 * `PlaneGeometry` splits each quad along the diagonal from its (−x, +z) corner
 * to its (+x, −z) corner — the `a, b, d` / `b, c, d` winding in three's own
 * source — which is what decides the two branches below. That is checked
 * against a ray-cast onto the real mesh rather than trusted.
 */
export function drawnTerrainHeight(x: number, z: number, grid: TerrainGrid): number {
  const step = grid.size / grid.segments;
  const half = grid.size / 2;
  const amplitude = grid.amplitude ?? 0.6;
  const gx = (x + half) / step;
  const gz = (z + half) / step;
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const u = gx - i;
  const v = gz - j;
  const x0 = i * step - half;
  const z0 = j * step - half;
  if (inCreek(grid.basin, x, z)) return terrainHeight(x, z, grid.seed, amplitude, grid.basin);
  const basin = uncut(grid.basin);
  const h = (px: number, pz: number): number => terrainHeight(px, pz, grid.seed, amplitude, basin);
  if (u + v <= 1) {
    const h00 = h(x0, z0);
    return h00 + (h(x0 + step, z0) - h00) * u + (h(x0, z0 + step) - h00) * v;
  }
  const h11 = h(x0 + step, z0 + step);
  return h11 + (h(x0, z0 + step) - h11) * (1 - u) + (h(x0 + step, z0) - h11) * (1 - v);
}

/**
 * The ground you are actually standing on.
 *
 * The terrain mesh is one grid at a metre and three quarters to a quad,
 * stretched over forty-six to seventy metres, and it cannot be both. Detail
 * belongs where the camera is: half of every frame is the ground within about
 * eight metres of the fire, and out past that it should quieten or the whole
 * field turns to mush under the downsample. Making the whole grid finer would
 * spend the entire triangle budget describing ground the player never looks
 * at.
 *
 * So this is a small radial mat laid over the terrain around the fire, in two
 * pieces:
 *
 *   - **the worn ring**, the trodden ground people have flattened by sitting
 *     and walking on it, in its own compacted tile;
 *   - **the duff** outside it, needle litter in its own tile at a coarser
 *     scale.
 *
 * Two pieces rather than a tint across one, because "no variation in grain
 * between the trodden ring and the untrodden ground" is a note about
 * *texture*, and a tint cannot change a grain. They share one jittered
 * boundary polygon so the seam is exact — no gap, no overlap — and the
 * boundary is deliberately ragged: a circle would read as a decal, which is
 * what a worn ring must never do.
 *
 * Radially tessellated so the vertex density is highest where the camera is,
 * which is the whole point: a fifth of the triangles of an equivalent grid,
 * concentrated in the two metres in front of your feet.
 */
export interface GroundCover {
  /** Compacted bare soil, from the fire out to the ragged boundary. */
  readonly worn: THREE.BufferGeometry;
  /** Needle litter, from the boundary out to where the mat fades away. */
  readonly duff: THREE.BufferGeometry;
  /** Triangles in both pieces together, for budgeting. */
  readonly triangles: number;
}

/**
 * How far the burnt ground reaches past the ring stones, in metres.
 *
 * Wide enough to be an apron rather than a rim — a fire that has been lit in
 * the same spot for years sterilises a good stride of ground around itself —
 * and narrow enough that the trodden ring still surrounds it, because the
 * ring only reads as used because of the dark centre it encloses.
 */
const SCORCH_REACH = 1.45;

/**
 * The walk from the middle of the clearing to under the trees, as one number.
 *
 * The middle of a clearing has the sky over it. The ground at the canopy edge
 * is in shade for most of the day and has a deeper, wetter litter on it. That
 * is a property of *where the ground is*, and this is the only place it is
 * written down — which is the point, because the last version of it was a
 * property of *which mesh was drawing it* and that turned out to mean
 * something entirely different.
 *
 * `Campsite` used to paint the terrain material at a flat 0.88 and the duff
 * mat at 1.0, and argue for a three-step ladder from the fire to the treeline.
 * Measured, the ladder was two steps with six flat metres between them, and
 * the reason is geometric: the duff mat's triangles reach about two and a half
 * metres across at its rim against a terrain grid of 0.63, and a mat lifted
 * fifteen millimetres cannot stay above a grid that coarse relative to it. So
 * from roughly five and a half metres outward the mat is buried and the
 * terrain is what you are looking at — flat, because a material colour is the
 * same everywhere.
 *
 * Proven by hiding the mat and re-measuring: the value profile did not move at
 * any radius, and only the grain collapsed, from about 14 to 6, and only
 * between 3.5 and 5 m. The mat draws a band, not a floor.
 *
 * Applied per vertex against world radius, both meshes read the same function,
 * so the seam between them cannot drift. Smoothstepped rather than linear
 * because a kink in a gradient across the largest surface in the game reads as
 * a ring on the ground.
 */
const CLEARING_LIFT = 0.38;

/** Inside this radius the clearing is fully open to the sky. */
const CLEARING_OPEN = 2.6;

/** By this radius the canopy has closed over. Past it the shade holds. */
const CLEARING_EDGE = 13;

/**
 * How much light the clearing's floor gets at a given world radius.
 *
 * `1 + CLEARING_LIFT` in the open middle, falling to exactly 1 under the
 * trees. Multiply it into a vertex tone; do not put it in a material colour,
 * because a material colour cannot vary across the surface it paints and that
 * is the entire bug this replaced.
 *
 * **A lift, never a cut, and that is deliberate.** The obvious way to write
 * this ladder is to darken the ground toward the canopy, and the first version
 * did. But `groundTint` paints the terrain for the whole world, not just the
 * campsite, so a term that falls below 1 past the treeline darkens every metre
 * of the explorable half as well — and the explorable half is already the part
 * a critic measured at 93.6 per cent of pixels below luminance 32 and called
 * crushed rather than dark. Lifting the clearing instead puts the same ladder
 * on screen and leaves the wood exactly where it was. It also happens to be
 * the fix another critic asked for outright: lift the night ground's floor so
 * the firelight has something to fall off *into* instead of off a cliff.
 *
 * **The size of it is set in linear light and read in sRGB, which is not the
 * same number.** The renderer's working space is linear; the value an art
 * director sees, and every measurement in `e2e/ground.spec.ts`, is sRGB. Near
 * the levels this ground sits at — about 0.065 linear, 75 of 255 displayed —
 * the encode curve compresses a change by roughly four to one, so the flat
 * 0.88 this replaced was worth about two display units and read as nothing at
 * all. 0.38 is worth about ten, which is a bit over half the worn ring's step
 * and therefore reads as a gradient rather than as a second material.
 */
export function clearingShade(radius: number): number {
  const t = clamp01((radius - CLEARING_OPEN) / (CLEARING_EDGE - CLEARING_OPEN));
  return 1 + CLEARING_LIFT * (1 - t * t * (3 - 2 * t));
}

/**
 * A path worn out of the clearing toward something worth walking to.
 *
 * `bearing` is the world angle from the fire, `reach` how much further out the
 * trodden ground goes along it in metres, and `width` the half-angle it
 * subtends.
 */
export interface WornLane {
  readonly bearing: number;
  readonly reach: number;
  readonly width: number;
}

/**
 * How trodden the ground is at a given bearing, 0..1.
 *
 * The worn ground was a ring — lobed by two harmonics, but a ring. A camp
 * does not wear evenly: people go to the machine, to the woodpile, and out
 * the way they came in, and the ground between those runs keeps its litter.
 * A panel of three art directors each asked for this in their own words, the
 * clearest being "a paler compacted lane running from fire to log to machine
 * and off toward the creek, deep rust needle-duff banked up where nobody
 * steps".
 *
 * The falloff is Gaussian rather than a cone because a path has no edge — it
 * fades into the litter either side of it, and a hard-edged one would be the
 * decal failure this ground has already had to be rescued from twice.
 */
export function laneInfluence(angle: number, lanes: readonly WornLane[]): number {
  let most = 0;
  for (const lane of lanes) {
    most = Math.max(most, laneFalloff(angle, lane));
  }
  return most;
}

/**
 * How much further out the trodden ground goes at this bearing, in metres.
 *
 * Separate from `laneInfluence` because the two are different questions: how
 * *worn* the ground is here, which is a ratio, and how far the wear *reaches*,
 * which is a distance. Folding them into one number and multiplying by the
 * first lane's reach — as the first version of this did — gives every lane the
 * first one's length and throws outright when there are none.
 */
export function laneReach(angle: number, lanes: readonly WornLane[]): number {
  let most = 0;
  for (const lane of lanes) {
    most = Math.max(most, lane.reach * laneFalloff(angle, lane));
  }
  return most;
}

function laneFalloff(angle: number, lane: WornLane): number {
  // Shortest way round the circle, so a lane at 3.1 rad still reaches a
  // spoke at -3.1.
  let delta = angle - lane.bearing;
  delta = Math.atan2(Math.sin(delta), Math.cos(delta));
  const t = delta / lane.width;
  return Math.exp(-t * t);
}

export function createGroundCoverGeometry(options: {
  seed: number;
  /**
   * Where the mat starts. There is a hole in the middle of it, because the
   * middle of it is the fire: the ash bed is a disc of radius 0.42 sitting
   * five millimetres off the ground and the ring stones stand at 0.4, and a
   * mat laid over the top of those would bury the most looked-at object in
   * the game under a centimetre and a half of dirt.
   */
  innerRadius?: number;
  /** Where the worn ring sits, on average, in metres from the fire. */
  wornRadius?: number;
  /** Where the mat stops and the plain terrain takes over. */
  outerRadius?: number;
  /** Radial spokes. The quality tier's dial: fewer is coarser, not smaller. */
  spokes?: number;
  /** Ground height at a point — the same analytic function the player walks. */
  height: (x: number, z: number) => number;
  /** Metres per texture tile, per piece. */
  wornTile?: number;
  duffTile?: number;
  /** Paths worn out of the clearing. See `laneInfluence`. */
  lanes?: readonly WornLane[];
}): GroundCover {
  const seed = options.seed;
  const innerRadius = options.innerRadius ?? 0.58;
  const wornRadius = options.wornRadius ?? 3.1;
  const outerRadius = options.outerRadius ?? 7.6;
  const spokes = Math.max(8, options.spokes ?? 20);
  const wornTile = options.wornTile ?? 0.85;
  /*
   * The duff mat tiles at exactly the terrain's own scale.
   *
   * It is tempting to make it finer — it is the near ground, after all — and
   * the first attempt did, at 1.25 m against the terrain's 2 m. Rendered, that
   * put a visible ring in the picture where the mat ended: two tile scales of
   * the same texture minify differently under nearest sampling with no
   * mipmaps, so the coarse one aliases pale and the fine one reads its true
   * mean, and the seam between them is a step in *value* rather than in grain.
   * Which is the decal failure again.
   *
   * So the duff mat contributes vertex density and the ragged inner boundary,
   * and the whole of the grain change lives at the worn ring's edge — which is
   * where the art direction wants it, and is the one boundary that is supposed
   * to be visible.
   */
  const duffTile = options.duffTile ?? 2;
  const lanes = options.lanes ?? [];
  const height = options.height;

  /*
   * The boundary. Two harmonics rather than per-spoke noise: a wobble at every
   * spoke reads as a sawtooth, and what a trodden edge actually has is a few
   * long lobes — the sides people come in from are worn further out than the
   * side with the woodpile against it.
   */
  const boundary = new Float64Array(spokes);
  const phaseA = valueNoise2D(seed * 0.017, 3.1, seed) * Math.PI * 2;
  const phaseB = valueNoise2D(seed * 0.031, 7.7, seed ^ 0x2f11) * Math.PI * 2;
  for (let s = 0; s < spokes; s++) {
    const angle = (s / spokes) * Math.PI * 2;
    const lobe = Math.sin(angle * 2 + phaseA) * 0.42 + Math.sin(angle * 3 + phaseB) * 0.26;
    const grain = valueNoise2D(Math.cos(angle) * 4, Math.sin(angle) * 4, seed ^ 0x77a3) - 0.5;
    // And the paths, which is what turns a ring into a camp. The lobes above
    // are still there: a lane is where people go *most*, not the only place
    // the ground is bare.
    boundary[s] = wornRadius * (1 + lobe * 0.22) + grain * 0.5 + laneReach(angle, lanes);
  }

  /** Radii for one piece, packed toward the inside so the near ground is finer. */
  const ringsBetween = (inner: number, outer: number, count: number, bias: number): number[] => {
    const out: number[] = [];
    for (let i = 0; i <= count; i++) {
      const t = Math.pow(i / count, bias);
      out.push(inner + (outer - inner) * t);
    }
    return out;
  };

  const build = (
    innerAt: (spoke: number) => number,
    outerAt: (spoke: number) => number,
    steps: number,
    bias: number,
    tile: number,
    tone: (x: number, z: number, radial: number, along: number) => Tone,
  ): THREE.BufferGeometry => {
    const surfaces: Surfaces = { positions: [], normals: [], uvs: [], colors: [] };
    const at = (spoke: number, step: number): [number, number, number, Tone, number, number] => {
      const s = spoke % spokes;
      const angle = (s / spokes) * Math.PI * 2;
      const inner = innerAt(s);
      const outer = outerAt(s);
      const radii = ringsBetween(inner, outer, steps, bias);
      const r = radii[step] as number;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      // Lifted a centimetre and a half. Enough to win the depth test against
      // the coarse grid it lies on everywhere between that grid's vertices,
      // small enough that the lip is under a pixel at the distance the mat
      // ends.
      const y = height(x, z) + 0.015;
      return [x, y, z, tone(x, z, step / steps, s / spokes), x / tile, z / tile];
    };

    for (let s = 0; s < spokes; s++) {
      for (let step = 0; step < steps; step++) {
        const a = at(s, step);
        const b = at(s + 1, step);
        const c = at(s + 1, step + 1);
        const d = at(s, step + 1);
        const push = (p: [number, number, number, Tone, number, number]): void => {
          surfaces.positions.push(p[0], p[1], p[2]);
          surfaces.normals.push(0, 1, 0);
          surfaces.uvs.push(p[4], p[5]);
          surfaces.colors.push(p[3][0], p[3][1], p[3][2]);
        };
        /*
         * Wound so the mat faces up, which is the only way it is ever seen.
         *
         * The obvious order — outward, then round — winds these clockwise seen
         * from above, and a clockwise triangle under a `FrontSide` material is
         * not a dark triangle, it is no triangle: the whole mat was culled and
         * the clearing floor looked exactly as it did before. Found by
         * rendering it offline and noticing that the fire lit the terrain
         * showing through the pit hole and nothing else.
         */
        push(a); push(c); push(d);
        push(a); push(b); push(c);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(surfaces.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(surfaces.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surfaces.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(surfaces.colors, 3));
    geometry.computeBoundingSphere();
    return geometry;
  };

  /*
   * The tints. Both are centred so that the *outermost* ring of the duff is
   * exactly 1 — the identity under the multiply — because that ring has to
   * disappear into the terrain around it. Anything else and the mat has a
   * visible rim, which is the decal failure again.
   */
  const wornSteps = 6;
  const duffSteps = 4;

  const worn = build(
    () => innerRadius,
    (s) => boundary[s] as number,
    wornSteps,
    /*
     * Biased inward, which this genuinely is now.
     *
     * The exponent is applied as `(i / count) ** bias`, so a value BELOW one
     * lifts every intermediate t and pushes the rings *outward* — the old 0.78
     * crowded them at the rim under a comment claiming it crowded them at the
     * pit. It put exactly one vertex inside a metre and a third, which is the
     * whole width of the burnt ground, so the scorch had nowhere to resolve
     * however hard it was authored. Above one is inward: 1.6 places four of
     * the six rings inside 1.7 m.
     */
    1.6,
    wornTile,
    (x, z) => {
      const grain = valueNoise2D(x / 1.7, z / 1.7, seed ^ 0x51ab) - 0.5;
      const broad = valueNoise2D(x / 5.5, z / 5.5, seed) - 0.5;
      /*
       * Scorch, in metres rather than in mesh parameter.
       *
       * It used to be a fraction of the way along the worn piece, which makes
       * the burnt ground's width depend on how far out the trodden boundary
       * happens to lobe on that spoke — a metre and a half on one side of the
       * pit and half that on the other, for no reason a player could see. The
       * ash bed does not know where people walk. It is a disc, broken at its
       * edge, measured from the stones.
       */
      const r = Math.hypot(x, z);
      const ragged = valueNoise2D(x * 1.9, z * 1.9, seed ^ 0x2c7f) - 0.5;
      const scorch = clamp01(1 - (r - innerRadius) / SCORCH_REACH + ragged * 0.24);
      /*
       * And deep enough to actually be dark, which is the part that was
       * silently false.
       *
       * The trodden tile is normalised to `TRODDEN_LIFT` — 1.7x the reference
       * ground mean — so the worn piece starts 70 per cent brighter than the
       * duff around it before any of this runs. A scorch that took 34 per cent
       * off left the burnt ground at 1.12 of the untrodden floor: still the
       * brightest ground in the clearing. Measured on the shipped build, the
       * value at the stones was 89 against the duff's 74, which is the exact
       * opposite of what a fire does to earth, and is why three art directors
       * asked for "a dark scorched apron immediately around the stones" while
       * looking at one that was already being drawn.
       *
       * 0.6 puts the centre at 0.4 of the tile, which after the lift is about
       * 0.72 of the duff — properly darker. It is safe against the D7
       * legibility floor precisely because it is the ground the fire is
       * standing on: the darkest albedo in the clearing sits under the
       * brightest light in it.
       */
      const value = 1 + grain * 0.16 + broad * 0.14 - scorch * 0.62;
      // Bare soil is greyer than duff, and scorched soil greyer still: the red
      // in a forest floor is the needles, and there are none here.
      return [
        value * (1 - scorch * 0.05),
        value * (1 + 0.015),
        value * (1 + 0.05 + scorch * 0.06),
      ];
    },
  );

  const duff = build(
    (s) => boundary[s] as number,
    () => outerRadius,
    duffSteps,
    1.25,
    duffTile,
    (x, z, radial) => {
      const grain = valueNoise2D(x / 2.2, z / 2.2, seed ^ 0x5bd1) - 0.5;
      const broad = valueNoise2D(x / 7.4, z / 7.4, seed) - 0.5;
      // Faded out at the rim so the mat has no edge, and thickest just outside
      // the worn ring where the sweeping piled it up.
      const fade = 1 - radial * radial;
      /*
       * Litter banked where nobody steps.
       *
       * The complement of the lanes, and the other half of what makes a path
       * read as a path: the ground between the runs is not merely un-swept,
       * it is where the needles that were swept off the runs ended up. Deeper
       * litter is darker and redder, so this both darkens and warms.
       */
      const between = 1 - laneInfluence(Math.atan2(z, x), lanes);
      const bank = clamp01(1 - radial / 0.3) * 0.05 + between * 0.07;
      /*
       * The walk out to the trees, which the floor never had.
       *
       * `Campsite` paints three ground materials at three shades — the worn
       * ring at 1.06, the duff at 1.00, the terrain at `CANOPY_SHADE` 0.88 —
       * and argues at length for the resulting three-step ladder from the fire
       * to the treeline. Two of those steps are real. The third is not on
       * screen: the terrain only begins where the mats end, nine and a half
       * metres out, and by then it is behind the trees and most of the way
       * into distance fog. So the duff carried one flat value across the six
       * metres that are the bottom half of most frames, and measured that way
       * — 75.6, 72.7, 75.9, 73.3, 75.2, 75.2, 75.3 out of 255 at a metre's
       * spacing, which is a wash with noise on it.
       *
       * The ladder belongs inside the mat, as a function of where the ground
       * actually is rather than of which mesh happens to be drawing it. This
       * lands the mat's rim on `CANOPY_SHADE` exactly, so the terrain picks
       * the gradient up where the mat drops it and there is no seam to find.
       *
       * The middle of a clearing has the sky over it; the ground at the canopy
       * edge is in shade most of the day and has a deeper, wetter litter on
       * it. So most of the step is temperature rather than value, for the same
       * reason it is on the terrain: a value step big enough to read as a step
       * reads as two materials with a join, which is the decal failure the
       * worn ring has already had to be rescued from once.
       */
      const canopy = clearingShade(Math.hypot(x, z));
      const shaded = 1 - (canopy - 1) / CLEARING_LIFT;
      const value = (1 + (grain * 0.2 + broad * 0.16 - bank) * fade) * canopy;
      return [
        value * (1 + 0.04 * fade - shaded * 0.035),
        value,
        value * (1 - 0.05 * fade + shaded * 0.045),
      ];
    },
  );

  return {
    worn,
    duff,
    triangles: spokes * (wornSteps + duffSteps) * 2,
  };
}

/**
 * The things lying on the ground, as one shape each so they can be instanced.
 *
 * Two of them, because two is what the eye needs to stop reading a surface as
 * a plane: something hard and pale that catches the light, and something soft
 * and dark that does not. Both are a handful of triangles — the whole point is
 * that there are ninety of them in one draw call, not that any one of them is
 * a model.
 */
export type LitterKind = 'pebble' | 'sprig';

export function createLitterGeometry(kind: LitterKind, seed: number, size = 0.09): THREE.BufferGeometry {
  const rng = mulberry(seed);
  const surfaces: Surfaces = { positions: [], normals: [], uvs: [], colors: [] };

  if (kind === 'pebble') {
    /*
     * A stone half out of the ground: a six-sided plate with the middle
     * lifted. Six triangles. An icosahedron would be twenty for a shape that
     * is four pixels across, and the buried half is never seen.
     */
    const sides = 6;
    const rim: [number, number, number][] = [];
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2 + rng() * 0.35;
      const r = size * (0.62 + rng() * 0.55);
      rim.push([Math.cos(angle) * r, size * 0.06 * rng(), Math.sin(angle) * r]);
    }
    const px = (rng() - 0.5) * size * 0.3;
    const py = size * (0.42 + rng() * 0.3);
    const pz = (rng() - 0.5) * size * 0.3;
    for (let i = 0; i < sides; i++) {
      const a = rim[i] as [number, number, number];
      const b = rim[(i + 1) % sides] as [number, number, number];
      // Warm on some faces, cool on the others — a stone with one value is a
      // disc, and a disc is what a pebble must not be.
      const lit = 0.84 + (((i * 2 + 1) % sides) / sides) * 0.46;
      const tone: Tone = [lit * 1.05, lit, lit * 0.95];
      // Peak, then round the rim the *other* way: anticlockwise seen from
      // above is what a `FrontSide` material draws.
      pushTriangle(
        surfaces,
        px, py, pz,
        b[0], b[1], b[2],
        a[0], a[1], a[2],
        0.5, 0.5,
        (i + 1) / sides, 0,
        i / sides, 0,
        [lit * 1.12, lit * 1.06, lit],
        tone,
        tone,
      );
    }
  } else {
    /*
     * A sprig of fallen needles and one small stick, lying flat. Three long
     * thin triangles at different angles: at 426x240 a twig is one or two
     * pixels wide, so what it contributes is a dark directional mark on a
     * surface that otherwise has none.
     */
    const blades = 3;
    for (let i = 0; i < blades; i++) {
      const angle = (i / blades) * Math.PI * 2 + rng() * 1.1;
      const length = size * (1.5 + rng() * 1.6);
      const width = size * (0.16 + rng() * 0.14);
      const lift = size * 0.035;
      const cx = (rng() - 0.5) * size * 0.7;
      const cz = (rng() - 0.5) * size * 0.7;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const value = 0.72 + rng() * 0.5;
      const tone: Tone = [value * 1.1, value, value * 0.86];
      pushTriangle(
        surfaces,
        cx + dz * width, lift, cz - dx * width,
        cx - dz * width, lift, cz + dx * width,
        cx + dx * length, lift + size * 0.02, cz + dz * length,
        0, 0,
        1, 0,
        0.5, 1,
        tone,
        tone,
        // The far end of a stick is the end that catches the light.
        [tone[0] * 1.25, tone[1] * 1.22, tone[2] * 1.18],
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surfaces.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(surfaces.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surfaces.uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(surfaces.colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
