/**
 * Who has walked where, on ground that remembers.
 *
 * Ash, sand, dust and snow keep a print, and so does the mud at the edge of
 * water. Needles, peat, gravel, boards and rock do not. Your own lead back down
 * the trail from the moment you are here, everybody else leaves theirs as they
 * go, and some were there before you: a hare went by in a dead straight line,
 * and there is a bear that nobody will ever see, which is one print by the water.
 */

import {
  Rng,
  WATER_Y,
  bankDistance,
  beforeAnybody,
  clamp01,
  edgeOf,
  footing,
  lerp,
  offShore,
  smoothstep,
  standingOn,
  wayTo,
  type RitualState,
  type WalkableWorld,
  type WildlifeSpecies,
} from '@somemore/sim';
import { WET } from '../render/geometry.js';
import { Prints, type Foot, type Pressed } from '../render/prints.js';
import { LAND } from '../render/skyline.js';
import { LAYOUT } from './layout.js';
import { onTheBallast } from './line.js';
import { frontOfTub } from './soak.js';
import type { Planting } from './undergrowth.js';

/** What somebody leaves, and how far it is from one to the next. */
export interface Tread {
  readonly foot: Foot;
  /** Toe to heel, metres. */
  readonly longM: number;
  readonly stepM: number;
  /** Either side of the middle. */
  readonly asideM: number;
}

const tread = (foot: Foot, longM: number, stepM: number, asideM = 0): Tread => ({ foot, longM, stepM, asideM });

/** Anybody in boots. */
export const BOOTS = tread('boot', 0.34, 0.775, 0.085);

/**
 * Everything here that goes on its feet, and how long a foot is. They are drawn
 * larger than they are (see `largerThanLife`), and so is how far they step.
 */
const ON_FOOT: Readonly<Record<string, Tread>> = {
  horned_lark: tread('claw', 0.035, 0.19, 0.03),
  ptarmigan: tread('claw', 0.055, 0.22, 0.045),
  arctic_hare: tread('hare', 0.52, 1.25),
  oystercatcher: tread('claw', 0.055, 0.22, 0.04),
  sanderling: tread('dab', 0.025, 0.16, 0.025),
  shore_fox: tread('paw', 0.055, 0.36, 0.035),
  kangaroo_rat: tread('hop', 0.1, 0.42),
  ringtail: tread('paw', 0.05, 0.27, 0.05),
  white_winged_snowfinch: tread('pair', 0.03, 0.17),
  rosy_finch: tread('pair', 0.03, 0.17),
  ermine: tread('pair', 0.06, 0.5),
  pika: tread('hare', 0.1, 0.36),
  coyote: tread('paw', 0.07, 0.44, 0.02),
  raccoon: tread('paw', 0.08, 0.27, 0.07),
  avocet: tread('claw', 0.075, 0.22, 0.03),
  kit_fox: tread('paw', 0.04, 0.3, 0.03),
  night_heron: tread('claw', 0.17, 0.3, 0.04),
  hill_sheep: tread('hoof', 0.07, 0.4, 0.08),
  moose_sign: tread('hoof', 0.19, 0.95, 0.14),
  black_bear_sign: tread('paw', 0.24, 0.7, 0.14),
  pronghorn: tread('hoof', 0.08, 1.1, 0.05),
  pack_rat: tread('pair', 0.03, 0.22),
  deer_mouse: tread('pair', 0.02, 0.16),
  pacific_wren: tread('dab', 0.02, 0.13, 0.025),
  meadow_pipit: tread('dab', 0.025, 0.13, 0.025),
  red_squirrel_north: tread('hare', 0.12, 0.6),
  douglas_squirrel: tread('hare', 0.12, 0.6),
};

export const treadOf = (species: string): Tread | null => ON_FOOT[species] ?? null;

/**
 * Those that are hardly seen, or not at all, and what there is of them instead:
 * one print at the edge of the water, or a line that goes out into it and does
 * not come back.
 */
const SIGN: Readonly<Record<string, 'one' | 'out'>> = { black_bear_sign: 'one', moose_sign: 'one', night_heron: 'one', avocet: 'out' };

