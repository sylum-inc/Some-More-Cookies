/**
 * The player's own right hand, closed on a s'more or along a stick.
 *
 * The s'more is held in a pinch, which is how everybody holds one: thumb
 * underneath, four fingers over the top, the wrist off to the right and the
 * forearm leaving through the corner of the frame. Seen from the eye that is a
 * C with the s'more in the mouth of it, and a C with a thumb is a hand before a
 * single detail is read. The stick is held the way a fork is, with the index
 * finger laid along the top of it, and the arm behind it makes one long line
 * from the corner of the frame to the marshmallow.
 *
 * Three hands came before it. Each was a fist built of boxes and parked near
 * the s'more, and each was described by an art review as boxes: a slab, a
 * staircase, a robot. Nothing was wrong with how they were lit. They were not
 * holding anything. So these are posed against the thing they hold: every
 * joint below is a place on it or an anatomical distance from one, and the
 * fingers move up as the s'more gets taller.
 *
 * Points are written (right, up, away) in metres, as seen by whoever is holding
 * it: from the middle of the underside of the s'more, or from a place on the
 * line of the stick. `HELD_TURN` then turns the pinch about the s'more so the
 * wrist comes back towards the eye.
 *
 * It also says which way round the s'more is in the fingers, because that is
 * the hand's business: it is held by a side that has not been eaten.
 */

import * as THREE from 'three';
import { BITE_POSITIONS, Rng } from '@somemore/sim';
import {
  add,
  between,
  cross,
  dot,
  length,
  Solid,
  sub,
  unit,
  type Back,
  type Cell,
  type Point,
  type Ring,
  type Tube,
} from './tubes.js';

/**
 * How far the grip is turned about the s'more, in radians.
 *
 * At nothing the fingers point straight across the view and only the index can
 * be seen, with the other three hidden behind it. This much shows the backs of
 * all four, and a corner of the s'more rather than one flat side of it.
 */
export const HELD_TURN = 0.36;

export const HAND_SHEET = 128;
/** Six facets round a finger, six texels each, from the knuckle to the tip. */
const FINGER: Cell = { x: 0, y: 0, w: 36, h: 48 };
const PALM: Cell = { x: 40, y: 0, w: 48, h: 40 };
const SLEEVE: Cell = { x: 0, y: 52, w: 64, h: 48 };
const CUFF: Cell = { x: 0, y: 104, w: 64, h: 12 };
const LINING: Cell = { x: 72, y: 52, w: 8, h: 8 };
/** Four texels to a facet, and the length of the stick down it. */
const STICK: Cell = { x: 96, y: 0, w: 24, h: 128 };
/** A leg, from half way down the thigh to the ankle, with the front of it down the middle. */
const LEG: Cell = { x: 64, y: 64, w: 32, h: 56 };
/** Below the knee of it, which is as good as a forearm. */
const ARM: Cell = { x: LEG.x, y: LEG.y + 31, w: LEG.w, h: LEG.h - 32 };
/** Something to get wet in, with the hem of it at the bottom. */
const SHORTS: Cell = { x: 40, y: 42, w: 32, h: 9 };
/** For whatever else there is of them. */
export const HAND_CELLS = { leg: LEG, shorts: SHORTS } as const;

const FINGER_SIDES = 6;
const ARM_SIDES = 8;

/** The four joints of a finger from its knuckle to its tip, and how thick it is. */
export interface Finger {
  readonly joints: readonly [Point, Point, Point, Point];
  readonly thick: number;
  /** Which way its nail faces. */
  readonly back: Back;
}

/** Everything a hand needs to be told to hold something. */
export interface Grip {
  readonly fingers: readonly [index: Finger, middle: Finger, ring: Finger, little: Finger];
  readonly thumb: Finger;
  readonly wrist: Point;
  readonly elbow: Point;
  /** Which way the back of the hand faces. */
  readonly back: Point;
  /** What it is closed on, as spheres that stand in the light. */
  readonly holding: readonly { readonly at: Point; readonly radius: number }[];
  /** That it is reaching for something, and how much more of the arm can be seen for it, in metres from the wrist. */
  readonly reaching?: number;
  /** How far up the sleeve has been pushed, for work that would have it wet. */
  readonly bare?: number;
}

/**
 * Round a s'more this tall.
 *
 * The tips rest on the top cracker one finger's thickness up from it, the
 * middle joints arch, and each finger past the index is a little higher than
 * the one before, because the hand is rolled that way when the elbow is out.
 */
function pinch(height: number, turn: number): Grip {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  // Turned about the middle of the s'more, wrist towards the eye. The elbow is
  // on the end of a body, not of a s'more, so it stays where it is.
  const about = ([right, up, away]: Point): Point => [right * cos + away * sin, up, away * cos - right * sin];
  const top = (right: number, up: number, away: number): Point => about([right, height + up, away]);
  const over = unit([0, 0.86, -0.51]);
  return {
    fingers: [
      { back: over, thick: 0.0107, joints: [top(0.066, 0.003, -0.012), top(0.034, 0.0215, -0.0145), top(0.0115, 0.0175, -0.0155), top(-0.0085, 0.0088, -0.015)] },
      { back: over, thick: 0.0111, joints: [top(0.069, 0.0105, 0.008), top(0.031, 0.0325, 0.006), top(0.005, 0.0255, 0.005), top(-0.0175, 0.009, 0.005)] },
      { back: over, thick: 0.0106, joints: [top(0.07, 0.0135, 0.0275), top(0.034, 0.0365, 0.0265), top(0.0095, 0.0275, 0.0255), top(-0.011, 0.0085, 0.025)] },
      { back: over, thick: 0.0092, joints: [top(0.069, 0.0115, 0.0455), top(0.04, 0.03, 0.045), top(0.0205, 0.022, 0.0435), top(0.005, 0.0065, 0.042)] },
    ],
    thumb: {
      // It presses up and away, so its nail faces down and towards the eye.
      back: unit(about([-0.1, -0.35, -0.93])),
      thick: 0.0121,
      joints: [about([0.085, -0.037, -0.01]), about([0.053, -0.0295, -0.0295]), about([0.025, -0.0165, -0.0335]), about([-0.004, -0.0068, -0.0315])],
    },
    wrist: about([0.122, height - 0.07, -0.004]),
    elbow: [0.25, -0.31, -0.31],
    back: unit(about([0.55, 0.83, -0.1])),
    holding: ([[-0.016, -0.016], [-0.016, 0.016], [0.016, -0.016], [0.016, 0.016]] as const).map(([right, away]) => ({
      at: about([right, height / 2, away]),
      radius: height / 2,
    })),
  };
}

