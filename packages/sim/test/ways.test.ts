import { describe, expect, it } from 'vitest';
import { LOCOMOTION, createPlayer, createWorld, stepPlayer, type Obstacle, type PlayerState, type WalkableWorld } from '../src/locomotion.js';
import { SIM_DT, vec3 } from '../src/types.js';
import { approachPoint, overTo, pointedAt, straightTo, wayTo } from '../src/ways.js';

/** On the flat, so that nothing is in the way but what is put there. */
const flat = (obstacles: readonly Obstacle[] = [], more: Partial<Parameters<typeof createWorld>[0]> = {}): WalkableWorld =>
  createWorld({ seed: 7, radius: 14, amplitude: 0, obstacles, ...more });
/** A row of stones, near enough together that nobody gets between them. */
const row = (x0: number, z0: number, x1: number, z1: number, radius = 0.4): Obstacle[] => {
  const many = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (radius * 1.4));
  return Array.from({ length: many + 1 }, (_, i) => ({ id: `stone-${x0}-${z0}-${i}`, x: x0 + ((x1 - x0) * i) / many, z: z0 + ((z1 - z0) * i) / many, radius }));
};
const roomAt = (world: WalkableWorld, { x, z }: { x: number; z: number }): number =>
  Math.min(Infinity, ...world.obstacles.map((o) => Math.hypot(o.x - x, o.z - z) - o.radius - LOCOMOTION.bodyRadius));

function walk(world: WalkableWorld, from: { x: number; z: number }, to: { x: number; z: number }, most = 40): { player: PlayerState; seconds: number; tightest: number } {
  const player = createPlayer(vec3(from.x, 0, from.z), 0);
  player.moveTarget = vec3(to.x, 0, to.z);
  let [seconds, tightest] = [0, Infinity];
  for (; seconds < most && player.moveTarget; seconds += SIM_DT) {
    stepPlayer(player, world, {}, SIM_DT);
    tightest = Math.min(tightest, roomAt(world, player.position));
  }
  return { player, seconds, tightest };
}
const off = (player: PlayerState, to: { x: number; z: number }): number => Math.hypot(player.position.x - to.x, player.position.z - to.z);