/** How well each kind of ground takes a foot. */
const TAKES: Readonly<Record<string, number>> = { 'volcanic-ash': 1, 'fine-sand': 0.85, 'salt-crust': 0.7 };
/** Dust is deeper some nights than others. */
const DUST = 'red-dust';
const TAKES_DUST = [0.45, 0.95] as const;
/** What is mud where it is wet enough, how far back from the water that is, and how well it takes one. */
const MUD: ReadonlySet<string> = new Set(['moss-duff', 'pine-duff', 'peat-moss', 'grass-thatch', 'boardwalk-plank']);
const MUD_M = 1.1;
const TAKES_MUD = 0.7;
/** How high out of the water mud is that is full of it, and how high there is none in it, metres: one of these fills. Sand that is as high as that is dry. */
const SEEPS_M = [0.22, 0.34] as const;
/** Less snow than this does not cover the ground. */
const COVERED = 0.3;
/** Where everybody goes round and round, it is trodden hard. */
const RING = { withinM: 2.1, takes: 0.55 } as const;
/** The top of what a wave runs up. Nothing stays there. */
const WASHED_M = 0.05;
/** Any higher than this off the ground and it is on something. */
const ON_SOMETHING_M = 0.1;

/** How far in front of somebody the foot they have just put down is. */
const AHEAD_M = 0.12;
/** People's feet do not point quite the same way. */
const TOES_OUT = 0.13;
/** They came from further off than where the walk in begins: as many times as far. */
const FROM_FURTHER = 2;

/** How long the heaviest rain there is takes to have them all, seconds, and how long a thaw takes to have what was only in the snow. */
const RAINED_OUT_S = 260;
const THAWED_S = 60;
/** What the wind can move, from how hard it has to blow to how hard it blows when they are gone in this many seconds. Coarse ash is the last to go. */
const BLOWS: Readonly<Record<string, readonly [number, number]>> = { 'volcanic-ash': [9, 18], 'fine-sand': [6, 14], [DUST]: [5, 13] };
const BLOWN_OUT_S = 1100;

/** How long something had been about before it went home again, seconds, and how clear what it left still is. */
const STAYED_S = 40;
const SOFTENED = [0.75, 1] as const;
/** More of them than this went by together and nobody would know how many. */
const TOLD_APART = 3;
/** Something hardly ever seen has left its one print where it can be: this much room round it, metres, and no further along the water than this from where it is said to have been. */
const IN_THE_OPEN_M = 0.8;
const NEAR_THERE_M = 7;

/** Who keeps the tub is never there. Some nights there is a line of somebody else's boots to it, and away again. */
const KEEPER = { boots: tread('boot', 0.29, 0.68, 0.075), nights: 0.7, fromM: 30 } as const;

/** Whose feet are whose. */
export const ME = 'me';
/** The most of their own that are kept until they are next here, and how clear those still are. */
const KEPT = 240;
const KEPT_CLEAR = 0.8;
/** Dust keeps nothing, but the black crust that grows in it never lets go of one: how near to some of that is in it, metres. And old snow lasts three days. */
const IN_CRUST_M = 0.9;
const THAWS_IN_H = 72;

export type At = { readonly x: number; readonly y: number; readonly z: number };
type Spot = Pick<At, 'x' | 'z'>;

const outTo = (bearing: number, far: number): Spot => ({ x: Math.cos(bearing) * far, z: Math.sin(bearing) * far });

export class Tracks {
  readonly prints = new Prints();
  private readonly walkers = new Map<string, { x: number; z: number; side: 1 | -1 }>();
  /** Everybody who has come down the trail tonight. */
  private readonly came = new Set<string>();
  /** What was here before anybody, still to be laid: one line of it to a frame. */
  private readonly toLay: (() => void)[] = [];
  private looked = false;
  /** Their own, oldest first. */
  private readonly mine: Pressed[] = [];
  /** Where there is something growing, and where that is the black crust. */
  private growing: readonly Spot[] = [];
  private crust: readonly Spot[] = [];
  /** How much of what is here is only in snow that has been lying, 0..1. */
  private snowed = 0;

  constructor(
    private readonly ground: string | undefined,
    private readonly world: WalkableWorld,
    private readonly ritual: RitualState,
    /** What {@link kept} gave when they were last here, and how long ago that is. */
    lastTime: { readonly trodden: readonly number[]; readonly hoursAway: number } | null = null,
  ) {
    const { trodden = [], hoursAway = 0 } = lastTime ?? {};
    for (let i = 0; i + 2 < trodden.length && i < KEPT * 3; i += 3) {
      const [x, z, turn] = [trodden[i]! / 100, trodden[i + 1]! / 100, trodden[i + 2]!];
      if (![x, z, turn].every(Number.isFinite)) continue;
      const at = this.on({ x, z });
      if (hoursAway > THAWS_IN_H && this.isOldSnow(at)) continue;
      this.press(ME, { x, z, heading: (turn * Math.PI) / 180, foot: BOOTS.foot, longM: BOOTS.longM, deep: this.takes(at) * KEPT_CLEAR });
    }
  }

