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

/** Under the bench by the tub, in the box on the stump, under the turves and on the edge of the platform. */
export const UNDER_BENCH = { down: 0.4 } as const;
export const CACHE = { down: 0.64 } as const;
export const TURVES = { down: 0.75 } as const;
export const BUTTON = { down: 0.74 } as const;

/** The last one on the line: how much of it there is, and how much of that is in the ground. */
export const LAST_STAKE = { high: 0.8, deep: 0.22 } as const;

/** The stone over the gap in the fold, and as much of the front of it as has anything cut into it, metres and dots. */
export const LINTEL = { wide: 2.14, high: 0.3, deep: 0.56, read: 0.64, dots: 128 } as const;
