/**
 * The undergrowth's paint and the undergrowth's shapes.
 *
 * There were six shapes for twenty-four kinds. What is pinned here is what
 * goes wrong quietly when there are twenty-four: a cell with nothing in it is
 * an invisible plant, a cell with everything in it is a card standing in a
 * field, and a corner that reaches into the next kind's row grows a strip of
 * foxglove up the side of the heather.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS, getEnvironment } from '@somemore/content';
import { BRUSH_SPEC, BRUSH_VARIANTS, KIT_BRUSH, createBrushGeometries } from '../src/render/brush.js';
import { BRUSH_KINDS, brushRect, isOwnColour, paintBrushAtlas, type BrushKind } from '../src/render/brushAtlas.js';
import { ATLAS_SIZE } from '../src/render/floraAtlas.js';
import { KIT_SPECIES } from '../src/render/floraSpecies.js';
import { isPlantedAsWood } from '../src/scene/wood.js';

/** The kinds that share a tile, campsite by campsite. */
const TILES = ENVIRONMENTS.map(
  (e) => [e.id, getEnvironment(e.id)!.scene.vegetation.filter((k) => !isPlantedAsWood(k.kitId)).map((k) => KIT_BRUSH[k.kitId]!)] as [string, BrushKind[]],
);

describe('the tile the undergrowth is painted with', () => {
  it('has a kind for every plant in the catalogue, once', () => {
    const kits = new Set(ENVIRONMENTS.flatMap((e) => getEnvironment(e.id)!.scene.vegetation.map((k) => k.kitId)));
    for (const kit of kits) expect(Number(kit in KIT_BRUSH) + Number(kit in KIT_SPECIES || isPlantedAsWood(kit)), kit).toBe(1);
    // And none that is painted for nobody.
    expect(new Set([...kits].flatMap((kit) => KIT_BRUSH[kit] ?? []))).toEqual(new Set(BRUSH_KINDS));
  });

  it.each(TILES)('%s fits on one, with every cell a plant with holes in it', (id, kinds) => {
    expect(kinds.length, `${id} has more kinds than the tile has rows`).toBeLessThanOrEqual(4);
    const { data, leafMean } = paintBrushAtlas(kinds, 11);
    kinds.forEach((kind, row) => {
      for (let column = 0; column < 4; column++) {
        const rect = brushRect(row, column);
        let painted = 0;
        let total = 0;
        for (let y = Math.round(rect.v0 * ATLAS_SIZE); y < Math.round(rect.v1 * ATLAS_SIZE); y++) {
          for (let x = Math.round(rect.u0 * ATLAS_SIZE); x < Math.round(rect.u1 * ATLAS_SIZE); x++) {
            total++;
            if ((data[(y * ATLAS_SIZE + x) * 4 + 3] as number) > 0) painted++;
          }
        }
        const share = painted / total;
        expect(share, `${kind} ${column} is ${(share * 100).toFixed(0)}% painted`).toBeGreaterThan(0.08);
        expect(share, `${kind} ${column} is ${(share * 100).toFixed(0)}% painted`).toBeLessThan(0.75);
      }
    });
    // The material divides by this. Where nothing on the tile takes the
    // campsite's green there is nothing to divide, and it is one.
    const green = kinds.some((kind) => [0, 1, 2, 3].some((column) => !isOwnColour(kind, column)));
    if (green) expect(leafMean).toBeGreaterThan(0.25);
    else expect(leafMean).toBe(1);
    expect(leafMean).toBeLessThanOrEqual(1);
  });

  it('is the same tile for the same seed and a different one for another', () => {
    const tile = (seed: number): Buffer => Buffer.from(paintBrushAtlas(['heather', 'bracken'], seed).data);
    expect(tile(5).equals(tile(5))).toBe(true);
    expect(tile(5).equals(tile(6))).toBe(false);
  });
});

describe('the shapes', () => {
  it.each(BRUSH_KINDS.map((kind) => [kind]))('%s: stands on the ground, as tall as it says, out of its own row', (kind) => {
    for (const row of [0, 3]) {
      const shapes = createBrushGeometries(kind, row, 9);
      expect(shapes).toHaveLength(BRUSH_VARIANTS);
      for (const shape of shapes) {
        const position = shape.getAttribute('position');
        for (const name of ['normal', 'uv', 'color', 'aFlora']) expect(shape.getAttribute(name)?.count, name).toBe(position.count);
        // Four hundred of these can be in view at once.
        expect(shape.index!.count / 3).toBeLessThanOrEqual(48);

        const box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute);
        expect(box.min.y, 'hangs in the air').toBeLessThan(0.05);
        expect(box.min.y, 'is buried').toBeGreaterThan(-BRUSH_SPEC[kind].nominalM * 0.6 - 0.05);
        expect(box.max.y / BRUSH_SPEC[kind].nominalM, 'is not the height it is planted at').toBeGreaterThan(kind === 'duckweed' ? -1 : 0.55);
        expect(box.max.y / BRUSH_SPEC[kind].nominalM, 'is not the height it is planted at').toBeLessThan(2);
        for (let i = 0; i < position.count; i++) expect(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))).toBe(true);

        const uv = shape.getAttribute('uv');
        const low = brushRect(row, 0);
        const high = brushRect(row, 3);
        for (let i = 0; i < uv.count; i++) {
          expect(uv.getX(i)).toBeGreaterThanOrEqual(low.u0 - 1e-6);
          expect(uv.getX(i)).toBeLessThanOrEqual(high.u1 + 1e-6);
          expect(uv.getY(i)).toBeGreaterThanOrEqual(low.v0 - 1e-6);
          expect(uv.getY(i)).toBeLessThanOrEqual(low.v1 + 1e-6);
        }
        shape.dispose();
      }
    }
  });

  it('takes the campsite’s green only where it was left grey to take it', () => {
    for (const kind of BRUSH_KINDS) {
      for (const shape of createBrushGeometries(kind, 1, 3)) {
        const uv = shape.getAttribute('uv');
        const flora = shape.getAttribute('aFlora');
        const index = shape.index!;
        for (let i = 0; i < index.count; i += 3) {
          const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
          // The middle of the triangle, which is safely inside one cell.
          const column = Math.floor((corners.reduce((sum, v) => sum + uv.getX(v), 0) / 3) * 4);
          for (const v of corners) expect(flora.getX(v), `${kind} cell ${column}`).toBe(isOwnColour(kind, column) ? 0 : 1);
        }
        shape.dispose();
      }
    }
  });
});
