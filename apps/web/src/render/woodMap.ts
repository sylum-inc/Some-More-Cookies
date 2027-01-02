/**
 * The wood from above, for the water to look things up in.
 *
 * A reflection is a line going off somewhere, and what it meets first is what
 * you see. With this the water can walk that line: a map of the clearing with,
 * for every forty centimetres of it, how high whatever stands there goes, how
 * low it comes down, and how high the ground is under it. The trees in it are
 * the trees that are planted, at the shapes they are drawn at, so a cypress
 * standing in the bottoms and its reflection are the same tree and meet at its
 * foot.
 */

import * as THREE from 'three';
import type { Wood } from '../scene/wood.js';
import { createSpeciesGeometries } from './flora.js';
import { goesAlong, trunkOf, type SpeciesId } from './floraSpecies.js';
import { speck } from './skyline.js';

/** How far the map goes from the fire, each way, and how many squares it is across. */
export const WOOD_MAP = { halfM: 52, size: 256 } as const;
/** Everything is put down as metres above this, so that a creek bed is not below the bottom. */
const LOWEST = -3;
/** And as this much of a square's 0..1. */
const TALLEST = 63;
const GROUND_TALLEST = 15;

const colour = (r: number, g: number, b: number): THREE.IUniform<THREE.Color> => ({ value: new THREE.Color(r, g, b) });

/** What the water knows of the wood. Painted once a campsite, and lit once a frame. */
export const WOODS = {
  uWoods: { value: nothing() } as THREE.IUniform<THREE.Texture>,
  /** Linear, as bright as they are drawn under the campsite's own lamps. */
  uWoodsLeaf: colour(0.01, 0.02, 0.01),
  uWoodsBark: colour(0.02, 0.016, 0.013),
  uWoodsFloor: colour(0.01, 0.009, 0.007),
  /** The campfire: its lamp, at the strength it is at, standing at the middle of the map. */
  uWoodsFire: colour(0, 0, 0),
};

function nothing(): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  texture.needsUpdate = true;
  return texture;
}

const n = (value: number): string => value.toFixed(4);

/**
 * `woodSeen(at, way, reach)`: what of the wood that line meets, in linear light,
 * alpha 1 if anything, and `reach` how far along the ground it was. Needs the
 * land's uniforms, which is the light there is.
 *
 * Thirty-odd steps that get longer as they go. It only needs to be right close
 * to: past twenty metres the ripples have the last word.
 */
export const WOODS_GLSL = /* glsl */ `
uniform sampler2D uWoods;
uniform vec3 uWoodsLeaf;
uniform vec3 uWoodsBark;
uniform vec3 uWoodsFloor;
uniform vec3 uWoodsFire;

vec4 woodSeen(vec3 at, vec3 way, inout float reach) {
  float run = max(length(way.xz), 1e-3);
  vec2 dir = way.xz / run;
  float climb = way.y / run;
  float s = 0.12;
  for (int i = 0; i < 34; i++) {
    float high = at.y + climb * s;
    if (high > ${n(TALLEST + LOWEST)}) break;
    vec2 uv = (at.xz + dir * s) * ${n(0.5 / WOOD_MAP.halfM)} + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    vec4 there = texture2D(uWoods, uv);
    float up = high - ${n(LOWEST)};
    bool ground = up < there.b * ${n(GROUND_TALLEST)};
    if (ground || (up < there.r * ${n(TALLEST)} && up > there.g * ${n(TALLEST)})) {
      reach = s;
      bool leaf = there.a > 0.5;
      float tone = 0.62 + 0.76 * (leaf ? there.a * 2.0 - 1.0 : there.a * 2.0);
      vec3 stuff = ground ? uWoodsFloor : (leaf ? uWoodsLeaf : uWoodsBark) * tone;
      /* The side of it that faces the water, by whatever is lighting the clearing. */
      vec3 lit = stuff * 0.318310 * (
        uLandSun * (0.16 + 0.72 * max(0.0, dot(-dir, uLandSunWay.xz)) + 0.12 * max(0.0, uLandSunWay.y))
        + uLandMoon * (0.2 + 0.6 * max(0.0, dot(-dir, uLandMoonWay.xz)))
        + uLandFill
        + mix(uLandBelow, uLandAbove, 0.55)
      ) / max(uLandShare, vec3(0.02));
      /* And by the fire, on the side that is turned to it. */
      vec2 hit = at.xz + dir * s;
      float far = dot(hit, hit) + 0.5;
      lit += stuff * 0.318310 * uWoodsFire * max(0.0, dot(dir, hit) / sqrt(far)) / pow(far, 0.675);
      return vec4(lit, 1.0);
    }
    s += max(0.3, s * 0.13);
  }
  return vec4(0.0);
}
`;

