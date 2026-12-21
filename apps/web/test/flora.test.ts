/**
 * The trees' paint and the trees' shapes.
 *
 * The catalogue describes fifteen kinds of tree and the renderer used to draw
 * one cone for all of them, so what is worth pinning is that a kind is still
 * the kind it was written as: as tall as it says, hollow where it says, and
 * cheap enough that a wood of them fits.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { getEnvironment } from '@somemore/content';
import {
  ATLAS_SIZE,
  BARK_WIDTH,
  CELL_SIZE,
  FLORA_CELLS,
  cellRect,
  floraMips,
  paintFloraAtlas,
  toLinear,
  type BarkKind,
  type LeafKind,
} from '../src/render/floraAtlas.js';
import { createSpeciesGeometries } from '../src/render/flora.js';
import { KIT_SPECIES, SPECIES, SPECIES_SPEC } from '../src/render/floraSpecies.js';

const PAIRS: [BarkKind, LeafKind][] = [
  ...new Map(SPECIES.map((s) => [`${SPECIES_SPEC[s].bark}/${SPECIES_SPEC[s].leaf}`, [SPECIES_SPEC[s].bark, SPECIES_SPEC[s].leaf]] as [string, [BarkKind, LeafKind]])).values(),
];

const alphaAt = (data: Uint8Array, x: number, y: number, size = ATLAS_SIZE): number => data[(y * size + x) * 4 + 3] as number;
const lumaAt = (data: Uint8Array, x: number, y: number, size = ATLAS_SIZE): number => {
  const i = (y * size + x) * 4;
  return 0.2126 * toLinear(data[i] as number) + 0.7152 * toLinear(data[i + 1] as number) + 0.0722 * toLinear(data[i + 2] as number);
};

describe('the tile a tree is painted with', () => {
  it('is the same tile for the same seed and a different one for another', () => {
    const a = paintFloraAtlas('birch', 'leaf', 7);
    const b = paintFloraAtlas('birch', 'leaf', 7);
    const c = paintFloraAtlas('birch', 'leaf', 8);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    expect(Buffer.from(a.data).equals(Buffer.from(c.data))).toBe(false);
  });

  it.each(PAIRS)('%s and %s: solid bark, and foliage with holes in it', (bark, leaf) => {
    const { data, leafMean } = paintFloraAtlas(bark, leaf, 11);
    for (let y = 0; y < ATLAS_SIZE; y++) for (let x = 0; x < BARK_WIDTH; x++) expect(alphaAt(data, x, y)).toBe(255);
    for (const cell of FLORA_CELLS) {
      const rect = cellRect(cell);
      const x0 = Math.round(rect.u0 * ATLAS_SIZE);
      const y0 = Math.round(rect.v0 * ATLAS_SIZE);
      let painted = 0;
      for (let y = 0; y < CELL_SIZE; y++) for (let x = 0; x < CELL_SIZE; x++) if (alphaAt(data, x0 + x, y0 + y) > 0) painted++;
      const share = painted / CELL_SIZE ** 2;
      // Nothing painted is an invisible bough; everything painted is a card.
      expect(share, `${cell} is ${(share * 100).toFixed(0)}% painted`).toBeGreaterThan(0.07);
      expect(share, `${cell} is ${(share * 100).toFixed(0)}% painted`).toBeLessThan(0.9);
    }
    // The material divides by this, so a near-black tile would blow the leaves out.
    expect(leafMean).toBeGreaterThan(0.25);
    expect(leafMean).toBeLessThan(0.85);
  });

  it('runs up a trunk with no seam where it repeats', () => {
    for (const [bark, leaf] of PAIRS) {
      const { data } = paintFloraAtlas(bark, leaf, 5);
      const step = (y0: number, y1: number): number => {
        let total = 0;
        for (let x = 0; x < BARK_WIDTH; x++) total += Math.abs(lumaAt(data, x, y0) - lumaAt(data, x, y1));
        return total / BARK_WIDTH;
      };
      const inside = Array.from({ length: ATLAS_SIZE - 1 }, (_, y) => step(y, y + 1)).sort((a, b) => a - b);
      expect(step(ATLAS_SIZE - 1, 0), `${bark} has a ring round it`).toBeLessThanOrEqual((inside[inside.length - 1] as number) * 1.05);
    }
  });

  it('keeps a crown its own weight as it gets further away', () => {
    // Averaged down like an ordinary texture, the cut-out fails the alpha test
    // more at every level and a distant wood evaporates.
    const { data } = paintFloraAtlas('flaky', 'spray', 3);
    const levels = floraMips(data);
    const coverage = (level: { data: Uint8Array; width: number }): number => {
      let solid = 0;
      let total = 0;
      for (let y = 0; y < level.width; y++) {
        for (let x = level.width / 2; x < level.width; x++) {
          total++;
          if (alphaAt(level.data, x, y, level.width) >= 128) solid++;
        }
      }
      return solid / total;
    };
    const base = coverage(levels[0]!);
    for (const level of levels.slice(1, 4)) expect(coverage(level)).toBeGreaterThan(base * 0.9);
    expect(levels[levels.length - 1]!.width).toBe(1);
  });
});

describe('the shape of each kind of tree', () => {
  const bounds = (geometry: THREE.BufferGeometry): THREE.Box3 => {
    geometry.computeBoundingBox();
    return geometry.boundingBox as THREE.Box3;
  };

  it.each(SPECIES.map((s) => [s] as const))('%s is built to its own height, on the ground, and cheaply', (species) => {
    const spec = SPECIES_SPEC[species];
    const shapes = createSpeciesGeometries(species, 42);
    expect(shapes).toHaveLength(spec.variants);
    for (const geometry of shapes) {
      const { min, max } = bounds(geometry);
      expect(min.y, 'it hangs in the air').toBeLessThanOrEqual(0.05);
      if (species !== 'nurse_log') {
        expect(max.y / spec.nominalM, `${max.y.toFixed(1)} m against ${spec.nominalM}`).toBeGreaterThan(0.72);
        expect(max.y / spec.nominalM, `${max.y.toFixed(1)} m against ${spec.nominalM}`).toBeLessThan(1.18);
      }
      const count = (geometry.getAttribute('position') as THREE.BufferAttribute).count;
      for (const name of ['normal', 'uv', 'color', 'aFlora']) {
        expect((geometry.getAttribute(name) as THREE.BufferAttribute).count, name).toBe(count);
      }
      const index = geometry.index as THREE.BufferAttribute;
      for (let i = 0; i < index.count; i++) expect(index.getX(i)).toBeLessThan(count);
      // Fifteen cedars, or a hundred and sixty pines, in a third of the budget.
      expect(index.count / 3).toBeLessThanOrEqual(species === 'cottonwood' ? 420 : 320);
    }
  });

  it('is the same tree for the same seed', () => {
    const a = createSpeciesGeometries('hemlock', 9)[1]!;
    const b = createSpeciesGeometries('hemlock', 9)[1]!;
    const c = createSpeciesGeometries('hemlock', 10)[1]!;
    const flat = (g: THREE.BufferGeometry): string => Array.from(g.getAttribute('position').array).join();
    expect(flat(a)).toBe(flat(b));
    expect(flat(a)).not.toBe(flat(c));
  });

  it('is lodgepole that is bare for the first four metres', () => {
    // "Straight, branchless for the first four metres. Reads as columns."
    for (const geometry of createSpeciesGeometries('lodgepole', 21).slice(0, 3)) {
      const position = geometry.getAttribute('position') as THREE.BufferAttribute;
      const flora = geometry.getAttribute('aFlora') as THREE.BufferAttribute;
      for (let i = 0; i < position.count; i++) if (flora.getX(i) > 0.5) expect(position.getY(i)).toBeGreaterThan(4);
    }
  });

  it('is a cedar whose hollow faces the way it is turned, and shows', () => {
    // Whoever plants it aims local +X at the fire. Soot is the darkest thing
    // on the trunk, so it is found by its colour.
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const geometry = createSpeciesGeometries('redcedar', seed)[1]!;
      const position = geometry.getAttribute('position') as THREE.BufferAttribute;
      const colour = geometry.getAttribute('color') as THREE.BufferAttribute;
      const soot: THREE.Vector3[] = [];
      for (let i = 0; i < position.count; i++) if (colour.getY(i) < 0.06) soot.push(new THREE.Vector3().fromBufferAttribute(position, i));
      expect(soot).toHaveLength(5);
      // In front of the bark at its own height, seen from the fire.
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const middle = soot.reduce((sum, p) => sum.add(p), new THREE.Vector3()).multiplyScalar(1 / soot.length);
      expect(middle.x).toBeGreaterThan(Math.abs(middle.z) * 8);
      const ray = new THREE.Raycaster(new THREE.Vector3(12, 1.2, 0), new THREE.Vector3(-1, 0, 0));
      const hit = ray.intersectObject(mesh)[0]!;
      expect(colour.getY(hit.face!.a), 'the hollow is behind the bark').toBeLessThan(0.06);
    }
  });
});

describe('the catalogue against the shapes', () => {
  it('knows every kit the trees claim to be', () => {
    const known = new Set(
      ['pine_hollow', 'cedar_switchback', 'loonwater_narrows', 'cicada_bottoms', 'copperline_halt', 'sweetgrass_coulee', 'longlight_shore', 'ashfall_barrens', 'lantern_mesa']
        .flatMap((id) => getEnvironment(id)?.scene.vegetation ?? [])
        .map((kit) => kit.kitId),
    );
    for (const kitId of Object.keys(KIT_SPECIES)) expect(known, `${kitId} is in no manifest`).toContain(kitId);
  });
});
