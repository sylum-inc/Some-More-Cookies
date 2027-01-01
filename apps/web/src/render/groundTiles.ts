/**
 * What lies on the ground, campsite by campsite.
 *
 * Every campsite's file names its ground and gives it a sentence: "polygonal
 * salt crust, cracked into plates a metre across"; "grey angular ballast with
 * weeds coming through it". The floor of all twelve was pine needles. It is
 * the bottom half of nearly every picture, and the one thing in a desert that
 * said forest.
 *
 * Two metres of ground to a tile, three centimetres to a texel. That is small
 * enough to see from where somebody's eyes are and coarse enough that one
 * texel by itself is a dot: scattered singly they are confetti, which is what
 * they were. So nothing here is one texel. It is all strokes, lumps with a lit
 * side and a dark one, plates and ripples, and all of it goes over the edge of
 * the tile and comes back in at the other side.
 *
 * A tile has grain and no level. Every one is brought to the same mean light,
 * and says what its mean colour is so that it can be taken out again: how
 * bright a floor is, and what hue, belongs to the campsite.
 */

import * as THREE from 'three';
import { Rng } from '@somemore/sim';
import type { GroundMaterial } from '@somemore/content';

/** Mean luminance of every tile of ground, in linear light. */
export const GROUND_TILE_MEAN = 0.0343;

/**
 * How much lighter bare trodden soil is than what lies round it.
 *
 * Small on purpose: the difference between the two is mostly grain. A ring
 * that is twice as bright as its surroundings is a light shining on the ground.
 */
export const TRODDEN_LIFT = 1.7;

const TAU = Math.PI * 2;

type Ink = number;
type Lump = readonly [lit: Ink, face: Ink, under: Ink];

class Tile {
  readonly data: Uint8ClampedArray;
  constructor(readonly rng: Rng, readonly size: number) {
    this.data = new Uint8ClampedArray(size * size * 4).fill(255);
  }

  /** Off one side of it is on at the other. */
  round(n: number, over = this.size): number {
    return ((n % over) + over) % over;
  }

  put(x: number, y: number, ink: Ink): void {
    const at = (this.round(Math.floor(y)) * this.size + this.round(Math.floor(x))) * 4;
    this.data[at] = ink >> 16;
    this.data[at + 1] = (ink >> 8) & 255;
    this.data[at + 2] = ink & 255;
  }

  one(inks: readonly Ink[]): Ink {
    return inks[this.rng.int(0, inks.length - 1)]!;
  }

  somewhere(): [number, number] {
    return [this.rng.range(0, this.size), this.rng.range(0, this.size)];
  }

  each(ink: (x: number, y: number) => Ink | null): void {
    for (let y = 0; y < this.size; y += 1) {
      for (let x = 0; x < this.size; x += 1) {
        const found = ink(x, y);
        if (found !== null) this.put(x, y, found);
      }
    }
  }

