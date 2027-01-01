/**
 * What they made, as the passport draws it (`ui/pixel/smore.ts`).
 *
 * The drawing stands in for eight lines of a receipt, so what those said has to
 * be there to see: how it was roasted, how it was stacked, how hard it was
 * pressed and how cold it got.
 */

import { describe, expect, it } from 'vitest';
import { ANY_SMORE, PanelBuffer, SMORE, drawPlaces, drawSmore, type PanelInk, type SmoreLook } from '../src/ui/pixel/index.js';

const drawn = (look: Partial<SmoreLook>, scale = 1): PanelBuffer => {
  const buffer = new PanelBuffer(SMORE.width * scale, SMORE.height * scale);
  drawSmore(buffer, { x: 0, y: 0, width: buffer.width, height: buffer.height }, { ...ANY_SMORE, ...look });
  return buffer;
};
const rows = (buffer: PanelBuffer): readonly (readonly (PanelInk | null)[])[] =>
  Array.from({ length: buffer.height }, (_, y) => Array.from({ length: buffer.width }, (_, x) => buffer.get(x, y) ?? null));
const asText = (buffer: PanelBuffer): string => rows(buffer).map((row) => row.map((ink) => ink ?? '.').join(' ')).join('\n');
const count = (buffer: PanelBuffer, inks: readonly PanelInk[], from = 0, to = 1): number =>
  rows(buffer).slice(Math.round(from * buffer.height), Math.round(to * buffer.height)).flat().filter((ink) => ink !== null && inks.includes(ink)).length;
/** How wide it is, and how high it stands, by the ink round the edge of it. */
const size = (buffer: PanelBuffer): readonly [number, number] => {
  const inked = rows(buffer).flatMap((row, y) => row.flatMap((ink, x) => (ink === 'ink' ? [[x, y] as const] : [])));
  const [xs, ys] = [inked.map(([x]) => x), inked.map(([, y]) => y)];
  return [Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1];
};

describe('a drawing of what they made', () => {
  it('is the same one each time the book is opened, and not the next one', () => {
    const look = { crumbs: 0.5, smear: 0.4, fleckDensity: 0.3, frost: 0.6 };
    expect(asText(drawn({ ...look, seed: 7 }))).toBe(asText(drawn({ ...look, seed: 7 })));
    const all = Array.from({ length: 40 }, (_, seed) => asText(drawn({ ...look, seed: seed + 1 })));
    expect(new Set(all).size).toBe(40);
  });

  it('stands crooked if it was stacked crooked', () => {
    const [square] = size(drawn({ layerOffsets: [0, 0, 0, 0, 0] }));
    const [slid] = size(drawn({ layerOffsets: [0, 0.007, 0.012, 0.008, 0.013] }));
    const [leant] = size(drawn({ layerOffsets: [0, 0, 0, 0, 0], lean: 0.2 }));
    expect(slid).toBeGreaterThan(square + 4);
    expect(leant).toBeGreaterThan(square + 2);
  });

  it('is lower and hangs out at the sides if it was pressed hard', () => {
    const [wide, high] = size(drawn({ creamThickness: 0.023, edgeBulge: 0 }));
    const [pressed, low] = size(drawn({ creamThickness: 0.013, edgeBulge: 1 }));
    expect(low).toBeLessThanOrEqual(high - 3);
    expect(pressed).toBeGreaterThan(wide + 2);
  });

  it('is black in the middle if it burned, brown if it was toasted, and white on top if it froze', () => {
    const [kind, burnt] = [drawn({ fleckDensity: 0 }), drawn({ fleckDensity: 0.7 })];
    expect(count(burnt, ['ink'])).toBeGreaterThan(count(kind, ['ink']) + 25);
    expect(count(drawn({ brown: 0.9 }), ['paperEdge'])).toBeGreaterThan(count(drawn({ brown: 0.1 }), ['paperEdge']) + 60);
    const iced = [0, 0.4, 0.62, 0.95].map((frost) => count(drawn({ frost }), ['paperLit', 'ice'], 0, 0.45));
    // An ordinary night leaves some of it along the back, and the deep freeze covers it.
    expect(iced[1]!).toBeLessThan(iced[0]! + 25);
    expect(iced[2]!).toBeGreaterThan(iced[0]! + 15);
    expect(iced[3]!).toBeGreaterThan(iced[2]! + 90);
  });

  it('never goes over its own edge, whatever was done to it', () => {
    const wild: Partial<SmoreLook>[] = [
      { layerOffsets: [0, 0.2, 0.4, 0.2, 0.5], lean: 1.2, creamThickness: 0.05, edgeBulge: 1, crumbs: 1, smear: 1, frost: 1 },
      { layerOffsets: [0, -0.2, -0.4, -0.2, -0.5], lean: -1.2, creamThickness: 0, edgeBulge: 1, crumbs: 1, smear: 1, frost: 1 },
    ];
    for (const look of wild) {
      for (const scale of [1, 2, 3]) {
        const beyond: string[] = [];
        const [width, height] = [SMORE.width * scale, SMORE.height * scale];
        const paper = { width: 999, height: 999, fill: (x: number, y: number, w: number, h: number) => void ((x < 5 || y < 5 || x + w > 5 + width || y + h > 5 + height) && beyond.push(`${x},${y},${w},${h}`)) };
        drawSmore(paper, { x: 5, y: 5, width, height }, { ...ANY_SMORE, ...look });
        expect(beyond).toEqual([]);
      }
    }
  });

  it('leaves the outline of one where there is none yet, and nothing but that', () => {
    const page = new PanelBuffer(SMORE.width * 4 + 18, SMORE.height);
    drawPlaces(page, { x: 0, y: 0, width: page.width, height: page.height }, 'record');
    const inks = new Set(rows(page).flat());
    expect([...inks].filter((ink) => ink !== null)).toEqual(['paperShade']);
    // Four of them side by side, dotted and not drawn through.
    const [across, one] = [count(page, ['paperShade']), count(drawn({}), ['ink'])];
    expect(across / 4).toBeLessThan(one / 2);
    for (let n = 0; n < 4; n += 1) expect(rows(page).some((row) => row.slice(n * (SMORE.width + 6), n * (SMORE.width + 6) + SMORE.width).includes('paperShade'))).toBe(true);
  });
});
