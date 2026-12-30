/**
 * Everything that is neither on four legs nor feathered: frogs, a newt, crabs,
 * scorpions, a seal, and two fish that are only ever seen from above.
 */

import { footfall, glance, type AnimalModel, type Body, type Hoop, type LeafCorner } from './animalMaker.js';
import { ease, fur, paintEye, plain, type Coat } from './animalSheet.js';
import { mix, type Ink } from './sheet.js';
import type { Point } from './tubes.js';

const GOLD: Ink = [196, 158, 62];
const PALE_GREEN: Ink = [176, 238, 170];

/** Paints every cell of an animal by name, and its eye. */
const dress = (coats: Readonly<Record<string, Coat>>, ring?: Ink, rough = 0.24): AnimalModel['paint'] => (put, cells, rng) => {
  for (const [name, coat] of Object.entries(coats)) fur(put, cells[name]!, rng.split(name), coat, rough);
  paintEye(put, cells['eye']!, ring);
};

/* ------------------------------------------------------------------- Frogs */

interface Frog {
  /** Nose to rump, metres. */
  readonly long: number;
  readonly fat: number;
  readonly back: Ink;
  readonly spots: Ink;
  readonly belly: Ink;
  readonly face: Ink;
  /** How often it says something, seconds, and for how long. */
  readonly calls: number;
  /** Lies in the water with this much of itself under it. */
  readonly swims?: number;
}