/** One tree shape, seen as rings about its trunk: how high it goes at each and how low it comes. */
interface Profile {
  readonly leafTop: Float32Array;
  readonly leafFoot: Float32Array;
  readonly barkTop: Float32Array;
}

/** How wide a ring is, metres. */
const RING = 0.3;
const RINGS = 44;

/** Leaves are drawn on cards, and a card's corners are further out than any leaf on it. */
const WITHIN_THE_CARD = 0.84;

/** How far apart the places on a face are looked at, as shares of its sides. */
const ACROSS = 5;
/** How much of whatever is there is over and under a place that has been looked at, metres. */
const THICK = 0.14;

/** Every part of a shape, by where it is: x, y, z, and 1 for leaves. For the ones a ring about the trunk is no picture of. */
export function partsOf(geometry: THREE.BufferGeometry): Float32Array {
  const [position, flora, index] = [geometry.getAttribute('position'), geometry.getAttribute('aFlora'), geometry.index!];
  const out: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const leaf = flora.getX(corners[0]!) > 0.5 ? 1 : 0;
    for (let a = 0; a <= ACROSS; a++) {
      for (let b = 0; a + b <= ACROSS; b++) {
        const of = [a / ACROSS, b / ACROSS, 1 - (a + b) / ACROSS];
        const on = (get: (corner: number) => number): number => corners.reduce((sum, corner, k) => sum + get(corner) * of[k]!, 0);
        out.push(on((corner) => position.getX(corner)), on((corner) => position.getY(corner)), on((corner) => position.getZ(corner)), leaf);
      }
    }
  }
  return Float32Array.from(out);
}

export function profileOf(geometry: THREE.BufferGeometry): Profile {
  const position = geometry.getAttribute('position');
  const flora = geometry.getAttribute('aFlora');
  const leafTop = new Float32Array(RINGS).fill(-Infinity);
  const leafFoot = new Float32Array(RINGS).fill(Infinity);
  const barkTop = new Float32Array(RINGS).fill(-Infinity);
  for (let i = 0; i < position.count; i++) {
    const leaf = flora.getX(i) > 0.5;
    const ring = Math.min(RINGS - 1, Math.floor((Math.hypot(position.getX(i), position.getZ(i)) * (leaf ? WITHIN_THE_CARD : 1)) / RING));
    const y = position.getY(i);
    if (leaf) {
      leafTop[ring] = Math.max(leafTop[ring]!, y);
      leafFoot[ring] = Math.min(leafFoot[ring]!, y);
    } else {
      barkTop[ring] = Math.max(barkTop[ring]!, y);
    }
  }
  // Whatever reaches out to there came through here.
  for (let ring = RINGS - 2; ring >= 0; ring--) {
    leafTop[ring] = Math.max(leafTop[ring]!, leafTop[ring + 1]!);
    leafFoot[ring] = Math.min(leafFoot[ring]!, leafFoot[ring + 1]!);
    barkTop[ring] = Math.max(barkTop[ring]!, barkTop[ring + 1]!);
  }
  return { leafTop, leafFoot, barkTop };
}

