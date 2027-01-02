/**
 * One of the other people at the fire, drawn.
 *
 * What there is to go by is where their feet are, which way they are looking
 * and a word or two for what they are doing, ten times a second. `company.ts`
 * says where that puts them, `poses.ts` how somebody holds themselves who is
 * doing it, and `person.ts` who they are. This keeps the three together: which
 * way their feet go when they walk backwards, what they are looking at, when
 * the rucksack comes off, and the lamp in their hand.
 *
 * As with the animals, where they are moves with every picture, and how they
 * are holding themselves is worked out a dozen times a second and kept until
 * the next. It is one mesh, whatever they have on.
 */

import * as THREE from 'three';
import { angleDelta, approach, clamp, hashString, wrapAngle, type Vec3 } from '@somemore/sim';
import type { Gesture } from '@somemore/protocol';
import type { RemotePlayer } from '../net/roster.js';
import type { Rungs } from '../render/landmarkMaker.js';
import { Figure } from '../render/limbs.js';
import { PERSON_SHEET, THINGS, WRITTEN_M, buildPerson, looksOf, paintPerson, type Person } from '../render/person.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { sheetTexture } from '../render/sheet.js';
import type { Point } from '../render/tubes.js';
import { lookedAt, type Whereabouts } from './company.js';
import { rungsUp, seenOn } from './ladder.js';
import { Nameplate } from './nameplate.js';
import { Bearing, GESTURE_S, SHUTTER_S, inTheirFrame, stridesAt, type Deed } from './poses.js';

/** How long a pose is kept, seconds. */
const HELD_S = 1 / 13;
/** How near to where they are going they have to be to sit down on it, and how far off it to be up again. */
const THERE_M = 0.1;
const GONE_M = 0.5;
/** How far round somebody looks before the rest of them comes too: on their feet, sitting, and on their back. */
const TURNS_AT = { standing: 0.35, seated: 0.95, lying: 1.25 } as const;
/** As far as a head goes, round and up and down. */
const NECK = [1.3, 0.75] as const;
/** How long after they have come somebody still has a rucksack on, if nothing gives them a reason to take it off. */
const PACK_S = 9;
/** Where somebody looks who is not looking at anything. */
const LEVEL = -0.07;
/** What there is of anybody whom nothing is lighting. The cut to five bits leaves nothing of what is darker. */
const UNLIT = 0.05;
/** Where a name goes: over the top of a hat. */
const OVER_HEAD: Point = [0, 1.99, 0];
/** How long a flash is. */
const FLASH_S = 0.13;
const EYES: Point = [0.09, 1.637, 0];

/** What there is round somebody. */
export interface Around {
  /** What there is to look at: the fire, everybody's eyes, and whatever is being made. */
  readonly sights: readonly Readonly<Vec3>[];
  /** What they are saying without words, and how many seconds ago it began. */
  readonly gesture: { readonly kind: Gesture; readonly since: number } | null;
  /** They have the camp's own torch. */
  readonly torch: boolean;
  /** 0 by day and 1 by night. */
  readonly dark: number;
  /** Nobody is to fidget. */
  readonly still: boolean;
}

export class Camper {
  /** Stands where they do. What they are is turned and made taller inside it, and their name is not. */
  readonly group = new THREE.Group();
  readonly name: Nameplate;
  readonly person: Person;
  private readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly figure: Figure;
  private readonly bearing: Bearing;
  private readonly corners: Float32Array;
  private readonly own: number;
  private readonly scale: number;
  private readonly was: { x: number; z: number };
  private readonly going = { x: 0, z: 0 };
  private clock = 0;
  private posed = -Infinity;
  private beat = 0;
  /** How high their feet are, and how long it is since they were on a ladder, seconds. */
  private high: number;
  private off = Infinity;
  facing: number;
  private there = false;
  private pack: number;
  private readonly lens = new THREE.Vector3();
  private readonly beam = new THREE.Vector3();
  private readonly over = new THREE.Vector3();
  /** Where they see from. */
  readonly eyes = new THREE.Vector3();
  /** Whether the lamp in their hand is on, and there. */
  lamp = false;

