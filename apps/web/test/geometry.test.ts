/**
 * The shapes of the campsite that are not alive: ground, boxes, litter, and
 * the merge they all go through. The trees have their own file, `flora.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createBoxGeometry,
  createGroundCoverGeometry,
  createLitterGeometry,
  createRockGeometry,
  createTerrainGeometry,
  drawnTerrainHeight,
  mergeGeometries,
} from '../src/render/geometry.js';

const triangles = (g: THREE.BufferGeometry): number =>
  (g.getAttribute('position') as THREE.BufferAttribute).count / 3;

describe('merging', () => {
  it('carries vertex colour through, which it used to drop', () => {
    // Silently: a tinted part merged into an assembly came out flat with no
    // error anywhere.
    const a = createRockGeometry(1);
    const b = createRockGeometry(2);
    const merged = mergeGeometries([a, b]);
    expect(triangles(merged)).toBe(triangles(a) + triangles(b));
    const colors = merged.getAttribute('color') as THREE.BufferAttribute | undefined;
    expect(colors).toBeDefined();
    expect(colors!.count).toBe(
      (a.getAttribute('position') as THREE.BufferAttribute).count +
        (b.getAttribute('position') as THREE.BufferAttribute).count,
    );
    const source = a.getAttribute('color') as THREE.BufferAttribute;
    expect(colors!.getX(7)).toBeCloseTo(source.getX(7), 6);
  });

  it('gives an untinted part white, so mixing does not repaint it', () => {
    const plain = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    const merged = mergeGeometries([plain, createRockGeometry(1)]);
    const colors = merged.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < (plain.getAttribute('position') as THREE.BufferAttribute).count; i++) {
      expect(colors.getX(i)).toBe(1);
      expect(colors.getY(i)).toBe(1);
      expect(colors.getZ(i)).toBe(1);
    }
  });

  it('adds no colour attribute when nothing in the batch has one', () => {
    const merged = mergeGeometries([
      new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
      new THREE.BoxGeometry(2, 1, 1).toNonIndexed(),
    ]);
    expect(merged.getAttribute('color')).toBeUndefined();
  });
});

/**
 * The clearing floor.
 *
 * Every assertion here exists because the thing it checks was wrong once and
 * would not have shown up as an error. The dominant failure in this project is
 * a render feature that is silently discarded, and ground is the surface where
 * that is hardest to see: half of every frame is ground, and a mat that is
 * culled, a tint that is never attached and a texture magnified past the point
 * of being a texture all look identical to a flat brown field.
 */
