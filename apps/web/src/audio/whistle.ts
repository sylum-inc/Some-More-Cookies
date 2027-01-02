/**
 * A blade of grass between two thumbs, and what a cow has to say about it.
 *
 *  - pick  : one coming up from among the others, which squeaks and then gives
 *  - breath: what there is to begin with, and it is most of what anybody gets.
 *            Slack, it is chopped up by the blade going from side to side in it.
 *            Tight, there is no room for it and it is a hiss
 *  - reed  : what it is all for. Two of the same harsh note, not quite together,
 *            through the hollow of both hands. It does not start, it breaks, and
 *            it goes the same way. With the blade nearly right there is some of it
 *            in between one chop and the next, which is how anybody ever finds it
 *  - cow   : a long way off, with the top taken off it, and unhappy
 *
 * How tight it is and whether that is right is the simulation's own business.
 */

import { noteOf, type WhistleState } from '@somemore/sim';
import { safeDisconnect } from './context.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps } from './layer.js';
import { clamp01, lerp, smoothstep } from './math.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { noiseLoop, Synth, type NoiseLoop } from './synth.js';

/** The loudest that each of them is. */
const REED = 0.26;
const NEARLY = 0.17;
const FLAPS = 0.5;
const HISS = 0.08;
const AIR = 0.075;
const COW = 0.048;
/** How far it breaks downwards from as it starts, and to as it goes, in hundredths of a semitone. */
const STARTS = 780;
const GOES = -950;
/** Less breath than this in it and it is over. */
const NOTHING = 0.01;

/** What both hands do to it: three places that ring, how wide each is, and how much of it there is. */
const HOLLOW: readonly (readonly [hz: number, q: number, much: number])[] = [
  [980, 1.5, 1],
  [2150, 2.6, 0.62],
  [3700, 3.2, 0.24],
];

/** A cow, as it goes: seconds in, hertz, how loud, and how far open her mouth is. */
const MOO: readonly (readonly [at: number, hz: number, loud: number, open: number])[] = [
  [0, 112, 0, 240],
  [0.22, 126, 0.5, 290],
  [0.62, 158, 0.9, 560],
  [1.15, 171, 1, 690],
  [1.62, 158, 0.8, 600],
  [2.05, 128, 0.42, 400],
  [2.4, 104, 0, 280],
];

interface Blowing {
  readonly reeds: readonly OscillatorNode[];
  readonly chop: OscillatorNode;
  readonly shaking: readonly OscillatorNode[];
  /** The note that holds, and what there is of it between one chop and the next. */
  readonly holds: GainNode;
  readonly tries: GainNode;
  readonly air: NoiseLoop;
  readonly flap: NoiseLoop;
  readonly hiss: NoiseLoop;
  readonly out: GainNode;
  readonly nodes: readonly AudioNode[];
  spoke: boolean;
}

export class WhistleKit {
  private readonly output: GainNode;
  private readonly synth: Synth;
  private readonly cow: SpatialEmitter;
  private readonly herd: Synth;
  private now: Blowing | null = null;

  constructor(
    private readonly deps: LayerDeps,
    /** Where a cow is heard. */
    outside: AudioNode,
    panningModel: SpatialQuality = 'auto',
  ) {
    const { ctx, destination, carries } = deps;
    this.output = ctx.createGain();
    this.output.connect(destination);
    if (carries) this.output.connect(carries);
    this.synth = new Synth(deps, this.output);
    // As loud wherever she is: how far off that is is in how she sounds.
    this.cow = new SpatialEmitter(ctx, outside, { panningModel, rolloffFactor: 0, refDistance: 1, maxDistance: 1000 });
    this.herd = new Synth(deps, this.cow.input);
  }

  /** Whether any of it is going. */
  get blowing(): boolean {
    return this.now !== null;
  }

