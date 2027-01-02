/**
 * What is around you (audit A5, spec §12): the way to each thing, and in words.
 *
 * The product narrates *change*: the guidance line, the heat reading, the
 * subtitles, and the machine's own live region all say what just happened. None
 * of that answers the question somebody who cannot see the screen actually has
 * on arriving, which is "what is here". A campsite you can only learn about by
 * bumping into things is not a place you can be in.
 *
 * So this is the survey: asked for, never volunteered, and composed from the
 * same world the renderer draws — the walkable world's own interactables, the
 * fire's own state, the animals the simulation says are present. Nothing here
 * is a second description that could drift from the first.
 *
 * Pure and DOM-free, so it can be read in a unit test rather than only heard.
 *
 * Two deliberate restraints:
 *
 *  - **It does not give bearings in degrees.** "Behind you and to the left" is
 *    what a person at a fire would say, and a number would be precision this
 *    world does not have.
 *  - **It does not list everything.** A survey that reads out twenty things is
 *    one nobody listens to twice. Things in reach come first, because they are
 *    what you can act on; then the fire, because it is why you are here; then
 *    what is close enough to walk to; then the night around it.
 */

import { isEmberBed } from './fire.js';
import { surveyPlace } from './place.js';
import type { PlacedLandmark } from './landmarks.js';
import { focused, nowAt, reachable, type PlayerState, type WalkableWorld } from './locomotion.js';
import { wrapAngle } from './math.js';
import { offLine, onLine } from './rail.js';
import { animalsPresent, type RitualState } from './ritual.js';

/** What is thrown at a wall is done from the fire, and the wall is not where anybody goes for it. */
const SHADOWS = 'shadow-puppets';

/** What each thing is called when it is being pointed out rather than used. */
const NAMES: Record<string, string> = {
  fire: 'the fire',
  woodpile: 'the woodpile',
  machine: 'the SM-01',
  marshmallows: 'the bag of marshmallows',
  plate: 'the plate',
  'log-seat': 'the log',
  'the-chair': 'a kitchen chair',
  radio: 'the radio',
  torch: 'the torch',
  stones: 'a scatter of flat stones',
  'water-edge': 'the water',
  rod: 'the fishing rod',
};

function nameOf(thing: { readonly id: string; readonly label?: string }): string {
  /*
   * The catalogue's own word for it wins.
   *
   * Landmarks and curios are named by the environment that wrote them, so
   * there is no fixed phrasing here to look up and the fallback would read
   * an identifier aloud. `NAMES` still covers the fixed furniture.
   */
  if (thing.label !== undefined && thing.label.length > 0) return midSentence(thing.label);
  return NAMES[thing.id] ?? thing.id.replace(/-/g, ' ');
}

/** Where something is, as a sentence. The tide pools are over there, and the bag of marshmallows is. */
function whereabouts(player: PlayerState, thing: { readonly id: string; readonly label?: string; readonly x: number; readonly z: number }): string {
  const name = nameOf(thing);
  const [what] = name.split(/ (?:of|on|in|under|where|that) /);
  const far = Math.hypot(thing.x - player.position.x, thing.z - player.position.z);
  return `${capitalise(name)} ${/[^s]s$/.test(what!) ? 'are' : 'is'} ${relativeBearing(player, thing.x, thing.z)}, ${paces(far)}.`;
}

/**
 * What the named places are called out loud.
 *
 * The presence model's ids are identifiers — `water-edge`, `fireside` — and
 * the first version of this read one straight into a sentence: "You are in
 * water-edge." A survey is prose or it is nothing, so an id with no phrasing
 * here is left out rather than mangled into English.
 */
const PLACES: Record<string, string> = {
  fireside: 'by the fire',
  'water-edge': "at the water's edge",
};

/** Eighths of a turn to the right of the way they are facing, 0 to 7. */
function eighthOf(player: PlayerState, x: number, z: number): number {
  const angle = wrapAngle(Math.atan2(z - player.position.z, x - player.position.x) - player.facing);
  return (Math.round(angle / (Math.PI / 4)) + 8) % 8;
}

