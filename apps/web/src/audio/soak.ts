/**
 * A box of hot water, with a pipe running into it that has never been turned off.
 *
 *  - stream : what the pipe lets go of, into more water. Close and broken and
 *             not loud, because it is there all night
 *  - boards : the same on to bare wood, which is a drum
 *  - note   : of the air there is over the water. It goes up as the box fills,
 *             as a bottle's does, so somebody with their back to it knows how
 *             it is getting on
 *  - over   : what a full one lets go of, over the far end and down the outside
 *  - hole   : what goes down it with the plug out. A gulp at a time, closer
 *             together the less there is, and then the noise everybody knows
 *  - body   : somebody getting in, which is mostly what comes over the sides,
 *             and out again. A hand, a chain, and the water going on by itself
 */

import { safeDisconnect } from './context.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps, PumpableLayer } from './layer.js';
import { clamp01, lerp, mapExp, smoothstep } from './math.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { Synth, noiseLoop, type NoiseLoop } from './synth.js';
import { LookaheadWindow, PoissonScheduler } from './voices.js';

type Place = readonly [x: number, y: number, z: number];

export interface SoakHeard {
  /** 0 the boards, 1 the brim. */
  readonly level: number;
  readonly plugged: boolean;
  /** 0..1: how much the water is moving about. */
  readonly stir: number;
  /** How far off whoever is listening is, metres. */
  readonly metres: number;
}

/** Nothing is worked out for somebody who could not hear it. */
const EARSHOT_M = 22;
/** Under this much in it, what comes out of the pipe is falling on wood. */
const ON_BOARDS = 0.035;
const ON_WATER = 0.14;

/** What the box is tuned to, this full. */
export const boxHz = (level: number): number => mapExp(clamp01(level), 215, 560);

interface Running {
  readonly stream: NoiseLoop;
  readonly boards: NoiseLoop;
  readonly note: NoiseLoop;
  readonly over: NoiseLoop;
}

export class SoakKit implements PumpableLayer {
  /** Where the pipe is, and where the hole is, which is the end it runs over as well. */
  private readonly pipe: SpatialEmitter;
  private readonly hole: SpatialEmitter;
  /** Your own arm's length. */
  private readonly near: Synth;
  private readonly atPipe: Synth;
  private readonly atHole: Synth;
  private readonly bubbles: PoissonScheduler;
  private readonly gulps: PoissonScheduler;
  private readonly laps: PoissonScheduler;
  private readonly window = new LookaheadWindow();
  private readonly times = new Float64Array(12);
  private running: Running | null = null;
  private now: SoakHeard = { level: 1, plugged: true, stir: 0, metres: 0 };

  constructor(
    private readonly deps: LayerDeps,
    /** Where what is done with hands goes. */
    hands: AudioNode,
    panningModel: SpatialQuality = 'auto',
  ) {
    const { ctx, destination, rng } = deps;
    const near = { panningModel, refDistance: 1.2, maxDistance: 30 };
    this.pipe = new SpatialEmitter(ctx, destination, near);
    this.hole = new SpatialEmitter(ctx, destination, near);
    this.near = new Synth(deps, hands);
    this.atPipe = new Synth(deps, this.pipe.input);
    this.atHole = new Synth(deps, this.hole.input);
    this.bubbles = new PoissonScheduler(rng);
    this.gulps = new PoissonScheduler(rng);
    this.laps = new PoissonScheduler(rng);
  }

  /** Where there is one, or null for somewhere there is not. */
  place(at: { readonly pipe: Place; readonly hole: Place } | null): void {
    if (!at) {
      this.stop();
      return;
    }
    this.pipe.setPosition(...at.pipe, 0.001);
    this.hole.setPosition(...at.hole, 0.001);
    if (this.running) return;
    const { deps, pipe, hole } = this;
    this.running = {
      stream: noiseLoop(deps, pipe.input, 'white', [['highpass', 900, 0.5], ['bandpass', 2700, 0.55]]),
      boards: noiseLoop(deps, pipe.input, 'pink', [['bandpass', 460, 1.6]]),
      note: noiseLoop(deps, pipe.input, 'pink', [['bandpass', boxHz(1), 8]]),
      over: noiseLoop(deps, hole.input, 'white', [['bandpass', 4300, 0.8]]),
    };
    this.window.reset(deps.ctx.currentTime);
    this.apply();
  }

  /** Every step. Allocation-free. */
  setState(next: SoakHeard): void {
    this.now = next;
    this.apply();
  }

