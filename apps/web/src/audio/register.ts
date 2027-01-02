/**
 * A tin under a rock, and the book that is kept in it.
 *
 *  - lid     : off a tin that has been shut since the last people, which is a
 *              squeak and then all at once, with a pencil rolling about under
 *              it. On again, it takes a push at one end and then at the other
 *  - leaf    : an edge under a thumb, the whole of it going over, and down on
 *              top of the rest. Several of them at once are quicker, and thinner
 *  - pencil  : grit, dragged. It is as loud as it is quick, and it is nothing at
 *              all the moment that it stops, which is how anybody drawing knows
 *              that it is them
 *  - writing : a lot of short ones, with a gap between the words
 *
 * All of it is done with their own hands in their own lap. None of it carries.
 */

import type { LayerDeps } from './layer.js';
import { clamp01, lerp, smoothstep } from './math.js';
import { Synth } from './synth.js';

/** What a biscuit tin rings at: thin, and not a bell. */
const TIN = [612, 1430, 2290, 3480, 4720] as const;
/** Dots a second, and that is as fast as anybody draws. */
const FLAT_OUT = 260;
/** A pencil at its loudest. */
const SCRATCH = 0.14;
/** When it comes off, once it has started to. */
const COMES_OFF_S = 0.26;

export class RegisterKit {
  private readonly near: Synth;
  private point: { readonly source: AudioBufferSourceNode; readonly grit: GainNode; readonly tone: BiquadFilterNode; readonly wood: GainNode } | null = null;
  private quick = 0;

  constructor(private readonly deps: LayerDeps) {
    this.near = new Synth(deps, deps.destination);
  }

  /** Off it, or on. */
  lid(off: boolean, when?: number): void {
    const { near } = this;
    const { rng } = this.deps;
    const t = near.at(when);
    if (off) {
      this.squeak(t, COMES_OFF_S);
      const free = t + COMES_OFF_S;
      near.thump(free, 340, 170, 0.03, 0.03, 0.12, 'triangle');
      near.modalRing(free, TIN.map((hz) => hz * rng.range(0.98, 1.02)), 22, 0.13, 3.4, undefined, 0.8);
      // And put down on the stone beside it, and what is in there settling.
      near.modalRing(free + 0.34, TIN.map((hz) => hz * 1.06), 14, 0.06, 1.5, undefined, 0.7);
      for (let i = 0; i < 4; i += 1) near.grain(free + 0.09 + i * rng.range(0.05, 0.075), 0.5, 1500 + i * 130, 3, 0.001, 0.016, 0.7 * (1 - i * 0.18));
      return;
    }
    // The book first, and it is not a tin that does that.
    near.thump(t, 150, 88, 0.05, 0.04, 0.11);
    near.noiseBurst(t, 900, 0.7, 0.008, 0.05, 0.5, 'bandpass', 420, undefined, 'pink');
    for (const [after, higher, loud] of [[0.36, 1, 0.7], [0.52, 0.93, 1]] as const) {
      near.thump(t + after, 300 * higher, 150, 0.02, 0.025, loud * 0.11, 'triangle');
      near.modalRing(t + after, TIN.map((hz) => hz * higher), 13, 0.07, loud * 2.6, undefined, 0.7);
    }
  }

  /** So many over at once. */
  leaf(many = 1, when?: number): void {
    const { near } = this;
    const { rng } = this.deps;
    const t0 = near.at(when);
    const several = many > 1;
    const lasts = several ? 0.15 : 0.34;
    for (let i = 0; i < Math.min(3, many); i += 1) {
      const t = t0 + i * lasts * 0.62;
      const loud = rng.range(0.85, 1.1) * (several ? 0.75 : 1);
      near.grain(t, 0.8, 3600, 1.4, 0.001, 0.012, 0.6 * loud);
      near.noiseBurst(t + 0.02, 1300, 0.8, lasts * 0.4, lasts * 0.22, 0.85 * loud, 'bandpass', 3300, undefined, 'pink');
      near.noiseBurst(t + lasts * 0.9, 1100, 0.6, 0.003, 0.028, 0.34 * loud, 'lowpass', 420, undefined, 'pink');
    }
  }

