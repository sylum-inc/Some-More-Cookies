/**
 * Everything with feathers, from a wren to a pelican.
 *
 * One body again, with different numbers in it: how upright it holds itself,
 * how long its neck, its bill, its legs and its tail are, and what shape its
 * wings make. It has two pairs of those. Folded, a wing is something painted on
 * its side; open, it is another shape altogether, and only one of them is there
 * at a time.
 */

import { footfall, glance, type AnimalModel, type Body, type Cells, type Doing, type Hoop, type LeafCorner, type Pose, type Size } from './animalMaker.js';
import { fur, paintEye, type Coat } from './animalSheet.js';
import type { Ink } from './sheet.js';
import type { Point } from './tubes.js';

export interface Bird {
  /** From the root of its tail to its shoulders, metres. Every other size is in these. */
  readonly trunk: number;
  /** How upright it holds itself, radians. */
  readonly upright: number;
  readonly body: Size;
  readonly neck: { readonly long: number; readonly size: Size; readonly up?: number; /** Held out in front when it flies, or folded back. */ readonly folds?: boolean };
  readonly head: { readonly long: number; readonly size: Size };
  readonly bill: { readonly long: number; readonly size: Size; /** Up at the end, or down. */ readonly bend?: number; readonly pouch?: number };
  readonly tail: { readonly long: number; readonly wide: number; readonly fork?: number; readonly cock?: number };
  readonly wing: {
    readonly span: number;
    readonly broad: number;
    readonly tip: 'round' | 'pointed' | 'fingers';
    /** How far past the root of its tail they come when they are shut. */
    readonly past?: number;
    /** Which of its fingers is missing. */
    readonly gap?: number;
  };
  readonly leg: { readonly long: number; readonly thick: number; readonly foot: number };
  readonly eye: { readonly wide: number; readonly forward?: number; readonly up?: number };
  /** Feathers that stand up off the back of its head. */
  readonly crest?: number;
  /** A face like an owl's: half as wide, and half as high. */
  readonly face?: Size;
  readonly goes: 'hops' | 'walks';
  readonly flies: 'bounds' | 'flaps' | 'glides';
  /** Wingbeats a second. */
  readonly beats: number;
  /** When it has settled: puts its head down to feed, sings, or only looks. */
  readonly does?: 'feeds' | 'sings' | 'sweeps';
  /** Sits in the water, this far down into it. */
  readonly swims?: number;
  readonly sides?: number;
  readonly shine: Ink | null;
  readonly coat: {
    readonly body: Coat;
    readonly head: Coat;
    readonly fold: Coat;
    readonly wing: Coat;
    readonly under: Coat;
    readonly tail: Coat;
    readonly bill: Coat;
    readonly leg: Ink;
    readonly face?: Coat;
    readonly eye?: Ink;
    readonly rough?: number;
  };
  /** How one of several differs from the rest. */
  readonly differs?: { readonly which: number; readonly head: Coat };
}

/** Where each ring of a head comes on its cell. */
export const BIRD_HEAD = { neck: 0, nape: 0.4, crown: 0.62, face: 0.86, bill: 1 } as const;