/** How thick the stick is where the hand is, and how far it goes on behind that. */
export const STICK_RADIUS = 0.0075;
const STICK_BEHIND = 0.088;

/**
 * Along a stick, with the middle of the grip at nothing and the fire away.
 *
 * Held as a fork is: the index laid along the top, the thumb against the near
 * side, the other three curled round and under with the stick across them, and
 * the end of it in the heel of the hand.
 */
function along(): Grip {
  // The outside of a curl is away from the middle of it.
  const curled = (thick: number, ...joints: [Point, Point, Point, Point]): Finger => {
    const middle = add(between(joints[0], joints[3], 0.5), [0, -0.004, 0]);
    return { thick, joints, back: (at) => sub(at, middle) };
  };
  return {
    fingers: [
      curled(0.0105, [0, 0.0275, -0.018], [0.0015, 0.0335, 0.024], [0.0005, 0.0245, 0.047], [-0.0005, 0.0168, 0.0655]),
      curled(0.0111, [0.0185, 0.0305, -0.012], [0.0265, 0.0205, 0.0285], [0.0205, -0.0005, 0.0405], [0.0075, -0.0135, 0.0375]),
      curled(0.0106, [0.0375, 0.0265, -0.018], [0.0455, 0.0105, 0.017], [0.0365, -0.0105, 0.0235], [0.0205, -0.0185, 0.0165]),
      curled(0.0092, [0.0535, 0.0175, -0.03], [0.0595, 0.0015, -0.0035], [0.051, -0.0155, -0.0005], [0.037, -0.0205, -0.0075]),
    ],
    thumb: {
      back: unit([-0.86, 0.5, 0]),
      thick: 0.0121,
      joints: [[-0.006, 0.008, -0.082], [-0.0215, 0.0045, -0.044], [-0.0235, 0.0055, -0.012], [-0.0185, 0.0045, 0.0155]],
    },
    wrist: [0.018, 0.027, -0.1],
    elbow: [0.11, -0.1, -0.32],
    back: unit([0.22, 0.97, 0]),
    holding: Array.from({ length: 14 }, (_, i) => ({ at: [0, 0, -0.08 + i * 0.012] as Point, radius: STICK_RADIUS })),
  };
}

/**
 * Over something flat that is about to be put down on something else.
 *
 * By its near right corner: the thumb under the edge, the first two fingers on
 * top and the others along for the ride. The wrist is above it. In the pinch it
 * hangs below, which over a table is inside the table.
 */
function setting(height: number): Grip {
  // The outside of an arch is up and away from the middle of it.
  const arched = (thick: number, ...joints: [Point, Point, Point, Point]): Finger => {
    const middle = add(between(joints[0], joints[3], 0.5), [0, -0.012, 0]);
    return { thick, joints, back: (at) => sub(at, middle) };
  };
  const top = (right: number, up: number, away: number): Point => [right, height + up, away];
  return {
    fingers: [
      arched(0.0107, top(0.0508, 0.048, -0.0419), top(0.021, 0.051, -0.0205), top(0.0115, 0.0315, -0.0155), top(0.008, 0.0088, -0.0135)),
      arched(0.0111, top(0.0628, 0.049, -0.0247), top(0.03, 0.054, -0.002), top(0.0195, 0.0335, 0.0055), top(0.016, 0.0088, 0.008)),
      arched(0.0106, top(0.0745, 0.0465, -0.0079), top(0.0455, 0.0515, 0.0165), top(0.0345, 0.0315, 0.0245), top(0.0305, 0.0085, 0.0265)),
      arched(0.0092, top(0.0857, 0.041, 0.0081), top(0.061, 0.0435, 0.0275), top(0.0525, 0.0275, 0.0345), top(0.049, 0.009, 0.037)),
    ],
    thumb: {
      back: unit([-0.1, -0.55, -0.8]),
      thick: 0.0121,
      joints: [[0.0949, 0.032, -0.0714], [0.066, 0.012, -0.058], [0.0385, -0.0055, -0.039], [0.0145, -0.0088, -0.0215]],
    },
    wrist: [0.135, 0.05, -0.075],
    elbow: [0.315, 0.11, -0.235],
    back: unit([0.1, 0.97, 0.14]),
    holding: ([[-0.016, -0.016], [-0.016, 0.016], [0.016, -0.016], [0.016, 0.016]] as const).map(([right, away]) => ({
      at: [right, height / 2, away] as Point,
      radius: 0.008,
    })),
    reaching: 0.46,
  };
}

/**
 * Round something as thick as a torch, with the thumb on the top of it.
 *
 * It lies across the fingers, which come down the outside, under, and up the
 * near side of it, so from above there is the back of a hand on one side of
 * the barrel and four fingertips on the other. Written for a right hand like
 * the rest; it is the left that holds the torch.
 */
