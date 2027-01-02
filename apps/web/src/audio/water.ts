/**
 * The water at a campsite, by what it does.
 *
 * It was one low noise for all of them, from nowhere in particular, and louder
 * where there was more of it: the sea, a beck and a tarn that nobody has ever
 * heard move were the same thing at three volumes. Every campsite says what its
 * own is like, and most of them say it first of anything. So a creek is a great
 * many bubbles and comes from where the creek is; the sea breathes; a lake laps,
 * and never quite in time; and what is still makes no noise at all.
 *
 *  - running  : a sheet of noise, and a place either way along it where it goes
 *               over something
 *  - rushing  : the same, from further down, and again off the other wall
 *  - tidal    : one wave and then another, from two places along the beach that do
 *               not wait for each other
 *  - lapping  : one lap at a time. How often is how much the wind has got up
 *  - slow     : next to nothing, and once in a while something turns over in it
 *  - under    : a stream under the stones, wherever anybody is standing
 *  - steam    : a hiss out of the ground, with a note to it
 *
 * Where it goes over something it has a note, and the note can be changed:
 * upstream, underneath, by whatever it is that does that.
 */

import { safeDisconnect, safeStop } from './context.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps, PumpableLayer } from './layer.js';
import { clamp, clamp01, lerp, semitonesToRatio } from './math.js';
import { fillBubbles, type Bubbles, type NoiseKind } from './noise.js';
import { SpatialEmitter } from './spatial.js';
import { noiseLoop } from './synth.js';

type Place = readonly [x: number, y: number, z: number];

export interface WaterThere {
  /** What it is and what it does, in the manifest's words. */
  readonly kind: string;
  readonly flow: string;
  /** Which way it is from the fire, and how far to the edge of it, radians and metres. */
  readonly bearing: number;
  readonly distanceM: number;
  readonly widthM: number;
  /** 0..1: how much of what there is to hear is this. */
  readonly presence: number;
  /** How high a creek is tonight, 0..1. As it mostly is when left out. */
  readonly high?: number;
  /** Where steam comes out of the ground, where any does. The first of them is the one that changes its note. */
  readonly vents?: readonly Place[];
  /** And where a thin one of them has opened since. */
  readonly newVent?: Place;
}

/** Nearer than this it is as loud as it gets, metres. */
const CLOSE_M = 4;
/** Off the note it was made at by no more than this, however often it is changed for good. */
const STAYS_WITHIN = 1.7;
/** How far ahead anything that comes one at a time is put, seconds. */
const AHEAD_S = 1.2;

/** Something with a note, and the note it was made at. */
interface Tuned {
  readonly param: AudioParam;
  readonly made: number;
}

/** One lot of it, going. */
interface Going {
  readonly emitters: readonly SpatialEmitter[];
  /** Everything there is to stop, and to take away. */
  readonly sources: readonly AudioScheduledSourceNode[];
  readonly nodes: readonly AudioNode[];
  /** Whoever is listening has gone there, and it is this broken up. */
  readonly moved?: (x: number, z: number, chop: number) => void;
  /** Whatever it does one at a time, up to then. */
  readonly pump?: (now: number, until: number) => number;
}

/** What a kind of water is put together with. */
class Making {
  readonly emitters: SpatialEmitter[] = [];
  readonly sources: AudioScheduledSourceNode[] = [];
  readonly nodes: AudioNode[] = [];

  constructor(
    readonly deps: LayerDeps,
    readonly there: WaterThere,
    private readonly tuned: Tuned[],
    private readonly into: AudioNode,
  ) {}

  /** Somewhere for it to come from. */
  from([x, y, z]: Place, refDistance = CLOSE_M, rolloffFactor = 1): SpatialEmitter {
    const emitter = new SpatialEmitter(this.deps.ctx, this.into, { panningModel: 'equalpower', refDistance, rolloffFactor, maxDistance: 400 });
    emitter.setPosition(x, y, z, 0.001);
    this.emitters.push(emitter);
    return emitter;
  }

  /** The edge of it, so far along the bank from where the path comes down to it, and so far past that. */
  along(metres: number, out = 0, up = 0): Place {
    const { bearing, distanceM } = this.there;
    const [cos, sin] = [Math.cos(bearing), Math.sin(bearing)];
    return [cos * (distanceM + out) - sin * metres, up, sin * (distanceM + out) + cos * metres];
  }

