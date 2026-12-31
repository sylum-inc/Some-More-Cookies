/**
 * A sheet on a line with a light behind it, and whoever has come to that.
 *
 *  - cloth : run out along the line on its pegs and let down, and after that
 *            whatever the wind does with it
 *  - torch : a metal tube stood on a stump, or taken off it
 *  - wings : of the nearest two in the air. A small one is a flutter beside an
 *            ear. One as wide as a hand is a thing that can be counted
 *  - drone : the beetle. It is heard coming for as long as it takes to get here,
 *            and then it does not so much land on the sheet as hit it
 *  - feet  : a pat on tight cloth, lower the heavier they are
 *  - hiss  : what the beetle has to say about being touched
 *
 * None of it carries. From the log there is a beetle, twice a night.
 */

import type { VisitorKind } from '@somemore/sim';
import { safeDisconnect } from './context.js';
import type { LayerDeps, PumpableLayer } from './layer.js';
import { clamp01, lerp, smoothstep } from './math.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { Synth } from './synth.js';
import { LookaheadWindow, PoissonScheduler } from './voices.js';

export type Place = readonly [x: number, y: number, z: number];

export interface SheetHeard {
  /** 0 is folded over the end of the line, and 1 is all the way down. */
  readonly hung: number;
  /** Metres a second. */
  readonly wind: number;
  /** How far off whoever is listening is, metres. */
  readonly metres: number;
}

interface Wings {
  /** Beats a second. */
  readonly beats: number;
  /** Where the noise of one is, and how much of one there is. */
  readonly hz: number;
  readonly loud: number;
  /** How heavily it comes down, 0..1. */
  readonly weight: number;
}

/** What each of them sounds like. The beetle is a different sort of noise: `drone`. */
export const WINGS: Readonly<Record<VisitorKind, Wings>> = {
  carpet: { beats: 27, hz: 1500, loud: 0.2, weight: 0.08 },
  dagger: { beats: 38, hz: 1150, loud: 0.3, weight: 0.16 },
  underwing: { beats: 30, hz: 820, loud: 0.42, weight: 0.28 },
  pandora: { beats: 13, hz: 480, loud: 0.5, weight: 0.55 },
  polyphemus: { beats: 8, hz: 330, loud: 0.6, weight: 0.75 },
  lacewing: { beats: 24, hz: 2600, loud: 0.08, weight: 0.02 },
  beetle: { beats: 46, hz: 700, loud: 0.095, weight: 1 },
};
/** One of these is a flap, and any quicker is a flutter: a stroke down and one back is more than an ear can part. */
const COUNTED = 16;

/** Nothing is worked out for somebody who could not hear it. */
const EARSHOT_M = 9;
/** Wind that moves a sheet, and wind that cracks it, metres a second. */
const [STIRS, CRACKS] = [0.9, 5];

interface Wing {
  readonly from: SpatialEmitter;
  readonly synth: Synth;
  who: VisitorKind | null;
  next: number;
}

export class MothSheetKit implements PumpableLayer {
  private readonly cloth: SpatialEmitter;
  private readonly beetle: SpatialEmitter;
  private readonly atCloth: Synth;
  private readonly atBeetle: Synth;
  /** Your own arm's length. */
  private readonly near: Synth;
  private readonly wings: readonly Wing[];
  private readonly billows: PoissonScheduler;
  private readonly window = new LookaheadWindow();
  private readonly times = new Float64Array(6);
  private droning: { readonly voices: readonly OscillatorNode[]; readonly gain: GainNode; readonly tone: BiquadFilterNode } | null = null;
  private placed = false;
  private now: SheetHeard = { hung: 0, wind: 0, metres: 0 };

  constructor(
    private readonly deps: LayerDeps,
    /** Where what is done with hands goes. */
    hands: AudioNode,
    panningModel: SpatialQuality = 'auto',
  ) {
    const { ctx, destination, rng } = deps;
    const emitter = (refDistance: number, rolloffFactor: number): SpatialEmitter => new SpatialEmitter(ctx, destination, { panningModel, refDistance, rolloffFactor, maxDistance: 40 });
    this.cloth = emitter(0.8, 1.2);
    this.beetle = emitter(1.6, 1);
    this.atCloth = new Synth(deps, this.cloth.input);
    this.atBeetle = new Synth(deps, this.beetle.input);
    this.near = new Synth(deps, hands);
    this.wings = [0, 1].map(() => {
      const from = emitter(0.4, 2);
      return { from, synth: new Synth(deps, from.input), who: null, next: 0 };
    });
    this.billows = new PoissonScheduler(rng);
  }