describe('the ground', () => {
  /** Every triangle's face normal. */
  function faceNormals(geometry: THREE.BufferGeometry): THREE.Vector3[] {
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const out: THREE.Vector3[] = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(position, index ? index.getX(i) : i);
      b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1);
      c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2);
      out.push(b.clone().sub(a).cross(c.clone().sub(a)).normalize());
    }
    return out;
  }

  const flat = (): number => 0;

  it('carries the tint the ground material asks for', () => {
    /*
     * `groundTint` was written for the terrain, applied only to rocks, and the
     * ground material was built with `vertexColors: true` against a geometry
     * that had no colour attribute at all — for three art reviews. That is not
     * a neutral mistake either: `MeshStandardMaterial` has no
     * `defaultAttributeValues`, so a missing `color` leaves the shader reading
     * the generic vertex attribute, whose specified default is black.
     */
    const terrain = createTerrainGeometry(46, 26, 7, 0.7);
    const colors = terrain.getAttribute('color') as THREE.BufferAttribute | undefined;
    expect(colors, 'the terrain must carry a colour attribute').toBeDefined();
    const position = terrain.getAttribute('position') as THREE.BufferAttribute;
    expect(colors?.count).toBe(position.count);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < (colors?.count ?? 0); i++) {
      const v = colors?.getY(i) ?? 1;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    // Centred on 1, so the manifest's own ground colour is still the ground
    // colour, and wide enough that the variation survives the dither.
    expect(min).toBeGreaterThan(0.6);
    expect(max).toBeLessThan(1.6);
    expect(max - min).toBeGreaterThan(0.2);
  });

  it('draws the mat face up, or does not draw it at all', () => {
    /*
     * The one that cost the most to find. Wound outward-then-round, these
     * triangles face *down*, and every material in this scene is `FrontSide` —
     * so the whole clearing floor was culled and the picture was identical to
     * the picture without it. Caught by rendering the scene offline and
     * noticing that the campfire lit the ground showing through the fire pit's
     * hole and nothing around it.
     */
    const cover = createGroundCoverGeometry({ seed: 3, height: flat });
    for (const piece of [cover.worn, cover.duff]) {
      for (const normal of faceNormals(piece)) expect(normal.y).toBeGreaterThan(0.5);
    }
    for (const kind of ['pebble', 'sprig'] as const) {
      for (const normal of faceNormals(createLitterGeometry(kind, 11))) {
        expect(normal.y).toBeGreaterThan(0.1);
      }
    }
  });

  it('leaves the fire pit alone', () => {
    // The ash bed is a disc of radius 0.42 five millimetres off the ground and
    // the ring stones stand at 0.4. A mat over the top of those buries the one
    // object the whole game is pointed at.
    const cover = createGroundCoverGeometry({ seed: 3, height: flat });
    const position = cover.worn.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      expect(Math.hypot(position.getX(i), position.getZ(i))).toBeGreaterThan(0.5);
    }
  });

  it('gives the worn ring a ragged edge rather than a circle', () => {
    // A circle reads as a decal, which is the failure every other fix in this
    // area has been correcting.
    const cover = createGroundCoverGeometry({ seed: 3, height: flat });
    const position = cover.duff.getAttribute('position') as THREE.BufferAttribute;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < position.count; i++) {
      const r = Math.hypot(position.getX(i), position.getZ(i));
      // The inner rim only: the outer one is a circle on purpose.
      if (r > 5) continue;
      if (r < min) min = r;
      if (r > max) max = r;
    }
    expect(max - min).toBeGreaterThan(0.6);
  });

  it('meets the terrain the renderer draws, not the one the player walks', () => {
    /*
     * The drawn ground is flat triangles through samples of `terrainHeight`,
     * and departs from it by up to nine centimetres between vertices, in both
     * directions. A mat laid at the analytic height and lifted a centimetre
     * and a half is swallowed across a good fraction of its area, in patches.
     */
    const grid = { size: 46, segments: 26, seed: 7, amplitude: 0.7 };
    const cover = createGroundCoverGeometry({
      seed: 7,
      height: (x: number, z: number) => drawnTerrainHeight(x, z, grid),
    });
    const position = cover.duff.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const above = position.getY(i) - drawnTerrainHeight(position.getX(i), position.getZ(i), grid);
      expect(above).toBeGreaterThan(0);
      expect(above).toBeLessThan(0.05);
    }
  });

  it('stays inside its share of the budget', () => {
    /*
     * Two draw calls and about five hundred triangles for the eight metres
     * that are half of every frame, against ARCHITECTURE §10's 120 and 75k.
     *
     * Raised from 480 on purpose, for one more ring on the worn piece. The
     * scorch is a disc a metre and a half wide measured from the ring stones,
     * and the mesh it is painted on had one vertex inside that whole width,
     * so however deeply it was authored it had nowhere to resolve — measured
     * on the shipped build, the burnt ground came out brighter than the
     * untrodden floor. Forty triangles at the coarsest tier against a
     * measured scene peak of 60,520 is the cheapest fix available to any
     * complaint on the panel's list.
     *
     * And to 580 for the ring where the litter gives way to the trodden
     * ground, which both pieces have, so that it can give way a scrap at a
     * time and not along a line three metres long.
     */
    for (const spokes of [14, 20, 26]) {
      const cover = createGroundCoverGeometry({ seed: 1, spokes, height: flat });
      expect(cover.triangles).toBeLessThanOrEqual(580);
      expect(triangles(cover.worn) + triangles(cover.duff)).toBe(cover.triangles);
    }
    expect(triangles(createLitterGeometry('pebble', 1))).toBeLessThanOrEqual(8);
    expect(triangles(createLitterGeometry('sprig', 1))).toBeLessThanOrEqual(4);
  });

  it('draws the litter as finely as the ground it lies on', () => {
    /*
     * These count in tiles. `Campsite` used to divide them by the tile a
     * second time, and the litter was drawn at half the sharpness of the
     * terrain, with a hard line round it. `e2e/ground.spec.ts` measures what
     * is really drawn.
     */
    const { duff, worn } = createGroundCoverGeometry({ seed: 3, height: flat });
    for (const [piece, metres] of [[duff, 2], [worn, 0.85]] as const) {
      const [at, uv] = [piece.getAttribute('position'), piece.getAttribute('uv')];
      const long = Math.hypot(at.getX(0) - at.getX(1), at.getZ(0) - at.getZ(1));
      expect(Math.hypot(uv.getX(0) - uv.getX(1), uv.getY(0) - uv.getY(1)) / long).toBeCloseTo(1 / metres, 4);
    }
  });

  it('has no line round the litter, inside or out', () => {
    const { duff, worn } = createGroundCoverGeometry({ seed: 3, height: flat });
    const rounds = (piece: THREE.BufferGeometry) => {
      const [at, litter] = [piece.getAttribute('position'), piece.getAttribute('aLitter')];
      return Array.from({ length: at.count }, (_, i) => ({ key: `${at.getX(i).toFixed(4)},${at.getY(i).toFixed(4)},${at.getZ(i).toFixed(4)}`, r: Math.hypot(at.getX(i), at.getZ(i)), thick: litter.getX(i) }));
    };
    const [over, under] = [rounds(duff), rounds(worn)];
    // It thins to nothing at the outside of it.
    const outside = Math.max(...over.map(({ r }) => r));
    for (const { r, thick } of over) if (r > outside - 1e-3) expect(thick).toBe(0);
    // And where it comes in over the trodden ground they are the same corners
    // with the same thickness, so that every scrap is one of them or the other.
    const shared = new Map(over.map(({ key, thick }) => [key, thick]));
    const lapped = under.filter(({ key }) => shared.has(key));
    expect(lapped.length).toBeGreaterThan(100);
    for (const { key, thick } of lapped) expect(thick).toBe(shared.get(key));
    expect(new Set(lapped.map(({ thick }) => thick))).toEqual(new Set([0, 1]));
    for (const { key, thick } of under) if (!shared.has(key)) expect(thick).toBe(0);
  });

  it('is the same ground twice for the same seed', () => {
    const a = createGroundCoverGeometry({ seed: 90210, height: flat });
    const b = createGroundCoverGeometry({ seed: 90210, height: flat });
    expect(Array.from((a.worn.getAttribute('position') as THREE.BufferAttribute).array)).toEqual(
      Array.from((b.worn.getAttribute('position') as THREE.BufferAttribute).array),
    );
  });
});

