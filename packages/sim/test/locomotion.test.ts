import { describe, expect, it } from 'vitest';
import {
  bearingFromFire,
  createPlayer,
  createWorld,
  distanceFromFire,
  eyePosition,
  focused,
  footing,
  LOCOMOTION,
  lookDirection,
  reachable,
  setDownSpot,
  STEP_UP_M,
  stepPlayer,
  terrainHeight,
  terrainNormal,
  wayRound,
  type MoveIntent,
  type PlayerState,
  type WalkableWorld,
} from '../src/locomotion.js';
import { SIM_DT, vec3 } from '../src/types.js';
import { bankDistance } from '../src/locomotion.js';
import { angleDelta } from '../src/math.js';
import { approachPoint } from '../src/ways.js';

const WORLD: WalkableWorld = createWorld({
  seed: 1234,
  radius: 12,
  obstacles: [
    { id: 'fire', x: 0, z: 0, radius: 0.55, soft: true },
    { id: 'machine', x: -2.75, z: 1.75, radius: 0.6 },
    { id: 'stump', x: 1.42, z: 1.32, radius: 0.3 },
  ],
  interactables: [
    { id: 'fire', x: 0, z: 0, reach: 1.3 },
    { id: 'woodpile', x: 1.7, z: -0.9, reach: 1.0 },
    { id: 'machine', x: -2.75, z: 1.75, reach: 1.4 },
    { id: 'stump', x: 1.42, z: 1.32, reach: 0.9 },
  ],
});

function walk(player: PlayerState, intent: MoveIntent, seconds: number, world = WORLD): PlayerState {
  const steps = Math.round(seconds / SIM_DT);
  for (let i = 0; i < steps; i++) stepPlayer(player, world, intent, SIM_DT);
  return player;
}

describe('terrain', () => {
  it('is flat in the clearing so the fire and the player stand level', () => {
    for (const [x, z] of [[0, 0], [1, 1], [2, -2], [3, 0]] as const) {
      expect(Math.abs(terrainHeight(x, z, 1234))).toBeLessThan(1e-9);
    }
  });

  it('undulates further out', () => {
    let variation = 0;
    for (let i = 0; i < 40; i++) {
      const angle = (i / 40) * Math.PI * 2;
      variation += Math.abs(terrainHeight(Math.cos(angle) * 12, Math.sin(angle) * 12, 1234));
    }
    expect(variation / 40).toBeGreaterThan(0.05);
  });

  it('is continuous — no cliffs between adjacent samples', () => {
    let worst = 0;
    for (let x = -14; x <= 14; x += 0.25) {
      for (let z = -14; z <= 14; z += 2) {
        const a = terrainHeight(x, z, 99);
        const b = terrainHeight(x + 0.25, z, 99);
        worst = Math.max(worst, Math.abs(a - b));
      }
    }
    expect(worst).toBeLessThan(0.2);
  });

  it('is deterministic and seed-dependent', () => {
    expect(terrainHeight(8, 5, 1)).toBe(terrainHeight(8, 5, 1));
    expect(terrainHeight(8, 5, 1)).not.toBe(terrainHeight(8, 5, 2));
  });

  it('produces normalised normals pointing upward', () => {
    for (const [x, z] of [[0, 0], [7, 3], [-11, 6]] as const) {
      const n = terrainNormal(x, z, 5);
      expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 5);
      expect(n.y).toBeGreaterThan(0.5);
    }
  });
});

