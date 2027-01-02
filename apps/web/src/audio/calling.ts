/**
 * Your own voice, what sends it back, and the loon.
 *
 *  - hands  : one clap, cupped, with the air in it
 *  - voice  : somebody doing a loon through their hands. Two soft partials that
 *             go through the hollow the hands make, and a good deal of breath.
 *             Pushed up it does not slide, it breaks, as a voice does
 *  - loon   : the same three notes from something that means them
 *  - echoes : what the narrows, the slot and the wash each send back. A line for
 *             every return, with its top taken off and a side to come from. The
 *             machine's finishing tone and a stone going across the water go down
 *             it too, because the campsites say they do
 */

import { WAIL } from './calls.js';
import { safeDisconnect, safeStop } from './context.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps } from './layer.js';
import { clamp01, lerp, mapExp, smoothstep } from './math.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { Synth } from './synth.js';

/* -------------------------------------------------------------------------- */
/* What comes back                                                            */
/* -------------------------------------------------------------------------- */

export interface HeardEcho {
  readonly afterS: number;
  readonly level: number;
  readonly darker: number;
  readonly changed?: number;
  /** Something in the direction it comes back from. */
  readonly from: readonly [x: number, y: number, z: number];
}

/** As loud wherever it is: how much is left of it is already in the number. */
const NO_FURTHER_AWAY = { rolloffFactor: 0, refDistance: 1, maxDistance: 1000 } as const;
/** What comes from one side is in both ears half of what it would be from everywhere, and the number is next to what went out. */
const FROM_ONE_SIDE = Math.SQRT2;

export class Echoes {
  /** Whatever carries goes in here as well as where it was going. */
  readonly input: GainNode;
  private lines: { readonly nodes: readonly AudioNode[]; readonly wobble: OscillatorNode | null; readonly emitter: SpatialEmitter }[] = [];

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly panningModel: SpatialQuality = 'auto',
  ) {
    this.input = ctx.createGain();
  }

  get count(): number {
    return this.lines.length;
  }

  set(echoes: readonly HeardEcho[]): void {
    this.clear();
    const { ctx } = this;
    this.lines = echoes.map(({ afterS, level, darker, changed = 0, from }) => {
      // The longest it can be has to be said, or a browser stops at a second.
      const line = ctx.createDelay(afterS + 0.25);
      line.delayTime.value = afterS;
      const far = ctx.createBiquadFilter();
      far.type = 'lowpass';
      far.frequency.value = safeFrequency(mapExp(1 - clamp01(darker), 420, 7600), ctx.sampleRate);
      far.Q.value = 0.5;
      const thin = ctx.createBiquadFilter();
      thin.type = 'highpass';
      thin.frequency.value = 120;
      thin.Q.value = 0.5;
      const left = ctx.createGain();
      left.gain.value = clamp01(level) * FROM_ONE_SIDE;
      const emitter = new SpatialEmitter(ctx, this.destination, { panningModel: this.panningModel, ...NO_FURTHER_AWAY });
      emitter.setPosition(...from, 0.001);
      this.input.connect(line).connect(far).connect(thin).connect(left).connect(emitter.input);
      // Not the note that went out. A little to either side of it, slowly.
      let wobble: OscillatorNode | null = null;
      const nodes: AudioNode[] = [line, far, thin, left];
      if (changed > 0) {
        wobble = ctx.createOscillator();
        wobble.frequency.value = 0.37;
        const by = ctx.createGain();
        by.gain.value = 0.013 * clamp01(changed);
        wobble.connect(by).connect(line.delayTime);
        wobble.start(ctx.currentTime);
        nodes.push(by);
      }
      return { nodes, wobble, emitter };
    });
  }

  private clear(): void {
    this.input.disconnect();
    for (const { nodes, wobble, emitter } of this.lines) {
      if (wobble) safeStop(wobble);
      for (const node of nodes) safeDisconnect(node);
      emitter.dispose();
    }
    this.lines = [];
  }

  dispose(): void {
    this.clear();
  }
}

/* -------------------------------------------------------------------------- */
/* What goes out                                                              */
/* -------------------------------------------------------------------------- */

/** As low as anybody starts, and as high as it breaks to. */
const LOW_HZ = 318;
const HIGH_HZ = 610;