/** Paints the map. `ground` is the ground anything stands on. */
export function paintWoodMap(wood: Wood | undefined, seed: number, ground: (x: number, z: number) => number): Uint8Array {
  const { size, halfM } = WOOD_MAP;
  const step = (halfM * 2) / size;
  const at = (index: number): number => (index + 0.5) * step - halfM;
  const data = new Uint8Array(size * size * 4);
  const share = (v: number, of: number): number => Math.max(0, Math.min(255, Math.round(((v - LOWEST) / of) * 255)));
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const o = (row * size + column) * 4;
      // Nothing there: it goes up no higher than the lowest thing and comes down no lower than the highest.
      data[o + 1] = 255;
      data[o + 2] = share(ground(at(column), at(row)), GROUND_TALLEST);
    }
  }
  if (!wood) return data;

  const shapes = new Map<SpeciesId, { readonly round: Profile; readonly parts: Float32Array }[]>();
  for (const tree of wood.trees) {
    let profiles = shapes.get(tree.species);
    if (!profiles) {
      const geometries = createSpeciesGeometries(tree.species, seed);
      profiles = geometries.map((geometry, variant) => ({
        round: profileOf(geometry),
        parts: goesAlong({ species: tree.species, variant }) ? partsOf(geometry) : new Float32Array(0),
      }));
      for (const geometry of geometries) geometry.dispose();
      shapes.set(tree.species, profiles);
    }
    const { round: profile, parts } = profiles[tree.variant] ?? profiles[0]!;
    const trunk = Math.max(step * 0.5, trunkOf(tree));
    const furthest = RINGS * RING * tree.scale;
    const from = (v: number): number => Math.max(0, Math.floor((v - furthest + halfM) / step));
    const to = (v: number): number => Math.min(size - 1, Math.ceil((v + furthest + halfM) / step));
    const put = (o: number, foot: number, top: number, tone: number): void => {
      const high = share(tree.y + top * tree.scale, TALLEST);
      if (high >= data[o]!) {
        data[o] = high;
        data[o + 3] = tone;
      }
      data[o + 1] = Math.min(data[o + 1]!, share(tree.y + foot * tree.scale, TALLEST));
    };
    if (parts.length > 0) {
      const [cos, sin] = [Math.cos(tree.rotation), Math.sin(tree.rotation)];
      for (let i = 0; i < parts.length; i += 4) {
        const [x, y, z, leaf] = [parts[i]!, parts[i + 1]!, parts[i + 2]!, parts[i + 3]!];
        const column = Math.floor((tree.x + (x * cos + z * sin) * tree.scale + halfM) / step);
        const row = Math.floor((tree.z + (z * cos - x * sin) * tree.scale + halfM) / step);
        if (row < 0 || column < 0 || row >= size || column >= size) continue;
        put((row * size + column) * 4, y - THICK, y + THICK, (leaf ? 134 : 0) + Math.round(tree.tone * 120));
      }
      continue;
    }
    for (let row = from(tree.z); row <= to(tree.z); row++) {
      const dz = at(row) - tree.z;
      for (let column = from(tree.x); column <= to(tree.x); column++) {
        const dx = at(column) - tree.x;
        const away = Math.sqrt(dx * dx + dz * dz);
        const ring = Math.floor(away / tree.scale / RING);
        if (ring >= RINGS) continue;
        const o = (row * size + column) * 4;
        // Light comes through a tree. More of it toward the outside.
        const sparse = speck(column, row, seed + 5);
        // The square it stands in, whatever part of the square that is.
        const here = Math.abs(dx) <= step / 2 && Math.abs(dz) <= step / 2;
        if (here || away < trunk) {
          put(o, -1, Math.max(profile.barkTop[0]!, 0.2), Math.round(tree.tone * 120));
        } else if (profile.leafTop[ring]! > -Infinity) {
          if (sparse < 0.93 - 0.05 * ring) put(o, profile.leafFoot[ring]!, profile.leafTop[ring]!, 134 + Math.round(tree.tone * 120));
        } else if (profile.barkTop[ring]! > -Infinity && sparse < 0.3) {
          put(o, profile.barkTop[ring]! * 0.4, profile.barkTop[ring]!, Math.round(tree.tone * 120));
        }
      }
    }
  }
  return data;
}

export function woodMapTexture(data: Uint8Array): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, WOOD_MAP.size, WOOD_MAP.size, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
