/**
 * The heads-up layer.
 *
 * Deliberately sparse. There are no quest markers, no XP, no objectives list
 * (spec §5.3). What is here: a quiet line of guidance when a player would
 * otherwise be stuck, a non-numeric heat reading during roasting, subtitles,
 * and the two corner affordances (Passport, settings).
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RitualStage, RitualState, WayTo } from '@somemore/sim';
import { Sprite, type SpriteName } from './Sprite.js';
import { hudKey } from './hudKey.js';
import { fireSprite, reachSprite, roastSprite, timeSprite, weatherSprite } from './iconography.js';
import { hintAtSheet, nextAtSheet, sheetId, type Next } from '../scene/mothsheet.js';
import { hintAtShadows } from '../scene/shadowplay.js';
import { hintAtRegister, inPrint, readAloud, registerId } from '../scene/register.js';
import { hintAtWall, wallId } from '../scene/listening.js';
import { hasBlade, hintAtWhistle } from '../scene/whistle.js';
import { hintAtRail, isFarOut } from '../scene/rail.js';
import { CHAIR } from '../scene/line.js';
import { OTHER_SET } from '../scene/radios.js';
import type { Free } from '../scene/finds.js';
import { PixelNote, type KeepClear } from './PixelPanel.js';
import type { PanelBlock } from './pixel/index.js';
import { HINT_MS, READ_MS, STUCK_MS, between, isByHand, onTheKey, signsOf, whoSpeaks, type Speaker } from './voice.js';
import {
  canCallOut,
  canWorkRadio,
  canDrawOn,
  canPerform,
  canWhistle,
  whyNoShadows,
  isListening,
  isReading,
  isUp,
  pagesOpen,
  describeArmful,
  describeStrain,
  describeSeat,
  heatBand,
  midSentence,
  type HeatBand,
  type SoakState,
  type MothSheetState,
  isBanked,
  nextTwist,
  patchAt,
  sampleHeat,
  woodType,
  MAX_ARMFUL,
} from '@somemore/sim';
import {
  SR_ONLY,
  SURFACE,
  TOKENS,
  machineText,
  plate,
  isCramped,
  isLow,
  px as uiPx,
  roomFor,
  type,
} from './styles.js';

export interface HudProps {
  ritual: RitualState;
  /** What is within arm's reach right now, if anything. */
  reach: { id: string; readonly climbs?: true } | null;
  /** How the stone is being held, while there is one. */
  grip?: ThrowGrip;
  /** Whether the player is sitting down, so the log can offer the opposite. */
  seated?: boolean;
  /** Who has the roasting stick at a shared fire, when it is not you. */
  /** What the player is crouched over, so the prompt can offer to end it. */
  inspecting?: string | null;
  /** Kept to where there is nothing over that, while it is one of the small things there are to find. */
  freeRef?: React.MutableRefObject<Free | null>;
  stickHolder?: string | null;
  /** The acts that have no object to touch: posture, glasses, the beam, the survey. */
  onLieBack?: () => void;
  onBinoculars?: () => void;
  onTorchFocus?: () => void;
  onSurvey?: () => void;
  /** Winding in, held: the finger that is doing it, or a key, or null for letting go. */
  onWind?: (by: number | 'key' | null) => void;
  onStowRod?: () => void;
  /** Your hands and your voice, the same way, and where on the glass it was taken hold of. */
  onCall?: (by: number | 'key' | null, y?: number, x?: number) => void;
  /** On along a rail for as long as it is held, and `x` is where that began, because which way it is slid is their weight. */
  onWalkOn?: HudProps['onCall'];
  /** Back to the fire from however far off. */
  onWalkBack?: () => void;
  /** To tend the fire with by pressing, for whoever has asked for that. */
  tending?: { readonly onAddLog: () => void; readonly onRake: () => void; readonly onBank: () => void };
  /** A finger in a rock pool, or a hand in a box of hot water, held there the same way. */
  onDip?: (by: number | 'key' | null) => void;
  /** Both of them, up to a fire with bare rock behind them: the first press of it, and then whatever they are made into. */
  onHands?: (by: number | 'key' | null) => void;
  /** A finger over the gap in the wall that they have an ear to. */
  onOver?: (by: number | 'key' | null) => void;
  /** Back through the book they have open, or on. */
  onTurn?: (by: 1 | -1) => void;
  /** Where a book that is open is: at the top of the picture, so that what is said has to go under it, or with this much to the left of it for that. */
  book?: { readonly overhead: boolean; readonly clearPx: number };
  /** That box, for somebody near enough to do something to it, or in it. */
  tub?: SoakState | null;
  onPlug?: () => void;
  /** And the sheet at Pine Hollow, for somebody beside it. */
  sheet?: MothSheetState | null;
  onTorch?: () => void;
  onUse: () => void;
  exploring: boolean;
  /** Whether they have walked anywhere yet, and so know how. */
  onFoot: boolean;
  stage: RitualStage;
  subtitle: string | null;
  /** Pointer or keyboard, so the guidance line names the right controls. */
  controls: 'pointer' | 'keyboard';
  /** A report that must reach the player whether or not subtitles are on. */
  notice: string | null;
  /** Whether asking again would be told more than the notice says. */
  noticeMore: boolean;
  /** How far the roasting stick has been pulled back toward the plate, 0..1. */
  withdraw: number;
  /** What is around the player, when they have asked, for whoever is having it read to them. Null when they have not. */
  survey: readonly string[] | null;
  /** And the way to each thing, for whoever can see it. */
  ways: readonly WayTo[];
  textScale: number;
  highContrast: boolean;
  /** Pixels of bezel to stay inside of. See the note on the root element. */
  frameInset?: number;
  subtitlesEnabled: boolean;
  /** What there was to see, for anybody who is having it read to them. */
  seen?: string | null;
  /** The hints they have had, and to leave them up all the same. */
  told: readonly string[];
  keepHints?: boolean;
  /** They have had that one. */
  onTold: (hint: string) => void;
  /** Whether there are any words up. A campsite waits until there are none. */
  onSpeaking?: (speaking: boolean) => void;
  /** The eight sides of what is in their hand, to be tabbed to. It is App's, and App owns when there is one. */
  biteRing?: React.ReactNode;
  /**
   * The thumb pad, when there is a thumb. App owns whether this device has
   * one, and the HUD owns where everything at the bottom of the screen is
   * relative to everything else at the bottom of the screen: two things
   * anchored to one edge at two different offsets is how it kept landing on
   * itself.
   */
  stick?: React.ReactNode;
  /**
   * Something they have a hand on that is along the bottom of the picture: the
   * face of the radio. Everything else down there is above it, and all there is
   * to press is what leaves it there, and what takes it along.
   */
  dock?: React.ReactNode;
  /** The second of those. And once it is with them, a hand on it. */
  onRadio?: () => void;
  /** At a fire that is not only theirs, how many there are at it, and what that opens: who they are, what to say to them, and how to leave. */
  company?: { readonly text: string; readonly onOpen: () => void } | null;
  onOpenPassport: () => void;
  onOpenSettings: () => void;
  onFinishRoasting: () => void;
  onTakeSandwich: () => void;
  onLeaveSandwich: () => void;
  onPhoto: () => void;
  onOpenTerminal: () => void;
}

/**
 * What the fire is doing, in words, for the accessible name on its glyph.
 *
 * The picture is for eyes; a screen reader gets the sentence. Deliberately the
 * same four states the sprite has and no more precision than that — a number
 * here would be the §5.3 rule broken through the accessibility layer, which is
 * exactly the sort of back door that gets missed.
 */
export function describeFireState(fire: { flame: number; emberMass: number }): string {
  if (fire.flame > 0.35) return 'burning well';
  if (fire.flame > 0.08) return 'low';
  if (fire.emberMass > 0.02) return 'down to embers';
  return 'out';
}

/** A quiet, diegetic line. Never an objective, never a checklist. */
/** What a reachable thing offers, in plain words. */
const REACH_LABELS: Record<string, string> = {
  fire: 'Poke the coals',
  woodpile: 'Take a log',
  marshmallows: 'Take a marshmallow',
  machine: 'The SM-01',
  plate: 'The plate',
  'log-seat': 'Sit down',
  radio: 'The radio',
  torch: 'Take the torch',
  stones: 'Pick up a stone',
  'water-edge': 'The water',
  rod: 'Take the rod',
  shadows: 'Get up',
  register: 'Put it back in the tin',
  listening: 'Straighten up',
  rail: 'Step up on the rail',
};

/**
 * What a reachable thing offers *right now*.
 *
 * Contextual, because the world offers rather than menus: the log says "stand
 * up" once you are on it, the torch says "switch it off" once it is in your
 * hand, and the water says "throw it" once there is a stone in the other one.
 */
export function reachLabel(id: string, ritual?: RitualState, seated = false, inspecting: string | null = null, climbs = false): string {
  if (ritual) {
    /*
     * A pit with nothing in it is not a pit you poke.
     *
     * "Poke the coals" over a cold hearth is the interface promising something
     * the world cannot do — there are no coals, poking does nothing, and a
     * player who has just been told the fire went out is handed the verb for a
     * fire that did not. What a cold pit offers is the other end of the same
     * mechanic: lay something dry in it and put a light to it.
     */
    if (id === 'fire' && ritual.fire.flame <= 0.02 && ritual.fire.emberMass <= 0.03) {
      const tinder = ritual.fire.logs.some((log) => log.grade === 'tinder' && log.mass > 0);
      return tinder ? 'Put a light to it' : 'Lay a new fire';
    }
    /*
     * Somewhere there is wood.
     *
     * Named by the campsite, not by the table above: which places exist and
     * what is at them come out of the environment's own fuel profile, so the
     * prompt has to be built from the patch rather than looked up.
     */
    const patch = patchAt(ritual.gathering, id);
    if (patch) {
      if (patch.remaining <= 0) return 'Picked over';
      if (ritual.gathering.armful.length >= MAX_ARMFUL) return 'Arms full';
      return patch.grade === 'tinder'
        ? 'Gather tinder'
        : patch.grade === 'kindling'
          ? 'Gather kindling'
          : `Take ${patch.called ?? woodType(patch.woodId).label.toLowerCase()}`;
    }
    // A named thing at this campsite offers its own name, because that is
    // what a landmark is: the thing you would point at and call something.
    const landmark = ritual.landmarks.find((l) => l.id === id);
    if (landmark?.introduced && isTub(ritual, id)) return seated ? 'Get out' : 'Get in';
    if (landmark?.introduced && id === sheetId(ritual)) return AT_THE_SHEET[nextAtSheet(ritual, inspecting === id)].label;
    if (landmark?.introduced && id === registerId(ritual)) return 'Take out the book';
    if (landmark?.introduced && id === wallId(ritual)) return 'Put your ear to the wall';
    if (landmark) return landmark.introduced ? landmark.label : `Look at ${landmark.label.toLowerCase()}`;
    /*
     * The way out says where it goes, not that it is an exit: "Follow the
     * trail out" is a thing you do, where "Travel" or "Leave campsite" would
     * be a menu item wearing a sentence.
     */
    /*
     * One of the campsite's small things. The label is the secret's own
     * title, which the catalogue already wrote for a player to read, and the
     * verb says it is a posture you are holding rather than a button.
     */
    if (id.startsWith('look:')) {
      const curio = ritual.curios.find((c) => `look:${c.secretId}` === id);
      if (curio && climbs) return inspecting === curio.secretId ? 'Climb down' : `Climb up to ${midSentence(curio.label)}`;
      if (curio) return inspecting === curio.secretId ? 'Straighten up' : `Look closely at ${midSentence(curio.label)}`;
    }
    if (id.startsWith('pool:')) return inspecting === id ? 'Straighten up' : 'Get down to the pool';
    if (id === 'trailhead') return 'Follow the trail out';
    // With a finished s'more in hand, it is what the machine is for.
    if (id === 'machine' && ritual.stage === 'machine') return 'Put it in';
    // Hands full of wood means putting wood on, not poking the coals.
    if (id === 'fire' && ritual.gathering.armful.length > 0) return 'Lay it on';
    // And a pit under ash wants the ash off before it wants anything else.
    if (id === 'fire' && isBanked(ritual.fire)) return 'Rake the ash back';
    if (id === OTHER_SET) return ritual.otherSet?.on ? 'Switch the other radio off' : 'Switch the other radio on';
    if (id === 'log-seat' || id === CHAIR.id) return seated ? 'Stand up' : 'Sit down';
    if (id === 'rail') return isUp(ritual.rail) ? 'Step off' : REACH_LABELS['rail']!;
    if (id === 'torch') return ritual.torch.held ? (ritual.torch.on ? 'Switch it off' : 'Switch it on') : 'Take the torch';
    if (id === 'water-edge') return ritual.skipping.held ? 'Throw it' : 'Pick up a stone';
    if (id === 'stones') return ritual.skipping.held ? 'Try another' : 'Pick up a stone';
    if (id === 'rod') {
      switch (ritual.fishing.phase) {
        case 'stowed':
          return 'Take the rod';
        case 'nibble':
          return 'Strike';
        case 'landed':
          return 'Put it back';
        case 'playing':
          return 'Hold to wind it in';
        case 'casting':
          return 'The rod';
        default:
          return 'Cast';
      }
    }
  }
  return REACH_LABELS[id] ?? 'Use';
}

