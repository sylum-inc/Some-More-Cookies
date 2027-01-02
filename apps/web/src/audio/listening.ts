/**
 * A drystone wall with the wind going through it, to an ear that is against it.
 *
 *  - gaps   : each of them breath going through a hole, and as much of a note as
 *             there is in that. Only the ones that are near enough are there at
 *             all, and moving along from one of them to the next is one going
 *             down as the other comes up
 *  - inside : what a wall sounds like with an ear to it and nothing else to
 *             listen to, which is the wind on the other side of it
 *  - whistle: the one that goes the whole way through. There is not much breath
 *             in that, and with a finger coming over it there is less, and it
 *             goes up
 *  - curlew : what answers. It is only ever somewhere out there
 *
 * Which note each of them makes, and how much of it gets to where an ear is,
 * is the wall's own business and comes from the simulation.
 */

import { bentTo, closeness, leftOf, speaks, type ListeningState } from '@somemore/sim';
import { CURLEW, CURLEW_FAR, lasts, sing } from './calls.js';
import { safeFrequency } from './envelopes.js';
import type { LayerDeps } from './layer.js';
import { clamp, lerp, smoothstep } from './math.js';
import { SpatialEmitter, type SpatialQuality } from './spatial.js';
import { noiseLoop, Synth, type NoiseLoop } from './synth.js';

/** As many of them as can be made out at once. */
const VOICES = 5;
/** How narrow a hole is: more of that is more of a note, and less of it more of a breath. */
const NARROW = 17;
/** The loudest that one of them is, and the whistle, and the wind behind them all. */
const GAP = 0.085;
const WHISTLE = 0.062;
const INSIDE = 0.05;
/** Less than this of one, and nobody would know that it was there. */
const NOTHING = 0.006;
/** How long after they have stood up before there is no point in any of it going round. */
const GONE_S = 1.6;

interface Hole {
  gap: number;
  readonly breath: NoiseLoop;
  readonly note: OscillatorNode;
  readonly over: OscillatorNode;
  readonly tone: GainNode;
  readonly out: GainNode;
  /** How the wind is taking it, and where that is going. */
  gust: number;
}

interface Running {
  readonly holes: readonly Hole[];
  readonly inside: NoiseLoop;
  readonly whistle: { readonly note: OscillatorNode; readonly over: OscillatorNode; readonly out: GainNode; readonly breath: NoiseLoop };
  readonly nodes: readonly AudioNode[];
  /** When they stood up, or nothing for somebody who has not. */
  goneAt: number | null;
}

export class ListeningKit {
  private readonly birds: readonly SpatialEmitter[];
  private readonly calls: readonly Synth[];
  private running: Running | null = null;
  /** How loud each of them is this step, in the order that the wall has them. */
  private levels = new Float32Array(0);

  constructor(
    private readonly deps: LayerDeps,
    panningModel: SpatialQuality = 'auto',
  ) {
    // As loud wherever it is: how far off it is is in how it sounds.
    this.birds = [0, 1].map(() => new SpatialEmitter(deps.ctx, deps.destination, { panningModel, rolloffFactor: 0, refDistance: 1, maxDistance: 1000 }));
    this.calls = this.birds.map((bird) => new Synth(deps, bird.input));
  }

  /** Whether any of it is going round. */
  get listening(): boolean {
    return this.running !== null;
  }