describe('walking', () => {
  it('starts still', () => {
    const player = createPlayer(vec3(2, 0, 1));
    expect(player.speed).toBe(0);
    expect(player.moveTarget).toBeNull();
  });

  it('walks toward a tapped point and stops there', () => {
    // Open ground: tapping into a stump is the collision test's job, not this one.
    const player = createPlayer(vec3(3, 0, -3));
    walk(player, { target: vec3(5, 0, -5) }, 8);
    expect(Math.hypot(player.position.x - 5, player.position.z + 5)).toBeLessThan(0.3);
    expect(player.moveTarget).toBeNull();
    expect(player.speed).toBeLessThan(0.1);
  });

  it('turns to face where it is walking', () => {
    const player = createPlayer(vec3(3, 0, 0), 0);
    walk(player, { target: vec3(3, 0, 4) }, 3);
    // Heading toward +Z means a facing near +PI/2.
    expect(Math.abs(player.facing - Math.PI / 2)).toBeLessThan(0.4);
  });

  it('walks at a campsite amble, never a sprint', () => {
    // Around the clearing rather than through the fire, which slows you on purpose.
    const player = createPlayer(vec3(6, 0, -6));
    walk(player, { target: vec3(-6, 0, -6) }, 4);
    expect(player.speed).toBeGreaterThan(0.5);
    expect(player.speed).toBeLessThanOrEqual(LOCOMOTION.walkSpeed + 0.01);
  });

  it('accepts direct steering', () => {
    const player = createPlayer(vec3(4, 0, 0), 0);
    walk(player, { move: { forward: 1, strafe: 0 } }, 2);
    expect(player.position.x).toBeGreaterThan(4.5);
  });

  it('direct steering overrides a stale tap', () => {
    const player = createPlayer(vec3(4, 0, 0), 0);
    stepPlayer(player, WORLD, { target: vec3(-4, 0, 0) }, SIM_DT);
    expect(player.moveTarget).not.toBeNull();
    stepPlayer(player, WORLD, { move: { forward: 1, strafe: 0 } }, SIM_DT);
    expect(player.moveTarget).toBeNull();
  });

  it('records distance walked', () => {
    const player = createPlayer(vec3(5, 0, -5));
    walk(player, { target: vec3(-5, 0, -5) }, 12);
    expect(player.distanceWalked).toBeGreaterThan(6);
  });

  it('walking into the fire is slowed but not blocked outright', () => {
    // The soft obstacle is deliberate: heat and hesitation, not a wall.
    const past = createPlayer(vec3(6, 0, -6), Math.PI);
    walk(past, { move: { forward: 1, strafe: 0 } }, 8);
    const through = createPlayer(vec3(6, 0, 0), Math.PI);
    walk(through, { move: { forward: 1, strafe: 0 } }, 8);
    expect(through.distanceWalked).toBeLessThan(past.distanceWalked - 0.2);
    // In among the stones of it, which a wall would have kept them out of.
    expect(through.position.x).toBeLessThan(0.55);
  });

  it('and nobody who only wants the other side of it is walked into it', () => {
    const player = createPlayer(vec3(6, 0, 0));
    const intent: MoveIntent = { target: vec3(-6, 0, 0) };
    let nearest = Infinity;
    for (let t = 0; t < 12; t += SIM_DT) {
      stepPlayer(player, WORLD, intent, SIM_DT);
      nearest = Math.min(nearest, Math.hypot(player.position.x, player.position.z));
    }
    expect(Math.hypot(player.position.x + 6, player.position.z)).toBeLessThan(0.3);
    expect(nearest).toBeGreaterThan(WORLD.obstacles.find(({ id }) => id === 'fire')!.radius + LOCOMOTION.bodyRadius);
  });

  it('follows the ground', () => {
    const player = createPlayer(vec3(0, 0, 0));
    walk(player, { target: vec3(11, 0, 3) }, 14);
    expect(player.position.y).toBeCloseTo(
      terrainHeight(player.position.x, player.position.z, WORLD.seed, WORLD.amplitude),
      6,
    );
  });

  it('is deterministic', () => {
    const a = walk(createPlayer(vec3(4, 0, 2)), { target: vec3(-3, 0, -1) }, 6);
    const b = walk(createPlayer(vec3(4, 0, 2)), { target: vec3(-3, 0, -1) }, 6);
    expect(a.position).toEqual(b.position);
    expect(a.facing).toBe(b.facing);
  });
});

