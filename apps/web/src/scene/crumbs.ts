/**
 * What comes off a s'more when somebody bites it.
 *
 * The simulation has always worked out how many crumbs a bite sheds, by how
 * well baked the biscuit is, and whether the chocolate was cold enough to snap.
 * Neither had anywhere to go. A piece vanished out of the s'more without so
 * much as a flake coming off it.
 *
 * `Math.random` is allowed here: ADR-0001 is about `packages/sim`, which has
 * already decided how many.
 */

export const MOST_CRUMBS = 72;

const GRAVITY = 7.5;

export interface Crumbs {
  /** Four to a crumb: where it is, and how big. */
  readonly at: Float32Array;
  readonly going: Float32Array;
  /** How far round it has turned, and how fast it is turning. */
  readonly turning: Float32Array;
  /** Out of the chocolate, and not the biscuit. */
  readonly dark: Uint8Array;
  next: number;
  /** Any of them there at all, and any of them still in the air. */
  shed: number;
  falling: boolean;
}

export const createCrumbs = (): Crumbs => ({
  at: new Float32Array(MOST_CRUMBS * 4),
  going: new Float32Array(MOST_CRUMBS * 3),
  turning: new Float32Array(MOST_CRUMBS * 2),
  dark: new Uint8Array(MOST_CRUMBS),
  next: 0,
  shed: 0,
  falling: false,
});

export interface Bitten {
  readonly crumbsThisBite: number;
  readonly fracturedThisBite: boolean;
}

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const between = (low: number, high: number): number => low + Math.random() * (high - low);

/**
 * One bite's worth, from where the teeth were. `ahead` is which way they are
 * facing, along the ground, which is the way things fly.
 */
export function shed(crumbs: Crumbs, from: Spot, ahead: { readonly x: number; readonly z: number }, bite: Bitten): void {
  const flakes = 5 + Math.round(bite.crumbsThisBite * 15);
  const chips = bite.fracturedThisBite ? 4 : 0;
  for (let n = 0; n < flakes + chips; n += 1) {
    const i = crumbs.next;
    crumbs.next = (i + 1) % MOST_CRUMBS;
    crumbs.shed = Math.min(MOST_CRUMBS, crumbs.shed + 1);
    const dark = n >= flakes;
    crumbs.dark[i] = dark ? 1 : 0;
    crumbs.at.set([from.x + between(-0.014, 0.014), from.y + between(-0.008, 0.012), from.z + between(-0.014, 0.014), dark ? between(0.007, 0.012) : between(0.0035, 0.0085)], i * 4);
    const [out, across] = [between(0.1, 0.62), between(-0.3, 0.3)];
    crumbs.going.set([ahead.x * out - ahead.z * across, between(0.1, 0.85), ahead.z * out + ahead.x * across], i * 3);
    crumbs.turning.set([between(0, 6), between(-14, 14)], i * 2);
  }
  crumbs.falling = true;
}

/** Everything in the air comes down, hops once if it was going fast enough, and lies there. */
export function crumbsFall(crumbs: Crumbs, floor: number, dt: number, still = false): void {
  if (!crumbs.falling) return;
  const step = Math.min(0.1, Math.max(0, dt));
  crumbs.falling = false;
  for (let i = 0; i < crumbs.shed; i += 1) {
    const [a, g] = [i * 4, i * 3];
    const rest = floor + crumbs.at[a + 3]! * 0.4;
    if (still || (crumbs.at[a + 1]! <= rest + 1e-4 && crumbs.going[g + 1]! <= 0.02)) {
      crumbs.at[a + 1] = rest;
      continue;
    }
    crumbs.going[g + 1]! -= GRAVITY * step;
    for (let axis = 0; axis < 3; axis += 1) crumbs.at[a + axis]! += crumbs.going[g + axis]! * step;
    crumbs.turning[i * 2]! += crumbs.turning[i * 2 + 1]! * step;
    if (crumbs.at[a + 1]! < rest) {
      crumbs.at[a + 1] = rest;
      const up = -crumbs.going[g + 1]! * 0.22;
      crumbs.going[g + 1] = up > 0.35 ? up : 0;
      crumbs.going[g]! *= 0.4;
      crumbs.going[g + 2]! *= 0.4;
    }
    crumbs.falling = true;
  }
}