/** Whether this is something to sit in, which is offered once it has been looked at. */
const isTub = ({ soak, options }: RitualState, id: string): boolean => soak !== null && options.world.soak?.at === id;
const isIntroduced = ({ landmarks }: RitualState, id: string): boolean => landmarks.some((landmark) => landmark.id === id && landmark.introduced);
/** What each thing there is to do to the sheet is called, and what it looks like. */
const AT_THE_SHEET: Readonly<Record<Next, { readonly label: string; readonly icon: SpriteName }>> = {
  'hang it': { label: 'Hang the sheet', icon: 'verb-hang' },
  'stand the torch': { label: 'Stand the torch behind it', icon: 'verb-light-behind' },
  'look closer': { label: 'Look closely at it', icon: 'verb-look' },
  'step back': { label: 'Step back', icon: 'verb-stand' },
};
/** Whether what this offers is a look at something, and whether they are already down at it. */
const lookedAt = ({ landmarks }: RitualState, id: string): boolean => landmarks.some((landmark) => landmark.id === id);
const isDownAt = (id: string, inspecting: string | null = null): boolean => inspecting !== null && (id === inspecting || id === `look:${inspecting}`);

/**
 * How the stone is sitting in your hand, in words.
 *
 * Never a number and never a rating: these are descriptions of a grip, and a
 * grip that produces one skip is described exactly as plainly as one that
 * produces nine (spec §5.2, §5.3).
 */
export function describeGrip(power: number, tilt: number, spin: number): string {
  const wind = power < 0.3 ? 'loose' : power < 0.65 ? 'half back' : 'right back';
  const face = tilt < 0.18 ? 'edge-on' : tilt < 0.45 ? 'just open' : tilt < 0.72 ? 'well open' : 'flat';
  const wrist = spin < 0.2 ? 'no spin' : spin < 0.6 ? 'some spin' : 'hard spin';
  return `${wind}, ${face}, ${wrist}`;
}

/**
 * The one line of guidance, in the language of whatever the player is using.
 *
 * To somebody with keys it is always which one. "Take it out" and "Bite from
 * whichever side you like" said what to do and not how, and there was no key
 * for either: only a button that had to be tabbed to.
 *
 * Telling a keyboard player to "drag sideways" is not a small infelicity: the
 * non-gestural path is the whole of spec §12, and a path nobody is told about
 * is a path nobody takes.
 */
/**
 * The SM-01's line, which follows the machine rather than the stage.
 *
 * It used to be one sentence — "Load it, shut the door, and set the machine
 * running" — held for the whole twelve-step sequence, so the machine was still
 * asking to be loaded while it was three quarters of the way through freezing
 * something. That was found by printing what every stage actually said, which
 * no pixel comparison could see.
 *
 * The running stages say there is nothing to do, because there is not. A
 * machine that keeps issuing instructions while it works reads as a machine
 * that is waiting for you, and this one is the opposite: it is the part of the
 * ritual where you stand back and listen to it.
 */
function machineLine(machine: RitualState['machine'], keys: boolean): string {
  switch (machine.stage) {
    case 'idle':
      return keys ? '{L} put it in' : 'Put it in.';
    case 'loaded':
    case 'door-closing':
      return keys ? '{D} shut the door' : 'Shut the door.';
    case 'door-closed':
      return keys ? '{X} throw the latch' : 'Throw the latch.';
    case 'latched':
      if (!machine.confirmed) {
        return keys ? '{1 2 3} pick a program {Enter} confirm it' : 'Pick a program, then confirm it.';
      }
      return keys ? '{P} pull the lever' : 'Pull the lever.';
    case 'armed':
      return keys ? '{P} pull the lever' : 'Pull the lever.';
    case 'processing':
    case 'transforming':
    case 'freezing':
      /*
       * The run is 36, 50 or 66 seconds depending on the programme, and this
       * used to read "Nothing to do now but listen to it." That was true when
       * the machine was an anchored stage: the camera was parked in front of
       * the unit and there genuinely was nothing else to do. It is no longer
       * true, and it was the worst thing the line could say — a minute of
       * standing still, on instruction, in a campsite you are now free to walk
       * around.
       *
       * Naming the length matters as much as the permission. An unknown wait
       * is a much longer wait than a known one, and "about a minute" is a fact
       * rather than a countdown, which would be the objective this product
       * spends its whole voice avoiding.
       */
      return 'About a minute. Go for a walk.';
    case 'complete':
      return keys ? '{X} release the latch' : 'Release the latch.';
    case 'unlatched':
    case 'opening':
      return keys ? '{D} open the door' : 'Open the door.';
    case 'revealed':
      return keys ? TAKE_IT_OUT.keys : TAKE_IT_OUT.hand;
    case 'fault':
      return keys ? 'It has jammed. {X} release the latch' : 'It has jammed. Release the latch.';
    default:
      return keys ? '{L} put it in' : 'Put it in.';
  }
}

/**
 * A bed with heat in it, nothing burning, and nothing fine enough to catch.
 *
 * The state a player is in about ninety seconds into a return visit: they have
 * raked the ash off, they can see the coals, they have put a split log on it,
 * and nothing at all is happening. What is missing is tinder, and there is
 * none at camp — the woodpile is split logs. Saying so is the difference
 * between a walk out to the treeline and giving up on the campsite.
 */
function needsFineFuel(ritual: RitualState): boolean {
  if (ritual.fire.flame > 0.12) return false;
  if (ritual.fire.emberTemp < 150 || ritual.fire.emberMass < 0.03) return false;
  // A full roasting bed is not a fire in trouble, it is the fire you wanted: just above this is where `isEmberBed` starts.
  if (ritual.fire.emberMass >= 0.16) return false;
  const hasFine = ritual.fire.logs.some((log) => log.grade !== 'log' && log.mass > 0.005);
  const hasFineInHand = ritual.gathering.armful.some((piece) => piece.grade !== 'log');
  return !hasFine && !hasFineInHand;
}
/** On the keys, and by hand. */
const HOW_TO_WALK: { readonly keys: string; readonly hand: string } = { keys: '{WASD} walk {arrows} look', hand: '{tap} walk {drag} look' };
/** And with a finished one in front of them. A tap on it is not a hand closing on it. */
const TAKE_IT_OUT: typeof HOW_TO_WALK = { keys: '{Enter} take it out', hand: '{pull} it out' };
/** Further back than this with the stick, 0 to 1, is on the way to the plate. */
const PULLING = 0.12;
/** Eighths of a turn to the right of straight ahead, each as it is drawn. */
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'] as const;
/** What is around them, as a page: which way, what, and how far. What the number is of is said the once, on the first row that has one. */
export function waysPage(ways: readonly WayTo[]): readonly PanelBlock[] {
  const first = ways.find(({ paces }) => paces !== null);
  const far = (way: WayTo): string => (way.paces === null ? '' : `${String(way.paces)}${way === first ? (way.paces === 1 ? ' pace' : ' paces') : ''}`);
  return [{ kind: 'ways', id: 'ways', rows: ways.map((way) => ({ arrow: ARROWS[way.eighth]!, what: way.name, far: far(way) })) }];
}

/** Between what is in the corners, a line and the buttons, what there is of the page with nothing over it. */
function leftBetween(corners: Element, line: Element, buttons: Element): Free {
  const [all, said, acts] = [corners, line, buttons].map((one) => one.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect];
  // Upright what is said is over it and the buttons are under it, and on a wide one it is under it and they are beside it. See `styles.ts`.
  if (innerWidth <= innerHeight) return { left: all.left, right: all.right, top: said.bottom, bottom: acts.top };
  const [signs, pages] = [corners.firstElementChild?.lastElementChild, corners.lastElementChild].map((one) => one?.getBoundingClientRect());
  return { left: signs?.right ?? all.left, right: Math.min(acts.left, pages?.left ?? all.right), top: all.top, bottom: said.top };
}

/** What there is on the page that a list of what is around them is not to lie over. */
function keepClear(corners: Element, stick: Element, buttons: Element): KeepClear {
  const around = (all: Iterable<Element>): KeepClear['corners'] => {
    const boxes = [...all].map((one) => one.getBoundingClientRect()).filter(({ width }) => width > 2);
    if (boxes.length === 0) return [];
    const [least, most] = [(side: 'left' | 'top') => Math.min(...boxes.map((box) => box[side])), (side: 'right' | 'bottom') => Math.max(...boxes.map((box) => box[side]))];
    return [{ left: least('left'), top: least('top'), right: most('right'), bottom: most('bottom') }];
  };
  return {
    corners: [...corners.children].flatMap(({ children }) => around(children)),
    thumbs: [...around(stick.children), ...around(buttons.querySelectorAll('button'))],
  };
}

/** As long as a line of theirs ever is, for the room that takes. Nobody sees it. */
const LONGEST = 'words '.repeat(10).trimEnd();

