/**
 * A sheet of small pictures of things made of triangles, drawn without a browser.
 *
 * A model is a list of triangles and a painted sheet, so a hundred lines can
 * draw one: no campsite and no hour of the day, and all of them in the time it
 * takes to ask. It is for looking at shapes.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { cross, sub, unit, type Point } from '../../apps/web/src/render/tubes.js';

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

const folder = (): string => {
  const dir = join(process.cwd(), 'artifacts', 'look');
  mkdirSync(dir, { recursive: true });
  return dir;
};

/** What something is painted from: the bytes of it, first row at the bottom. */
export interface Painted {
  readonly texels: ArrayLike<number>;
  readonly w: number;
  readonly h: number;
}

export interface Shape {
  /** Three numbers to a corner and three corners to a triangle. */
  readonly at: ArrayLike<number>;
  readonly uv: ArrayLike<number>;
  readonly color: ArrayLike<number>;
}

export interface Shot {
  /** Which way round it is seen from, and how far from above, radians. */
  readonly turn: number;
  readonly tip: number;
  /** Which corners have to be in the picture, if that is not all of them. */
  readonly near?: (corner: number) => boolean;
  /** What is to be in it, metres across and up, instead of going by how big the thing is. */
  readonly window?: readonly [left: number, right: number, low: number, high: number];
  /** How far round them, metres, there is ground to stand on. Whatever is under it is not to be seen. */
  readonly ground?: number;
}

export class Plate {
  private readonly picture: Float32Array;
  private readonly depth: Float32Array;
  private readonly w: number;
  private readonly h: number;

  constructor(
    private readonly tileW: number,
    private readonly tileH: number,
    across: number,
    down: number,
    private readonly scale = 2,
  ) {
    [this.w, this.h] = [tileW * across, tileH * down];
    this.picture = new Float32Array(this.w * this.h * 3);
    this.depth = new Float32Array(this.w * this.h).fill(-Infinity);
  }

  draw(column: number, row: number, { at, uv, color }: Shape, { texels, w: sheetW, h: sheetH }: Painted, { turn, tip, near, window, ground = 0 }: Shot): void {
    const { tileW, tileH, w, picture, depth } = this;
    const count = at.length / 3;
    const [cy, sy, cx, sx] = [Math.cos(turn), Math.sin(turn), Math.cos(tip), Math.sin(tip)];
    const points = Array.from({ length: count }, (_, i): Point => {
      const [x, y, z] = [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
      const [rx, rz] = [x * cy + z * sy, z * cy - x * sy];
      return [rx, y * cx - rz * sx, y * sx + rz * cx];
    });
    const kept = near ? points.filter((_, i) => near(i)) : points;
    const span = (of: 0 | 1): readonly [number, number] => kept.reduce<readonly [number, number]>(([low, high], p) => [Math.min(low, p[of]), Math.max(high, p[of])], [Infinity, -Infinity]);
    const [x0, x1, y0, y1] = window ?? [...span(0), ...span(1)];
    const k = Math.min((tileW * (window ? 1 : 0.82)) / (x1 - x0), (tileH * (window ? 1 : 0.82)) / (y1 - y0));
    const [ox, oy] = [column * tileW, row * tileH];
    const flat = (p: Point): Point => [tileW / 2 + (p[0] - (x0 + x1) / 2) * k, tileH / 2 - (p[1] - (y0 + y1) / 2) * k, p[2]];
    for (let y = 0; y < tileH; y++) {
      for (let x = 0; x < tileW; x++) {
        const pixel = (oy + y) * w + ox + x;
        const edge = x === 0 || y === 0;
        const shade = edge ? 0.04 : 0.1 + 0.08 * (y / tileH);
        picture.set([shade * 0.95, shade * 1.05, shade], pixel * 3);
        if (edge || !ground) continue;
        const right = (x + 0.5 - tileW / 2) / k + (x0 + x1) / 2;
        const away = ((y + 0.5 - tileH / 2) / k - (y0 + y1) / 2) / sx;
        if (Math.hypot(right, away) > ground) continue;
        picture.set([0.05, 0.038, 0.026], pixel * 3);
        depth[pixel] = away * cx;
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
      for (let y = Math.max(1, Math.floor(Math.min(pa[1], pb[1], pc[1]))); y <= Math.min(tileH - 1, Math.ceil(Math.max(pa[1], pb[1], pc[1]))); y++) {
        for (let x = Math.max(1, Math.floor(Math.min(pa[0], pb[0], pc[0]))); x <= Math.min(tileW - 1, Math.ceil(Math.max(pa[0], pb[0], pc[0]))); x++) {
          const v = ((x + 0.5 - pa[0]) * (pc[1] - pa[1]) - (pc[0] - pa[0]) * (y + 0.5 - pa[1])) / area;
          const u = ((pb[0] - pa[0]) * (y + 0.5 - pa[1]) - (x + 0.5 - pa[0]) * (pb[1] - pa[1])) / area;
          const s = 1 - u - v;
          if (u < 0 || v < 0 || s < 0) continue;
          const z = s * pa[2] + v * pb[2] + u * pc[2];
          const pixel = (oy + y) * w + ox + x;
          if (z <= depth[pixel]!) continue;
          depth[pixel] = z;
          const mixed = (of: ArrayLike<number>, size: number, i: number): number => s * of[t * size + i]! + v * of[(t + 1) * size + i]! + u * of[(t + 2) * size + i]!;
          const tx = Math.min(sheetW - 1, Math.floor(mixed(uv, 2, 0) * sheetW));
          const ty = Math.min(sheetH - 1, Math.floor(mixed(uv, 2, 1) * sheetH));
          for (let i = 0; i < 3; i++) picture[pixel * 3 + i] = linear(texels[(ty * sheetW + tx) * 4 + i]!) * mixed(color, 3, i) * light;
        }
      }
    }
  }

  /** Writes it as `artifacts/look/<name>.png`, and says where that is. */
  save(name: string): string {
    const { w, h, scale, picture } = this;
    const out = new Uint8Array(w * scale * h * scale * 3);
    for (let y = 0; y < h * scale; y++) {
      for (let x = 0; x < w * scale; x++) {
        const from = (Math.floor(y / scale) * w + Math.floor(x / scale)) * 3;
        for (let i = 0; i < 3; i++) out[(y * w * scale + x) * 3 + i] = encode(picture[from + i]!);
      }
    }
    const file = join(folder(), `${name}.png`);
    writeFileSync(file, png(out, w * scale, h * scale));
    return file;
  }
}

/** What they are painted from, side by side and this many times the size. */
export function saveSheets(name: string, sheets: readonly Painted[], scale = 4): string {
  const [w, h] = [sheets.reduce((sum, sheet) => sum + sheet.w, 0), Math.max(...sheets.map((sheet) => sheet.h))];
  const paint = new Uint8Array(w * scale * h * scale * 3);
  let left = 0;
  for (const sheet of sheets) {
    for (let y = 0; y < sheet.h * scale; y++) {
      for (let x = 0; x < sheet.w * scale; x++) {
        const from = ((sheet.h - 1 - Math.floor(y / scale)) * sheet.w + Math.floor(x / scale)) * 4;
        for (let i = 0; i < 3; i++) paint[(y * w * scale + left * scale + x) * 3 + i] = sheet.texels[from + i]!;
      }
    }
    left += sheet.w;
  }
  const file = join(folder(), `${name}.png`);
  writeFileSync(file, png(paint, w * scale, h * scale));
  return file;
}