describe('looking', () => {
  it('applies yaw and pitch', () => {
    const player = createPlayer(vec3(2, 0, 0), 0);
    stepPlayer(player, WORLD, { look: { yaw: 0.5, pitch: 0.2 } }, SIM_DT);
    expect(player.facing).toBeCloseTo(0.5, 5);
    expect(player.pitch).toBeCloseTo(0.2, 5);
  });

  it('clamps pitch so the view never flips over', () => {
    const player = createPlayer(vec3(2, 0, 0));
    for (let i = 0; i < 100; i++) stepPlayer(player, WORLD, { look: { yaw: 0, pitch: 0.3 } }, SIM_DT);
    expect(player.pitch).toBeLessThanOrEqual(LOCOMOTION.maxPitch);
    for (let i = 0; i < 200; i++) stepPlayer(player, WORLD, { look: { yaw: 0, pitch: -0.3 } }, SIM_DT);
    expect(player.pitch).toBeGreaterThanOrEqual(LOCOMOTION.minPitch);
  });

  it('wraps yaw rather than growing without bound', () => {
    const player = createPlayer(vec3(2, 0, 0));
    for (let i = 0; i < 400; i++) stepPlayer(player, WORLD, { look: { yaw: 0.2, pitch: 0 } }, SIM_DT);
    expect(player.facing).toBeGreaterThanOrEqual(0);
    expect(player.facing).toBeLessThan(Math.PI * 2);
  });

  /*
   * A delta describes a movement that already happened. Holding one across
   * every fixed step of a frame turns the player once per step, so one drag of
   * a thumb turns you as far as the renderer is slow — at 60 fps that is one
   * step and invisible, and under a software renderer it is dozens. The caller
   * was clearing it *after* `advance` returned, which is after all of them.
   */
  it('spends a look delta on the step that applies it', () => {
    const player = createPlayer(vec3(2, 0, 0), 0);
    const intent: MoveIntent = { look: { yaw: 0.5, pitch: 0.1 } };
    for (let i = 0; i < 12; i += 1) stepPlayer(player, WORLD, intent, SIM_DT);
    expect(player.facing).toBeCloseTo(0.5, 5);
    expect(player.pitch).toBeCloseTo(0.1, 5);
    expect(intent.look).toEqual({ yaw: 0, pitch: 0 });
  });

  /*
   * A held key is the opposite: a rate, applied every step, so that turning
   * takes the same time on a fast machine and a slow one.
   */
  it('is not undone by a walk they are on, up to where that ends', () => {
    const player = createPlayer(vec3(0, 0, 3), 0);
    const intent: MoveIntent = { target: vec3(5, 0, 3) };
    for (let i = 0; i < 60; i += 1) stepPlayer(player, WORLD, intent, SIM_DT);
    // Off along +x, and facing that way. Then they look round at something behind them.
    expect(player.facing).toBeCloseTo(0, 2);
    intent.look = { yaw: 2, pitch: 0 };
    let steps = 0;
    for (; player.moveTarget !== null && steps < 600; steps += 1) stepPlayer(player, WORLD, intent, SIM_DT);
    expect(player.position.x, 'and they went on walking').toBeGreaterThan(4.5);
    expect(player.facing).toBeCloseTo(2, 5);

    // The next walk is another one, and they face the way they are going on it.
    for (let i = 0; i < 90; i += 1) stepPlayer(player, WORLD, i === 0 ? { target: vec3(0, 0, 3) } : {}, SIM_DT);
    expect(Math.abs(angleDelta(player.facing, Math.PI))).toBeLessThan(0.05);
  });

  it('turns at a rate for as long as a look key is held', () => {
    const player = createPlayer(vec3(2, 0, 0), 0);
    const intent: MoveIntent = { lookRate: { yaw: 1.8, pitch: 0 } };
    // One second of held key, at the fixed timestep.
    for (let i = 0; i < 60; i += 1) stepPlayer(player, WORLD, intent, SIM_DT);
    expect(player.facing).toBeCloseTo(1.8, 2);

    // Twice as many half-length steps is the same turn, which is the whole
    // point of a rate.
    const other = createPlayer(vec3(2, 0, 0), 0);
    for (let i = 0; i < 120; i += 1) stepPlayer(other, WORLD, { lookRate: { yaw: 1.8, pitch: 0 } }, SIM_DT / 2);
    expect(other.facing).toBeCloseTo(player.facing, 5);
  });

  it('stops turning when the rate goes to zero', () => {
    const player = createPlayer(vec3(2, 0, 0), 0);
    for (let i = 0; i < 30; i += 1) stepPlayer(player, WORLD, { lookRate: { yaw: 1.8, pitch: 0 } }, SIM_DT);
    const held = player.facing;
    for (let i = 0; i < 60; i += 1) stepPlayer(player, WORLD, { lookRate: { yaw: 0, pitch: 0 } }, SIM_DT);
    expect(player.facing).toBe(held);
  });

  it('produces a unit look direction', () => {
    const player = createPlayer(vec3(2, 0, 0), 1.1);
    player.pitch = -0.4;
    const d = lookDirection(player);
    expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 6);
  });
});

