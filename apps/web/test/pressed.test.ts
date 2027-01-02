/**
 * What is between the pages of the Passport: a permit with sand in its fold,
 * and a station with where it is on the dial and a sprig of heather.
 *
 * What they look like has been looked at. What is asked here is whether that
 * is what somebody gets, whatever page it is on and whenever they open it.
 */

import { describe, expect, it } from 'vitest';

import { ENVIRONMENTS } from '@somemore/content';
import { measureText } from '../src/render/bitmapFont.js';
import { widthOf } from '../src/render/handwriting.js';
import { PRESSED, PanelBuffer, drawPressed, type PanelInk, type PressedThing } from '../src/ui/pixel/index.js';
import { pressedIn } from '../src/ui/Passport.js';

/** Everything that any campsite's file says is in there. */
const ALL = pressedIn(
  Object.fromEntries(ENVIRONMENTS.map(({ id, secrets }) => [id, { environmentId: id, secrets: secrets.map(({ id: secretId }) => ({ secretId })) }])) as unknown as Parameters<typeof pressedIn>[0],
);

/** One of them, drawn `scale` times as big in a page that has room round it. */
function drawn(thing: PressedThing, scale = 1): { on: PanelBuffer; all: { x: number; y: number; ink: PanelInk }[] } {
  const { width, height } = PRESSED[thing.of];
  const on = new PanelBuffer(width * scale + 20, height * scale + 20);
  drawPressed(on, { x: 10, y: 10, width: width * scale, height: height * scale }, thing);
  const all: { x: number; y: number; ink: PanelInk }[] = [];
  for (let y = 0; y < on.height; y += 1) {
    for (let x = 0; x < on.width; x += 1) {
      const ink = on.get(x, y);
      if (ink) all.push({ x: x - 10, y: y - 10, ink });
    }
  }
  return { on, all };
}

describe('what is between the pages', () => {
  it('is a permit for somewhere and a station, out of two campsites’ files', () => {
    expect(ALL.map(({ id }) => id).sort()).toEqual(['ff_the_dance_band', 'ls_boot_in_the_planks']);
    for (const { said } of ALL) expect(said).toMatch(/^[A-Z].*\.$/);
  });

  for (const { id, thing } of ALL) {
    it(`is the same whenever it is opened, and as large as it is wanted: ${id}`, () => {
      const { width, height } = PRESSED[thing.of];
      const { on, all } = drawn(thing);
      expect(all.length).toBeGreaterThan(300);
      expect(all.filter(({ x, y }) => x < 0 || y < 0 || x >= width || y >= height)).toEqual([]);
      expect(drawn(thing).all).toEqual(all);
      // Three times as large it is the same one, each dot of it three by three.
      const large = drawn(thing, 3).on;
      for (let y = 0; y < height * 3; y += 1) for (let x = 0; x < width * 3; x += 1) if (large.get(10 + x, 10 + y) !== on.get(10 + Math.floor(x / 3), 10 + Math.floor(y / 3))) throw new Error(`another dot at ${x}, ${y}`);
    });
  }

  it('has the sand still in the fold', () => {
    const permit = drawn(ALL.find(({ thing }) => thing.of === 'permit')!.thing).all;
    const sand = permit.filter(({ ink }) => ink === 'amber');
    expect(sand.length).toBeGreaterThan(60);
    // The fold is across the middle of it. The rest has come out along the other one, and from under it.
    expect(sand.filter(({ y }) => Math.abs(y - 28) <= 5).length / sand.length).toBeGreaterThan(0.75);
  });

  it('has room for what is written on it', () => {
    for (const { id, thing } of ALL) {
      if (thing.of === 'permit') {
        const words = thing.to.split(' ');
        expect(words.length, `${id}: the sheet has a line for each of two words`).toBe(2);
        for (const word of words) expect(6 + measureText(word.toUpperCase()).width, `${id}: “${word}” goes over the edge of it`).toBeLessThan(68);
      } else {
        // The heather begins at 86.
        expect(measureText(thing.called, { proportional: true }).width, `${id}: its name is in the heather`).toBeLessThan(86);
        expect(widthOf('yours', thing.dial), `${id}: where it is goes past the end of its line`).toBeLessThan(82);
      }
    }
  });
});
