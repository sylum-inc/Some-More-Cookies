/**
 * The wall of the fold, for whoever is right beside it, and a finger to put
 * over a gap in it.
 *
 * It is dark round there as long as they are looking at the fire. With an ear
 * to the stones they are not, and their eyes get used to that: the light goes
 * along the wall to them, a stone at a time.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { PlacedLandmark, PlayerState, RitualState } from '@somemore/sim';
import { ARM_FROM_THE_FINGER, createPointingGeometry } from '../render/hand.js';
import { createNearWall, gritstoneTexture, settled, Wool } from '../render/listening.js';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { HandInWater, type Dip, type FromTheEye } from './HandInWater.js';
import { LitInTheHand, type HandRig } from './HandLights.js';
import { besideTheStones, facingAlong, headAtWall, onTheFace, upToWall } from './listening.js';

/** Up from in front of their chest: there is no room for it on the side that the stones are. */
const ELBOW: FromTheEye = { aside: 0.02, below: 0.44, ahead: 0.06 };
/** The end of a finger is this far into the face of the stones when it is right over one of them, and this far off before that. */
const [ON_IT_M, OFF_IT_M] = [-0.004, 0.034] as const;

/**
 * From their eye, +Z away and +X to their left.
 *
 * The first is the fire, and it is along the wall from there and not above it:
 * a stone that stands out by the thickness of a finger has a side that is lit
 * and a side that is not. The second is the sky over their other shoulder.
 */
const BY_THE_WALL: HandRig = [
  { at: [0.22, 0.12, 0.95], colour: 0xffa45c, strength: 0.95, reach: 3.4, decay: 0.9 },
  { at: [0.42, 0.3, -0.2], colour: 0x9db8dc, strength: 0.2, reach: 2.2, decay: 1.1 },
  // What comes back off their own face on to the back of their hand. Without it that is a hole in the picture the shape of one.
  { at: [0.17, -0.02, 0.02], colour: 0xffc896, strength: 0.3, reach: 0.5, decay: 1.5 },
];
/** And the hand is by the same light as the stones. */
const UNLIT: HandRig[0] = { at: [0, 0, 0], colour: 0xffffff, strength: 0, reach: 1, decay: 2 };
const NOTHING: HandRig = [UNLIT, UNLIT, UNLIT];
/** How fast their eyes get used to not looking into the fire, and back, a second. */
const EYES_PER_S = [1.6, 2.2] as const;
/** They are looking past it and not away from it. */
const USED_TO_IT = 0.42;

export interface ListeningProps {
  ritual: RitualState;
  fold: PlacedLandmark;
  player: PlayerState;
  settings: RenderSettings;
  ground: (x: number, z: number) => number;
  handMaterial: THREE.Material;
  /** Written here: whether there is a hand in the picture, and so whether anything else in it is not. */
  upRef: React.RefObject<boolean>;
  /** And here: 0..1 how far their eyes are used to not looking at the fire. */
  outwardRef: React.RefObject<number>;
}

export function Listening({ ritual, fold, player, settings, ground, handMaterial, upRef, outwardRef }: ListeningProps): React.ReactElement {
  const listening = ritual.listening!;
  const aspect = useThree(({ size }) => size.width / size.height);
  const stones = useRef<THREE.Group>(null);
  const lamps = useRef<THREE.Group>(null);
  const onWall = useMemo(() => onTheFace(fold, ground), [fold, ground]);
  const wall = useMemo(() => createNearWall(listening.wall, onWall), [listening.wall, onWall]);
  const wool = useMemo(() => new Wool(listening.wall, onWall), [listening.wall, onWall]);
  useEffect(() => () => [wall, wool].forEach((made) => made.dispose()), [wall, wool]);
  // Nothing about it warps or shakes: their eye is a hand's breadth from it.
  const [grit, fleece] = useMemo(
    () => [
      createPs1Material({ tier: 'hero', settings, map: gritstoneTexture(), roughness: 1, vertexColors: true, holdsSnow: 1 }),
      createPs1Material({ tier: 'hero', settings, color: 0xe6dfcf, roughness: 1, vertexColors: true }),
    ],
    [settings],
  );
  useEffect(
    () => () => {
      for (const own of [grit, fleece]) {
        releasePs1Material(own);
        own.dispose();
      }
    },
    [grit, fleece],
  );
  useEffect(
    () => () => {
      outwardRef.current = 0;
    },
    [outwardRef],
  );
  const hands = useMemo(() => [createPointingGeometry()], []);
  useEffect(() => () => hands.forEach((hand) => hand.dispose()), [hands]);

  const dip = useMemo(
    (): Dip => ({
      wanted: (out) => {
        const { ear, finger, gap, covered, wall: laid } = listening;
        if (!ear || (!finger && covered === 0)) return false;
        const { along, up } = laid.gaps[gap]!;
        out.set(...onWall(along, settled(along, up), OFF_IT_M + (ON_IT_M - OFF_IT_M) * Math.min(1, covered * 1.2)));
        return true;
      },
      elbow: () => ELBOW,
    }),
    [listening, onWall],
  );

  const now = useRef({ seen: 0, much: 0 });
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, delta) => {
    const group = stones.current;
    if (!group || !lamps.current) return;
    const dt = Math.min(0.1, delta);
    const { ear } = listening;
    const there = ear ? upToWall(listening, fold, player) : 0;
    const at = now.current;
    at.seen += (there - at.seen) * (1 - Math.exp(-EYES_PER_S[there > at.seen ? 0 : 1] * dt));
    outwardRef.current = at.seen * USED_TO_IT;
    group.visible = ear !== null || besideTheStones(fold, player);
    if (!group.visible) return;
    const { reducedMotion } = settings;
    wool.step(reducedMotion ? clock.elapsedTime * 0.12 : clock.elapsedTime, ritual.weather.windSpeed, { covered: listening.covered, gap: listening.gap, most: reducedMotion ? 0.3 : 1 });
    if (!ear) return;
    lamps.current.position.copy(headAtWall(listening, fold, ground, aspect, eye));
    lamps.current.rotation.y = Math.PI / 2 - facingAlong(listening, fold, aspect);
  });
  // The first is only as good as the fire is, and by day neither of them is anything.
  const lit = (lamp: number): number => {
    const dark = 1 - ritual.stargazing.sky.sun.daylight;
    if (lamp === 2) return now.current.seen * Number(upRef.current) * (0.35 + 0.65 * dark);
    return now.current.seen * (lamp === 0 ? Math.min(1, 0.25 + ritual.fire.flame) * settings.fireBrightness * dark : dark);
  };

  return (
    <>
      <group ref={stones} visible={false}>
        <mesh name="near-wall" geometry={wall} material={grit} receiveShadow />
        <mesh name="wool" geometry={wool.geometry} material={fleece} frustumCulled={false} />
      </group>
      <group ref={lamps}>
        <LitInTheHand rig={BY_THE_WALL} level={lit} />
      </group>
      <HandInWater
        name="listening-hand"
        dip={dip}
        hands={hands}
        arm={ARM_FROM_THE_FINGER}
        rig={NOTHING}
        lit={() => 0}
        player={player}
        settings={settings}
        material={handMaterial}
        upRef={upRef}
      />
    </>
  );
}
