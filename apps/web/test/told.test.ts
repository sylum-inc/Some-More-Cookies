/**
 * What is written over the picture, what is only read out, and what they have
 * been told already.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getEnvironment } from '@somemore/content';
import type { WayTo } from '@somemore/sim';
import { buildSnapshot } from '../src/net/memory.js';
import { seen } from '../src/scene/said.js';
import { Store, toldOf } from '../src/state/store.js';
import { worldContentFor } from '../src/state/worldContent.js';

const PASSPORT = 'some-more/passport/v1';
/** Another evening, on the same device. */
const visit = (): Store => new Store({ environmentId: 'pine_hollow', campsiteSeed: 'told', world: worldContentFor(getEnvironment('pine_hollow')!) });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
  return () => vi.unstubAllGlobals();
});

describe('what has just happened', () => {
  it('is a caption where there was something to hear, and only read out where there was something to see', () => {
    const store = visit();
    store.report('a loon, far out');
    expect(store.state).toMatchObject({ subtitle: '[a loon, far out]', seen: null, notice: null });
    store.report(seen('you pick up the rod'));
    expect(store.state).toMatchObject({ subtitle: '[a loon, far out]', seen: 'you pick up the rod', notice: null });
    // And nothing at all is not the end of what there was.
    store.report(null);
    expect(store.state).toMatchObject({ subtitle: '[a loon, far out]', seen: 'you pick up the rod' });
  });
});

describe('what came of something', () => {
  it('is written up the first time, and read out every time', () => {
    const store = visit();
    store.explain('ash', 'They will keep.');
    expect(store.state).toMatchObject({ notice: 'They will keep.', seen: null });
    store.setNotice(null);
    store.explain('ash', 'They will keep.');
    expect(store.state).toMatchObject({ notice: null, seen: 'They will keep.' });
  });

  it('is not written up on another evening either', () => {
    visit().explain('ash', 'They will keep.');
    const next = visit();
    expect(next.hasTold('ash')).toBe(true);
    next.explain('ash', 'They will keep.');
    expect(next.state.notice).toBe(null);
    // About something else, they have not been told.
    next.explain('wood laid lean-to', 'It leans on the big one.');
    expect(next.state.notice).toBe('It leans on the big one.');
  });
});

describe('what they have been told', () => {
  it('is written down once', () => {
    const store = visit();
    for (const what of ['a', 'b', 'a']) store.tellOnce(what);
    expect(toldOf(visit().state.passport)).toEqual(['a', 'b']);
  });

  it('is nothing to fall over, whatever has become of the file', () => {
    visit().tellOnce('a');
    for (const [broken, left] of [[null, []], [7, []], ['a', []], [{ 0: 'a' }, []], [['a', 4, null], ['a']]] as const) {
      const passport = JSON.parse(localStorage.getItem(PASSPORT)!) as Record<string, unknown>;
      localStorage.setItem(PASSPORT, JSON.stringify({ ...passport, told: broken }));
      const store = visit();
      expect(toldOf(store.state.passport)).toEqual(left);
      store.tellOnce('b');
      expect(toldOf(visit().state.passport)).toEqual([...left, 'b']);
    }
  });

  it('is between them and the device', () => {
    const store = visit();
    store.tellOnce('{WASD} walk {arrows} look');
    const { snapshot } = buildSnapshot({ memory: store.rememberCampsite(), deviceId: 'this-one', entry: { own: 0, lastKnownTotal: 0 } });
    expect(JSON.stringify(snapshot)).not.toMatch(/WASD|told/);
  });
});

describe('the ways there are from here', () => {
  it('are drawn again when one of them has turned or is nearer, and not for every step', () => {
    const store = visit();
    const way = (over: Partial<WayTo> = {}): WayTo => ({ id: 'gate', name: 'The gate', eighth: 2, paces: 9, ...over });
    store.setSurvey(['The gate is to your right.'], [way()]);
    const drawn = vi.fn();
    store.subscribe(drawn);
    store.setWays([way()]);
    expect(drawn).not.toHaveBeenCalled();
    for (const next of [[way({ eighth: 3 })], [way({ eighth: 3, paces: 8 })], [way({ eighth: 3, paces: 8 }), way({ id: 'post' })], []]) store.setWays(next);
    expect(drawn).toHaveBeenCalledTimes(4);
    expect(store.state.survey).toEqual(['The gate is to your right.']);
    // Put away, there are none of them left for the next time it is asked for.
    store.setSurvey(null);
    expect(store.state).toMatchObject({ survey: null, ways: [] });
  });
});
