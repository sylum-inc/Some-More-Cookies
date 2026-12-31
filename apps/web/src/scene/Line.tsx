/**
 * The line at Copperline Halt, out past the campsite: the ground on either side
 * of it, for as far as somebody can walk along it, and the light on the rails.
 *
 * What it is made of is in `render/line.ts`, and is drawn with the landmarks.
 */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { offLine, type TorchState } from '@somemore/sim';
import { createGroundStrip, drawnTerrainHeight, type TerrainGrid } from '../render/geometry.js';
import { BALLAST, LINE_M, OUT_THERE, overBed } from '../render/line.js';
import { paintOutskirts } from '../render/outskirts.js';
import { releasePs1Material, setWarp, type RenderSettings } from '../render/ps1.js';
import { createRailLight } from '../render/railLight.js';
import type { Country } from '../render/skyline.js';
import { DUG, LINE, bedAt, inGrid, levelOf, outAlong, railTop, type Ground } from './line.js';

/** Where the strip of ground begins, under the campsite's own, and where it stops: as far past the end of the line as anybody at it can see. */
const STRIP = { from: 36, every: 6, to: LINE_M + 24, stops: [LINE_M + 60, LINE_M + 135] } as const;
/** Where it goes from lying the way it always has to being as level as the country round a railway. */
const LEVELS = { from: 60, to: 122 } as const;
const ASIDES = [130, 62, 32, 17, 9, 4.6, 2.5];
/** Pieces of a rail that are one straight line to look at, metres. */
const PIECE_M = 6;

const ease = THREE.MathUtils.smoothstep;

/** How high the ground is beside the line, out past the campsite's own. */
export function groundBeside(level: Ground, along: number, aside: number): number {
  const { x, z } = offLine(LINE, along, aside);
  const own = level(x, z);
  const lies = THREE.MathUtils.lerp(own, OUT_THERE.groundM + own * 0.3, ease(Math.abs(along), LEVELS.from, LEVELS.to));
  return Math.abs(aside) < DUG.wideM ? Math.min(lies, bedAt(level, along) - DUG.underM - 0.06) : lies;
}

/** And how high what somebody sees there is, over the ballast or beside it, for whatever grows on it. */
export function topBeside(grid: TerrainGrid, along: number, aside: number): number {
  const level = levelOf(grid);
  if (Math.abs(aside) < BALLAST.footM) return bedAt(level, along) + overBed(aside);
  const { x, z } = offLine(LINE, along, aside);
  return inGrid(grid, x, z) ? drawnTerrainHeight(x, z, grid) : groundBeside(level, along, aside);
}

/** The two strips of it: out, and back the other way. */
export function layGroundBeside(grid: TerrainGrid, surface: Country['surface'] | undefined): THREE.BufferGeometry[] {
  const level = levelOf(grid);
  const alongs: number[] = [];
  for (let along: number = STRIP.from; along < STRIP.to; along += STRIP.every) alongs.push(along);
  alongs.push(STRIP.to, ...STRIP.stops);
  const asides = [...ASIDES.map((aside) => -aside), 0, ...[...ASIDES].reverse()];
  return ([1, -1] as const).map((way) => {
    const strip = createGroundStrip(alongs.map((along) => along * way), asides, grid.size, grid.seed, (along, aside) => {
      const { x, z } = offLine(LINE, along, aside);
      // It goes in under the campsite's own, for as far as that goes.
      return [x, groundBeside(level, along, aside) - (inGrid(grid, x, z) ? 0.35 : 0), z];
    });
    paintOutskirts(strip, surface, () => false);
    return strip;
  });
}

/** Both rails, from one end to the other, as lines. */
export function railLines(level: Ground): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  for (const side of [-1, 1]) {
    const at = (along: number): THREE.Vector3 => {
      const { x, z } = offLine(LINE, along, (side * LINE.gaugeM) / 2);
      return new THREE.Vector3(x, railTop(level, along) + 0.004, z);
    };
    for (let along = -LINE_M; along < LINE_M; along += PIECE_M) points.push(at(along), at(Math.min(LINE_M, along + PIECE_M)));
  }
  return new THREE.BufferGeometry().setFromPoints(points);
}

/** What the torch gives to steel, against what it gives to everything. */
const BEAM = 0.62;
const FIRE = new THREE.Color(0xff8636);
const BULB = new THREE.Color(0xffd9a0);
const WAY = new THREE.Vector3();

export function TheLine({ grid, surface, material, settings, weathered, fire, torch }: {
  /** The campsite's own ground, for the tile on this to go on from. */
  readonly grid: TerrainGrid;
  readonly surface: Country['surface'] | undefined;
  /** The campsite's ground. */
  readonly material: THREE.Material;
  readonly settings: RenderSettings;
  readonly weathered: { readonly wet: number };
  readonly fire?: () => { readonly bright: number; readonly highM: number };
  readonly torch?: TorchState | undefined;
}): React.ReactElement {
  const strips = useMemo(() => layGroundBeside(grid, surface), [grid, surface]);
  useEffect(() => () => strips.forEach((strip) => strip.dispose()), [strips]);
  const rails = useMemo(() => railLines(levelOf(grid)), [grid]);
  useEffect(() => () => rails.dispose(), [rails]);
  const lit = useMemo(() => createRailLight(settings, LINE.bearing), [settings]);
  useEffect(
    () => () => {
      releasePs1Material(lit.material);
      lit.material.dispose();
    },
    [lit],
  );
  const camera = useThree((three) => three.camera);

  useFrame(() => {
    const { light } = lit;
    // The squares of it are bigger, out there.
    setWarp(material, settings, 1 - ease(outAlong(camera.position.x, camera.position.z), 26, 42));
    const flames = fire?.();
    light.uFireAt.value.y = 0.25 + (flames?.highM ?? 0) * 0.5;
    light.uFireGives.value.copy(FIRE).multiplyScalar((flames?.bright ?? 0) * 1.5);
    light.uWet.value = weathered.wet;
    const on = torch !== undefined && torch.held && torch.on && !torch.ultraviolet;
    light.uTorchGives.value.copy(BULB).multiplyScalar(on ? BEAM * (0.7 + torch.focus) * settings.fireBrightness : 0);
    if (!on) return;
    light.uTorchAt.value.copy(camera.position);
    light.uTorchWay.value.copy(WAY.set(Math.cos(torch.yaw) * Math.cos(torch.pitch), Math.sin(torch.pitch), Math.sin(torch.yaw) * Math.cos(torch.pitch)));
    light.uTorchCone.value.set(Math.cos(torch.beamAngle * 1.05), Math.cos(torch.beamAngle * 0.4));
  });

  return (
    <>
      {strips.map((strip, i) => (
        <mesh key={i} name={`ground-line-${i === 0 ? 'out' : 'back'}`} geometry={strip} material={material} receiveShadow />
      ))}
      <lineSegments name="rail-light" geometry={rails} material={lit.material} frustumCulled={false} />
    </>
  );
}
