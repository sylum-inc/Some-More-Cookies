/**
 * The animals.
 *
 * They are not pets, not collectibles and not a compendium (spec §7): there is
 * no name plate, no capture, no counter and nothing to feed. What each of them
 * looks like is `render/animal*.ts`, made from the note its campsite has about
 * it. Where it is and what it is doing is the simulation's, which has to be
 * told what there is here to sit on first.
 *
 * All the kinds at a campsite are painted on one sheet, so they are one
 * material, and however many of a kind have come they are one thing to draw.
 *
 * The strongest cue at night is eyeshine: two points of light that are there
 * before there is any animal round them. That is how you actually notice one
 * at a campsite, so it is how you notice one here.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clamp01, hashString, illumination, type PlacedLandmark, type RitualState, type WildlifeCountry } from '@somemore/sim';
import { ANIMALS } from '../render/animalModels.js';
import { AnimalSheet } from '../render/animalSheet.js';
import { seenThroughIt } from '../render/mist.js';
import { createPs1Material, pointSize, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import type { Campground } from './campground.js';
import { countryOf } from './country.js';
import { WATER, waterMirror } from '../render/water.js';
import { AFLOAT, Party, type Hides } from './party.js';
import { Swarms } from './Swarms.js';
import { treadOf, type Tracks } from './tracks.js';
import type { Planting } from './undergrowth.js';

/** How many eyes there can be to see at once. */
const EYES = 64;
/** An eye that has caught the light, metres across: the glare of it, and not the eye. */
const GLARE_M = 0.03;
/** Nearer together than this and two eyes are one, texels. */
const TWO_EYES_PX = 2.2;
/** How far off a pair of them is as bright as it ever is, and that of one that has come to be looked at. */
const AS_BRIGHT_AT_M = 26;
const COME_TO_LOOK_M = 60;

/**
 * Whether these are shut, which is every few seconds and not for long.
 *
 * It is the whole of what tells two eyes from two of anything else, as far off
 * as that. `of` is whose they are, 0..1: no two of them do it together.
 */
export const blinks = (seconds: number, of: number): boolean => (seconds + of * 41) % (2.9 + of * 2.6) < 0.14;

export interface WildlifeProps {
  ritual: RitualState;
  settings: RenderSettings;
  campground: Campground;
  /** What is growing there, which small ones have to be seen over. */
  plantings: readonly Planting[];
  /** Where what they leave behind them on the ground goes. */
  tracks: Tracks;
  /** The most there may be of anything that comes in its hundreds. */
  most: number;
}

/** The campsite as the animals know it. Worked out once, out of what is already standing. */
function useCountry(campground: Campground, landmarks: readonly PlacedLandmark[], plantings: readonly Planting[]): WildlifeCountry {
  return useMemo(() => countryOf(campground, landmarks, plantings), [campground, landmarks, plantings]);
}

/** One kind of animal in the scene, and the same upside down if there is water by it. */
interface Shown {
  readonly party: Party;
  readonly mesh: THREE.Mesh;
  inWater: THREE.Mesh | null;
  /** Whose it is, 0..1, for whatever each of them does in its own time. */
  readonly of: number;
}

function takeDown({ party, mesh, inWater }: Shown): void {
  mesh.removeFromParent();
  party.dispose();
  if (!inWater) return;
  inWater.removeFromParent();
  const material = inWater.material as THREE.MeshStandardMaterial;
  releasePs1Material(material);
  material.dispose();
}