export function guidanceFor(
  ritual: RitualState,
  stage: RitualStage,
  controls: 'pointer' | 'keyboard' = 'pointer',
  withdraw = 0,
  stickHolder: string | null = null,
  tub: SoakState | null = null,
  sheet: MothSheetState | null = null,
  onFoot = false,
  atTheRadio = false,
): string {
  const keys = controls === 'keyboard';
  const isWithThem = ritual.radio.stands === null;
  if (atTheRadio) {
    const walks = isWithThem && ritual.stargazing.posture !== 'reclined';
    if (keys) return `{left and right} turn the dial ${walks ? '{WASD} walk ' : ''}{E} ${isWithThem ? 'put it down' : 'leave it'}`;
    return walks ? '{drag} turn the dial {tap} walk' : '{drag} turn the dial';
  }
  switch (stage) {
    case 'arriving':
      // Not an instruction: the title card carries the one that can be
      // followed. "Walk toward the fire." sat above "TAP TO WALK IN" and
      // nothing moved when anybody tried to walk.
      return 'The fire is ahead.';
    case 'at-fire':
      /*
       * What is in hand changes what the controls do, and the line has to say
       * so. With a stone in hand a drag is the throw and the arrows wind it;
       * "drag to look" was still at the top of the screen through the whole
       * of it. So is anything they are right up at, and all of that is before
       * the fire, which is coals for most of an evening. While that was first,
       * nobody was told that the float had gone under once it had burned down.
       *
       * And that it has burned down is not said here at all. The world says it
       * as it happens, over what was then the same thing in fewer words.
       */
      if (ritual.skipping.held) {
        return keys ? '{up and down} wind {left and right} tilt {[ ]} spin {T} throw' : '{pull back} wind {sideways} spin {let go} throw';
      }
      if (ritual.fishing.phase === 'nibble') return keys ? '{R} strike, now' : 'Strike, now.';
      if (ritual.fishing.phase === 'soaking') return 'Watch the float.';
      if (ritual.fishing.phase === 'playing') {
        return keys ? '{hold R} wind it in {let go} when the line sings' : '{hold} wind it in {let go} when the line sings';
      }
      if (ritual.fishing.phase === 'landed') return '';
      // Down at something small they are looking, and on a ladder they are climbing.
      if (isAtSomething(ritual)) return '';
      // Down beside a pool, until they have had a finger in it. And then nothing: they are looking.
      if ((ritual.tidepools?.over ?? null) !== null) {
        if (ritual.tidepoolEvents.some(({ kind }) => kind === 'dipped')) return '';
        return keys ? '{hold H} put a finger in {arrows} move it' : 'Touch the water.';
      }
      // The same, for the box: until they have done the thing it says.
      if (tub?.within) {
        // Since they got in: from beside it, it is another thing to find out.
        const since = ritual.soakEvents.slice(ritual.soakEvents.map(({ kind }) => kind).lastIndexOf('got in'));
        if (ritual.stargazing.posture === 'reclined' || since.some(({ kind }) => kind === 'swept')) return '';
        return keys ? '{C} lie back {hold H} a hand through it {P} plug' : 'Lie back, or move a hand through it.';
      }
      if (tub && ritual.landmarks.some(({ id, introduced }) => introduced && isTub(ritual, id))) {
        if (ritual.soakEvents.some(({ kind }) => kind === 'felt' || kind === 'got in')) return '';
        return keys ? '{hold H} feel how hot it is {P} plug' : 'Touch the water to see how hot it is.';
      }
      // At the sheet, what that is waiting for. And up close, until they have had a finger to something.
      if (sheet && ritual.landmarks.some(({ id, introduced }) => introduced && id === sheetId(ritual))) {
        const wants = hintAtSheet(ritual);
        if (wants !== null) return wants;
        if (sheet.close) {
          if (ritual.mothSheetEvents.some(({ kind }) => kind === 'touched')) return '';
          return keys ? '{hold H} put a finger to one {arrows} move it' : 'Hold a finger to one of them.';
        }
      }
      // Up on a rail there is nothing else.
      const rail = hintAtRail(ritual, keys);
      if (rail !== null) return rail;
      // Until they have done it once tonight. It is not a thing anybody forgets.
      const hasSung = ritual.callingEvents.some(({ kind }) => kind === 'sung');
      if (!hasSung && ritual.calling.heldS !== null) return keys ? '{up} break it upward' : '{slide up} break it upward';
      const grass = hintAtWhistle(ritual, keys);
      if (grass !== null && hasBlade(ritual)) return grass;
      const shadows = hintAtShadows(ritual, keys, onFoot);
      if (shadows !== null && ritual.shadowPlay?.being) return shadows;
      const book = hintAtRegister(ritual, keys) ?? hintAtWall(ritual, keys);
      if (book !== null) return book;
      if (ritual.stargazing.binoculars) return 'Hold something in view.';
      if (ritual.stargazing.posture === 'reclined') return keys ? '{V} binoculars {C} sit up' : 'Hold something in view.';
      /*
       * A pit you left banked reads as a dead one, and it is not.
       *
       * This is the single line that stands between "there is heat under
       * there, go and find it" and a player concluding the fire is out and the
       * campsite is broken. It says what is true and what to do about it, and
       * then gets out of the way — the next line, once the ash is off, is the
       * one that explains why the split log they are about to try will not
       * take.
       */
      if (isBanked(ritual.fire)) {
        return keys ? 'There is heat under the ash. {E} rake it off' : 'There is heat under the ash. Sweep it off.';
      }
      if (needsFineFuel(ritual)) {
        return 'The coals want something finer than a log.';
      }
      if (!hasSung && canCallOut(ritual)) return keys ? '{H} clap {hold H} call' : '{tap} clap {hold} call';
      if (grass !== null) return grass;
      if (shadows !== null) return shadows;
      // With a finger it follows them about, and there is a button for the rest.
      if (ritual.torch.held && keys) return '{G} twist the head {F} put it out';
      if (isWithThem && keys) return '{N} a hand on the radio';
      if (stickHolder) return `${stickHolder} has the stick.`;
      return keys ? HOW_TO_WALK.keys : HOW_TO_WALK.hand;
    case 'roasting':
      if (ritual.marshmallow.burning && !ritual.marshmallow.fallen) {
        return keys ? '{B} blow it out, or let it burn' : 'Shake it out, or let it burn.';
      }
      if (withdraw > PULLING) {
        // Said while it happens. A pull that completes silently is
        // indistinguishable from a slip.
        return 'Keep pulling.';
      }
      // A bare stick, and nothing to say how to go on from there.
      if (ritual.marshmallow.fallen) return keys ? 'It fell in. {down} take another' : 'It fell in. {pull right back} take another';
      // And how it comes off, once it is worth taking off.
      if (isDone(ritual)) return keys ? '{down} take it off' : '{pull right back} take it off';
      return keys ? '{up and down} in and out {left and right} turn it' : '{drag} in and out {sideways} turn it';
    case 'assembling': {
      const next = ritual.assembly.heldKind;
      if (next) {
        return keys ? '{arrows} shift it {[ ]} turn it {Enter} set it down' : 'Set it down where you want it.';
      }
      return keys ? '{Enter} pick up the next piece' : 'Pick up the next piece.';
    }
    case 'machine':
      return machineLine(ritual.machine, keys);
    case 'reveal':
      // Its door shuts on a finished one as well, and then it wants opening again.
      if (!canPerform(ritual.machine, 'take-sandwich')) return machineLine(ritual.machine, keys);
      return keys ? TAKE_IT_OUT.keys : TAKE_IT_OUT.hand;
    case 'eating':
      if (ritual.bite.bites > 0) return '';
      return keys ? '{Enter} take a bite' : '{tap} take a bite';
    case 'after':
      if (isAtSomething(ritual)) return '';
      if (hasBlade(ritual)) return hintAtWhistle(ritual, keys) ?? '';
      return hintAtRail(ritual, keys) ?? (ritual.shadowPlay?.being && hintAtShadows(ritual, keys, onFoot)) ?? hintAtRegister(ritual, keys) ?? hintAtWall(ritual, keys) ?? untilTheNext(ritual, stickHolder);
    default:
      return '';
  }
}

/** Whether what they are doing with both hands is looking at something, or getting up to it or down from it. */
const isAtSomething = ({ looking, presence }: RitualState): boolean => looking !== null || presence.onLadder;

/** As brown all over as anybody would want one who has not said otherwise. */
const DONE_BROWN = 0.35;
function isDone({ marshmallow: { patches } }: RitualState): boolean {
  return patches.reduce((sum, { brown }) => sum + brown, 0) > DONE_BROWN * patches.length;
}

/**
 * How long a hint is wanted for.
 *
 * `now`, for the two seconds there are to do it in, and every time. `next` is
 * the step the evening is waiting for: said the first time, and after that only
 * to somebody who has stopped at it. And `once` is everything else.
 */
export function hintKind(ritual: RitualState, stage: RitualStage, withdraw = 0): 'now' | 'next' | 'once' {
  switch (stage) {
    case 'at-fire':
      return ritual.fishing.phase === 'nibble' && !ritual.skipping.held ? 'now' : 'once';
    case 'roasting':
      if (withdraw > PULLING) return 'now';
      if (ritual.marshmallow.fallen) return 'next';
      return ritual.marshmallow.burning ? 'now' : isDone(ritual) ? 'next' : 'once';
    case 'machine':
      return ['processing', 'transforming', 'freezing'].includes(ritual.machine.stage) ? 'once' : 'next';
    case 'assembling':
    case 'reveal':
    case 'eating':
      return 'next';
    default:
      return 'once';
  }
}

/** With one of theirs behind them. There is another to be had until it is light, or somebody else is making one. */
function untilTheNext({ nightOver, making, whose }: RitualState, stickHolder: string | null): string {
  if (stickHolder) return `${stickHolder} has the stick.`;
  return nightOver || (making !== null && whose === 'theirs') ? 'Sit a while.' : 'Sit a while, or make another.';
}

/**
 * A quiet line for whatever the player has picked up.
 *
 * Only ever shown while something is actually in hand, and it says what the
 * thing does rather than what to achieve with it. There is no objective here
 * and there is nothing to complete.
 */
function activityLine(ritual: RitualState, grip: ThrowGrip | undefined): string | null {
  if (ritual.skipping.phase === 'flying') return null;
  if (ritual.skipping.held && grip) return describeGrip(grip.power, grip.tilt, grip.spin);
  if (ritual.fishing.phase === 'nibble') return 'The float goes under.';
  if (ritual.fishing.phase === 'playing') return describeStrain(ritual.fishing);
  if (ritual.fishing.phase === 'soaking') return 'The line is out.';
  if (ritual.stargazing.binoculars) return 'Hold something in view and it will resolve.';
  if (ritual.stargazing.posture === 'reclined') return 'The sky, for tonight.';
  /*
   * What is in your arms.
   *
   * A player who walked to the far side of the clearing for kindling has to be
   * able to tell, when they get back, what they came back with — and there is
   * nowhere in a first-person view to look down at your own hands. Counted by
   * grade rather than listed, which is how an armful of wood presents itself.
   */
  if (ritual.gathering.armful.length > 0) return describeArmful(ritual.gathering);
  // Sitting is the quietest thing here and it still gets a line, because §12
  // says nothing may be delivered through one channel — and what sitting does
  // is otherwise entirely invisible.
  const seated = describeSeat(ritual.seat);
  if (seated) return seated.replace(/^\[|\]$/g, '');
  return null;
}