  /** How well a foot is taken there, 0 none of it to 1. */
  takes({ x, y, z }: At): number {
    const { basin } = this.world;
    const toWater = basin ? bankDistance(basin, x, z) : Infinity;
    if (toWater < 6 && y < WATER_Y + WASHED_M) return 0;
    if (y > footing(this.world, x, z, y + 0.05) + ON_SOMETHING_M) return 0;
    const deck = standingOn(this.world, x, z, y + 0.05);
    if (deck?.of === 'snow') return 1;
    if (deck && deck.of !== 'earth') return 0;
    if (this.ritual.rail && onTheBallast(x, z)) return 0;
    const snow = LAND.uLandSnow.value;
    if (snow > COVERED) return Math.min(1, 0.4 + snow);
    const ground = this.ground ?? '';
    const dust = ground === DUST ? lerp(...TAKES_DUST, this.ritual.variations.roleOr('footprints', 0.5)) : 0;
    const takes = Math.max(MUD.has(ground) && toWater < MUD_M ? TAKES_MUD : 0, TAKES[ground] ?? dust);
    return Math.hypot(x, z) < RING.withinM ? takes * RING.takes : takes;
  }

  /** How much of one there is water before long, 0..1. */
  private fills({ x, z }: Spot): number {
    const { basin } = this.world;
    if (!basin || LAND.uLandSnow.value > COVERED) return 0;
    const mud = MUD.has(this.ground ?? '');
    if (bankDistance(basin, x, z) > (mud ? MUD_M : WET.withinM)) return 0;
    const [full, none] = mud ? SEEPS_M : [WET.soakedM, WET.dryM];
    return 1 - smoothstep(full, none, this.on({ x, z }).y - WATER_Y);
  }

  /** A foot put down by somebody standing there and facing that way. */
  step(who: string, at: At, facing: number, { foot, longM, asideM }: Tread = BOOTS, much = 1): void {
    const walker = this.walkers.get(who) ?? { x: at.x, z: at.z, side: 1 as const };
    const side = walker.side === 1 ? -1 : 1;
    this.walkers.set(who, { x: at.x, z: at.z, side });
    const [cos, sin, ahead] = [Math.cos(facing), Math.sin(facing), foot === 'boot' ? AHEAD_M : 0];
    const [x, z] = [at.x + cos * ahead - sin * asideM * side, at.z + sin * ahead + cos * asideM * side];
    this.press(who, { x, z, heading: facing + (foot === 'boot' ? side * TOES_OUT : 0), foot, longM, deep: this.takes({ x, y: at.y, z }) * much, full: this.fills({ x, z }) });
  }

  /** Keeps up with somebody who goes along by themselves: a foot for every step's length they have gone. */
  goes(who: string, at: At, facing: number, how: Tread = BOOTS, much = 1): void {
    const walker = this.walkers.get(who);
    const gone = walker ? Math.hypot(at.x - walker.x, at.z - walker.z) : Infinity;
    // Put somewhere is not gone somewhere.
    if (gone > how.stepM * 3) this.walkers.set(who, { x: at.x, z: at.z, side: walker?.side ?? 1 });
    else if (gone >= how.stepM) this.step(who, at, facing, how, much);
  }

  /** Off the ground, or off altogether: wherever it is next, it did not walk there. */
  lifts(who: string): void {
    this.walkers.delete(who);
  }

  /** Somebody is here who was not, and they came down the trail. */
  arrives(who: string, at: Spot): void {
    if (this.came.has(who)) return;
    this.came.add(who);
    const [x, , z] = LAYOUT.trailStart;
    const rng = new Rng(`${this.ritual.seed}/in/${who}`);
    this.walked(who, [{ x: x * FROM_FURTHER, z: z * FROM_FURTHER }, { x, z }, at], rng);
  }

