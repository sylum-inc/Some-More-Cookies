/**
 * What grows at the campsites, as a table.
 *
 * Kept apart from the shapes in `flora.ts` because the walkable world needs to
 * know how thick a trunk is, and it should not have to load the renderer to
 * find out.
 */

import type { BarkKind, LeafKind } from './floraAtlas.js';

export const SPECIES = [
  'lodgepole',
  'young_fir',
  'hemlock',
  'redcedar',
  'nurse_log',
  'paper_birch',
  'black_spruce',
  'alder',
  'cypress',
  'aspen',
  'cottonwood',
  'willow',
  'flagged_spruce',
  'survivor_pine',
  'dead_juniper',
] as const;
export type SpeciesId = (typeof SPECIES)[number];

/** Red, green and blue multipliers, in linear light. */
export type Tone = readonly [number, number, number];

export interface SpeciesSpec {
  /** The height the shapes are built at. Instances scale from it. */
  readonly nominalM: number;
  /** How many different shapes, which is also how many draw calls. */
  readonly variants: number;
  readonly bark: BarkKind;
  readonly leaf: LeafKind;
  /**
   * This species' foliage against the campsite's own foliage colour.
   *
   * The manifest gives a place one green. A birch in it is paler and yellower
   * than the spruce beside it, and that difference is relative, so a night or
   * a season that moves the green moves both.
   */
  readonly leafTint: Tone;
  readonly barkTint: Tone;
  /** What a person bumps into, in metres at the nominal height. 0 is brushable. */
  readonly trunkM: number;
  /** How far the crown reaches from the trunk, for shade and for spacing. */
  readonly crownM: number;
  /** Leaves that move when nothing else does. */
  readonly quake: number;
}

/** Which of the paper birches is the one that came up by itself. The others are clumps. */
export const LONE_BIRCH = 2;
/** And which of the survivor pines has a name. There is one of it, and none of the others are it. */
export const BOWED_PINE = 3;
/** And which of the cedars somebody can walk into. */
export const HOLLOW_CEDAR = 2;
/** And which of the lodgepoles has come down on another, and has been dead for so long that there is no bark on it. */
export const SPLIT_PINE = 4;
/** The shapes of a species that may turn up anywhere it grows. */
const COMMON: Partial<Record<SpeciesId, number>> = { survivor_pine: BOWED_PINE, redcedar: HOLLOW_CEDAR, lodgepole: SPLIT_PINE };
export const commonShapes = (species: SpeciesId): number => COMMON[species] ?? SPECIES_SPEC[species].variants;

/** Whether it goes off to one side of where it stands, and is not much the same all the way round it. */
export const goesAlong = (tree: { readonly species: SpeciesId; readonly variant: number }): boolean => tree.species === 'survivor_pine' && tree.variant === BOWED_PINE;

/** How big round this one is where a person walks into it. */
export function trunkOf(tree: { readonly species: SpeciesId; readonly variant: number; readonly scale: number }): number {
  const byItself =
    (tree.species === 'paper_birch' && tree.variant === LONE_BIRCH && 0.17) || (tree.species === 'survivor_pine' && tree.variant === BOWED_PINE && 0.3) || (tree.species === 'lodgepole' && tree.variant === SPLIT_PINE && 0.26);
  const trunkM = byItself || SPECIES_SPEC[tree.species].trunkM;
  return trunkM * tree.scale;
}

/** Which species a catalogue kit is. A kit that is not here is undergrowth. */
export const KIT_SPECIES: Readonly<Record<string, SpeciesId>> = {
  kit_lodgepole: 'lodgepole',
  kit_young_fir: 'young_fir',
  kit_hemlock: 'hemlock',
  kit_old_cedar: 'redcedar',
  kit_nurse_log: 'nurse_log',
  kit_paper_birch: 'paper_birch',
  kit_black_spruce: 'black_spruce',
  kit_shore_alder: 'alder',
  kit_cypress: 'cypress',
  kit_aspen_invasion: 'aspen',
  kit_cottonwood: 'cottonwood',
  kit_willow_bar: 'willow',
  kit_shore_spruce: 'flagged_spruce',
  kit_survivor_pine: 'survivor_pine',
  kit_juniper_snag: 'dead_juniper',
};