/**
 * Whether how it is going is worth a line, to somebody who knows how it is done.
 *
 * The wind-up, because the edge a stone is held on is a hair's breadth from
 * wrong, and the line, because a rod says less than an arm would. The stars are
 * just there, and so is the wood in their arms: up in the corner, a picture to
 * a piece.
 */
function isUnderWay({ skipping, fishing }: RitualState, grip: ThrowGrip | undefined): boolean {
  if (skipping.held) return (grip?.power ?? 0) > 0.05;
  return fishing.phase === 'playing';
}

/** The three numbers the throwing gesture writes. Read-only here. */
export interface ThrowGrip {
  power: number;
  tilt: number;
  spin: number;
}

/**
 * The reach plate's border: `cream2` from the sprite ramp, `#a89272`.
 *
 * HSV saturation 0.32 against the flame's measured 0.66-0.82, and a hue a
 * few degrees yellower than the fire's, so it frames without competing.
 */
const REACH_BORDER = '#a89272';

/** `cream3`, `#ddc9a3`: lighter than the border, so the brackets read by value. */
const REACH_NOTCH = '#ddc9a3';

/**
 * Four corner brackets: the cursor every handheld of the period drew.
 *
 * Three pixels thick and ten long, sitting on the border rather than
 * inside it, so they read as a mark placed around the target rather than as
 * part of the plate. Decorative — the button's label carries the meaning.
 */
function ReachNotches(): React.ReactElement {
  const arm = 10;
  const bar = 3;
  const at = -2 - bar + 1;
  const corner = (vertical: 'top' | 'bottom', horizontal: 'left' | 'right'): React.CSSProperties => ({
    position: 'absolute',
    [vertical]: at,
    [horizontal]: at,
    width: arm,
    height: arm,
    [`border${vertical === 'top' ? 'Top' : 'Bottom'}`]: `${bar}px solid ${REACH_NOTCH}`,
    [`border${horizontal === 'left' ? 'Left' : 'Right'}`]: `${bar}px solid ${REACH_NOTCH}`,
    pointerEvents: 'none',
  });
  return (
    <span aria-hidden="true">
      <span style={corner('top', 'left')} />
      <span style={corner('top', 'right')} />
      <span style={corner('bottom', 'left')} />
      <span style={corner('bottom', 'right')} />
    </span>
  );
}

/** Non-numeric: heat must be legible without relying on colour alone (spec §12). */
function heatAtTheStick(ritual: RitualState): HeatBand {
  const sample = sampleHeat(ritual.fire, ritual.marshmallow.position);
  const heat = heatBand(sample.radiant + sample.convective);
  // In the hottest place there is, it is still only scorching until it
  // catches. The card said BURNING over one that had just gone golden.
  return heat === 'burning' ? 'scorching' : heat;
}

/** Whether somebody is where a fire can be tended from: over it with the stick, or up and about beside it. */
function canTend(ritual: RitualState, exploring: boolean): boolean {
  if (ritual.stage === 'roasting') return true;
  return exploring && ritual.stargazing.posture !== 'reclined' && ritual.presence.places.includes('fireside');
}

/**
 * Everything on this screen that changes without anybody doing anything.
 *
 * React draws again when the store says something has happened, and none of
 * these tell it: the stick moves in the hand, a float goes under, a body
 * finishes sitting down. The heat card kept whatever word it had when the
 * roast began. So the simulation loop asks for this each step, and has the
 * screen drawn again when the answer is a different one.
 */
export function changesByItself(ritual: RitualState, seated: boolean, grip: ThrowGrip): string {
  const heat = ritual.stage === 'roasting' ? `${heatAtTheStick(ritual)}/${ritual.marshmallow.burning}/${ritual.marshmallow.fallen}/${isDone(ritual)}` : '';
  const calling = ritual.calling.heldS !== null ? 'calling' : canCallOut(ritual);
  const pools = `${ritual.tidepools?.over ?? ''}${ritual.tidepools?.finger ? 'in' : ''}`;
  const { soak, mothSheet, shadowPlay } = ritual;
  const box = soak ? `${soak.plugged}${soak.within}${soak.hand ? 'in' : ''}` : '';
  const sheet = mothSheet ? `${mothSheet.up}${mothSheet.close}${mothSheet.finger ? 'on' : ''}${hintAtSheet(ritual)}` : '';
  const shadows = shadowPlay ? `${shadowPlay.being ?? whyNoShadows(ritual)}${shadowPlay.heldS !== null}${shadowPlay.made.length}` : '';
  const { register } = ritual;
  const book = register ? `${pagesOpen(register).join()}${register.pencil !== null}${register.marked > 0}` : '';
  const wall = `${ritual.listening?.finger ? 'over' : ''}${hintAtWall(ritual, false)}`;
  const grass = ritual.whistle ? `${canWhistle(ritual)}${hasBlade(ritual)}${ritual.whistle.held}${hintAtWhistle(ritual, false)}` : '';
  const { rail } = ritual;
  const line = rail ? `${isUp(rail)}${rail.wants.on > 0}${isFarOut(ritual)}` : '';
  // How far along the one being made is. At a shared fire that is somebody else's doing, or what we did a moment ago.
  const { making, whose, assembly, machine, looking, presence } = ritual;
  const one = `${making}${whose}${assembly.heldKind}${assembly.components.length}${machine.stage}/${looking ?? ''}${presence.onLadder}${presence.places.includes('fireside')}`;
  // And one on the ground, which somebody else put there.
  const leftOut = ritual.offering ? `${ritual.offering.x},${ritual.offering.z}` : '';
  return `${one}/${leftOut}/${heat}/${seated}/${ritual.stargazing.posture}/${ritual.fishing.phase}/${calling}/${pools}/${box}/${sheet}/${shadows}/${book}/${wall}/${grass}/${line}/${activityLine(ritual, grip) ?? ''}`;
}

/** A hint, with every key in it drawn as one. */
function Signs({ hint }: { hint: string }): React.ReactElement {
  return (
    <>
      {signsOf(hint).map(({ press, does }, i, all) => (
        <span key={`${press ?? ''}${does}`} className="sm-sign">
          {i > 0 && <span style={SR_ONLY}>{between(all[i - 1]!)}</span>}
          {press !== null && (
            <>
              <kbd className={isByHand(press) ? 'sm-hand' : 'sm-key'} aria-hidden={onTheKey(press) !== press}>
                {onTheKey(press)}
              </kbd>
              {onTheKey(press) !== press && <span style={SR_ONLY}>{press}</span>}{' '}
            </>
          )}
          {does}
        </span>
      ))}
    </>
  );
}

const CARRIED: Readonly<Record<string, SpriteName>> = { log: 'obj-log', kindling: 'obj-kindling', tinder: 'obj-tinder' };