  noise(to: SpatialEmitter, kind: NoiseKind, through: readonly (readonly [BiquadFilterType, number, number])[], loud: number, tuned = false): { gain: AudioParam; filter: AudioParam } {
    const loop = noiseLoop(this.deps, to.input, kind, through);
    loop.gain.gain.value = loud;
    this.sources.push(loop.source);
    this.nodes.push(...loop.filters, loop.gain);
    const filter = loop.filters[0]!.frequency;
    if (tuned) this.tuned.push({ param: filter, made: through[0]![1] });
    return { gain: loop.gain.gain, filter };
  }

  /** Bubbles, going round. The note of them is how fast. */
  bubbling(to: AudioNode, name: string, seconds: number, bubbles: Bubbles, loud: number, rate = 1): void {
    const { ctx, bank, rng } = this.deps;
    const source = ctx.createBufferSource();
    // There is nothing in it any higher than the smallest of them.
    source.buffer = bank.made(name, seconds, (out, dice, sampleRate) => fillBubbles(out, dice, sampleRate, bubbles), Math.min(ctx.sampleRate, clamp(6 * bubbles.highHz, 12000, 32000)));
    source.loop = true;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = loud;
    source.connect(gain).connect(to);
    source.start(ctx.currentTime, rng.range(0, seconds * 0.98));
    this.sources.push(source);
    this.nodes.push(gain);
    this.tuned.push({ param: source.playbackRate, made: rate });
  }

  /** Nothing over that. */
  under(hz: number, q: number, to: SpatialEmitter): BiquadFilterNode {
    const filter = this.deps.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = safeFrequency(hz, this.deps.ctx.sampleRate);
    filter.Q.value = q;
    filter.connect(to.input);
    this.nodes.push(filter);
    return filter;
  }

  going(more: Pick<Going, 'moved' | 'pump'> = {}): Going {
    return { emitters: this.emitters, sources: this.sources, nodes: this.nodes, ...more };
  }

  /** The nearest of a bank that goes on both ways to somebody there: how far along it. */
  abreast(x: number, z: number): number {
    const { bearing } = this.there;
    return z * Math.cos(bearing) - x * Math.sin(bearing);
  }
}

/** A creek: fast over stones, and not one stone. */
const CHATTER: Bubbles = { aSecond: 230, lowHz: 380, highHz: 2600 };
const GURGLE: Bubbles = { aSecond: 95, lowHz: 210, highHz: 1050 };
const TUMBLE: Bubbles = { aSecond: 170, lowHz: 130, highHz: 760 };
/** One lap of a lake on a rock. */
const LAP: Bubbles = { aSecond: 26, lowHz: 165, highHz: 540 };

/**
 * How loud it is tonight, all along it and where it goes over something. "Governs
 * how loud the water is, whether the small falls are audible": with little in it
 * there is nothing that falls.
 */
function tonights({ presence, high = 0.5 }: WaterThere): { readonly much: number; readonly falls: number } {
  return { much: presence * lerp(0.62, 1.34, high), falls: presence * lerp(0.2, 1.64, high) };
}

function running(making: Making): Going {
  const { there } = making;
  const { much, falls } = tonights(there);
  const mid = there.widthM / 2;
  const body = making.from(making.along(0, mid));
  // "Not water exactly, more a steady sheet of white noise that you mistake for wind."
  making.noise(body, 'pink', [['bandpass', 900, 0.4]], 0.42 * much, true);
  making.noise(body, 'white', [['bandpass', 3400, 0.5]], 0.07 * much, true);
  making.bubbling(making.from(making.along(3.2, mid), 3).input, 'chatter', 5.3, CHATTER, 0.6 * falls);
  making.bubbling(making.from(making.along(-6.4, mid), 3).input, 'gurgle', 4.1, GURGLE, 0.7 * falls, 0.94);
  return making.going({ moved: (x, z) => body.setPosition(...making.along(making.abreast(x, z), mid)) });
}

function rushing(making: Making): Going {
  const { there } = making;
  const { much, falls } = tonights(there);
  const mid = there.widthM / 2;
  const body = making.from(making.along(0, mid));
  making.noise(body, 'pink', [['bandpass', 520, 0.35]], 0.72 * much, true);
  making.noise(body, 'white', [['bandpass', 2500, 0.45]], 0.124 * much, true);
  making.bubbling(making.from(making.along(4.2, mid), 3).input, 'tumble', 4.7, TUMBLE, 1.2 * falls);
  making.bubbling(making.from(making.along(-5.5, mid), 3).input, 'chatter', 5.3, CHATTER, 0.68 * falls, 0.82);
  // "And then the creek again from a completely different direction, because the canyon is throwing it back at you."
  const wall = making.from(making.along(-9, -2 * there.distanceM - 26, 6), 30);
  making.noise(wall, 'pink', [['bandpass', 430, 0.5]], 0.34 * much, true);
  return making.going({ moved: (x, z) => body.setPosition(...making.along(making.abreast(x, z), mid)) });
}

