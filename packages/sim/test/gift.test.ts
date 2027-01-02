import { describe, expect, it } from 'vitest';
import {
  Rng,
  SIM_DT,
  arrive,
  bringIn,
  createGift,
  createRitual,
  curioAt,
  hasDiscovered,
  lookCloser,
  setPresence,
  stepRitual,
  stopLooking,
  vec3,
  type RitualState,
  type SecretDefinition,
  type WildlifeSpecies,
} from '../src/index.js';

/**
 * Something that an animal brings (see `gift.ts`).
 *
 * "After enough visits where you sat still and let it work the wrack line, the
 * fox leaves an object on the log." It was a sentence that came up by itself
 * while somebody sat still, about a log with nothing on it. So these are about
 * when it goes for one and when it does not, and that nobody is told anything
 * until they have had what there is to look at. How it goes about it on a real
 * shore is in `apps/web/test/animals.test.ts`.
 */

const FOX: WildlifeSpecies = {
  id: 'fox',
  label: 'Beach fox',
  shyness: 0.6,
  curiosity: 0.9,
  window: ['dusk', 'early-night', 'deep-night', 'pre-dawn'],
  attractedBy: ['stillness'],
  repelledBy: ['voices'],
  canPersist: true,
  investigatesObjects: false,
  traces: [],
  note: '',
  haunt: { on: 'ground', from: 'the_wrack', pace: 1.3 },
};

const BRINGS: SecretDefinition = {
  id: 'what_it_brings',
  title: 'The fox brings something',
  called: 'What is on the log',
  discovery: 'The fox leaves an object on the log.',
  telling: 'The fox put that there.',
  channels: ['wildlife-behaviour'],
  // As often as anything ever does, so that an evening is long enough.
  rarity: 1,
  oneTime: false,
  leavesEvidence: null,
  optional: true,
  gatesNothing: true,
  brought: { by: 'fox', from: 'the_wrack', to: 'the_log', things: ['spoon', 'key'] },
};

/** From the ground at the end of the log, up on to it and a step along. */
const UP = [vec3(9.4, 0, -4.4), vec3(9, 0.5, -4.2), vec3(8.6, 1, -4), vec3(8.3, 1, -3.9)] as const;
const SEAT = vec3(-1.5, 0, 0.9);

interface Evening {
  readonly brought?: number;
  /** Whether it knows them from before. */
  readonly known?: boolean;
  readonly together?: boolean;
  readonly seed?: number;
}

const made = ({ brought = 0, together = false }: Evening, individuals: Record<string, number>): RitualState =>
  createRitual({ campsiteSeed: 'shore', environmentId: 'longlight_shore', world: { wildlife: [FOX], secrets: [BRINGS] }, visitIndex: 3, walkableRadiusM: 34, familiarity: { species: {}, individuals }, brought, ...(together ? { together } : {}) });

/** An evening by the fire, with the fox come and nobody else. */
function evening(how: Evening = {}): { ritual: RitualState; fox: () => RitualState['wildlife']['animals'][number] | undefined; runs: (seconds: number, until?: () => boolean) => void; sits: (seconds: number, until?: () => boolean) => void } {
  const { known = true, seed = 4 } = how;
  // Who lives here is the campsite's and not the evening's.
  const who = bringIn(made(how, {}).wildlife, 'fox', new Rng(seed))!.individual.id;
  const ritual = made(how, known ? { [who]: 0.25 } : {});
  arrive(ritual);
  ritual.wildlife.country = {
    world: { seed: 1, amplitude: 0, obstacles: [], interactables: [], radius: 34 } as never,
    places: [{ of: 'the_wrack', x: 10, y: 0, z: 3 }, { of: 'the_log', x: 5, y: 0, z: -2.5 }, { of: 'the_log', ...UP[3], upBy: UP }],
  };
  const fox = bringIn(ritual.wildlife, 'fox', new Rng(seed))!;
  const runs = (seconds: number, until: () => boolean = () => false): void => {
    for (let t = 0; t < seconds && !until(); t += SIM_DT) {
      // It has nowhere else to be, and there is nobody else.
      if (ritual.wildlife.animals.includes(fox)) ritual.wildlife.animals.splice(0, Infinity, fox);
      if (!fox.way?.errand) fox.patienceSeconds = Infinity;
      stepRitual(ritual, SIM_DT);
    }
  };
  const sits = (seconds: number, until?: () => boolean): void => {
    setPresence(ritual, { position: SEAT, speed: 0, facing: 0 });
    runs(seconds, until);
  };
  return { ritual, fox: () => ritual.wildlife.animals.find((one) => one === fox), runs, sits };
}

const isOnTheWay = (fox: ReturnType<ReturnType<typeof evening>['fox']>): boolean => fox?.way?.errand !== undefined;