export function Wildlife({ ritual, settings, campground, plantings, tracks, most }: WildlifeProps): React.ReactElement {
  const rootRef = useRef<THREE.Group>(null);
  const country = useCountry(campground, ritual.landmarks, plantings);

  useEffect(() => {
    ritual.wildlife.country = country;
    // Some of them have been already.
    tracks.before(plantings);
    return () => {
      ritual.wildlife.country = null;
    };
  }, [ritual, country, plantings, tracks]);

  const { sheet, material, glowing } = useMemo(() => {
    const models = ritual.wildlife.roster.flatMap(({ id }) => ANIMALS[id] ?? []);
    const sheet = new AnimalSheet(models.length);
    const surface = { settings, map: sheet.texture, roughness: 1, vertexColors: true };
    const glow = models.find(({ fluoresces }) => fluoresces)?.fluoresces;
    return {
      sheet,
      material: createPs1Material(surface),
      // The same again, giving off a light of its own.
      glowing: glow ? createPs1Material({ ...surface, color: 0x101418, emissive: new THREE.Color(`rgb(${glow.join()})`), emissiveIntensity: 1.7, emissiveMap: sheet.texture }) : null,
    };
  }, [ritual, settings]);
  useEffect(
    () => () => {
      for (const each of [material, glowing]) {
        if (!each) continue;
        releasePs1Material(each);
        each.dispose();
      }
      sheet.texture.dispose();
    },
    [sheet, material, glowing],
  );

  const eyes = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['color', 4]] as const) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(EYES * size), size).setUsage(THREE.DynamicDrawUsage));
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size: GLARE_M,
        vertexColors: true,
        // How bright one is is how much of it there is. Added to what is behind
        // it, a green eye on a red fox was yellow.
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        // Seen at the treeline, where fog would make a square of the air's own
        // colour of it.
        fog: false,
      }),
    );
  }, []);
  useEffect(
    () => () => {
      eyes.geometry.dispose();
      eyes.material.dispose();
    },
    [eyes],
  );

  const parties = useMemo(() => new Map<string, Shown>(), []);
  const hides = useMemo<Hides>(() => new Map(), [sheet]);
  useEffect(
    () => () => {
      for (const shown of parties.values()) takeDown(shown);
      parties.clear();
      AFLOAT.length = 0;
    },
    [parties, sheet, material, country],
  );

  const scratch = useMemo(() => ({ right: new THREE.Vector3(), aim: new THREE.Vector3() }), []);

  useFrame(({ camera, gl }, delta) => {
    const root = rootRef.current;
    if (!root) return;
    const dt = Math.min(delta, 0.1);
    const { animals } = ritual.wildlife;

    for (const [id, shown] of parties) {
      if (animals.includes(shown.party.animal) && shown.party.animal.phase !== 'gone') continue;
      takeDown(shown);
      parties.delete(id);
    }
    for (const animal of animals) {
      const { id } = animal.species;
      const model = ANIMALS[id];
      if (!model || animal.phase === 'gone' || parties.has(animal.individual.id)) continue;
      const party = new Party(animal, id, model, sheet, hides, country);
      const mesh = new THREE.Mesh(party.geometry, material);
      mesh.name = id;
      // What is up a tree throws its shadow on the tree.
      mesh.castShadow = party.haunt.on === 'ground' || party.haunt.on === 'shallows' || (party.haunt.on === 'perch' && party.haunt.by !== 'tree');
      mesh.receiveShadow = true;
      root.add(mesh);
      parties.set(animal.individual.id, { party, mesh, inWater: null, of: (hashString(animal.individual.id) % 997) / 997 });
    }
    AFLOAT.length = 0;

    const dark = 1 - ritual.stargazing.sky.sun.daylight;
    const lens = camera as THREE.PerspectiveCamera;
    const pxAtAMetre = gl.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(lens.fov ?? 60) / 2));
    const { right, aim } = scratch;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    camera.getWorldDirection(aim);
    const position = eyes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const color = eyes.geometry.getAttribute('color') as THREE.BufferAttribute;
    let count = 0;
    const glare = (gx: number, gy: number, gz: number, ink: readonly number[], bright: number): void => {
      if (count >= EYES) return;
      position.setXYZ(count, gx, gy, gz);
      const through = seenThroughIt(Math.hypot(gx - camera.position.x, gy - camera.position.y, gz - camera.position.z));
      color.setXYZW(count, ...(ink.map((v) => (v / 255) ** 2.2) as [number, number, number]), bright * through);
      count++;
    };

    for (const shown of parties.values()) {
      const { party, mesh } = shown;
      party.follow(dt, camera.position);
      mesh.visible = party.shows;
      if (mesh.visible) party.stir(AFLOAT);
      const tread = treadOf(party.animal.species.id);
      if (tread) {
        party.members.forEach(({ at, facing, aloft }, n) => {
          const who = `${party.animal.individual.id}/${n}`;
          if (aloft > 0.3) tracks.lifts(who);
          else tracks.goes(who, at, facing, tread);
        });
      }
      const { x, y, z } = party.animal.position;
      const inFront = (x - camera.position.x) * aim.x + (y - camera.position.y) * aim.y + (z - camera.position.z) * aim.z > -party.model.longM;
      const { x: steep, z: seconds } = WATER.uRipple.value;
      const upsideDown = mesh.visible && inFront ? party.mirror(camera.position, seconds, steep * 2.4) : null;
      if (upsideDown && !shown.inWater) {
        // Half see-through, which is all the see-through there was.
        const inWater = createPs1Material({ settings, map: sheet.texture, roughness: 1, vertexColors: true, transparent: true });
        shown.inWater = new THREE.Mesh(upsideDown, inWater);
        // After the water it is in, and wherever the first of them is not the middle of it.
        Object.assign(shown.inWater, { name: `${mesh.name}-in-the-water`, renderOrder: 2, frustumCulled: false });
        root.add(shown.inWater);
      }
      if (shown.inWater) {
        shown.inWater.visible = upsideDown !== null;
        const straight = Math.max(0, camera.position.y - WATER.uSurface.value) / Math.max(0.1, Math.hypot(x - camera.position.x, camera.position.y, z - camera.position.z));
        (shown.inWater.material as THREE.Material).opacity = waterMirror(Math.max(straight, steep * 0.3)) * (1 - Math.min(0.6, steep * 2));
      }
      const { shine, fluoresces } = party.model;
      if (fluoresces && glowing) {
        const { torch } = ritual;
        // One at a time, as the light comes to each of them.
        const lit = torch.ultraviolet ? party.lightUp((at) => illumination(torch, camera.position, at) > 0.12) : [];
        mesh.material = lit.length > 0 ? [material, glowing] : material;
        for (const at of lit) glare(at.x, at.y + 0.03, at.z, fluoresces, 0.5);
      }
      if (!shine || !mesh.visible || dark < 0.05) continue;
      const { animal } = party;
      const called = animal.way?.called === true;
      const asBright = called ? COME_TO_LOOK_M : AS_BRIGHT_AT_M;
      const ink = called ? shine.map((v) => v + (255 - v) * 0.4) : shine;
      const minds = (animal.phase === 'watching' || animal.phase === 'investigating' ? 1 : 0.45) * (0.35 + animal.interest * 0.65) * (1 - animal.alarm * 0.5);
      // Both eyes of a pair, once it is known where they have got to.
      const pair: { x: number; y: number; z: number; bright: number }[] = [];
      party.eachEye((at, out, index, member) => {
        if (!settings.reducedMotion && blinks(ritual.elapsed, (shown.of + member * 0.37) % 1)) return;
        const [dx, dy, dz] = [camera.position.x - at[0], camera.position.y - at[1], camera.position.z - at[2]];
        const far = Math.hypot(dx, dy, dz) || 1;
        const towards = (dx * out[0] + dy * out[1] + dz * out[2]) / far;
        // Straight back the way it came, or not at all.
        const bright = clamp01((towards - 0.1) / 0.5) * clamp01(minds) * dark * dark * Math.min(1, asBright / far);
        if (index === 0) pair.length = 0;
        pair.push({ x: at[0], y: at[1], z: at[2], bright });
        if (index === 0) return;
        const [a, b] = pair as [(typeof pair)[0], (typeof pair)[0]];
        // Two eyes are two eyes from as far off as they can be seen at all.
        const between = (b.x - a.x) * right.x + (b.y - a.y) * right.y + (b.z - a.z) * right.z;
        const least = (TWO_EYES_PX * far) / pxAtAMetre;
        const part = a.bright > 0.02 && b.bright > 0.02 && Math.abs(between) < least ? ((least - Math.abs(between)) / 2) * (between < 0 ? -1 : 1) : 0;
        for (const [eye, side] of [[a, -1], [b, 1]] as const) {
          if (eye.bright >= 0.02) glare(eye.x + right.x * part * side, eye.y + right.y * part * side, eye.z + right.z * part * side, ink, eye.bright);
        }
      });
    }
    eyes.visible = count > 0;
    eyes.geometry.setDrawRange(0, count);
    position.needsUpdate = true;
    color.needsUpdate = true;
    (eyes.material as THREE.PointsMaterial).size = pointSize(GLARE_M, camera);
  });

  return (
    <group ref={rootRef} name="wildlife">
      <primitive object={eyes} frustumCulled={false} renderOrder={4} />
      <Swarms ritual={ritual} settings={settings} country={country} most={most} />
    </group>
  );
}