/** How long there is of one wave: in, over, up the sand and back down it. */
const WAVE_S = 8.6;
/** Low, the break of it, and what is left of it on the sand: how loud each is, and when. */
const WAVE = {
  low: [[0, 0.06], [1.9, 1], [3.1, 0.55], [5.4, 0.16], [WAVE_S, 0.06]],
  breaks: [[0, 0.02], [1.2, 0.14], [2.3, 1], [3.3, 0.48], [5.2, 0.1], [WAVE_S, 0.02]],
  sand: [[0, 0.07], [1.6, 0.05], [2.7, 0.72], [3.8, 1], [5.6, 0.5], [7.5, 0.16], [WAVE_S, 0.07]],
} as const;

function tidal(making: Making): Going {
  const { deps, there } = making;
  const { rng } = deps;
  const much = there.presence;
  const places = ([[-26, 1], [21, 0.86]] as const).map(([along, less]) => {
    const at = making.from(making.along(along, 9), 26);
    const loud = much * less;
    return {
      next: deps.ctx.currentTime + rng.range(0, 3),
      parts: [
        [making.noise(at, 'brown', [['lowpass', 330, 0.6]], 0), WAVE.low, 1.24 * loud],
        [making.noise(at, 'pink', [['bandpass', 640, 0.45]], 0), WAVE.breaks, 0.68 * loud],
        [making.noise(at, 'white', [['bandpass', 3600, 0.4]], 0), WAVE.sand, 0.124 * loud],
      ] as const,
    };
  });
  return making.going({
    pump: (now, until) => {
      let many = 0;
      for (const place of places) {
        if (place.next > until) continue;
        const [t, size, slow] = [Math.max(place.next, now), rng.range(0.55, 1), rng.range(0.94, 1.22)];
        for (const [{ gain }, goes, loud] of place.parts) {
          gain.cancelScheduledValues(t);
          gain.setValueAtTime(goes[0][1] * loud, t);
          for (const [at, level] of goes.slice(1)) gain.linearRampToValueAtTime(lerp(goes[0][1], level, size) * loud, t + at * slow);
        }
        // It comes in, and is higher as it goes over than it was or will be.
        const { filter } = place.parts[1][0];
        filter.setValueAtTime(420, t);
        filter.linearRampToValueAtTime(980, t + 2.3 * slow);
        filter.linearRampToValueAtTime(420, t + 5.6 * slow);
        // "An enormous slow inhale and release." There is a breath between one and the next.
        place.next = t + WAVE_S * slow + rng.range(0, 1.8);
        many += 1;
      }
      return many;
    },
  });
}

/** How many different laps there are. */
const LAPS = 6;

function lapping(making: Making, hurried: () => number): Going {
  const { deps, there } = making;
  const { ctx, bank, rng, mixer } = deps;
  const places = [making.from(making.along(-1.6), 5), making.from(making.along(2.1), 5)];
  // Under all of it there is a good deal of water not doing very much.
  making.noise(places[0]!, 'brown', [['lowpass', 260, 0.6]], 0.05 * there.presence);
  let [next, chop, after] = [ctx.currentTime, 0, 0];
  return making.going({
    moved: (x, z, broken) => {
      chop = broken;
      const abreast = making.abreast(x, z);
      places[0]!.setPosition(...making.along(abreast - 1.8));
      places[1]!.setPosition(...making.along(abreast + 2.3));
    },
    pump: (now, until) => {
      let many = 0;
      for (; next < until; many += 1) {
        const t = Math.max(next, now);
        // A wake comes in one after another, and hurries. The rest of the time it never becomes a rhythm.
        const wake = hurried();
        const which = rng.int(0, LAPS);
        const source = ctx.createBufferSource();
        source.buffer = bank.made(`lap-${which}`, 0.62, (out, dice, sampleRate) => fillLap(out, dice, sampleRate));
        source.playbackRate.value = rng.range(0.78, 1.25) * lerp(1, 0.86, wake);
        const gain = ctx.createGain();
        gain.gain.value = 2.4 * there.presence * mixer.shaping.peakScale * lerp(0.4, 1, Math.max(clamp01(chop * 1.6), wake)) * rng.range(0.45, 1) * (after > 0 ? 0.6 : 1);
        source.connect(gain).connect(places[rng.bool(0.5) ? 0 : 1]!.input);
        source.start(t);
        // Now and then there are two or three of them, falling over each other.
        after = after > 0 ? after - 1 : rng.bool(0.3) ? rng.int(1, 3) : 0;
        const every = after > 0 ? rng.range(0.16, 0.34) : lerp(rng.range(0.9, 2.9), rng.range(0.5, 1.2), clamp01(chop * 1.4));
        next = t + lerp(every, rng.range(0.44, 0.56), wake);
      }
      return many;
    },
  });
}