/** Kits drawn as part of something else, so nobody plants them twice. */
export const KITS_WITHIN_TREES: ReadonlySet<string> = new Set(['kit_moss_veil']);

const DARK_CONIFER: Tone = [0.86, 0.94, 0.98];

export const SPECIES_SPEC: Readonly<Record<SpeciesId, SpeciesSpec>> = {
  lodgepole: { nominalM: 15, variants: 5, bark: 'plated', leaf: 'tuft', leafTint: [1.05, 1.02, 0.82], barkTint: [1, 1, 1], trunkM: 0.2, crownM: 1.5, quake: 0 },
  young_fir: { nominalM: 2.2, variants: 2, bark: 'flaky', leaf: 'spray', leafTint: [1.02, 1.12, 0.92], barkTint: [1, 1, 1], trunkM: 0, crownM: 0.85, quake: 0 },
  hemlock: { nominalM: 20, variants: 3, bark: 'flaky', leaf: 'spray', leafTint: [0.9, 1, 0.94], barkTint: [1, 0.94, 0.88], trunkM: 0.34, crownM: 3.4, quake: 0 },
  redcedar: { nominalM: 46, variants: 3, bark: 'fibrous', leaf: 'fringe', leafTint: [1, 1.06, 0.84], barkTint: [1, 1, 1], trunkM: 2.6, crownM: 6.5, quake: 0 },
  nurse_log: { nominalM: 1.5, variants: 1, bark: 'fibrous', leaf: 'spray', leafTint: [1, 1.12, 0.92], barkTint: [0.78, 0.84, 0.72], trunkM: 0.8, crownM: 1, quake: 0 },
  paper_birch: { nominalM: 13, variants: 3, bark: 'birch', leaf: 'leaf', leafTint: [1.5, 1.55, 0.86], barkTint: [1, 1, 1], trunkM: 0.42, crownM: 2.6, quake: 0.3 },
  black_spruce: { nominalM: 10, variants: 3, bark: 'flaky', leaf: 'spray', leafTint: DARK_CONIFER, barkTint: [0.9, 0.9, 0.9], trunkM: 0.13, crownM: 0.8, quake: 0 },
  alder: { nominalM: 2.6, variants: 1, bark: 'flaky', leaf: 'leaf', leafTint: [1.08, 1.24, 0.84], barkTint: [1.25, 1.2, 1.15], trunkM: 0, crownM: 1.2, quake: 0.2 },
  cypress: { nominalM: 17, variants: 3, bark: 'fibrous', leaf: 'feather', leafTint: [1.12, 1.14, 0.8], barkTint: [0.92, 1.22, 1.5], trunkM: 0.95, crownM: 3.6, quake: 0 },
  aspen: { nominalM: 9, variants: 3, bark: 'aspen', leaf: 'leaf', leafTint: [1.34, 1.46, 0.8], barkTint: [1, 1, 1], trunkM: 0.13, crownM: 1.5, quake: 1 },
  cottonwood: { nominalM: 20, variants: 2, bark: 'furrowed', leaf: 'leaf', leafTint: [1.2, 1.3, 0.8], barkTint: [1, 1, 1], trunkM: 1.1, crownM: 8, quake: 0.55 },
  willow: { nominalM: 2, variants: 2, bark: 'flaky', leaf: 'willow', leafTint: [1.12, 1.24, 1.12], barkTint: [1.5, 1.35, 1], trunkM: 0, crownM: 1.3, quake: 0.25 },
  flagged_spruce: { nominalM: 8, variants: 3, bark: 'flaky', leaf: 'spray', leafTint: DARK_CONIFER, barkTint: [1.12, 1.1, 1.08], trunkM: 0.2, crownM: 2.4, quake: 0 },
  survivor_pine: { nominalM: 4.5, variants: 4, bark: 'weathered', leaf: 'tuft', leafTint: [1.05, 1.14, 0.84], barkTint: [1, 1, 1], trunkM: 0.2, crownM: 1.6, quake: 0 },
  dead_juniper: { nominalM: 2.3, variants: 3, bark: 'weathered', leaf: 'tuft', leafTint: [1, 1, 1], barkTint: [1, 1, 1], trunkM: 0.22, crownM: 1.1, quake: 0 },
};