export function bird(b: Bird): AnimalModel {
  const U = b.trunk;
  const { upright } = b;
  const [bw, bd] = b.body;
  const [cu, su] = [Math.cos(upright), Math.sin(upright)];
  /** How high the middle of it is off its feet. */
  const middle = b.swims === undefined ? b.leg.long + bd * 0.62 : bd;
  /** Along its body from the root of its tail, and off the middle of it towards its back. */
  const on = (a: number, d: number, z = 0): Point => [((a - 0.45) * cu - d * su) * U, (middle + (a - 0.45) * su + d * cu) * U, z * U];
  const size = ([wide, deep]: Size, k = 1): Size => [wide * U * k, deep * U * k];
  const hips = on(0.45, 0);
  const shoulder = on(0.84, bd * 0.36);
  const legLong = b.leg.long * U;
  const neckAt = on(0.93, 0.03);
  const neckUp = b.neck.up ?? Math.max(0.5, upright * 0.6 + 0.4);
  const headAt: Point = [neckAt[0] + Math.cos(neckUp) * b.neck.long * U, neckAt[1] + Math.sin(neckUp) * b.neck.long * U, 0];
  const longNeck = b.neck.long > 0.42;

  const build = (body: Body, cells: Cells, which: number): void => {
    body.stand(hips);
    body.joint('neck', neckAt);
    if (longNeck) body.joint('neck2', [(neckAt[0] + headAt[0]) / 2, (neckAt[1] + headAt[1]) / 2, 0], 'neck');
    body.joint('head', headAt, longNeck ? 'neck2' : 'neck');
    const sides = b.sides ?? 6;

    body.skin(
      [
        { at: on(-0.08, bd * 0.18), size: size([bw * 0.3, bd * 0.26]) },
        { at: on(0.14, 0), size: size([bw * 0.72, bd * 0.74]) },
        { at: on(0.46, -bd * 0.08), size: size(b.body) },
        { at: on(0.76, -bd * 0.04), size: size([bw * 0.96, bd * 0.98]) },
        { at: on(0.96, 0.02), size: size([bw * 0.66, bd * 0.68]) },
      ],
      cells['coat']!,
      { sides, shades: true },
    );

    // Neck and head, and the head level whatever the neck is doing.
    const ahead = (far: number, up = 0): Point => [headAt[0] + far * U, headAt[1] + up * U, 0];
    const { long: headLong, size: head } = b.head;
    const neck: Hoop[] = [{ at: neckAt, size: size([Math.max(b.neck.size[0], bw * 0.62), Math.max(b.neck.size[1], bd * 0.64)]), joint: 'neck', down: BIRD_HEAD.neck }];
    if (longNeck) {
      const between = (t: number): Point => [neckAt[0] + (headAt[0] - neckAt[0]) * t, neckAt[1] + (headAt[1] - neckAt[1]) * t, 0];
      neck.push({ at: between(0.3), size: size(b.neck.size, 1.12), joint: 'neck', down: 0.12 }, { at: between(0.68), size: size(b.neck.size), joint: 'neck2', down: 0.26 });
    }
    body.skin(
      [
        ...neck,
        { at: ahead(-headLong * 0.22, -head[1] * 0.1), size: size([head[0] * 0.82, head[1] * 0.86]), joint: 'head', down: BIRD_HEAD.nape },
        { at: ahead(headLong * 0.24, 0), size: size(head), joint: 'head', down: BIRD_HEAD.crown },
        ...(b.face
          ? [{ at: ahead(headLong * 0.56, 0), size: size([head[0] * 0.84, head[1] * 0.84]), joint: 'head', down: BIRD_HEAD.face }]
          : [
              { at: ahead(headLong * 0.68, -head[1] * 0.08), size: size([head[0] * 0.74, head[1] * 0.76]), joint: 'head', down: BIRD_HEAD.face },
              { at: ahead(headLong * 0.86, -head[1] * 0.16), size: size([b.bill.size[0] * 1.25, b.bill.size[1] * 1.25]), joint: 'head', down: BIRD_HEAD.bill },
            ]),
      ],
      cells[b.differs?.which === which ? 'face' : 'head']!,
      { sides, closedAtStart: false, shades: true },
    );

    body.of('head', () => {
      const { long, size: bill, bend = 0, pouch = 0 } = b.bill;
      const root = headLong * (b.face ? 0.66 : 0.8);
      const y = -head[1] * 0.16;
      const steps = Math.abs(bend) > 0.01 || long > 0.7 ? [0, 0.4, 0.75, 1] : [0, 0.45, 1];
      body.skin(
        steps.map((t) => ({ at: ahead(root + long * t, y + bend * t * t), size: size([bill[0] * (1 - t * 0.82), bill[1] * (1 - t * (Math.abs(bend) > 0.01 || long > 0.7 ? 0.8 : 0.86))]) })),
        cells['bill']!,
        { sides: 4, closedAtStart: false },
      );
      if (pouch > 0) body.leaf([[ahead(root * 0.6, y), 0, 0], [ahead(root + long * 0.95, y), 1, 0], [ahead(root + long * 0.4, y - pouch), 0.5, 1], [ahead(root * 0.5, y - pouch * 0.7), 0, 1]], cells['bill']!, { up: [0, 0, 1] });
      const { wide, forward = 0.25, up = 0.18 } = b.eye;
      if (b.face) {
        // The disc its eyes are set in, dished, with its bill down the middle.
        const [fw, fh] = b.face;
        const front = headLong * 0.62;
        const edge = (k: number): LeafCorner => {
          const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
          return [[headAt[0] + front * U, headAt[1] + Math.cos(a) * fh * U, Math.sin(a) * fw * U], 0.5 + Math.sin(a) * 0.5, 0.5 - Math.cos(a) * 0.5];
        };
        const heart: LeafCorner = [[headAt[0] + (front + 0.05) * U, headAt[1] - 0.02 * U, 0], 0.5, 0.52];
        body.leaf([heart, ...Array.from({ length: 9 }, (_, k) => edge(k))], cells['face']!, { under: null, up: [1, 0, 0] });
        for (const side of [1, -1] as const) body.eye([headAt[0] + (front + 0.045) * U, headAt[1] + fh * up * U, side * fw * 0.42 * U], [1, 0.02, side * 0.18], wide * U, cells['eye']!);
      } else {
        for (const side of [1, -1] as const) body.eye([headAt[0] + headLong * 0.42 * U, headAt[1] + head[1] * up * U, side * head[0] * 0.95 * U], [forward, 0.1, side], wide * U, cells['eye']!);
      }
      if (b.crest) {
        const c = b.crest;
        // Cut from the crown of its head, wherever on that they come.
        const spike = (x: number, h: number): LeafCorner => [ahead(x, h), 0.5 + (h - head[1]) * 0.3, 0.52 + x * 0.3];
        body.leaf([spike(headLong * 0.5, head[1] * 0.6), spike(headLong * 0.35, head[1] + c * 0.7), spike(headLong * 0.12, head[1] * 0.98 + c * 0.35), spike(-headLong * 0.1, head[1] + c), spike(-headLong * 0.24, head[1] * 0.9 + c * 0.3), spike(-headLong * 0.62, head[1] * 0.7 + c * 0.6), spike(-headLong * 0.42, head[1] * 0.1)], cells['head']!, { up: [0, 0, 1] });
      }
    });

    const { long: tailLong, wide: tailWide, fork = 0, cock = 0 } = b.tail;
    body.joint('tail', on(0, bd * 0.2));
    body.of('tail', () => {
      const back = upright + cock;
      const out = (far: number, z: number, up = 0): Point => {
        const [x, y] = on(0.02, bd * 0.16);
        return [x - (Math.cos(back) * far + Math.sin(back) * up) * U, y - (Math.sin(back) * far - Math.cos(back) * up) * U, z * U];
      };
      body.leaf(
        [
          // A shallow roof, or there is nothing to see of it from the side.
          [out(0, 0, 0.05), 0.5, 0],
          [out(0, tailWide * 0.36, -0.04), 0.2, 0],
          [out(tailLong * 0.7, tailWide * 0.5, -0.05), 0.05, 0.7],
          [out(tailLong * (1 + Math.max(0, fork)), tailWide * (fork > 0 ? 0.62 : 0.34), -0.03), fork > 0 ? 0 : 0.2, 1],
          [out(tailLong * (fork > 0 ? 0.62 : 1 - fork), 0, 0.03), 0.5, fork > 0 ? 0.62 : 1],
          [out(tailLong * (1 + Math.max(0, fork)), -tailWide * (fork > 0 ? 0.62 : 0.34), -0.03), fork > 0 ? 1 : 0.8, 1],
          [out(tailLong * 0.7, -tailWide * 0.5, -0.05), 0.95, 0.7],
          [out(0, -tailWide * 0.36, -0.04), 0.8, 0],
        ],
        cells['tail']!,
      );
    });

    const { span, broad, tip, past = 0.12, gap } = b.wing;
    // Folded, along its side, and lying a little proud of it.
    for (const side of [1, -1] as const) {
      const name = side > 0 ? 'foldR' : 'foldL';
      body.joint(name, shoulder);
      const at = (a: number, d: number, k: number, u: number, v: number): LeafCorner => {
        const wide = bw * k * (1 - 0.5 * Math.min(1, Math.abs(d) / 0.87)) + 0.016;
        return [on(a, d * bd, side * wide), u, v];
      };
      body.of(name, () =>
        body.leaf([at(0.9, 0.42, 0.82, 0, 0.2), at(0.82, -0.2, 1, 0.06, 0.8), at(0.45, -0.42, 1.03, 0.4, 1), at(0.12, -0.12, 0.8, 0.72, 0.75), at(-past, 0.24, 0.32, 1, 0.4), at(0.1, 0.5, 0.72, 0.72, 0.1), at(0.5, 0.62, 0.98, 0.35, 0)], cells['fold']!, { under: null, up: [0, 0, side] }),
      );
    }
    // Open, and made level, because that is how it flies.
    body.joint('wings', shoulder);
    const half = span / 2;
    for (const side of [1, -1] as const) {
      const name = side > 0 ? 'wingR' : 'wingL';
      const out = (a: number, z: number): Point => [shoulder[0] + a * U, shoulder[1], side * z * U];
      const root = bw * 0.5;
      const wrist = root + (half - root) * 0.42;
      const corner = (a: number, z: number): LeafCorner => [out(a, z), (z - root) / (half - root), Math.max(0, Math.min(1, (0.16 - a) / broad))];
      const [front, back] = [0.15, 0.15 - broad];
      body.joint(name, out(0, root), 'wings');
      body.joint(`${name}2`, out(front, wrist), name);
      const both = { under: cells['under']! };
      body.of(name, () => body.leaf([corner(0.04, root * 0.6), corner(front, wrist), corner(back, wrist), corner(back * 0.96, root * 0.6)], cells['wing']!, both));
      body.of(`${name}2`, () => {
        const at = (k: number): number => wrist + (half - wrist) * k;
        if (tip === 'pointed') {
          body.leaf([corner(front, wrist), corner(front * 0.7, at(0.4)), corner(front - broad * 0.62, at(1)), corner(front - broad * 0.86, at(0.62)), corner(back, at(0.2)), corner(back, wrist)], cells['wing']!, both);
          return;
        }
        if (tip === 'round') {
          body.leaf([corner(front, wrist), corner(front * 0.9, at(0.6)), corner(front - broad * 0.3, at(0.94)), corner(front - broad * 0.62, at(1)), corner(front - broad * 0.92, at(0.8)), corner(back, at(0.3)), corner(back, wrist)], cells['wing']!, both);
          return;
        }
        body.leaf([corner(front, wrist), corner(front * 0.95, at(0.5)), corner(front - broad * 0.7, at(0.42)), corner(back, at(0.2)), corner(back, wrist)], cells['wing']!, both);
        for (let i = 0; i < 6; i++) {
          if (i === gap) continue;
          const from = front * 0.95 - (broad * 0.72 * i) / 6;
          const to = front * 0.72 - broad * 0.2 * i;
          const reach = 1 - Math.abs(i - 1.6) * 0.09;
          body.leaf([corner(from, at(0.47)), corner(to, at(reach)), corner(to - broad * 0.1, at(reach * 0.98)), corner(from - broad * 0.13, at(0.4))], cells['wing']!, both);
        }
      });
    }

    if (b.swims === undefined) {
      const { long, thick, foot } = b.leg;
      for (const side of [1, -1] as const) {
        const name = side > 0 ? 'legR' : 'legL';
        const z = side * bw * 0.44;
        const x = hips[0] / U + 0.02;
        const bent = Math.min(0.12, long * 0.24);
        const top = long + bd * 0.3;
        body.leg(name, [x * U, top * U, z * U], [(x - bent) * U, long * 0.52 * U, z * U], [x * U, 0.01 * U, z * U]);
        const at = (px: number, y: number): Point => [px * U, y * U, z * U];
        body.skin([
          { at: at(x + 0.02, top), size: size([thick * 3, thick * 3.6]), joint: name },
          { at: at(x - bent, long * 0.52), size: size([thick, thick]), joint: `${name}2` },
          { at: at(x, 0.02), size: size([thick * 0.9, thick * 0.9]), joint: `${name}2` },
        ], cells['leg']!, { sides: 3, closed: false, closedAtStart: false });
        body.joint(`${name}3`, at(x, 0.01), `${name}2`);
        body.of(`${name}3`, () => {
          const toe = (tx: number, tz: number, u: number, v: number): LeafCorner => [[(x + tx * foot) * U, 0.012 * U, (z + tz * foot) * U], u, v];
          body.leaf([toe(-0.5, 0, 0, 0), toe(0.72, 0.52, 1, 0), toe(0.42, 0.12, 0.5, 0.5), toe(1, 0, 1, 1), toe(0.42, -0.12, 0.5, 0.5), toe(0.72, -0.52, 0, 1)], cells['leg']!);
        });
      }
    }
  };

  const beats = (speed: number, aloft: number): number => {
    if (aloft > 0.5) return b.beats;
    return b.goes === 'hops' ? Math.min(6, speed / Math.max(0.02, U * 0.9)) : speed / Math.max(0.02, legLong * 1.7);
  };

  const pose = (p: Pose, { time, own, speed, beat, rest, look: [yaw, pitch], alarm, interest, aloft, slope, lean }: Doing): void => {
    const J = p.hide.named;
    p.clear();
    const flying = aloft > 0.5;
    p.size[J['wings']!] = flying ? 1 : 0;
    const hidden = flying ? 0 : 1;
    p.size[J['foldR']!] = hidden;
    p.size[J['foldL']!] = hidden;
    const going = flying ? 0 : Math.min(1, speed / Math.max(0.04, U * 0.8));
    const still = rest * (1 - going) * hidden;
    const c = beat - Math.floor(beat);
    const legs = p.hide.legs;
    const headTurn = (level: number, extra = 0): void => {
      // It looks at you with one eye and then with the other. An owl has to use both.
      const aside = b.face || Math.abs(yaw) < 0.02 ? 0 : (glance(time, own, 2.3, 2) > 0 ? 0.8 : -0.8) * interest;
      const turn = b.face ? Math.max(-2.4, Math.min(2.4, yaw)) : Math.max(-1.5, Math.min(1.5, yaw + aside));
      const idle = glance(time, own, 0.8, 1) * (1 - interest * 0.7) * 0.8;
      const total = turn * Math.max(interest, 0.25) + idle;
      if (longNeck) {
        p.bend(J['neck']!, 0, total * 0.2, level * 0.5 + extra);
        p.bend(J['neck2']!, 0, total * 0.35, level * 0.2 - extra * 0.4);
        p.bend(J['head']!, 0, total * 0.45, level * 0.3 - extra * 0.6 + pitch * 0.6);
      } else {
        p.bend(J['neck']!, 0, total * 0.25, level * 0.45 + extra);
        p.bend(J['head']!, glance(time, own, 1.7, 4) * 0.25 * interest, total * 0.75, level * 0.55 - extra * 0.5 + pitch * 0.6);
      }
    };

    if (flying) {
      // Bursts of it and then none, or a few slow ones and a long glide.
      const spell = b.flies === 'bounds' ? (time * 1.5 + own * 3) % 1 : b.flies === 'glides' ? (time * 0.28 + own * 3) % 1 : 0;
      const shut = b.flies === 'bounds' && spell > 0.66;
      const gliding = b.flies === 'glides' && spell > 0.5;
      const reach = gliding ? 0.05 : b.flies === 'glides' ? 0.62 : 0.85;
      p.bend(J['root']!, lean, 0, slope - upright);
      p.bend(J['wings']!, 0, 0, upright);
      const down = Math.sin(c * Math.PI * 2);
      const after = Math.sin(c * Math.PI * 2 - 1.1);
      if (shut) {
        p.size[J['wings']!] = 0;
        p.size[J['foldR']!] = 1;
        p.size[J['foldL']!] = 1;
      }
      for (const [name, side] of [['wingR', -1], ['wingL', 1]] as const) {
        const lift = down * reach + (gliding ? 0.16 : 0.14);
        p.bend(J[name]!, side * lift, side * -0.05, 0);
        p.bend(J[`${name}2`]!, side * (after * reach * 0.62 - (gliding ? 0.06 : 0.05)), side * (0.12 + Math.max(0, -Math.cos(c * Math.PI * 2)) * 0.35 * reach), 0);
      }
      p.shift(J['root']!, 0, (-down * reach * 0.1 + (b.flies === 'bounds' ? Math.sin(spell * Math.PI) * 0.7 : 0)) * U, 0);
      // Its neck held out in front of it, or folded back onto its shoulders.
      const straight = -(neckUp - upright) + 0.06;
      if (longNeck && b.neck.folds) {
        p.bend(J['neck']!, 0, 0, 1.1);
        p.bend(J['neck2']!, 0, 0, -1.9);
        p.bend(J['head']!, 0, yaw * 0.3, upright + 0.8 - slope);
      } else {
        p.bend(J['neck']!, 0, yaw * 0.1, straight);
        if (longNeck) p.bend(J['neck2']!, 0, yaw * 0.1, 0);
        p.bend(J['head']!, 0, yaw * 0.4, upright - straight - slope * 0.7);
      }
      p.bend(J['tail']!, 0, 0, -b.tail.cock! * 0.9 || 0);
      for (const leg of legs) {
        const long = b.leg.long > 0.75;
        p.size[leg.hip] = long ? 1 : 0;
        p.bend(leg.hip, 0, 0, upright - 1.45);
        p.bend(leg.knee, 0, 0, 0.1);
      }
      p.settleAll();
      return;
    }

    // On its feet, or on the water.
    const singing = b.does === 'sings' ? still * Math.max(0, Math.min(1, Math.sin(time * 0.7 + own * 6) * 3)) * (1 - alarm) : 0;
    const pecks = b.does === 'feeds' || b.does === 'sweeps' ? Math.max(0, Math.min(1, glance(time, own, 1.7, 6) * 3)) * (1 - alarm) * (1 - interest * 0.6) : 0;
    const dip = b.does === 'feeds' ? pecks * (0.7 + 0.3 * Math.sin(time * 21)) : pecks;
    let up = 0;
    let tip = singing * 0.22 - dip * (b.does === 'sweeps' ? 0.3 : 0.62) * (1 - going) + alarm * 0.16;
    if (b.goes === 'hops' && going > 0) {
      up = Math.max(0, Math.sin(c * Math.PI * 2)) * 0.42 * legLong * 2 * going;
      tip += Math.cos(c * Math.PI * 2) * 0.14 * going;
    }
    if (b.swims !== undefined) up = -b.swims * U + Math.sin(time * 1.1 + own * 6) * 0.015 * U;
    const breath = 1 + Math.sin(time * (3 + alarm * 6) + own * 6) * 0.012;
    // Down on its feet when it is at its ease.
    const squat = b.swims === undefined ? -still * legLong * 0.14 * (1 - alarm) : 0;
    p.shift(J['root']!, 0, up + squat, 0);
    p.bend(J['root']!, 0, 0, tip);
    p.size[J['root']!] = breath;
    p.settle(J['root']!);
    // The head stays where it was and the body catches it up.
    const nod = b.goes === 'walks' && !b.face ? Math.sin(beat * Math.PI * 4) * 0.12 * going : 0;
    headTurn(-tip * 0.9, singing * 0.35 - dip * (b.does === 'sweeps' ? 1.1 : 0.75) - nod);
    if (b.does === 'sweeps' && dip > 0.3) {
      // Side to side, with its bill in the water.
      const sweep = Math.sin(time * 4.2 + own * 5) * 0.55 * dip;
      p.bend(J['neck']!, 0, sweep * 0.4, p.turn[J['neck']! * 3 + 2]!);
      p.bend(J['head']!, 0, sweep * 0.6, -0.5 * dip);
    }
    p.bend(J['tail']!, 0, 0, -tip * 0.5 - (glance(time, own, 0.5, 9) > 0.7 ? 0.2 : 0) - up * 0.6);
    legs.forEach((leg, i) => {
      const [fx, fy] = b.goes === 'hops' ? [0, up] : footfall(beat + i * 0.5, 0.58, legLong * 0.95 * going, legLong * 0.3 * going);
      p.reach(leg, leg.footAt[0] + fx, leg.footAt[1] + fy);
      const flat = J[i === 0 ? 'legR3' : 'legL3']!;
      p.bend(flat, 0, 0, -tip - p.turn[leg.hip * 3 + 2]! - p.turn[leg.knee * 3 + 2]! - Math.min(0.8, fy / (legLong * 0.3)));
    });
    p.settleAll();
  };

  return {
    // Which only just fits together. The face is another head, for a bird that has no such face.
    wants: { head: [24, 28], face: [24, 28], tail: [16, 28], coat: [28, 22], wing: [36, 16], under: [36, 16], fold: [28, 14], bill: [12, 4], leg: [4, 4], eye: [4, 4] },
    longM: (1 + b.tail.long + b.neck.long * 0.7 + b.head.long + b.bill.long) * U,
    shine: b.shine,
    paint(put, cells, rng) {
      const { body, head, fold, wing, under, tail, bill, leg, face = b.differs?.head ?? head, eye, rough } = b.coat;
      for (const [name, coat] of Object.entries({ coat: body, head, face, fold, wing, under, tail, bill, leg: () => leg })) fur(put, cells[name]!, rng.split(name), coat, rough);
      paintEye(put, cells['eye']!, eye);
    },
    build,
    beats,
    pose,
  };
}
