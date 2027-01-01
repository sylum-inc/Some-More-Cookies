/**
 * What a landmark and the thing there is to find on it are both drawn to.
 *
 * One of them is in `landmarkModels.ts` and always there, and the other is in
 * `findModels.ts` and opens when somebody gets down to it. They have to fit to
 * a dot, so what they have to agree about is said once.
 */

/** The top of a picnic table, which two campsites have one of: how many boards, how wide each is and how far from the next, and how long, metres. */
export const TABLE_TOP = { boards: 5, every: 0.16, wide: 0.15, long: 1.9 } as const;

/** What is painted round the foot of the measuring pole at Mirror Flats, in metres over the water: where it begins and ends, and how high somebody looks at it. */
export const POLE_PAINTED = { from: -0.05, to: 0.63, at: 0.4 } as const;