function around(radius: number): Grip {
  /** A place this far round from the outside, going over the top. */
  const round = (degrees: number, out: number, away: number): Point => {
    const angle = (degrees * Math.PI) / 180;
    return [Math.cos(angle) * (radius + out), Math.sin(angle) * (radius + out), away];
  };
  const wrapped = (thick: number, away: number, out: number, reaches: number): Finger => ({
    thick,
    joints: [
      round(44, 0.0165 + out, away - 0.006),
      round(-26, 0.0148 + out, away + 0.003),
      round(-104, 0.0108, away + 0.005),
      round(reaches, 0.0094, away + 0.004),
    ],
    back: ([right, up]) => unit([right, up, 0]),
  });
  return {
    fingers: [wrapped(0.0107, 0.034, 0, -176), wrapped(0.0111, 0.012, 0.0016, -184), wrapped(0.0106, -0.0095, 0.001, -180), wrapped(0.0092, -0.029, -0.0014, -168)],
    thumb: {
      back: unit([-0.2, 0.97, 0.1]),
      thick: 0.0121,
      joints: [[0.024, 0.0215, -0.064], [0.0135, 0.0305, -0.031], [0.004, 0.0318, 0], [-0.0005, 0.0268, 0.0235]],
    },
    wrist: [0.0385, 0.0035, -0.091],
    elbow: [0.112, -0.115, -0.31],
    back: unit([0.93, 0.36, 0]),
    holding: Array.from({ length: 8 }, (_, i) => ({ at: [0, 0, -0.085 + i * 0.024] as Point, radius })),
  };
}

/**
 * Over a bar that goes across in front of them, and round it: a rung.
 *
 * Laid out from the middle of the bar. The heel of the hand is against the near
 * side of it and the knuckles are on top, the fingers go down behind, and the
 * thumb comes under it to meet them. What there is to see of that from above is
 * the back of a hand, with the bar going in at one side and out at the other.
 */
function over(radius: number): Grip {
  /** A place this far round it, up the near side and over the top. */
  const round = (right: number, degrees: number, out: number): Point => {
    const angle = (degrees * Math.PI) / 180;
    return [right, Math.sin(angle) * (radius + out), -Math.cos(angle) * (radius + out)];
  };
  const wrapped = (thick: number, right: number, out: number): Finger => ({
    thick,
    joints: [round(right, 58, 0.0205 + out), round(right * 1.04, 150, 0.0172 + out), round(right, 222, 0.0122), round(right * 0.96, 290, 0.0112)],
    back: ([, up, away]) => unit([0, up, away]),
  });
  return {
    fingers: [wrapped(0.0107, -0.0335, 0), wrapped(0.0111, -0.0112, 0.0016), wrapped(0.0106, 0.0106, 0.001), wrapped(0.0092, 0.0306, -0.0014)],
    thumb: {
      back: unit([-0.3, -0.86, -0.4]),
      thick: 0.0121,
      joints: [[-0.03, -0.006, -0.068], [-0.044, -0.019, -0.038], [-0.0365, -0.0255, -0.008], [-0.0205, -0.0235, 0.0105]],
    },
    wrist: [0.004, -0.004, -0.099],
    elbow: [0.06, -0.17, -0.27],
    back: unit([0, 0.94, -0.35]),
    holding: Array.from({ length: 7 }, (_, i) => ({ at: [-0.06 + i * 0.02, 0, 0] as Point, radius })),
    reaching: 0.6,
  };
}

/**
 * At one side of the mouth, to call through.
 *
 * Laid out from the mouth. The palm faces across and the fingers go away from
 * the face and round in front of it, so what the eye above it sees is the edge
 * of a hand: the whole of the index, the thumb along the inside of it, and the
 * others underneath. There is one of these on either side, and the two of them
 * with a gap between is something to shout through. Pushed together, they clap.
 */
function cupped(): Grip {
  const middle: Point = [-0.012, -0.012, 0.05];
  const curved = (thick: number, ...joints: [Point, Point, Point, Point]): Finger => ({ thick, joints, back: (at) => sub(at, middle) });
  return {
    fingers: [
      curved(0.0107, [0.054, 0.024, 0.036], [0.0515, 0.034, 0.075], [0.0395, 0.037, 0.0955], [0.0225, 0.0365, 0.1075]),
      curved(0.0111, [0.0605, 0.0045, 0.041], [0.0575, 0.0135, 0.0845], [0.0445, 0.0165, 0.1065], [0.026, 0.0165, 0.1195]),
      curved(0.0106, [0.059, -0.0155, 0.037], [0.0555, -0.0095, 0.0775], [0.043, -0.0075, 0.0985], [0.025, -0.0065, 0.111]),
      curved(0.0092, [0.0515, -0.0335, 0.0265], [0.0485, -0.032, 0.058], [0.039, -0.031, 0.075], [0.025, -0.0295, 0.0865]),
    ],
    thumb: {
      back: unit([-0.35, 0.86, -0.2]),
      thick: 0.0121,
      joints: [[0.046, -0.002, -0.036], [0.0375, 0.018, -0.008], [0.0325, 0.0285, 0.021], [0.027, 0.033, 0.0465]],
    },
    wrist: [0.0615, -0.0195, -0.046],
    elbow: [0.175, -0.215, -0.085],
    back: unit([0.97, 0.12, -0.2]),
    holding: Array.from({ length: 5 }, (_, i) => ({ at: [0.004, -0.004, 0.012 + i * 0.022] as Point, radius: 0.021 })),
  };
}

/**
 * One of two thumbs side by side, with something held between them.
 *
 * Laid out from the slot there is between the two, which is where somebody
 * blows: they meet over it at the ends, and under it at the heels of the hands,
 * and are as far apart as that makes them in between. The nails are towards
 * whoever it is, and the rest of the hand is curled round behind them with the
 * ends of its fingers against the other one's.
 */