export function Hud(props: HudProps): React.ReactElement {
  const { ritual, stage, textScale, highContrast } = props;
  /** Whether the press that is on the reach button began as winding in. */
  const wound = useRef(false);
  // Whole pixels. A HUD drawn over a nearest-neighbour buffer cannot afford
  // half-pixel padding any more than it can afford half-pixel type; see `px`
  // in styles.ts for what the fractions were doing to the letterforms.
  const scale = (n: number) => uiPx(n, roomFor(textScale));

  const heat = stage === 'roasting' ? heatAtTheStick(ritual) : 'cold';
  const atTheRadio = Boolean(props.dock);

  /*
   * What is offered, filtered by the stage.
   *
   * The world reports whatever is within reach, and during assembly and the
   * machine run that was a live button for the wrong thing: "Take a
   * marshmallow" while setting a cracker down, "Poke the coals" while walking
   * to the SM-01 under "Put it in.", and "The SM-01" for the whole of a run
   * that takes nothing from you. Nothing is offered while assembling; at the
   * machine, only the machine, and only while its tray is still waiting.
   */
  const reach = (() => {
    const offered = props.reach;
    if (atTheRadio) return { id: 'radio' };
    if (offered === null) return null;
    if (stage === 'assembling') return null;
    if (stage === 'machine') return offered.id === 'machine' && ritual.machine.stage === 'idle' ? offered : null;
    return offered;
  })();

  /*
   * Kneeling at the pit, the bottom of the frame *is* the fire.
   *
   * The notice and the reach prompt both lived in the lower middle, which is
   * fine from standing height and lands across the flame base and the log
   * ends from a crouch — over the wood being arranged, in the one view built
   * for arranging it. When the pit itself is what is in reach, both move up
   * into the top band, under the guidance line, where the sky is.
   */

  /*
   * Acts with nothing to touch.
   *
   * Lying back, the binoculars, the beam's width and asking what is around
   * you were on four keys and on nothing else, so a phone player could never
   * do any of them. Offered here, in the same band as the reach prompt, only
   * while they apply: "Lie back" once you are sitting, the binoculars once
   * you are lying back, the beam only while the torch is in hand.
   */
  /** Whether they are down at something that wants most of the picture to itself. */
  const closeUp = isReading(ritual) || ritual.looking !== null;
  const acts: {
    label: string;
    /** The word or two of that to write on it, where there is anything written on them: all of it, and they are as wide as the page. */
    word?: string;
    icon: SpriteName;
    onClick?: (() => void) | undefined;
    onHold?: HudProps['onCall'];
    held?: boolean;
    testId: string;
  }[] = [];
  const isWithThem = ritual.radio.stands === null;
  if (atTheRadio) {
    // Nothing else, until they have let go of it. What it shows is that it comes with them, and the big one that it stays here.
    const [label, word] = isWithThem ? ['Walk on with the radio', 'walk on'] : ['Take the radio along', 'along'];
    acts.push({ label, word, icon: 'verb-radio-along', onClick: props.onRadio, testId: 'act-radio' });
  } else if (props.exploring && isReading(ritual)) {
    // Both of them at either end of it as well: one that goes when it is pressed leaves something else under the finger.
    acts.push({ label: 'The page before', word: 'before', icon: 'verb-page-back', onClick: () => props.onTurn?.(-1), testId: 'act-page-back' });
    acts.push({ label: 'The page after', word: 'after', icon: 'verb-page-on', onClick: () => props.onTurn?.(1), testId: 'act-page-on' });
  } else if (props.exploring) {
    const reclined = ritual.stargazing.posture === 'reclined';
    if (props.seated && !reclined) acts.push({ label: 'Lie back', icon: 'verb-sit', onClick: props.onLieBack, testId: 'act-lie-back' });
    if (reclined) {
      acts.push({
        label: ritual.stargazing.binoculars ? 'Lower the binoculars' : 'Raise the binoculars',
        word: 'binoculars',
        icon: 'obj-binoculars',
        onClick: props.onBinoculars,
        testId: 'act-binoculars',
      });
      acts.push({ label: 'Sit up', icon: 'verb-stand', onClick: props.onLieBack, testId: 'act-sit-up' });
    }
    if (ritual.torch.held && ritual.torch.on) {
      const next = nextTwist(ritual.torch);
      acts.push({
        label: { wide: 'Widen the beam', narrow: 'Narrow the beam', ultraviolet: 'Twist it further' }[next],
        word: { wide: 'widen', narrow: 'narrow', ultraviolet: 'twist it' }[next],
        icon: 'obj-torch',
        onClick: props.onTorchFocus,
        testId: 'act-torch-focus',
      });
    }
  }
  if (props.exploring && !closeUp && !atTheRadio) {
    if (ritual.fishing.phase === 'ready' || ritual.fishing.phase === 'soaking') {
      acts.push({ label: 'Put the rod back', word: 'rod back', icon: 'verb-rod-back', onClick: props.onStowRod, testId: 'act-stow-rod' });
    }
    const calling = ritual.calling.heldS !== null;
    if ((ritual.tidepools?.over ?? null) !== null) {
      acts.push({ label: 'Put a finger in', word: 'a finger in', icon: 'verb-dip', onHold: props.onDip, held: ritual.tidepools!.finger !== null, testId: 'act-dip' });
    }
    if (props.tub) {
      const { within, hand, plugged } = props.tub;
      acts.push({ label: within ? 'Move a hand through it' : 'Feel how hot it is', word: within ? 'a hand' : 'how hot', icon: 'verb-dip', onHold: props.onDip, held: hand !== null, testId: 'act-dip' });
      acts.push({ label: plugged ? 'Pull the plug' : 'Put the plug back', word: 'plug', icon: plugged ? 'verb-unplug' : 'verb-plug', onClick: props.onPlug, testId: 'act-plug' });
    }
    if (props.sheet?.close) {
      acts.push({ label: 'Put a finger to it', word: 'a finger', icon: 'verb-touch', onHold: props.onDip, held: props.sheet.finger !== null, testId: 'act-dip' });
    }
    if (props.sheet && ritual.torch.stood) acts.push({ label: 'Take the torch back', word: 'torch', icon: 'obj-torch', onClick: props.onTorch, testId: 'act-torch-back' });
    const { shadowPlay } = ritual;
    if (shadowPlay?.being) {
      acts.push({ label: 'Another one. Hold it, and it moves', word: 'another', icon: 'verb-shadow', onHold: props.onHands, held: shadowPlay.heldS !== null, testId: 'act-shadow' });
    } else if (whyNoShadows(ritual) === null) {
      // Not until the finger is off it: "Get up" comes up under there, and a tap is a press on whatever is under it when it ends.
      acts.push({ label: 'Put a hand up to the fire', word: 'a hand up', icon: 'verb-shadow', onClick: () => props.onHands?.('key'), testId: 'act-shadow' });
    }
    if (isListening(ritual)) {
      acts.push({ label: 'Put a finger over the gap', word: 'a finger', icon: 'verb-cover', onHold: props.onOver, held: ritual.listening!.finger, testId: 'act-finger' });
    }
    if (calling || canCallOut(ritual)) acts.push({ label: 'Call out', icon: 'verb-call', onHold: props.onCall, held: calling, testId: 'act-call' });
    if (canWhistle(ritual)) {
      const picked = hasBlade(ritual);
      acts.push({ label: picked ? 'Blow on it' : 'Pick a blade of grass', word: picked ? 'Blow on it' : 'grass', icon: 'verb-whistle', onHold: props.onCall, held: ritual.whistle!.held, testId: 'act-whistle' });
    }
    if (isUp(ritual.rail)) acts.push({ label: 'Walk on', icon: 'verb-rail-on', onHold: props.onWalkOn, held: ritual.rail!.wants.on > 0, testId: 'act-rail' });
    else if (isFarOut(ritual)) acts.push({ label: 'Walk back to the fire', word: 'to the fire', icon: 'verb-walk-back', onClick: props.onWalkBack, testId: 'act-walk-back' });
  }
  if (props.exploring && !atTheRadio && isWithThem && canWorkRadio(ritual)) acts.push({ label: 'The radio', icon: 'obj-radio', onClick: props.onRadio, testId: 'act-radio' });
  // And not while they have their nose to one of the things that are.
  if (props.exploring && (!closeUp || props.survey !== null) && !atTheRadio) {
    acts.push({
      ...(props.survey === null ? { label: 'What is around me?', word: 'around me' } : { label: 'Enough' }),
      icon: 'verb-look',
      onClick: props.onSurvey,
      testId: 'act-survey',
    });
  }
  /*
   * The three things to do to a fire, for somebody who cannot drag one way and
   * not another, or for whom a walk to the woodpile for every log is a wall and
   * not a rhythm. All of them for as long as they are at it: to whoever needs
   * these a button that comes and goes is worse than one that is always there.
   *
   * And nobody else is offered them. Which log to lay on is the one thing there
   * is to decide at a campsite, and a button for it decides it for them.
   *
   * They were three plates of words in a column of their own half-way up the
   * left of the picture, over whatever else was there: in large letters on a
   * telephone that was the pad, the list, the camera, and what was being said.
   */
  if (props.tending && canTend(ritual, props.exploring) && !closeUp && !atTheRadio) {
    acts.push({ label: 'Add wood', word: 'wood', icon: 'verb-add-log', onClick: props.tending.onAddLog, testId: 'act-add-log' });
    acts.push({ label: 'Rake the coals', word: 'rake', icon: 'verb-rake', onClick: props.tending.onRake, testId: 'act-rake' });
    acts.push({ label: 'Bank the coals', word: 'bank', icon: 'verb-bank', onClick: props.tending.onBank, testId: 'act-bank' });
  }
  /** All there is of the page for what there is to press, and what is said across the top. Not for what they have bent down to on a wide one: there it is under that, and out of the way. */
  const isTight = isCramped(textScale, highContrast) && (ritual.looking === null || innerHeight > innerWidth);
  const actsRow =
    acts.length > 0 ? (
      <div className="sm-hud-row" style={{ gap: scale(8), pointerEvents: 'auto' }}>
        {acts.map((act) => (
          <CornerButton
            key={act.testId}
            testId={act.testId}
            label={act.label}
            {...(act.word ? { word: act.word } : {})}
            icon={act.icon}
            onClick={act.onClick ?? (() => {})}
            {...(act.onHold ? { onHold: act.onHold, held: act.held ?? false } : {})}
            textScale={textScale}
            highContrast={highContrast}
          />
        ))}
      </div>
    ) : null;

  /*
   * What is in reach, as the thing itself.
   *
   * The largest text on screen used to be this — a whole phrase, "Look closely
   * at the tin in the creek", in a box under the thumb. It is a picture of the
   * thing now, on the biggest plate in the frame, with the phrase carried on
   * `aria-label` so the screen reader and the keyboard hint are unchanged.
   *
   * A picture of the *noun* rather than of the verb: an icon of a log is
   * unambiguous, where an icon of "take" needs a caption to say what is being
   * taken. The one exception is the fire, whose verb is the interesting part.
   *
   * It used to be ringed in amber, on the argument that the ring is what the
   * world wants you to look at. Measured, it was worse than that: the most
   * saturated orange on the screen, hotter than the flame it sat beside, on
   * the plate that also carried the brightest pixel in the frame. An art
   * director asked for exactly the fix — "make the selected state read as a
   * value or a notch rather than a saturation spike" — and that is what it is
   * now: a quiet border in the sprite ramp's own muted cream, and four corner
   * brackets that say "this" the way a handheld's cursor always did, by being
   * lighter than what they frame rather than by being orange. Orange belongs
   * to the fire.
   *
   * High contrast keeps the amber. That mode is for a player who needs the
   * target to shout, and it should.
   */
  // The one button that is held: a fish is wound in, and not by tapping at it.
  const winds = reach?.id === 'rod' && ritual.fishing.phase === 'playing';
  const reachWords = reach === null ? '' : atTheRadio ? (isWithThem ? 'Put the radio down' : 'Leave the radio') : reachLabel(reach.id, ritual, props.seated ?? false, props.inspecting ?? null, reach.climbs);
  const reachButton =
    props.exploring && reach !== null ? (
      <button
        className="sm-focus"
        data-testid="reach"
        data-by-hand
        onPointerDown={(event) => {
          wound.current = winds;
          if (winds) props.onWind?.(event.pointerId);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          if (!event.repeat) wound.current = winds;
          if (winds) props.onWind?.('key');
        }}
        // Letting go is not a press. It would put the fish back unseen.
        onClick={() => {
          if (!wound.current) props.onUse();
        }}
        onPointerUp={() => setTimeout(() => (wound.current = false), 0)}
        onKeyUp={() => setTimeout(() => (wound.current = false), 0)}
        aria-label={reachWords}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: scale(9),
          position: 'relative',
          background: 'linear-gradient(180deg, rgba(46,32,14,0.88), rgba(16,11,6,0.9))',
          color: 'rgba(248,238,218,0.98)',
          border: `2px solid ${highContrast ? TOKENS.amber : REACH_BORDER}`,
          boxShadow:
            'inset 2px 2px 0 rgba(221,201,163,0.16), inset -2px -2px 0 rgba(0,0,0,0.6), 0 2px 12px rgba(0,0,0,0.55)',
          padding: `${scale(9)} ${scale(12)}`,
          ...type(textScale),
          borderRadius: 0,
          textAlign: 'right',
          maxWidth: '100%',
          pointerEvents: 'auto',
        }}
      >
        {highContrast ? null : <ReachNotches />}
        <Sprite
          name={reachSprite(reach.id, {
            looksAt: lookedAt(ritual, reach.id),
            down: isDownAt(reach.id, props.inspecting) || (props.seated === true && isTub(ritual, reach.id)),
            soaks: isTub(ritual, reach.id) && isIntroduced(ritual, reach.id),
            ...(reach.id === sheetId(ritual) && isIntroduced(ritual, reach.id) ? { next: AT_THE_SHEET[nextAtSheet(ritual, props.inspecting === reach.id)].icon } : {}),
            ...(reach.id === registerId(ritual) && isIntroduced(ritual, reach.id) ? { next: 'verb-sign' as const } : {}),
            ...(reach.id === wallId(ritual) && isIntroduced(ritual, reach.id) ? { next: 'verb-listen' as const } : {}),
            ...(reach.id === 'rail' && isUp(ritual.rail) ? { next: 'verb-rail-off' as const } : {}),
            ...(atTheRadio ? { next: 'verb-radio-back' as const } : {}),
            ...(reach.climbs ? { next: isDownAt(reach.id, props.inspecting) ? ('verb-climb-down' as const) : ('verb-climb' as const) } : {}),
          })}
          scale={isLow() && (highContrast || atTheRadio) ? 1 : 2}
        />
        {highContrast ? <span>{atTheRadio ? (isWithThem ? 'Down' : 'Leave') : reachWords}</span> : null}
      </button>
    ) : null;

  /*
   * What the world is doing, at a glance, in three pictures.
   *
   * The fire, the hour and the sky — the three things a person sitting at a
   * campsite actually keeps half an eye on, and the three the simulation has
   * always known and never shown. This is the "rich context" a handheld HUD is
   * for, and it is deliberately *pictures* rather than readouts: §5.3 forbids
   * anything a player can read as a score, and a bar that empties is a score
   * however it is drawn. Four states of fire, drawn as a fire looks, read the
   * way the actual pit reads.
   *
   * Hidden during the close work — kneeling at the assembly table, nobody
   * needs to be told what the weather is doing.
   */
  const chips: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: scale(2),
    padding: `${scale(3)} ${scale(5)}`,
    background: highContrast ? '#000' : 'linear-gradient(180deg, rgba(30,36,44,0.72), rgba(10,13,18,0.78))',
    border: highContrast ? '2px solid #fff' : '2px solid rgba(166,179,194,0.28)',
    boxShadow: highContrast ? 'none' : 'inset 2px 2px 0 rgba(200,215,235,0.16), inset -2px -2px 0 rgba(0,0,0,0.5)',
    borderRadius: 0,
    pointerEvents: 'none',
  };
  /*
   * What is in their arms, a picture to a piece, because there is nowhere in a
   * view like this one to look down at them.
   *
   * It was said, twice over: once as each piece was picked up, and again for as
   * long as it was carried. The sentence is the name of the pictures now.
   */
  const { armful } = ritual.gathering;
  const inTheirArms =
    armful.length > 0 ? (
      <div data-testid="armful" role="img" aria-label={describeArmful(ritual.gathering)} style={chips}>
        {armful.map(({ grade }, i) => (
          <Sprite key={`${String(i)}${grade}`} name={CARRIED[grade]!} scale={1} />
        ))}
      </div>
    ) : null;
  const statusCluster =
    props.exploring && stage !== 'arriving' ? (
      <div data-testid="status-cluster" style={chips}>
        <Sprite name={fireSprite(ritual.fire)} scale={1} title={`The fire: ${describeFireState(ritual.fire)}`} />
        <Sprite name={timeSprite(ritual.window)} scale={1} title={`Time: ${ritual.window.replace('-', ' ')}`} />
        <Sprite name={weatherSprite(ritual.weather.kind, ritual.window)} scale={1} title={`Sky: ${ritual.weather.kind.replace('-', ' ')}`} />
      </div>
    ) : null;

  /*
   * The survey is up, so the ambient channels stand down.
   *
   * They are two different registers on the same screen: the survey is a page
   * the player asked for and is reading, the notice and the guidance line are
   * the world talking over their shoulder. Rendered together they were three
   * dark boxes of monospace overlapping down the left of the frame, none of
   * them readable — and the survey answers the same question the notice was
   * answering anyway.
   *
   * Not merely a z-order fix: putting one over the other still leaves two
   * things competing for the same corner. They all come back the moment the
   * player presses the key again.
   *
   * Moved to `SR_ONLY` rather than unmounted, which is the important half.
   * Every one of these is a live region carrying something §12 says must reach
   * a player who is not looking at it — a captioned sound, a report that
   * arrives whether or not subtitles are on — and dropping them from the
   * document to tidy up a picture would silence exactly the person the
   * regions were written for. Hidden, not removed.
   *
   * The roasting readout and its button stay drawn: those are controls, not
   * prose, and taking a control away from a keyboard player because they asked
   * a question would be its own §12 defect.
   */
  const survey = props.survey !== null && props.survey.length > 0 ? props.survey : null;
  const surveyOpen = survey !== null;
  const guidance = guidanceFor(ritual, stage, props.controls, props.withdraw, props.stickHolder ?? null, props.tub ?? null, props.sheet ?? null, props.onFoot, atTheRadio);
  /*
   * A hint is said once.
   *
   * How to walk goes as soon as they have walked, a step of the ritual once it
   * has been done, and anything else once it has been up long enough to have
   * been read a few times over: and then not on any other evening either. What
   * the evening is waiting for is said again to somebody who has stopped at it.
   * It is in the document all the while, for anybody who is reading that and
   * not the picture.
   */
  const kind = hintKind(ritual, stage, props.withdraw);
  // Who has the stick is news and not something to learn. It is told again when somebody else has it.
  const isNews = Boolean(props.stickHolder) && guidance.startsWith(props.stickHolder!);
  const [oldNews, setOldNews] = useState('');
  const [stuckAt, setStuckAt] = useState('');
  const known =
    kind !== 'now' && !props.keepHints && (guidance === oldNews || props.told.includes(guidance) || (props.exploring && props.onFoot && Object.values(HOW_TO_WALK).includes(guidance)));
  const hint = guidance === '' || stage === 'arriving' || (known && guidance !== stuckAt) ? null : guidance;
  const line = props.exploring ? activityLine(ritual, props.grip) : null;
  const speaks = surveyOpen
    ? null
    : whoSpeaks({
        notice: props.notice,
        heard: props.subtitlesEnabled ? props.subtitle : null,
        hint,
        doing: isUnderWay(ritual, props.grip) ? line : null,
        urgent: kind === 'now',
      });
  const turnOf = (who: Speaker, high = highContrast): React.CSSProperties => (speaks === who ? plate(textScale, high) : SR_ONLY);
  const { onTold, onSpeaking } = props;
  const upFor = useRef(new Map<string, number>());
  const isShown = speaks === 'hint' && !known && kind !== 'now';
  useEffect(() => {
    if (!isShown) return undefined;
    const [since, before] = [performance.now(), upFor.current.get(guidance) ?? 0];
    const timer = setTimeout(() => (isNews ? setOldNews(guidance) : onTold(guidance)), HINT_MS - before);
    return () => {
      clearTimeout(timer);
      upFor.current.set(guidance, before + performance.now() - since);
    };
  }, [guidance, isShown, isNews, onTold]);
  useEffect(() => {
    if (kind !== 'next') return undefined;
    return () => {
      if ((upFor.current.get(guidance) ?? 0) >= READ_MS) onTold(guidance);
    };
  }, [guidance, kind, onTold]);
  useEffect(() => {
    if (kind !== 'next' || !known) return undefined;
    const timer = setTimeout(() => setStuckAt(guidance), STUCK_MS);
    return () => {
      clearTimeout(timer);
      setStuckAt('');
    };
  }, [guidance, kind, known]);
  // A hint that is kept up says nothing new, and a campsite would wait for the end of it all night.
  const isBusy = speaks !== null && !(speaks === 'hint' && props.keepHints);
  useEffect(() => onSpeaking?.(isBusy), [isBusy, onSpeaking]);
  /*
   * What is left for whatever they have their nose to.
   *
   * Measured off the page and not worked out: what lies over the picture goes by
   * the shape of the window, the size of the letters, whether the buttons have
   * their names on, and the notch in a telephone.
   */
  const corners = useRef<HTMLDivElement>(null);
  const longest = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  /** And of that, what the list of what is around them keeps clear of. */
  const [clearOf, setClearOf] = useState<KeepClear>({ corners: [], thumbs: [] });
  useLayoutEffect(() => {
    if (!surveyOpen) return;
    const now = keepClear(corners.current!, stick.current!, thumbs.current!);
    setClearOf((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now));
  });
  const { freeRef } = props;
  useLayoutEffect(() => {
    if (!freeRef) return;
    const [free, was] = [ritual.looking === null ? null : leftBetween(corners.current!, longest.current!, thumbs.current!), freeRef.current];
    if (!free || !was || free.left !== was.left || free.right !== was.right || free.top !== was.top || free.bottom !== was.bottom) freeRef.current = free;
  });
  /** What everything that is said is in: no wider than it can be read across, and no nearer the buttons than they are. */
  const saidIn: React.CSSProperties = {
    padding: scale(12),
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
    gap: scale(6),
    // Shrinks to whatever the two ends leave it, and never past zero:
    // without `minWidth`, a flex item refuses to go below its longest
    // word and pushes the thumb column off the screen instead.
    maxWidth: 'min(34ch, var(--sm-words, 100%))',
    minWidth: 0,
    pointerEvents: 'none',
  };
  /*
   * A row to each way, memoised on the ways themselves.
   *
   * The HUD re-renders on every tick of the ritual. A fresh array here would
   * be a fresh page layout and a repaint of the note's whole rectangle sixty
   * times a second, to draw the same words.
   */
  const waysBlocks = useMemo(() => waysPage(props.ways), [props.ways]);

  const noticeBox =
    props.notice !== null ? (
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="notice"
        style={turnOf('notice')}
      >
        {props.notice}
        {props.noticeMore && <span aria-hidden="true" data-testid="notice-more" className="sm-more" />}
      </div>
    ) : null;

  return (
    <div
      style={{
        // See `hudKey`. Read by `.sm-hud-chrome` in `styles.ts`; carried on the
        // root as a variable rather than applied here as a filter, because a
        // filter on this element would re-anchor every `position: fixed`
        // descendant to it instead of to the viewport, and the pixel note
        // under the corner controls is exactly such a descendant.
        ['--hud-key' as string]: hudKey(ritual.window, highContrast).toFixed(3),
        position: 'fixed',
        /*
         * Inside the bezel, not under it.
         *
         * Everything below anchors to `env(safe-area-inset-*)`, which is the
         * phone's own notch and knows nothing about a steel rail this code
         * drew over the viewport. With the frame on and no allowance made, the
         * guidance line ran under the left rail and lost its first character —
         * found in a screenshot, because no amount of reading the layout would
         * have shown it.
         */
        inset: props.frameInset ?? 0,
        // The corners, and then all that is left. What is at the bottom has to
        // stop short of what is at the top, however tall either of them is.
        display: 'flex',
        flexDirection: 'column',
        padding: 'env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)',
        pointerEvents: 'none',
        zIndex: 20,
        ...type(textScale),
      }}
    >
      {/*
        Everything lives on an edge, and the middle of the screen is the world.

        This used to be five text channels stacked down the centre — the reach
        prompt at 18% from the bottom, the notice at 26%, what is in your hands
        at 13%, subtitles at 5%, and the guidance line across the top — over the
        one thing the player is here to look at. Two separate defects in this
        file are two of those channels landing on each other, each fixed by
        moving one of them a few per cent; the third was the notice sitting on
        the fire it was describing. The percentages were never the bug. A
        heads-up display that puts its words where the game is will keep
        producing that defect for as long as it has a middle to put them in.

        So: one column down the left for what the world is saying, one column up
        the right for what your thumb can do, the two corners for everything
        else, and nothing at all between them. Laid out by the browser in both
        cases, because the file has now learned twice that a column cannot get
        this wrong and hand-computed offsets can.
      */}

      {/* Top: the two corner affordances, and the survey under them. */}
      <div style={{ flex: 'none', pointerEvents: 'none' }}>
        <div
          data-testid="corner-controls"
          ref={corners}
          className="sm-hud-chrome"
          style={{
            display: 'flex',
            // And under the chips, on a phone so narrow that one of them with its name on does not fit beside those.
            flexWrap: 'wrap',
            gap: 8,
            padding: props.company && !surveyOpen ? '12px 12px 8px' : 12,
            // The status cluster sits opposite the two corner affordances, so
            // the top band reads left-to-right as "what the world is doing"
            // then "what you can open".
            justifyContent: 'space-between',
            alignItems: 'flex-start',
          }}
        >
          {statusCluster ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, flex: '1 1 0', minWidth: 'min-content' }}>
              {statusCluster}
              {inTheirArms}
            </div>
          ) : (
            <span />
          )}
          {/*
            These two, and not the whole width of the sky that they are at one
            end of. One under the other where they have their names on and there
            is no room for both: "Settings" was most of the way off the edge of
            a phone, for exactly whoever needed what is in there. Otherwise they
            have what they want first and the pictures opposite make do with the
            rest, or a third stick in somebody's arms moves a button down a row.
          */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, flex: '1000 1 0', minWidth: 'min-content', maxWidth: 'max-content', pointerEvents: 'none' }}>
          <CornerButton label="Passport" icon="obj-passport" onClick={props.onOpenPassport} textScale={textScale} highContrast={highContrast} />
          <CornerButton label="Settings" icon="obj-sliders" onClick={props.onOpenSettings} textScale={textScale} highContrast={highContrast} />
          </div>
        </div>
        {/*
          Under those, however many rows of them there are. This was a plate of
          its own at a place somebody had worked out, and with large letters on
          a phone the place somebody had worked out was on top of "Settings".
        */}
        {props.company && !surveyOpen ? (
          <button
            className="sm-focus sm-hud-chrome"
            data-testid="company"
            onClick={props.company.onOpen}
            aria-label={`Who is at the fire: ${props.company.text}`}
            style={{ ...plate(textScale, highContrast), display: 'block', minHeight: 44, margin: '0 12px', borderWidth: '0 0 0 3px', pointerEvents: 'auto' }}
          >
            {props.company.text}
          </button>
        ) : null}

        {/*
          What is around you, when you ask (audit A5).

          Shown *and* announced. A survey that only a screen reader received
          would be the §12 single-channel rule broken by the feature written to
          keep it — and a sighted player on a keyboard, or anybody who has just
          walked somewhere in the dark, wants the same answer. They do not want
          it in the same form. What is announced is sentences. What is shown was
          those as well, two hundred words of them, and it is a list now: an
          arrow, a name and a number, and the arrow turns as they do.

          `assertive`, unusually: this is the one line in the product the player
          explicitly asked for, so interrupting whatever else was being read is
          the correct behaviour rather than a rudeness.

          Under the corner controls rather than beside them: at the largest text
          scale on the narrowest phone, a panel wide enough to be worth reading
          and a pair of buttons wide enough to be worth pressing do not both fit
          across one row.

          No bigger than it has to be, capped all the same, and it scrolls
          inside itself where the letters are large and the window is not. The
          ambient channels stand down while it is up (below).

          Paper rather than the dark plate every other HUD channel uses, which
          is the exception `plate()` itself describes: paper is right for a
          booklet you have stopped to read, and that is exactly what this is.
          Nothing volunteers it — a player asks, stops, and reads a page about
          where they are standing. That is the Passport's job in miniature and
          it belongs in the Passport's material.
        */}
        {survey !== null && (
          /*
            Drawn into the pixel buffer, like the two overlays it is a sibling
            of. It was `.sm-panel-tall` — real paper, and the right material —
            set in anti-aliased system sans at device resolution over a
            nearest-neighbour world, which is the whole charge §6.2 has now
            been amended for. The material is unchanged and the medium has
            moved; see `ui/PixelPanel.tsx`.

            Still `role="status"` and still `assertive`: §12's rule is that
            nothing may be delivered through one channel, and this is the one
            line in the product the player explicitly asked for, so
            interrupting whatever else was being read is correct rather than
            rude.
          */
          <PixelNote
            label="What is around you"
            testId="survey"
            blocks={waysBlocks}
            clearOf={clearOf}
            said={survey.join('\n')}
            textScale={textScale}
            highContrast={highContrast}
            {...(props.frameInset === undefined ? {} : { frameInset: props.frameInset })}
          />
        )}
      </div>

      {/*
        The bottom of the screen, in named areas.

        The things that live down here — what the world is saying, the pad, and
        what your thumb can do — used to be fixed elements at hand-picked
        offsets, then a column with the words on top of the controls. Both
        shapes produced the same defect from the same cause, and the second one
        is what a phone review caught: a column is as tall as the *sum* of what
        is in it, and on a 393-line landscape viewport that sum is taller than
        the screen, so the words rode up and landed on the status chips in the
        top-left corner. In portrait the same stack parked two plates of prose
        immediately above the campfire.

        So the arrangement is a grid with named areas and one aspect query in
        `styles.ts`, and the areas are what the doctrine has always said they
        are: the words are one thing, the pad is one thing, the acts are one
        thing, and where they go depends on the shape of the window rather than
        on which of them happens to be rendering today.
      */}
      <div className="sm-hud-rest">
      {/*
        The bite targets, which nobody sees who has not tabbed to them.

        They had a band of their own the whole width of the picture. It was
        empty, to look at: and it stood the buttons half-way up an upright
        phone, left what is said a slit to be read through on one held
        sideways, and lay there in front of the s'more, so that touching that
        did nothing at all.

        Not in the grid below, which is dimmed: whatever has a filter on it is
        what anything inside it is placed against, so there they lay over the
        buttons, and jumped to the top of the picture as they were tabbed to.
      */}
      {props.biteRing !== undefined && (
        <div className="sm-hud-bite" data-by-hand>
          {props.biteRing}
        </div>
      )}
      <div
        className={`sm-hud-bottom sm-hud-chrome${highContrast ? ' sm-hud-named' : ''}${isTight ? ' sm-hud-cramped' : ''}${atTheRadio ? ' sm-hud-docked' : ''}${closeUp ? ' sm-nose' : ''}${isReading(ritual) ? ` sm-reading${props.book?.overhead ? ' sm-overhead' : ''}${highContrast ? ' sm-named' : ''}` : ''}`}
        style={{
          ['--sm-clear' as string]: `${String(Math.max(0, (props.book?.clearPx ?? 0) - (props.frameInset ?? 0)))}px`,
        }}
      >
      {/*
        Down the left: what the world is saying.

        Quietest at the bottom, loudest at the top, so a notice arriving pushes
        nothing the player was already reading. Capped well short of half the
        width so it cannot reach the thumb column on the far side — the two
        never share a row by construction rather than by measurement.
      */}
      <div className="sm-hud-words" style={saidIn}>
        {noticeBox}
        {props.subtitlesEnabled && props.subtitle && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            data-testid="subtitle"
            style={turnOf('heard', true)}
          >
            {props.subtitle}
          </div>
        )}
        {/* What there was to see, for anybody who is having it read to them. */}
        <div role="status" aria-live="polite" aria-atomic="true" data-testid="seen" style={SR_ONLY}>
          {props.seen}
        </div>
        {/* What is written on it, for anybody who cannot read five people's handwriting at five dots to a letter. With nothing but their own page in front of them, it is what they put there, and would only be in the way of it. And where there is no room for two plates, it waits until what is said has been said. */}
        {isReading(ritual) && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            data-testid="open-book"
            style={!surveyOpen && !(isTight && speaks !== null && speaks !== 'doing') && inPrint(textScale, highContrast) && !(ritual.register!.across === 1 && canDrawOn(ritual.register!)) ? plate(textScale, highContrast) : SR_ONLY}
          >
            {readAloud(ritual)}
          </div>
        )}
        {line && (
          <div
            data-testid="doing"
            style={{
              ...plate(textScale, highContrast),
              /*
               * The throw's charge, as the plate's own stamped rule warming
               * rather than as a bar filling.
               *
               * It used to be a four-pixel track with an amber fill running
               * across it, which is a meter, and §5.3 does not care how small
               * a meter is. What a bar was doing here was answering "how hard
               * am I about to throw this" — and `describeGrip` already answers
               * that in words, on the line directly above, which is also the
               * non-colour channel §12 requires. So the colour is free to be
               * only a colour: the rule runs from stamped red at rest to amber
               * at full wind-up, and quantifies nothing.
               */
              borderLeftColor:
                ritual.skipping.held && props.grip
                  ? mixStamp(props.grip.power)
                  : undefined,
              borderLeftWidth: ritual.skipping.held && props.grip ? 5 : undefined,
              // Last, so it wins over the plate above it.
              ...(speaks === 'doing' ? null : SR_ONLY),
            }}
          >
            <div style={{ ...machineText(textScale), color: SURFACE.ink }}>{line}</div>
          </div>
        )}
        {/*
          The roasting corner: the heat readout.

          The readout is the one non-colour channel for heat (spec §12), which
          is precisely the thing it must never lose. `role="status"` so a
          screen-reader player roasting on the arrow keys hears the band change;
          it only changes on a band change, so it does not chatter.
        */}
        {stage === 'roasting' && (
          <>
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              data-testid="heat"
              style={{
                ...plate(textScale, highContrast),
                display: 'flex',
                alignItems: 'center',
                gap: scale(10),
              }}
            >
              {/*
                The marshmallow, and the word for what it is doing.

                This was a fill bar with "BURNING" over it — a meter, which
                §5.3 forbids outright, and the one piece of state in the game a
                HUD would most naturally turn into one. The picture is how the
                player reads doneness at the actual fire: they look at the
                marshmallow. So they look at the marshmallow here too, and the
                word underneath is the non-colour channel §12 requires, which
                the bar never was — an amber fill is colour twice over.
              */}
              <Sprite name={roastSprite(heat, ritual.marshmallow.burning)} scale={2} />
              <div style={{ ...machineText(textScale), ...(ritual.marshmallow.burning ? { color: TOKENS.ember } : {}) }}>
                {ritual.marshmallow.burning ? 'on fire' : heat}
              </div>
            </div>
          </>
        )}
        {/*
          What to press, as the keys themselves or what a finger does.

          A scrim rather than a drop shadow: at thirteen pixels a shadow only
          works over a dark background, and this line has to sit on whatever
          the world puts behind it.
        */}
        <span
          role="status"
          aria-live="polite"
          data-testid="guidance"
          style={{
            ...plate(textScale, highContrast),
            // Quieter than the notice: this is the game telling you which keys
            // exist, not the campsite telling you something happened, and the
            // two must not read as the same voice.
            borderLeftColor: 'rgba(214,203,177,0.30)',
            overflowWrap: 'break-word',
            // Last, so it wins over the plate above it.
            ...(speaks === 'hint' ? null : SR_ONLY),
          }}
        >
          <Signs hint={guidance} />
        </span>
      </div>
      {/*
        A button stays under the thumb.

        On a tall screen the words are below the buttons, and every line that
        came moved the lot up by the height of it, and every one that went let
        it down again: somebody reaching for "Get out" as the last one faded took
        a photograph. Letting them down later only made it a matter of luck. So
        there is always room there for the longest there is, and the rest of
        them go where it would. On a wide screen the words are beside the buttons
        and move nothing.
      */}
      <div className="sm-hud-words sm-hud-longest" aria-hidden="true" style={saidIn}>
        <div ref={longest} style={plate(textScale, highContrast)}>{LONGEST}</div>
      </div>

      {/*
        The pad, and what can be done, under a thumb each.

        Upright they are one row, or two where what can be done is too wide to
        be beside the pad. On a wide screen the two of them are not together at
        all: the words and the pad are down the left and the acts up the right,
        which is the doctrine at the top of this file expressed as boxes.

        Always rendered, and padded only when there is something in it: an
        empty grid area costs nothing, but an empty *padded* one is twelve
        pixels of gap under the words on every device that has no thumb.
      */}
      <div className="sm-hud-thumbs">
      <div
        ref={stick}
        className="sm-hud-stick"
        style={{
          // What is to the right of it has as much to the left of itself.
          padding: props.stick === undefined ? 0 : `0 0 ${scale(12)} ${scale(12)}`,
          pointerEvents: 'none',
        }}
      >
        {props.stick}
      </div>

      {/*
        Up the right: what your thumb can do.

        The one contextual verb sits lowest, where a thumb already is, and
        everything optional stacks above it. Right-aligned so the row a button
        is on cannot change how far it is from the corner.
      */}
      <div
        ref={thumbs}
        className="sm-hud-acts"
        style={{
          padding: scale(12),
          gap: scale(8),
          /*
           * Shrinks, and its rows wrap inside it. Refusing to shrink read fine
           * on a laptop and ran "What is around me?", "Photo" and "Take a
           * marshmallow" straight off the right-hand edge of a 393 px phone:
           * a rigid child will happily be pushed past the end of its own row.
           */
          minWidth: 0,
          pointerEvents: 'none',
        }}
      >
        {/* With their names on they are as wide as they have to be. */}
        <div className={highContrast ? 'sm-hud-small' : 'sm-hud-small sm-hud-pairs'} style={{ gap: scale(8), '--sm-button': `${36 + 2 * Math.round(8 * roomFor(textScale))}px` } as React.CSSProperties}>
        {actsRow}
        {(stage === 'reveal' || stage === 'eating' || stage === 'after' || stage === 'at-fire') && !(highContrast && isReading(ritual)) && !atTheRadio && (
          <div data-testid="photo-control" className="sm-hud-row" style={{ gap: 8, pointerEvents: 'auto' }}>
            {(stage === 'eating' || stage === 'after') && ritual.sandwich && (
              <CornerButton label="Make this real" icon="obj-sandwich" onClick={props.onOpenTerminal} textScale={textScale} highContrast={highContrast} accent />
            )}
            <CornerButton label="Photo" icon="verb-photo" onClick={props.onPhoto} textScale={textScale} highContrast={highContrast} />
          </div>
        )}
        </div>
        {/* These two are done by hand, and are buttons to whoever has their
            hands on the keys. Always in the page, whichever it is: a virtual
            cursor that never presses a key would otherwise be looking at one
            where the button does not exist. */}
        {stage === 'roasting' && (
          <div style={props.controls === 'keyboard' ? { pointerEvents: 'auto' } : SR_ONLY}>
            <CornerButton
              label={ritual.marshmallow.fallen ? 'Take another' : 'Take it to the plate'}
              icon={ritual.marshmallow.fallen ? 'obj-marshmallow' : 'obj-plate'}
              onClick={props.onFinishRoasting}
              textScale={textScale}
              highContrast={highContrast}
            />
          </div>
        )}
        {stage === 'reveal' && canPerform(ritual.machine, 'take-sandwich') && (
          <div style={props.controls === 'keyboard' ? { pointerEvents: 'auto' } : SR_ONLY}>
            <CornerButton label="Take it" icon="verb-take" onClick={props.onTakeSandwich} textScale={textScale} highContrast={highContrast} accent />
          </div>
        )}
        {/* The other thing it can be for. Offered only with the s'more in hand
            and untouched — half of one left on the ground is litter, not an
            offering — and it is a quiet button rather than an accented one
            because eating it is still what most people came for. */}
        {stage === 'eating' && ritual.sandwich && ritual.bite.bites === 0 && ritual.offering === null && (
          <div data-testid="leave-control" style={{ pointerEvents: 'auto' }}>
            <CornerButton label="Leave it out" icon="verb-leave-out" onClick={props.onLeaveSandwich} textScale={textScale} highContrast={highContrast} />
          </div>
        )}
        {/* What is within reach. The world offers rather than presenting a
            menu (spec: contextual direct manipulation), so this appears only
            when the player has actually walked up to something. */}
        {reachButton}
      </div>
      </div>
      </div>
      </div>

      {/* In the column with the rest of it, so that all of that is above it, whatever size either of them is. */}
      {atTheRadio && <div style={{ flex: 'none', display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>{props.dock}</div>}

      {/* Binoculars. A real optical frame rather than a zoom slider: the field
          narrows and everything outside it is simply not in the eyepieces. */}
      {ritual.stargazing.binoculars && (
        <div
          aria-hidden
          data-testid="binoculars"
          style={{
            position: 'absolute',
            // Behind the corner controls and the guidance line, not over them.
            zIndex: -1,
            inset: 0,
            pointerEvents: 'none',
            // One wide field rather than two circles: modern binoculars merge
            // into a single oval, and two stacked CSS gradients would simply
            // paint one eyepiece over the other.
            background:
              'radial-gradient(ellipse 41% 52% at 50% 50%, rgba(0,0,0,0) 58%, rgba(0,0,0,0.55) 70%, rgba(0,0,0,0.99) 82%)',
          }}
        />
      )}

      {/*
        The SM-01, in words (spec §12, audit A5).

        §3.2 makes the machine's colour semantic — amber is working, blue is
        transforming, pulsing amber is a fault — and `indicatorColor()` was the
        only place that lived. `displayText()` exists, but it is drawn as a
        texture *inside the canvas*, so it is not a second channel for anybody
        who cannot see the first one.

        Visually hidden rather than shown, because the panel itself is the
        display for everyone who can see it, and a caption repeating what the
        machine already says would be noise on screen. It names the colour as
        well as the state, so the two channels describe the same machine rather
        than two different ones.
      */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="machine-state"
        style={SR_ONLY}
      >
        {machineInWords(ritual.machine)}
      </div>
    </div>
  );
}

/** What the SM-01's panel and its indicator say, as a sentence. */
function machineInWords(machine: RitualState['machine']): string {
  switch (machine.stage) {
    case 'idle':
      return machine.door > 0.5 ? 'The machine is open and empty.' : 'The machine is ready.';
    case 'loaded':
      return 'It is in. The door is still open.';
    case 'door-closing':
      return 'The door is closing.';
    case 'door-closed':
      return 'The door is shut and not yet latched.';
    case 'latched':
      return machine.confirmed
        ? 'Latched, program confirmed. The lever is up.'
        : 'Latched. No program chosen yet.';
    case 'armed':
      return 'Armed. The lever is up.';
    case 'processing':
      return 'Running. The chamber light is amber.';
    case 'transforming':
      return 'Transforming.';
    case 'freezing':
      return 'Freezing. The chamber light has turned blue.';
    case 'complete':
      return 'Finished. The light is steady.';
    case 'unlatched':
      return 'Unlatched. The door can be opened.';
    case 'opening':
      return 'The door is opening.';
    case 'revealed':
      return 'The door is open. There is a sandwich on the tray.';
    case 'fault':
      return 'Fault. The light is pulsing amber.';
    default:
      return '';
  }
}

/**
 * A control on a bevelled plate, showing a picture rather than a word.
 *
 * The HUD used to be seven blocks of system-font text stacked over the
 * campsite — a lot of reading for something done with a thumb, and a look
 * belonging to no particular game. So the verbs and nouns became sprites, and
 * `label` stopped being what is drawn and became what the button is *called*.
 *
 * It is still called that. The label goes on `aria-label`, so the screen
 * reader path and the keyboard path are exactly as they were: nothing here
 * removes information, it changes which sense carries it. And under high
 * contrast the word comes back on screen beside the icon, because an
 * icon-only control is worse for low vision and §12 is not satisfied by a
 * screen reader alone.
 *
 * The plate is CSS rather than a sprite on purpose. It has to stretch to fit
 * whatever is on it; a 32-pixel nine-slice would either tile visibly or
 * scale into mush, and a bevel is four lines of box-shadow.
 */
function CornerButton({
  label,
  word = label,
  icon,
  onClick,
  textScale,
  highContrast,
  accent,
  size = 'normal',
  testId,
  onHold,
  held = false,
}: {
  label: string;
  word?: string;
  icon?: SpriteName;
  onClick: () => void;
  /**
   * For one that is held down and not pressed. The end of a finger is told to
   * whoever asked, because by then it may be nowhere near the button.
   */
  onHold?: NonNullable<HudProps['onCall']>;
  held?: boolean;
  textScale: number;
  highContrast: boolean;
  accent?: boolean;
  size?: 'normal' | 'large';
  testId?: string;
}): React.ReactElement {
  const scale = size === 'large' ? 2 : 1;
  const room = roomFor(textScale);
  const pad = (size === 'large' ? 8 : 6) * room;
  const showWord = highContrast || icon === undefined;
  /** Whether what is about to be called a click is the end of a key being held. */
  const byKey = useRef(false);
  const holding = onHold && {
    'data-by-hand': true,
    onPointerDown: (event: React.PointerEvent) => onHold(event.pointerId, event.clientY, event.clientX),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
      byKey.current = true;
      onHold('key');
    },
    onKeyUp: () => {
      if (!byKey.current) return;
      onHold(null);
      setTimeout(() => (byKey.current = false), 0);
    },
    // From something that can only say "press it", which is a clap.
    onClick: (event: React.MouseEvent) => {
      if (event.detail > 0 || byKey.current) return;
      onHold('key');
      onHold(null);
    },
  };
  return (
    <button
      className="sm-focus"
      onClick={onClick}
      {...holding}
      aria-label={label}
      {...(testId ? { 'data-testid': testId } : {})}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: Math.round(6 * room),
        // As wide as there is room for, and what it is called goes on to another line.
        maxWidth: '100%',
        // It is what there is to press, and never the row that it is in.
        pointerEvents: 'auto',
        background: accent
          ? 'linear-gradient(180deg, rgba(255,210,74,0.22), rgba(120,74,10,0.34))'
          : highContrast
            ? '#000'
            : 'linear-gradient(180deg, rgba(46,54,66,0.82), rgba(14,18,24,0.86))',
        color: accent ? TOKENS.amber : highContrast ? '#fff' : 'rgba(232,224,205,0.92)',
        // The bevel: a light top-left lip and a dark bottom-right one, which is
        // the whole of how a plate reads as raised.
        border: highContrast
          ? '2px solid #fff'
          : `2px solid ${accent ? 'rgba(255,210,74,0.55)' : 'rgba(166,179,194,0.34)'}`,
        // And pushed in, it is the other way round.
        boxShadow: highContrast
          ? 'none'
          : held
            ? 'inset 2px 2px 0 rgba(0,0,0,0.6), inset -2px -2px 0 rgba(200,215,235,0.16)'
            : 'inset 2px 2px 0 rgba(200,215,235,0.20), inset -2px -2px 0 rgba(0,0,0,0.55), 0 2px 4px rgba(0,0,0,0.5)',
        padding: `${Math.round(pad)}px ${Math.round(pad + (showWord ? 6 : 2) * room)}px`,
        ...type(textScale),
        textTransform: 'uppercase',
        borderRadius: 0,
      }}
    >
      {icon ? <Sprite name={icon} scale={scale} /> : null}
      {showWord ? <span>{word}</span> : null}
    </button>
  );
}


/**
 * The stamped rule, warming with a held throw.
 *
 * Between the booklet's stamp red and its amber, and nothing else — no third
 * colour, no brightness beyond the palette, and above all no length. It says
 * "you are winding up" and refuses to say how far, which is the difference
 * between a colour and a gauge.
 */
function mixStamp(power: number): string {
  const t = power < 0 ? 0 : power > 1 ? 1 : power;
  const from = [0x8f, 0x3b, 0x2a];
  const to = [0xff, 0xa4, 0x2c];
  const channel = (i: number) => Math.round(from[i]! + (to[i]! - from[i]!) * t);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}