function frog({ long: L, fat, back, spots, belly, face, calls, swims }: Frog): AnimalModel {
  const at = (x: number, y: number, z = 0): Point => [x * L, y * L, z * L];
  const size = (wide: number, deep: number): Hoop['size'] => [wide * L * fat, deep * L * fat];
  const skin: Coat = (round, along, _side, x, y) => (round > 0.62 ? belly : (x + (y >> 2) * 3) % 9 < 3 && y % 5 < 3 ? spots : along > 0.72 && round > 0.36 ? face : back);
  return {
    wants: { skin: [32, 32], leg: [16, 24], throat: [12, 12], lid: [8, 8], eye: [4, 4] },
    longM: L,
    shine: PALE_GREEN,
    paint: dress({ skin, leg: (round, along, _side, _x, y) => (round > 0.7 ? belly : y % 7 < 3 ? spots : mix(back, spots, along * 0.2)), throat: plain(mix(belly, [214, 190, 92], 0.4)), lid: plain(mix(back, face, 0.4)) }, GOLD),
    build(body, cells) {
      body.stand(at(-0.2, 0.2));
      body.joint('head', at(0.08, 0.3));
      body.joint('throat', at(0.28, 0.24), 'head');
      body.skin(
        [
          { at: at(-0.46, 0.16), size: size(0.11, 0.07) },
          { at: at(-0.26, 0.22), size: size(0.27, 0.17) },
          { at: at(0.02, 0.28), size: size(0.31, 0.2) },
          { at: at(0.24, 0.35), size: size(0.29, 0.15), joint: 'head' },
          { at: at(0.42, 0.36), size: size(0.2, 0.095), joint: 'head' },
          { at: at(0.51, 0.355), size: size(0.08, 0.04), joint: 'head' },
        ],
        cells['skin']!,
        { shades: true },
      );
      body.of('throat', () => body.skin([{ at: at(0.14, 0.26), size: size(0.12, 0.06) }, { at: at(0.28, 0.2), size: size(0.23, 0.15) }, { at: at(0.42, 0.27), size: size(0.1, 0.05) }], cells['throat']!));
      for (const side of [1, -1] as const) {
        body.of('head', () => {
          // Eyes on top of it, where they are all that needs to be out of the water.
          body.skin([{ at: at(0.27, 0.44, side * 0.17 * fat), size: size(0.085, 0.085) }, { at: at(0.29, 0.53, side * 0.185 * fat), size: size(0.062, 0.062) }], cells['lid']!, { sides: 4 });
          body.eye(at(0.325, 0.505, side * 0.225 * fat), [0.55, 0.2, side], 0.11 * L, cells['eye']!);
        });
        const [arm, leg] = side > 0 ? ['armR', 'legR'] : ['armL', 'legL'];
        body.joint(arm, at(0.16, 0.26, side * 0.22 * fat));
        body.of(arm, () => body.skin([{ at: at(0.14, 0.24, side * 0.2 * fat), size: size(0.09, 0.09) }, { at: at(0.12, 0.12, side * 0.34 * fat), size: size(0.055, 0.055) }, { at: at(0.24, 0.015, side * 0.32 * fat), size: size(0.075, 0.02) }], cells['leg']!, { sides: 4 }));
        body.joint(leg, at(-0.32, 0.18, side * 0.2 * fat));
        body.joint(`${leg}2`, at(0.03, 0.17, side * 0.44 * fat), leg);
        // Up along its side to the knee, back to the heel, and a foot as long as either.
        body.skin(
          [
            { at: at(-0.34, 0.2, side * 0.18 * fat), size: size(0.13, 0.12), joint: leg },
            { at: at(-0.12, 0.2, side * 0.36 * fat), size: size(0.11, 0.12), joint: leg },
            { at: at(0.04, 0.16, side * 0.45 * fat), size: size(0.06, 0.07), joint: `${leg}2` },
            { at: at(-0.3, 0.05, side * 0.4 * fat), size: size(0.045, 0.045), joint: `${leg}2` },
          ],
          cells['leg']!,
          { sides: 4, back: [0, 1, 0] },
        );
        body.of(`${leg}2`, () => {
          const toe = (x: number, z: number, u: number, v: number): LeafCorner => [at(x, 0.012, side * z * fat), u, v];
          body.leaf([toe(-0.34, 0.38, 0.5, 0), toe(0.06, 0.62, 0, 1), toe(0.02, 0.52, 0.3, 0.8), toe(0.12, 0.48, 0.5, 1), toe(0.02, 0.44, 0.7, 0.8), toe(0.06, 0.36, 1, 1)], cells['leg']!);
        });
      }
    },
    beats: (speed) => speed / (L * 3.2),
    pose(p, { time, own, speed, beat, look: [yaw], alarm, interest, slope }) {
      const J = p.hide.named;
      p.clear();
      const going = Math.min(1, speed / (L * 2));
      const c = beat - Math.floor(beat);
      // One jump and then a wait, for more than half of the time.
      const air = c < 0.42 ? Math.sin((c / 0.42) * Math.PI) * going : 0;
      const kick = c < 0.42 ? Math.min(1, (c / 0.42) * 4) * (1 - ease(0.7, 1, c / 0.42)) * going : 0;
      const calling = alarm > 0.3 ? 0 : (time / calls + own) % 1 < 0.34 ? Math.max(0, Math.sin(time * 9)) : 0;
      const under = swims === undefined || going > 0.5 ? 0 : -swims * L + Math.sin(time * 0.9 + own * 6) * 0.008 * L;
      p.shift(J['root']!, 0, air * L * 0.95 + under - alarm * L * 0.06, 0);
      p.bend(J['root']!, 0, 0, slope + kick * 0.42 - (c > 0.2 && c < 0.42 ? air * 0.3 : 0));
      p.size[J['root']!] = 1 + Math.sin(time * 4 + own * 5) * 0.01;
      p.bend(J['head']!, 0, Math.max(-0.35, Math.min(0.35, yaw * 0.4)) * interest, 0.06 * interest);
      p.size[J['throat']!] = 0.72 + calling * 0.75 + Math.sin(time * 13) * 0.05;
      for (const [name, side] of [['legR', 1], ['legL', -1]] as const) {
        // Out straight behind it, and folded again before it is down.
        p.bend(J[name]!, 0, side * (swims ? 0.25 : 0) + side * 2.25 * kick, 0);
        p.bend(J[`${name}2`]!, 0, -side * 2.6 * kick, 0);
        p.bend(J[side > 0 ? 'armR' : 'armL']!, 0, side * 0.6 * kick, -1.1 * kick);
      }
      p.settleAll();
    },
  };
}

/* ------------------------------------------------------------------- Newts */

