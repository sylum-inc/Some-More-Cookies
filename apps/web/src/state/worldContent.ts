/**
 * The campsite handed to the simulation, in the words a player may hear.
 *
 * Two things live here, and the second is the reason the first exists.
 *
 * **One builder.** The client assembled this object in two places — once for a
 * solo session and once for a shared one — and they had to agree, because a
 * shared world is rebuilt from the same manifest on every client and a field
 * present in one copy and missing from the other is a desync nobody would
 * find. They agreed by being copied, which is a promise rather than a
 * guarantee. Now there is one of them.
 *
 * **One filter.** Every string that leaves here can end up in front of a
 * person at a fire: the ground note, the wind note, what the place does to a
 * fire, what a landmark is, how a wood was found, what an animal sounds like,
 * what this campsite is for. Nineteen of the catalogue's 386 player-facing
 * prose fields carry a sentence addressed to the team rather than to the
 * player — "the eeriest sound in the game", "the flattest surface in the
 * product", "the funniest thing in the catalogue the first time it happens" —
 * and the first time the survey read a campsite's own notes out loud, two of
 * them arrived in the middle of a night on a plank over a swamp.
 *
 * Those sentences stay in the manifests, where they are the clearest record
 * anywhere of what each campsite is for. They stop here. See
 * `packages/content/src/voice.ts` for the split and `catalogue.test.ts` for
 * the test that holds all 386 of them to it.
 */

import type { EnvironmentManifest } from '@somemore/content';
import { inWorld } from '@somemore/content';
import { WHISTLING, type RitualWorldContent } from '@somemore/sim';
import { LAYOUT, campFurniture } from '../scene/layout.js';
import { LINE } from '../scene/line.js';

/**
 * How far this campsite goes, in metres — for the simulation and for the
 * fence, which must be the same number.
 *
 * They were not. `main.tsx` and `App.tsx`'s session builder handed the
 * simulation the manifest's authored value, while the client's own walkable
 * world clamped it to 16 m. Nothing checked that they agreed, and they did
 * not: `placeLandmarks` and `createGathering` both scale their distances by
 * the radius they are given, so across the twelve manifests 38 of 58
 * landmarks and 43 of 90 fuel patches were being placed outside the fence,
 * and 46 of those outside the 46 m square of ground the renderer draws at
 * all. Every landmark at Copperline Halt, Lantern Mesa and Mirror Flats was
 * somewhere you could not go. The suite did not catch it because
 * `place.spec.ts` asserts landmarks are inside `ritual.options.walkableRadiusM`
 * — the unclamped number — under the name "every landmark the catalogue names
 * is somewhere you can walk to".
 *
 * So there is one function now, and both sides call it.
 *
 * The cap is not the manifests' own ceiling. They author 26 to 70 m, and the
 * drawn world does not go that far: the ground is a plane sized from this
 * number, the trees and understorey are rings inside it, and the far edge of
 * a 70 m campsite would be fog over nothing. 34 m is Pine Hollow's authored
 * value — the campsite every visual baseline and every performance
 * measurement runs on — so the reference environment is exactly what its
 * manifest asks for, and the number is one a person chose for a real place
 * rather than one invented for a clamp.
 */
export const RADIUS_CAP_M = 34;

export function campsiteRadiusM(environment: EnvironmentManifest | undefined): number {
  return Math.max(8, Math.min(RADIUS_CAP_M, environment?.scene.walkableRadiusM ?? 13));
}

/** Passes a note through the voice filter, dropping it if nothing survives. */
function said(note: string | undefined): string | undefined {
  if (note === undefined) return undefined;
  const shown = inWorld(note);
  return shown.length > 0 ? shown : undefined;
}

/** Same, for a field the simulation requires rather than accepts as absent. */
function alwaysSaid(note: string): string {
  return inWorld(note);
}

/** Where you can call out from here, and what says something to it. */
function callingAt({ activities, ambience }: EnvironmentManifest): RitualWorldContent['calling'] {
  const calling = activities.find(({ id }) => id === 'echo-calling' || id === 'loon-answering');
  if (!calling?.at || !ambience.echoes) return undefined;
  const { id, at, answered } = calling;
  return { activityId: id, at, echoes: ambience.echoes, ...pick('answered', answered) };
}

/** Which of the landmarks here has rock pools in it, and what is said of who lives in them. */
function tidepoolsAt({ activities }: EnvironmentManifest): RitualWorldContent['tidepools'] {
  const { at, resident } = activities.find(({ id }) => id === 'tide-pooling') ?? {};
  return at && resident ? { at, resident: alwaysSaid(resident) } : undefined;
}

/** Which of them is there to be sat in, and what somebody says about it afterwards. */
function soakAt({ activities }: EnvironmentManifest): RitualWorldContent['soak'] {
  const { at, kept } = activities.find(({ id }) => id === 'hot-spring-soak') ?? {};
  return at && kept ? { at, kept: alwaysSaid(kept) } : undefined;
}

/** Which of them is a line with a sheet to go over it, and what is said about that. */
function mothSheetAt({ activities }: EnvironmentManifest): RitualWorldContent['mothSheet'] {
  const { at, kept } = activities.find(({ id }) => id === 'moth-sheet') ?? {};
  return at && kept ? { at, kept: alwaysSaid(kept) } : undefined;
}

/** Which of them has nothing but bare ground between it and the fire, and what is said about that. */
function shadowPlayAt({ activities }: EnvironmentManifest): RitualWorldContent['shadowPlay'] {
  const { at, kept } = activities.find(({ id }) => id === 'shadow-puppets') ?? {};
  return at && kept ? { at, kept: alwaysSaid(kept) } : undefined;
}