/** Each of those, said. */
const EIGHTHS = [
  'straight ahead',
  'ahead and to your right',
  'to your right',
  'behind you and to the right',
  'behind you',
  'behind you and to the left',
  'to your left',
  'ahead and to your left',
] as const;

/**
 * Where something is, relative to where the player is facing.
 *
 * Eight compass points of the player's own body rather than of the world,
 * because "north" means nothing standing at a fire in the dark.
 */
export function relativeBearing(player: PlayerState, x: number, z: number): string {
  return EIGHTHS[eighthOf(player, x, z)]!;
}

/** Nearer the middle of the line than this is on it, and nearer an end of it than that is at the end. */
const BESIDE_THE_LINE_M = 1.7;
const AT_THE_END_M = 9;

/** Paces rather than metres, for the same reason bearings are not degrees. */
const stepsIn = (distance: number): number => Math.max(1, Math.round(distance / 0.75));
/** Nobody is on their way to something as near as this. */
const RIGHT_HERE_M = 1.2;
function paces(distance: number): string {
  const steps = stepsIn(distance);
  if (distance < RIGHT_HERE_M) return 'right here';
  return `about ${steps} ${steps === 1 ? 'pace' : 'paces'} away`;
}

/** Somewhere to go, and how to get there from where somebody is standing. */
export interface WayTo {
  readonly id: string;
  readonly name: string;
  /** Eighths of a turn to the right of the way they are facing, 0 to 7. */
  readonly eighth: number;
  /** Null for what nobody gets to on foot, or what will have moved by then. */
  readonly paces: number | null;
}

/** As many of a campsite's own places as anybody looks down a list of. */
const MOST_PLACES = 6;
/** Anything alive that is further off than this is somebody else's business. */
const NEAR_BY_M = 25;
/** How far along the shore something can be and still be where the water is. */
const AT_THE_WATER_M = 5;
/** And from this near to where something ought to be, in a fog, it is there or it is not. */
const COME_TO_IT_M = 6;

/**
 * The ways there are from here: to the fire, to what this campsite is for, and
 * then to everything else at it that has a name, the nearest first.
 *
 * This is what somebody wants who can see and asks what is around them. What
 * they got was the whole of the survey below, as a page: two hundred words over
 * a quarter of the picture, with the ground and the weather in it, to find out
 * which way the clothesline was.
 *
 * A place where there is something to do goes by that. "Hang the moth sheet" is
 * what is over there.
 */
export function waysFrom(ritual: RitualState, player: PlayerState, world: WalkableWorld): WayTo[] {
  type Spot = { readonly x: number; readonly z: number };
  const { position } = player;
  const farTo = (at: Spot): number => Math.hypot(at.x - position.x, at.z - position.z);
  const way = (id: string, name: string, at: Spot, onFoot = true): WayTo => ({
    id,
    name,
    eighth: eighthOf(player, at.x, at.z),
    paces: onFoot ? stepsIn(farTo(at)) : null,
  });
  // In a fog one of them is further on than it is. It is where it always was, for whoever asks the way to it, until they have come to either of the two.
  const whereIs = (place: PlacedLandmark): Spot => {
    const now = nowAt(world, place);
    return Math.min(farTo(now), farTo(place)) < COME_TO_IT_M ? now : place;
  };
  const { activities = [] } = ritual.options.world;
  const doneAt = (id: string): (typeof activities)[number] | undefined => activities.find(({ id: what, at }) => at === id && what !== SHADOWS);
  const places = ritual.landmarks.map((place) => way(place.id, doneAt(place.id)?.label ?? place.label, whereIs(place), !place.afar));
  const water = world.interactables.find(({ id }) => id === 'water-edge');
  // A beck is the water, and so is a tarn.
  if (water && !ritual.landmarks.some((place) => place.kind === 'water' && Math.hypot(place.x - water.x, place.z - water.z) < AT_THE_WATER_M)) {
    places.push(way(water.id, doneAt(water.id)?.label ?? 'The water', water));
  }
  const isWhatItIsFor = ({ id }: WayTo): number => Number(doneAt(id)?.prominence === 'signature');
  places.sort((a, b) => isWhatItIsFor(b) - isWhatItIsFor(a) || (a.paces ?? Infinity) - (b.paces ?? Infinity) || a.id.localeCompare(b.id));
  const ways = places.slice(0, MOST_PLACES);
  if (Math.hypot(position.x, position.z) >= RIGHT_HERE_M) ways.unshift(way('fire', 'The fire', { x: 0, z: 0 }));
  const [closest] = animalsPresent(ritual);
  if (closest && farTo(closest.position) < NEAR_BY_M) ways.push(way('something', 'Something moving', closest.position, false));
  return ways;
}