/** "At a pace that suggests they have all night. They do." */
const newt: AnimalModel = (() => {
  const L = 0.082;
  const at = (x: number, y: number, z = 0): Point => [x * L, y * L, z * L];
  const size = (wide: number, deep: number): Hoop['size'] => [wide * L, deep * L];
  const [back, orange]: [Ink, Ink] = [[74, 52, 40], [214, 116, 38]];
  const legs = [['footR', 0.24, 1], ['footL', 0.24, -1], ['heelR', -0.4, 1], ['heelL', -0.4, -1]] as const;
  return {
    wants: { skin: [28, 32], tail: [16, 24], leg: [10, 16], eye: [4, 4] },
    longM: L * 2.2,
    shine: null,
    paint: dress({ skin: (round) => mix(back, orange, ease(0.52, 0.62, round)), tail: (round) => mix(back, orange, ease(0.7, 0.8, round)), leg: (_round, along) => mix(back, orange, ease(0.5, 0.9, along) * 0.7) }, GOLD, 0.34),
    build(body, cells) {
      body.stand(at(-0.42, 0.2));
      body.joint('chest', at(-0.05, 0.21));
      body.joint('head', at(0.36, 0.23), 'chest');
      body.skin(
        [
          { at: at(-0.52, 0.19), size: size(0.13, 0.13) },
          { at: at(-0.3, 0.2), size: size(0.18, 0.15) },
          { at: at(0.02, 0.21), size: size(0.18, 0.15), joint: 'chest' },
          { at: at(0.28, 0.21), size: size(0.15, 0.13), joint: 'chest' },
          { at: at(0.46, 0.23), size: size(0.18, 0.11), joint: 'head' },
          { at: at(0.66, 0.215), size: size(0.13, 0.075), joint: 'head' },
          { at: at(0.74, 0.21), size: size(0.06, 0.035), joint: 'head' },
        ],
        cells['skin']!,
        { shades: true },
      );
      body.joint('tail1', at(-0.5, 0.19));
      body.joint('tail2', at(-0.92, 0.17), 'tail1');
      body.joint('tail3', at(-1.3, 0.12), 'tail2');
      body.skin([{ at: at(-0.46, 0.19), size: size(0.12, 0.13), joint: 'tail1' }, { at: at(-0.9, 0.17), size: size(0.07, 0.13), joint: 'tail2' }, { at: at(-1.28, 0.12), size: size(0.045, 0.1), joint: 'tail3' }, { at: at(-1.62, 0.06), size: size(0.012, 0.03), joint: 'tail3' }], cells['tail']!, { sides: 5, closedAtStart: false });
      for (const side of [1, -1] as const) body.of('head', () => body.eye(at(0.56, 0.31, side * 0.15), [0.4, 0.5, side], 0.075 * L, cells['eye']!));
      for (const [name, x, side] of legs) {
        body.joint(name, at(x, 0.2, side * 0.13), x > 0 ? 'chest' : 'root');
        const ahead = x > 0 ? 0.1 : -0.06;
        body.of(name, () => body.skin([{ at: at(x, 0.2, side * 0.1), size: size(0.055, 0.055) }, { at: at(x + ahead * 0.4, 0.2, side * 0.33), size: size(0.04, 0.04) }, { at: at(x + ahead, 0.02, side * 0.42), size: size(0.05, 0.02) }], cells['leg']!, { sides: 3 }));
      }
    },
    beats: (speed) => speed / (L * 0.7),
    pose(p, { time, own, speed, beat, slope }) {
      const J = p.hide.named;
      p.clear();
      const going = Math.min(1, speed / (L * 0.2));
      const sway = Math.sin(beat * Math.PI * 2) * going;
      p.bend(J['root']!, 0, sway * 0.22, slope);
      p.bend(J['chest']!, 0, -sway * 0.44, 0);
      p.bend(J['head']!, 0, sway * 0.26 + glance(time, own, 3, 1) * 0.2 * (1 - going), 0.12 + Math.max(0, glance(time, own, 4, 2)) * 0.2);
      for (let i = 1; i <= 3; i++) p.bend(J[`tail${i}`]!, 0, Math.sin(beat * Math.PI * 2 - i * 1.1) * 0.42 * going + (1 - going) * 0.12, 0);
      for (const [name, x, side] of legs) {
        const [far, up] = footfall(beat + (x > 0 === side > 0 ? 0 : 0.5), 0.6, 0.9 * going, 0.5 * going);
        p.bend(J[name]!, -side * up, -side * far, 0);
      }
      p.settleAll();
    },
  };
})();