  /** What had been here before anybody came tonight, once it is known what grows here and has to be gone round. */
  before(plantings: readonly Planting[]): void {
    if (this.looked || plantings.length === 0) return;
    this.looked = true;
    this.growing = plantings.flatMap(({ plants }) => plants);
    this.crust = plantings.filter(({ kind }) => kind === 'crust').flatMap(({ plants }) => plants);
    const { wildlife, soak, seed, options } = this.ritual;
    const tonight = `${seed}/${options.visitIndex ?? 1}/prints`;
    for (const species of wildlife.roster) {
      const how = ON_FOOT[species.id];
      if (!how || !species.haunt) continue;
      const rng = new Rng(`${tonight}/${species.id}`);
      const sign = SIGN[species.id];
      if (sign) this.toLay.push(() => this.sign(species, how, sign, rng));
      else if (!species.haunt.passes && !species.haunt.hides) for (let i = Math.min(TOLD_APART, species.haunt.many ?? 1); i > 0; i--) this.toLay.push(() => this.visited(species, how, rng));
    }
    const rng = new Rng(`${tonight}/keeper`);
    if (soak && rng.chance(KEEPER.nights)) {
      this.toLay.push(() => {
        const tub = frontOfTub(soak);
        const [bearing, side] = [Math.atan2(tub.z, tub.x), rng.pick([-1, 1])!];
        const [from, to] = [bearing + side * rng.range(0.25, 0.5), bearing - side * rng.range(0.1, 0.4)];
        this.walked('keeper', [outTo(from, KEEPER.fromM), tub, { x: tub.x + rng.range(-0.8, 0.8), z: tub.z + rng.range(-0.8, 0.8) }, outTo(to, KEEPER.fromM)], rng, KEEPER.boots, 0.9);
      });
    }
  }

  /** Each frame: what the weather does to them, and the piece of the floor there is to see them in. */
  follow(eye: Spot, dt: number): void {
    this.toLay.shift()?.();
    this.weather(this.ritual.weather, dt);
    this.prints.about(eye.x, eye.z, this.ritual.elapsed);
  }

  /** What the weather does to them in this many seconds. */
  weather({ precipitation, windSpeed }: { readonly precipitation: number; readonly windSpeed: number }, dt: number): void {
    const ground = this.ground ?? '';
    const blows = BLOWS[ground];
    let much = (clamp01(precipitation) / RAINED_OUT_S + (blows ? smoothstep(...blows, windSpeed) / BLOWN_OUT_S : 0)) * dt;
    if (LAND.uLandSnow.value > COVERED) this.snowed = 1;
    else if (this.snowed > 0) {
      const goes = Math.min(this.snowed, dt / THAWED_S);
      this.snowed -= goes;
      // Through to ground that takes one, it is still there when the snow is not.
      if (TAKES[ground] === undefined && ground !== DUST) much += goes;
    }
    this.prints.weather(much);
  }

  /** Their own that will still be here when they come back: where, in centimetres, and which way, in degrees, one after another. */
  kept(): number[] {
    return this.mine
      .filter((print) => this.prints.still(print) > 0.1 && this.keeps(print))
      .flatMap(({ x, z, heading }) => [Math.round(x * 100), Math.round(z * 100), Math.round((heading * 180) / Math.PI) % 360]);
  }

  private press(who: string, print: Parameters<Prints['press']>[0]): void {
    const pressed = this.prints.press(print);
    if (!pressed || who !== ME) return;
    this.mine.push(pressed);
    if (this.mine.length > KEPT) this.mine.shift();
  }

  /** There, with both feet on whatever there is to stand on. */
  private on({ x, z }: Spot): At {
    return { x, y: footing(this.world, x, z), z };
  }

  private isOldSnow(at: Spot): boolean {
    return standingOn(this.world, at.x, at.z, this.on(at).y + 0.05)?.of === 'snow';
  }

  private keeps({ x, z }: Spot): boolean {
    if (this.ground === 'salt-crust' || this.isOldSnow({ x, z })) return true;
    return this.crust.some((one) => Math.hypot(one.x - x, one.z - z) < IN_CRUST_M);
  }