  /** A stain with an uneven edge. */
  patch(x: number, y: number, radius: number, ink: (dx: number, dy: number, edge: number) => Ink): void {
    const [a, b] = [this.rng.range(0, TAU), this.rng.range(0, TAU)];
    const reach = Math.ceil(radius * 1.35);
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const round = Math.atan2(dy, dx);
        const rim = radius * (1 + 0.2 * Math.sin(3 * round + a) + 0.13 * Math.sin(5 * round + b));
        const edge = Math.hypot(dx, dy) / rim;
        if (edge < 1) this.put(x + dx, y + dy, ink(dx, dy, edge));
      }
    }
  }

  stains(inks: readonly Ink[], count: number, from: number, to: number): void {
    for (let n = 0; n < count; n += 1) {
      const ink = this.one(inks);
      this.patch(...this.somewhere(), this.rng.range(from, to), () => ink);
    }
  }

  /** A blade, a stem, a crack. `bend` is how far round it has gone by its end. */
  stroke(x: number, y: number, lies: number, long: number, ink: Ink, bend = 0): [number, number] {
    let [px, py] = [x, y];
    for (let step = 0; step < long; step += 1) {
      this.put(px, py, ink);
      const way = lies + bend * (step / long);
      px += Math.cos(way);
      py += Math.sin(way);
    }
    return [px, py];
  }

  /** Pairs of needles, joined at one end and a little apart at the other. */
  needles(inks: readonly Ink[], count: number, from = 4.5, to = 9): void {
    for (let n = 0; n < count; n += 1) {
      const [[x, y], lies, long, ink] = [this.somewhere(), this.rng.range(0, TAU), this.rng.range(from, to), this.one(inks)];
      const open = this.rng.range(0.06, 0.17);
      this.stroke(x, y, lies - open, long, ink);
      this.stroke(x, y, lies + open, long, ink);
    }
  }

  /** Cedar and cypress: a stem, with short flat twigs off either side. */
  sprays(inks: readonly Ink[], count: number): void {
    for (let n = 0; n < count; n += 1) {
      const [[x, y], lies, long, ink] = [this.somewhere(), this.rng.range(0, TAU), this.rng.range(5, 9), this.one(inks)];
      this.stroke(x, y, lies, long, ink);
      for (let along = 1; along < long; along += 2) {
        const side = along % 4 === 1 ? 0.9 : -0.9;
        this.stroke(x + Math.cos(lies) * along, y + Math.sin(lies) * along, lies + side, 3 * (1 - along / long) + 1, ink);
      }
    }
  }

  /** Grass where it grows: blades out of one spot. */
  tufts(inks: readonly Ink[], count: number, from: number, to: number): void {
    for (let n = 0; n < count; n += 1) {
      const [[x, y], leans] = [this.somewhere(), this.rng.range(0, TAU)];
      for (let blade = -2; blade <= 2; blade += 1) {
        this.stroke(x, y, leans + blade * 0.42, this.rng.range(from, to), this.one(inks), this.rng.range(-0.5, 0.5));
      }
    }
  }

  /** A stone, clinker, a cone scale. Lit from one side, and dark on the other. */
  lump([x, y]: readonly [number, number], [lit, face, under]: Lump, from: number, to: number, round = true): void {
    const [radius, turn] = [this.rng.range(from, to), this.rng.range(0, TAU)];
    const reach = Math.ceil(radius) + 1;
    const inside = (dx: number, dy: number): boolean => {
      if (round) return Math.hypot(dx, dy) <= radius;
      const [u, v] = [dx * Math.cos(turn) + dy * Math.sin(turn), dy * Math.cos(turn) - dx * Math.sin(turn)];
      return Math.max(Math.abs(u) * 0.8, Math.abs(v) * 1.15, Math.abs(u + v) * 0.72) <= radius;
    };
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        if (inside(dx, dy)) this.put(x + dx, y + dy, dx + dy < -radius * 0.35 ? lit : face);
        else if (inside(dx - 1, dy - 1)) this.put(x + dx, y + dy, under);
      }
    }
  }

  lumps(inks: Lump, count: number, from: number, to: number, round = true): void {
    for (let n = 0; n < count; n += 1) this.lump(this.somewhere(), inks, from, to, round);
  }

  /** Leaves off a broad tree, each with its rib. */
  leaves(inks: readonly (readonly [blade: Ink, rib: Ink])[], count: number, half: number): void {
    for (let n = 0; n < count; n += 1) {
      const [[x, y], lies] = [this.somewhere(), this.rng.range(0, TAU)];
      const [blade, rib] = inks[this.rng.int(0, inks.length - 1)]!;
      const [cos, sin] = [Math.cos(lies), Math.sin(lies)];
      for (let dy = -4; dy <= 4; dy += 1) {
        for (let dx = -4; dx <= 4; dx += 1) {
          const [u, v] = [dx * cos + dy * sin, Math.abs(dy * cos - dx * sin)];
          if (Math.abs(u) <= 3 && v <= half * (1 - (u / 3.3) ** 2)) this.put(x + dx, y + dy, v < 0.5 ? rib : blade);
        }
      }
    }
  }

  /**
   * Plates, and how far each texel is from the crack between two of them.
   *
   * The nearest corner and the next nearest, counted round the edges of the
   * tile, so that a plate cut off on one side is finished on the other.
   */
  plates(count: number, ink: (toCrack: number, plate: number, x: number, y: number) => Ink | null): void {
    const middles = Array.from({ length: count }, () => this.somewhere());
    const apart = (a: number, b: number): number => Math.min(Math.abs(a - b), this.size - Math.abs(a - b));
    const wobble = this.rng.range(0, TAU);
    this.each((x, y) => {
      const [wx, wy] = [x + 1.6 * Math.sin((y / this.size) * TAU * 3 + wobble), y + 1.6 * Math.sin((x / this.size) * TAU * 3)];
      let [nearest, next, plate] = [Infinity, Infinity, 0];
      middles.forEach(([mx, my], i) => {
        const away = Math.hypot(apart(this.round(wx), mx), apart(this.round(wy), my));
        if (away < nearest) [nearest, next, plate] = [away, nearest, i];
        else if (away < next) next = away;
      });
      return ink((next - nearest) / 2, plate, x, y);
    });
  }

  /** Lumps with no direction to them, about `cells` across a tile. -1 to 1. */
  cloud(cells: number): (x: number, y: number) => number {
    const heights = Array.from({ length: cells * cells }, () => this.rng.range(-1, 1));
    const at = (col: number, row: number): number => heights[this.round(row, cells) * cells + this.round(col, cells)]!;
    const ease = (t: number): number => t * t * (3 - 2 * t);
    return (x, y) => {
      const [u, v] = [(x / this.size) * cells, (y / this.size) * cells];
      const [col, row] = [Math.floor(u), Math.floor(v)];
      const [s, t] = [ease(u - col), ease(v - row)];
      const [top, foot] = [at(col, row) * (1 - s) + at(col + 1, row) * s, at(col, row + 1) * (1 - s) + at(col + 1, row + 1) * s];
      return top * (1 - t) + foot * t;
    };
  }

  /**
   * What wind leaves: ridges that wander, stop, and start again. From -1 in
   * a trough to 1 on a crest. Whole waves across a tile, so that they meet.
   */
  ripples(waves: number, lean: number): (x: number, y: number) => number {
    const [a, b, c, d] = [this.rng.range(0, TAU), this.rng.range(0, TAU), this.rng.range(0, TAU), this.rng.range(0, TAU)];
    return (x, y) => {
      const [u, v] = [(x / this.size) * TAU, (y / this.size) * TAU];
      const wander = 1.1 * Math.sin(u + a) + 0.7 * Math.sin(2 * u + v + b);
      const there = 0.62 + 0.38 * Math.sin(u + 2 * v + c) * Math.sin(2 * u - v + d);
      return Math.sin(v * waves + u * lean + wander) * there;
    };
  }
}