/* ------------------------------------------------- Things with too many legs */

/** Eight legs, four to a side, each out to a knee and down to a point. */
const spider = (body: Body, cell: Parameters<Body['skin']>[1], legs: readonly (readonly [root: Point, knee: Point, foot: Point])[], thick: number): void => {
  legs.forEach(([root, knee, foot], i) => {
    body.joint(`leg${i}`, root);
    body.of(`leg${i}`, () => body.skin([{ at: root, size: [thick, thick] }, { at: knee, size: [thick * 0.8, thick * 0.8] }, { at: foot, size: [thick * 0.22, thick * 0.22] }], cell, { sides: 3, closed: false, closedAtStart: false, back: [0, 0, 1] }));
  });
};

/**
 * "Move sideways out of the dark." So it is made with its side along +X, which
 * is the way it is going, and looks across it.
 */
const crab: AnimalModel = (() => {
  const L = 0.05;
  const at = (x: number, y: number, z = 0): Point => [x * L, y * L, z * L];
  const size = (wide: number, deep: number): Hoop['size'] => [wide * L, deep * L];
  const shell: Ink = [206, 186, 150];
  return {
    wants: { shell: [24, 24], leg: [8, 16], claw: [12, 16], eye: [4, 4] },
    longM: L * 2.4,
    shine: null,
    paint: dress({ shell: (round, _along, _side, x, y) => (round > 0.6 ? [226, 214, 188] : (x * 3 + y * 5) % 11 < 3 ? [164, 138, 104] : shell), leg: (_round, along) => mix(shell, [236, 222, 192], along), claw: (_round, along) => mix(shell, [240, 232, 212], ease(0.3, 0.8, along)) }),
    build(body, cells) {
      body.stand(at(0, 0.5));
      body.skin([{ at: at(-0.54, 0.52), size: size(0.2, 0.07) }, { at: at(-0.46, 0.54), size: size(0.36, 0.17) }, { at: at(0, 0.57), size: size(0.42, 0.24) }, { at: at(0.46, 0.54), size: size(0.36, 0.17) }, { at: at(0.54, 0.52), size: size(0.2, 0.07) }], cells['shell']!, { back: [0, 1, 0], shades: true });
      spider(body, cells['leg']!, [1, -1].flatMap((side) => [0.24, 0.05, -0.14, -0.3].map((z, i) => [at(side * 0.46, 0.5, z), at(side * (0.98 - i * 0.05), 0.74 - i * 0.05, z * 1.9), at(side * (1.3 - i * 0.08), 0.01, z * 2.5)] as const)), 0.055 * L);
      // One of them is always bigger than the other.
      for (const [name, side, k] of [['clawA', 1, 1.25], ['clawB', -1, 0.85]] as const) {
        body.joint(name, at(side * 0.4, 0.46, 0.32));
        body.of(name, () => {
          body.skin([{ at: at(side * 0.42, 0.46, 0.3), size: size(0.07, 0.07) }, { at: at(side * 0.62, 0.4, 0.56), size: size(0.09, 0.08) }, { at: at(side * 0.34, 0.34, 0.72), size: size(0.12 * k, 0.15 * k) }, { at: at(side * 0.06, 0.32, 0.78), size: size(0.03, 0.05) }], cells['claw']!, { sides: 4, back: [0, 1, 0] });
        });
      }
      body.joint('head', at(0, 0.6, 0.34));
      for (const side of [1, -1] as const) {
        body.of('head', () => {
          body.skin([{ at: at(side * 0.2, 0.62, 0.34), size: size(0.03, 0.03) }, { at: at(side * 0.23, 0.95, 0.4), size: size(0.045, 0.045) }], cells['shell']!, { sides: 3, back: [0, 0, 1] });
          body.eye(at(side * 0.23, 0.97, 0.45), [side * 0.3, 0.1, 1], 0.17 * L, cells['eye']!);
        });
      }
    },
    beats: (speed) => speed / (L * 2.2),
    pose(p, { time, own, speed, beat, alarm, slope }) {
      const J = p.hide.named;
      p.clear();
      const going = Math.min(1, speed / (L * 2));
      p.shift(J['root']!, 0, (Math.abs(Math.sin(beat * Math.PI * 2)) * 0.06 * going - alarm * 0.3 * (1 - going)) * L, 0);
      p.bend(J['root']!, 0, 0, slope);
      p.size[J['head']!] = 1 - alarm * 0.35;
      for (let i = 0; i < 8; i++) {
        const [far, up] = footfall(beat + (i % 2) * 0.5 + (i > 3 ? 0.25 : 0), 0.55, 0.42 * going, 0.5 * going);
        p.bend(J[`leg${i}`]!, 0, 0, (i < 4 ? 1 : -1) * up + far * 0.5);
      }
      const picking = Math.max(0, glance(time, own, 0.6, 3)) * (1 - going) * (1 - alarm);
      p.bend(J['clawA']!, 0, 0.2 * picking, 0.25 * picking);
      p.bend(J['clawB']!, 0, -0.3 * Math.max(0, glance(time, own, 0.5, 4)), 0);
      p.settleAll();
    },
  };
})();

