/**
 * The light on whatever is in the player's hand.
 *
 * Three small lamps, and the same three all night. A thing held at arm's length
 * in a dark wood needs light of its own, and each of them had some, mounted
 * along with it. But how many lights there are is written into every shader in
 * the game, so picking up the stick had all of them built again, and so did
 * putting it down: without a graphics card the picture stood still for two or
 * three seconds at each end of the roast. These are always there, usually out,
 * and are carried to whatever is being held.
 */

import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/** One of the three. */
export interface HandLamp {
  /** Where it is from the thing it lights, which way round that is included. */
  readonly at: readonly [number, number, number];
  readonly colour: number;
  readonly strength: number;
  /** As far as it reaches, in metres, and how quickly it falls off on the way. */
  readonly reach: number;
  readonly decay: number;
}
export type HandRig = readonly [HandLamp, HandLamp, HandLamp];

const OUT: HandLamp = { at: [0, 0, 0], colour: 0xffffff, strength: 0, reach: 1, decay: 2 };

/**
 * On the end of the stick: +Z away down it, +X to the player's left.
 *
 * One over the left shoulder, which does for the hand as well, and one
 * underneath, where the coals are. Weak, because they are close: ten times this
 * is what was here, and it bleached the marshmallow until a golden one and a
 * raw one were the same white. The last is the marshmallow, when it is alight.
 */
export const OVER_THE_FIRE: HandRig = [
  { at: [0.12, 0.14, -0.16], colour: 0xffdcb4, strength: 0.52, reach: 0.62, decay: 1.4 },
  { at: [-0.01, -0.075, 0.02], colour: 0xff9a50, strength: 0.13, reach: 0.45, decay: 1.6 },
  { at: [0, 0.06, 0], colour: 0xff9a3c, strength: 1.1, reach: 2.2, decay: 2 },
];

/**
 * On the finished s'more. A key, a fill and one over the top, and not three
 * alike: lit the same from every side is what makes a thing look flat.
 */
export const ON_THE_SMORE: HandRig = [
  { at: [0.17, 0.11, 0.15], colour: 0xffd2a0, strength: 0.5, reach: 0.8, decay: 1.6 },
  { at: [-0.15, 0.02, -0.13], colour: 0x9dc4e8, strength: 0.11, reach: 0.6, decay: 2 },
  { at: [-0.02, 0.21, -0.05], colour: 0xfff4e4, strength: 0.26, reach: 0.55, decay: 1.9 },
];

/**
 * Over the stump: +Z back to the player, +X to their right.
 *
 * The lantern is on the far side of the hand, so the side of it they see is the
 * side it does not reach.
 */
export const AT_THE_STUMP: HandRig = [
  { at: [-0.05, 0.3, 0.12], colour: 0xffd9ae, strength: 0.42, reach: 0.9, decay: 1.4 },
  OUT,
  OUT,
];

/** Down at the player's side, on the way over with it. +Z back to them, +X to their right. */
export const CARRIED_OVER: HandRig = [
  { at: [-0.13, 0.17, 0.13], colour: 0xffd2a0, strength: 0.4, reach: 0.8, decay: 1.5 },
  { at: [0.16, 0.05, -0.12], colour: 0x9dc4e8, strength: 0.1, reach: 0.6, decay: 2 },
  OUT,
];

export interface Lit {
  readonly anchor: THREE.Object3D;
  readonly rig: HandRig;
  /** How far up each of them is just now, if that is not all the way. */
  readonly level: (lamp: number) => number;
}

export type HandLit = React.RefObject<Lit[]>;
/**
 * What is being held, the last thing picked up at the end.
 *
 * World's, because there is one set of lamps. Two hands can both be full, and
 * whichever is emptied gives the lamps back to the other.
 */
export const HandLitContext = createContext<HandLit>({ current: [] });

/**
 * Whose the lamps are: the last thing picked up that has any use for them.
 *
 * A torch is put by for a hand that is wanted for something else, and it is
 * still the last thing that was picked up. It kept them, all of them out, and
 * whatever the hand was wanted for was done in the dark.
 */
export function whoHasThem(lit: readonly Lit[]): Lit | undefined {
  for (let i = lit.length - 1; i >= 0; i--) {
    const one = lit[i]!;
    if (one.rig.some(({ strength }, lamp) => strength > 0 && one.level(lamp) > 0)) return one;
  }
  return lit.at(-1);
}

const ALL_THE_WAY = (): number => 1;

export interface LitInTheHandProps {
  rig: HandRig;
  level?: (lamp: number) => number;
}

/** Put this on a thing, where it is held, and the three are there for as long as it is. */
export function LitInTheHand({ rig, level = ALL_THE_WAY }: LitInTheHandProps): React.ReactElement {
  const lit = useContext(HandLitContext);
  const anchor = useRef<THREE.Group>(null);
  const latest = useRef(level);
  latest.current = level;
  useEffect(() => {
    if (!anchor.current) return undefined;
    const mine: Lit = { anchor: anchor.current, rig, level: (lamp) => latest.current(lamp) };
    lit.current.push(mine);
    return () => {
      const at = lit.current.indexOf(mine);
      if (at >= 0) lit.current.splice(at, 1);
    };
  }, [lit, rig]);
  return <group ref={anchor} />;
}

/**
 * A group that is wherever something else is.
 *
 * Worked out as the picture is drawn and not a step before: what is held is
 * placed by whoever holds it, some of them after this would have looked, and a
 * lamp a frame behind a hand flickers on it.
 */
class Following extends THREE.Group {
  follows: THREE.Object3D | null = null;

  constructor() {
    super();
    this.matrixAutoUpdate = false;
  }

  override updateMatrixWorld(force?: boolean): void {
    if (this.follows) {
      this.follows.updateWorldMatrix(true, false);
      this.matrix.copy(this.follows.matrixWorld);
      this.matrixWorldNeedsUpdate = true;
    }
    super.updateMatrixWorld(force);
  }
}

/** The three of them. Mounted once, at the root of the scene, for the whole visit. */
export function HandLights(): React.ReactElement {
  const lit = useContext(HandLitContext);
  const group = useMemo(() => new Following(), []);
  const lamps = useRef<(THREE.PointLight | null)[]>([]);

  useFrame((_, delta) => {
    const on = whoHasThem(lit.current);
    group.follows = on?.anchor ?? null;
    const ease = 1 - Math.exp(-14 * Math.min(0.1, delta));
    lamps.current.forEach((lamp, i) => {
      if (!lamp) return;
      const made = on?.rig[i];
      const wanted = made && on ? made.strength * on.level(i) : 0;
      if (made && made !== OUT) {
        lamp.position.set(made.at[0], made.at[1], made.at[2]);
        lamp.color.setHex(made.colour);
        lamp.distance = made.reach;
        lamp.decay = made.decay;
      }
      lamp.intensity += (wanted - lamp.intensity) * ease;
      if (Math.abs(wanted - lamp.intensity) < 0.002) lamp.intensity = wanted;
    });
  });

  return (
    <primitive object={group} name="hand-lights">
      {[0, 1, 2].map((i) => (
        <pointLight
          key={i}
          ref={(lamp) => {
            lamps.current[i] = lamp;
          }}
          intensity={0}
        />
      ))}
    </primitive>
  );
}