  /** Every step. With no ear to it, or nobody there yet, it dies away. */
  hear(state: ListeningState): void {
    const { ctx, mixer } = this.deps;
    const t = ctx.currentTime;
    const { ear, wall, windMs, covered } = state;
    const at = ear && state.there ? ear : null;
    if (!at) {
      this.fade(t);
      return;
    }
    this.running ??= this.start(t);
    const { running } = this;
    running.goneAt = null;
    const { rng } = this.deps;
    const much = mixer.shaping.peakScale;

    if (this.levels.length !== wall.gaps.length) this.levels = new Float32Array(wall.gaps.length);
    const { levels } = this;
    for (let i = 0; i < levels.length; i++) levels[i] = i === wall.whistler ? 0 : closeness(wall, i, at) * speaks(wall, i, windMs) * (i === state.gap ? leftOf(covered) : 1);
    // Each of them keeps the voice that it has for as long as it can be heard, and then somebody else can have it.
    for (const hole of running.holes) if (hole.gap >= 0 && levels[hole.gap]! < NOTHING) hole.gap = -1;
    for (const hole of running.holes) {
      if (hole.gap >= 0) continue;
      const next = this.loudestLeft();
      if (next < 0) break;
      hole.gap = next;
      const { hz } = wall.gaps[next]!;
      for (const param of [hole.note.frequency, hole.over.frequency, hole.breath.filters[0]!.frequency]) param.cancelScheduledValues(t);
      hole.note.frequency.setValueAtTime(hz, t);
      hole.over.frequency.setValueAtTime(safeFrequency(hz * 2, ctx.sampleRate), t);
      hole.breath.filters[0]!.frequency.setValueAtTime(safeFrequency(hz, ctx.sampleRate), t);
    }
    for (const hole of running.holes) {
      const level = hole.gap < 0 ? 0 : levels[hole.gap]!;
      if (rng.next() < 0.06) hole.gust = rng.range(0.62, 1.15);
      hole.out.gain.setTargetAtTime(level * GAP * hole.gust * much, t, 0.11);
      if (hole.gap < 0) continue;
      const gap = wall.gaps[hole.gap]!;
      const hz = hole.gap === state.gap ? bentTo(gap, covered) : gap.hz;
      hole.note.frequency.setTargetAtTime(hz * (1 + 0.004 * (hole.gust - 0.9)), t, 0.06);
      hole.over.frequency.setTargetAtTime(safeFrequency(hz * 2, ctx.sampleRate), t, 0.06);
      const [filter] = hole.breath.filters;
      filter!.frequency.setTargetAtTime(safeFrequency(hz, ctx.sampleRate), t, 0.06);
      // As loud a breath through a narrow hole as a wide one, and the low ones as loud to somebody as the high ones.
      hole.breath.gain.gain.setTargetAtTime(this.evens(hz) * loudAt(hz), t, 0.06);
      hole.tone.gain.setTargetAtTime(0.75 * loudAt(hz), t, 0.06);
    }

    const { whistle, inside } = running;
    const gap = wall.gaps[wall.whistler]!;
    const mine = state.gap === wall.whistler ? covered : 0;
    const loud = closeness(wall, wall.whistler, at) * speaks(wall, wall.whistler, windMs) * leftOf(mine);
    const hz = bentTo(gap, mine) * (1 + rng.range(-0.004, 0.004));
    whistle.note.frequency.setTargetAtTime(hz, t, 0.03);
    whistle.over.frequency.setTargetAtTime(safeFrequency(hz * 2.01, ctx.sampleRate), t, 0.03);
    whistle.breath.filters[0]!.frequency.setTargetAtTime(safeFrequency(hz, ctx.sampleRate), t, 0.03);
    whistle.out.gain.setTargetAtTime(loud * WHISTLE * rng.range(0.82, 1.08) * much, t, 0.05);
    inside.gain.gain.setTargetAtTime(INSIDE * lerp(0.35, 1.5, smoothstep(0, 9, windMs)) * much, t, 0.3);
  }

  /**
   * One of them, from over there. The second is one that has heard the first of
   * them. Says when it is over.
   */
  curlew(bearing: number, farM: number, second: boolean, when?: number): number {
    const which = second ? 1 : 0;
    const [bird, synth] = [this.birds[which]!, this.calls[which]!];
    const { ctx, rng, carries } = this.deps;
    bird.setPosition(Math.cos(bearing) * farM, 4, Math.sin(bearing) * farM, 0.001);
    const t = synth.at(when);
    // Not much of the top of it gets that far, and less of any of it.
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.Q.value = 0.4;
    air.frequency.value = safeFrequency(lerp(5200, 2100, smoothstep(40, 170, farM)), ctx.sampleRate);
    air.connect(synth.output);
    if (carries) air.connect(carries);
    const peak = 0.16 * clamp((62 / farM) ** 0.8, 0.25, 1.2);
    const pitch = rng.range(0.97, 1.04);
    let ends = t;
    for (const [at, line, slow] of second ? CURLEW_FAR : CURLEW) ends = Math.max(ends, sing(this.deps, synth, line, t + at, { peak, pitch, slow }, air), t + at + lasts(line) * slow);
    synth.cleanupLater([air], ends - ctx.currentTime + 0.3);
    return ends;
  }