/** The note, for how far it is being pushed. It gives in the middle, all at once. */
export const voiceHz = (bend: number): number => LOW_HZ * Math.pow(HIGH_HZ / LOW_HZ, lerp(clamp01(bend), smoothstep(0.3, 0.55, clamp01(bend)), 0.72));

interface Voice {
  readonly partials: readonly OscillatorNode[];
  readonly breath: AudioBufferSourceNode;
  readonly trembling: OscillatorNode;
  readonly out: GainNode;
  readonly nodes: readonly AudioNode[];
}

/** How far off one of them has to be before there is nothing left of its top. */
const OUT_THERE_M = 160;

export interface CallingKitOptions {
  panningModel: SpatialQuality;
}

export class CallingKit {
  private readonly output: GainNode;
  private readonly synth: Synth;
  private voiceNow: Voice | null = null;
  private readonly birds: SpatialEmitter[];
  private bird = 0;

  constructor(
    private readonly deps: LayerDeps,
    /** Where a loon is heard. Your own hands are not out there with it. */
    private readonly outside: AudioNode,
    options: Partial<CallingKitOptions> = {},
  ) {
    const { ctx, destination, carries } = deps;
    this.output = ctx.createGain();
    this.output.connect(destination);
    if (carries) this.output.connect(carries);
    this.synth = new Synth(deps, this.output);
    this.birds = Array.from({ length: 3 }, () => new SpatialEmitter(ctx, outside, { panningModel: options.panningModel ?? 'auto', ...NO_FURTHER_AWAY }));
  }

  clap(when?: number): number {
    const { synth } = this;
    const t = synth.at(when);
    const rng = this.deps.rng;
    const note = rng.range(0.94, 1.06);
    // Two palms with a hollow between them, and not at quite the same moment. Most
    // of it is the hollow: the edge is what it is over a fire, and what is left of
    // it when it has been to the far wall and back over a creek is this.
    synth.noiseBurst(t, 620 * note, 1.1, 0.0008, 0.036, 1, 'bandpass', 540);
    synth.noiseBurst(t, 1280 * note, 0.9, 0.0006, 0.022, 0.95, 'bandpass', 820);
    synth.noiseBurst(t + 0.006, 2300 * note, 1.3, 0.0005, 0.012, 0.5);
    return synth.thump(t, 330 * note, 190, 0.018, 0.05, 0.62);
  }

  /** Whether there is a voice at the moment. */
  get singing(): boolean {
    return this.voiceNow !== null;
  }

  /** How high it is being pushed, 0..1, or null for not at all. Every step. */
  voice(bend: number | null): void {
    const { ctx } = this.deps;
    const now = ctx.currentTime;
    if (bend === null) {
      const done = this.voiceNow;
      if (!done) return;
      this.voiceNow = null;
      done.out.gain.setTargetAtTime(0, now, 0.05);
      for (const source of [...done.partials, done.breath, done.trembling]) source.stop(now + 0.5);
      this.synth.cleanupLater(done.nodes, 0.6);
      return;
    }
    this.voiceNow ??= this.begin(now, bend);
    const hz = voiceHz(bend);
    this.voiceNow.partials.forEach((partial, i) => partial.frequency.setTargetAtTime(safeFrequency(hz * (i + 1), ctx.sampleRate), now, 0.014));
  }