  /** One of them, out of the middle of all the rest. */
  pick(when?: number): number {
    const { synth } = this;
    const { rng } = this.deps;
    const t = synth.at(when);
    // A hand going down into it, and then the stem coming up out of its sheath.
    synth.noiseBurst(t, 3100 * rng.range(0.9, 1.1), 0.7, 0.05, 0.16, 0.16);
    const squeaks = t + 0.21;
    for (const [after, hz, to] of [[0, 1650, 2300], [0.045, 1980, 2750]] as const) synth.noiseBurst(squeaks + after, hz * rng.range(0.95, 1.05), 22, 0.012, 0.055, 1.1, 'bandpass', to);
    const gives = squeaks + 0.12;
    synth.noiseBurst(gives, 2400, 0.9, 0.0006, 0.014, 0.42);
    return synth.thump(gives, 260, 150, 0.01, 0.02, 0.1);
  }

  /** How it is this step. Every step, whether there is anything in it or not. */
  blow({ breath, tight, shakes, speaks, slipped }: Pick<WhistleState, 'breath' | 'tight' | 'shakes' | 'speaks' | 'slipped'>): void {
    const { ctx } = this.deps;
    const t = ctx.currentTime;
    if (breath < NOTHING) {
      this.stop(t);
      return;
    }
    const now = (this.now ??= this.begin(t, tight));
    const { sampleRate } = ctx;
    const hz = noteOf(tight);
    now.reeds.forEach((reed, i) => reed.frequency.setTargetAtTime(safeFrequency(hz * (1 + i * 0.0065), sampleRate), t, 0.02));

    const spoke = speaks > 0.5;
    if (spoke !== now.spoke) {
      now.spoke = spoke;
      for (const { detune } of now.reeds) {
        detune.cancelScheduledValues(t);
        if (spoke) {
          detune.setValueAtTime(STARTS, t);
          detune.setTargetAtTime(0, t, 0.026);
        } else if (slipped) detune.setTargetAtTime(GOES, t, 0.045);
        else detune.setTargetAtTime(0, t, 0.03);
      }
    }
    const to = (param: AudioParam, value: number, slow = 0.012): void => void param.setTargetAtTime(value, t, slow);
    // The higher it is the more of it is where an ear is sorest.
    to(now.holds.gain, speaks * REED * lerp(1, 0.62, tight), spoke ? 0.006 : 0.03);
    // Nearer, and it catches more of every one.
    const near = clamp01(shakes / Math.max(NOTHING, breath));
    to(now.tries.gain, breath * (1 - speaks) * NEARLY * near ** 3);
    const slack = 1 - smoothstep(0.3, 0.74, tight);
    to(now.flap.gain.gain, breath * (1 - speaks) * FLAPS * slack);
    to(now.hiss.gain.gain, breath * (1 - speaks) * HISS * smoothstep(0.5, 0.92, tight));
    to(now.hiss.filters[0]!.frequency, safeFrequency(lerp(2300, 4700, tight), sampleRate), 0.05);
    to(now.air.gain.gain, breath * AIR);
    to(now.chop.frequency, lerp(19, 58, smoothstep(0, 0.7, tight)), 0.05);
  }

  private begin(t: number, tight: number): Blowing {
    const { ctx, mixer, rng } = this.deps;
    const { shaping } = mixer;
    const { sampleRate } = ctx;
    const gain = (value: number, into: AudioNode): GainNode => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(into);
      return node;
    };
    const turning = (type: OscillatorType, hz: number): OscillatorNode => {
      const node = ctx.createOscillator();
      node.type = type;
      node.frequency.value = hz;
      node.start(t);
      return node;
    };

    const out = gain(0, this.output);
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(shaping.peakScale, t + 0.03 * shaping.attackScale);

    // From side to side, and for half of that there is nothing coming through.
    const chopped = gain(0.5, out);
    const chop = turning('triangle', 24);
    const by = ctx.createGain();
    by.gain.value = 0.62;
    chop.connect(by).connect(chopped.gain);

    const holds = gain(0, out);
    const tries = gain(0, chopped);
    const rung = HOLLOW.map(([hz, q, much]) => {
      const rings = ctx.createBiquadFilter();
      rings.type = 'bandpass';
      rings.frequency.value = safeFrequency(hz, sampleRate);
      rings.Q.value = q;
      const level = gain(much, holds);
      level.connect(tries);
      rings.connect(level);
      return { rings, level };
    });
    const shaking = [turning('triangle', rng.range(33, 39)), turning('sine', rng.range(5, 6.4))];
    const rough = shaking.map((node, i) => {
      const depth = ctx.createGain();
      depth.gain.value = [34, 13][i]!;
      node.connect(depth);
      return depth;
    });
    // Less of the second of them. As much, and there was nothing there at all six times a second.
    const other = ctx.createGain();
    other.gain.value = 0.36;
    for (const { rings } of rung) other.connect(rings);
    const reeds = [0, 1].map((i) => {
      const reed = turning('sawtooth', safeFrequency(noteOf(tight) * (1 + i * 0.0065), sampleRate));
      for (const depth of rough) depth.connect(reed.detune);
      if (i === 1) reed.connect(other);
      else for (const { rings } of rung) reed.connect(rings);
      return reed;
    });