function fireLine(ritual: RitualState): string {
  const fire = ritual.fire;
  if (fire.flame < 0.02 && fire.emberMass < 0.05) return 'The fire is out. The pit is cold.';
  if (isEmberBed(fire)) {
    return fire.emberMass > 0.6
      ? 'The fire has burned down to a deep bed of coals, which is what you want.'
      : 'The fire has burned down to coals, and they are getting thin.';
  }
  if (fire.flame > 0.7) return 'The fire is burning hard, with flames well up.';
  return 'The fire is burning, but it has not settled into coals yet.';
}

export interface SurveyOptions {
  /** Named places the player is standing in, from the presence model. */
  places?: readonly string[];
  /** How far out to mention things that are not in reach, in metres. */
  radius?: number;
}

/**
 * The survey, as an ordered list of sentences.
 *
 * A list rather than one string so the caller can decide how to present it —
 * read aloud as a block, or shown a line at a time — without either of them
 * having to split prose back apart.
 */
export function surveySurroundings(
  ritual: RitualState,
  player: PlayerState,
  world: WalkableWorld,
  options: SurveyOptions = {},
): string[] {
  const lines: string[] = [];
  const radius = options.radius ?? 7;

  // 1. What is in reach, because it is what you can act on this second.
  const inReach = reachable(player, world).map((r) => r.interactable);
  const here = focused(player, world);
  if (here !== null) {
    lines.push(`You are standing at ${nameOf(here)}.`);
  } else if (inReach.length > 0) {
    lines.push(`Within reach: ${inReach.map((i) => nameOf(i)).join(', ')}.`);
  }

  // 2. The fire, because it is why anybody is here. From far enough out along a line of rails it is one orange dot.
  const { x, z } = player.position;
  const out = Math.hypot(x, z) > world.radius + radius;
  lines.push(out ? `The fire is ${relativeBearing(player, 0, 0)}, a long way off.` : fireLine(ritual));

  // 2b. And the rails, which go by it.
  if (ritual.rail) {
    const { line } = ritual.rail;
    const { along, aside } = onLine(line, x, z);
    const to = (far: number): string => {
      const at = offLine(line, far, 0);
      return relativeBearing(player, at.x, at.z);
    };
    // Whichever way they are more nearly looking, first.
    const on = Math.cos(player.facing - line.bearing) < 0 ? -1 : 1;
    const ways = [on, -on].filter((way) => line.halfM - along * way > AT_THE_END_M).map((way) => to(along + way * 60));
    if (Math.abs(aside) > BESIDE_THE_LINE_M) {
      if (Math.abs(aside) <= radius + 2) lines.push(`The rails go by ${to(along)}, ${paces(Math.abs(aside))}.`);
    } else if (ways.length === 2) lines.push(`The rails run on ${ways.join(', and ')}, for as far as there is anything.`);
    else lines.push(`The rails stop here. They go back ${ways[0]!}, for as far as there is anything.`);
  }

  // 3. What is close enough to walk to, nearest first, and never everything.
  const reachIds = new Set(inReach.map((i) => i.id));
  const near = world.interactables
    .filter((i) => !reachIds.has(i.id))
    .map((i) => ({
      i,
      d: Math.hypot(i.x - player.position.x, i.z - player.position.z),
    }))
    .filter((entry) => entry.d <= radius)
    .sort((a, b) => a.d - b.d)
    .slice(0, 5);
  for (const { i } of near) lines.push(whereabouts(player, i));

  // 3b. What this place is actually like — its own words, and only the ones
  //     that are true at this moment. A survey that recited the whole
  //     paragraph every time would be a brochure.
  for (const line of surveyPlace(ritual.options.world.place ?? {}, {
    elapsed: ritual.elapsed,
    deepNight: ritual.window === 'deep-night' || ritual.window === 'pre-dawn',
    temperatureC: ritual.weather.temperatureC,
    windSpeed: ritual.weather.windSpeed,
    precipitation: ritual.weather.precipitation,
    fireHarried: false,
  })) {
    lines.push(line);
  }

  /*
   * 3c. What this campsite is *for*, and the way to it.
   *
   * Every environment marks what is special to it `signature`, and until this
   * line existed the field decided nothing: a player found the tide pools, or
   * the slot that answers you back, or the box you can sit in, by walking into
   * it or not at all. That is a fine way to find a thing when you can see the
   * screen. The survey exists for the player who cannot, and "what is here"
   * without "and here is the thing this place was built around" is a list of
   * furniture. So is that without where it is.
   *
   * Last of the place lines rather than first: what is in reach is what you
   * can act on this second, and this is what you might plan the evening
   * around.
   */
  const signature = (ritual.options.world.activities ?? []).find(
    (activity) => activity.prominence === 'signature',
  );
  if (signature) {
    lines.push(`${capitalise(signature.label)}. That is the thing this campsite is for.`);
    if (signature.tip) lines.push(signature.tip);
    const place = ritual.landmarks.find(({ id }) => id === signature.at);
    if (place && signature.id !== SHADOWS) lines.push(whereabouts(player, place));
  }

  // 4. Where you are standing, if the world has a name for it.
  const spoken = (options.places ?? []).map((id) => PLACES[id]).filter((name): name is string => name !== undefined);
  if (spoken.length > 0) lines.push(`You are ${spoken.join(' and ')}.`);

  // 5. The night around it. Weather before wildlife: it is what you would
  //    notice first, and it is the thing that changes how everything else
  //    behaves.
  lines.push(weatherLine(ritual));

  // Already nearest-first, so the closest thing in the dark is the one worth
  // mentioning — and only one of them, because a list of animals is a list.
  const closest = animalsPresent(ritual)[0];
  if (closest !== undefined) {
    lines.push(
      closest.distanceM > 9
        ? 'Something is moving, a long way out.'
        : `Something is at the edge of the light, ${paces(closest.distanceM)}.`,
    );
  }

  return lines;
}