/** It comes up the rock, and a little of it is shut in there, and it goes back. */
function fillLap(out: Float32Array, rng: LayerDeps['rng'], sampleRate: number): void {
  fillBubbles(out, rng, sampleRate, { ...LAP, within: [0.04, 0.3] });
  let low = 0;
  const loud = 0.5 * Math.max(...out.map(Math.abs));
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    low += 0.11 * ((rng.next() * 2 - 1) - low);
    out[i] = (out[i]! + low * loud * 1.6 * Math.min(1, t / 0.07) * Math.exp(-t * 8)) * Math.min(1, (out.length - i) / (0.05 * sampleRate));
  }
}

function slow(making: Making): Going {
  const { deps, there } = making;
  const { ctx, bank, rng, mixer } = deps;
  const body = making.from(making.along(0, 6), 6);
  making.noise(body, 'brown', [['lowpass', 300, 0.5]], 0.5 * there.presence);
  let next = ctx.currentTime + rng.range(3, 9);
  return making.going({
    moved: (x, z) => body.setPosition(...making.along(making.abreast(x, z), 6)),
    pump: (now, until) => {
      if (next > until) return 0;
      const t = Math.max(next, now);
      const source = ctx.createBufferSource();
      source.buffer = bank.made('lap-0', 0.62, (out, dice, sampleRate) => fillLap(out, dice, sampleRate));
      source.playbackRate.value = rng.range(0.55, 0.8);
      const gain = ctx.createGain();
      gain.gain.value = 3 * there.presence * mixer.shaping.peakScale * rng.range(0.4, 1);
      source.connect(gain).connect(body.input);
      source.start(t);
      next = t + rng.range(7, 24);
      return 1;
    },
  });
}

/** "Running somewhere below the rock you are standing on, with no visible source and no visible outlet." */
function under(making: Making, much: number): Going {
  const beneath = making.from([0, -2, 0], 2.5, 0);
  const stone = making.under(720, 1.1, beneath);
  making.bubbling(stone, 'gurgle', 4.1, GURGLE, 0.6 * much, 0.8);
  making.bubbling(stone, 'tumble', 4.7, TUMBLE, 0.42 * much, 1.06);
  making.noise(beneath, 'pink', [['bandpass', 420, 0.8]], 0.05 * much, true);
  return making.going({ moved: (x, z) => beneath.setPosition(x, -2, z) });
}

/**
 * "A hiss. Continuous." What is behind it comes and goes. There is one of these
 * to a vent, and what there is of all three of them, from the middle, is more
 * than there is of the wind: it "fills the space that reverb would normally
 * occupy", and it is only when it stops that anybody knows that it was there.
 */
function steaming(making: Making, vent: Place, { much = 1.6 * making.there.presence, nearM = 5, tuned = true } = {}): Going {
  const { ctx, rng } = making.deps;
  const at = making.from(vent, nearM);
  const hiss = making.noise(at, 'white', [['bandpass', rng.range(3000, 3600), 1.9], ['highpass', 900, 0.5]], 0.3 * much, tuned);
  making.noise(at, 'white', [['highpass', 5200, 0.5]], 0.032 * much);
  making.noise(at, 'pink', [['bandpass', 520, 1.4]], 0.13 * much, tuned);
  for (const [hz, depth] of [[rng.range(0.11, 0.16), 0.24], [rng.range(0.5, 0.8), 0.1], [rng.range(6, 9), 0.05]] as const) {
    const wavers = ctx.createOscillator();
    wavers.frequency.value = hz;
    const by = ctx.createGain();
    by.gain.value = depth * 0.3 * much;
    wavers.connect(by).connect(hiss.gain);
    wavers.start();
    making.sources.push(wavers);
    making.nodes.push(by);
  }
  return making.going();
}

export class WaterBed implements PumpableLayer {
  private readonly output: GainNode;
  private there: WaterThere | null = null;
  private lots: Going[] = [];
  private readonly tuned: Tuned[] = [];
  /** How many semitones off the note it was made at it has settled. */
  private settled = 0;
  private hurriedUntil = 0;
  private readonly was = { x: Infinity, z: Infinity, chop: Infinity };
  private disposed = false;
  /** What all of the hiss goes through. */
  private readonly valve: GainNode;

