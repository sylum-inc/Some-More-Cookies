/**
 * The animals, on one sheet, without starting the game.
 *
 *   npm run look:models -- shore_fox kit_fox
 *   npm run look:models -- loonwater_narrows
 *   npm run look:models -- all --brief
 *
 * `--brief` is two pictures of each, settled and in a hurry, and four kinds to a row.
 *
 * A model is a list of triangles and a painted sheet, so a hundred lines can
 * draw one: no browser, no campsite and no hour of the day, and all of them in
 * the time it takes to ask. It is for looking at shapes. How one looks where it
 * lives is what `npm run look` is for.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { ENVIRONMENTS } from '@somemore/content';
import { Body, Pose, type Doing } from '../../apps/web/src/render/animalMaker.js';
import { ANIMALS } from '../../apps/web/src/render/animalModels.js';
import { AnimalSheet } from '../../apps/web/src/render/animalSheet.js';
import { cross, sub, unit, type Point } from '../../apps/web/src/render/tubes.js';

const [TILE_W, TILE_H, SCALE] = [176, 132, 2];

const STILL: Doing = { time: 3.3, own: 0.37, speed: 0, beat: 0, aloft: 0, rest: 1, look: [0, 0], alarm: 0, interest: 0.8, slope: 0, lean: 0 };

interface View {
  readonly turn: number;
  readonly tip: number;
  readonly doing: Partial<Doing>;
  /** Only so much of it, from the front. */
  readonly close?: boolean;
}

const EVERY: readonly View[] = [
  { turn: -0.75, tip: 0.18, doing: {} },
  { turn: 0, tip: 0.08, doing: { rest: 0, speed: -1, beat: 0.1 } },
  { turn: 0, tip: 0.08, doing: { rest: 0, speed: -1, beat: 0.35 } },
  { turn: 2.5, tip: 0.35, doing: { rest: 0, speed: 0 } },
  { turn: -1.25, tip: 0.05, doing: { look: [0.2, 0] }, close: true },
  { turn: -0.6, tip: 0.3, doing: { rest: 0, speed: -2, aloft: 1, beat: 0.2 } },
];

const linear = (v: number): number => (v / 255) ** 2.2;
const encode = (v: number): number => Math.max(0, Math.min(255, Math.round(Math.max(0, v) ** (1 / 2.2) * 255)));

