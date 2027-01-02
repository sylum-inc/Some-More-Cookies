/**
 * What a landmark and the thing there is to find on it are both drawn to.
 *
 * One of them is in `landmarkModels.ts` and always there, and the other is in
 * `found/` and opens when somebody gets down to it. They have to fit to
 * a dot, so what they have to agree about is said once.
 */

/** The top of a picnic table, which two campsites have one of: how many boards, how wide each is and how far from the next, and how long, metres. */
export const TABLE_TOP = { boards: 5, every: 0.16, wide: 0.15, long: 1.9 } as const;

/** What is painted round the foot of the measuring pole at Mirror Flats, in metres over the water: where it begins and ends, and how high somebody looks at it. */
export const POLE_PAINTED = { from: -0.05, to: 0.63, at: 0.4 } as const;

/** How far down somebody looks at what is under the rubbing stone, and into a can on the shelf. */
export const RUB = { down: 0.72 } as const;
export const CAN = { down: 0.56 } as const;

/** The square end of the sunken boat, metres and dots, and what it says on it. The second of them is the sixth place that the river report reads out. */
export const TRANSOM = { wide: 1.3, narrows: 0.1, high: 0.51, across: 82, down: 32, name: 'NO HURRY', port: 'TALLOW BEND' } as const;

/**
 * The ledge in the bent pine, where its back comes down lowest: where the middle
 * of the trunk is there, in the pine's own metres, how thick it is, and how far
 * round from the way the tub faces it has to be bowed for that to be over the
 * bench. How far out from the trunk and how far over that the middle of what there
 * is to look at is, and how high it is from the ground that the tub is on, which
 * is over the head of anybody who is on it too. How far down somebody up on the
 * bench looks at it, and from how far off. And the bench, from the middle of the
 * tub: how far off it is, where it begins and ends, and how high the top of it is.
 */
export const LEDGE = { at: [3.7, 2.05, -0.02], thick: 0.145, turned: 1.24, out: 0.215, over: 0.035, high: 1.96, down: 0.42, away: 0.46 } as const;
export const TUB_BENCH = { aside: -1.61, from: -0.23, to: 1.02, high: 0.465, wide: 0.3 } as const;

/**
 * Where the fox puts what it brings: on top of the big log, this far along it
 * from the middle of the root end, metres. How much of the top of that there is
 * to look at, how far down somebody leaning over it looks, and from how far off.
 * And where the fox gets up on to it, and then stands.
 */
export const PUT_THERE = { along: 2.95, wide: 0.34, high: 0.215, down: 0.72, away: 0.6, up: 3.55, stands: 3.23 } as const;

/** "All three fumaroles stop, together, for about ninety seconds." */
export const VENTS_STOP_S = 90;
/** And where there is one more of them after that, in the tub's own frame: how far along its front, and how far out from that. */
export const NEW_VENT = { aside: 1.14, out: 0.2 } as const;

/** "The bracket still there": how far behind the front of the lamp post its foot is, how far out over the machine from that, and how high, the ring is and what the three stays of it meet in. */
export const BRACKET = { behindM: 0.12, outM: 1.05, ringM: 2.72, hookM: 2.84 } as const;

/** Under the bench by the tub, in the box on the stump, under the turves and on the edge of the platform. */
export const UNDER_BENCH = { down: 0.4 } as const;
export const CACHE = { down: 0.64 } as const;
export const TURVES = { down: 0.75 } as const;
export const BUTTON = { down: 0.74 } as const;

/**
 * The hut by the line at Copperline, metres: how wide and deep it is, how thick
 * its walls are and how high, how high the roof comes in the middle and how far
 * out past them, and the way in. And the shelf in there, over the bench: how
 * high it is from the floor and how far along, how far over it the middle of what
 * there is to look at comes, and how far down somebody looks at that and from how
 * far off.
 */
export const HUT = {
  wide: 2.9, deep: 2.5, thick: 0.2, eaves: 1.98, ridge: 2.72, over: 0.2,
  door: { at: -0.26, half: 0.5, high: 1.86 },
  bench: { high: 0.44, deep: 0.36, from: -1.25, to: 0.42 },
  shelf: { high: 1.36, deep: 0.21, long: 1.04, at: -0.24, over: 0.1, down: 0.28, away: 0.5 },
} as const;

/**
 * The north one of the two cedars at Cedar Switchback, which has burned out at the
 * bottom, metres: how far it is to the right of between the two of them, how tall it
 * is and how big round, which is as its species is drawn and has to be made `tallM`
 * of it. The way in is in a groove between two of its buttresses: how far out from
 * the middle of the tree the bark is there, at the ground and less for each metre
 * up, the outline of the hole from the ground up the left of it and down the right,
 * across and up, and how thick the wood is. Then how far out the middle of the floor
 * is, and the back wall, and what somebody has cut into that: how high it is from the
 * floor, how wide, tall and deep it is and how much is off each of its top corners,
 * how far over it the middle of what there is to look at comes, and how far down
 * somebody looks at that and from how far off.
 */