/** "You would never know." */
const scorpion: AnimalModel = (() => {
  const L = 0.036;
  const at = (x: number, y: number, z = 0): Point => [x * L, y * L, z * L];
  const size = (wide: number, deep: number): Hoop['size'] => [wide * L, deep * L];
  const bark: Ink = [172, 142, 96];
  return {
    wants: { shell: [16, 24], leg: [8, 12], eye: [4, 4] },
    longM: L * 2.4,
    shine: null,
    // "Six of them light up cyan across the rock."
    fluoresces: [30, 255, 226],
    paint: dress({ shell: (round, _along, _side, _x, y) => (y % 4 < 2 ? bark : mix(bark, [96, 74, 50], round > 0.5 ? 0.2 : 0.7)), leg: plain([194, 166, 118]) }),
    build(body, cells) {
      const shell = cells['shell']!;
      body.stand(at(0, 0.24));
      body.joint('head', at(0.4, 0.24));
      body.skin([{ at: at(-0.5, 0.25), size: size(0.1, 0.09) }, { at: at(-0.1, 0.25), size: size(0.22, 0.13) }, { at: at(0.3, 0.25), size: size(0.2, 0.12) }, { at: at(0.52, 0.23), size: size(0.13, 0.07), joint: 'head' }], shell, { sides: 5 });
      // Up and over its own back.
      let from = at(-0.48, 0.26);
      let parent = 'root';
      const hoops: Hoop[] = [];
      for (let i = 0; i < 7; i++) {
        const joint = `tail${(i >> 1) + 1}`;
        if (i % 2 === 0) {
          body.joint(joint, from, parent);
          parent = joint;
        }
        hoops.push({ at: from, size: i === 5 ? size(0.11, 0.11) : i === 6 ? size(0.015, 0.015) : size(0.08, 0.08), joint });
        const angle = 2.7 - i * 0.56;
        from = [from[0] + Math.cos(angle) * 0.27 * L, from[1] + Math.sin(angle) * 0.27 * L, 0];
      }
      body.skin(hoops, shell, { sides: 4 });
      for (const side of [1, -1] as const) {
        const name = side > 0 ? 'clawR' : 'clawL';
        body.joint(name, at(0.46, 0.22, side * 0.1));
        body.of(name, () => {
          body.skin([{ at: at(0.44, 0.22, side * 0.1), size: size(0.04, 0.04) }, { at: at(0.62, 0.24, side * 0.38), size: size(0.045, 0.045) }, { at: at(0.92, 0.2, side * 0.32), size: size(0.1, 0.08) }, { at: at(1.2, 0.18, side * 0.22), size: size(0.02, 0.03) }], shell, { sides: 4, back: [0, 1, 0] });
        });
        body.of('head', () => body.eye(at(0.44, 0.33, side * 0.05), [0.2, 1, side * 0.3], 0.05 * L, cells['eye']!));
      }
      spider(body, cells['leg']!, [1, -1].flatMap((side) => [0.34, 0.16, -0.04, -0.22].map((x) => [at(x, 0.22, side * 0.17), at(x * 1.7, 0.36, side * 0.46), at(x * 2.6 - 0.1, 0, side * 0.72)] as const)), 0.03 * L);
    },
    beats: (speed) => speed / (L * 1.5),
    pose(p, { time, own, speed, beat, alarm, slope }) {
      const J = p.hide.named;
      p.clear();
      const going = Math.min(1, speed / L);
      p.bend(J['root']!, 0, 0, slope);
      for (let i = 0; i < 8; i++) {
        const [far, up] = footfall(beat + (i % 2) * 0.5 + (i > 3 ? 0.5 : 0), 0.6, 0.5 * going, 0.4 * going);
        const side = i < 4 ? 1 : -1;
        p.bend(J[`leg${i}`]!, -side * up, -side * far, 0);
      }
      for (let i = 1; i <= 4; i++) p.bend(J[`tail${i}`]!, 0, glance(time, own, 1.6, i) * 0.06, -alarm * 0.12 + Math.sin(time * 0.8 + own * 6 + i) * 0.03);
      p.bend(J['clawR']!, 0, glance(time, own, 1.1, 7) * 0.2, 0);
      p.bend(J['clawL']!, 0, glance(time, own, 1.3, 8) * 0.2, 0);
      p.settleAll();
    },
  };
})();