const shade = (ink: Ink, by: number): Ink =>
  [16, 8, 0].reduce((all, at) => all | (Math.min(255, Math.max(0, Math.round(((ink >> at) & 255) * by))) << at), 0);

/** Needles in three ages, in the pairs they grew in, and the scales off the cones. */
function pineDuff(t: Tile): void {
  t.each(() => 0x3f2e23);
  t.stains([0x2f2118, 0x261a14], 7, 7, 15);
  t.stains([0x4a3428, 0x553c2c], 6, 6, 14);
  t.needles([0x2a1c15, 0x1f1a17], 58);
  t.needles([0x5a3a26, 0x6e442c], 77);
  t.needles([0x7f5334, 0x8a6446], 29);
  t.lumps([0x7a6c58, 0x574738, 0x1b1613], 16, 0.8, 1.3);
}

/** "Deep red-brown cedar litter under a continuous moss carpet." */
function mossDuff(t: Tile): void {
  // Browner than it is, and greener: what the moss does to the mean comes out
  // of the litter too, and red-brown with the green taken out of it is blood.
  t.each(() => 0x363021);
  t.stains([0x282317, 0x413a28], 9, 6, 13);
  t.sprays([0x262015, 0x504630, 0x60533a], 46);
  // One carpet, worn through in places, and not a lot of cushions: its lumps
  // are inside it and only its edge has a shadow.
  const [lies, lump] = [t.cloud(5), t.cloud(15)];
  const thick = (x: number, y: number): number => lies(x, y) + 0.45 * lump(x, y) + 0.4;
  t.each((x, y) => {
    const here = thick(x, y);
    if (here < 0) return null;
    // Lit where it rises toward the light, like everything else on the ground.
    const rises = here - thick(x - 1, y - 1);
    return shade(t.one([0x47502f, 0x4b5432, 0x434b2c]), here < 0.16 ? 0.7 : 1 + Math.max(-0.24, Math.min(0.24, 1.1 * rises)));
  });
  t.sprays([0x554a32, 0x63553b], 13);
}