describe('collision', () => {
  it('cannot walk through the machine', () => {
    const player = createPlayer(vec3(-1, 0, 1.75));
    walk(player, { target: vec3(-4.5, 0, 1.75) }, 10);
    const distance = Math.hypot(player.position.x + 2.75, player.position.z - 1.75);
    expect(distance).toBeGreaterThanOrEqual(0.6 + LOCOMOTION.bodyRadius - 0.02);
  });

  it('slides around an obstacle rather than sticking to it', () => {
    const player = createPlayer(vec3(-2.75, 0, 4));
    walk(player, { target: vec3(-2.75, 0, -1) }, 12);
    // Blocked head-on, it should still have made progress past the machine.
    expect(player.position.z).toBeLessThan(3.5);
  });

  it('the fire pushes back softly instead of stopping dead', () => {
    const player = createPlayer(vec3(2.2, 0, 0));
    walk(player, { target: vec3(0, 0, 0) }, 8);
    const distance = distanceFromFire(player);
    expect(distance).toBeGreaterThan(0.5);
    expect(distance).toBeLessThan(1.4);
  });

  it('stays inside the campsite', () => {
    const player = createPlayer(vec3(0, 0, 0));
    walk(player, { target: vec3(400, 0, 400) }, 40);
    expect(Math.hypot(player.position.x, player.position.z)).toBeLessThanOrEqual(WORLD.radius);
  });

  it('never ends up inside a hard obstacle from any approach', () => {
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const player = createPlayer(vec3(-2.75 + Math.cos(angle) * 3, 0, 1.75 + Math.sin(angle) * 3));
      walk(player, { target: vec3(-2.75, 0, 1.75) }, 10);
      const distance = Math.hypot(player.position.x + 2.75, player.position.z - 1.75);
      expect(distance, `approach angle ${i}`).toBeGreaterThan(0.6);
    }
  });
});

describe('stillness and disturbance', () => {
  it('walking disturbs', () => {
    const player = createPlayer(vec3(6, 0, 0));
    walk(player, { target: vec3(-6, 0, 0) }, 3);
    expect(player.disturbance).toBeGreaterThan(0.4);
    expect(player.stillnessSeconds).toBe(0);
  });

  it('standing still banks stillness — the mechanic wildlife reads', () => {
    const player = createPlayer(vec3(4, 0, 0));
    walk(player, { target: vec3(2, 0, 0) }, 4);
    walk(player, {}, 30);
    expect(player.disturbance).toBeLessThan(0.08);
    expect(player.stillnessSeconds).toBeGreaterThan(20);
  });

  it('noise breaks stillness even without moving', () => {
    const player = createPlayer(vec3(4, 0, 0));
    walk(player, {}, 20);
    expect(player.stillnessSeconds).toBeGreaterThan(10);
    walk(player, { noise: 1 }, 1);
    expect(player.stillnessSeconds).toBe(0);
  });

  it('disturbance rises fast and falls slow', () => {
    const player = createPlayer(vec3(4, 0, 0));
    walk(player, { noise: 1 }, 0.5);
    const peak = player.disturbance;
    expect(peak).toBeGreaterThan(0.7);
    walk(player, {}, 0.5);
    expect(player.disturbance).toBeGreaterThan(peak * 0.5);
  });
});