  constructor(private readonly deps: LayerDeps) {
    this.output = deps.ctx.createGain();
    this.output.connect(deps.destination);
    this.valve = deps.ctx.createGain();
    this.valve.connect(this.output);
  }

  /** What there is here, or nothing. */
  place(there: WaterThere | null): void {
    this.clear();
    this.there = there;
    if (!there || this.disposed) return;
    const making = (into = this.output): Making => new Making(this.deps, there, this.tuned, into);
    const { flow, kind, presence, vents, newVent } = there;
    if (flow === 'running') this.lots.push(running(making()));
    else if (flow === 'rushing') this.lots.push(rushing(making()));
    else if (flow === 'tidal') this.lots.push(tidal(making()));
    else if (flow === 'lapping') this.lots.push(lapping(making(), () => clamp01((this.hurriedUntil - this.deps.ctx.currentTime) / 6)));
    else if (flow === 'slow') this.lots.push(slow(making()));
    // A tarn is still. What fills it is under the stones, and is not.
    else if (kind === 'tarn') this.lots.push(under(making(), presence));
    if (vents) {
      vents.forEach((vent, k) => this.lots.push(steaming(making(this.valve), vent, { tuned: k === 0 })));
      // "And under it, very faint, water moving somewhere underneath you."
      this.lots.push(under(making(), presence * 0.3));
    }
    // Nothing much, until they are in the tub, and then it is at their elbow.
    if (newVent) this.lots.push(steaming(making(), newVent, { much: 1.2 * presence, nearM: 1.4, tuned: false }));
  }

  /** Whether any of it can be heard at all. */
  get heard(): boolean {
    return this.lots.length > 0;
  }

  /** Whoever is listening is there, and the water is this broken up, 0..1. */
  setState(x: number, z: number, chop: number): void {
    const { was } = this;
    if (Math.abs(x - was.x) + Math.abs(z - was.z) < 0.12 && Math.abs(chop - was.chop) < 0.04) return;
    [was.x, was.z, was.chop] = [x, z, chop];
    for (const { moved } of this.lots) moved?.(x, z, chop);
  }

  /** The note of it goes up or down by so many semitones, for so long, or for good. */
  turn(by: number, forS?: number): void {
    const now = this.deps.ctx.currentTime;
    if (forS === undefined) {
      this.settled += Math.abs(this.settled + by) > STAYS_WITHIN ? -by : by;
      this.tuneTo(this.settled, now, 0.5);
      return;
    }
    this.tuneTo(this.settled + by, now, 0.9);
    this.tuneTo(this.settled, now + forS, 1.6);
  }

  /** Something went by out there, and what laps laps to that. */
  hurry(forS: number): void {
    this.hurriedUntil = this.deps.ctx.currentTime + forS;
  }

  /** Nothing at all from it, for that long. */
  hold(forS: number): void {
    const { gain } = this.output;
    const now = this.deps.ctx.currentTime;
    gain.setTargetAtTime(0, now, 0.03);
    gain.setTargetAtTime(1, now + forS, 0.12);
  }

  /** "The hiss that lay over everything is gone", for that long, "then it comes back on, all three at once", with all of that behind it. */
  stop(forS: number): void {
    const { gain } = this.valve;
    const now = this.deps.ctx.currentTime;
    gain.setTargetAtTime(0, now, 0.28);
    gain.setTargetAtTime(1.9, now + forS, 0.06);
    gain.setTargetAtTime(1, now + forS + 0.7, 1.8);
  }

  pump(now: number): number {
    let many = 0;
    for (const { pump } of this.lots) many += pump?.(now, now + AHEAD_S) ?? 0;
    return many;
  }

  private tuneTo(semitones: number, from: number, over: number): void {
    const { sampleRate } = this.deps.ctx;
    for (const { param, made } of this.tuned) param.setTargetAtTime(Math.min(made * semitonesToRatio(semitones), sampleRate * 0.45), from, over);
  }

  private clear(): void {
    const { currentTime } = this.deps.ctx;
    for (const { sources, nodes, emitters } of this.lots) {
      for (const source of sources) {
        safeStop(source, currentTime);
        safeDisconnect(source);
      }
      for (const node of nodes) safeDisconnect(node);
      for (const emitter of emitters) emitter.dispose();
    }
    // Whatever had been stopped at the last one of them is not stopped here.
    for (const { gain } of [this.output, this.valve]) gain.cancelScheduledValues(0).setValueAtTime(1, currentTime);
    this.lots = [];
    this.tuned.length = 0;
    this.settled = 0;
    this.hurriedUntil = 0;
    this.was.x = Infinity;
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
    safeDisconnect(this.valve);
    safeDisconnect(this.output);
  }
}
