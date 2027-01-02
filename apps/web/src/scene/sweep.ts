/**
 * A light that goes round, and what there is of it to see from here.
 *
 * "A slow sweep every nine seconds, low on the horizon. It never fails and it
 * never explains itself." There is one, on the point at Longlight Shore, and
 * it is the one thing everybody remembers of the place: the lamp, the beam in
 * whatever is in the air, and for as long as it is pointing at you, the beach.
 *
 * Nothing in here knows about a renderer. `air` is always how much of it there
 * is between two places: nought is none, and one is as much as takes away
 * about two thirds of what goes through it.
 */

import * as THREE from 'three';
import { clamp, clamp01, smoothstep } from '@somemore/sim';

/** Further round from you than this and it is not on you at all, as a cosine: about a third of a second each way, of nine. */
const ON_YOU = 0.965;

/**
 * What the light on the point is doing to the camp, for whoever lights the
 * camp: which way it is, and 0..1, how much of it is on them.
 */
export const SWEPT = { way: new THREE.Vector3(1, 0, 0), level: 0 };

/** Which way it is pointing by then, as x and z. */
export function pointing(seconds: number, turnsEvery: number, out: THREE.Vector2): THREE.Vector2 {
  const heading = ((seconds / turnsEvery) % 1) * Math.PI * 2;
  return out.set(Math.cos(heading), Math.sin(heading));
}

/** 0..1: how much of it is on somebody, for the cosine of how far round from them it is pointing. */
export const onYou = (facing: number): number => clamp01((facing - ON_YOU) / (1 - ON_YOU)) ** 2;

/**
 * How bright a lamp as strong as that is to the eye, through this much air.
 *
 * An eye in the dark goes by how many times brighter one thing is than
 * another. So the fog that hides the whole of the headland only takes half off
 * the light on it, and a lighthouse is there because there is no weather it
 * cannot be seen through.
 */
export const comesThrough = (air: number): number => Math.max(0.45, 1 - air / 16);

/** How big the glow round it is, radians, for how big it is when it is not on you. */
export const glowsTo = (spread: number, on: number): number => spread * (1 + 1.1 * on);

/**
 * What of it is in the fog between you and it, which is most of what there is
 * to see in one: how big that is, radians, how bright, and how far off it is
 * to be hung, metres, so that the sea is behind it as well as the headland. In
 * the thickest of it that is nearer than anything that has gone out of sight,
 * and the middle of it is that far along the beam.
 */
export const IN_THE_FOG = { spread: 0.3, hungM: 26, nearM: 9, swingsM: 190 } as const;
export const inTheFog = (air: number, on: number): number => smoothstep(1.5, 8, air) * (0.22 + 0.78 * on);

/* --- The beam ------------------------------------------------------------- */

/** It is drawn in this many lengths, and they are shorter near the lamp. */
export const BEAM_PARTS = 9;

/** The lens it comes out of, half of it, metres. */
const LENS_M = 1.3;
/** As much as there is of it to see on the clearest night, metres, and in the thickest fog. */
const BEAM_M = { most: 640, least: 320 } as const;

/** What the beam is like tonight. */
export interface Beam {
  /** How far along it there is anything to see, metres. */
  readonly longM: number;
  /** How much wider it gets for every metre, either side. */
  readonly opens: number;
  /** How bright it is where it starts, side on, 0..1. */
  readonly bright: number;
}

/**
 * Clean air shows no beam: it takes something in it to light up. Salt and a
 * little damp give it a long thin one, and in fog it lights what is next to it
 * and gets no further, which is "a glowing cone rather than a beam".
 */
export function beamIn(airPerMetre: number, damp: number): Beam {
  const thick = smoothstep(0.0009, 0.012, airPerMetre);
  return {
    longM: clamp(2.2 / Math.max(airPerMetre, 1e-6), BEAM_M.least, BEAM_M.most),
    opens: 0.022 + 0.2 * thick,
    bright: 0.14 + 0.3 * clamp01(damp) + 0.45 * thick,
  };
}

/** How far along it each of its parts starts, metres, `i` from 0 to `BEAM_PARTS`. */
export const partAt = (beam: Beam, i: number): number => beam.longM * (i / BEAM_PARTS) ** 1.7;
/** Half as wide as it is there, metres. */
export const halfAt = (beam: Beam, along: number): number => LENS_M + along * beam.opens;

/** How much further through it you look than straight across, at the most. */
const THROUGH = 2.2;

/**
 * 0..1: how bright it is that far along.
 *
 * `toYou` is the cosine between the way it is going and the way from there to
 * the eye. What is in the air is small, and throws most of what hits it on the
 * way it was going already, so it blazes as it comes at you and is next to
 * nothing going away. And end on there is more of it to look through.
 */
export function brightAt(beam: Beam, along: number, toYou: number): number {
  const thrown = (1.5625 / (1.5625 - 1.5 * clamp(toYou, -1, 1))) ** 0.4;
  const through = Math.min(THROUGH, 1 / Math.sqrt(Math.max(1e-6, 1 - toYou * toYou)));
  const spent = (70 / (70 + along)) ** 0.62 * (1 - along / beam.longM);
  return Math.min(1, beam.bright * thrown * through) * spent;
}