describe('reach', () => {
  it('offers what is within arm’s reach, nearest first', () => {
    const player = createPlayer(vec3(1.9, 0, -0.7), 0);
    const results = reachable(player, WORLD);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]!.interactable.id).toBe('woodpile');
  });

  it('offers nothing when standing in the open', () => {
    const player = createPlayer(vec3(9, 0, 9));
    expect(reachable(player, WORLD)).toHaveLength(0);
    expect(focused(player, WORLD)).toBeNull();
  });

  it('prefers what the player is looking at over what is merely nearest', () => {
    // Between the stump and the fire, looking at the fire.
    const player = createPlayer(vec3(0.95, 0, 0.85), Math.atan2(-0.85, -0.95));
    expect(focused(player, WORLD)?.id).toBe('fire');
  });

  it('respects a facing arc', () => {
    const world = createWorld({
      seed: 1,
      interactables: [{ id: 'panel', x: 2, z: 0, reach: 2, arc: 0.5 }],
    });
    const facing = createPlayer(vec3(0, 0, 0), 0);
    expect(reachable(facing, world)).toHaveLength(1);
    const turnedAway = createPlayer(vec3(0, 0, 0), Math.PI);
    expect(reachable(turnedAway, world)).toHaveLength(0);
  });

  it('an approach point stands beside a thing, not on top of it', () => {
    const player = createPlayer(vec3(5, 0, 0));
    const point = approachPoint({ id: 'machine', x: -2.75, z: 1.75, reach: 1.4 }, player);
    const distance = Math.hypot(point.x + 2.75, point.z - 1.75);
    expect(distance).toBeCloseTo(0.85, 5);
  });
});

describe('camera support', () => {
  it('puts the eye at head height above the ground', () => {
    const player = createPlayer(vec3(8, 0, 4));
    player.position.y = terrainHeight(8, 4, WORLD.seed, WORLD.amplitude);
    const eye = eyePosition(player);
    expect(eye.y - player.position.y).toBeCloseTo(LOCOMOTION.eyeHeight, 2);
  });

  it('lowers the eye when seated, and takes a moment doing it', () => {
    /*
     * The easing is the point, not an implementation detail.
     *
     * Posture used to be a boolean the eye read directly, so sitting moved the
     * camera between two heights within a frame. That is a cut, and cuts are
     * what made this game read as a slideshow of screens rather than one place.
     * So the eye follows a stance that eases, and this asserts both halves: it
     * has not jumped on the frame the flag was set, and it does arrive.
     */
    const player = createPlayer(vec3(2, 0, 0));
    const world = WORLD;
    const standing = eyePosition(player).y;

    player.seated = true;
    expect(eyePosition(player).y, 'posture snapped instead of easing').toBeCloseTo(standing, 5);

    for (let i = 0; i < 120; i += 1) stepPlayer(player, world, {}, SIM_DT);
    const seated = eyePosition(player).y;
    expect(seated).toBeLessThan(standing);
    expect(seated - player.position.y).toBeCloseTo(LOCOMOTION.eyeHeight * LOCOMOTION.seatedStance, 2);
  });

  it('kneels lower than it sits, and stands back up when the work is done', () => {
    // Kneeling is what replaced the anchored roasting camera: the body buys
    // the close framing that the camera used to take.
    const player = createPlayer(vec3(2, 0, 0));
    const world = WORLD;

    for (let i = 0; i < 120; i += 1) stepPlayer(player, world, { kneel: true }, SIM_DT);
    const knelt = eyePosition(player).y - player.position.y;
    expect(knelt).toBeCloseTo(LOCOMOTION.eyeHeight * LOCOMOTION.kneelingStance, 2);
    expect(knelt).toBeLessThan(LOCOMOTION.eyeHeight * LOCOMOTION.seatedStance);

    for (let i = 0; i < 120; i += 1) stepPlayer(player, world, { kneel: false }, SIM_DT);
    expect(eyePosition(player).y - player.position.y).toBeCloseTo(LOCOMOTION.eyeHeight, 2);
  });

  it('bobs only while walking', () => {
    const still = createPlayer(vec3(4, 0, 0));
    walk(still, {}, 2);
    const before = still.bobPhase;
    walk(still, {}, 2);
    expect(still.bobPhase).toBe(before);
  });

  it('reports bearing and distance from the fire', () => {
    const player = createPlayer(vec3(0, 0, 2));
    expect(bearingFromFire(player)).toBeCloseTo(Math.PI / 2, 5);
    expect(distanceFromFire(player)).toBeCloseTo(2, 5);
  });
});

