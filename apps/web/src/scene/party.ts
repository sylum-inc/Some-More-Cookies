/**
 * One kind of animal, however many of them have come, and what each is up to.
 *
 * The simulation has the one animal and says where it is and which way it is
 * facing. Whatever else there is of a flock does as that one does, a moment
 * later and a step to one side, which is most of what a flock is.
 *
 * What it is standing on moves with every picture. How it is holding itself is
 * worked out a dozen times a second and kept until the next, which is how often
 * anything this shape was ever worked out.
 */

import * as THREE from 'three';
import {
  Rng,
  angleDelta,
  animalFooting,
  approach,
  clamp,
  hashString,
  type Vec3,
  type WildlifeAnimal,
  type WildlifeCountry,
  type WildlifeHaunt,
} from '@somemore/sim';
import { Body, Pose, glance, type AnimalModel, type Hide } from '../render/animalMaker.js';
import type { AnimalSheet } from '../render/animalSheet.js';
import type { Point } from '../render/tubes.js';

/** How far any of it ever gets from where it is standing, against how long it is: a wing, mostly. */
export const REACHES = 1.6;
/** How long a pose is kept, seconds. */
const HELD_S = 1 / 13;
/** How far round it can turn its head, and how far up, radians. */
const NECK = [1.35, 0.7] as const;
/** What a moment has in it: when, where, which way, how steeply, and whether it is in the air. */
const MOMENT = 7;
const MOMENTS = 512;
/** How many different ones of a kind are made. Any more of them than that and the first comes round again. */
const KINDS_OF_EACH = 3;

/** One of them. */
interface Member {
  readonly hide: Hide;
  readonly pose: Pose;
  /** Every corner of it as it is holding itself, standing at nothing. */
  readonly held: Float32Array;
  readonly eyes: { at: Point; out: Point }[];
  /** Which corner of the whole party is its first. */
  readonly first: number;
  readonly own: number;
  /** How long after the first of them it does anything, seconds. */
  readonly lag: number;
  readonly size: number;
  /** Which way it stands against the way the first does, once it has nothing to do. */
  readonly turned: number;
  /** Where it is against where the first of them is, and where it would like to be. */
  readonly beside: Vec3;
  readonly seat: Vec3;
  hasFlown: boolean;
  readonly at: Vec3;
  facing: number;
  steep: number;
  lean: number;
  aloft: number;
  rest: number;
  speed: number;
  beat: number;
  look: [number, number];
  posed: number;
}

/** Somebody looking: where from, and what it is they can see by. */
export interface Viewer {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Kinds that are the same animal every time are made once and kept. */
export type Hides = Map<string, Hide>;

/**
 * How much bigger than life. Two hundred and forty lines is four of them to a
 * wren across a clearing, and four lines of wren is a stone. The smaller it is
 * the more it is helped, and nothing as long as a squirrel is helped at all.
 */
export const largerThanLife = (longM: number): number => clamp((0.5 / longM) ** 0.42, 1, 1.75);

/** What a resident is known by, of what could be told from across a clearing. */
const SMALL = 'noticeably smaller than the others';
const DARK = 'unusually dark markings';

export class Party {
  readonly geometry = new THREE.BufferGeometry();
  readonly model: AnimalModel;
  readonly members: Member[] = [];
  readonly haunt: WildlifeHaunt;
  /** Where the first of them has been, and when: as many rows of `MOMENT` as there is room for, round and round. */
  private readonly moments = new Float64Array(MOMENTS * MOMENT);
  private head = 0;
  private known = 0;
  private clock = 0;
  private readonly goal: Vec3 = { x: Infinity, y: 0, z: 0 };
  private readonly corners: Float32Array;