describe('a way there', () => {
  it('is straight wherever straight will do', () => {
    const world = flat([{ id: 'aside', x: 0, z: 2, radius: 0.5 }]);
    expect(straightTo(world, { x: -4, z: 0 }, { x: 4, z: 0 })).toBe(true);
    expect(wayTo(world, { x: -4, z: 0 }, { x: 4, z: 0 })).toEqual([{ x: 4, z: 0 }]);
  });

  it('is straight up to the thing itself, and straight away from it', () => {
    const world = flat([{ id: 'machine', x: 0, z: 0, radius: 0.6 }]);
    expect(straightTo(world, { x: -4, z: 0 }, { x: -0.7, z: 0 })).toBe(true);
    expect(straightTo(world, { x: -0.7, z: 0 }, { x: -4, z: 0.4 })).toBe(true);
    expect(straightTo(world, { x: -0.9, z: 0 }, { x: 4, z: 0 })).toBe(false);
  });

  it('goes round the inside of a corner, which going round one thing at a time does not', () => {
    // A log with a freezer at the end of it, and what is wanted straight through the join.
    const world = flat([...row(-1, 0, 3, 0), ...row(3, 0, 3, -4)]);
    const [from, to] = [{ x: 1.6, z: -2.4 }, { x: 5, z: 2.4 }];
    const { player, seconds, tightest } = walk(world, from, to);
    expect(player.moveTarget).toBeNull();
    expect(off(player, to)).toBeLessThan(0.25);
    expect(tightest).toBeGreaterThan(-0.02);
    // Round the nearer end of it, and not the whole way about.
    expect(seconds).toBeLessThan(14);
  });

  it('finds the gate in a wall, from anywhere outside it', () => {
    const gate = { x: 0, z: 3 };
    const world = flat([...row(-3, 3, -0.9, 3), ...row(0.9, 3, 3, 3), ...row(3, 3, 3, -3), ...row(3, -3, -3, -3), ...row(-3, -3, -3, 3)]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const { player, tightest } = walk(world, { x: Math.cos(a) * 7, z: Math.sin(a) * 7 }, { x: 0.5, z: -0.5 });
      expect(off(player, { x: 0.5, z: -0.5 }), `from ${i}`).toBeLessThan(0.25);
      expect(tightest, `from ${i}`).toBeGreaterThan(-0.02);
    }
    const inside = wayTo(world, { x: 0, z: -7 }, { x: 0, z: 0 });
    expect(Math.min(...inside.map((turn) => Math.hypot(turn.x - gate.x, turn.z - gate.z)))).toBeLessThan(1.2);
  });

  it('is a few places to turn, not every stride', () => {
    const world = flat([...row(-1, 0, 3, 0), ...row(3, 0, 3, -4)]);
    const turns = wayTo(world, { x: 1.6, z: -2.4 }, { x: 5, z: 2.4 });
    expect(turns.length).toBeGreaterThan(1);
    expect(turns.length).toBeLessThan(8);
    expect(turns.at(-1)).toEqual({ x: 5, z: 2.4 });
  });

  it('keeps its feet dry if it can, and wades if it cannot', () => {
    // Water beginning five metres off to the +X, and somewhere wanted along the bank past a point of it.
    const creek = flat([], { basin: { bearing: 0, distanceM: 5, depthM: 0.5, halfWidthM: 1.5 } });
    const wetted = (turns: readonly { x: number; z: number }[]): boolean => turns.some(({ x }) => x > 5.6 && x < 8);
    expect(wetted(wayTo(creek, { x: 0, z: -6 }, { x: 0, z: 6 }))).toBe(false);
    // The other side of it is the other side of it.
    const over = walk(creek, { x: 0, z: 0 }, { x: 10.5, z: 0 });
    expect(off(over.player, { x: 10.5, z: 0 })).toBeLessThan(0.25);
  });

  it('goes as far as it can toward somewhere out in deep water, and is there', () => {
    const lake = flat([], { radius: 30, basin: { bearing: 0, distanceM: 6, depthM: 0.62, deepensM: 0.3 } });
    for (const to of [{ x: 20, z: 0 }, { x: 18, z: 9 }, { x: 9.9, z: -4 }]) {
      const { player, seconds } = walk(lake, { x: -2, z: 1 }, to, 60);
      expect(player.moveTarget, 'gave up, or got there').toBeNull();
      expect(seconds).toBeLessThan(13);
      expect(player.position.x).toBeGreaterThan(8);
      expect(player.position.x).toBeLessThan(11);
      // On the way to it, and not wherever is nearest to it.
      const way = Math.atan2(to.z - 1, to.x + 2);
      expect(Math.atan2(player.position.z - 1, player.position.x + 2)).toBeCloseTo(way, 1);
    }
    // From one place on the bank to another is not by way of the middle.
    const turns = wayTo(flat(row(0, -2, 9.5, -2), { radius: 30, basin: { bearing: 0, distanceM: 6, depthM: 0.62, deepensM: 0.3 } }), { x: 5, z: -4 }, { x: 5, z: 1 });
    for (const { x } of turns) expect(x).toBeLessThan(10.5);
  });

  it('goes round what is too high to step onto, and over what is not', () => {
    const slab = (y: number): WalkableWorld => flat([], { decks: [{ x: 0, z: 0, bearing: 0, halfLong: 1, halfWide: 3, y }] });
    expect(straightTo(slab(0.3), { x: -4, z: 0 }, { x: 4, z: 0 })).toBe(true);
    expect(straightTo(slab(0.9), { x: -4, z: 0 }, { x: 4, z: 0 })).toBe(false);
    const { player } = walk(slab(0.9), { x: -4, z: 0 }, { x: 4, z: 0 });
    expect(off(player, { x: 4, z: 0 })).toBeLessThan(0.25);
  });

  it('is as near as anybody can get, to somewhere nobody can stand, and then they stop trying', () => {
    const world = flat([{ id: 'boulder', x: 4, z: 0, radius: 1.5 }]);
    const { player, seconds } = walk(world, { x: -4, z: 0 }, { x: 4, z: 0 }, 60);
    expect(player.moveTarget).toBeNull();
    expect(roomAt(world, player.position)).toBeLessThan(0.1);
    expect(seconds).toBeLessThan(9);
    expect(player.way).toBeNull();
  });

  it('is not left behind by somebody who steers for themselves, or thinks of somewhere else', () => {
    const world = flat(row(0, -3, 0, 3));
    const player = createPlayer(vec3(-4, 0, 0), 0);
    player.moveTarget = vec3(4, 0, 0);
    for (let i = 0; i < 30; i++) stepPlayer(player, world, {}, SIM_DT);
    const first = player.way;
    expect(first?.turns.length).toBeGreaterThan(1);
    // The same place asked for again is the same way there.
    player.moveTarget = vec3(4, 0, 0);
    stepPlayer(player, world, {}, SIM_DT);
    expect(player.way).toBe(first);
    player.moveTarget = vec3(-6, 0, 0);
    stepPlayer(player, world, {}, SIM_DT);
    expect(player.way?.turns).toEqual([{ x: -6, z: 0 }]);
    stepPlayer(player, world, { move: { forward: 1, strafe: 0 } }, SIM_DT);
    expect(player.way).toBeNull();
  });

  it('is the same way every time', () => {
    const make = (): WalkableWorld => flat([...row(-1, 0, 3, 0), ...row(3, 0, 3, -4)]);
    expect(wayTo(make(), { x: 1.6, z: -2.4 }, { x: 5, z: 2.4 })).toEqual(wayTo(make(), { x: 1.6, z: -2.4 }, { x: 5, z: 2.4 }));
  });
});