  private apply(): void {
    const { running } = this;
    if (!running) return;
    const { ctx } = this.deps;
    const t = ctx.currentTime;
    const { plugged, stir, metres } = this.now;
    const level = clamp01(this.now.level);
    const heard = metres < EARSHOT_M;
    const water = smoothstep(ON_BOARDS, ON_WATER, level);
    // It has less far to fall the more there is.
    const drop = 1 - level;
    const set = (loop: NoiseLoop, to: number): void => void loop.gain.gain.setTargetAtTime(heard ? to : 0, t, 0.25);
    set(running.stream, water * lerp(0.05, 0.11, drop));
    set(running.boards, (1 - water) * 0.42);
    set(running.note, lerp(0.16, 0.42, drop));
    set(running.over, smoothstep(0.985, 1, level) * 0.018);
    running.note.filters[0]?.frequency.setTargetAtTime(safeFrequency(boxHz(level), ctx.sampleRate), t, 0.2);

    this.bubbles.setRate(heard ? lerp(32, lerp(8, 15, drop), water) : 0, t);
    this.gulps.setRate(heard && !plugged ? lerp(9, 2.8, Math.sqrt(level)) : 0, t);
    this.laps.setRate(heard && stir > 0.04 ? 5 * stir * water : 0, t);
  }

  pump(now: number): number {
    if (!this.running) return 0;
    const horizon = this.window.advance(now);
    if (horizon === null) return 0;
    return (
      this.each(this.bubbles, horizon, (t) => this.fromThePipe(t)) +
      this.each(this.gulps, horizon, (t) => this.gulp(t)) +
      this.each(this.laps, horizon, (t) => this.lap(t))
    );
  }

  private each(scheduler: PoissonScheduler, horizon: number, play: (time: number) => void): number {
    const count = scheduler.collect(horizon, this.times);
    for (let i = 0; i < count; i += 1) play(this.times[i]!);
    return count;
  }

  /** One of what makes a stream of water sound like one: a bubble shutting, or a drop on a board. */
  private fromThePipe(t: number): void {
    const { rng } = this.deps;
    const { level } = this.now;
    if (rng.next() > smoothstep(ON_BOARDS, ON_WATER, level)) {
      this.atPipe.grain(t, 0.35, rng.range(700, 1500), 2.4, 0.0006, rng.range(0.01, 0.024), rng.range(0.06, 0.2), rng.range(0.8, 1.2));
      return;
    }
    const note = boxHz(level) * rng.range(1.1, 3.1);
    this.atPipe.thump(t, note, note * rng.range(1.25, 1.7), 0.03, rng.range(0.02, 0.045), rng.range(0.02, 0.09) * lerp(0.75, 1.2, 1 - level));
  }

  private gulp(t: number): void {
    const { rng } = this.deps;
    const last = 1 - smoothstep(0.02, 0.35, this.now.level);
    const note = rng.range(105, 190) * lerp(1, 1.7, last);
    const loud = this.now.level < ON_BOARDS ? 0.4 : 1;
    this.atHole.thump(t, note, note * rng.range(1.5, 2.2), 0.05, rng.range(0.05, 0.09), rng.range(0.09, 0.2) * loud);
    this.atHole.noiseBurst(t + 0.02, 420 + 500 * last, 1.6, 0.012, 0.05, 0.07 * loud, 'bandpass', 260 + 700 * last);
  }

  /** Off one side of it and back to the other. */
  private lap(t: number): void {
    const { rng } = this.deps;
    this.near.noiseBurst(t, rng.range(380, 760), 1.3, 0.05, rng.range(0.06, 0.12), 0.14 * this.now.stir * this.fromHere(), 'bandpass', rng.range(260, 420));
  }

  /** How much there is left of a thing done at the box, from where they are. */
  private fromHere(): number {
    return 1 / (1 + this.now.metres / 2);
  }

  /** Whoever it is goes down into it, and what there is no room for any more comes over the sides. */
  getIn(when?: number): number {
    const { near } = this;
    const { rng } = this.deps;
    const t = near.at(when);
    const full = smoothstep(0.2, 1, this.now.level);
    near.thump(t + 0.06, 96, 62, 0.12, 0.2, 0.16);
    near.noiseBurst(t, 700, 0.7, 0.2, 0.3, 0.42, 'bandpass', 340, undefined, 'pink');
    let end = near.noiseBurst(t + 0.22, 2300, 0.6, 0.14, 0.45, 0.2 * full, 'bandpass', 950);
    // And goes on running off the edge, and stops.
    for (let i = 0; i < Math.round(26 * full); i += 1) {
      const after = 0.35 + 1.7 * rng.next() ** 1.7;
      end = Math.max(end, near.grain(t + after, 0.6, rng.range(1100, 3400), 1.8, 0.001, rng.range(0.012, 0.03), rng.range(0.05, 0.18) * (1 - after / 2.6), rng.range(0.8, 1.4), rng.range(-0.7, 0.7)));
    }
    return end;
  }