  constructor(
    readonly animal: WildlifeAnimal,
    id: string,
    model: AnimalModel,
    sheet: AnimalSheet,
    hides: Hides,
    private readonly country: WildlifeCountry,
  ) {
    this.model = model;
    this.haunt = animal.species.haunt ?? { on: 'ground', pace: 1 };
    const rng = new Rng(hashString(animal.individual.id));
    const { haunt } = this;
    const inLine = haunt.passes === true && haunt.flies === true;
    const count = haunt.many ?? 1;
    let first = 0;
    for (let i = 0; i < count; i++) {
      const which = i % KINDS_OF_EACH;
      const key = `${id}/${which}`;
      let hide = hides.get(key);
      if (!hide) {
        const body = new Body(sheet.page);
        model.build(body, sheet.cells(id, model), which);
        hide = body.hide();
        hides.set(key, hide);
      }
      const corners = hide.goesWith.length;
      const alone = i === 0;
      this.members.push({
        hide,
        pose: new Pose(hide),
        held: new Float32Array(corners * 3),
        eyes: hide.eyes.map(({ at, out }) => ({ at, out })),
        first,
        own: inLine ? 0.5 : rng.next(),
        lag: alone ? 0 : inLine ? i * 0.23 : 0.1 + rng.next() * 0.3 + i * 0.05,
        size: largerThanLife(model.longM) * (alone && animal.individual.markings === SMALL ? 0.84 : 1) * rng.range(0.95, 1.05),
        turned: alone || inLine ? 0 : rng.range(-0.8, 0.8),
        beside: { x: 0, y: 0, z: 0 },
        seat: { x: 0, y: 0, z: 0 },
        hasFlown: false,
        at: { ...animal.position },
        facing: animal.facing,
        steep: 0,
        lean: 0,
        aloft: animal.aloft,
        rest: 0,
        speed: 0,
        beat: haunt.hides && haunt.passes ? 0 : inLine ? 0 : rng.next(),
        look: [0, 0],
        posed: -Infinity,
      });
      first += corners;
    }
    this.corners = new Float32Array(first * 3);
    const [uv, color, normal] = [new Float32Array(first * 2), new Float32Array(first * 3), new Float32Array(first * 3)];
    for (const { hide, first: from } of this.members) {
      uv.set(hide.uv, from * 2);
      color.set(from === 0 && animal.individual.markings === DARK ? hide.color.map((v) => v * 0.62) : hide.color, from * 3);
    }
    // Lit by the way each face turns out to lie. This is only for the sun's shadow to be moved along.
    for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
    const { geometry } = this;
    geometry.setAttribute('position', new THREE.BufferAttribute(this.corners, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.boundingSphere = new THREE.Sphere();
    this.standAbout(rng);
  }

  /** Where the rest of them keep to, if it is somewhere against the first of them and not somewhere of its own. */
  private standAbout(rng: Rng): void {
    const { haunt, members } = this;
    const basin = this.country.world.basin;
    const apart = Math.max(0.34, this.model.longM * (haunt.on === 'ground' ? 1.7 : 1.9));
    const byWater = basin && (haunt.on === 'shallows' || haunt.on === 'water' || haunt.by === 'shore');
    members.forEach((member, i) => {
      if (i === 0 || haunt.on === 'perch') return;
      const { seat } = member;
      if (haunt.on === 'air') {
        // One behind another they are already, by as long as each of them waits.
        Object.assign(seat, haunt.passes ? { x: 0, y: 0.05 * (i % 2), z: 0 } : { x: rng.range(-1.2, 1.2), y: rng.range(-0.3, 0.7), z: rng.range(-1.2, 1.2) });
      } else if (byWater) {
        // Strung out along the edge of it, and no further in or out.
        const along = Math.ceil(i / 2) * (i % 2 === 0 ? -1 : 1) * apart * rng.range(0.85, 1.3);
        const past = rng.range(-0.3, 0.3) * apart;
        const [cos, sin] = [Math.cos(basin.bearing), Math.sin(basin.bearing)];
        Object.assign(seat, { x: cos * past - sin * along, z: sin * past + cos * along });
      } else {
        const [round, far] = [i * 2.4 + rng.range(-0.5, 0.5), apart * Math.sqrt(i) * rng.range(0.9, 1.3)];
        Object.assign(seat, { x: Math.cos(round) * far, z: Math.sin(round) * far });
      }
      Object.assign(member.beside, seat);
    });
  }

  /** Finds the rest of them somewhere to sit near where the first of them is going to. */
  private sitAbout(): void {
    const { way, position } = this.animal;
    const to = way?.stretches[way.stretches.length - 1]?.to ?? way?.post ?? position;
    if (to.x === this.goal.x && to.z === this.goal.z) return;
    const first = this.goal.x === Infinity;
    Object.assign(this.goal, to);
    const free = this.country.places
      .filter((place) => place.of === this.haunt.by && place.trunk === undefined && !place.wet && Math.hypot(place.x - to.x, place.z - to.z) > 0.2)
      .sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y, a.z - to.z) - Math.hypot(b.x - to.x, b.y - to.y, b.z - to.z));
    this.members.forEach((member, i) => {
      if (i === 0) return;
      const place = free[i - 1];
      member.hasFlown = false;
      Object.assign(member.seat, place ? { x: place.x - to.x, y: place.y - to.y, z: place.z - to.z } : { x: 0.3 * i, y: 0, z: 0 });
      if (first) Object.assign(member.beside, member.seat);
    });
  }

