/**
 * Whoever plays what is written down (`stations.ts`), on what there is to play it on (`players.ts`).
 *
 * A station goes on whether or not anybody has found it, so what is played here
 * is begun wherever it has got to: the notes that are over are left out, and what
 * is being held is come in on in the middle. To turn the dial away and back again
 * is to have missed some of it.
 */

import { clamp } from './math.js';
import { safeDisconnect, safeStop } from './context.js';
import type { LayerDeps } from './layer.js';
import { PLAYERS, isMade, nearestNote, noteOf, type Player } from './players.js';
import type { Played, Score } from './stations.js';

interface Playing {
  readonly score: Score;
  /** When its beginning was or would have been, by the audio's own clock. */
  readonly began: number;
  /** Which note is the next. */
  next: number;
  readonly bus: GainNode;
  /** Every note that there is still something of. Each of them takes itself away when it is over. */
  readonly sounding: Set<AudioBufferSourceNode>;
}

/** Coming in on it and going away from it, seconds to most of the way: it is turned to, and not switched. */
const COMES_S = 0.07;
const GOES_S = 0.07;
/** What was struck longer ago than this is not struck now. */
const TOO_LATE_S = 0.06;

export class Bandstand {
  private playing: Playing | null = null;
  private disposed = false;

  constructor(
    private readonly deps: Pick<LayerDeps, 'ctx' | 'bank' | 'mixer'>,
    private readonly destination: AudioNode,
    private readonly aheadS = 0.5,
  ) {}

  /** How far into it they are, seconds, or nothing when nobody is playing. */
  get into(): number | null {
    return this.playing ? this.deps.ctx.currentTime - this.playing.began : null;
  }

  /** Play that from there on, in place of whatever they were playing. */
  play(score: Score | null, into = 0): void {
    if (this.disposed) return;
    const { ctx } = this.deps;
    const now = ctx.currentTime;
    this.leave();
    if (!score) return;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.gain.setTargetAtTime(1, now, into > TOO_LATE_S ? COMES_S : 0.004);
    bus.connect(this.destination);
    this.playing = { score, began: now - into, next: 0, bus, sounding: new Set() };
  }

  private leave(): void {
    if (!this.playing) return;
    const { bus, sounding } = this.playing;
    const now = this.deps.ctx.currentTime;
    bus.gain.setTargetAtTime(0, now, GOES_S);
    for (const source of sounding) safeStop(source, now + GOES_S * 8);
    if (sounding.size === 0) safeDisconnect(bus);
    this.playing = null;
  }

  /** Whatever is due before long. How many notes that was. */
  pump(now: number): number {
    const { playing } = this;
    if (!playing) return 0;
    const { score: { notes }, began } = playing;
    let many = 0;
    let madeOne = false;
    for (; playing.next < notes.length && began + notes[playing.next]!.at <= now + this.aheadS; playing.next += 1) {
      const one = notes[playing.next]!;
      // To work one of them out takes as long as half a picture does. One at a time, then, and the rest with the next.
      const isNew = !isMade(this.deps.bank, one.by, nearestNote(one.by, one.hz));
      if (isNew && madeOne) break;
      if (!this.strike(playing, one, now)) continue;
      many += 1;
      madeOne ||= isNew;
    }
    return many;
  }

  private strike(playing: Playing, one: Played, now: number): boolean {
    const { ctx, bank, mixer } = this.deps;
    const player: Player = PLAYERS[one.by];
    const due = playing.began + one.at;
    const late = Math.max(0, now - due);
    if (player.holds ? late >= one.lasts : late > TOO_LATE_S) return false;

    const which = nearestNote(one.by, one.hz);
    const rate = one.hz / player.notes[which]!.hz;
    const when = Math.max(due, now);
    const source = ctx.createBufferSource();
    source.buffer = noteOf(bank, one.by, which);
    const gain = ctx.createGain();
    const level = player.loud * one.loud;
    const lasts = player.holds ? one.lasts - late : Math.min(one.lasts, player.notes[which]!.seconds / rate);
    const ends = when + lasts;

    if (player.holds) {
      source.loop = true;
      gain.gain.value = 0;
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(level, when + Math.min(lasts * 0.5, player.swells * mixer.shaping.attackScale));
      gain.gain.setValueAtTime(level, Math.max(when + lasts * 0.5, ends - 0.001));
    } else gain.gain.value = level;
    gain.gain.setTargetAtTime(0, ends, player.dies / 3);

    this.pitch(source.playbackRate, one, playing.score.wavers, rate, when, late, lasts);
    source.connect(gain);
    gain.connect(playing.bus);
    source.start(when, player.holds ? (late * rate) % player.notes[which]!.seconds : 0);
    source.stop(ends + player.dies * 2.4);
    playing.sounding.add(source);
    source.onended = () => {
      playing.sounding.delete(source);
      safeDisconnect(source);
      safeDisconnect(gain);
      if (playing !== this.playing && playing.sounding.size === 0) safeDisconnect(playing.bus);
    };
    return true;
  }

  /** How high it is, all the way along: come up to, for one that is, and taken up and down by a record that is not pressed quite in the middle. */
  private pitch(param: AudioParam, { at, by, from = 0 }: Played, wavers: Score['wavers'], rate: number, when: number, late: number, lasts: number): void {
    const off = (t: number): number =>
      (wavers && by !== 'groove' ? wavers.cents * Math.sin((2 * Math.PI * (at + t)) / wavers.everyS) : 0) - from * clamp(1 - t / 0.07, 0, 1);
    const high = (t: number): number => rate * 2 ** (off(late + t) / 1200);
    param.value = high(0);
    if (!from && !(wavers && by !== 'groove' && lasts > 0.2)) return;
    param.setValueAtTime(high(0), when);
    if (from) param.linearRampToValueAtTime(high(0.07), when + 0.07);
    if (wavers) for (let t = from ? 0.07 + wavers.everyS / 7 : wavers.everyS / 7; t < lasts; t += wavers.everyS / 7) param.linearRampToValueAtTime(high(t), when + t);
  }

  dispose(): void {
    if (this.disposed) return;
    this.leave();
    this.disposed = true;
  }
}