/* ------------------------------------------------------------ In the water */

/** "A head in the water past the break, holding station." */
const seal: AnimalModel = (() => {
  const L = 0.4;
  const at = (x: number, y: number, z = 0): Point => [x * L, y * L, z * L];
  const size = (wide: number, deep: number): Hoop['size'] => [wide * L, deep * L];
  const [back, side]: [Ink, Ink] = [[84, 84, 86], [128, 126, 122]];
  const spotted: Coat = (round, _along, _side, x, y) => ((x * 5 + (y >> 1) * 7) % 13 < 4 ? [52, 52, 56] : mix(back, side, ease(0.2, 0.8, round)));
  return {
    wants: { skin: [32, 32], head: [28, 28], eye: [4, 4] },
    longM: 1.5,
    shine: [186, 236, 206],
    paint: dress({ skin: spotted, head: (round, along, s, x, y) => (along > 0.94 ? [30, 28, 30] : along > 0.62 && round > 0.3 ? ((x + y * 2) % 5 < 2 ? [96, 92, 88] : [150, 146, 138]) : spotted(round, along, s, x, y)) }, undefined, 0.18),
    build(body, cells) {
      body.stand(at(-0.3, -0.1));
      body.joint('neck', at(-0.05, 0));
      body.joint('head', at(0.12, 0.5), 'neck');
      body.skin([{ at: at(-2.1, -0.44), size: size(0.12, 0.12) }, { at: at(-1.5, -0.2), size: size(0.36, 0.28) }, { at: at(-0.7, -0.12), size: size(0.5, 0.4) }, { at: at(-0.12, 0), size: size(0.44, 0.42) }, { at: at(0.06, 0.34), size: size(0.31, 0.32), joint: 'neck' }], cells['skin']!, { closed: false });
      body.skin([{ at: at(0.03, 0.26), size: size(0.32, 0.33), joint: 'neck' }, { at: at(0.12, 0.56), size: size(0.28, 0.29), joint: 'head' }, { at: at(0.3, 0.68), size: size(0.29, 0.27), joint: 'head' }, { at: at(0.52, 0.66), size: size(0.23, 0.2), joint: 'head' }, { at: at(0.66, 0.6), size: size(0.17, 0.13), joint: 'head' }, { at: at(0.76, 0.62), size: size(0.07, 0.05), joint: 'head' }], cells['head']!, { sides: 7, closedAtStart: false });
      for (const s of [1, -1] as const) body.of('head', () => body.eye(at(0.48, 0.78, s * 0.19), [0.8, 0.25, s * 0.75], 0.13 * L, cells['eye']!));
    },
    beats: (speed) => speed / 1.4,
    pose(p, { time, own, speed, look: [yaw, pitch], alarm, interest }) {
      const J = p.hide.named;
      p.clear();
      const going = Math.min(1, speed / 0.8);
      const swell = Math.sin(time * 0.9 + own * 6) * 0.05 + Math.sin(time * 1.7) * 0.02;
      // Upright and still, and lying along the water when it is going somewhere.
      p.shift(J['root']!, 0, (swell - going * 0.12 - alarm * 0.5) * L, 0);
      p.bend(J['root']!, 0, 0, (1 - going) * 0.3 + swell * 0.4);
      p.bend(J['neck']!, 0, yaw * 0.4 * interest, (1 - going) * 0.12 - going * 0.5);
      p.bend(J['head']!, 0, yaw * 0.5 * Math.max(0.3, interest) + glance(time, own, 2.4, 1) * 0.3 * (1 - interest), -(1 - going) * 0.38 + going * 0.45 + pitch * 0.5);
      p.settleAll();
    },
  };
})();