  /** How quickly the point is going over the paper, dots a second, and nothing for one that is not on it. Every frame. */
  pencil(quick: number): void {
    const { ctx, bank, rng, mixer } = this.deps;
    if (quick <= 0.5 && this.quick === 0) return;
    this.quick = quick <= 0.5 ? 0 : quick;
    const t = ctx.currentTime;
    if (!this.point) {
      const source = ctx.createBufferSource();
      source.buffer = bank.loop('white');
      source.loop = true;
      source.loopEnd = bank.loopEnd('white');
      const tone = ctx.createBiquadFilter();
      tone.type = 'bandpass';
      tone.Q.value = 0.8;
      tone.frequency.value = 2600;
      const grit = ctx.createGain();
      grit.gain.value = 0;
      // It is held against a book, and the book is on their knee.
      const body = ctx.createBiquadFilter();
      body.type = 'bandpass';
      body.Q.value = 2.2;
      body.frequency.value = 470;
      const wood = ctx.createGain();
      wood.gain.value = 0;
      source.connect(tone).connect(grit).connect(this.deps.destination);
      source.connect(body).connect(wood).connect(this.deps.destination);
      source.start(t, rng.range(0, 1));
      this.point = { source, grit, tone, wood };
    }
    const { grit, tone, wood } = this.point;
    const s = clamp01(this.quick / FLAT_OUT);
    // Catching on it as it goes. The slower that is, the more it is only catches.
    const caught = this.quick === 0 ? 0 : lerp(rng.next() < 0.4 ? 0.15 : 1.1, 1, smoothstep(0.05, 0.5, s)) * rng.range(0.75, 1.15);
    const loud = SCRATCH * mixer.shaping.peakScale * (0.35 + 0.65 * Math.sqrt(s)) * caught;
    grit.gain.setTargetAtTime(loud, t, 0.009);
    wood.gain.setTargetAtTime(loud * 0.5, t, 0.014);
    tone.frequency.setTargetAtTime(2300 + 1900 * s, t, 0.02);
  }

  /** The day and the sky, in their own hand, and how long that takes. */
  writing(seconds: number, when?: number): void {
    const { near } = this;
    const { rng } = this.deps;
    const t0 = near.at(when);
    let letters = 0;
    for (let t = 0; t < seconds; ) {
      const lasts = rng.range(0.035, 0.07);
      near.noiseBurst(t0 + t, letters % 2 ? 2500 : 3300, 1.1, lasts * 0.4, lasts * 0.35, 0.12 * rng.range(0.7, 1.15), 'bandpass', letters % 2 ? 3300 : 2500);
      letters += 1;
      t += lasts + (rng.next() < 0.16 ? rng.range(0.07, 0.11) : 0.012);
    }
  }

  dispose(): void {
    if (!this.point) return;
    const { source, grit, wood, tone } = this.point;
    this.point = null;
    source.stop();
    for (const node of [source, tone, grit, wood]) node.disconnect();
  }

  /** It sticks and slips, two or three hundred times a second, and goes up as it lets go. */
  private squeak(t: number, lasts: number): void {
    const { ctx, rng, mixer } = this.deps;
    const rubbed = ctx.createOscillator();
    rubbed.type = 'sawtooth';
    const from = rng.range(205, 240);
    rubbed.frequency.setValueAtTime(from, t);
    rubbed.frequency.linearRampToValueAtTime(from * 1.16, t + lasts * 0.4);
    rubbed.frequency.linearRampToValueAtTime(from * 1.75, t + lasts);
    const out = ctx.createGain();
    const loud = 0.75 * mixer.shaping.peakScale;
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(loud * 0.5, t + lasts * 0.12);
    out.gain.linearRampToValueAtTime(loud * 0.2, t + lasts * 0.36);
    out.gain.linearRampToValueAtTime(loud, t + lasts * 0.86);
    out.gain.linearRampToValueAtTime(0, t + lasts + 0.01);
    out.connect(this.deps.destination);
    const nodes: AudioNode[] = [out];
    for (const hz of [1980, 3050]) {
      const thin = ctx.createBiquadFilter();
      thin.type = 'bandpass';
      thin.Q.value = 9;
      thin.frequency.setValueAtTime(hz, t);
      thin.frequency.linearRampToValueAtTime(hz * 1.3, t + lasts);
      rubbed.connect(thin).connect(out);
      nodes.push(thin);
    }
    rubbed.start(t);
    rubbed.stop(t + lasts + 0.03);
    this.near.cleanupLater(nodes, t - ctx.currentTime + lasts + 0.1);
  }
}