function thumbUp(): Grip {
  const middle: Point = [0.02, -0.01, 0.058];
  const curled = (thick: number, ...joints: [Point, Point, Point, Point]): Finger => ({ thick, joints, back: (at) => sub(at, middle) });
  return {
    fingers: [
      curled(0.0107, [0.0485, 0.0095, 0.047], [0.0395, 0.0235, 0.0815], [0.0205, 0.0225, 0.09], [0.0085, 0.0165, 0.0745]),
      curled(0.0111, [0.0505, -0.0095, 0.049], [0.0415, 0.0035, 0.0865], [0.0215, 0.0035, 0.0955], [0.009, -0.0005, 0.078]),
      curled(0.0106, [0.0485, -0.0285, 0.0445], [0.0405, -0.017, 0.0805], [0.0215, -0.0165, 0.0885], [0.009, -0.019, 0.0725]),
      curled(0.0092, [0.0425, -0.046, 0.036], [0.036, -0.037, 0.0665], [0.0205, -0.036, 0.0735], [0.0095, -0.0355, 0.0605]),
    ],
    thumb: {
      back: unit([0.16, 0.1, -0.98]),
      thick: 0.0121,
      joints: [[0.0205, -0.059, 0.0115], [0.0134, -0.021, 0.0005], [0.0124, 0.0125, -0.0025], [0.0084, 0.0385, 0.0035]],
    },
    wrist: [0.0335, -0.097, 0.004],
    elbow: [0.135, -0.31, -0.09],
    back: unit([0.92, 0.05, 0.38]),
    holding: Array.from({ length: 6 }, (_, i) => ({ at: [0, -0.03 + i * 0.011, 0.012] as Point, radius: 0.0085 })),
  };
}

const POINTING: { readonly wrist: Point; readonly elbow: Point } = { wrist: [0.022, 0.0405, -0.176], elbow: [0.06, 0.07, -0.44] };
/** Which way it is from the end of that finger to a shoulder. */
export const ARM_FROM_THE_FINGER: Point = unit(add(POINTING.wrist, unit(sub(POINTING.elbow, POINTING.wrist)), 0.6));

/**
 * One finger out, and the arm along behind it.
 *
 * Laid out from the end of that finger, which is the part of it that has to be
 * somewhere. The hand is a little above the line of it and the finger bent down
 * from there, the way somebody touches a thing they are not sure of.
 */
function pointing(): Grip {
  // The outside of a curl is away from the middle of it.
  const curled = (thick: number, ...joints: [Point, Point, Point, Point]): Finger => {
    const middle = add(between(joints[0], joints[3], 0.5), [0, 0.004, 0.004]);
    return { thick, joints, back: (at) => sub(at, middle) };
  };
  return {
    fingers: [
      { back: unit([0, 0.8, 0.6]), thick: 0.0105, joints: [[0.004, 0.036, -0.081], [0.002, 0.0325, -0.04], [0.0005, 0.0195, -0.016], [0, 0, 0]] },
      curled(0.0111, [0.0245, 0.037, -0.085], [0.0255, 0.021, -0.0465], [0.0235, -0.0015, -0.052], [0.0215, -0.0085, -0.0735]),
      curled(0.0106, [0.0445, 0.0315, -0.0925], [0.0455, 0.0145, -0.0575], [0.0425, -0.0055, -0.0635], [0.0395, -0.0115, -0.0835]),
      curled(0.0092, [0.0615, 0.0225, -0.1035], [0.0625, 0.0075, -0.0755], [0.0595, -0.0085, -0.0805], [0.0565, -0.0125, -0.0965]),
    ],
    thumb: {
      back: unit([-0.8, 0.35, 0.2]),
      thick: 0.0121,
      joints: [[-0.007, 0.018, -0.152], [-0.0205, 0.0065, -0.111], [-0.0155, -0.0025, -0.079], [0.0005, -0.0075, -0.0585]],
    },
    wrist: POINTING.wrist,
    elbow: POINTING.elbow,
    back: unit([0.1, 0.98, -0.08]),
    holding: [],
    reaching: 1.1,
    bare: 0.2,
  };
}

const OPEN: { readonly wrist: Point; readonly elbow: Point } = { wrist: [0.004, 0.006, -0.098], elbow: [0.055, 0.1, -0.33] };
/** And from the middle of a hand laid flat. */
export const ARM_FROM_THE_PALM: Point = unit(add(OPEN.wrist, unit(sub(OPEN.elbow, OPEN.wrist)), 0.6));

/**
 * Flat, palm down, with the fingers a little apart.
 *
 * For water: under the top of it, seeing how hot it is, or going through it to
 * no purpose. Laid out from between the knuckles.
 */
function open(bare: number): Grip {
  // Out from the knuckle along the way it points, and down a little more at every joint.
  const spread = (thick: number, [right, up, away]: Point, aside: number, long: number): Finger => {
    const at = (far: number, down: number): Point => [right + Math.sin(aside) * far, up - down, away + Math.cos(aside) * far];
    return { thick, back: unit([-0.1 * aside, 0.97, 0.18]), joints: [at(0, 0), at(long * 0.48, 0.0015), at(long * 0.77, 0.008), at(long, 0.0175)] };
  };
  return {
    fingers: [
      spread(0.0105, [-0.0315, 0.001, 0], -0.2, 0.082),
      spread(0.0111, [-0.0105, 0.0035, 0.007], -0.05, 0.091),
      spread(0.0106, [0.0112, 0.002, 0.002], 0.09, 0.084),
      spread(0.0092, [0.0302, -0.003, -0.011], 0.26, 0.066),
    ],
    thumb: {
      back: unit([-0.35, 0.92, 0.1]),
      thick: 0.0121,
      joints: [[-0.024, -0.009, -0.072], [-0.05, -0.011, -0.043], [-0.066, -0.013, -0.018], [-0.074, -0.017, 0.004]],
    },
    wrist: OPEN.wrist,
    elbow: OPEN.elbow,
    back: unit([0.03, 0.99, 0.08]),
    holding: [],
    reaching: 1.1,
    bare,
  };
}

