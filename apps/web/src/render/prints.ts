/**
 * Footprints, pressed into the floor.
 *
 * "Every footprint stays perfect", says the ash at Ashfall. "Firelight makes a
 * crater of every footprint", says the sand at Longlight. And there were none,
 * anywhere.
 *
 * They are not things that lie on the ground. The floor itself is told which
 * way it leans, a dot at a time, for eight metres round whoever is looking, and
 * is lit as it would be if it did. So it is the fire that draws them, bright on
 * the far side and black on the near one, and a torch held low, and the sun
 * when it is going down; and at noon there is not much to see, which is right.
 * By the water they fill, and then there is some sky in them.
 */

import * as THREE from 'three';
import { TILE_MEAN } from './outskirts.js';
import { SKY } from './sky.js';

/**
 * What left it. Anything that hops or bounds leaves all its feet at once: a
 * `hare` four of them, a `pair` two, and a `hop` two and the drag of a tail. A
 * `dab` is a foot that goes too fast to leave its toes behind.
 */
export type Foot = 'boot' | 'hoof' | 'paw' | 'claw' | 'hare' | 'pair' | 'hop' | 'dab';

export interface Print {
  readonly x: number;
  readonly z: number;
  /** Which way it points: (cos, sin) in x and z. */
  readonly heading: number;
  readonly foot: Foot;
  /** Toe to heel, metres. */
  readonly longM: number;
  /** How well the ground took it, 0..1. */
  readonly deep: number;
  /** How much of it has filled with water, 0..1. */
  readonly full?: number;
}

/** A hollow: how far along and across the foot its middle is, and half as long and half as wide as it is, in lengths of the foot. */
type Pad = readonly [along: number, across: number, long: number, wide: number];

/** The large ones, which have a shape. */
const PADS: Readonly<Record<'boot' | 'hoof' | 'paw' | 'hare', readonly Pad[]>> = {
  boot: [[0.17, 0, 0.33, 0.2], [-0.33, 0, 0.17, 0.155]],
  hoof: [[0, -0.2, 0.48, 0.16], [0, 0.2, 0.48, 0.16]],
  paw: [[-0.14, 0, 0.27, 0.34], [0.34, -0.34, 0.15, 0.12], [0.44, -0.12, 0.16, 0.12], [0.44, 0.12, 0.16, 0.12], [0.34, 0.34, 0.15, 0.12]],
  hare: [[0.3, -0.24, 0.2, 0.09], [0.3, 0.24, 0.2, 0.09], [-0.22, 0.03, 0.08, 0.07], [-0.46, -0.03, 0.08, 0.07]],
};

/**
 * The small ones, which have no more than a few dots to be told by, and a round
 * hollow cannot be made of those. So they are drawn a dot at a time, and as
 * large as that takes: pointing right, and down to the right. The other ways are
 * these turned round. The first that is long enough is the one.
 */
interface Dotted {
  /** For a foot that is shorter than this, metres. */
  readonly under: number;
  readonly right: string;
  readonly downRight: string;
}
const IN_DOTS: Readonly<Record<Exclude<Foot, 'boot'>, readonly Dotted[]>> = {
  hoof: [{ under: 0.16, right: '### ... ###', downRight: '..#.. ...#. #...# .#... ..#..' }],
  paw: [{ under: 0.16, right: '##.# ##.#', downRight: '##.. ##.. ...# ..#.' }],
  hare: [{ under: 0.16, right: '...## #.#.. ...##', downRight: '#..... ...... ..#.#. .....# ..#... ...#..' }],
  claw: [
    { under: 0.05, right: '.#. ### .#.', downRight: '#.# .#. #.#' },
    { under: 0.12, right: '..#. #### ..#.', downRight: '#... .#.# ..#. .#.#' },
    { under: Infinity, right: '....## ..##.. ###### ..##.. ....##', downRight: '#..... .#.... ..###. ..##.# ..#.#. ...#.#' },
  ],
  pair: [
    { under: 0.05, right: '# . #', downRight: '..# ... #..' },
    { under: Infinity, right: '##. ... .##', downRight: '..#. ...# .... .#.. ..#.' },
  ],
  hop: [{ under: Infinity, right: '....## ###... ....##', downRight: '#..... .#.... ..#.#. .....# ..#... ...#..' }],
  dab: [{ under: Infinity, right: '##', downRight: '#. .#' }],
};
/** None of them goes further than this from its middle, dots. */
const SMALL_REACH = 4;