    return {
      reeds,
      chop,
      shaking,
      holds,
      tries,
      air: noiseLoop(this.deps, out, 'pink', [['bandpass', 1050, 0.6]]),
      flap: noiseLoop(this.deps, chopped, 'pink', [['bandpass', 330, 0.8]]),
      hiss: noiseLoop(this.deps, out, 'white', [['bandpass', 3200, 0.9]]),
      out,
      nodes: [out, chopped, by, holds, tries, other, ...rung.flatMap(({ rings, level }) => [rings, level]), ...rough],
      spoke: false,
    };
  }

  private stop(t: number): void {
    const { now } = this;
    if (!now) return;
    this.now = null;
    now.out.gain.cancelScheduledValues(t);
    now.out.gain.setTargetAtTime(0, t, 0.02);
    const loops = [now.air, now.flap, now.hiss];
    for (const source of [...now.reeds, now.chop, ...now.shaking, ...loops.map(({ source }) => source)]) source.stop(t + 0.25);
    this.synth.cleanupLater([...now.nodes, ...loops.flatMap(({ filters, gain }) => [...filters, gain])], 0.35);
  }

  /** A cow, over there, who would like to know who that is. */
  moo(bearing: number, when?: number): number {
    const { ctx, mixer, rng } = this.deps;
    const { shaping } = mixer;
    const { sampleRate } = ctx;
    const t = this.herd.at(when);
    this.cow.setPosition(Math.cos(bearing) * 60, 0, Math.sin(bearing) * 60, 0.001);
    const [tune, slow] = [rng.range(0.93, 1.07), rng.range(0.95, 1.15)];
    const filter = (type: BiquadFilterType, hz: number, q: number): BiquadFilterNode => {
      const node = ctx.createBiquadFilter();
      node.type = type;
      node.frequency.value = safeFrequency(hz, sampleRate);
      node.Q.value = q;
      return node;
    };
    const [mouth, away] = [filter('lowpass', MOO[0]![3], 3.2), filter('lowpass', 760, 0.6)];
    const shape = ctx.createGain();
    shape.gain.setValueAtTime(0, t);
    mouth.connect(away).connect(shape).connect(this.herd.output);
    // There is something the matter with it at the end.
    const cracks = ctx.createOscillator();
    cracks.type = 'triangle';
    cracks.frequency.value = 23;
    const much = ctx.createGain();
    much.gain.setValueAtTime(8, t);
    much.gain.linearRampToValueAtTime(55, t + MOO[MOO.length - 1]![0] * slow);
    cracks.connect(much);
    const voices = [1, 1.008].map((times) => {
      const voice = ctx.createOscillator();
      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(MOO[0]![1] * tune * times, t);
      for (const [at, hz] of MOO.slice(1)) voice.frequency.linearRampToValueAtTime(hz * tune * times, t + at * slow);
      much.connect(voice.detune);
      voice.connect(mouth);
      return voice;
    });
    for (const [at, , loud, open] of MOO.slice(1)) {
      shape.gain.linearRampToValueAtTime(loud * COW * shaping.peakScale, t + at * slow);
      mouth.frequency.linearRampToValueAtTime(open, t + at * slow);
    }
    const over = t + MOO[MOO.length - 1]![0] * slow;
    for (const source of [...voices, cracks]) {
      source.start(t);
      source.stop(over + 0.05);
    }
    this.herd.cleanupLater([mouth, away, shape, much], over - ctx.currentTime + 0.2);
    return over;
  }

  dispose(): void {
    this.stop(this.deps.ctx.currentTime);
    this.cow.dispose();
    safeDisconnect(this.output);
  }
}