export const HOLLOW = {
  aside: 4.3, tallM: 54, round: 2.15, root: 0.9,
  groove: { at: 2.43, leans: 0.078 },
  mouth: [[-0.69, -0.5], [-0.66, 0.75], [-0.52, 1.5], [-0.27, 2.15], [-0.09, 2.7], [0, 3.35], [0.1, 2.5], [0.33, 1.9], [0.58, 1], [0.67, -0.5]],
  thick: 0.36,
  middle: 1.2,
  back: 0.3,
  shelf: { high: 1.17, wide: 0.77, tall: 0.27, deep: 0.17, off: [0.1, 0.075], over: 0.1, down: 0.24, away: 1.03 },
} as const;

/**
 * The dead one of the two pines that are the leaning snag at Pine Hollow, metres:
 * how far it is to the right of the live one for somebody by the fire, how far over
 * it leans to get to that, radians, and how tall it is made. The trunk of it ring by
 * ring, how far up it and how far out from its middle, which has six sides, and one
 * of them is to the fire. That side is split from the second ring to the third. How
 * far up it the middle of the split is, how far under that the middle of what there
 * is in it, how far down somebody looks at that and from how far off.
 */
export const SNAG = {
  aside: 2.5, leans: 0.262, tallM: 13.5,
  rings: [[0, 0.243], [1.16, 0.23], [1.9, 0.221], [4.6, 0.18], [8.3, 0.126], [11.1, 0.09]],
  split: { up: 1.42, under: 0.05, down: 0.3, away: 0.62 },
} as const;

/** What is standing at the bottom of the tarn: where, from the front of the rock that goes down into it, how high off the bed the middle of it is, how far round from square to that it is turned, and how high off the last of the rock somebody's eyes are for it. */
export const PACK = { at: [-0.72, -5.7], up: 0.37, turned: 0.42, eye: 0.84 } as const;

/** The five stones on the seam where it goes on under the lake: how high from the foot of them the middle of them is, and how high off the rock somebody's eyes are for it. */
export const SUNKEN_CAIRN = { middle: 0.17, eye: 0.87 } as const;

/**
 * The board on the piling, in feet: from which figure to which there is of it,
 * which are at the water by how high that is tonight, which it once came to, and
 * which somebody looking up at that has in the middle. Then how much a foot is, and
 * how far out from its own front it stands, where there is always some water
 * to read; and how far back from it they are.
 */
export const GAUGE = { from: 0.6, to: 14.4, tonight: [2.1, 3.1], flood: 12.4, looked: 10.9, footM: 0.305, outM: 4.8, backM: 4.1 } as const;

/**
 * The windmill at Sweetgrass, metres, and everything about it from the middle of
 * its foot: how far behind its own front that is, half of how wide it is at the
 * ground and how much less for each metre up, how high up the bars go across it and
 * where it stops, and the boards somebody stands on to oil it. Then how high the
 * hub is and how far forward of the middle the wheel, how far out that reaches, how
 * many blades it was made with, and how far up and down the rod goes. And the ladder
 * up the front of it: how wide, how far out from the bars, and how high the first rung
 * is and how far from one to the next.
 */
export const MILL = {
  back: 2.6, foot: 1.15, leans: 0.104,
  girts: [2.15, 3.9, 5.45, 6.8, 7.95, 8.9], top: 9.75, deck: 8.1,
  hub: 10.5, front: 0.5, wheel: 2, blades: 14, stroke: 0.14,
  ladder: { wide: 0.36, out: 0.12, first: 0.35, every: 0.3, thick: 0.011 },
} as const;

/**
 * What is bolted to that, from the same middle: where the middle of it is, how big
 * it is, and where somebody has their eyes who is up the ladder and leans over to it.
 * They stand that far in front of the thing to begin with, go that many rungs up it,
 * and have their feet that far out from each.
 */
export const MAKERS_PLATE = { at: [0.46, 3.786, 0.783], wide: 0.279, high: 0.3, eye: [0.34, 3.94, 1.32], stand: 1.55, rungs: 8, out: 0.28 } as const;

/** The last one on the line: how much of it there is, and how much of that is in the ground. */
export const LAST_STAKE = { high: 0.8, deep: 0.22 } as const;

/** The stone over the gap in the fold, and as much of the front of it as has anything cut into it, metres and dots. */
export const LINTEL = { wide: 2.14, high: 0.3, deep: 0.56, read: 0.64, dots: 128 } as const;