/** As many dots to the metre as the ground's own tile has, and in the same places. */
export const DOTS_PER_M = 32;
/** How much of the floor is remembered at once, metres each way, in squares of one. */
const ACROSS_M = 16;
const DOTS = ACROSS_M * DOTS_PER_M;
/** Level, in a byte that has to be able to lean either way. And no water in it, in one that only says how little. */
const LEVEL = 128;
const DRY = 255;
/** The steepest there is, as a slope. */
const STEEPEST = 1.5;
/** How much of a hollow is its floor, and how far the rim it threw up goes. */
const FLOOR = 0.58;
const RIM = { to: 1.8, high: 0.4 } as const;
/** How far from the middle of one there is anything of it, in lengths of the foot. */
const REACHES = 0.95;
/** How deep a foot goes in ground that takes the whole of it, metres, and how deep a small one does. */
const DEEP_M = 0.024;
const SMALL_DEEP_M = 0.014;
/** More to a square metre than this and it is trampled, and the oldest of them go. */
const MOST_TO_A_METRE = 26;
const HEADINGS = 48;
/** How much the weather takes before it is worth drawing them all again. */
const TAKEN = 0.08;
/** The floor is handed over again no oftener than this, seconds: a dozen sanderlings take two hundred steps in one. */
const HANDED_OVER_S = 0.2;
/** How light the bottom of one is, against the ground it is in, and what was thrown up round it. */
const TRODDEN = 0.24;
const THROWN = 1.5;
/** How much of the sky there is in one that is full: looked at along the ground, and from straight above. */
const MIRRORS = [0.7, 0.3] as const;

const wrapped = (n: number, by: number): number => ((n % by) + by) % by;
const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How far down the ground is there, in whole depths: 1 at the bottom of it, and a little under nothing on the rim. */
function downAt(pads: readonly Pad[], longM: number, along: number, across: number): number {
  const least = 0.5 / DOTS_PER_M;
  let [down, rim] = [0, 0];
  for (const [u, v, long, wide] of pads) {
    const [du, dv] = [along - u * longM, across - v * longM];
    // Nothing is narrower than a dot, or some of it would fall between two of them.
    const off = Math.hypot(du / Math.max(least, long * longM), dv / Math.max(least, wide * longM));
    down = Math.max(down, 1 - smooth(FLOOR, 1, off));
    rim = Math.max(rim, smooth(0.95, 1.1, off) * (1 - smooth(1.3, RIM.to, off)));
  }
  return down > 0.02 ? down : -RIM.high * rim;
}

/** One that is in the ground, and how much weather there had been when it was made. */
export interface Pressed extends Print {
  readonly since: number;
}

interface Stamp {
  /** Dots from the middle of it to its corner, and how many across it is. */
  readonly reach: number;
  readonly size: number;
  /** For each: the slope in x and in z, how much of it is trodden, and whether it is part of this at all. */
  readonly dots: Float32Array;
}

const stamps = new Map<string, Stamp>();

/** How this one is drawn a dot at a time, if it is. */
const inDots = (foot: Foot, longM: number): Dotted | undefined => (foot === 'boot' ? undefined : IN_DOTS[foot].find(({ under }) => longM < under));
/** Which of so many ways it points, going round from the right. */
const nearestOf = (ways: number, heading: number): number => wrapped(Math.round((heading / (Math.PI * 2)) * ways), ways);

/** A small one, the nearest of eight ways round. */
function dottedStamp({ right, downRight }: Dotted, heading: number): Stamp {
  const way = nearestOf(8, heading);
  const rows = (way % 2 === 0 ? right : downRight).split(' ');
  const [midX, midZ] = [(rows[0]!.length - 1) / 2, (rows.length - 1) / 2];
  const trodden = new Set<string>();
  rows.forEach((row, j) => {
    [...row].forEach((dot, i) => {
      if (dot !== '#') return;
      let [x, z] = [i - midX, j - midZ];
      for (let quarter = Math.floor(way / 2); quarter > 0; quarter--) [x, z] = [-z, x];
      trodden.add(`${Math.round(x)},${Math.round(z)}`);
    });
  });
  const reach = SMALL_REACH;
  const size = reach * 2 + 1;
  const dots = new Float32Array(size * size * 4);
  const down = (x: number, z: number): number => (trodden.has(`${x},${z}`) ? 1 : 0);
  const steep = (SMALL_DEEP_M * DOTS_PER_M) / 2;
  for (let z = -reach; z <= reach; z++) {
    for (let x = -reach; x <= reach; x++) {
      const [leanX, leanZ, trod] = [down(x + 1, z) - down(x - 1, z), down(x, z + 1) - down(x, z - 1), down(x, z)];
      if (leanX !== 0 || leanZ !== 0 || trod !== 0) dots.set([leanX * steep, leanZ * steep, trod, 1], ((z + reach) * size + x + reach) * 4);
    }
  }
  return { reach, size, dots };
}

