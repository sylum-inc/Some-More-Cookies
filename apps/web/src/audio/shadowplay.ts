/**
 * What answers a shadow.
 *
 *  - coyotes : several ridges over. One of them takes it up, and then there are
 *              six, and then in the middle of a note there are none. From that
 *              far there is nothing on top of it, and what there is comes back
 *              off the far side of the wash
 *  - feet    : something small, out where the brush starts, that has seen a bird
 *              as big as a house and is telling everybody about it on the ground
 */

import { CLIMBS, HOWL, YODELS, yips, type Line } from './calls.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps } from './layer.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { Synth } from './synth.js';

type Place = readonly [x: number, y: number, z: number];

/** Who comes in, and when: as what, how high a voice, how loud, and from which end of the ridge. */
const CHORUS: readonly (readonly [at: number, line: Line, pitch: number, loud: number, along: 0 | 1 | 2])[] = [
  [0, HOWL, 1, 1, 1],
  [1.9, CLIMBS, 1.1, 0.8, 0],
  [2.7, yips(5, 0.23), 1, 0.62, 1],
  [3.1, YODELS, 1.22, 0.7, 2],
  [3.6, HOWL, 1.2, 0.72, 0],
  [4.1, yips(7, 0.19), 1.36, 0.55, 2],
  [4.4, YODELS, 0.96, 0.74, 1],
  [5.0, CLIMBS, 1.3, 0.66, 2],
  [5.4, YODELS, 1.38, 0.6, 0],
  [5.8, yips(9, 0.17), 1.16, 0.55, 1],
  [6.2, HOWL, 0.92, 0.85, 0],
  [6.3, CLIMBS, 1.18, 0.6, 1],
  [6.5, YODELS, 1.2, 0.7, 2],
  [6.8, yips(6, 0.2), 1.42, 0.5, 0],
  [6.9, HOWL, 1.32, 0.75, 1],
];
/** And that is all of them. */
export const CHORUS_ENDS_S = 7.9;
/** The loudest that one of them is by the time it gets here. */
const FROM_THERE = 0.155;
/** Nothing over this comes that far. */
const AIR_HZ = 1700;
/** How far along the ridge there are any, as a share of how far off it is. */
const RIDGE = 0.22;

/** How many are at it, at each of those. For whoever wants to count them. */
export const howManyAt = (seconds: number): number =>
  CHORUS.filter(([at, line]) => seconds >= at && seconds < Math.min(at + line[line.length - 1]![0], CHORUS_ENDS_S)).length;

/** Drums on the ground: when each lot of them starts, and how many there are in it. */
const DRUMMED: readonly (readonly [at: number, beats: number])[] = [
  [0, 7],
  [0.66, 5],
  [1.5, 12],
];
const BEAT_S = 0.052;

export class ShadowPlayKit {
  private readonly ridge: readonly SpatialEmitter[];
  private readonly brush: SpatialEmitter;
  private readonly atBrush: Synth;

  constructor(
    private readonly deps: LayerDeps,
    panningModel: SpatialQuality = 'auto',
  ) {
    const { ctx, destination } = deps;
    // As loud wherever it is: how far off they are is in how they sound.
    this.ridge = [0, 1, 2].map(() => new SpatialEmitter(ctx, destination, { panningModel, rolloffFactor: 0, refDistance: 1, maxDistance: 1000 }));
    this.brush = new SpatialEmitter(ctx, destination, { panningModel, refDistance: 2.4, rolloffFactor: 1, maxDistance: 40 });
    this.atBrush = new Synth(deps, this.brush.input);
  }

  /** All of them, from over there. Says when it is over. */
  coyotes([x, y, z]: Place, when?: number): number {
    const { ctx, rng, mixer, carries } = this.deps;
    const { shaping } = mixer;
    const t0 = this.atBrush.at(when);
    const ends = t0 + CHORUS_ENDS_S * rng.range(0.94, 1.06);
    const nodes: AudioNode[] = [];
    const sides = this.ridge.map((emitter, i) => {
      const along = (i - 1) * RIDGE;
      emitter.setPosition(x - z * along, y, z + x * along, 0.001);
      const air = ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = safeFrequency(AIR_HZ, ctx.sampleRate);
      air.Q.value = 0.5;
      // They do not finish. They stop.
      const out = ctx.createGain();
      out.gain.setValueAtTime(1, t0);
      out.gain.setValueAtTime(1, ends - 0.04);
      out.gain.linearRampToValueAtTime(0, ends);
      air.connect(out).connect(emitter.input);
      if (carries) out.connect(carries);
      nodes.push(air, out);
      return air;
    });

    for (const [at, line, pitch, loud, along] of CHORUS) {
      const t = t0 + at + (at === 0 ? 0 : rng.range(-0.12, 0.12));
      const tune = pitch * rng.range(0.97, 1.03);
      const slow = rng.range(0.94, 1.08);
      const over = Math.min(ends, t + line[line.length - 1]![0] * slow);
      const peak = Math.min(FROM_THERE * loud * shaping.peakScale, shaping.ceiling);
      const shape = ctx.createGain();
      shape.connect(sides[along]!);
      shape.gain.setValueAtTime(0, t);
      for (const [when_, , level] of line.slice(1)) shape.gain.linearRampToValueAtTime(level * peak, t + when_ * slow);
      const shakes = ctx.createOscillator();
      shakes.frequency.value = rng.range(5.2, 7);
      const by = ctx.createGain();
      by.gain.value = 14;
      shakes.connect(by);
      const voices = ([
        ['triangle', 1, 1],
        ['sine', 2, 0.22],
      ] as const).map(([wave, partial, much]) => {
        const voice = ctx.createOscillator();
        voice.type = wave;
        by.connect(voice.detune);
        const mix = ctx.createGain();
        mix.gain.value = much;
        voice.connect(mix).connect(shape);
        nodes.push(mix);
        voice.frequency.setValueAtTime(safeFrequency(line[0]![1] * tune * partial, ctx.sampleRate), t);
        for (const [when_, hz] of line.slice(1)) voice.frequency.linearRampToValueAtTime(safeFrequency(hz * tune * partial, ctx.sampleRate), t + when_ * slow);
        return voice;
      });
      for (const source of [...voices, shakes]) {
        source.start(t);
        source.stop(over + 0.05);
      }
      nodes.push(shape, by);
    }
    this.atBrush.cleanupLater(nodes, ends - ctx.currentTime + 0.3);
    return ends;
  }

  /** Something small, on the ground over there, with both feet. */
  feet(at: Place, when?: number): number {
    const { atBrush: synth } = this;
    const { rng } = this.deps;
    this.brush.setPosition(...at, 0.001);
    const t = synth.at(when);
    let end = t;
    for (const [starts, beats] of DRUMMED) {
      const quick = BEAT_S * rng.range(0.92, 1.08);
      for (let i = 0; i < beats; i++) {
        const beat = t + starts + i * quick;
        // It gets going, and the last of them is as hard as any.
        const hard = (0.55 + 0.45 * Math.min(1, i / 3)) * rng.range(0.85, 1);
        synth.noiseBurst(beat, 900, 0.6, 0.0005, 0.015, 0.95 * hard, 'bandpass', 480);
        end = synth.thump(beat, 290, 140, 0.012, 0.022, 0.8 * hard, 'triangle');
      }
    }
    return end;
  }

  dispose(): void {
    for (const emitter of this.ridge) emitter.dispose();
    this.brush.dispose();
  }
}