describe('getting to what they went for', () => {
  const thing = { id: 'radio', x: 4, z: 1, reach: 1, up: 0.5 };
  /** Which way they are looking, off which way it is, and how far below the middle of the picture. */
  const off = (player: PlayerState) => {
    const turn = Math.atan2(thing.z - player.position.z, thing.x - player.position.x) - player.facing;
    const down = Math.atan2(0.5 - LOCOMOTION.eyeHeight * player.stance, Math.hypot(thing.z - player.position.z, thing.x - player.position.x));
    return { turn: Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))), below: player.pitch - down };
  };
  const goOver = (world: WalkableWorld, seconds = 14): PlayerState => {
    const player = createPlayer(vec3(-4, 0, 0), 0);
    const intent = { target: overTo(thing, player, world) };
    for (let t = 0; t < seconds; t += SIM_DT) stepPlayer(player, world, intent, SIM_DT);
    return player;
  };

  it('ends with their eyes on it, whichever way they had to come at it', () => {
    for (const inTheWay of [[], row(2, -3, 2, 2.4), row(2, -1.5, 2, 5)]) {
      const player = goOver(flat(inTheWay));
      expect(player.moveTarget).toBeNull();
      expect(Math.hypot(player.position.x - thing.x, player.position.z - thing.z)).toBeLessThan(thing.reach);
      expect(off(player).turn).toBeLessThan(0.05);
      // In the picture, and in the part of it with no words across it.
      expect(off(player).below).toBeGreaterThan(-0.05);
      expect(off(player).below).toBeLessThan(0.25);
      // And that is the end of it.
      expect(player.goingTo).toBeNull();
    }
  });

  it('is forgotten if they go somewhere else instead', () => {
    const world = flat([]);
    const player = goOver(world, 1);
    expect(player.goingTo).not.toBeNull();
    stepPlayer(player, world, { target: vec3(-4, 0, -3) }, SIM_DT);
    expect(player.goingTo).toBeNull();
    expect(player.moveTarget).toEqual(vec3(-4, 0, -3));
  });

  it('looks where they are going until they are nearly there', () => {
    const player = goOver(flat(row(2, -3, 2, 2.4)), 2);
    expect(player.goingTo).not.toBeNull();
    expect(player.pitch).toBe(0);
    expect(Math.abs(Math.sin(player.facing - Math.atan2(player.velocity.z, player.velocity.x)))).toBeLessThan(0.2);
  });

  it('is forgotten by anybody who looks somewhere else, steers, stops or is put down somewhere', () => {
    const going = (): PlayerState => goOver(flat(), 2);
    const looked = going();
    stepPlayer(looked, flat(), { look: { yaw: 0.1, pitch: 0 } }, SIM_DT);
    expect(looked.goingTo).toBeNull();
    expect(looked.moveTarget, 'though they still go').not.toBeNull();
    const steered = going();
    stepPlayer(steered, flat(), { move: { forward: 1, strafe: 0 } }, SIM_DT);
    expect(steered.goingTo).toBeNull();
    const stopped = going();
    stopped.moveTarget = null;
    stepPlayer(stopped, flat(), {}, SIM_DT);
    expect(stopped.goingTo).toBeNull();
    const elsewhere = going();
    stepPlayer(elsewhere, flat(), { target: vec3(-6, 0, 0) }, SIM_DT);
    expect(elsewhere.goingTo).toBeNull();
  });
});