/** One of them, a dot at a time. Turned to the nearest of so many ways, and kept. */
function stampOf(foot: Foot, longM: number, heading: number, offX: number, offZ: number): Stamp {
  const turn = nearestOf(HEADINGS, heading);
  const key = `${foot}:${longM}:${turn}:${offX}:${offZ}`;
  const had = stamps.get(key);
  if (had) return had;
  const small = inDots(foot, longM);
  const made = small ? dottedStamp(small, heading) : shapedStamp(PADS[foot as keyof typeof PADS], longM, turn, offX, offZ);
  stamps.set(key, made);
  return made;
}

/** A large one, which goes down in the middle and is thrown up round the edge. */
function shapedStamp(pads: readonly Pad[], longM: number, turn: number, offX: number, offZ: number): Stamp {
  const [cos, sin] = [Math.cos((turn / HEADINGS) * Math.PI * 2), Math.sin((turn / HEADINGS) * Math.PI * 2)];
  const reach = Math.ceil(longM * REACHES * DOTS_PER_M) + 1;
  const size = reach * 2 + 1;
  const dots = new Float32Array(size * size * 4);
  const down = (x: number, z: number): number => downAt(pads, longM, x * cos + z * sin, z * cos - x * sin);
  const dot = 1 / DOTS_PER_M;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let [leanX, leanZ, trod] = [0, 0, 0];
      for (const a of [-0.25, 0.25]) {
        for (const b of [-0.25, 0.25]) {
          const [x, z] = [(i - reach + a - offX) * dot, (j - reach + b - offZ) * dot];
          // It leans the way it goes down.
          leanX += (down(x + dot / 2, z) - down(x - dot / 2, z)) / 4;
          leanZ += (down(x, z + dot / 2) - down(x, z - dot / 2)) / 4;
          trod += down(x, z) / 4;
        }
      }
      const any = Math.abs(leanX) + Math.abs(leanZ) > 0.04 || Math.abs(trod) > 0.04;
      if (any) dots.set([leanX * DEEP_M * DOTS_PER_M, leanZ * DEEP_M * DOTS_PER_M, trod, 1], (j * size + i) * 4);
    }
  }
  return { reach, size, dots };
}

/** What the floor's shaders are told. Shared by all of them. */
export const PRINTS = {
  uPrints: { value: null } as THREE.IUniform<THREE.Texture | null>,
  /** The middle of what is remembered, as x and z, how far it goes, and how much of it there is to see. */
  uPrintsAt: { value: new THREE.Vector4(0, 0, ACROSS_M / 2, 0) } as THREE.IUniform<THREE.Vector4>,
  /** What the water in them has to show: the air above, and the air lower down. */
  uPrintsSky: SKY.uZenith,
  uPrintsAir: SKY.uHaze,
};

const NOWHERE = 1 << 30;
/** Any less of one than this and there is none of it. */
const LEAST = 0.02;
const squareOf = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);

/** Every one of them that there is here, and the piece of floor round somebody with them in it. */
export class Prints {
  readonly texture: THREE.DataTexture;
  private readonly data = new Uint8Array(DOTS * DOTS * 4);
  private readonly squares = new Map<number, Pressed[]>();
  /** Which square of the ground each square of the picture is now. */
  private readonly held = new Int32Array(ACROSS_M * ACROSS_M).fill(NOWHERE);
  private middle: readonly [number, number] | null = null;
  /** How much weather there has been, in prints: one of it takes one of them. And how much when they were last all drawn. */
  private weathered = 0;
  private drawnAt = 0;
  private stale = false;
  private handedOver = -Infinity;