  constructor(who: RemotePlayer, settings: RenderSettings) {
    const looks = looksOf(who.accountId);
    this.person = buildPerson(looks);
    this.figure = new Figure(this.person);
    this.bearing = new Bearing(this.figure);
    this.scale = looks.tall / WRITTEN_M;
    this.own = (hashString(`own:${who.accountId}`) % 997) / 997;
    this.was = { x: who.position.x, z: who.position.z };
    this.high = who.position.y;
    this.facing = who.phase === 'approaching' ? Math.atan2(-who.position.z, -who.position.x) : who.targetFacingY;
    this.pack = who.phase === 'approaching' ? PACK_S : 0;
    this.name = new Nameplate(who.name);
    this.eyes.set(who.position.x, who.position.y + EYES[1] * this.scale, who.position.z);

    const { hide, bulk, all } = this.person;
    this.corners = new Float32Array(hide.position.length);
    const geometry = new THREE.BufferGeometry();
    // Lit by the way each face turns out to lie. This is only for the sun's shadow to be moved along.
    const normal = new Float32Array(hide.position.length);
    for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
    geometry.setAttribute('position', new THREE.BufferAttribute(this.corners, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('uv', new THREE.BufferAttribute(hide.uv, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(hide.color, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setDrawRange(0, all);

    const map = sheetTexture(paintPerson(looks), PERSON_SHEET);
    this.body = new THREE.Mesh(geometry, createPs1Material({ settings, map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: UNLIT, roughness: 1, vertexColors: true }));
    this.body.castShadow = this.body.receiveShadow = true;
    // Nobody misses the shadow of a nose.
    let shown = all;
    this.body.onBeforeShadow = () => {
      shown = geometry.drawRange.count;
      geometry.setDrawRange(0, bulk);
    };
    this.body.onAfterShadow = () => geometry.setDrawRange(0, shown);
    this.group.add(this.body, this.name.mesh);
  }

  /** Keeps up with where they are and what they are doing, by this many seconds. */
  follow(dt: number, who: RemotePlayer, at: Whereabouts, around: Around): void {
    const { position, phase } = who;
    const { going } = this;
    const here = phase === 'here';
    this.clock += dt;

    const [dx, dz] = [position.x - this.was.x, position.z - this.was.z];
    Object.assign(this.was, { x: position.x, z: position.z });
    // Put somewhere is not gone somewhere.
    const real = dt > 0 && Math.hypot(dx, dz) < 1.5;
    going.x = approach(going.x, real ? dx / dt : 0, 12, dt);
    going.z = approach(going.z, real ? dz / dt : 0, 12, dt);
    const speed = Math.hypot(going.x, going.z);

    this.there = here && Math.hypot(at.x - position.x, at.z - position.z) < (this.there ? GONE_M : THERE_M);
    const posture = this.there || at.posture === 'calling' || at.posture === 'peering' ? at.posture : 'standing';
    const busy = this.there ? at.busyWith : null;
    const ladder = this.there ? at.ladder : null;
    // They are heard from a few times a second, which is no way to go up a ladder, or to step off one.
    this.off = ladder ? 0 : this.off + dt;
    this.high = this.off < 0.5 ? approach(this.high, position.y, 11, dt) : position.y;

    // Their feet go the way they are going, or the opposite of it, and the rest of the time they come round after their eyes.
    const way = speed > 0.3 ? Math.atan2(going.z, going.x) : null;
    const looks = here || who.looksBack ? wrapAngle(who.targetFacingY + (this.there && at.across ? Math.PI : 0)) : (way ?? this.facing);
    const backwards = way !== null && here && Math.abs(angleDelta(looks, way)) > 2;
    let [towards, slack] = [looks, posture === 'lying' ? TURNS_AT.lying : posture === 'standing' ? TURNS_AT.standing : TURNS_AT.seated] as [number, number];
    if (this.there && at.facing !== null) [towards, slack] = [at.facing, 0];
    else if (way !== null) [towards, slack] = [backwards ? wrapAngle(way + Math.PI) : way, 0];
    else if (busy) [towards, slack] = [Math.atan2(busy.z - position.z, busy.x - position.x), 0.06];
    const off = angleDelta(this.facing, towards);
    const turn = Math.sign(off) * Math.max(0, Math.abs(off) - slack) * (1 - Math.exp(-7 * dt));
    this.facing = wrapAngle(this.facing + turn);
    // Nobody turns round without moving their feet.
    const steps = posture === 'standing' && dt > 0 ? Math.max(speed, (Math.abs(turn) / dt) * 0.3) : speed;
    this.beat += stridesAt(steps) * dt * (backwards ? -1 : 1);

    this.pack = !here ? PACK_S : posture !== 'standing' || who.activity !== 'idle' ? 0 : Math.max(0, this.pack - dt);
    this.lamp = around.torch || (who.flashlight && around.dark > 0.25);

    this.group.position.set(position.x, this.high, position.z);
    this.body.rotation.y = -this.facing;
    this.body.scale.setScalar(this.scale);
    this.body.material.emissiveIntensity = UNLIT * (0.15 + 0.85 * who.legibility);

    if (this.clock - this.posed >= HELD_S) {
      const since = Math.min(this.clock - this.posed, 1);
      this.posed = this.clock;
      this.pose(since, who, { posture, steps, busy, ladder, seat: at.seat, looks }, around);
    }
    // Up first, and then off.
    who.rooted = posture === 'standing' && this.bearing.down;
    this.placed(EYES, 'head', this.eyes);
    const fist = busy && who.activity === 'roasting' ? this.placed(this.person.grip, 'handR', this.fist) : null;
    who.hand = fist && { x: fist.x, y: fist.y, z: fist.z };
  }
  private readonly fist = new THREE.Vector3();

  private pose(
    dt: number,
    who: RemotePlayer,
    { posture, steps, busy, ladder, seat, looks }: { posture: Deed['posture']; steps: number; busy: Readonly<Vec3> | null; ladder: Rungs<Vec3> | null; seat: number; looks: number },
    { sights, gesture, still }: Around,
  ): void {
    const { position } = who;
    const { eyes } = this;
    const sight = who.phase === 'here' || who.looksBack ? (busy ?? lookedAt(eyes, looks, sights)) : null;
    const [round, up] = sight ? [Math.atan2(sight.z - eyes.z, sight.x - eyes.x), Math.atan2(sight.y - eyes.y, Math.hypot(sight.x - eyes.x, sight.z - eyes.z))] : [looks, LEVEL];
    const fire = Math.atan2(-position.z, -position.x);
    const deed: Deed = {
      time: still && who.activity !== 'eating' && !who.speaking ? 0 : this.clock,
      own: this.own,
      speed: steps,
      beat: this.beat,
      posture,
      activity: who.activity,
      seat: Math.max(0, (seat - position.y) / this.scale),
      gesture: gesture && gesture.since < GESTURE_S[gesture.kind] ? gesture : null,
      speaking: who.speaking,
      look: [clamp(angleDelta(this.facing, round), -NECK[0], NECK[0]), posture === 'lying' ? 0 : clamp(up, -NECK[1], NECK[1])],
      warm: Math.hypot(position.x, position.z) < 2.9 && Math.abs(angleDelta(this.facing, fire)) < 0.8,
      at: busy ? inTheirFrame(busy, position, this.facing, this.scale) : null,
      rungs: ladder && this.onRungs(ladder),
      fire: inTheirFrame({ x: 0, y: 0.25, z: 0 }, position, this.facing, this.scale),
      lamp: this.lamp,
      pack: this.pack > 0 ? 1 : 0,
      mug: this.own > 0.45,
    };
    this.bearing.hold(deed, dt);
    this.figure.write(this.corners);
    this.body.geometry.getAttribute('position').needsUpdate = true;
    // The size they are, and not the size they could be: the fire's shadows are drawn six ways, and this is what says which of those they are in.
    this.body.geometry.computeBoundingSphere();
    // Everything they always have, and then the things, as far as the last of them that is out.
    const { all, things } = this.person;
    this.body.geometry.setDrawRange(0, THINGS.reduce((last, thing) => (this.bearing.has[thing] > 0 ? Math.max(last, things[thing][1]) : last), all));
  }

  private onRungs(ladder: Rungs<Vec3>): NonNullable<Deed['rungs']> {
    const { hands, feet } = seenOn(ladder, rungsUp(ladder, this.high));
    const theirs = (place: Readonly<Vec3>): Point => inTheirFrame(place, this.group.position, this.facing, this.scale);
    return { hands: [theirs(hands[0]), theirs(hands[1])], feet: [theirs(feet[0]), theirs(feet[1])] };
  }

  /** Where somewhere on them has got to, in the world. */
  private placed(at: Point, joint: string, out: THREE.Vector3): THREE.Vector3 {
    const [x, y, z] = this.figure.at(this.figure.hide.named[joint]!, at);
    const [c, s, k] = [Math.cos(this.facing), Math.sin(this.facing), this.scale];
    const { position } = this.group;
    return out.set(position.x + (x * c - z * s) * k, position.y + y * k, position.z + (x * s + z * c) * k);
  }

  /** Over their head, wherever that is. */
  get overhead(): Readonly<THREE.Vector3> {
    return this.placed(OVER_HEAD, 'head', this.over);
  }

  /** Where the light comes out of what is in their left hand, and which way it goes. */
  get light(): { readonly at: Readonly<THREE.Vector3>; readonly way: Readonly<THREE.Vector3> } {
    this.placed(this.person.lens, 'lamp', this.lens);
    const [x, y, z] = this.figure.turned(this.figure.hide.named['lamp']!, [1, 0, 0]);
    const [c, s] = [Math.cos(this.facing), Math.sin(this.facing)];
    this.beam.set(x * c - z * s, y, x * s + z * c);
    return { at: this.lens, way: this.beam };
  }

  /** Where there is a flash, for as long as there is one: when a camera goes off. */
  flash({ gesture }: Pick<Around, 'gesture'>): Readonly<THREE.Vector3> | null {
    if (gesture?.kind !== 'photograph' || gesture.since < SHUTTER_S || gesture.since > SHUTTER_S + FLASH_S) return null;
    return this.placed(this.person.grip, 'handR', this.fist);
  }

  dispose(): void {
    const { geometry, material } = this.body;
    this.group.removeFromParent();
    geometry.dispose();
    releasePs1Material(material);
    material.map?.dispose();
    material.dispose();
    this.name.dispose();
  }
}