/** "Glacier-polished granite in wide plates, gravel in the joints." */
function granite(t: Tile): void {
  const joint: [number, number][] = [];
  t.plates(3, (crack, plate, x, y) => {
    if (crack < 1.5) joint.push([x, y]);
    if (crack < 0.6) return 0x3f4043;
    return shade(t.one([0x6c6e71, 0x727477, 0x66686c, 0x787a7c]), 0.97 + 0.03 * plate - (crack < 1.4 ? 0.12 : 0));
  });
  // Ice went one way over it, and everything in the ice left a line.
  for (let n = 0; n < 9; n += 1) t.stroke(...t.somewhere(), 0.42 + t.rng.range(-0.04, 0.04), t.rng.range(14, 40), t.one([0x5c5e62, 0x83858a]));
  for (let n = 0; n < joint.length / 11; n += 1) t.lump(joint[t.rng.int(0, joint.length - 1)]!, [0x8b8277, 0x68625b, 0x35342f], 0.7, 1.5, n % 2 > 0);
}

/** "Glacier-smoothed pink-grey granite with black lichen in patches." */
function shieldRock(t: Tile): void {
  const swell = t.cloud(3);
  t.each((x, y) => shade(t.one([0x75645f, 0x6d5f5c, 0x7c6b64, 0x6f6663]), 1 + 0.1 * swell(x, y)));
  t.stains([0x67595a, 0x806e66], 5, 7, 13);
  // Lichen grows out from where it started and dies back in the middle, so it
  // is broken crusts lying close together and not spots.
  for (let n = 0; n < 6; n += 1) {
    const [x, y] = t.somewhere();
    for (let crust = 0; crust < 7; crust += 1) {
      const [round, out] = [t.rng.range(0, TAU), t.rng.range(0, 7)];
      const ink = t.one([0x3f3c39, 0x4a4642, 0x363431]);
      t.patch(x + Math.cos(round) * out, y + Math.sin(round) * out, t.rng.range(0.9, 2.6), () => ink);
    }
  }
  // Duff only where the rock dips.
  const [dip, crumb] = [t.cloud(4), t.cloud(21)];
  t.each((x, y) => (dip(x, y) + 0.5 * crumb(x, y) < -0.56 ? t.one([0x51443b, 0x5a4b41, 0x483c34]) : null));
  t.needles([0x40332b, 0x64503f], 22, 4, 7);
}

/** "Grey-brown sand shading to shell hash", and what the tide left on it. */
function fineSand(t: Tile): void {
  const wind = t.ripples(11, 1);
  t.each((x, y) => {
    const high = wind(x, y);
    return shade(t.one([0x7d7262, 0x80755f]), high > 0.42 ? 1.13 : high < -0.45 ? 0.82 : 1);
  });
  t.lumps([0xc2b8a6, 0x9c907f, 0x514a40], 9, 0.7, 1.2);
  t.lumps([0x6d655d, 0x544d47, 0x3d3832], 5, 0.8, 1.7);
  for (let n = 0; n < 9; n += 1) t.stroke(...t.somewhere(), t.rng.range(0, TAU), t.rng.range(6, 13), t.one([0x5b4d38, 0x4b4032, 0x9c8a63]), t.rng.range(-0.6, 0.6));
}

/** The fine of any of these, where the wind has sorted it: ripples, and not a stone. */
function blown(t: Tile): void {
  const wind = t.ripples(11, 1);
  t.each((x, y) => {
    const high = wind(x, y);
    return shade(t.one([0x3b3836, 0x3e3b38, 0x383533]), high > 0.42 ? 1.16 : high < -0.45 ? 0.78 : 1);
  });
}

/** What is left of the snow: soft, and not quite level, with the blue of the sky in the low of it. */
function snow(t: Tile): void {
  const lies = t.cloud(5);
  t.each((x, y) => (lies(x, y) < -0.22 ? t.one([0xc3ced9, 0xbfcad6]) : t.one([0xdbe1e6, 0xd7dee4])));
}

/** "Cross-bedded sandstone with drifts of red dust in the hollows." */
function redDust(t: Tile): void {
  const [drift, bed] = [t.ripples(6, 1), t.ripples(15, 4)];
  const bare = t.cloud(3);
  t.each((x, y) => {
    if (bare(x, y) > 0.22) return shade(0x7d4c36, bed(x, y) > 0.2 ? 1.12 : bed(x, y) < -0.5 ? 0.7 : 0.92);
    const high = drift(x, y);
    return shade(t.one([0x7a4632, 0x7e4a34]), high > 0.45 ? 1.13 : high < -0.45 ? 0.84 : 1);
  });
  t.lumps([0xa06a4c, 0x7a4833, 0x3a2118], 13, 0.9, 2.1, false);
}