/** One of the s'more's eight sides, in radians. */
const SIDE = (Math.PI * 2) / BITE_POSITIONS;
/**
 * The side it is picked up by. Side 0 is the one nearest the player and they
 * run clockwise from there as the player looks down on it, so this is the right.
 */
const PICKED_UP_BY = 6;

/**
 * Which of its sides the fingers are on.
 *
 * The least eaten one, and of those the nearest to where they already were, so
 * it is only turned in the hand when what the hand was holding has gone.
 */
export function heldSide(depths: readonly number[]): number {
  let best = PICKED_UP_BY;
  let least = Infinity;
  for (let side = 0; side < BITE_POSITIONS; side++) {
    const round = Math.abs(side - PICKED_UP_BY);
    const cost = (depths[side] ?? 0) + Math.min(round, BITE_POSITIONS - round) * 0.02;
    if (cost < least) {
      least = cost;
      best = side;
    }
  }
  return best;
}

/** How far it has been turned in the fingers since it was picked up, in radians. */
export function turnInFingers(depths: readonly number[]): number {
  let sides = heldSide(depths) - PICKED_UP_BY;
  if (sides <= -BITE_POSITIONS / 2) sides += BITE_POSITIONS;
  return sides * SIDE;
}

/**
 * Where a side is as the player sees it: 0 nearest, then clockwise in eighths.
 *
 * What the ring of bite targets is laid out by, so that the target at the
 * bottom is the side at the bottom.
 */
export function sideAsSeen(side: number, depths: readonly number[]): number {
  const from = side - Math.round(turnInFingers(depths) / SIDE);
  return ((from % BITE_POSITIONS) + BITE_POSITIONS) % BITE_POSITIONS;
}

/**
 * Which of its sides they would bite next, not having been asked which.
 *
 * The one in front of them, and then the ones beside that, and round to the
 * back of it last. Never where there is nothing left to bite.
 */
export function nextMouthful(depths: readonly number[]): number {
  let next = 0;
  let least = Infinity;
  for (let side = 0; side < BITE_POSITIONS; side++) {
    const gone = depths[side] ?? 0;
    const seen = sideAsSeen(side, depths);
    const cost = (gone < 1 ? gone : 2) + Math.min(seen, BITE_POSITIONS - seen) * 0.12;
    if (cost < least) {
      least = cost;
      next = side;
    }
  }
  return next;
}

/**
 * A finger's rings: thick at the joints, thinner between them, round at the
 * end. `root` is somewhere inside the hand for it to start from, so that the
 * knuckle is a bump on the back of the hand and not the edge of a gap.
 */
function fingerRings({ joints, thick }: Finger, root?: Point): Ring[] {
  const [knuckle, middle, last, tip] = joints;
  const ring = (at: Point, k: number): Ring => ({ at, wide: thick * k, deep: thick * k * 0.94 });
  const end = unit(sub(tip, last));
  return [
    ...(root ? [ring(add(knuckle, unit(sub(root, knuckle)), 0.018), 0.86)] : []),
    ring(knuckle, 1.1),
    ring(between(knuckle, middle, 0.55), 1),
    ring(middle, 1.08),
    ring(between(middle, last, 0.5), 0.93),
    ring(last, 0.98),
    ring(between(last, tip, 0.72), 0.94),
    ring(add(tip, end, thick * 0.28), 0.6),
  ];
}

/** The hand on a s'more this tall. */
export function createHandGeometry(height = 0.043, turn = HELD_TURN): THREE.BufferGeometry {
  return handOf(pinch(height, turn));
}

/** The hand on something flat this thick, over whatever it is going on. */
export function createSettingGeometry(height: number): THREE.BufferGeometry {
  return handOf(setting(height));
}

/** The left hand, on a torch. */
export function createTorchGripGeometry(radius: number): THREE.BufferGeometry {
  return handOf(around(radius), 'left');
}

/** Either hand, on a rung. */
export function createRungGripGeometry(radius: number, side: 'right' | 'left'): THREE.BufferGeometry {
  return handOf(over(radius), side);
}

/** Either hand, at the mouth. Both are laid out from the same place. */
export function createCallingGeometry(side: 'right' | 'left'): THREE.BufferGeometry {
  return handOf(cupped(), side);
}

/** Either hand, with the thumb of it up beside the other one's. */
export function createWhistlingGeometry(side: 'right' | 'left'): THREE.BufferGeometry {
  return handOf(thumbUp(), side);
}

/** The right one, with a finger out. */
export function createPointingGeometry(): THREE.BufferGeometry {
  return handOf(pointing());
}

/** The right one again, flat, with the sleeve this far up the arm or off altogether. */
export function createOpenHandGeometry(bare: number, side: 'right' | 'left' = 'right'): THREE.BufferGeometry {
  return handOf(open(bare), side);
}

/** The hand on the roasting stick. */
export function createGripGeometry(): THREE.BufferGeometry {
  return handOf(along());
}

/**
 * A hand, from where its joints are.
 *
 * The light that reaches each corner past the fingers, the sleeve and the thing
 * that is held is most of the drawing at this size: what separates four fingers
 * is the dark between them.
 */
