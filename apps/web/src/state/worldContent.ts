/**
 * The campsite handed to the simulation, with what it says.
 *
 * Two things live here.
 *
 * **One builder.** The client assembled this object in two places — once for a
 * solo session and once for a shared one — and they had to agree, because a
 * shared world is rebuilt from the same manifest on every client and a field
 * present in one copy and missing from the other is a desync nobody would
 * find. They agreed by being copied, which is a promise rather than a
 * guarantee. Now there is one of them.
 *
 * **Its lines in place of its notes.** The simulation says things as they
 * happen: what a landmark is to somebody who has walked up to it, what has been
 * found, what the wind is like here now that there is one. What it is given to
 * say is what the campsite `says`. The notes in the same file are for whoever
 * draws the place, and stop here (`packages/content/src/voice.ts`).
 */

import type { EnvironmentManifest } from '@somemore/content';
import { WHISTLING, type RitualWorldContent } from '@somemore/sim';
import type { CampsiteAmbienceSpec } from '../audio/ambience.js';
import { LAYOUT, ON_THE_LOG, campFurniture } from '../scene/layout.js';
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

/**
 * The same campsite as the sound is told of it, and one builder for that as well.
 *
 * The page had a list of its own of what it handed over, name by name, and
 * whatever measures the sound handed over all of it. So what was added to a
 * campsite's file and not to that list was in every measurement and in no game.
 */
export function soundOf({ ambience, weather, scene }: EnvironmentManifest, campsiteSeed: string): CampsiteAmbienceSpec {
  return { ...ambience, wind: { ...ambience.wind, usualMs: weather.baseWind }, ground: scene.ground, campsiteSeed };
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
  return at && resident ? { at, resident } : undefined;
}

/** Which of them is there to be sat in, and what somebody says about it afterwards. */
function soakAt({ activities }: EnvironmentManifest): RitualWorldContent['soak'] {
  const { at, kept } = activities.find(({ id }) => id === 'hot-spring-soak') ?? {};
  return at && kept ? { at, kept } : undefined;
}

/** Which of them is a line with a sheet to go over it, and what is said about that. */
function mothSheetAt({ activities }: EnvironmentManifest): RitualWorldContent['mothSheet'] {
  const { at, kept } = activities.find(({ id }) => id === 'moth-sheet') ?? {};
  return at && kept ? { at, kept } : undefined;
}

/** Which of them has nothing but bare ground between it and the fire, and what is said about that. */
function shadowPlayAt({ activities }: EnvironmentManifest): RitualWorldContent['shadowPlay'] {
  const { at, kept } = activities.find(({ id }) => id === 'shadow-puppets') ?? {};
  return at && kept ? { at, kept } : undefined;
}

/** A book there is to sign, where it is kept, and what is said of having written in it. */
function registerAt({ activities }: EnvironmentManifest): RitualWorldContent['register'] {
  const { at, kept, book } = activities.find((activity) => activity.book !== undefined) ?? {};
  return at && kept && book ? { at, kept, ...book } : undefined;
}

/** Which of them has a wall round it with the wind going through, and what is said of having found the one gap. */
function listeningAt({ activities }: EnvironmentManifest): RitualWorldContent['listening'] {
  const { at, kept } = activities.find(({ id }) => id === 'wind-listening') ?? {};
  return at && kept ? { at, kept } : undefined;
}

/** Whether there is grass here to blow on, who comes to see what that was, and what is said of both. */
function whistleAt({ activities }: EnvironmentManifest): RitualWorldContent['whistle'] {
  const { kept, brings } = activities.find(({ id }) => id === WHISTLING) ?? {};
  return kept && brings ? { brings: brings.species, seen: brings.seen, kept } : undefined;
}

/** Whether there are rails here to walk, and what is said of having done it, and of either end of them. */
function railAt({ activities }: EnvironmentManifest): RitualWorldContent['rail'] {
  const { kept, ends } = activities.find(({ id }) => id === 'rail-walking') ?? {};
  return kept && ends ? { line: LINE, kept, ends } : undefined;
}

/** What is said of that landmark after each of the things that can be seen on it, if there are any. */
function sinceThen(since: EnvironmentManifest['says']['since'], landmarkId: string): Readonly<Record<string, string>> | undefined {
  const said = Object.entries(since ?? {}).flatMap(([secretId, things]) => (things[landmarkId] === undefined ? [] : [[secretId, things[landmarkId]] as const]));
  return said.length > 0 ? Object.fromEntries(said) : undefined;
}

export function worldContentFor(environment: EnvironmentManifest): RitualWorldContent {
  const { says } = environment;
  return {
    // The manifest's own types satisfy the simulation's, so most of the
    // catalogue is handed to the world systems with no adapter in between.
    wildlife: environment.wildlife,
    radio: { ...environment.radio, betweenStations: says.radio },
    radioStands: ON_THE_LOG,
    secrets: environment.secrets.map((secret) => ({ ...secret, telling: says.finds[secret.id] ?? '' })),
    // Several campsites have no water at all, and `scene.water` is omitted for
    // those — which every activity that needs water checks.
    ...(environment.scene.water ? { water: environment.scene.water } : {}),
    skyOpenness: environment.scene.skyOpenness,
    torch: { ultraviolet: environment.activities.some((activity) => activity.ultraviolet === true) },
    // Where the firewood at this campsite is.
    fuel: environment.fuel.sources.map((source) => ({ ...source, foundAs: says.wood[source.woodId] ?? '' })),
    // And the named things that make this campsite this one.
    landmarks: environment.scene.landmarks.map((landmark) => ({
      ...landmark,
      note: says.things[landmark.id] ?? '',
      ...pick('covered', says.covered?.[landmark.id]),
      ...pick('since', sinceThen(says.since, landmark.id)),
    })),
    trailBearing: Math.atan2(LAYOUT.trailStart[2], LAYOUT.trailStart[0]),
    occupied: campFurniture(),
    // What this site's SM-01 tends to be like. Recognition, never difficulty
    // (§3.3).
    machine: {
      quirkWeights: environment.machine.quirkWeights,
      stickerHint: environment.machine.stickerHint,
      flavourNote: says.machine,
      frost: environment.machine.frost,
    },
    // What this campsite is like, in its own words.
    place: {
      ground: says.place.ground,
      elevation: says.place.lie,
      temperature: says.place.cold,
      wind: says.place.wind,
      exposure: says.place.exposure,
      nightRangeC: environment.weatherCharacter.nightRangeC,
      insects: says.place.insects,
      reverb: says.place.echo,
      ...pick('tide', says.place.tide),
      distant: environment.ambience.distantEvents,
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
    activities: environment.activities.map(({ id, label, prominence, at }) => ({ id, label, prominence, ...pick('at', at), ...pick('tip', says.tips?.[id]) })),
  };
}

/** Spreads a key only when there is something to put in it. */
function pick<K extends string, V>(key: K, value: V | undefined): { [k in K]?: V } {
  return value === undefined ? {} : ({ [key]: value } as { [k in K]?: V });
}