describe('something that an animal brings', () => {
  it('is brought while somebody sits still, and is there to be looked at from then on and not before', () => {
    const { ritual, sits } = evening();
    const curio = curioAt(ritual.curios, BRINGS.id)!;
    sits(1);
    expect(curio.there).toBe(false);
    expect(lookCloser(ritual, BRINGS.id)).toBeNull();
    sits(240, () => ritual.gift!.there > 0);
    expect(ritual.gift!.there).toBe(1);
    sits(0.1);
    expect(curio.there).toBe(true);
    // Nobody has been told of it.
    expect(hasDiscovered(ritual.discovery, BRINGS.id)).toBe(false);
    expect(ritual.discoveryEvents).toEqual([]);

    expect(lookCloser(ritual, BRINGS.id)).not.toBeNull();
    setPresence(ritual, { inspecting: BRINGS.id });
    for (let t = 0; t < 20; t += SIM_DT) stepRitual(ritual, SIM_DT);
    expect(hasDiscovered(ritual.discovery, BRINGS.id)).toBe(true);
    expect(ritual.discoveryEvents.at(-1)).toMatchObject({ kind: 'discovered', telling: BRINGS.telling });
    stopLooking(ritual);
  });

  it('is not told to anybody for having sat there', () => {
    const { ritual, sits } = evening({ known: false });
    sits(300);
    expect(ritual.discoveryEvents).toEqual([]);
  });

  it('is brought once in an evening, by one that knows them, for as long as there is anything left to bring', () => {
    const again = evening();
    again.sits(240, () => again.ritual.gift!.there > 0);
    again.sits(200);
    expect(again.ritual.gift!.there).toBe(1);

    const stranger = evening({ known: false });
    stranger.sits(200, () => isOnTheWay(stranger.fox()));
    expect(isOnTheWay(stranger.fox())).toBe(false);

    const second = evening({ brought: 1 });
    expect(curioAt(second.ritual.curios, BRINGS.id)!.there || second.ritual.gift!.there === 1).toBe(true);
    second.sits(240, () => second.ritual.gift!.there > 1);
    expect(second.ritual.gift!.there).toBe(2);

    const done = evening({ brought: 2 });
    done.sits(200, () => isOnTheWay(done.fox()));
    expect(isOnTheWay(done.fox())).toBe(false);
    expect(done.ritual.gift!.there).toBe(2);
  });

  it('waits for somebody who has been still for a while, and has nothing in hand', () => {
    const { ritual, fox, sits, runs } = evening();
    // On their feet, a good way from it.
    for (let t = 0; t < 120; t += 1) {
      setPresence(ritual, { position: SEAT, speed: 0.6, facing: 0 });
      runs(1);
      expect(isOnTheWay(fox()), `after ${t} s of walking about`).toBe(false);
    }
    const roasting = evening();
    roasting.sits(5);
    roasting.ritual.stage = 'roasting';
    for (let t = 0; t < 100; t += 1) {
      roasting.ritual.stage = 'roasting';
      roasting.sits(1);
      expect(isOnTheWay(roasting.fox())).toBe(false);
    }
    sits(20);
    expect(isOnTheWay(fox())).toBe(false);
    sits(240, () => isOnTheWay(fox()));
    expect(isOnTheWay(fox())).toBe(true);
  });

  it('goes nowhere with somebody at either end of it', () => {
    for (const at of [vec3(8.5, 0, -2.5), vec3(9, 0, 2)]) {
      const { ritual, fox, runs } = evening();
      setPresence(ritual, { position: at, speed: 0, facing: 0 });
      runs(150, () => isOnTheWay(fox()));
      expect(isOnTheWay(fox())).toBe(false);
    }
  });

  it('is gone with it, and has brought nothing, if somebody gives it a fright on the way', () => {
    const { ritual, fox, sits, runs } = evening();
    sits(240, () => fox()?.way?.errand?.does === 'bringing');
    expect(fox()!.way!.errand!.what).toBe('spoon');
    ritual.wildlife.animals[0]!.alarm = 1;
    runs(60, () => fox() === undefined);
    expect(fox()).toBeUndefined();
    expect(ritual.gift).toMatchObject({ there: 0, tonight: false });
    expect(curioAt(ritual.curios, BRINGS.id)!.there).toBe(false);
  });

  it('is for somebody who can come back to it, and not for a fire that each of them has a copy of', () => {
    expect(evening({ together: true }).ritual.gift).toBeNull();
    expect(curioAt(evening({ together: true }).ritual.curios, BRINGS.id)!.there).toBe(false);
  });

  it('takes no more from a memory than there is to bring, whatever is written there', () => {
    for (const [said, there] of [[0, 0], [1, 1], [2, 2], [9, 2], [-3, 0], [1.9, 1], [Number.NaN, 0]] as const) expect(createGift([BRINGS], said, undefined)!.there).toBe(there);
    expect(createGift([{ ...BRINGS, brought: undefined }], 1, undefined)).toBeNull();
  });
});
