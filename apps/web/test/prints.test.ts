/**
 * What is pressed into the floor is where somebody trod, and it is gone when
 * the weather has had it.
 */

import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createPs1Material } from '../src/render/ps1.js';
import { DOTS_PER_M, PRINTS, Prints, takesPrints, type Foot, type Print } from '../src/render/prints.js';

const FEET: readonly (readonly [Foot, number])[] = [
  ['boot', 0.34], ['hoof', 0.19], ['hoof', 0.07], ['paw', 0.24], ['paw', 0.055], ['hare', 0.52], ['hare', 0.12],
  ['claw', 0.035], ['claw', 0.075], ['claw', 0.17], ['pair', 0.03], ['pair', 0.06], ['hop', 0.1], ['dab', 0.025],
];

const all: Prints[] = [];
const some = (): Prints => {
  const prints = new Prints();
  all.push(prints);
  return prints;
};
afterEach(() => all.splice(0).forEach((prints) => prints.dispose()));

const boot = (x: number, z: number, more: Partial<Print> = {}): Print => ({ x, z, heading: 0, foot: 'boot', longM: 0.34, deep: 1, ...more });

interface Dot {
  readonly x: number;
  readonly z: number;
  readonly lean: readonly [number, number];
  /** How much of it is trodden down, or under nothing what was thrown up. */
  readonly down: number;
  readonly water: number;
}

/** Every dot of the floor within so many metres of there that is not level, as the shader reads them. */
function dots(prints: Prints, x: number, z: number, within = 1.2): Dot[] {
  const { data, width } = prints.texture.image as { data: Uint8Array; width: number };
  const found: Dot[] = [];
  const far = Math.ceil(within * DOTS_PER_M);
  const [ix, iz] = [Math.floor(x * DOTS_PER_M), Math.floor(z * DOTS_PER_M)];
  const wrapped = (n: number): number => ((n % width) + width) % width;
  for (let b = -far; b <= far; b++) {
    for (let a = -far; a <= far; a++) {
      const at = (wrapped(iz + b) * width + wrapped(ix + a)) * 4;
      const [lx, lz, down] = [0, 1, 2].map((c) => (data[at + c]! - 128) / 127) as [number, number, number];
      const water = 1 - data[at + 3]! / 255;
      if (lx || lz || down || water) found.push({ x: (ix + a + 0.5) / DOTS_PER_M, z: (iz + b + 0.5) / DOTS_PER_M, lean: [lx, lz], down, water });
    }
  }
  return found;
}
const trodden = (found: readonly Dot[]): Dot[] => found.filter(({ down }) => down > 0.3);
const middle = (found: readonly Dot[], of: 'x' | 'z'): number => found.reduce((sum, dot) => sum + dot[of], 0) / found.length;

describe('a print', () => {
  it.each(FEET)('of a %s %f long is where the foot was, whichever way it was going', (foot, longM) => {
    for (let way = 0; way < 16; way++) {
      const prints = some();
      prints.about(0, 0, 0);
      const [x, z] = [1.37, -2.21];
      prints.press(boot(x, z, { foot, longM, heading: (way / 16) * Math.PI * 2 }));
      const found = trodden(dots(prints, x, z));
      expect(found.length, `${foot} going ${way}`).toBeGreaterThan(1);
      // A small one is drawn as large as it takes to be seen, which is a few dots each way.
      for (const dot of found) expect(Math.hypot(dot.x - x, dot.z - z)).toBeLessThan(Math.max(longM * 0.75, 5.5 / DOTS_PER_M));
      expect(Math.hypot(middle(found, 'x') - x, middle(found, 'z') - z)).toBeLessThan(Math.max(longM * 0.25, 2 / DOTS_PER_M));
      prints.dispose();
    }
  });

  it('points the way they went: the sole in front and the heel behind', () => {
    for (let way = 0; way < 8; way++) {
      const heading = (way / 8) * Math.PI * 2;
      const prints = some();
      prints.about(0, 0, 0);
      prints.press(boot(0.5, 0.5, { heading }));
      const ahead = trodden(dots(prints, 0.5, 0.5)).map(({ x, z }) => (x - 0.5) * Math.cos(heading) + (z - 0.5) * Math.sin(heading));
      // The arch, which never touched the ground, is between them and nearer to the heel.
      const arch = -0.056;
      expect(ahead.filter((far) => far > arch).length).toBeGreaterThan(1.5 * ahead.filter((far) => far < arch).length);
      prints.dispose();
    }
  });

  it('goes down on every side of it, and what came out of it stands round the edge', () => {
    const prints = some();
    prints.about(0, 0, 0);
    prints.press(boot(0.5, 0.5));
    const found = dots(prints, 0.5, 0.5);
    for (const side of [-1, 1]) {
      expect(found.some(({ lean }) => lean[0] * side > 0.1)).toBe(true);
      expect(found.some(({ lean }) => lean[1] * side > 0.1)).toBe(true);
    }
    expect(found.some(({ down }) => down < -0.1)).toBe(true);
  });

  it('is nothing where the ground took nothing', () => {
    const prints = some();
    expect(prints.press(boot(0, 0, { deep: 0 }))).toBeNull();
    expect(prints.all()).toEqual([]);
  });
});

