/**
 * Rain, snow and what follows a flash.
 *
 * All of it was drawn and none of it was heard: a storm at Sweetgrass was the
 * same bed of crickets and pine wind as a clear night, with streaks in front.
 *
 *  - far     : the rain on everything, a wide hiss with its top taken off
 *  - ground  : the weight under it, which only heavy rain has
 *  - drops   : the near ones, each somewhere, on leaves and on the duff, and
 *              one in seven off the end of a branch, which is lower and louder
 *  - roof    : and in under an iron one, all of it at once, a hand's breadth over
 *              somebody's head
 *  - snow    : next to nothing. A soft ticking on a sleeve. What snow mostly does
 *              is take the edge off everything else, and `NightAmbience` has
 *              already stopped the insects.
 *  - thunder : a long way off, and after the light by as long as that takes
 */

import type { LayerDeps, PumpableLayer } from './layer.js';
import { applyPercussive, safeFrequency, shapePercussive } from './envelopes.js';
import { clamp01 } from './math.js';
import { noiseLoop, type NoiseLoop } from './synth.js';
import { GrainVoicePool, LookaheadWindow, PoissonScheduler } from './voices.js';

export interface FallingState {
  /** How hard it is raining, nought to one. */
  rain: number;
  /** And snowing. Never both. */
  snow: number;
  /** Nought to one, which is how much it comes and goes. */
  wind: number;
  /** Nought to one: whether they are in under a roof that it can be heard on. */
  roof: number;
}

/** Near drops a second in the heaviest rain, and flakes on a sleeve in the heaviest snow. */
const DROPS_A_SECOND = 30;
const FLAKES_A_SECOND = 7;

export class FallingBed implements PumpableLayer {
  private readonly output: GainNode;
  private readonly state: FallingState = { rain: 0, snow: 0, wind: 0, roof: 0 };
  private readonly scheduler: PoissonScheduler;
  private readonly window = new LookaheadWindow();
  private readonly times = new Float64Array(16);
  private readonly voices: GrainVoicePool;
  private readonly taps: GrainVoicePool;
  private readonly overhead: GainNode;
  private drum: NoiseLoop | null = null;
  private far: NoiseLoop | null = null;
  private ground: NoiseLoop | null = null;
  private hush: NoiseLoop | null = null;
  private gust: OscillatorNode | null = null;
  private gustDepth: GainNode | null = null;
  private started = false;
  private disposed = false;