export function handOf(
  { fingers, thumb, wrist, elbow, back, holding, reaching, bare = 0 }: Grip,
  side: 'right' | 'left' = 'right',
): THREE.BufferGeometry {
  // To the right of whoever is holding it is not the scene's own x. To the left is.
  const built = new Solid(HAND_SHEET, side === 'right');
  const tubes: Tube[] = [];

  // The back of the hand passes a little under its knuckles.
  const inside = add(wrist, back, -0.012);
  for (const finger of fingers) {
    tubes.push({ rings: fingerRings(finger, inside), back: finger.back, sides: FINGER_SIDES, cell: FINGER, closed: true });
  }
  tubes.push({ rings: fingerRings(thumb), back: thumb.back, sides: FINGER_SIDES, cell: FINGER, closed: true });

  const index = fingers[0].joints[0];
  const little = fingers[3].joints[0];
  const knuckles = between(index, little, 0.5);
  const span = length(sub(little, index)) / 2;
  const arm = unit(sub(elbow, wrist));
  const down = (metres: number): Point => add(wrist, arm, metres);
  // One piece from the knuckles to inside the cuff. As two, there was a gap at
  // the wrist as soon as it bent.
  const palm: Ring[] = [
    { at: add(knuckles, unit(sub(knuckles, wrist)), 0.005), wide: span + 0.0065, deep: 0.0098 },
    { at: between(knuckles, wrist, 0.16), wide: span + 0.0112, deep: 0.0138 },
    { at: between(knuckles, wrist, 0.5), wide: span + 0.0092, deep: 0.017 },
    { at: between(knuckles, wrist, 0.8), wide: span * 0.96, deep: 0.0188 },
    { at: wrist, wide: 0.0278, deep: 0.0195 },
    { at: down(0.018), wide: 0.0285, deep: 0.0215 },
    { at: down(0.06), wide: 0.031, deep: 0.026 },
  ];
  tubes.push({ rings: palm, back, sides: ARM_SIDES, cell: PALM });
  // And as much of the arm as there is to see, which gets thicker to the elbow.
  if (bare > 0) {
    // Thickest a good way up it, and in again before the elbow. Straight from one to the other it is a stake.
    const thick = (metres: number): number => 1 + 0.52 * Math.sin(Math.min(1, metres / 0.42) * Math.PI * 0.62) - 0.24 * Math.min(1, Math.max(0, (metres - 0.3) / 0.2));
    const forearm: Ring[] = [0.055, 0.1, 0.16, 0.24, 0.33, 0.45, 0.67]
      .filter((metres) => metres < bare + 0.05)
      .concat(bare + 0.05)
      .map((metres) => ({ at: down(metres), wide: 0.0302 * thick(metres), deep: 0.0252 * thick(metres) * (1 + metres * 0.2) }));
    tubes.push({ rings: forearm, back, sides: ARM_SIDES, cell: ARM });
  }
  // The heel of the thumb.
  const [root, base] = thumb.joints;
  const heel: Ring[] = [
    { at: between(wrist, root, 0.2), wide: 0.0135, deep: 0.0135 },
    { at: root, wide: 0.0195, deep: 0.0175 },
    { at: between(root, base, 0.6), wide: 0.0162, deep: 0.015 },
    { at: base, wide: 0.0127, deep: 0.0122 },
  ];
  tubes.push({ rings: heel, back, sides: FINGER_SIDES, cell: PALM });
  /*
   * And the web of skin between it and the index: a flat piece that starts at
   * the wrist and ends in the curve the s'more sits in. Without it there is a
   * hole through the hand, and a hand with a hole through it is tongs.
   */
  const crook = between(index, base, 0.5);
  const reachOf = length(sub(index, base)) / 2;
  const flat = unit(cross(sub(wrist, crook), sub(index, base)));
  const web: Ring[] = [
    { at: between(crook, wrist, 0.86), wide: 0.017, deep: 0.013 },
    { at: between(crook, wrist, 0.5), wide: reachOf * 0.86, deep: 0.0135 },
    { at: between(crook, wrist, 0.2), wide: reachOf * 0.99, deep: 0.0105 },
    { at: between(crook, wrist, 0.09), wide: reachOf * 0.9, deep: 0.0062 },
  ];
  tubes.push({ rings: web, back: flat, sides: ARM_SIDES, cell: PALM, closed: true });

  // Pushed up an arm that is thicker there than a wrist is, and it is in folds.
  const [pushed, tight] = bare > 0 ? [bare, 0.011] : [0, 0];
  const round = (metres: number, wide: number, deep: number): Ring => ({ at: down(metres + pushed), wide: wide + tight, deep: deep + tight });
  const cuff = [round(0.026, 0.0395, 0.0345), round(0.0295, 0.0418, 0.0368), round(0.052, 0.0422, 0.0372), round(0.0545, 0.04, 0.035)];
  tubes.push({ rings: cuff, back, sides: ARM_SIDES, cell: CUFF });
  const lining = [round(0.026, 0.0395, 0.0345), round(0.047, 0.029, 0.024)];
  const sleeve = [
    round(0.0535, 0.04, 0.035),
    round(0.064, 0.05, 0.0435),
    round(0.09, 0.0465, 0.041),
    round(0.11, 0.0535, 0.047),
    round(0.16, 0.0545, 0.049),
    round(0.25, 0.06, 0.055),
  ];
  tubes.push({ rings: sleeve, back, sides: ARM_SIDES, cell: SLEEVE });
  if (reaching !== undefined) {
    const upper = [round(0.25, 0.06, 0.055), round(0.46, 0.068, 0.062)];
    if (reaching > 0.46) upper.push(round(reaching, 0.076, 0.07));
    tubes.push({ rings: upper, back, sides: ARM_SIDES, cell: SLEEVE });
  }

  for (const tube of tubes) {
    built.tube(tube);
    built.block(tube.rings);
  }
  // Inside the cuff, seen past its edge. Faces inward, so it is wound by hand:
  // `from` is a point outside it.
  innerTube(built, lining, back);
  for (const { at, radius } of holding) built.blocker(at, radius);
  return built.finish();
}