describe('the piece of floor that is remembered', () => {
  it('comes along, and what was left behind is still there on the way back', () => {
    const prints = some();
    prints.about(0, 0, 0);
    prints.press(boot(0.5, 0.5, { full: 1 }));
    prints.press(boot(20.5, 0.5));
    const first = dots(prints, 0.5, 0.5);
    expect(first.length).toBeGreaterThan(20);
    // That far off it is another piece of floor, which the same dots of the picture will be.
    expect(dots(prints, 20.5, 0.5)).toEqual([]);

    prints.about(16, 0, 1);
    // Sixteen metres on is the same dot, and nobody has been there. And what water there was has not come too.
    expect(dots(prints, 16.5, 0.5)).toEqual([]);
    expect(dots(prints, 20.5, 0.5).length).toBeGreaterThan(20);

    prints.about(0, 0, 2);
    expect(dots(prints, 0.5, 0.5)).toEqual(first);
  });

  it('is handed over when there is something new in it, and no oftener than it can be seen', () => {
    const prints = some();
    prints.about(0, 0, 0);
    const handed = (): number => prints.texture.version;
    const before = handed();
    prints.about(0, 0, 0.3);
    expect(handed()).toBe(before);
    prints.press(boot(0, 0));
    prints.about(0, 0, 0.35);
    prints.press(boot(1, 0));
    prints.about(0, 0, 0.4);
    expect(handed()).toBe(before + 1);
    prints.about(0, 0, 0.6);
    expect(handed()).toBe(before + 2);
  });

  it('is trampled where too many have been, and the oldest are what goes', () => {
    const prints = some();
    const first = boot(0.5, 0.5);
    prints.press(first);
    for (let i = 0; i < 60; i++) prints.press(boot(0.4 + (i % 7) * 0.03, 0.4 + (i % 5) * 0.05, { heading: i }));
    const left = prints.all();
    expect(left.length).toBeLessThanOrEqual(26);
    expect(left.map(({ heading }) => heading)).toContain(59);
    expect(left.map(({ heading }) => heading)).not.toContain(0);
  });
});

describe('the weather', () => {
  it('softens what there is, and then it is gone, and what comes after is as good as new', () => {
    const prints = some();
    prints.about(0, 0, 0);
    const old = prints.press(boot(0.5, 0.5))!;
    const deepest = (): number => Math.max(0, ...dots(prints, 0.5, 0.5).map(({ down }) => down));
    const whole = deepest();
    prints.weather(0.5);
    prints.about(0, 0, 1);
    expect(prints.still(old)).toBeCloseTo(0.5);
    expect(deepest()).toBeCloseTo(whole / 2, 1);
    const late = prints.press(boot(3.5, 0.5))!;
    prints.weather(0.5);
    prints.about(0, 0, 2);
    expect(prints.still(old)).toBe(0);
    expect(dots(prints, 0.5, 0.5)).toEqual([]);
    expect(prints.still(late)).toBeCloseTo(0.5);
    expect(prints.all()).toHaveLength(1);
  });
});

describe('water', () => {
  it('stands in the bottom of one, and not on the edge of it', () => {
    const prints = some();
    prints.about(0, 0, 0);
    prints.press(boot(0.5, 0.5, { full: 1 }));
    const found = dots(prints, 0.5, 0.5);
    for (const { down, water } of found) expect(water).toBeCloseTo(Math.max(0, down), 1);
    expect(Math.max(...found.map(({ water }) => water))).toBeGreaterThan(0.9);
    prints.press(boot(4.5, 0.5));
    expect(dots(prints, 4.5, 0.5).every(({ water }) => water === 0)).toBe(true);
  });
});

describe('a floor', () => {
  const shaderOf = (material: THREE.MeshStandardMaterial): { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string } => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    material.onBeforeCompile(shader as never, null as never);
    return shader;
  };

  it('is taught to have been walked on, and is another kind of floor for it', () => {
    const material = createPs1Material({});
    const untrodden = material.customProgramCacheKey();
    takesPrints(material, 'vGroundAt');
    expect(material.customProgramCacheKey()).not.toBe(untrodden);
    const { uniforms, fragmentShader } = shaderOf(material);
    for (const [name, uniform] of Object.entries(PRINTS)) {
      // The same one for every floor, so that whoever moves it moves it for all of them.
      expect(uniforms[name]).toBe(uniform);
      expect(fragmentShader).toMatch(new RegExp(`uniform \\w+ ${name};`));
    }
    expect(fragmentShader.split('{').length).toBe(fragmentShader.split('}').length);
    expect(fragmentShader.match(/float standing/g)).toHaveLength(1);
  });

  it('says so if there is nowhere to put them', () => {
    const material = new THREE.MeshStandardMaterial();
    takesPrints(material, 'vGroundAt');
    expect(() => shaderOf(material)).toThrow(/nowhere/);
  });
});
