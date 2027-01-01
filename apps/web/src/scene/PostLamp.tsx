/**
 * The lamp post at Copperline Halt, on the one night that there is a lamp on it
 * and on every evening after that.
 *
 * "It is a hurricane lantern, hung on the bracket, burning steadily, with a fresh
 * wick and a full reservoir. Nobody is there." It is the lantern off the stump
 * over again, twice the size and in bare tin. What there is to see of it from
 * down the line is one of the far lights, in `scene/skylines.ts`.
 *
 * The light of it is there from the first evening and gives nothing: how many
 * lights there are is in every material there is, and one more of them, in the
 * middle of an evening, has every one of those made again.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sinceBegan, type DiscoveryState, type SkyState, type WeatherState } from '@somemore/sim';
import { FLAME_UNDER_THE_HOOK, cleanGlobeTexture, createHungLanternGeometry, glowTexture } from '../render/bench.js';
import { createPs1Material, type RenderSettings } from '../render/ps1.js';
import { useBenchMaterial } from './Bench.js';
import type { StandingLandmark } from './landmarks.js';

const LAMP_LIT = 'ch_the_lamp_lights';
/** "It is genuinely the warmest the halt ever looks." How strong it is, how far it gets, metres, and how soon it thins out on the way. */
const GIVES = { strength: 13, reachM: 19, decay: 1.25 } as const;
/** It is nearer to its own tin than to anything else it lights, and that would be white. */
const SO_NEAR = 0.1;

export interface PostLampProps {
  readonly standing: readonly StandingLandmark[];
  readonly settings: RenderSettings;
  readonly sky: SkyState;
  readonly weather: WeatherState;
  readonly discovery?: DiscoveryState | undefined;
  /** What was here once, for good, on an evening before this one. */
  readonly leftHere: readonly { readonly secretId: string }[];
}

/** Nothing, anywhere that there is nothing to hang a lantern from. */
export function PostLamp({ standing, ...rest }: PostLampProps): React.ReactElement | null {
  const post = standing.find(({ made }) => made.hook !== null);
  return post ? <Hung post={post} {...rest} /> : null;
}

function Hung({ post, settings, sky, weather, discovery, leftHere }: Omit<PostLampProps, 'standing'> & { readonly post: StandingLandmark }): React.ReactElement {
  const made = useMemo(createHungLanternGeometry, []);
  useEffect(() => () => [made.tin, made.glass].forEach((one) => one.dispose()), [made]);
  const tin = useBenchMaterial(settings);
  const glass = useMemo(
    () => createPs1Material({ settings, map: cleanGlobeTexture(), roughness: 0.3, sheen: 0.9, emissive: 0xffffff, emissiveMap: glowTexture(), emissiveIntensity: 0 }),
    [settings],
  );
  useEffect(() => () => glass.dispose(), [glass]);

  const lantern = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const stayed = leftHere.some(({ secretId }) => secretId === LAMP_LIT);
  useFrame(({ clock }) => {
    const lit = discovery !== undefined && sinceBegan(discovery, LAMP_LIT) !== null;
    const seconds = clock.elapsedTime;
    const still = settings.reducedMotion;
    // Out in the morning, like the other one.
    const burns = lit ? 1 - sky.sun.daylight : 0;
    const steady = still ? 1 : 1 + 0.018 * Math.sin(seconds * 7.3) + 0.014 * Math.sin(seconds * 19.1 + 0.8);
    if (light.current) light.current.intensity = burns * GIVES.strength * settings.fireBrightness * steady;
    if (!lantern.current) return;
    lantern.current.visible = lit || stayed;
    if (!lantern.current.visible) return;
    tin.color.setScalar(THREE.MathUtils.lerp(1, SO_NEAR, burns));
    glass.emissiveIntensity = burns * 1.3 * steady;
    // As much as it would, on a hook, in that much wind.
    const swing = still ? 0 : Math.min(0.11, 0.008 + weather.windSpeed * 0.007);
    lantern.current.rotation.set(Math.sin(seconds * 4.6) * swing, 0.5 + Math.sin(seconds * 0.7) * swing * 2, Math.sin(seconds * 4.1 + 1) * swing * 0.7);
  });

  const [right, up, front] = post.made.hook!;
  return (
    <group position={[post.x, post.y, post.z]} rotation={[0, Math.PI / 2 - post.rotation, 0]} name="post-lamp">
      <group ref={lantern} position={[right, up, front]} visible={false}>
        <mesh name="post-lantern" geometry={made.tin} material={tin} />
        <mesh geometry={made.glass} material={glass} />
      </group>
      <pointLight ref={light} position={[right, up - FLAME_UNDER_THE_HOOK, front]} color={0xffb45a} intensity={0} distance={GIVES.reachM} decay={GIVES.decay} />
    </group>
  );
}