describe('where to stand to use a thing', () => {
  const radio = { id: 'radio', x: 0, z: 0, reach: 1.2 };
  const across = createPlayer(vec3(5, 0, 0));

  it('is their own side of it', () => {
    expect(approachPoint(radio, across, 0.8, flat())).toMatchObject({ x: 0.8, z: 0 });
  });

  it('is as near round from there as there is room, when something is there already', () => {
    const world = flat([{ id: 'log', x: 0.9, z: 0, radius: 0.4 }]);
    const place = approachPoint(radio, across, 0.8, world);
    expect(roomAt(world, place)).toBeGreaterThanOrEqual(0);
    expect(Math.hypot(place.x, place.z)).toBeCloseTo(0.8, 6);
    // Still this side of it.
    expect(place.x).toBeGreaterThan(0);
  });

  it('is not in the water', () => {
    const world = flat([], { basin: { bearing: 0, distanceM: 0.2, depthM: 0.5 } });
    expect(approachPoint(radio, across, 0.8, world).x).toBeLessThan(0.55);
  });

  it('is their own side of it still, if there is no room anywhere', () => {
    const world = flat([{ id: 'boulder', x: 0, z: 0, radius: 2 }]);
    expect(approachPoint(radio, across, 0.8, world)).toMatchObject({ x: 0.8, z: 0 });
  });
});

describe('pointing at the ground', () => {
  const shelf = { id: 'shelf', x: 0, z: -1.1, reach: 1.5 };
  const bench = { id: 'bench', x: 3.2, z: 0, reach: 1.2 };
  const hut = { x: 0, z: 0, bearing: 0, halfWide: 1.25, halfDeep: 1.25, top: 2.6, of: 'hut' as const };
  const world = flat([], { interactables: [shelf, bench], indoors: [hut] });
  const player = createPlayer(vec3(0, 0, 6), -Math.PI / 2);

  it('is on the way over to whatever is there, and otherwise to there', () => {
    expect(pointedAt(vec3(3, 0, 0.5), player, world)).toEqual(overTo(bench, player, world));
    expect(pointedAt(vec3(6, 0, 3), player, world)).toEqual(vec3(6, 0, 3));
  });

  it('means nothing that is the other side of a wall from there', () => {
    expect(pointedAt(vec3(0.3, 0, -0.9), player, world)).toEqual(overTo(shelf, player, world));
    // As near to it, and round the back.
    expect(pointedAt(vec3(0.3, 0, -1.6), player, world)).toEqual(vec3(0.3, 0, -1.6));
  });
});