  private begin(now: number, bend: number): Voice {
    const { ctx, bank, rng, mixer } = this.deps;
    const { shaping } = mixer;
    const hz = voiceHz(bend);

    const hollow = ctx.createBiquadFilter();
    hollow.type = 'bandpass';
    hollow.frequency.value = 560;
    hollow.Q.value = 0.8;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(Math.min(0.42 * shaping.peakScale, shaping.ceiling), now + 0.07 * shaping.attackScale);
    hollow.connect(out).connect(this.output);

    // Nobody holds one quite steady, and less so the longer it goes on.
    const trembling = ctx.createOscillator();
    trembling.frequency.value = rng.range(4.8, 5.7);
    const tremble = ctx.createGain();
    tremble.gain.setValueAtTime(3, now);
    tremble.gain.linearRampToValueAtTime(17, now + 1.6);
    trembling.connect(tremble);
    trembling.start(now);

    const mixed: AudioNode[] = [];
    const partials = [1, 0.26, 0.07].map((loud, i) => {
      const partial = ctx.createOscillator();
      partial.type = i === 0 ? 'triangle' : 'sine';
      partial.frequency.value = safeFrequency(hz * (i + 1), ctx.sampleRate);
      tremble.connect(partial.detune);
      const gain = ctx.createGain();
      gain.gain.value = loud;
      partial.connect(gain).connect(hollow);
      partial.start(now);
      mixed.push(gain);
      return partial;
    });

    const breath = ctx.createBufferSource();
    breath.buffer = bank.loop('pink');
    breath.loop = true;
    breath.loopEnd = bank.loopEnd('pink');
    const air = ctx.createBiquadFilter();
    air.type = 'bandpass';
    air.frequency.value = 1150;
    air.Q.value = 0.6;
    const loose = ctx.createGain();
    loose.gain.value = 0.5;
    breath.connect(air).connect(loose).connect(out);
    breath.start(now, rng.range(0, Math.max(0.01, breath.loopEnd - 0.01)));

    return { partials, breath, trembling, out, nodes: [hollow, out, tremble, air, loose, ...mixed] };
  }

  /**
   * One of them, from over there.
   *
   * Two if they are near, because there is a pair of them and the second never
   * waits for the first to finish. What it sounds like from down the lake is
   * mostly the lake: nothing on top, and it comes on rather than starting.
   */
  loon(from: { readonly x: number; readonly y: number; readonly z: number }, metres: number, both = false, when?: number): number {
    const { ctx, rng, mixer, carries } = this.deps;
    const { shaping } = mixer;
    const away = clamp01(metres / OUT_THERE_M);
    const loud = lerp(0.42, 0.13, Math.sqrt(away)) * shaping.peakScale;
    let end = 0;
    for (const [starts, pitch, less] of both ? ([[0, 1, 1], [1.05, 1.07, 0.7]] as const) : ([[0, 1, 1]] as const)) {
      const t = this.synth.at(when) + starts;
      const emitter = this.birds[(this.bird = (this.bird + 1) % this.birds.length)]!;
      emitter.setPosition(from.x, from.y + 0.2, from.z, 0.001);
      const slow = rng.range(0.94, 1.1);
      const tune = pitch * rng.range(0.98, 1.03);

      const air = ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = safeFrequency(mapExp(1 - away, 900, 3400), ctx.sampleRate);
      air.Q.value = 0.6;
      const out = ctx.createGain();
      out.gain.value = less;
      air.connect(out).connect(emitter.input);
      // Its own voice comes back to it off the island as well.
      if (carries) out.connect(carries);

      const shape = ctx.createGain();
      shape.connect(air);
      shape.gain.setValueAtTime(0, t);
      const trembling = ctx.createOscillator();
      trembling.frequency.value = 5.6;
      const tremble = ctx.createGain();
      tremble.gain.value = 9;
      trembling.connect(tremble);
      const partials = [1, 0.3, 0.13].map((mix, i) => {
        const partial = ctx.createOscillator();
        partial.type = 'sine';
        tremble.connect(partial.detune);
        const gain = ctx.createGain();
        gain.gain.value = mix;
        partial.connect(gain).connect(shape);
        partial.frequency.setValueAtTime(safeFrequency(WAIL[0]![1] * tune * (i + 1), ctx.sampleRate), t);
        for (const [at, hz] of WAIL.slice(1)) partial.frequency.linearRampToValueAtTime(safeFrequency(hz * tune * (i + 1), ctx.sampleRate), t + at * slow);
        return partial;
      });
      for (const [at, , level] of WAIL.slice(1)) shape.gain.linearRampToValueAtTime(level * loud, t + at * slow);
      end = t + WAIL[WAIL.length - 1]![0] * slow;
      for (const source of [...partials, trembling]) {
        source.start(t);
        source.stop(end + 0.05);
      }
      this.synth.cleanupLater([air, out, shape, tremble], end - ctx.currentTime + 0.2);
    }
    return end;
  }

  dispose(): void {
    this.voice(null);
    for (const emitter of this.birds) emitter.dispose();
    safeDisconnect(this.output);
  }
}
