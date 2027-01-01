/**
 * The firewood at a campsite: each lot of it where it is kept, or where it came
 * down, and as much of it as is left; and the pile of it by the fire.
 *
 * To touch any of it is to reach for that wood, as wet as it is there. Which one
 * to burn is most of what there is to decide at a fire, so anybody has to be
 * able to see which is which: pine catches from almost nothing and leaves
 * nothing, and mesquite will not light on a cold fire, and leaves a bed worth
 * roasting over.
 */

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import type * as THREE from 'three';
import type { FuelPatch } from '@somemore/sim';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { AT_CAMP, WOODS, heapGeometry, woodSheet, type SortOfWood } from '../render/woods.js';
import { heapOf, pileAtCamp, type FuelPlace, type FuelSite } from './heaps.js';

interface Drawn {
  readonly site: FuelSite;
  readonly settings: RenderSettings;
  readonly weathered: { readonly wet: number };
}

/** A wood, and whether that is the one of it with a roof over it, where there is no weather. */
type Kind = readonly [woodId: string, roofed: boolean];

const ROOFED = 'roofed';
const kindOf = ([woodId, roofed]: Kind): string => `${woodId} ${roofed ? ROOFED : 'out'}`;

/** What each wood here is painted with. */
function useLooks(kinds: readonly Kind[], { site: { environmentId }, settings, weathered }: Drawn): ReadonlyMap<string, THREE.MeshStandardMaterial> {
  const wanted = [...new Set(kinds.map(kindOf))].join();
  const looks = useMemo(() => {
    const made = new Map<string, THREE.MeshStandardMaterial>();
    for (const kind of wanted ? wanted.split(',') : []) {
      const map = woodSheet(environmentId, kind.split(' ')[0]!);
      if (map) made.set(kind, createPs1Material({ settings, map, roughness: 1, vertexColors: true, holdsSnow: kind.endsWith(ROOFED) ? 0 : 1 }));
    }
    return made;
  }, [wanted, environmentId, settings]);
  useEffect(
    () => () => {
      for (const look of looks.values()) {
        releasePs1Material(look);
        look.dispose();
      }
    },
    [looks],
  );
  // What is out in the rain is as wet as everything else that is.
  useFrame(() => {
    for (const [kind, look] of looks) {
      const damp = kind.endsWith(ROOFED) ? 0 : weathered.wet;
      look.color.setScalar(1 - 0.34 * damp);
      look.roughness = 1 - 0.55 * damp;
    }
  });
  return looks;
}

export function Fuel({ patches, places, onGather, ...drawn }: Drawn & { readonly patches: readonly FuelPatch[]; readonly places: readonly FuelPlace[]; readonly onGather?: ((patchId: string) => void) | undefined }): React.ReactElement {
  const { site } = drawn;
  const heaps = useMemo(() => patches.map((patch) => ({ patch, heap: heapOf(patch, places.find(({ id }) => id === patch.id) ?? patch, site) })), [patches, places, site]);
  const looks = useLooks(heaps.map(({ patch, heap }): Kind => [patch.woodId, heap.roofed]), drawn);
  return (
    <>
      {heaps.map(({ patch, heap }) => (
        <Lot
          key={patch.id}
          name={patch.id}
          sort={WOODS[site.environmentId]?.[patch.woodId]?.[patch.grade]}
          all={heap.pieces}
          // The simulation takes from the patches where they lie, so the list of them is the same one however much has gone.
          left={patch.remaining}
          corded={heap.corded && patch.remaining === patch.stock}
          ground={site.ground}
          look={looks.get(kindOf([patch.woodId, heap.roofed]))}
          // A stick is thinner than one dot of either shadow map, from as far off as these lie. And what is under a roof has that one's.
          castShadow={patch.grade === 'log' && !heap.roofed}
          onTake={onGather && (() => onGather(patch.id))}
        />
      ))}
    </>
  );
}

/** The pile by the fire: split, and some of everything there is here, in turn. It is never any lower. */
export function PileAtCamp({ woodIds, onTake, ...drawn }: Drawn & { readonly woodIds: readonly string[]; readonly onTake?: ((woodId: string) => void) | undefined }): React.ReactElement {
  const { site } = drawn;
  const pile = useMemo(pileAtCamp, []);
  const looks = useLooks(woodIds.map((woodId): Kind => [woodId, false]), drawn);
  return (
    <>
      {woodIds.map((woodId, i) => (
        <Lot
          key={woodId}
          name="woodpile"
          sort={AT_CAMP}
          all={pile}
          every={[i, woodIds.length]}
          left={pile.length}
          ground={site.ground}
          look={looks.get(kindOf([woodId, false]))}
          castShadow
          onTake={onTake && (() => onTake(woodId))}
        />
      ))}
    </>
  );
}

interface LotProps {
  readonly name: string;
  readonly sort: SortOfWood | undefined;
  /** All the pieces there were, and how many of them there still are, from the first. */
  readonly all: readonly THREE.Matrix4[];
  readonly left: number;
  readonly corded?: boolean;
  /** If not all of those are this wood: which one is the first, and every how many. */
  readonly every?: readonly [from: number, each: number];
  readonly ground: FuelSite['ground'];
  readonly look: THREE.Material | undefined;
  readonly castShadow: boolean;
  readonly onTake?: (() => void) | undefined;
}

function Lot({ name, sort, all, left, corded = false, every: [from, each] = [0, 1], ground, look, castShadow, onTake }: LotProps): React.ReactElement | null {
  const geometry = useMemo(() => {
    const there = all.slice(0, left);
    const these = there.filter((_, i) => i % each === from);
    return sort && these.length > 0 ? heapGeometry(sort, these, ground, { all: there, corded }) : null;
  }, [sort, all, left, corded, from, each, ground]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry || !look) return null;
  return (
    <mesh
      name={name}
      geometry={geometry}
      material={look}
      castShadow={castShadow}
      receiveShadow
      {...(onTake
        ? {
            onClick: (event) => {
              event.stopPropagation();
              onTake();
            },
            onPointerOver: (event) => {
              event.stopPropagation();
              document.body.style.cursor = 'pointer';
            },
            onPointerOut: () => {
              document.body.style.cursor = 'auto';
            },
          }
        : {})}
    />
  );
}