interface Fish {
  readonly long: number;
  readonly wide: number;
  readonly deep: number;
  /** How much of it is snout. */
  readonly snout: number;
  /** Where along it the fin on its back is, 0 at the tail. */
  readonly fin: number;
  readonly skin: Coat;
  readonly whiskers?: boolean;
}

/** Only ever its back, coming up out of the water, going over and going down again. One of those to a beat. */
function fish({ long: L, wide, deep, snout, fin, skin, whiskers }: Fish): AnimalModel {
  const at = (x: number, y: number, z = 0): Point => [(x - 0.5) * L, y * L, z * L];
  const size = (k: number, j = k): Hoop['size'] => [wide * k * L, deep * j * L];
  return {
    wants: { skin: [32, 48], fin: [16, 16], eye: [4, 4] },
    longM: L,
    shine: null,
    paint: dress({ skin, fin: (_round, _along, _side, x) => (x % 4 < 2 ? [58, 54, 46] : [84, 78, 64]) }, undefined, 0.2),
    build(body, cells) {
      body.stand(at(0.5, 0));
      body.joint('head', at(0.66, 0));
      body.joint('tail1', at(0.34, 0));
      body.joint('tail2', at(0.16, 0), 'tail1');
      const head = 1 - snout;
      body.skin(
        [
          { at: at(0.06, 0), size: size(0.2, 0.36), joint: 'tail2' },
          { at: at(0.2, 0), size: size(0.5, 0.6), joint: 'tail2' },
          { at: at(0.36, 0), size: size(0.8, 0.86), joint: 'tail1' },
          { at: at(0.54, 0), size: size(1) },
          { at: at(0.7, 0), size: size(1.02, 0.94), joint: 'head' },
          { at: at(head, -0.006), size: size(0.86, 0.68), joint: 'head' },
          ...(snout > 0.1 ? [{ at: at(head + snout * 0.35, -0.01), size: size(0.36, 0.3), joint: 'head' }] : []),
          { at: at(0.98, -0.012), size: size(snout > 0.1 ? 0.24 : 0.5, 0.22), joint: 'head' },
        ],
        cells['skin']!,
        { shades: true, back: [0, 1, 0] },
      );
      const blade = (x: number, y: number, u: number, v: number): LeafCorner => [at(x, y), u, v];
      const up = { up: [0, 0, 1] as Point };
      const back = deep * 0.86;
      body.of(fin < 0.3 ? 'tail2' : 'root', () => body.leaf([blade(fin - 0.05, back * 0.7, 0, 1), blade(fin - 0.07, back + 0.055, 0.1, 0), blade(fin, back + 0.06, 0.6, 0), blade(fin + 0.07, back * 0.9, 1, 1)], cells['fin']!, up));
      body.of('tail2', () => body.leaf([blade(0.08, 0, 1, 0.5), blade(0.04, deep * 0.9, 0.6, 0), blade(-0.06, deep * 1.05, 0, 0.1), blade(-0.1, 0, 0, 0.5), blade(-0.06, -deep * 0.95, 0, 0.9), blade(0.04, -deep * 0.8, 0.6, 1)], cells['fin']!, up));
      body.of('head', () => {
        for (const side of [1, -1] as const) {
          body.eye(at(head + 0.01, deep * 0.4, side * wide * 0.72), [0.3, 0.5, side], 0.018 * L, cells['eye']!);
          if (whiskers) body.leaf([[at(0.96, -0.01, side * wide * 0.4), 0, 0], [at(1.0, 0.012, side * wide * 1.3), 0.5, 0.5], [at(0.94, -0.004, side * wide * 1.9), 1, 1], [at(0.985, 0.004, side * wide * 1.25), 0.5, 0.6]], cells['fin']!);
        }
      });
    },
    beats: () => 0.24,
    pose(p, { beat }) {
      const J = p.hide.named;
      p.clear();
      const c = beat - Math.floor(beat);
      // Its head is up first and its tail is last down.
      const over = (behind: number): number => Math.cos(Math.PI * Math.max(0, Math.min(1, (c - behind) / 0.72)));
      const high = Math.sin(Math.PI * Math.min(1, c / 0.86));
      p.shift(J['root']!, (c - 0.5) * L * 0.5, (high * 0.98 - 1) * deep * L * 1.9 + deep * L * 0.52, 0);
      p.bend(J['root']!, 0.16 * high, 0, over(0.12) * 0.24);
      p.bend(J['head']!, 0, 0, (over(0) - over(0.12)) * 0.3 - 0.12 * high);
      p.bend(J['tail1']!, 0, Math.sin(c * 9) * 0.12, (over(0.24) - over(0.12)) * 0.34 + 0.16 * high);
      p.bend(J['tail2']!, 0, Math.sin(c * 9 - 1) * 0.2, 0.2 * high);
      p.settleAll();
    },
  };
}