  dispose(): void {
    this.stop();
    for (const bird of this.birds) bird.dispose();
  }

  /** Which of the gaps there is most of that nobody has a voice for yet, or -1. */
  private loudestLeft(): number {
    let [best, most] = [-1, NOTHING];
    for (let i = 0; i < this.levels.length; i++) {
      const level = this.levels[i]!;
      if (level > most && !this.running!.holes.some(({ gap }) => gap === i)) [best, most] = [i, level];
    }
    return best;
  }

  /** Noise through something that narrow is quieter the lower down it is, and by this much. */
  private evens(hz: number): number {
    const share = Math.min(1, (1.57 * hz) / NARROW / (this.deps.ctx.sampleRate / 2));
    return 0.62 / (0.577 * Math.sqrt(share));
  }

  private start(t: number): Running {
    const { deps } = this;
    const { ctx, destination } = deps;
    const nodes: AudioNode[] = [];
    const gain = (value: number, to: AudioNode): GainNode => {
      const made = ctx.createGain();
      made.gain.value = value;
      made.connect(to);
      nodes.push(made);
      return made;
    };
    const voice = (type: OscillatorType, hz: number, to: AudioNode): OscillatorNode => {
      const made = ctx.createOscillator();
      made.type = type;
      made.frequency.value = hz;
      made.connect(to);
      made.start(t);
      return made;
    };
    const holes = Array.from({ length: VOICES }, (): Hole => {
      const out = gain(0, destination);
      const tone = gain(0, out);
      return {
        gap: -1,
        breath: noiseLoop(deps, out, 'white', [['bandpass', 300, NARROW]]),
        note: voice('sine', 300, tone),
        // And something an octave up, or there is nothing at all of the low ones out of a telephone.
        over: voice('triangle', 600, gain(0.3, tone)),
        tone,
        out,
        gust: 1,
      };
    });
    const out = gain(0, destination);
    const breath = noiseLoop(deps, out, 'white', [['bandpass', 1400, 9]]);
    breath.gain.gain.value = 1.15;
    return {
      holes,
      inside: noiseLoop(deps, destination, 'brown', [['lowpass', 190, 0.8]]),
      whistle: { note: voice('sine', 1400, out), over: voice('sine', 2800, gain(0.1, out)), out, breath },
      nodes,
      goneAt: null,
    };
  }

  private fade(t: number): void {
    const { running } = this;
    if (!running) return;
    if (running.goneAt === null) {
      running.goneAt = t;
      for (const { gain } of [...running.holes.map((hole) => hole.out), running.whistle.out, running.inside.gain]) {
        gain.cancelScheduledValues(t);
        gain.setTargetAtTime(0, t, 0.18);
      }
    } else if (t - running.goneAt > GONE_S) this.stop();
  }

  private stop(): void {
    const { running } = this;
    if (!running) return;
    this.running = null;
    const { holes, inside, whistle, nodes } = running;
    for (const { source, filters, gain } of [...holes.map(({ breath }) => breath), inside, whistle.breath]) {
      source.stop();
      for (const node of [source, ...filters, gain]) node.disconnect();
    }
    for (const note of [...holes.flatMap((hole) => [hole.note, hole.over]), whistle.note, whistle.over]) {
      note.stop();
      note.disconnect();
    }
    for (const node of nodes) node.disconnect();
  }
}

/** How much more of a low note there has to be for it to be as loud as a high one. */
const loudAt = (hz: number): number => clamp((420 / hz) ** 0.28, 0.8, 1.45);
