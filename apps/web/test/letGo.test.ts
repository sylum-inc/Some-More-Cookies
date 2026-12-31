import { describe, expect, it } from 'vitest';

import { onLetGo, type HeldBy } from '../src/interaction/letGo.js';

/** As much of a page as this asks for: who is listening, and whether they hear a thing on its way down to where it happened. */
function page() {
  const listening = new Map<string, Set<(event: Event) => void>>();
  const it = {
    addEventListener: (type: string, listen: (event: Event) => void, first?: boolean) => {
      expect(first, 'before anything on the page').toBe(true);
      listening.set(type, (listening.get(type) ?? new Set()).add(listen));
    },
    removeEventListener: (type: string, listen: (event: Event) => void) => listening.get(type)?.delete(listen),
  } as unknown as Window;
  return {
    it,
    happens: (type: string, on: unknown, pointerId?: number) => {
      for (const listen of listening.get(type) ?? []) listen({ type, target: on, pointerId } as unknown as Event);
    },
    listeners: () => [...listening.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

function held(by: HeldBy) {
  const at = page();
  const ends: string[] = [];
  const stop = onLetGo((was, event) => {
    if (was(by)) ends.push(event.type);
  }, at.it);
  return { ...at, ends, stop };
}

const button = { tagName: 'BUTTON' };

describe('letting go of something that is held down', () => {
  it('is that finger coming up, wherever on the page it is by then, and no other', () => {
    const { happens, ends } = held(7);
    happens('pointerup', button, 8);
    expect(ends).toEqual([]);
    happens('pointerup', button, 7);
    happens('pointercancel', {}, 7);
    expect(ends).toEqual(['pointerup', 'pointercancel']);
  });

  it('is not one button losing the focus to the one that has just been taken hold of', () => {
    const { happens, ends } = held(1);
    happens('blur', button);
    expect(ends).toEqual([]);
  });

  it('is the window going from in front of them, whatever they were holding by', () => {
    for (const by of [1, 'key'] as const) {
      const { it: window, happens, ends } = held(by);
      happens('blur', window);
      expect(ends, String(by)).toEqual(['blur']);
    }
  });

  it('is nothing at all to somebody who is holding nothing', () => {
    for (const by of [null, undefined]) {
      const { it: window, happens, ends } = held(by);
      happens('blur', window);
      happens('pointerup', button);
      expect(ends).toEqual([]);
    }
  });

  it('leaves nobody listening afterwards', () => {
    const { listeners, stop } = held(1);
    expect(listeners()).toBe(3);
    stop();
    expect(listeners()).toBe(0);
  });
});