describe('being sent somewhere', () => {
  it('spends a tap on the step that takes it', () => {
    const player = createPlayer(vec3(4, 0, 0), Math.PI);
    const intent: MoveIntent = { target: vec3(4, 0, 3) };
    stepPlayer(player, WORLD, intent, SIM_DT);
    expect(player.moveTarget).toMatchObject({ x: 4, z: 3 });

    // They change their mind, and the tap is not still standing there to
    // change it back. It was, and it took them off the table and the machine.
    intent.move = { forward: 1, strafe: 0 };
    walk(player, intent, 0.2);
    expect(player.moveTarget).toBeNull();
    intent.move = { forward: 0, strafe: 0 };
    walk(player, intent, 2);
    expect(player.moveTarget).toBeNull();
    expect(player.speed).toBeLessThan(0.01);
  });

  it('turns to face the way there, unless their eyes are on something', () => {
    for (const watching of [false, true]) {
      const player = createPlayer(vec3(4, 0, 0), 0);
      walk(player, { target: vec3(4, 0, 3), watching }, 1.2);
      expect(player.position.z).toBeGreaterThan(0.8);
      expect(Math.abs(player.facing)).toBeCloseTo(watching ? 0 : Math.PI / 2, 1);
    }
  });

  it('goes round whatever is in between, from anywhere, and touches none of it', () => {
    const jobs = [
      { of: { x: 1.42, z: 1.32 }, goal: { x: 1.42 + 0.48, z: 1.32 + 0.45 } },
      { of: { x: -2.75, z: 1.75 }, goal: { x: -2.75 + 1.7, z: 1.75 + 1.02 } },
    ];
    for (const { of, goal } of jobs) {
      // And from squarely behind it, where there is nothing to slide along: they
      // stood against the far side of the stump with their feet going.
      const behind = Math.atan2(of.z - goal.z, of.x - goal.x);
      for (const bearing of [behind, ...Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2)]) {
        const start = { x: of.x + Math.cos(bearing) * 1.9, z: of.z + Math.sin(bearing) * 1.9 };
        const room = (p: { x: number; z: number }) =>
          Math.min(...WORLD.obstacles.map((o) => Math.hypot(p.x - o.x, p.z - o.z) - o.radius - LOCOMOTION.bodyRadius));
        if (room(start) < 0.06) continue;

        const player = createPlayer(vec3(start.x, 0, start.z), bearing);
        const intent: MoveIntent = { target: vec3(goal.x, 0, goal.z) };
        let closest = Infinity;
        let steps = 0;
        for (; steps < 900; steps++) {
          stepPlayer(player, WORLD, intent, SIM_DT);
          closest = Math.min(closest, room(player.position));
          if (!player.moveTarget) break;
        }
        const from = `from ${Math.round((bearing * 180) / Math.PI)}° round (${of.x}, ${of.z})`;
        expect(Math.hypot(player.position.x - goal.x, player.position.z - goal.z), from).toBeLessThan(0.3);
        expect(steps * SIM_DT, from).toBeLessThan(7);
        // A shoulder brushed on the way past, and nothing leant on.
        expect(closest, from).toBeGreaterThan(-0.012);
      }
    }
  });

  it('heads straight there with nothing in the way, or when it is against the thing itself', () => {
    expect(wayRound({ x: 4, z: 4 }, { x: 4, z: -4 }, WORLD.obstacles)).toMatchObject({ x: 4, z: -4 });
    const against = { x: -2.75 + 0.7, z: 1.75 };
    expect(wayRound({ x: 1, z: 3.4 }, against, WORLD.obstacles)).toMatchObject(against);
  });

  it('goes round what it is going to stand beside, where that is on the far side of it', () => {
    // A finch went to the lee of a boulder by way of the middle of the boulder.
    const [boulder, goal, at] = [{ id: 'boulder', x: 0, z: 0, radius: 0.95 }, { x: 1.1, z: 0 }, { x: -2.4, z: 0.1 }];
    let nearest = Infinity;
    for (let i = 0; i < 300 && Math.hypot(goal.x - at.x, goal.z - at.z) > 0.03; i++) {
      const to = wayRound(at, goal, [boulder]);
      const far = Math.hypot(to.x - at.x, to.z - at.z);
      const step = Math.min(0.03, far) / far;
      at.x += (to.x - at.x) * step;
      at.z += (to.z - at.z) * step;
      nearest = Math.min(nearest, Math.hypot(at.x, at.z));
    }
    expect(Math.hypot(goal.x - at.x, goal.z - at.z)).toBeLessThan(0.031);
    expect(nearest).toBeGreaterThan(boulder.radius);
  });
});