function png(data: Uint8Array, w: number, h: number): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(data.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length);
    head.write(type, 4);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])));
    return Buffer.concat([head, body, tail]);
  };
  const size = Buffer.alloc(13);
  size.writeUInt32BE(w);
  size.writeUInt32BE(h, 4);
  size.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', size), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function main(): void {
  const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
  const ids = [
    ...new Set(
      (wanted.length ? wanted : ['all']).flatMap((word) => {
        if (word === 'all') return Object.keys(ANIMALS);
        const camp = ENVIRONMENTS.find(({ id }) => id === word);
        return camp ? camp.wildlife.map(({ id }) => id).filter((id) => ANIMALS[id]) : [word];
      }),
    ),
  ];
  const brief = process.argv.includes('--brief');
  const views = brief ? [EVERY[0]!, EVERY[5]!] : EVERY;
  const abreast = brief ? 4 : 1;
  const [w, h] = [TILE_W * views.length * abreast, TILE_H * Math.ceil(ids.length / abreast)];
  const picture = new Float32Array(w * h * 3);
  const depth = new Float32Array(w * h).fill(-Infinity);
  const sheet = new AnimalSheet(ids.length);

  ids.forEach((id, n) => {
    const [row, left] = [Math.floor(n / abreast), (n % abreast) * views.length];
    const model = ANIMALS[id];
    if (!model) throw new Error(`There is no ${id}. There is ${Object.keys(ANIMALS).join(', ')}.`);
    const cells = sheet.cells(id, model);
    const body = new Body(sheet.page);
    model.build(body, cells, 0);
    const hide = body.hide();
    const pose = new Pose(hide);
    const count = hide.goesWith.length;
    const at = new Float32Array(count * 3);
    const texels = sheet.texture.image.data as Uint8Array;
    console.log(`${id}: ${count / 3} triangles, ${hide.joints.length} joints, ${model.longM.toFixed(2)} m`);

    views.forEach((view, column) => {
      // -1 is an amble for something this size, and -2 as fast as it goes.
      const own = view.doing.speed === -1 ? Math.sqrt(model.longM) * 1.1 : view.doing.speed === -2 ? 8 : (view.doing.speed ?? 0);
      model.pose(pose, { ...STILL, ...view.doing, speed: own });
      pose.write(at);
      const [cy, sy, cx, sx] = [Math.cos(view.turn), Math.sin(view.turn), Math.cos(view.tip), Math.sin(view.tip)];
      const seen = (i: number): Point => {
        const [x, y, z] = [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
        const [rx, rz] = [x * cy + z * sy, z * cy - x * sy];
        return [rx, y * cx - rz * sx, y * sx + rz * cx];
      };
      const points = Array.from({ length: count }, (_, i) => seen(i));
      const head = hide.named['head'];
      const near = view.close && head !== undefined ? points.filter((_, i) => hide.goesWith[i]! === head) : points;
      const [x0, x1] = [Math.min(...near.map((p) => p[0])), Math.max(...near.map((p) => p[0]))];
      const [y0, y1] = [Math.min(...near.map((p) => p[1])), Math.max(...near.map((p) => p[1]))];
      const k = Math.min((TILE_W * 0.82) / (x1 - x0), (TILE_H * 0.82) / (y1 - y0));
      const [ox, oy] = [(left + column) * TILE_W, row * TILE_H];
      const flat = (p: Point): Point => [TILE_W / 2 + (p[0] - (x0 + x1) / 2) * k, TILE_H / 2 - (p[1] - (y0 + y1) / 2) * k, p[2]];
      for (let y = 0; y < TILE_H; y++) {
        for (let x = 0; x < TILE_W; x++) {
          const edge = x === 0 || y === 0;
          const shade = edge ? 0.04 : 0.1 + 0.08 * (y / TILE_H);
          picture.set([shade * 0.95, shade * 1.05, shade], ((oy + y) * w + ox + x) * 3);
        }
      }
      for (let t = 0; t < count; t += 3) {
        const [a, b, c] = [points[t]!, points[t + 1]!, points[t + 2]!];
        const normal = unit(cross(sub(b, a), sub(c, a)));
        if (normal[2] <= 0) continue;
        const light = 0.42 + 0.95 * Math.max(0, normal[0] * -0.42 + normal[1] * 0.72 + normal[2] * 0.55) + 0.18 * Math.max(0, normal[1]);
        const [pa, pb, pc] = [flat(a), flat(b), flat(c)];
        const area = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pc[0] - pa[0]) * (pb[1] - pa[1]);
        if (Math.abs(area) < 1e-6) continue;
        for (let y = Math.max(1, Math.floor(Math.min(pa[1], pb[1], pc[1]))); y <= Math.min(TILE_H - 1, Math.ceil(Math.max(pa[1], pb[1], pc[1]))); y++) {
          for (let x = Math.max(1, Math.floor(Math.min(pa[0], pb[0], pc[0]))); x <= Math.min(TILE_W - 1, Math.ceil(Math.max(pa[0], pb[0], pc[0]))); x++) {
            const v = ((x + 0.5 - pa[0]) * (pc[1] - pa[1]) - (pc[0] - pa[0]) * (y + 0.5 - pa[1])) / area;
            const u = ((pb[0] - pa[0]) * (y + 0.5 - pa[1]) - (x + 0.5 - pa[0]) * (pb[1] - pa[1])) / area;
            const s = 1 - u - v;
            if (u < 0 || v < 0 || s < 0) continue;
            const z = s * pa[2] + v * pb[2] + u * pc[2];
            const pixel = (oy + y) * w + ox + x;
            if (z <= depth[pixel]!) continue;
            depth[pixel] = z;
            const mixed = (of: Float32Array, size: number, i: number): number => s * of[t * size + i]! + v * of[(t + 1) * size + i]! + u * of[(t + 2) * size + i]!;
            const tx = Math.min(sheet.page.w - 1, Math.floor(mixed(hide.uv, 2, 0) * sheet.page.w));
            const ty = Math.min(sheet.page.h - 1, Math.floor(mixed(hide.uv, 2, 1) * sheet.page.h));
            for (let i = 0; i < 3; i++) picture[pixel * 3 + i] = linear(texels[(ty * sheet.page.w + tx) * 4 + i]!) * mixed(hide.color, 3, i) * light;
          }
        }
      }
    });
  });

  const out = new Uint8Array(w * SCALE * h * SCALE * 3);
  for (let y = 0; y < h * SCALE; y++) {
    for (let x = 0; x < w * SCALE; x++) {
      const from = (Math.floor(y / SCALE) * w + Math.floor(x / SCALE)) * 3;
      for (let i = 0; i < 3; i++) out[(y * w * SCALE + x) * 3 + i] = encode(picture[from + i]!);
    }
  }
  const dir = join(process.cwd(), 'artifacts', 'look');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'models.png');
  writeFileSync(file, png(out, w * SCALE, h * SCALE));
  // And the sheet they are painted from, four times the size.
  const { w: sw, h: sh } = sheet.page;
  const texels = sheet.texture.image.data as Uint8Array;
  const paint = new Uint8Array(sw * 4 * sh * 4 * 3);
  for (let y = 0; y < sh * 4; y++) {
    for (let x = 0; x < sw * 4; x++) {
      const from = ((sh - 1 - Math.floor(y / 4)) * sw + Math.floor(x / 4)) * 4;
      for (let i = 0; i < 3; i++) paint[(y * sw * 4 + x) * 3 + i] = texels[from + i]!;
    }
  }
  writeFileSync(join(dir, 'models-sheet.png'), png(paint, sw * 4, sh * 4));
  console.log(`${file}, and models-sheet.png beside it`);
}

main();