export const NEITHER: Readonly<Record<string, AnimalModel>> = {
  // "At a volume that goes through the boards and into your feet."
  bullfrog: frog({ long: 0.17, fat: 1.12, back: [92, 100, 52], spots: [62, 66, 38], belly: [204, 196, 152], face: [118, 142, 62], calls: 7, swims: 0.24 }),
  // "A soft purring chorus."
  moor_frog: frog({ long: 0.075, fat: 0.92, back: [128, 96, 66], spots: [74, 56, 42], belly: [206, 188, 156], face: [96, 70, 50], calls: 3.4 }),
  // "One frog, in a steel tank, in the middle of dry scrub."
  stock_tank_frog: frog({ long: 0.085, fat: 0.96, back: [96, 122, 68], spots: [52, 66, 42], belly: [212, 206, 176], face: [130, 150, 84], calls: 9, swims: 0.26 }),
  rough_skinned_newt: newt,
  ghost_crab: crab,
  bark_scorpion_glow: scorpion,
  harbour_seal: seal,
  // "It is bigger than it should be."
  catfish: fish({
    long: 1.9,
    wide: 0.1,
    deep: 0.095,
    snout: 0.06,
    fin: 0.6,
    whiskers: true,
    skin: (round, along, _side, x, y) => (round > 0.6 ? [150, 144, 122] : (x * 3 + (y >> 1) * 5) % 17 < 3 ? [42, 44, 42] : mix([62, 64, 58], [82, 82, 70], along)),
  }),
  // "Showing a metre of armoured back."
  gar: fish({
    long: 1.55,
    wide: 0.055,
    deep: 0.06,
    snout: 0.2,
    fin: 0.18,
    // Scales like tiles, laid on the slant.
    skin: (round, along, _side, x, y) => (round > 0.68 ? [192, 184, 150] : along > 0.8 ? [92, 92, 66] : (x + y) % 5 < 2 || (x - y + 60) % 5 < 1 ? [58, 62, 46] : [118, 120, 84]),
  }),
};