/** "Black peat under sphagnum and cotton grass", and the turf inside the fold. */
function peatMoss(t: Tile): void {
  t.each(() => t.one([0x2a2520, 0x2f2a24]));
  t.stains([0x201c19, 0x39332a], 8, 5, 11);
  for (let n = 0; n < 11; n += 1) {
    const inks = t.one([0, 1, 2]) === 0 ? [0x4a352c, 0x523b31] : [0x4b4f2e, 0x565a34, 0x424528];
    t.patch(...t.somewhere(), t.rng.range(3, 7.5), (dx, dy, edge) => shade(t.one(inks), 1.05 - 0.28 * edge * Math.sign(dx + dy)));
  }
  t.tufts([0x5f5d3a, 0x4d4d30, 0x77704a], 30, 3, 6.5);
  t.tufts([0x8f8663, 0x6f6a48], 7, 3, 6);
}

/** "Coarse black-grey pumice grit", stained where the ground breathes. */
function volcanicAsh(t: Tile): void {
  t.each(() => t.one([0x2b2929, 0x302e2d, 0x262525]));
  t.stains([0x232121, 0x363332], 8, 5, 11);
  t.lumps([0x474443, 0x393635, 0x181717], 100, 0.7, 1.3);
  t.lumps([0x55514f, 0x423e3d, 0x151414], 24, 1.1, 2, false);
  t.lumps([0x5e4436, 0x46342b, 0x151211], 7, 0.8, 1.5);
  t.lumps([0x5a5438, 0x46422e, 0x151411], 4, 0.8, 1.4);
}

/** "Fine dry grass over cracked clay." It lies the way the wind goes. */
function grassThatch(t: Tile): void {
  t.plates(9, (crack) => (crack < 0.7 ? 0x2b2318 : t.one([0x51442e, 0x584a32, 0x4b3f2b])));
  for (const [inks, count] of [[[0x3f3423, 0x54462d], 40], [[0x74623b, 0x84713f], 74], [[0x9c8850, 0xad9a63], 30]] as const) {
    for (let n = 0; n < count; n += 1) {
      const [x, y] = t.stroke(...t.somewhere(), 0.5 + t.rng.range(-0.42, 0.42), t.rng.range(6, 15), t.one(inks), t.rng.range(-0.5, 0.5));
      // One in a few still has its seed on.
      if (count === 30 && n % 3 === 0) for (const [dx, dy] of [[0, 0], [1, 0], [1, 1], [2, 1]] as const) t.put(x + dx, y + dy, 0xb9a878);
    }
  }
}

/** "Grey angular ballast with weeds coming through it", and what the aspens drop. */
function gravel(t: Tile): void {
  t.each(() => t.one([0x34302c, 0x3a3631]));
  t.lumps([0x5d5852, 0x47433e, 0x1e1c19], 95, 1.05, 1.7, false);
  t.lumps([0x7d776f, 0x5d5852, 0x1c1a18], 36, 1.3, 2.4, false);
  t.lumps([0x3c3231, 0x2a2423, 0x141111], 16, 0.8, 1.6);
  t.tufts([0x525433, 0x64633d], 4, 3, 5);
  t.leaves([[0x9c7d34, 0x6d5524], [0x84642f, 0x5b4522]], 7, 1.7);
}

/** "Polygonal salt crust, cracked into plates a metre across." */
function saltCrust(t: Tile): void {
  t.plates(6, (crack, plate) => {
    if (crack < 0.7) return 0x5f5a66;
    if (crack < 2.3) return t.one([0xb9b5bd, 0xafabb4]);
    return shade(t.one([0x8f8b95, 0x949099, 0x8a8791]), 0.95 + 0.025 * (plate % 5) + (crack < 3.4 ? -0.1 : 0));
  });
  t.stains([0x86828d, 0x9b97a0], 7, 2.5, 5.5);
  for (let n = 0; n < 7; n += 1) t.stroke(...t.somewhere(), t.rng.range(0, TAU), t.rng.range(5, 11), 0x716c78, t.rng.range(-1.2, 1.2));
}