/** What is coming down and what is overhead: only what somebody would see who looked up now. */
function weatherLine({ weather: w, stargazing }: RitualState): string {
  const isSnow = w.kind === 'snow' || w.kind === 'snow-squall';
  if (w.precipitation > 0.45) return isSnow ? 'It is snowing hard.' : 'It is raining hard enough to hear it on the fire.';
  if (w.precipitation > 0.08) return isSnow ? 'There is a little snow coming down.' : 'It is spitting with rain.';
  if (w.fog > 0.6) return 'There is thick fog. Anything more than a few paces away has gone.';
  if (w.windSpeed > 6) return 'The wind is up, and the fire is leaning with it.';
  if (w.cloudCover > 0.7) return 'The sky is covered over. No stars tonight.';
  if (w.cloudCover < 0.25) return stargazing.sky.dark > 0.5 ? 'The sky is clear, and the stars are out.' : 'The sky is clear. It is too light for stars.';
  return w.windSpeed > 2.5 ? 'There is some cloud, and some wind.' : 'There is some cloud, and hardly any wind.';
}

/** What something is called, once a sentence has begun. What else is in capitals is painted on it that way. */
export function midSentence(name: string): string {
  return `${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

function capitalise(text: string): string {
  return text.length === 0 ? text : `${text[0]!.toUpperCase()}${text.slice(1)}`;
}