/**
 * `BoxGeometry` lays 0..1 UVs across every face whatever size the face is, so
 * a metre-wide bear box magnified a 64-pixel tile to a centimetre and a half a
 * texel. An art review picked exactly one object out of a dusk frame and
 * called it "a plain grey rectangle... an untextured box".
 */
describe('a box that is a surface', () => {
  function uvExtent(geometry: THREE.BufferGeometry): number {
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    let max = 0;
    for (let i = 0; i < uv.count; i++) max = Math.max(max, uv.getX(i), uv.getY(i));
    return max;
  }

  it('tiles by the metre rather than by the face', () => {
    expect(uvExtent(createBoxGeometry(0.1, 0.1, 0.1, { tile: 0.4 }))).toBeCloseTo(0.25, 5);
    expect(uvExtent(createBoxGeometry(1.6, 1.6, 1.6, { tile: 0.4 }))).toBeCloseTo(4, 5);
  });

  it('weathers: lit on top, dark underneath, dirtier at the foot', () => {
    const geometry = createBoxGeometry(1, 1, 1, { seed: 5 });
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
    const color = geometry.getAttribute('color') as THREE.BufferAttribute;
    let top = 0;
    let bottom = 0;
    let sideLow = 0;
    let sideHigh = 0;
    for (let i = 0; i < position.count; i++) {
      const value = color.getY(i);
      if (normal.getY(i) > 0.5) top = Math.max(top, value);
      else if (normal.getY(i) < -0.5) bottom = Math.max(bottom, value);
      else if (position.getY(i) < 0) sideLow = Math.max(sideLow, value);
      else sideHigh = Math.max(sideHigh, value);
    }
    expect(top).toBeGreaterThan(sideHigh);
    expect(sideHigh).toBeGreaterThan(sideLow);
    expect(sideLow).toBeGreaterThan(bottom);
  });
});