  /** What the first of them was doing this long ago. */
  private before(lag: number): { x: number; y: number; z: number; facing: number; steep: number; aloft: number } {
    const { moments } = this;
    const then = this.clock - lag;
    let i = this.head;
    for (let n = 1; n < this.known; n++) {
      if (moments[i * MOMENT]! <= then) break;
      i = (i + MOMENTS - 1) % MOMENTS;
    }
    const next = i === this.head ? i : (i + 1) % MOMENTS;
    const [a, b] = [i * MOMENT, next * MOMENT];
    const t = moments[b]! > moments[a]! ? clamp((then - moments[a]!) / (moments[b]! - moments[a]!), 0, 1) : 0;
    const mixed = (k: number): number => moments[a + k]! + (moments[b + k]! - moments[a + k]!) * t;
    return { x: mixed(1), y: mixed(2), z: mixed(3), facing: moments[a + 4]! + angleDelta(moments[a + 4]!, moments[b + 4]!) * t, steep: mixed(5), aloft: mixed(6) };
  }

  /** Keeps up with the simulation, by this many seconds. */
  follow(dt: number, viewer: Viewer): void {
    const { animal, haunt, members, moments } = this;
    const { position: p } = animal;
    this.clock += dt;
    this.head = this.known === 0 ? 0 : (this.head + 1) % MOMENTS;
    this.known = Math.min(MOMENTS, this.known + 1);
    moments.set([this.clock, p.x, p.y, p.z, animal.facing, animal.steep, animal.aloft], this.head * MOMENT);
    if (haunt.on === 'perch' && members.length > 1) this.sitAbout();
    for (const member of members) this.move(member, dt, viewer);

    let reach = 0;
    for (const { at, size } of members) reach = Math.max(reach, Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z) + size * this.model.longM * REACHES);
    this.geometry.boundingSphere!.set(new THREE.Vector3(p.x, p.y, p.z), reach);
    this.geometry.getAttribute('position').needsUpdate = true;
  }

  private move(m: Member, dt: number, viewer: Viewer): void {
    const { animal, haunt, country, model } = this;
    const first = m.lag === 0;
    const now = first ? { ...animal.position, facing: animal.facing, steep: animal.steep, aloft: animal.aloft } : this.before(m.lag);
    const was = { ...m.at };
    const turning = angleDelta(m.facing, now.facing);

    if (first) Object.assign(m.at, animal.position);
    else {
      if (haunt.on === 'perch') {
        if (now.aloft > 0.5) m.hasFlown = true;
        const rate = now.aloft > 0.5 ? 2.2 : m.hasFlown ? 14 : 0;
        for (const axis of ['x', 'y', 'z'] as const) m.beside[axis] = approach(m.beside[axis], m.seat[axis], rate, dt);
      }
      m.at.x = now.x + m.beside.x;
      m.at.z = now.z + m.beside.z;
      if (haunt.on === 'perch' || haunt.on === 'air') m.at.y = now.y + m.beside.y;
      else {
        // Round whatever is standing where it would have been.
        if (now.aloft < 0.3 && haunt.on === 'ground') {
          for (const thing of country.world.obstacles) {
            const [dx, dz] = [m.at.x - thing.x, m.at.z - thing.z];
            const [far, room] = [Math.hypot(dx, dz) || 1e-3, thing.radius + model.longM * 0.3];
            if (far < room) [m.at.x, m.at.z] = [thing.x + (dx / far) * room, thing.z + (dz / far) * room];
          }
        }
        m.at.y = haunt.on === 'water' ? now.y : now.y + animalFooting(country.world, haunt, m.at).y - animalFooting(country.world, haunt, now).y;
      }
    }

    const moved = Math.hypot(m.at.x - was.x, m.at.y - was.y, m.at.z - was.z);
    // Put somewhere is not gone somewhere.
    const speed = dt > 0 && moved < 2 ? moved / dt : 0;
    m.speed = approach(m.speed, speed, 12, dt);
    m.aloft = now.aloft;
    m.rest = approach(m.rest, m.speed < 0.05 && m.aloft < 0.5 ? 1 : 0, m.speed < 0.05 ? 3 : 14, dt);
    m.facing = now.facing;
    m.steep = now.steep;
    const banks = m.aloft > 0.5 && dt > 0 ? clamp(Math.atan((m.speed * turning) / dt / 9.8), -1.1, 1.1) : 0;
    m.lean = approach(m.lean, banks, 5, dt);
    m.beat += model.beats(m.speed, m.aloft) * dt;

    if (this.clock - m.posed >= HELD_S) {
      this.hold(m, viewer);
      m.posed = this.clock;
    }
    this.put(m);
  }