/** The inside of a tube: the same rings, facing in. */
function innerTube(built: Solid, rings: readonly Ring[], back: Point): void {
  const facet = (Math.PI * 2) / ARM_SIDES;
  const line = unit(sub(rings[1]!.at, rings[0]!.at));
  const out = unit(add(back, line, -dot(back, line)));
  const across = unit(cross(line, out));
  const at = (ring: Ring, k: number): Point =>
    add(add(ring.at, out, Math.cos((k - 0.5) * facet) * ring.deep), across, Math.sin((k - 0.5) * facet) * ring.wide);
  const uv = built.uv(LINING.x + 4, LINING.y + 4);
  for (let k = 0; k < ARM_SIDES; k++) {
    const middle = between(rings[0]!.at, rings[1]!.at, 0.5);
    const a = at(rings[0]!, k);
    const outside = add(middle, sub(between(a, at(rings[0]!, k + 1), 0.5), rings[0]!.at), 3);
    built.triangle(a, at(rings[0]!, k + 1), at(rings[1]!, k + 1), uv, uv, uv, outside);
    built.triangle(a, at(rings[1]!, k + 1), at(rings[1]!, k), uv, uv, uv, outside);
  }
}

/**
 * The stick, from its point to the end in the heel of the hand.
 *
 * Cut from whatever was growing by the pitch: bark left on where it is held,
 * whittled to a point where it is not, and not quite straight. The marshmallow
 * is at `reach` from the middle of the grip and the point comes out of the far
 * side of it.
 */
export function createStickGeometry(reach: number): THREE.BufferGeometry {
  const built = new Solid(HAND_SHEET, true);
  const tip = reach + 0.036;
  const total = tip + STICK_BEHIND;
  const ring = (away: number, radius: number, right = 0, up = 0): Ring => ({
    at: [right, up, away],
    wide: radius,
    deep: radius,
  });
  // Straight where it goes through the marshmallow and where the fingers are.
  const rings: Ring[] = [
    ring(tip, 0.0012),
    ring(tip - 0.012, 0.0036),
    ring(reach - 0.03, 0.0044),
    ring(tip - total * 0.4, 0.0052, 0.0022, 0.0012),
    ring(tip - total * 0.47, 0.0057, 0.0026, 0.0004),
    ring(tip - total * 0.485, 0.0069, 0.0024, 0),
    ring(0.075, 0.0071, 0.0006, -0.0008),
    ring(0.02, STICK_RADIUS),
    ring(-STICK_BEHIND, STICK_RADIUS * 1.04),
  ].sort((a, b) => b.at[2] - a.at[2]);
  built.tube({ rings, back: [0, 1, 0], sides: 6, cell: STICK, closed: true });
  // The hand's own shadow on it, and the marshmallow's.
  for (const finger of along().fingers) built.block(fingerRings(finger));
  built.blocker([0, 0.0, reach], 0.024);
  return built.finish(0.7);
}

// --- What it is painted with -----------------------------------------------

type Ink = readonly [number, number, number];

const SKIN: Ink = [96, 60, 43];
const SKIN_LIGHT: Ink = [112, 72, 53];
const SKIN_WARM: Ink = [104, 58, 44];
const SKIN_CREASE: Ink = [58, 33, 25];
const PALM_SKIN: Ink = [110, 72, 56];
const NAIL: Ink = [136, 95, 80];
const NAIL_EDGE: Ink = [66, 39, 31];
const NAIL_WHITE: Ink = [158, 128, 112];
const FLANNEL_RED: Ink = [88, 28, 23];
const FLANNEL_DARK: Ink = [24, 17, 19];
const FLANNEL_BOTH: Ink = [51, 21, 20];
const SHORTS_CLOTH: Ink = [34, 48, 66];
const SHORTS_THREAD: Ink = [84, 92, 96];
const PEELED: Ink = [150, 116, 72];
const PEELED_GRAIN: Ink = [118, 86, 50];
const TOASTED: Ink = [92, 56, 28];
const SCORCHED: Ink = [30, 21, 17];
const UNDER_BARK: Ink = [128, 122, 66];
const BARK: Ink = [58, 44, 33];
const BARK_DARK: Ink = [36, 27, 22];
const BARK_PALE: Ink = [92, 80, 66];

/**
 * The sheet: skin with joints and nails, and a flannel shirt.
 *
 * Painted rather than lit, like everything else here. The nail is what turns
 * a tube into a finger, and it is six texels by nine.
 */