describe('things to stand on', () => {
  // On the flat, so that every height is the deck's own.
  const flat = (decks: WalkableWorld['decks']) => createWorld({ seed: 1234, radius: 12, amplitude: 0, ...(decks ? { decks } : {}) });
  const north = -Math.PI / 2;

  it('is stepped up onto and off again, a step at a time', () => {
    const world = flat([{ x: 0, z: 0, bearing: north, halfLong: 1, halfWide: 1, y: 0.4 }]);
    const player = createPlayer(vec3(0, 0, 3), north);
    let [last, most, top] = [0, 0, 0];
    for (let i = 0; i < 6 / SIM_DT; i++) {
      stepPlayer(player, world, { move: { forward: 1, strafe: 0 } }, SIM_DT);
      most = Math.max(most, Math.abs(player.position.y - last));
      top = Math.max(top, (last = player.position.y));
    }
    expect(top).toBeCloseTo(0.4, 5);
    expect(player.position.z).toBeLessThan(-1.2);
    expect(player.position.y).toBeCloseTo(0, 5);
    // A cut is what it looks like when it is all at once.
    expect(most).toBeLessThan(0.05);
  });

  it('is in the way when it is higher than a step, and is slid along', () => {
    const world = flat([{ x: 0, z: 0, bearing: 0, halfLong: 2, halfWide: 1, y: STEP_UP_M + 0.2 }]);
    const player = createPlayer(vec3(-1, 0, 3), north);
    walk(player, { move: { forward: 1, strafe: 0.4 } }, 4, world);
    expect(player.position.z).toBeGreaterThanOrEqual(1 - 1e-6);
    expect(player.position.x).toBeGreaterThan(-0.2);
    expect(player.position.y).toBe(0);
  });

  it('slopes, and is rounded', () => {
    const ramp = flat([{ x: 0, z: 0, bearing: 0, halfLong: 2, halfWide: 1, y: 0, rise: 0.1 }]);
    expect(footing(ramp, 1.5, 0)).toBeCloseTo(0.15);
    // Under the ground at its low end, where the ground is what there is.
    expect(footing(ramp, -1.5, 0)).toBe(0);
    const whale = flat([{ x: 0, z: 0, bearing: 0.7, halfLong: 3, halfWide: 2, y: 0.8, round: 0.9 }]);
    expect(footing(whale, 0, 0)).toBeCloseTo(0.8);
    expect(footing(whale, Math.cos(0.7) * 2.8, Math.sin(0.7) * 2.8)).toBeLessThan(0.05);
    expect(footing(whale, 0, 0, -0.2)).toBe(0);
  });

  it('is a heap of whatever shape it is, and the ground past the edge of it', () => {
    // A ridge that runs east, easy up one side and steep down the other.
    const heap = [-3, 0, 3].map((x) => [[x, 0, -2], [x, 0.9, 0], [x, 0, 1]] as const);
    const world = flat([{ x: 0, z: -0.5, bearing: 0, halfLong: 3, halfWide: 1.5, y: 0.9, heap }]);
    for (const [x, z, y] of [[0, 0, 0.9], [-2.9, 0, 0.9], [1.3, -1, 0.45], [-1.7, 0.5, 0.45], [2, -1.999, 0], [0, 1.2, 0], [3.1, 0, 0]] as const) expect(footing(world, x, z), `${x}, ${z}`).toBeCloseTo(y, 2);
    // Over it and down the other side, and never a step in the air or through the top of it.
    const player = createPlayer(vec3(0.4, 0, 3), north);
    let [last, most, top] = [0, 0, 0];
    for (let i = 0; i < 6 / SIM_DT; i++) {
      stepPlayer(player, world, { move: { forward: 1, strafe: 0 } }, SIM_DT);
      most = Math.max(most, Math.abs(player.position.y - last));
      top = Math.max(top, (last = player.position.y));
    }
    expect(player.position.z).toBeLessThan(-2.2);
    expect(top).toBeCloseTo(0.9, 1);
    expect(most).toBeLessThan(0.05);
  });
});