  /** Somebody went from the first of these to the last of them by way of the rest, and round whatever was in the way. */
  private walked(who: string, [first, ...rest]: readonly Spot[], rng: Rng, how: Tread = BOOTS, much = 1): void {
    this.lifts(who);
    let from = first!;
    for (const to of rest) {
      for (const next of wayTo(this.world, from, to)) {
        const [far, facing] = [Math.hypot(next.x - from.x, next.z - from.z), Math.atan2(next.z - from.z, next.x - from.x)];
        const steps = Math.max(1, Math.round(far / how.stepM));
        for (let i = 0; i < steps; i++) {
          const [t, off] = [i / steps, rng.range(-0.03, 0.03)];
          const at = { x: lerp(from.x, next.x, t) - Math.sin(facing) * off, z: lerp(from.z, next.z, t) + Math.cos(facing) * off };
          this.step(who, this.on(at), facing + rng.range(-0.05, 0.05), how, much * rng.range(0.9, 1));
        }
        from = next;
      }
    }
  }

  /** One of these has been, and everywhere it went while it was here. */
  private visited(species: WildlifeSpecies, how: Tread, rng: Rng): void {
    const [who, much] = [`${species.id} before`, rng.range(...SOFTENED)];
    this.lifts(who);
    beforeAnybody(this.ritual.wildlife, species, STAYED_S, Math.min(0.1, (how.stepM / species.haunt!.pace) * 0.5), rng, ({ position, facing, aloft }) => {
      if (aloft > 0.3) this.lifts(who);
      else this.goes(who, position, facing, how, much);
    });
  }

  /** What there is of one that is hardly ever seen. */
  private sign({ id, haunt }: WildlifeSpecies, how: Tread, sign: 'one' | 'out', rng: Rng): void {
    const { basin } = this.world;
    if (!basin) return;
    const by = this.ritual.landmarks.find((one) => one.id === haunt?.by);
    const from = by ? by.z * Math.cos(basin.bearing) - by.x * Math.sin(basin.bearing) : 0;
    const side = rng.pick([-1, 1])!;
    // Out from where the water comes up to there, and not from where the bank is said to be.
    const off = (past: number, along: number): Spot => offShore(this.world, edgeOf(this.world, along) + past, along);
    const line = (along: number): Spot[] => [-3, -2, -1, 0].map((past) => off(past, along));
    const print = (along: number): Spot[] => {
      // By the water, where the bank is level enough to have stood on.
      let [level, least]: [Spot | null, number] = [null, Infinity];
      for (let past = -0.3; past > -MUD_M; past -= 0.1) {
        const there = off(past, along);
        const high = (by: number): number => this.on(off(past + by, along)).y;
        const steep = Math.abs(high(0.12) - high(-0.12)) / 0.24;
        if (steep < least && this.takes(this.on(there)) > 0) [level, least] = [there, steep];
      }
      return level ? [level] : [];
    };
    // The first place along the water with nothing in the way of it, or the best there is.
    let [along, most] = [from, -Infinity];
    for (let aside = 0.6; aside < NEAR_THERE_M && most < IN_THE_OPEN_M; aside += 0.3) {
      for (const there of [from + side * aside, from - side * aside]) {
        const places = sign === 'one' ? print(there) : line(there);
        const room = places.length > 0 ? Math.min(...places.map((place) => this.roomAt(place))) : -Infinity;
        if (room > most && most < IN_THE_OPEN_M) [along, most] = [there, room];
      }
    }
    if (most === -Infinity) return;
    if (sign === 'one') {
      this.step(id, this.on(print(along)[0]!), basin.bearing + rng.range(-0.6, 0.6), how);
      return;
    }
    for (let i = Math.min(TOLD_APART, haunt?.many ?? 1); i > 0; i--) {
      const beside = along + (i - 2) * rng.range(0.25, 0.5);
      this.walked(id, [off(-rng.range(3, 5), beside), off(0.5, beside + rng.range(-0.4, 0.4))], rng, how);
    }
  }

  /** How far it is from there to the nearest thing that grows, stands or lies, metres. */
  private roomAt({ x, z }: Spot): number {
    const { obstacles, decks = [] } = this.world;
    let room = Infinity;
    for (const one of this.growing) room = Math.min(room, Math.hypot(one.x - x, one.z - z));
    for (const one of obstacles) room = Math.min(room, Math.hypot(one.x - x, one.z - z) - one.radius);
    for (const { x: at, z: beside, bearing, halfLong, halfWide } of decks) {
      const [dx, dz, cos, sin] = [x - at, z - beside, Math.cos(bearing), Math.sin(bearing)];
      room = Math.min(room, Math.hypot(Math.max(0, Math.abs(dx * cos + dz * sin) - halfLong), Math.max(0, Math.abs(dz * cos - dx * sin) - halfWide)));
    }
    return room;
  }
}