/** A book there is to sign, where it is kept, and what is said of having written in it. */
function registerAt({ activities }: EnvironmentManifest): RitualWorldContent['register'] {
  const { at, kept, book } = activities.find((activity) => activity.book !== undefined) ?? {};
  return at && kept && book ? { at, kept: alwaysSaid(kept), ...book } : undefined;
}

/** Which of them has a wall round it with the wind going through, and what is said of having found the one gap. */
function listeningAt({ activities }: EnvironmentManifest): RitualWorldContent['listening'] {
  const { at, kept } = activities.find(({ id }) => id === 'wind-listening') ?? {};
  return at && kept ? { at, kept: alwaysSaid(kept) } : undefined;
}

/** Whether there is grass here to blow on, who comes to see what that was, and what is said of both. */
function whistleAt({ activities }: EnvironmentManifest): RitualWorldContent['whistle'] {
  const { kept, brings } = activities.find(({ id }) => id === WHISTLING) ?? {};
  return kept && brings ? { brings: brings.species, seen: alwaysSaid(brings.seen), kept: alwaysSaid(kept) } : undefined;
}

/** Whether there are rails here to walk, and what is said of having done it, and of either end of them. */
function railAt({ activities }: EnvironmentManifest): RitualWorldContent['rail'] {
  const { kept, ends } = activities.find(({ id }) => id === 'rail-walking') ?? {};
  if (!kept || !ends) return undefined;
  const end = ({ found, kept: after }: { found: string; kept: string }): { found: string; kept: string } => ({ found: alwaysSaid(found), kept: alwaysSaid(after) });
  return { line: LINE, kept: alwaysSaid(kept), ends: { out: end(ends.out), back: end(ends.back) } };
}

export function worldContentFor(environment: EnvironmentManifest): RitualWorldContent {
  return {
    // The manifest's own types satisfy the simulation's, so most of the
    // catalogue is handed to the world systems with no adapter in between.
    wildlife: environment.wildlife.map((species) => ({
      ...species,
      note: alwaysSaid(species.note),
    })),
    radio: environment.radio,
    secrets: environment.secrets,
    // Several campsites have no water at all, and `scene.water` is omitted for
    // those — which every activity that needs water checks.
    ...(environment.scene.water ? { water: environment.scene.water } : {}),
    skyOpenness: environment.scene.skyOpenness,
    torch: { ultraviolet: environment.activities.some((activity) => activity.ultraviolet === true) },
    // Where the firewood at this campsite is, in the catalogue's own words.
    fuel: environment.fuel.sources.map((source) => ({
      ...source,
      foundAs: alwaysSaid(source.foundAs),
    })),
    // And the named things that make this campsite this one.
    landmarks: environment.scene.landmarks.map((landmark) => ({
      ...landmark,
      note: alwaysSaid(landmark.note),
      ...pick('covered', said(landmark.covered)),
    })),
    trailBearing: Math.atan2(LAYOUT.trailStart[2], LAYOUT.trailStart[0]),
    occupied: campFurniture(),
    // What this site's SM-01 tends to be like. Recognition, never difficulty
    // (§3.3).
    machine: {
      quirkWeights: environment.machine.quirkWeights,
      stickerHint: alwaysSaid(environment.machine.stickerHint),
      flavourNote: alwaysSaid(environment.machine.flavourNote),
      frostNote: alwaysSaid(environment.machine.frostNote),
    },
    // What this campsite is like, in its own words: the weather character, the
    // ambience notes and the ground and elevation the scene manifest describes.
    place: {
      ...pick('ground', said(environment.scene.groundNote)),
      ...pick('elevation', said(environment.scene.elevationNote)),
      ...pick('temperature', said(environment.weatherCharacter.temperatureNote)),
      ...pick('wind', said(environment.weatherCharacter.windNote)),
      ...pick('exposure', said(environment.weatherCharacter.exposureNote)),
      nightRangeC: environment.weatherCharacter.nightRangeC,
      ...pick('insects', said(environment.ambience.insectNote)),
      ...pick('reverb', said(environment.ambience.reverbNote)),
      ...pick('tide', said(environment.activities.find(({ id }) => id === 'tide-pooling')?.uncovered)),
      distant: environment.ambience.distantEvents.map((event) => ({
        ...event,
        note: alwaysSaid(event.note),
      })),
      // How liminal this place is, 1..5. Decides how often and how
      // unpredictably it is heard from a long way off — never anything more
      // than that (schema §2.2: nothing stalks).
      eeriness: environment.character.eeriness,
    },
    // What is different about tonight (§5.4). Five per campsite, each with a
    // range and a note saying what it should drive, and until they were rolled
    // every visit to a campsite was the same visit.
    variations: environment.procedural.variations,
    ...pick('calling', callingAt(environment)),
    ...pick('tidepools', tidepoolsAt(environment)),
    ...pick('soak', soakAt(environment)),
    ...pick('mothSheet', mothSheetAt(environment)),
    ...pick('shadowPlay', shadowPlayAt(environment)),
    ...pick('register', registerAt(environment)),
    ...pick('listening', listeningAt(environment)),
    ...pick('whistle', whistleAt(environment)),
    ...pick('rail', railAt(environment)),
    // What there is to do here, and which of it this campsite is *for*.
    // `prominence` marks that one, and until the survey read it a player who
    // could not see the screen had no way to learn it.
    activities: environment.activities.map((activity) => ({
      id: activity.id,
      label: activity.label,
      prominence: activity.prominence,
      note: alwaysSaid(activity.note),
      ...pick('covered', said(activity.covered)),
    })),
  };
}

/** Spreads a key only when there is something to put in it. */
function pick<K extends string, V>(key: K, value: V | undefined): { [k in K]?: V } {
  return value === undefined ? {} : ({ [key]: value } as { [k in K]?: V });
}