  /** Up out of it, with a good deal of it still on them. */
  getOut(when?: number): number {
    const { near } = this;
    const { rng } = this.deps;
    const t = near.at(when);
    near.noiseBurst(t, 520, 0.7, 0.14, 0.3, 0.38, 'bandpass', 1050, undefined, 'pink');
    let end = near.noiseBurst(t + 0.16, 1500, 0.6, 0.1, 0.5, 0.17, 'bandpass', 2600);
    for (let i = 0; i < 22; i += 1) {
      const after = 0.3 + 2.1 * rng.next() ** 1.5;
      const note = rng.range(900, 2100);
      end = Math.max(end, near.thump(t + after, note, note * 1.6, 0.016, 0.03, rng.range(0.02, 0.08) * (1 - after / 3)));
    }
    return end;
  }

  /** One way through it, with a hand. */
  swish(hard: number, when?: number): number {
    const { near } = this;
    const { rng } = this.deps;
    const much = clamp01(hard);
    const t = near.at(when);
    near.noiseBurst(t, 460 + 420 * much, 1, 0.06, 0.1 + 0.1 * much, (0.1 + 0.24 * much) * rng.range(0.85, 1.15), 'bandpass', 300, undefined, 'pink');
    return near.noiseBurst(t + 0.03, 2100 + 900 * much, 0.8, 0.05, 0.07 + 0.06 * much, 0.025 + 0.06 * much, 'bandpass', 1500);
  }

  /** A chain, and a plug coming up out of a hole, or being put back down it. */
  plug(out: boolean, when?: number): number {
    const { near } = this;
    const { rng } = this.deps;
    const t = near.at(when);
    for (let i = 0; i < 6; i += 1) near.modalRing(t + i * rng.range(0.03, 0.05), [2750, 4480, 6900], 22, 0.02, rng.range(0.03, 0.07), undefined, 0.9);
    const then = t + 0.24;
    if (!out) {
      near.noiseBurst(then, 340, 1.2, 0.002, 0.04, 0.12, 'bandpass', 200, undefined, 'pink');
      return near.thump(then, 210, 104, 0.03, 0.08, 0.24);
    }
    // It does not want to, and then it does.
    near.noiseBurst(then + 0.03, 300, 0.9, 0.05, 0.3, 0.13, 'bandpass', 620, undefined, 'pink');
    return near.thump(then, 128, 390, 0.045, 0.06, 0.24);
  }

  /** The last of it. */
  slurp(when?: number): number {
    const { atHole } = this;
    const { rng } = this.deps;
    let t = atHole.at(when);
    let end = t;
    for (let i = 0; i < 26; i += 1) {
      const k = i / 25;
      const hz = mapExp(k, 330, 1250) * rng.range(0.9, 1.12);
      end = atHole.noiseBurst(t, hz, 3.4, 0.006, lerp(0.05, 0.026, k), lerp(0.24, 0.5, Math.sin(Math.PI * Math.min(1, k * 1.15))), 'bandpass', hz * 1.3);
      t += lerp(0.085, 0.036, k) * rng.range(0.8, 1.2);
    }
    return Math.max(end, atHole.thump(t + 0.03, 240, 690, 0.05, 0.07, 0.26));
  }

  private stop(): void {
    const { running } = this;
    if (!running) return;
    this.running = null;
    const { ctx } = this.deps;
    const t = ctx.currentTime;
    for (const loop of Object.values(running) as NoiseLoop[]) {
      loop.gain.gain.setTargetAtTime(0, t, 0.05);
      loop.source.stop(t + 0.4);
      this.near.cleanupLater([loop.gain, ...loop.filters], 0.5);
    }
    for (const each of [this.bubbles, this.gulps, this.laps]) each.setRate(0, t);
  }

  dispose(): void {
    this.stop();
    this.pipe.dispose();
    this.hole.dispose();
    safeDisconnect(this.pipe.input);
    safeDisconnect(this.hole.input);
  }
}