  /** The middle of the cloth, or null for somewhere there is not one. */
  place(at: Place | null): void {
    this.placed = at !== null;
    if (!at) {
      this.stop();
      return;
    }
    this.cloth.setPosition(...at, 0.001);
    this.window.reset(this.deps.ctx.currentTime);
  }

  /** Every step. Allocation-free. */
  setState(next: SheetHeard): void {
    this.now = next;
    const heard = this.placed && next.hung >= 1 && next.metres < EARSHOT_M;
    this.billows.setRate(heard ? 1.5 * smoothstep(STIRS, CRACKS, next.wind) : 0, this.deps.ctx.currentTime);
  }

  /** Who the nearest two in the air are, and where. Null for nobody, or for one too far off to hear. */
  fly(which: number, who: VisitorKind | null, x = 0, y = 0, z = 0): void {
    const wing = this.wings[which];
    if (!wing) return;
    if (who) wing.from.setPosition(x, y, z, wing.who === who ? 0.02 : 0.001);
    if (who && !wing.who) wing.next = this.deps.ctx.currentTime;
    wing.who = who;
  }

  /** The beetle in the air, and where, or null for sitting down like everybody else. */
  drone(at: Place | null): void {
    const { ctx } = this.deps;
    const t = ctx.currentTime;
    const { droning } = this;
    if (at && droning) {
      this.beetle.setPosition(...at, 0.03);
      return;
    }
    if (at) {
      this.beetle.setPosition(...at, 0.001);
      const { beats, loud } = WINGS.beetle;
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 780;
      tone.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      tone.connect(gain);
      gain.connect(this.beetle.input);
      // A wing each side, and the two of them never quite together.
      const voices = [beats, beats * 1.013, beats * 2.004].map((hz) => {
        const voice = ctx.createOscillator();
        voice.type = 'sawtooth';
        voice.frequency.value = hz;
        voice.connect(tone);
        voice.start(t);
        return voice;
      });
      gain.gain.setTargetAtTime(loud * this.deps.mixer.shaping.peakScale, t, 0.22);
      this.droning = { voices, gain, tone };
      return;
    }
    if (!droning) return;
    this.droning = null;
    droning.gain.gain.cancelScheduledValues(t);
    droning.gain.gain.setTargetAtTime(0, t, 0.012);
    for (const voice of droning.voices) voice.stop(t + 0.12);
    this.near.cleanupLater([droning.gain, droning.tone], 0.2);
  }

  pump(now: number): number {
    if (!this.placed) return 0;
    const horizon = this.window.advance(now);
    if (horizon === null) return 0;
    let count = this.billows.collect(horizon, this.times);
    for (let i = 0; i < count; i += 1) this.billow(this.times[i]!);
    for (const wing of this.wings) {
      if (!wing.who) continue;
      const { rng } = this.deps;
      const { beats } = WINGS[wing.who];
      for (wing.next = Math.max(wing.next, now); wing.next < horizon; wing.next += rng.range(0.92, 1.08) / beats) {
        this.flap(wing.synth, WINGS[wing.who], wing.next);
        count += 1;
      }
    }
    return count;
  }

  private flap(synth: Synth, { beats, hz, loud, weight }: Wings, t: number): void {
    const { rng } = this.deps;
    const lasts = 1 / beats;
    const each = loud * rng.range(0.75, 1.1);
    synth.noiseBurst(t, hz * rng.range(0.9, 1.1), 0.7, lasts * 0.24, lasts * 0.11, each, 'bandpass', hz * 0.55, undefined, 'pink');
    if (beats > COUNTED) return;
    // Down, and the air going under it, and back up with less to push.
    synth.thump(t + lasts * 0.12, 92, 58, lasts * 0.3, lasts * 0.12, each * 0.3 * weight);
    synth.noiseBurst(t + lasts * 0.5, hz * 1.5, 0.8, lasts * 0.18, lasts * 0.08, each * 0.42, 'bandpass', hz, undefined, 'pink');
  }

  /** A wind getting under it and letting go. */
  private billow(t: number): void {
    const { rng } = this.deps;
    const hard = smoothstep(STIRS, CRACKS, this.now.wind) * rng.range(0.5, 1);
    this.atCloth.noiseBurst(t, rng.range(170, 260), 0.8, 0.09, rng.range(0.07, 0.13), 0.5 * hard, 'bandpass', rng.range(300, 480), undefined, 'pink');
    if (hard > 0.55) this.atCloth.noiseBurst(t + 0.13, 1250, 0.7, 0.004, 0.02, 0.22 * hard, 'bandpass', 620);
  }

