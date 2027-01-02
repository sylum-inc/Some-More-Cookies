import { describe, expect, it } from 'vitest';
import { PIT } from '@somemore/sim';
import { COALS_SHEET, HEAP, PALETTE, createCoalsGeometry, dust, layBed, turnOver, type BedState } from '../src/render/coals.js';

const bed = layBed();
const blank = (): Uint8Array => new Uint8Array(COALS_SHEET ** 2 * 4);
const luma = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
const alight = (state: BedState, t = 0, swing = 1): Uint8Array => {
  const data = blank();
  turnOver(data, bed, state, t, swing);
  return data;
};
/** How bright a sheet is all told, over the texels `where` says. */
const glowing = (data: Uint8Array, where: (x: number, y: number) => boolean = () => true): number => {
  let [sum, count] = [0, 0];
  for (let y = 0; y < COALS_SHEET; y++) {
    for (let x = 0; x < COALS_SHEET; x++) {
      if (!where(x, y)) continue;
      const at = ((COALS_SHEET - 1 - y) * COALS_SHEET + x) * 4;
      sum += luma(data[at]!, data[at + 1]!, data[at + 2]!);
      count++;
    }
  }
  return sum / count;
};
const step = (data: Uint8Array, at: number): number =>
  PALETTE.findIndex(([r, g, b]) => Math.abs(r - data[at]!) < 1 && Math.abs(g - data[at + 1]!) < 1 && Math.abs(b - data[at + 2]!) < 1);

describe('the heap of coals', () => {
  const geometry = createCoalsGeometry();
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');

  it('lies inside the ring of stones, on the floor of the pit', () => {
    for (let i = 0; i < position.count; i++) {
      expect(Math.hypot(position.getX(i), position.getZ(i))).toBeLessThan(PIT.ringRadius - 0.03);
      expect(position.getY(i)).toBeGreaterThan(-0.03);
      expect(position.getY(i)).toBeLessThan(HEAP.height + 0.06);
    }
  });

  it('is the right way out', () => {
    for (let i = 0; i < position.count; i += 3) {
      const at = [0, 1, 2].map((k) => [position.getX(i + k), position.getY(i + k), position.getZ(i + k)] as const);
      const [u, v] = [1, 2].map((k) => at[k]!.map((c, axis) => c - at[0]![axis]!)) as [number[], number[]];
      const across = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      expect(across[0]! * normal.getX(i) + across[1]! * normal.getY(i) + across[2]! * normal.getZ(i)).toBeGreaterThan(0);
    }
  });

  it('costs less than one tree', () => {
    expect(position.count / 3).toBeLessThan(900);
  });

  it('is the same heap every time', () => {
    expect(createCoalsGeometry().getAttribute('position').array).toEqual(position.array);
  });
});

describe('what is alight in it', () => {
  it('is nothing at all when it is out', () => {
    expect(glowing(alight({ emberTemp: 14, ashCover: 0 }))).toBe(0);
  });

  it('is more the hotter it is, all the way up', () => {
    const heats = [220, 300, 380, 460, 540, 620, 700, 780, 860].map((emberTemp) => glowing(alight({ emberTemp, ashCover: 0 }, 0, 0)));
    heats.slice(1).forEach((now, i) => expect(now).toBeGreaterThan(heats[i]!));
  });

  it('is hottest in the middle', () => {
    const data = alight({ emberTemp: 600, ashCover: 0 }, 0, 0);
    const out = (x: number, y: number): number => Math.hypot(x + 0.5 - 20, y + 0.5 - 20) / 18;
    const within = (from: number, to: number) => (x: number, y: number) => x < 40 && y < 40 && out(x, y) >= from && out(x, y) < to;
    expect(glowing(data, within(0, 0.4))).toBeGreaterThan(glowing(data, within(0.7, 1)) * 1.3);
  });

  it('shows through a dusting of ash, and hardly at all once it is banked', () => {
    const under = (ashCover: number): number => glowing(alight({ emberTemp: 620, ashCover }, 0, 0));
    expect(under(0.3)).toBeGreaterThan(under(0) * 0.85);
    expect(under(0.85)).toBeLessThan(under(0) * 0.45);
    // There is heat still under it, which is the point of banking one.
    expect(under(0.85)).toBeGreaterThan(under(0) * 0.05);
  });

  it('comes and goes slowly, a step at a time', () => {
    const [before, after, later] = [10, 10 + 1 / 12, 12].map((t) => alight({ emberTemp: 620, ashCover: 0.1 }, t));
    let moved = 0;
    for (let at = 0; at < before!.length; at += 4) {
      expect(Math.abs(step(after!, at) - step(before!, at))).toBeLessThanOrEqual(1);
      if (step(later!, at) !== step(before!, at)) moved++;
    }
    expect(moved).toBeGreaterThan(200);
  });

  it('holds still for somebody who has turned flicker down', () => {
    expect(alight({ emberTemp: 620, ashCover: 0.1 }, 3, 0)).toEqual(alight({ emberTemp: 620, ashCover: 0.1 }, 90, 0));
  });
});

describe('what it is made of', () => {
  it('goes grey as the ash goes over it', () => {
    const [clean, half, banked] = [0, 0.5, 1].map((ashCover) => {
      const data = blank();
      dust(data, bed, ashCover);
      return glowing(data);
    });
    expect(half!).toBeGreaterThan(clean!);
    expect(banked!).toBeGreaterThan(half! * 1.5);
  });
});
