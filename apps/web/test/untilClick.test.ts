/** A tap waits for its click, so that a thing that was pressed hears about it before anybody has moved. */

import { describe, expect, it } from 'vitest';
import { UntilClick } from '../src/interaction/untilClick.js';

/** A page whose pictures come when they are asked for. */
function page() {
  let next = 0;
  const wanted = new Map<number, FrameRequestCallback>();
  return {
    requestAnimationFrame: (then: FrameRequestCallback): number => {
      wanted.set(++next, then);
      return next;
    },
    cancelAnimationFrame: (id: number): void => void wanted.delete(id),
    pictures(times: number): void {
      for (let i = 0; i < times; i += 1) {
        const due = [...wanted.values()];
        wanted.clear();
        for (const then of due) then(0);
      }
    },
    get waiting(): number {
      return wanted.size;
    },
  };
}

describe('a tap', () => {
  it('is acted on when the click has been, and not when the finger came up', () => {
    const it = page();
    const tap = new UntilClick(it);
    const went: string[] = [];
    tap.keep(() => went.push('over there'), true);
    it.pictures(3);
    expect(went).toEqual([]);
    tap.settle();
    expect(went).toEqual(['over there']);
    // Once, however many pictures there are after that.
    it.pictures(20);
    tap.settle();
    expect(went).toEqual(['over there']);
    expect(it.waiting).toBe(0);
  });

  it('does not wait for a click that is never coming', () => {
    const it = page();
    const tap = new UntilClick(it);
    const went: string[] = [];
    tap.keep(() => went.push('one'), true);
    it.pictures(8);
    expect(went).toEqual(['one']);
    // A second finger, with a thumb already on the pad, is told of as having come up and nothing else.
    tap.keep(() => went.push('two'), false);
    expect(went).toEqual(['one', 'two']);
    expect(it.waiting).toBe(0);
  });

  it('is not lost to another one straight after it', () => {
    const it = page();
    const tap = new UntilClick(it);
    const went: string[] = [];
    tap.keep(() => went.push('one'), true);
    tap.keep(() => went.push('two'), true);
    tap.settle();
    expect(went).toEqual(['one', 'two']);
  });
});
