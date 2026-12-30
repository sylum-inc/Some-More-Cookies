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
import { clamp01, illumination, type PlacedLandmark, type RitualState, type WildlifeCountry } from '@somemore/sim';
import { ANIMALS } from '../render/animalModels.js';
import { AnimalSheet } from '../render/animalSheet.js';
import { createPs1Material, pointSize, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import type { Campground } from './campground.js';
import { countryOf } from './country.js';
import { Party, type Hides } from './party.js';

/** How many eyes there can be to see at once. */
const EYES = 64;
/** An eye that has caught the light, metres across: the glare of it, and not the eye. */
const GLARE_M = 0.03;
/** Nearer together than this and two eyes are one, texels. */
const TWO_EYES_PX = 2.2;

export interface WildlifeProps {
  ritual: RitualState;
  settings: RenderSettings;
  campground: Campground;
}

/** The campsite as the animals know it. Worked out once, out of what is already standing. */
function useCountry(campground: Campground, landmarks: readonly PlacedLandmark[]): WildlifeCountry {
  return useMemo(() => countryOf(campground, landmarks), [campground, landmarks]);
}

export function Wildlife({ ritual, settings, campground }: WildlifeProps): React.ReactElement {
  const rootRef = useRef<THREE.Group>(null);
  const country = useCountry(campground, ritual.landmarks);

  useEffect(() => {
    ritual.wildlife.country = country;
    return () => {
      ritual.wildlife.country = null;
    };
  }, [ritual, country]);

  const { sheet, material, glowing } = useMemo(() => {
    const models = ritual.wildlife.roster.flatMap(({ id }) => ANIMALS[id] ?? []);
    const sheet = new AnimalSheet(models.length);
    const surface = { settings, map: sheet.texture, roughness: 1, vertexColors: true };
    const glow = models.find(({ fluoresces }) => fluoresces)?.fluoresces;
    return {
      sheet,
      material: createPs1Material(surface),
      // The same again, giving off a light of its own.
      glowing: glow ? createPs1Material({ ...surface, emissive: new THREE.Color(`rgb(${glow.join()})`), emissiveMap: sheet.texture }) : null,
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
    for (const name of ['position', 'color']) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(EYES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size: GLARE_M,
        vertexColors: true,
        transparent: true,
        // It is a light, as far as anybody looking at it can tell.
        blending: THREE.AdditiveBlending,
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

  const parties = useMemo(() => new Map<string, { party: Party; mesh: THREE.Mesh }>(), []);
  const hides = useMemo<Hides>(() => new Map(), [sheet]);
  useEffect(
    () => () => {
      for (const { party, mesh } of parties.values()) {
        mesh.removeFromParent();
        party.geometry.dispose();
      }
      parties.clear();
    },
    [parties, sheet, material, country],
  );

  const scratch = useMemo(() => ({ right: new THREE.Vector3(), aim: new THREE.Vector3() }), []);

  useFrame(({ camera, gl }, delta) => {
    const root = rootRef.current;
    if (!root) return;
    const dt = Math.min(delta, 0.1);
    const { animals } = ritual.wildlife;

    for (const [id, { party, mesh }] of parties) {
      if (animals.includes(party.animal) && party.animal.phase !== 'gone') continue;
      mesh.removeFromParent();
      party.geometry.dispose();
      parties.delete(id);
    }
    for (const animal of animals) {
      const { id } = animal.species;
      const model = ANIMALS[id];
      if (!model || animal.phase === 'gone' || parties.has(animal.individual.id)) continue;
      const party = new Party(animal, id, model, sheet, hides, country);
      const mesh = new THREE.Mesh(party.geometry, material);
      mesh.name = id;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
      parties.set(animal.individual.id, { party, mesh });
    }

    const dark = 1 - ritual.stargazing.sky.sun.daylight;
    const lens = camera as THREE.PerspectiveCamera;
    const pxAtAMetre = gl.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(lens.fov ?? 60) / 2));
    const { right, aim } = scratch;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    camera.getWorldDirection(aim);
    const position = eyes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const color = eyes.geometry.getAttribute('color') as THREE.BufferAttribute;
    let count = 0;

    for (const { party, mesh } of parties.values()) {
      party.follow(dt, camera.position);
      mesh.visible = party.shows;
      const { shine, fluoresces } = party.model;
      if (fluoresces && glowing) {
        const { torch } = ritual;
        // One at a time, as the light comes to each of them.
        const lit = torch.ultraviolet && party.lightUp(({ at }) => illumination(torch, camera.position, at) > 0.12);
        mesh.material = lit ? [material, glowing] : material;
      }
      if (!shine || !mesh.visible || dark < 0.05) continue;
      const { animal } = party;
      const minds = (animal.phase === 'watching' || animal.phase === 'investigating' ? 1 : 0.45) * (0.35 + animal.interest * 0.65) * (1 - animal.alarm * 0.5);
      // Both eyes of a pair, once it is known where they have got to.
      const pair: { x: number; y: number; z: number; bright: number }[] = [];
      party.eachEye((at, out, index) => {
        const [dx, dy, dz] = [camera.position.x - at[0], camera.position.y - at[1], camera.position.z - at[2]];
        const far = Math.hypot(dx, dy, dz) || 1;
        const towards = (dx * out[0] + dy * out[1] + dz * out[2]) / far;
        // Straight back the way it came, or not at all.
        const bright = clamp01((towards - 0.1) / 0.5) * clamp01(minds) * dark * dark * Math.min(1, 26 / far);
        if (index === 0) pair.length = 0;
        pair.push({ x: at[0], y: at[1], z: at[2], bright });
        if (index === 0 || count + 2 > EYES) return;
        const [a, b] = pair as [(typeof pair)[0], (typeof pair)[0]];
        // Two eyes are two eyes from as far off as they can be seen at all.
        const between = (b.x - a.x) * right.x + (b.y - a.y) * right.y + (b.z - a.z) * right.z;
        const least = (TWO_EYES_PX * far) / pxAtAMetre;
        const part = a.bright > 0.02 && b.bright > 0.02 && Math.abs(between) < least ? ((least - Math.abs(between)) / 2) * (between < 0 ? -1 : 1) : 0;
        for (const [eye, side] of [[a, -1], [b, 1]] as const) {
          if (eye.bright < 0.02) continue;
          position.setXYZ(count, eye.x + right.x * part * side, eye.y + right.y * part * side, eye.z + right.z * part * side);
          color.setXYZ(count, ...(shine.map((v) => (v / 255) ** 2.2 * eye.bright) as [number, number, number]));
          count++;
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
    </group>
  );
}