describe('setting a thing down', () => {
  const standing = (x: number, z: number, facing: number, pitch: number, world = WORLD): PlayerState => {
    const player = createPlayer(vec3(x, footing(world, x, z), z), facing);
    player.pitch = pitch;
    return player;
  };
  const from = (player: PlayerState, spot: { x: number; z: number }): number =>
    Math.hypot(spot.x - player.position.x, spot.z - player.position.z);

  it('puts it where they are looking, or as far that way as they can lean', () => {
    for (const [pitch, far] of [[-0.85, 1.58 / Math.tan(0.85)], [-0.8, 1.58 / Math.tan(0.8)], [-0.2, 1.6], [0, 1.6], [0.5, 1.6]] as const) {
      const player = standing(5, -4, -0.4, pitch);
      const spot = setDownSpot(player, WORLD);
      expect(from(player, spot), `looking ${pitch}`).toBeCloseTo(far, 5);
      expect(Math.atan2(spot.z - player.position.z, spot.x - player.position.x)).toBeCloseTo(-0.4, 5);
    }
  });

  it('never puts it inside anything, or in the water, or out past the fence', () => {
    const basin = { bearing: 0, distanceM: 6, depthM: 0.4 };
    const lake = createWorld({ seed: 77, radius: 9, obstacles: WORLD.obstacles, basin });
    let tried = 0;
    for (const world of [WORLD, lake]) {
      for (let x = -8; x <= 8; x += 1.37) {
        for (let z = -8; z <= 8; z += 1.37) {
          const inside = world.obstacles.some((thing) => Math.hypot(x - thing.x, z - thing.z) < thing.radius + LOCOMOTION.bodyRadius);
          if (inside || Math.hypot(x, z) > world.radius || (world.basin && bankDistance(world.basin, x, z) < 0.1)) continue;
          for (let facing = 0; facing < 6.2; facing += 0.7) {
            const player = standing(x, z, facing, -0.5, world);
            const spot = setDownSpot(player, world);
            tried += 1;
            const where = `from ${x.toFixed(1)}, ${z.toFixed(1)} facing ${facing.toFixed(1)}`;
            expect(from(player, spot), where).toBeLessThan(1.61);
            expect(Math.hypot(spot.x, spot.z), where).toBeLessThanOrEqual(world.radius);
            for (const thing of world.obstacles) {
              expect(Math.hypot(spot.x - thing.x, spot.z - thing.z), `${thing.id}, ${where}`).toBeGreaterThan(thing.radius);
            }
            if (world.basin) expect(bankDistance(world.basin, spot.x, spot.z), where).toBeGreaterThan(0);
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(1000);
  });

  it('will have it on a boardwalk over the water', () => {
    const basin = { bearing: 0, distanceM: 4, depthM: 0.4 };
    const world = createWorld({
      seed: 77, radius: 12, basin, decks: [{ x: 6, z: 0, bearing: 0, halfLong: 3, halfWide: 0.6, y: 0.2 }],
    });
    const player = standing(4.5, 0, 0, -0.6, world);
    const spot = setDownSpot(player, world);
    expect(bankDistance(basin, spot.x, spot.z)).toBeLessThan(0);
    expect(footing(world, spot.x, spot.z)).toBeCloseTo(0.2, 5);
  });
});