  /** Works out how one of them is holding itself. */
  private hold(m: Member, viewer: Viewer): void {
    const { animal, haunt, model } = this;
    const time = this.clock - (haunt.passes ? m.lag : 0);
    const up = m.at.y + model.longM * 0.5;
    const flat = Math.hypot(viewer.x - m.at.x, viewer.z - m.at.z);
    const round = angleDelta(Math.atan2(viewer.z - m.at.z, viewer.x - m.at.x), this.yaw(m));
    const climbs = m.aloft < 0.3 && Math.abs(m.steep) > 0.6;
    // It looks at you, and away, and at you. Alarmed, it does not look away.
    const watches = !climbs && Math.abs(round) < 2.3 && flat < 24 && (animal.alarm > 0.15 || (animal.phase !== 'approaching' && animal.phase !== 'fleeing' && glance(time, m.own, 3.4, 5) > -0.35));
    const to = watches ? [clamp(round, -NECK[0], NECK[0]), clamp(Math.atan2(viewer.y - up, flat), -NECK[1], NECK[1])] : [0, 0];
    m.look = [approach(m.look[0], to[0]!, 8, HELD_S), approach(m.look[1], to[1]!, 8, HELD_S)];
    model.pose(m.pose, {
      time,
      own: m.own,
      speed: m.speed,
      beat: m.beat,
      aloft: m.aloft,
      rest: m.rest,
      look: m.look,
      alarm: animal.alarm,
      interest: animal.interest,
      slope: climbs ? 0 : m.steep,
      lean: m.lean,
    });
    m.pose.write(m.held);
    m.hide.eyes.forEach((eye, i) => {
      m.eyes[i] = m.pose.look(eye);
    });
  }

  private yaw(m: Member): number {
    return m.facing + m.turned * m.rest;
  }

  /** The three rows that stand it where it is. Up a tree it is the whole animal that is on end. */
  private stands(m: Member): readonly [number, number, number, number, number, number, number, number, number] {
    const yaw = this.yaw(m);
    const pitch = m.aloft < 0.3 ? m.steep : 0;
    const [c, s, cp, sp, k] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), m.size];
    return [c * cp * k, -c * sp * k, -s * k, sp * k, cp * k, 0, s * cp * k, -s * sp * k, c * k];
  }

  private put(m: Member): void {
    const { corners } = this;
    const { held, at } = m;
    const [a, b, c, d, e, f, g, h, i] = this.stands(m);
    for (let from = 0, to = m.first * 3; from < held.length; from += 3, to += 3) {
      const [x, y, z] = [held[from]!, held[from + 1]!, held[from + 2]!];
      corners[to] = at.x + a * x + b * y + c * z;
      corners[to + 1] = at.y + d * x + e * y + f * z;
      corners[to + 2] = at.z + g * x + h * y + i * z;
    }
  }

  /** Has these of them drawn in the second of two materials and the rest in the first. True if there are any. */
  lightUp(lit: (member: { readonly at: Vec3 }) => boolean): boolean {
    this.geometry.clearGroups();
    let any = false;
    for (const member of this.members) {
      const is = lit(member);
      any ||= is;
      this.geometry.addGroup(member.first, member.hide.goesWith.length, is ? 1 : 0);
    }
    return any;
  }

  /** Each eye there is, where it is now and which way it is looking. */
  eachEye(visit: (at: Point, out: Point, index: number, member: number) => void): void {
    this.members.forEach((m, n) => {
      const [a, b, c, d, e, f, g, h, i] = this.stands(m);
      m.eyes.forEach(({ at: [x, y, z], out: [ox, oy, oz] }, index) => {
        visit(
          [m.at.x + a * x + b * y + c * z, m.at.y + d * x + e * y + f * z, m.at.z + g * x + h * y + i * z],
          [(a * ox + b * oy + c * oz) / m.size, (d * ox + e * oy + f * oz) / m.size, (g * ox + h * oy + i * oz) / m.size],
          index,
          n,
        );
      });
    });
  }

  /** Whether there is anything of it to see. A fish is up for as long as it takes to roll over once. */
  get shows(): boolean {
    return !(this.haunt.hides && this.haunt.passes) || this.members[0]!.beat < 1;
  }
}