  constructor() {
    this.smooth();
    this.texture = new THREE.DataTexture(this.data, DOTS, DOTS, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping;
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** Every one there is, with how much of it is left. */
  all(): Print[] {
    // One of them may be in as many as four squares.
    const all = new Set([...this.squares.values()].flat());
    return [...all].map((one) => ({ ...one, deep: this.still(one) })).filter(({ deep }) => deep > LEAST);
  }

  /** Another one, if the ground took any of it. */
  press(print: Print): Pressed | null {
    if (print.deep <= LEAST) return null;
    const one: Pressed = { ...print, since: this.weathered };
    const reach = Math.max(print.longM * REACHES, SMALL_REACH / DOTS_PER_M);
    for (let i = Math.floor(print.x - reach); i <= Math.floor(print.x + reach); i++) {
      for (let j = Math.floor(print.z - reach); j <= Math.floor(print.z + reach); j++) {
        const key = squareOf(i, j);
        const some = this.squares.get(key);
        if (!some) this.squares.set(key, [one]);
        else {
          some.push(one);
          if (some.length > MOST_TO_A_METRE) some.shift();
        }
        if (this.held[this.slot(i, j)] === key) this.draw(one, i, j);
      }
    }
    return one;
  }

  /** How deep one still is. */
  still({ deep, since }: Pressed): number {
    return deep * Math.max(0, 1 - (this.weathered - since));
  }

  /** Keeps what is round here, and hands it over if there is anything new in it. */
  about(x: number, z: number, seconds: number): void {
    const [mi, mj] = [Math.round(x), Math.round(z)];
    PRINTS.uPrints.value = this.texture;
    PRINTS.uPrintsAt.value.set(mi, mj, ACROSS_M / 2, this.squares.size > 0 ? 1 : 0);
    if (!this.middle || this.middle[0] !== mi || this.middle[1] !== mj) {
      this.middle = [mi, mj];
      for (let i = mi - ACROSS_M / 2; i < mi + ACROSS_M / 2; i++) {
        for (let j = mj - ACROSS_M / 2; j < mj + ACROSS_M / 2; j++) this.hold(i, j);
      }
    }
    if (!this.stale || (seconds >= this.handedOver && seconds - this.handedOver < HANDED_OVER_S)) return;
    this.texture.needsUpdate = true;
    this.handedOver = seconds;
    this.stale = false;
  }

  /** So much weather, in prints. What was here before it loses that much, and what comes after is as good as new. */
  weather(much: number): void {
    this.weathered += much;
    if (this.squares.size === 0 || this.weathered - this.drawnAt < TAKEN) return;
    this.drawnAt = this.weathered;
    for (const [key, some] of this.squares) {
      const still = some.filter((one) => this.still(one) > LEAST);
      if (still.length > 0) this.squares.set(key, still);
      else this.squares.delete(key);
    }
    this.smooth();
    this.held.fill(NOWHERE);
    this.middle = null;
  }

  dispose(): void {
    this.texture.dispose();
    if (PRINTS.uPrints.value !== this.texture) return;
    PRINTS.uPrints.value = null;
    PRINTS.uPrintsAt.value.w = 0;
  }

  /** As if nobody had ever been anywhere. */
  private smooth(): void {
    this.level(0, this.data.length);
    this.stale = true;
  }

  /** Level and dry, from one byte of it to another. */
  private level(from: number, to: number): void {
    this.data.fill(LEVEL, from, to);
    for (let i = from + 3; i < to; i += 4) this.data[i] = DRY;
  }

  private slot(i: number, j: number): number {
    return wrapped(i, ACROSS_M) * ACROSS_M + wrapped(j, ACROSS_M);
  }

  /** This square of the ground is one of those that is remembered now, in place of whichever was. */
  private hold(i: number, j: number): void {
    const [key, slot] = [squareOf(i, j), this.slot(i, j)];
    if (this.held[slot] === key) return;
    if (this.held[slot] !== NOWHERE) {
      const [column, row] = [wrapped(i, ACROSS_M) * DOTS_PER_M, wrapped(j, ACROSS_M) * DOTS_PER_M];
      for (let b = 0; b < DOTS_PER_M; b++) this.level(((row + b) * DOTS + column) * 4, ((row + b) * DOTS + column + DOTS_PER_M) * 4);
      this.stale = true;
    }
    this.held[slot] = key;
    for (const print of this.squares.get(key) ?? []) this.draw(print, i, j);
  }

  /** As much of one of them as is in this square. What was under it is trodden out. */
  private draw(one: Pressed, i: number, j: number): void {
    const { x, z, heading, foot, longM, full = 0 } = one;
    const much = this.still(one);
    // To the nearest half a dot, or the nearest one.
    const to = inDots(foot, longM) ? 1 : 2;
    const [dx, dz] = [Math.round(x * DOTS_PER_M * to) / to, Math.round(z * DOTS_PER_M * to) / to];
    const [ix, iz] = [Math.floor(dx), Math.floor(dz)];
    const { reach, size, dots } = stampOf(foot, longM, heading, dx - ix, dz - iz);
    for (let b = 0; b < size; b++) {
      const row = iz - reach + b;
      if (Math.floor(row / DOTS_PER_M) !== j) continue;
      for (let a = 0; a < size; a++) {
        const column = ix - reach + a;
        if (Math.floor(column / DOTS_PER_M) !== i) continue;
        const from = (b * size + a) * 4;
        if (dots[from + 3] === 0) continue;
        const lean = (slope: number): number => LEVEL + Math.round(Math.min(1, Math.max(-1, (slope * much) / STEEPEST)) * 127);
        const trod = dots[from + 2]!;
        this.data.set(
          [lean(dots[from]!), lean(dots[from + 1]!), LEVEL + Math.round(trod * much * 127), DRY - Math.round(DRY * full * Math.max(0, trod))],
          (wrapped(row, DOTS) * DOTS + wrapped(column, DOTS)) * 4,
        );
      }
    }
    this.stale = true;
  }
}

/**
 * Teaches a floor to have been walked on. `at` is what its shader calls where
 * on the ground it is, in x and z.
 */
export function takesPrints(material: THREE.MeshStandardMaterial, at: string): void {
  const base = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    Object.assign(shader.uniforms, PRINTS);
    const [main, lights, shines] = ['void main() {', '#include <lights_physical_fragment>', 'float shines = uSheen;'];
    if ([main, lights, shines].some((place) => !shader.fragmentShader.includes(place))) throw new Error('prints: nowhere to put them');
    shader.fragmentShader = shader.fragmentShader
      .replace(main, () => `uniform sampler2D uPrints;\nuniform vec4 uPrintsAt;\nuniform vec3 uPrintsSky;\nuniform vec3 uPrintsAir;\n${main}`)
      .replace(shines, () => 'float shines = mix(uSheen, 1.0, standing);')
      .replace(
        lights,
        () => `float standing = 0.0;
        if (uPrintsAt.w > 0.0) {
          vec2 fromMiddle = abs(${at} - uPrintsAt.xy);
          float near = uPrintsAt.w * smoothstep(uPrintsAt.z, uPrintsAt.z - 1.5, max(fromMiddle.x, fromMiddle.y));
          if (near > 0.0) {
            vec4 print = texture2D(uPrints, ${at} / ${ACROSS_M.toFixed(1)});
            vec3 pressed = (print.rgb * 255.0 - ${LEVEL.toFixed(1)}) / 127.0 * near;
            normal = normalize(normal + (viewMatrix * vec4(pressed.x, 0.0, pressed.y, 0.0)).xyz * ${STEEPEST.toFixed(2)});
            /* Trodden flat, so there is no grain in the bottom of it, and nothing low down gets a light to it either. */
            float grain = max(dot(ps1Sampled.rgb, vec3(0.2126, 0.7152, 0.0722)) / ${TILE_MEAN.toFixed(3)}, 0.2);
            diffuseColor.rgb *= pressed.z > 0.0 ? mix(1.0, ${TRODDEN.toFixed(2)} / grain, pressed.z) : mix(1.0, ${THROWN.toFixed(2)} / grain, min(1.0, -pressed.z * ${(1 / RIM.high).toFixed(2)}));
            /* Water lies level, and is mostly what is over it. The sky is as it is seen, and not as light that has still to be seen. */
            standing = (1.0 - print.a) * near;
            if (standing > 0.0) {
              vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
              float over = max(dot(normalize(vViewPosition), up), 0.0);
              vec3 sky = mix(uPrintsAir, uPrintsSky, smoothstep(0.1, 0.8, over));
              normal = normalize(mix(normal, up, standing));
              roughnessFactor = mix(roughnessFactor, 0.15, standing);
              totalEmissiveRadiance += standing * mix(${MIRRORS[0].toFixed(2)}, ${MIRRORS[1].toFixed(2)}, over) * sky / (1.35 * max(1.0 - sky, 0.2));
            }
          }
        }
        ${lights}`,
      );
  };
  material.customProgramCacheKey = () => `${key}-trodden`;
}