/** Mud, which is what is under the boards and between them, and what a cypress sheds on it. */
function mud(t: Tile): void {
  const sheen = t.cloud(4);
  t.each((x, y) => shade(t.one([0x3b3229, 0x3e352b]), 1 + 0.12 * sheen(x, y)));
  t.stains([0x2b241d, 0x4a4034], 9, 5, 12);
  t.sprays([0x6d4329, 0x55351f, 0x2a1f17], 26);
  t.leaves([[0x5d4a33, 0x3a2d1f], [0x70522f, 0x46331f]], 13, 1.4);
  for (let n = 0; n < 5; n += 1) t.stroke(...t.somewhere(), t.rng.range(0, TAU), t.rng.range(9, 17), 0x241c16, t.rng.range(-0.5, 0.5));
}

/**
 * Where people have stood: earth packed hard, with the stones pressed into it
 * and swept clear of whatever lies on the rest. Dust, scuffs, and the bits of
 * charcoal that always end up outside a fire.
 */
function trodden(t: Tile): void {
  const [packed, dust] = [t.cloud(5), t.cloud(23)];
  t.each((x, y) => shade(t.one([0x4d4238, 0x4a4036]), 1 + 0.13 * packed(x, y) + 0.09 * dust(x, y)));
  for (let n = 0; n < 60; n += 1) t.stroke(...t.somewhere(), t.rng.range(0, TAU), t.rng.range(5, 17), t.one([0x453b31, 0x574b3f, 0x42382f]), t.rng.range(-0.7, 0.7));
  t.lumps([0x695e50, 0x574c41, 0x342c25], 120, 0.8, 1.7);
  t.lumps([0x73685a, 0x5e5347, 0x302922], 44, 1.6, 3.2);
  t.lumps([0x3b342d, 0x2b2621, 0x1f1b18], 26, 0.8, 1.9, false);
}

const LIES: Readonly<Record<GroundMaterial, (t: Tile) => void>> = {
  'pine-duff': pineDuff,
  'moss-duff': mossDuff,
  'granite-slab': granite,
  'shield-rock': shieldRock,
  'river-cobble': gravel,
  'fine-sand': fineSand,
  'red-dust': redDust,
  'packed-snow': fineSand,
  'peat-moss': peatMoss,
  'volcanic-ash': volcanicAsh,
  'grass-thatch': grassThatch,
  'gravel-pad': gravel,
  'salt-crust': saltCrust,
  'boardwalk-plank': mud,
  'cracked-clay': saltCrust,
};

const toLinear = (byte: number): number => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toByte = (light: number): number => {
  const c = Math.min(1, Math.max(0, light));
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
};

export interface PaintedGround {
  readonly size: number;
  readonly data: Uint8ClampedArray;
  /** Its mean light over its mean colour: what takes its own hue back out of it. */
  readonly undone: readonly [number, number, number];
}

const light = ([r, g, b]: readonly [number, number, number]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** What one of the twelve is made of, or what it turns into: where people walk, where the wind has heaped the fine of it, and where there is snow on it. */
export type GroundPicture = GroundMaterial | 'trodden' | 'blown' | 'snow';

/** Paints it. No canvas, so that it can be looked at from a test. */
export function paintGround(kind: GroundPicture, seed: number | string): PaintedGround {
  // Trodden earth is drawn finer than what lies round it, and four times over
  // before it repeats: it is in the middle of every picture.
  const worn = kind === 'trodden';
  const tile = new Tile(new Rng(seed), worn ? 128 : 64);
  (kind === 'trodden' ? trodden : kind === 'blown' ? blown : kind === 'snow' ? snow : LIES[kind])(tile);
  const { data, size } = tile;
  const mean = (): [number, number, number] => {
    const sum: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < data.length; i += 1) if (i % 4 < 3) sum[(i % 4) as 0 | 1 | 2] += toLinear(data[i]!);
    return sum.map((all) => all / (size * size)) as [number, number, number];
  };
  const gain = (GROUND_TILE_MEAN * (worn ? TRODDEN_LIFT : 1)) / light(mean());
  for (let i = 0; i < data.length; i += 1) if (i % 4 < 3) data[i] = toByte(toLinear(data[i]!) * gain);
  const after = mean();
  return { size, data, undone: after.map((channel) => light(after) / channel) as [number, number, number] };
}

export interface GroundTile {
  readonly texture: THREE.Texture;
  readonly undone: readonly [number, number, number];
}

/** One campsite's floor, or what it turns into. The caller's own, to repeat and to dispose of. */
export function createGroundTile(kind: GroundPicture, seed: number | string): GroundTile {
  const { size, data, undone } = paintGround(kind, seed);
  const texture = new THREE.DataTexture(new Uint8Array(data), size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return { texture, undone };
}
