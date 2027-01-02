/**
 * The other people, drawn.
 *
 * A person at a campfire has to be legible at three distances and it is a
 * different problem at each:
 *
 *  - **Down the trail.** A light moving through the trees, then a shape. Not a
 *    person yet. `ArrivalPath.silhouetteAtMs` says when the shape resolves and
 *    `Roster` turns that into `legibility`; below 1 there is less of the light
 *    everybody else is seen by, which leaves what somebody walking in from the
 *    dark looks like.
 *  - **At the fire.** Read by how they are holding themselves: sitting on the
 *    log, down on one knee with a stick, on their back. `company.ts` says where
 *    each of them is and `poses.ts` how.
 *  - **Close.** What they have on, what they are looking at, and a quiet name.
 *
 * ## Two decisions that are budget decisions
 *
 * **No remote player adds a dynamic light.** ARCHITECTURE §10 allows six in
 * the explorable world and the campsite already spends four. Four players each
 * carrying a torch would be eight more, and the budget is not a suggestion:
 * it is why this build runs at sixty. So a lamp in somebody's hand is a glare
 * where the glass is and a pale patch on the ground in front of them, and not a
 * `SpotLight`: it is visible, it moves, it lights nothing. The one real torch
 * light in the world stays the local player's, which is the one whose beam the
 * wildlife model actually reads.
 *
 * **Two things to draw a person, and one more for all their lamps.** One is
 * them, whatever they have on and in their hands, and the other is their name.
 * What of them throws a shadow is about two thirds of what there is to see.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clamp, eyePosition, footing, lookDirection, vec3, type PlayerState, type RitualState, type Vec3, type WalkableWorld } from '@somemore/sim';
import type { AudioBridge } from '../audio/bridge.js';
import { TORCH_OBJECT_ID, type Campfire } from '../net/campfire.js';
import { VOICE_SPATIAL_OPTIONS } from '../net/voice.js';
import type { Rungs } from '../render/landmarkMaker.js';
import type { RenderSettings } from '../render/ps1.js';
import { Camper, type Around } from './camper.js';
import { activityOf, postureOf, roomAtTheFire, underThem, whereabouts } from './company.js';
import { ladderAt } from './ladder.js';
import type { Tracks } from './tracks.js';
import { LampLights } from './lampLights.js';
import { LAYOUT, machineToWorld } from './layout.js';
import type { Patch } from './nameplate.js';

/** Spec §9: "2–4 players per campsite". Three other people is the ceiling. */
const MOST = 3;
/** A name is there in full across the ring of light, and gone by the trees. */
const NAME_FULL_M = 4;
const NAME_GONE_M = 11;

/** What there always is to look at. */
const THE_FIRE = vec3(0, 0.42, 0);
const THE_MACHINE = vec3(...machineToWorld([0, 1.05, 0.4]));
const THE_STUMP = vec3(...LAYOUT.assemblyTable);

export interface CampfireSceneProps {
  fire: Campfire;
  ritual: RitualState;
  settings: RenderSettings;
  player: PlayerState;
  walkable: WalkableWorld;
  textScale: number;
  /** Where their feet have been. */
  tracks: Tracks;
  /** What we are down beside, or have picked up to look at. */
  inspectingRef: React.RefObject<string | null>;
  /** What there is here to go up. */
  ladders: readonly Rungs<Vec3>[];
  audio?: React.RefObject<AudioBridge | null>;
  /** Whether the local microphone is muted, for the presence heartbeat. */
  micMuted?: boolean;
}