  /** Shaken out along the line, a peg at a time, and let fall. */
  hang(when?: number): number {
    const { atCloth, near } = this;
    const { rng } = this.deps;
    const t = near.at(when);
    // Three armfuls of it, and each one is more cloth than the last.
    for (let i = 0; i < 3; i += 1) {
      const pull = t + i * 0.36;
      near.noiseBurst(pull, 520 + 90 * i, 0.6, 0.13, 0.075, 0.34 + 0.08 * i, 'bandpass', 1500, undefined, 'pink');
      near.noiseBurst(pull + 0.16, 900, 0.6, 0.02, 0.05, 0.3, 'bandpass', 380, undefined, 'pink');
    }
    for (let i = 0; i < 9; i += 1) near.modalRing(t + 0.05 + i * rng.range(0.1, 0.13), [1240, 2160, 3300], 14, 0.012, rng.range(0.03, 0.08), undefined, 0.7);
    // And then all of it at once, on to the end of what holds it.
    near.noiseBurst(t + 1.12, 300, 0.7, 0.11, 0.1, 0.6, 'bandpass', 700, undefined, 'pink');
    near.thump(t + 1.24, 88, 54, 0.09, 0.07, 0.13);
    return atCloth.noiseBurst(t + 1.42, 420, 0.7, 0.08, 0.13, 0.24, 'bandpass', 230, undefined, 'pink');
  }

  /** The torch on to the stump, or off it. */
  stand(down: boolean, when?: number): number {
    const { near } = this;
    const t = near.at(when);
    const loud = down ? 1 : 0.4;
    near.modalRing(t, [910, 2240, 4060], 26, 0.03, 0.2 * loud, undefined, 0.8);
    if (!down) return near.noiseBurst(t, 1900, 1.2, 0.03, 0.03, 0.05, 'bandpass', 2700);
    // It is not flat, the top of a stump. It goes down on one side of itself, and then on the other.
    near.modalRing(t + 0.085, [940, 2310, 4150], 24, 0.022, 0.09, undefined, 0.8);
    near.thump(t + 0.085, 230, 170, 0.02, 0.018, 0.09);
    return near.thump(t, 215, 128, 0.03, 0.035, 0.26);
  }

  /** Feet, on cloth pulled tight. */
  land(who: VisitorKind, at: Place, when?: number): number {
    const { weight } = WINGS[who];
    this.cloth.setPosition(...at, 0.001);
    const { atCloth } = this;
    const t = atCloth.at(when);
    if (who === 'beetle') {
      // Like a thrown acorn. The pegs hear about it.
      atCloth.noiseBurst(t, 760, 0.7, 0.002, 0.022, 0.3, 'bandpass', 380, undefined, 'pink');
      for (let i = 0; i < 4; i += 1) atCloth.modalRing(t + 0.03 + i * 0.045, [1240, 2160, 3300], 14, 0.012, 0.1 / (i + 1), undefined, 0.7);
      return atCloth.thump(t, 176, 82, 0.05, 0.06, 0.5);
    }
    const note = lerp(360, 118, clamp01(weight));
    atCloth.grain(t, 0.3, note * 4, 1.2, 0.001, 0.008 + 0.01 * weight, 0.05 + 0.1 * weight);
    return atCloth.thump(t, note, note * 0.62, 0.025, 0.014 + 0.03 * weight, 0.04 + 0.2 * weight);
  }

  /** Out of the sides of it, twice, like somebody letting down a tyre who has changed their mind. */
  hiss(at: Place, when?: number): number {
    this.cloth.setPosition(...at, 0.001);
    const { atCloth } = this;
    const { rng } = this.deps;
    const t = atCloth.at(when);
    atCloth.noiseBurst(t, 4600, 0.9, 0.05, 0.075, 0.24, 'bandpass', 3500);
    return atCloth.noiseBurst(t + rng.range(0.3, 0.38), 5000, 0.9, 0.04, 0.1, 0.3, 'bandpass', 3300);
  }

  private stop(): void {
    this.drone(null);
    for (const wing of this.wings) wing.who = null;
    this.billows.setRate(0, this.deps.ctx.currentTime);
  }

  dispose(): void {
    this.stop();
    for (const emitter of [this.cloth, this.beetle, ...this.wings.map(({ from }) => from)]) {
      emitter.dispose();
      safeDisconnect(emitter.input);
    }
  }
}