export function paintHand(): Uint8Array {
  const data = new Uint8Array(HAND_SHEET * HAND_SHEET * 4);
  const rng = new Rng('hand');
  const put = (x: number, y: number, [r, g, b]: Ink, k = 1): void => {
    // Row 0 of the sheet is its top; a texture's first row is its bottom.
    const at = ((HAND_SHEET - 1 - y) * HAND_SHEET + x) * 4;
    data[at] = Math.min(255, Math.round(r * k));
    data[at + 1] = Math.min(255, Math.round(g * k));
    data[at + 2] = Math.min(255, Math.round(b * k));
    data[at + 3] = 255;
  };
  const mottle = (): number => 0.95 + rng.next() * 0.1;

  // Everything not claimed below is skin, so nothing samples a hole.
  for (let y = 0; y < HAND_SHEET; y++) for (let x = 0; x < HAND_SHEET; x++) put(x, y, SKIN, mottle());

  const per = FINGER.w / FINGER_SIDES;
  // Facets run from beside the palm, round over the back (the third), to the palm.
  for (let y = 0; y < FINGER.h; y++) {
    for (let x = 0; x < FINGER.w; x++) {
      const facet = Math.floor(x / per);
      const palmar = facet === 5;
      const side = facet === 0 || facet === 4;
      let ink: Ink = palmar ? PALM_SKIN : side ? SKIN : SKIN_LIGHT;
      // Blood shows at the ends of fingers and over the joints.
      if (!palmar && (y > 36 || Math.abs(y - 21) < 3)) ink = SKIN_WARM;
      put(FINGER.x + x, FINGER.y + y, ink, mottle());
    }
  }
  const crease = (y: number, from: number, to: number, ink: Ink = SKIN_CREASE): void => {
    for (let x = from; x < to; x++) put(FINGER.x + x, FINGER.y + y, ink, mottle());
  };
  // Over the middle joint: two folds with a bright one between. Over the last: one.
  crease(20, 9, 21);
  crease(23, 10, 20);
  crease(33, 10, 20);
  // Under every joint, where it bends.
  for (const y of [8, 21, 33]) crease(y, 30, 36);
  // The nail, on the facet that faces out.
  const nail = { x: 2 * per - 1, y: 37, w: per + 2, h: 9 };
  for (let y = 0; y < nail.h; y++) {
    for (let x = 0; x < nail.w; x++) {
      const edge = x === 0 || x === nail.w - 1 || y === 0;
      const ink = edge ? NAIL_EDGE : y >= nail.h - 2 ? NAIL_WHITE : NAIL;
      put(FINGER.x + nail.x + x, FINGER.y + nail.y + y, ink, edge ? 1 : x === 2 ? 1.14 : 1);
    }
  }

  // The back of the hand: paler over the bones that fan out to the knuckles.
  for (let y = 0; y < PALM.h; y++) {
    for (let x = 0; x < PALM.w; x++) {
      const round = (x + 0.5) / PALM.w;
      const onBack = Math.abs(round - 0.44) < 0.26;
      const bone = Math.abs(((x + 1) % 6) - 2.5) < 1.2 && y < 18 - Math.abs(x - 21) * 0.3;
      const knuckle = y < 3 && Math.abs(((x + 1) % 6) - 2.5) < 1.7;
      const ink = !onBack ? PALM_SKIN : knuckle ? SKIN_WARM : bone ? SKIN_LIGHT : SKIN;
      put(PALM.x + x, PALM.y + y, ink, mottle() * (knuckle ? 1.06 : 1));
    }
  }

  const check = (x: number, y: number): Ink => {
    const across = Math.floor(x / 4) % 2 === 0;
    const along = Math.floor(y / 4) % 2 === 0;
    return across && along ? FLANNEL_RED : across || along ? FLANNEL_BOTH : FLANNEL_DARK;
  };
  // A nap, so the light half of the check is not one flat red.
  const nap = (x: number, y: number): number => 0.9 + rng.next() * 0.16 + ((x + y) % 2 === 0 ? 0.05 : 0);
  for (let y = 0; y < SLEEVE.h; y++) {
    for (let x = 0; x < SLEEVE.w; x++) put(SLEEVE.x + x, SLEEVE.y + y, check(x, y), nap(x, y));
  }
  for (let y = 0; y < CUFF.h; y++) {
    for (let x = 0; x < CUFF.w; x++) {
      // Stitched along both edges, and dark at the fold.
      const stitch = (y === 2 || y === CUFF.h - 3) && x % 3 !== 0;
      put(CUFF.x + x, CUFF.y + y, stitch ? [104, 52, 41] : check(x + 2, y + 1), nap(x, y) * (y === 0 ? 0.7 : 1));
    }
  }
  for (let y = 0; y < LINING.h; y++) for (let x = 0; x < LINING.w; x++) put(LINING.x + x, LINING.y + y, [22, 9, 9]);

  // The rows over and under it are it as well, so that nothing on the edge of it is next door.
  for (let y = -1; y <= SHORTS.h; y++) {
    for (let x = 0; x < SHORTS.w; x++) {
      const stitch = y === SHORTS.h - 2 && x % 3 !== 0;
      put(SHORTS.x + x, SHORTS.y + y, stitch ? SHORTS_THREAD : SHORTS_CLOTH, mottle());
    }
  }

  // A leg. The knee is a third of the way down it: pale over the bone, and pinker round that, with the folds under it.
  for (let y = 0; y < LEG.h; y++) {
    for (let x = 0; x < LEG.w; x++) {
      const [across, down] = [(x - 15.5) / 7.5, (y - 19) / 8];
      const from = Math.hypot(across, down);
      const behind = Math.abs(x - 15.5) > 11;
      const shin = y > 28 && Math.abs(x - 15.5) < 1.6;
      const fold = y === 28 && Math.abs(x - 15.5) < 6;
      const ink = from < 0.62 ? SKIN_LIGHT : from < 1.05 ? SKIN_WARM : fold ? SKIN_CREASE : behind ? PALM_SKIN : shin ? SKIN_LIGHT : SKIN;
      put(LEG.x + x, LEG.y + y, ink, mottle() * (from < 0.3 ? 1.08 : 1));
    }
  }

  /*
   * The stick, point first. Whittled as far as `cut`, by a knife that went
   * round it, so the bark ends in a row of scallops with green under the edge.
   */
  const cut = 60;
  const grain = Array.from({ length: STICK.w }, () => rng.next());
  for (let x = 0; x < STICK.w; x++) {
    const edge = cut + Math.round(Math.abs(((x + 1) % 6) - 3) * 1.6);
    for (let y = 0; y < STICK.h; y++) {
      let ink: Ink;
      if (y < edge) {
        ink = grain[x]! < 0.3 || (y + Math.floor(grain[x]! * 40)) % 23 === 0 ? PEELED_GRAIN : PEELED;
        // Every fire it has been over is on the last hand's breadth of it.
        const burnt = y + grain[x]! * 9;
        if (burnt < 13) ink = SCORCHED;
        else if (burnt < 24) ink = TOASTED;
      } else if (y < edge + 2) {
        ink = UNDER_BARK;
      } else {
        const rough = rng.next();
        const lenticel = (y * 7 + Math.floor(x / 3) * 11) % 19 === 0;
        ink = lenticel ? BARK_PALE : rough < 0.24 ? BARK_DARK : BARK;
      }
      put(STICK.x + x, STICK.y + y, ink, mottle());
    }
  }
  return data;
}

let sheet: THREE.DataTexture | null = null;

/** One sheet, however many hands. */
export function handTexture(): THREE.DataTexture {
  if (sheet) return sheet;
  const texture = new THREE.DataTexture(paintHand(), HAND_SHEET, HAND_SHEET, THREE.RGBAFormat);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  sheet = texture;
  return texture;
}