export function CampfireScene({ fire, ritual, settings, player, walkable, textScale, tracks, inspectingRef, ladders, audio, micMuted = true }: CampfireSceneProps): React.ReactElement {
  const rootRef = useRef<THREE.Group>(null);
  /** The campsite seed the local player has been placed at, once. */
  const placedAtSeed = useRef<number | null>(null);
  const scratch = useMemo(() => ({ eye: vec3(), look: vec3() }), []);

  /** Everybody there is to draw, by their account. Made again when what they are drawn with changes. */
  const campers = useMemo(() => new Map<string, Camper>(), [settings]);
  const lamps = useMemo(() => new LampLights(MOST), []);
  useEffect(
    () => () => {
      for (const camper of campers.values()) camper.dispose();
      campers.clear();
    },
    [campers],
  );
  useEffect(() => () => lamps.dispose(), [lamps]);

  /*
   * Voice goes through the audio engine's own panner, on the voice bus.
   *
   * Wired from the frame loop rather than from an effect, because the engine
   * does not exist until somebody touches the screen (browsers will not start
   * an `AudioContext` without a gesture) and an effect whose dependency is a
   * ref never re-runs when that ref is finally filled in. Written as an effect
   * first, this silently meant spatial voice was never attached to anything.
   */
  const voiceWired = useRef(false);
  useEffect(
    () => () => {
      voiceWired.current = false;
      fire.voice.useAudio(null);
    },
    [fire],
  );

  useFrame(({ camera, gl }, delta) => {
    const root = rootRef.current;
    if (!root) return;
    const dt = Math.min(0.1, delta);

    /*
     * Put the arriving player down at the fire, once.
     *
     * Adopting somebody else's world changes the campsite seed and the
     * environment, which recreates the walkable world and with it the
     * `PlayerState`, at `LAYOUT.trailStart`, nine and a half metres out. The
     * one thing that would have walked them in is `World`'s
     * `arriving -> at-fire` relocation, and that fires off a ref which has
     * usually already been spent by the time the new player exists. So a
     * joining player stood on the trail for the rest of the night, sending
     * presence from out in the dark: every other client drew them as a
     * silhouette at the treeline that never came any closer.
     *
     * Placed here rather than in `World` because this is a fact about joining
     * a fire, and a campsite of one never reaches this component at all.
     */
    if (fire.timeline !== null && placedAtSeed.current !== ritual.seed && ritual.stage !== 'arriving') {
      placedAtSeed.current = ritual.seed;
      const { x, z } = roomAtTheFire(walkable, fire.roster.everyone.map(({ position }) => position));
      Object.assign(player.position, { x, y: footing(walkable, x, z), z });
      player.facing = Math.atan2(-z, -x);
      player.pitch = -0.1;
      player.velocity.x = 0;
      player.velocity.z = 0;
      player.moveTarget = null;
    }

    // Tell the fire where we are. Throttled inside; presence is lossy by design.
    fire.reportPresence({
      position: player.position,
      facingY: player.facing,
      activity: activityOf(ritual),
      posture: postureOf(ritual, player, inspectingRef.current),
      micMuted,
    });
    // Somebody carrying the campsite's torch is carrying it in front of
    // everybody, so where it is goes on the wire as a prop rather than as a
    // private fact. There is no "my torch is lit" field on this protocol and
    // inventing one would be worse than using the one that fits.
    const lit = ritual.torch.held && ritual.torch.on;
    fire.carryTorch(lit ? { x: player.position.x, y: player.position.y + 1.1, z: player.position.z } : null, player.facing);

    const people = fire.roster.visible.slice(0, MOST);
    const places = whereabouts(people, ritual, player, walkable, fire.maker, ladders);
    /** As high as they say, for somebody up a ladder, and for anybody else on what there is under them. */
    const feetAt = (x: number, z: number, y: number): number => {
      const under = underThem(walkable, ritual, x, z);
      return ladderAt(ladders, { x, y, z }, under) ? y : under;
    };
    fire.roster.step(fire.tick, dt, feetAt, ({ accountId }) => places.get(accountId) ?? null);

    for (const [accountId, camper] of campers) {
      if (people.some((person) => person.accountId === accountId)) continue;
      camper.dispose();
      campers.delete(accountId);
    }

    eyePosition(player, scratch.eye);
    const sights: Readonly<Vec3>[] = [THE_FIRE, scratch.eye, ...[...campers.values()].map(({ eyes }) => eyes)];
    // And whatever is being made. On the stick or on the stump, that is only where somebody is making it.
    const { making, whose } = ritual;
    if (making === 'machine' || making === 'reveal') sights.push(THE_MACHINE);
    else if (making && whose !== 'nobodys') sights.push(making === 'roasting' ? ritual.marshmallow.position : THE_STUMP);
    const torch = fire.authority.holderOf(TORCH_OBJECT_ID);
    const dark = 1 - ritual.stargazing.sky.sun.daylight;
    lamps.begin(camera);
    for (const person of people) {
      const at = places.get(person.accountId)!;
      let camper = campers.get(person.accountId);
      if (!camper) {
        camper = new Camper(person, settings);
        campers.set(person.accountId, camper);
        root.add(camper.group);
        tracks.arrives(person.accountId, at);
      }
      const around: Around = {
        sights,
        gesture: fire.gestureOf(person.accountId),
        torch: torch === person.accountId,
        dark,
        still: settings.reducedMotion,
      };
      camper.follow(dt, person, at, around);
      tracks.goes(person.accountId, camper.group.position, camper.facing);
      if (camper.lamp) lamps.shine(camper.light, dark, (x, z) => footing(walkable, x, z));
      const flash = settings.reducedMotion || settings.flicker < 0.5 ? null : camper.flash(around);
      if (flash) lamps.flash(flash);
    }
    lamps.end();

    // The nearest name where it wants to be, and each of the others clear of those.
    camera.updateMatrixWorld();
    const taken: Patch[] = [];
    const byDistance = people
      .map((person) => ({ person, camper: campers.get(person.accountId)!, far: Math.hypot(camera.position.x - person.position.x, camera.position.z - person.position.z) }))
      .sort((a, b) => a.far - b.far);
    for (const { person, camper, far } of byDistance) {
      const near = clamp((NAME_GONE_M - far) / (NAME_GONE_M - NAME_FULL_M), 0, 1);
      // Speaking is a visible thing too (spec §12), and quieter than a microphone would be.
      const opacity = near * person.legibility * (person.speaking ? 1 : 0.86);
      const patch = camper.name.put(camper.overhead, camera as THREE.PerspectiveCamera, [gl.domElement.width, gl.domElement.height], opacity, textScale, taken);
      camper.name.mesh.position.sub(camper.group.position);
      if (patch) taken.push(patch);
    }

    // Spatial voice: `proximityGain` decides how loud, the panner decides from
    // where. See the note at the top of `net/voice.ts`.
    const bridge = audio?.current ?? null;
    const engine = bridge?.engine ?? null;
    if (engine !== null && !voiceWired.current) {
      voiceWired.current = true;
      fire.voice.useAudio({
        createEmitter: () => engine.createEmitter('voice', VOICE_SPATIAL_OPTIONS),
        releaseEmitter: (emitter) => engine.releaseEmitter(emitter),
      });
    }
    if (bridge !== null) {
      lookDirection(player, scratch.look);
      // Out of their mouths, and not from between their feet.
      fire.voice.update(scratch.eye, people.map(({ accountId }) => ({ accountId, position: campers.get(accountId)!.eyes })));
    }
  });

  return (
    <>
      <group ref={rootRef} name="campfire-people" />
      <primitive object={lamps.mesh} />
    </>
  );
}