  /** `inside` is where what is heard in here with them goes, when the rest of it is outside. */
  constructor(private readonly deps: LayerDeps, inside: AudioNode = deps.destination) {
    this.output = deps.ctx.createGain();
    this.output.connect(deps.destination);
    this.overhead = deps.ctx.createGain();
    this.overhead.connect(inside);
    this.scheduler = new PoissonScheduler(deps.rng);
    this.voices = new GrainVoicePool(deps.ctx, this.output, 14);
    this.taps = new GrainVoicePool(deps.ctx, this.overhead, 10);
  }

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    const { ctx } = this.deps;
    this.far = noiseLoop(this.deps, this.output, 'white', [['highpass', 1500, 0.5], ['lowpass', 6800, 0.5]]);
    this.ground = noiseLoop(this.deps, this.output, 'pink', [['bandpass', 520, 0.45]]);
    this.drum = noiseLoop(this.deps, this.overhead, 'white', [['bandpass', 980, 0.42], ['lowpass', 3600, 0.6]]);
    this.hush = noiseLoop(this.deps, this.output, 'white', [['bandpass', 5400, 0.7]]);
    this.gust = ctx.createOscillator();
    this.gust.frequency.value = 0.13;
    this.gustDepth = ctx.createGain();
    this.gustDepth.gain.value = 0;
    this.gust.connect(this.gustDepth);
    this.gustDepth.connect(this.far.gain.gain);
    this.gust.start(ctx.currentTime);
    this.window.reset(ctx.currentTime);
    this.apply();
  }

  /** Hot path, allocation-free. */
  setState(next: Partial<FallingState>): void {
    if (next.rain !== undefined) this.state.rain = clamp01(next.rain);
    if (next.snow !== undefined) this.state.snow = clamp01(next.snow);
    if (next.wind !== undefined) this.state.wind = clamp01(next.wind);
    if (next.roof !== undefined) this.state.roof = clamp01(next.roof);
    this.apply();
  }

  private apply(): void {
    if (!this.started) return;
    const now = this.deps.ctx.currentTime;
    const { rain, snow, wind, roof } = this.state;
    // It comes on over a couple of seconds, as it does.
    const over = 0.8;
    const far = Math.pow(rain, 0.85) * 0.085;
    this.far?.gain.gain.setTargetAtTime(far, now, over);
    this.gustDepth?.gain.setTargetAtTime(far * 0.35 * wind, now, over);
    this.ground?.gain.gain.setTargetAtTime(rain * rain * 0.3, now, over);
    this.hush?.gain.gain.setTargetAtTime(snow * 0.012, now, over);
    // That is as quick as somebody is in at the door.
    this.drum?.gain.gain.setTargetAtTime(rain * 0.27 * roof, now, 0.15);
    this.scheduler.setRate(rain > 0.02 ? (2 + rain * DROPS_A_SECOND) * (1 + roof) : snow * FLAKES_A_SECOND, now);
  }

  pump(now: number): number {
    if (!this.started || this.disposed) return 0;
    const horizon = this.window.advance(now);
    if (horizon === null) return 0;
    const count = this.scheduler.collect(horizon, this.times);
    for (let i = 0; i < count; i += 1) this.drop(this.times[i] ?? now);
    return count;
  }

  private drop(time: number): void {
    const { ctx, rng, bank, mixer } = this.deps;
    const flake = this.state.rain <= 0.02;
    if (!flake && this.state.roof > 0 && rng.next() < 0.8 * this.state.roof) {
      this.onIron(time);
      return;
    }
    const branch = !flake && rng.next() < 0.14;
    const voice = this.voices.acquire(time);
    const source = ctx.createBufferSource();
    source.buffer = bank.grainForBrightness(flake ? 0.95 : branch ? 0.25 : rng.range(0.5, 0.95));
    source.playbackRate.value = branch ? rng.range(0.5, 0.8) : rng.range(0.9, 1.6);
    voice.filter.type = 'bandpass';
    voice.filter.frequency.value = safeFrequency(
      flake ? rng.range(5200, 7800) : branch ? rng.range(420, 900) : rng.range(1400, 4600),
      ctx.sampleRate,
    );
    voice.filter.Q.value = branch ? 2.2 : rng.range(0.9, 2.4);
    voice.pan?.pan.setValueAtTime(rng.range(-0.9, 0.9), time);
    const end = applyPercussive(
      voice.gain.gain,
      time,
      shapePercussive(
        {
          attack: 0.001,
          decay: flake ? 0.006 : branch ? rng.range(0.04, 0.09) : rng.range(0.008, 0.028),
          peak: flake ? rng.range(0.006, 0.02) : branch ? rng.range(0.14, 0.3) : rng.range(0.03, 0.15),
        },
        mixer.shaping,
      ),
    );
    source.connect(voice.filter);
    source.start(time);
    source.stop(end + 0.02);
    voice.busyUntil = end;
  }

  /** One that has come down on the roof: a small flat knock, and the sheet rings with it. */
  private onIron(time: number): void {
    const { ctx, rng, bank, mixer } = this.deps;
    const voice = this.taps.acquire(time);
    const source = ctx.createBufferSource();
    source.buffer = bank.grainForBrightness(rng.range(0.35, 0.7));
    source.playbackRate.value = rng.range(0.7, 1.3);
    voice.filter.type = 'bandpass';
    voice.filter.frequency.value = safeFrequency(rng.range(620, 2300), ctx.sampleRate);
    voice.filter.Q.value = rng.range(3.5, 9);
    voice.pan?.pan.setValueAtTime(rng.range(-0.8, 0.8), time);
    const end = applyPercussive(voice.gain.gain, time, shapePercussive({ attack: 0.001, decay: rng.range(0.016, 0.055), peak: rng.range(0.08, 0.34) }, mixer.shaping));
    source.connect(voice.filter);
    source.start(time);
    source.stop(end + 0.02);
    voice.busyUntil = end;
  }

  /** Rolls in some seconds after the light, and longer and lower the further off it was, 0..1. */
  thunder(after = 2.4, far = clamp01(after / 5)): void {
    if (this.disposed) return;
    const { ctx, bank, rng, mixer } = this.deps;
    const at = ctx.currentTime + Math.max(0, after);
    const lasts = 2.6 + far * 2.4;
    const source = ctx.createBufferSource();
    // Not the brown, whose weight is all under what an ear or a telephone does.
    source.buffer = bank.loop('pink');
    source.loop = true;
    source.loopEnd = bank.loopEnd('pink');
    const floor = ctx.createBiquadFilter();
    floor.type = 'highpass';
    floor.frequency.value = 42;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.Q.value = 0.6;
    low.frequency.setValueAtTime(820 - far * 520, at);
    low.frequency.exponentialRampToValueAtTime(110, at + lasts);
    const gain = ctx.createGain();
    const peak = Math.min(mixer.shaping.ceiling, (1 - far * 0.5) * mixer.shaping.peakScale);
    gain.gain.setValueAtTime(0, at);
    // It arrives from the near end of the bolt first and the far end last.
    let when = at + 0.05 * mixer.shaping.attackScale;
    gain.gain.linearRampToValueAtTime(peak, when);
    for (let roll = 0; roll < 4; roll += 1) {
      when += rng.range(0.22, 0.5);
      gain.gain.linearRampToValueAtTime(peak * rng.range(0.25, 0.8) * (1 - roll * 0.17), when);
    }
    gain.gain.linearRampToValueAtTime(0, at + lasts);
    source.connect(floor);
    floor.connect(low);
    low.connect(gain);
    gain.connect(this.output);
    source.start(at, rng.range(0, 1));
    source.stop(at + lasts + 0.05);
  }

  stop(fadeSeconds = 1): void {
    if (!this.started) return;
    this.started = false;
    const now = this.deps.ctx.currentTime;
    const end = now + Math.max(0.01, fadeSeconds);
    for (const { gain } of [this.output, this.overhead]) {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, end);
    }
    for (const layer of [this.far, this.ground, this.hush, this.drum]) layer?.source.stop(end);
    this.gust?.stop(end);
    this.scheduler.setRate(0, now);
  }

  dispose(): void {
    if (this.disposed) return;
    this.stop(0.05);
    this.disposed = true;
    this.voices.dispose();
    this.taps.dispose();
    for (const layer of [this.far, this.ground, this.hush, this.drum]) {
      layer?.gain.disconnect();
      for (const filter of layer?.filters ?? []) filter.disconnect();
    }
    this.gustDepth?.disconnect();
    this.output.disconnect();
    this.overhead.disconnect();
  }
}
