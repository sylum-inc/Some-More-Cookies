/**
 * Being in a cloud.
 *
 * What that looks like is for looking at. This is what it may not do: be there
 * in any weather that is not a fog, or let anything be seen that it has in it.
 * The second of those is easy to forget. Distance fades a thing to the colour of
 * the air only if it is asked to, and what is made of light is always told not
 * to be, so a fishing line hung in the fog at fourteen metres with no rod and
 * nobody holding it.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENVIRONMENTS } from '@somemore/content';
import { DEFAULT_WEATHER_PROFILE, FOG_CLOSES_TO_M, Rng, WEATHER_KINDS, createWeather } from '@somemore/sim';
import { fadesInTheMist, inTheMist, seenThroughIt, settleMist } from '../src/render/mist.js';

const settle = (much: number, closesToM = FOG_CLOSES_TO_M): void =>
  settleMist({
    much,
    toward: new THREE.Color(0x40484f),
    away: new THREE.Color(0x30343a),
    sun: { x: 1, z: 0 },
    orb: new THREE.Vector3(0, 1, 0),
    orbColour: new THREE.Color(0xffffff),
    orbMuch: 0,
    nearM: closesToM * 0.22,
    farM: closesToM * 1.3,
    wind: 1,
    windWay: 0,
    dt: 1 / 60,
  });

describe('thick fog', () => {
  afterEach(() => settle(0));

  it('is what a fog is, and most of a squall of snow, and no other weather', () => {
    const much = Object.fromEntries(WEATHER_KINDS.map((kind) => [kind, inTheMist(createWeather({ ...DEFAULT_WEATHER_PROFILE, weights: { [kind]: 1 } }, new Rng(3)).fog)]));
    const { fog, 'snow-squall': squall, ...others } = much;
    expect(fog).toBe(1);
    expect(squall).toBeGreaterThan(0.7);
    for (const [kind, of] of Object.entries(others)) expect(of, kind).toBe(0);
  });

  it('has everything in it past a few metres, and nothing at all in clear air', () => {
    settle(1);
    expect(seenThroughIt(2)).toBeGreaterThan(0.95);
    expect(seenThroughIt(FOG_CLOSES_TO_M)).toBeLessThan(0.25);
    expect(seenThroughIt(FOG_CLOSES_TO_M * 1.3)).toBe(0);
    let before = 1;
    for (let m = 0; m < 25; m += 0.5) {
      expect(seenThroughIt(m)).toBeLessThanOrEqual(before);
      before = seenThroughIt(m);
    }
    settle(0);
    for (const m of [1, 10, 100, 1000]) expect(seenThroughIt(m)).toBe(1);
  });

  it('is told about by everything that is drawn with no air in front of it', () => {
    // Which is a wall of rock at a campsite that never has a fog.
    const NEVER = ['render/puppets.ts'];
    expect(ENVIRONMENTS.find(({ id }) => id === 'lantern_mesa')!.weather.weights.fog ?? 0).toBe(0);
    const src = new URL('../src/', import.meta.url);
    const without = ['render', 'scene']
      .flatMap((folder) => readdirSync(new URL(folder, src)).map((file) => `${folder}/${file}`))
      .filter((file) => /\.tsx?$/.test(file) && !NEVER.includes(file))
      .filter((file) => {
        const text = readFileSync(new URL(file, src), 'utf8');
        return /\bfog: false\b/.test(text) && !/\b(MIST|uMist\w*|inTheMist|seenThroughIt|fadesInTheMist|shadeInTheMist)\b/.test(text);
      });
    expect(without).toEqual([]);
  });

  it('adds to what a material does already, and takes nothing away from it', () => {
    const material = new THREE.LineBasicMaterial();
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'void main() { /* and mine */');
    };
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
    fadesInTheMist(material, 'one-of-mine').onBeforeCompile(shader as never, null as never);
    expect(material.customProgramCacheKey()).toBe('one-of-mine');
    expect(shader.vertexShader).toContain('/* and mine */');
    expect(shader.vertexShader).toContain('vFromEye = mvPosition.xyz;');
    expect(shader.fragmentShader).toContain('gl_FragColor.a *= 1.0 - gone;');
    expect(Object.keys(shader.uniforms)).toEqual(['uMist', 'uMistReach']);
  });
});
