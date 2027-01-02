/**
 * Application shell.
 *
 * Boot goes toward the world, never toward a menu (spec §6.2). The player
 * lands on a trail in the dark with a fire ahead of them.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas } from '@react-three/fiber';
import type * as THREE from 'three';
import { Vector3 as ThreeVector3 } from 'three';
import {
  bankDistance,
  bearingFromFire,
  surveySurroundings,
  waysFrom,
  castLine,
  clamp01,
  createPlayer,
  describeArmful,
  describeCatch,
  describeTorch,
  describeWindow,
  dropStone,
  eyePosition,
  gatherFuel,
  patchAt,
  playLine,
  visitLandmark,
  lieBack,
  lookDirection,
  midSentence,
  offered,
  overTo,
  pointedAt,
  reachesMachine,
  isLeftInIt,
  isTakingPlace,
  rainIsComing,
  raiseBinoculars,
  releaseCatch,
  sitOnSeat,
  climbIn,
  climbOut,
  pullPlug,
  type SoakEvent,
  hangSheet,
  standTorchBehindSheet,
  type MothSheetEvent,
  moveHands,
  PRESS_S,
  pushHands,
  putHandsDown,
  putHandsUp,
  stopWorking,
  whyNoShadows,
  workHands,
  canDrawOn,
  indoorsAt,
  isReading,
  pagesOf,
  pushPencil,
  PUT_BACK,
  putBackRegister,
  takeOutRegister,
  turnPage,
  writeInRegister,
  type RegisterEvent,
  type ShadowPlayEvent,
  fingerOverGap,
  isListening,
  leaveTheWall,
  listenAtWall,
  listenThere,
  moveEar,
  pushEar,
  STRAIGHTEN_UP,
  type ListeningEvent,
  skipStone,
  standFromSeat,
  stowFishingRod,
  strikeLine,
  bendTheCall,
  blowOnGrass,
  callOut,
  canCallOut,
  canWorkRadio,
  stopCalling,
  stopWhistling,
  pullTheBlade,
  pushTheBlade,
  WHISTLING,
  isUp,
  onLine,
  railBeside,
  stepOffRail,
  stepUpOnRail,
  takeFishingRod,
  takeStone,
  takeTorchFromLog,
  footing,
  type WalkableWorld,
  setDownSpot,
  terrainHeight,
  toggleTorch,
  twistTorchHead,
  bite as takeBiteAction,
  nightEpoch,
  placeForRadio,
  putRadioDown,
  takeRadio,
  toggleOtherSet,
  toggleRadio,
  vec3,
  canPerform,
  describeDaybreak,
  describeTooEarly,
  describeFailingFire,
  describeOffering,
  describeHearth,
  canClimb,
  lookCloser,
  photograph,
  stopLooking,
  SIM_DT,
  type FishingEvent,
  type CallingEvent,
  type DiscoveryEvent,
  type WhistleEvent,
  type RailEvent,
  type TidepoolEvent,
  GET_UP,
  type Interactable,
  type MachineAction,
  type MachineEvent,
  type MoveIntent,
  type SkipEvent,
  type RitualStage,
  type SandwichRecord,
  type RitualState,
  type Vec3,
} from '@somemore/sim';
/*
 * The ritual's replicated actions.
 *
 * Same signatures as the `@somemore/sim` functions they shadow, and alone at a
 * campsite they *are* those functions. With other people at the fire they
 * become intents on the wire, applied on the tick the server stamps them with
 * so that every client walks the same timeline (ADR-0006). The import line is
 * the signpost: anything from here may travel. See `net/shared.ts`.
 */
import {
  arrive as arriveAction,
  beginRoasting as beginRoastingAction,
  blowOutMarshmallow,
  finishRoasting,
  holdComponent,
  moveComponent,
  operateMachine,
  placeComponent,
  leaveSandwich as leaveSandwichAction,
  takeSandwich as takeSandwichAction,
  takeOver,
  tendFire,
  layFuel,
} from './net/shared.js';
import { isAnchored } from './scene/framing.js';
import { Swing } from './scene/Swing.js';
import { World } from './scene/World.js';
import type { Free } from './scene/finds.js';
import { isWorthTurningFor, turnFor } from './scene/happenings.js';
import { CARRIED_UP, LOWERED, atTheStump, onBench, setDown, stackTop, stepOnBench } from './scene/bench.js';
import { LAYOUT, hashSeed } from './scene/layout.js';
import { OTHER_SET, heardFrom } from './scene/radios.js';
import { buildCampground } from './scene/campground.js';
import { Tracks } from './scene/tracks.js';
import { poolNamed, saidOfPool } from './scene/pools.js';
import { canReachTub, saidOfSoak, seatInTub, tubId, whyNotGetIn } from './scene/soak.js';
import { canReachSheet, nextAtSheet, saidOfSheet, sheetId } from './scene/mothsheet.js';
import { draggedBy, saidOfShadows } from './scene/shadowplay.js';
import { BEGINS, placeBook, registerId, saidOfRegister } from './scene/register.js';
import { foldAt, goesOn, pulledBy, pullsOn, saidOfWall, stoneAt, wallId, type Pull, type SaidOfWall } from './scene/listening.js';
import { saidOfWhistle } from './scene/whistle.js';
import { seen, type Said } from './scene/said.js';
import { CHAIR, LINE, WAY_OUT } from './scene/line.js';
import { creaksUnder, underfoot } from './scene/underfoot.js';
import { howFar, isAway, isFarOut, saidOfRail } from './scene/rail.js';
import { aimedWhenPressed } from './interaction/aimed.js';
import { KeyboardMovement, MovementController, marchToGround } from './interaction/movementControl.js';
import { UntilClick } from './interaction/untilClick.js';
import { since } from './state/log.js';
import { getEnvironment, inTurns } from '@somemore/content';
import { campsiteRadiusM, worldContentFor } from './state/worldContent.js';
import { nextCampsite, rootSeed, settleAt } from './state/journey.js';
import { Hud, changesByItself } from './ui/Hud.js';
import { Passport } from './ui/Passport.js';
import { Settings } from './ui/Settings.js';
import { Terminal } from './ui/Terminal.js';
import { RadioDial, isForTheSet } from './ui/RadioDial.js';
import { GLOBAL_CSS, SR_ONLY, TOKENS, type } from './ui/styles.js';
import { Title } from './ui/Title.js';
import { saidOnTheWay, walkMs } from './state/arrival.js';
import { Asides, goesBy, type GoingBy } from './ui/voice.js';
import { Store, isAPage, toldOf } from './state/store.js';
import {
  AdaptiveQuality,
  applyRenderSettings,
  internalRenderSize,
  probeQualityTier,
  QUALITY,
  rendererSettings,
  type QualityTier,
} from './render/ps1.js';
import {
  applyRoastPose,
  BlowGestureDetector,
  RoastController,
} from './interaction/roastControl.js';
import { BenchController } from './interaction/benchControl.js';
import { onLetGo } from './interaction/letGo.js';
import { capturePhoto } from './interaction/photo.js';
import { subjectsInFrame } from './interaction/subjects.js';
import { AudioBridge, type AudioCue } from './audio/bridge.js';
import { FELT_MS } from './audio/far.js';
import { apiBaseUrl } from './net/client.js';
import { SyncEngine } from './net/sync.js';
import { Scan } from './ui/Scan.js';
import {
  CodeKeyring,
  ScanFlow,
  keysFromBuild,
  readCachedKeys,
  writeCachedKeys,
} from './net/codes.js';
import { liveApplicable, refreshOverlay } from './net/overlay.js';
import { Campfire } from './net/campfire.js';
import { bindCampfire } from './net/shared.js';
import { parseJoin, realtimeUrl } from './net/join.js';
import { CampfireScene } from './scene/Campfire.js';
import { downTheTrail } from './scene/company.js';
import { CampfirePanel } from './ui/Campfire.js';
import { PwaNotices } from './pwa/PwaNotices.js';
import { pwa } from './pwa/register.js';
import { useViewportSize, useWakeLock } from './pwa/viewport.js';
import { Frame, MotionBlink, MotionVignette, bezelInset } from './ui/Frame.js';
import { Sprite } from './ui/Sprite.js';
import { biteSprite } from './ui/iconography.js';
import { nextMouthful, sideAsSeen } from './render/hand.js';
import { ThumbStick } from './ui/ThumbStick.js';

export interface AppProps {
  store: Store;
}

export function App({ store }: AppProps): React.ReactElement {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const ritual = state.ritual;

  const roastControl = useMemo(() => new RoastController({}, LAYOUT.playerBearing), []);
  const blowDetector = useMemo(() => new BlowGestureDetector(), []);
  const movement = useMemo(() => new MovementController(), []);
  const bench = useMemo(() => new BenchController(), []);
  const keyboard = useMemo(() => new KeyboardMovement(), []);
  /** Goes by whatever is still held down of it. */
  const settleKeys = useRef<() => void>(() => undefined);
  const intentRef = useRef<MoveIntent>({});
  /*
   * Whether this device has a thumb.
   *
   * Read once rather than watched: a machine does not grow a touchscreen
   * mid-session, and a media query listener for something that cannot change
   * is a subscription to nothing. `pointer: coarse` rather than sniffing the
   * user agent, and rather than `ontouchstart`, which a laptop with a
   * touchscreen also reports — the question is what the *primary* pointer is,
   * because that is what decides whether a drawn pad helps or is furniture.
   */
  const [coarsePointer] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
  );
  /*
   * The pad writes straight into the movement intent the frame loop reads.
   *
   * Not through React state: this fires on every pointer move while a thumb is
   * down, and a re-render of the whole application per frame of walking is how
   * a phone game gets a reputation. The pad keeps its own knob position in
   * state because that is one small element; where the player is going is a
   * ref, like every other per-frame input here.
   */
  const handleStick = useCallback((forward: number, strafe: number) => {
    intentRef.current.move = { forward, strafe };
  }, []);

  /**
   * The walkable campsite, and the trees standing in it.
   *
   * Patch positions are fixed for the life of a campsite, so this stays a
   * function of the seed even though it reads the simulation.
   */
  const campground = useMemo(
    () => buildCampground(state.environmentId, state.campsiteSeed, ritual),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.environmentId, state.campsiteSeed, ritual.gathering.patches, ritual.landmarks, ritual.curios, ritual.water],
  );
  const { world: walkable } = campground;
  const ladders = useMemo(() => campground.finds.flatMap(({ rungs }) => rungs ?? []), [campground]);
  /** What the ground has kept of everybody's feet. */
  const tracks = useMemo(
    () => new Tracks(getEnvironment(state.environmentId)?.scene.ground, walkable, ritual, store.lastTime()),
    [store, state.environmentId, walkable, ritual],
  );
  useEffect(() => {
    store.trodden = () => tracks.kept();
    return () => tracks.prints.dispose();
  }, [store, tracks]);

  const player = useMemo(() => {
    // Starts out on the trail, walking in.
    const start = LAYOUT.trailStart;
    const p = createPlayer(
      { x: start[0], y: terrainHeight(start[0], start[2], walkable.seed, walkable.amplitude), z: start[2] },
      Math.atan2(-start[2], -start[0]),
    );
    return p;
  }, [walkable]);

  const [reach, setReach] = useState<Interactable | null>(null);
  /** The shared fire, when a link brought us to one. Null for a campsite of one. */
  const [campfire, setCampfire] = useState<Campfire | null>(null);

  /**
   * How the stone is being held, 0..1 on each axis.
   *
   * Not a menu and not a slider panel: the drag at the water's edge writes
   * `power`, `tilt` and `spin`, the camera's own pitch supplies the elevation,
   * and the arrow keys nudge the same numbers for the keyboard path (§12).
   * `skipping.ts` turns them into a speed, an angle and a wrist.
   */
  const throwRef = useRef({ power: 0.72, tilt: 0.36, spin: 0.6 });
  /** The live throwing gesture, or null. */
  const throwGesture = useRef<{
    x0: number;
    y0: number;
    lastX: number;
    lastAt: number;
    flick: number;
  } | null>(null);

  const arrivalRef = useRef(0);
  const arrivingRef = useRef(false);
  /**
   * The renderer, scene and camera.
   *
   * Photo mode needs all three: a WebGL drawing buffer is cleared once the
   * browser composites it, so reading the canvas at an arbitrary moment yields
   * black. Re-rendering immediately before the read, in the same task, is what
   * makes the capture work without paying `preserveDrawingBuffer` on every
   * frame of the whole session.
   */
  const rendererRef = useRef<{
    gl: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.Camera;
  } | null>(null);
  const audioRef = useRef<AudioBridge | null>(null);
  /**
   * The thing being crouched over, if any.
   *
   * A ref rather than state because it is written into the simulation from
   * the render loop every step, and a re-render per frame is not a price a
   * posture should cost.
   */
  const inspectingRef = useRef<string | null>(null);
  /** While the tap that has let go of the radio is still going on, so that one on the set itself does not take hold of it again. */
  const leftTheRadio = useRef(false);
  /** And where on the page there is nothing over it. */
  const freeRef = useRef<Free | null>(null);
  /** Something they have just put down, and look at once. */
  const glanceRef = useRef<{ x: number; z: number } | null>(null);
  /** Frames the render loop has reported, and who is waiting on the second. */
  const framesDrawn = useRef(0);
  const onDrawn = useRef<(() => void) | null>(null);
  const syncRef = useRef<SyncEngine | null>(null);
  const campsiteIdRef = useRef<string | null>(null);
  /**
   * The code keyring and the scan flow.
   *
   * The keyring starts from whatever this build shipped and whatever this
   * device has cached — both synchronous, both public data — so the very first
   * code somebody types can be refused offline without waiting for anything.
   */
  const keyringRef = useRef<CodeKeyring>(new CodeKeyring([...keysFromBuild(import.meta.env), ...readCachedKeys()]));
  const scanRef = useRef<ScanFlow | null>(null);

  /*
   * The quality tier, held still in a harness build.
   *
   * The harness has no graphics card. It draws a frame in a tenth of a second,
   * which is a device to be given less, so left alone every test would start on
   * one picture and finish on another. It gets `mid` unless it asks for a tier
   * by name, and `?quality=auto` for what a player has: a tier that is guessed
   * at and then put right.
   *
   * Only in a harness build, the same rule the `token` and `ws` parameters
   * follow above and for a related reason: a player who lands on a link with
   * `?quality=high` in it should get the tier their device can actually carry,
   * not the tier the link asked for.
   */
  const pinnedQuality = useMemo<QualityTier | null>(() => {
    if (import.meta.env['VITE_E2E'] !== '1') return null;
    const asked = new URLSearchParams(location.search).get('quality');
    if (asked === 'auto') return null;
    return asked === 'low' || asked === 'high' ? asked : 'mid';
  }, []);
  const [quality, setQuality] = useState<QualityTier>(() => {
    if (pinnedQuality !== null) return pinnedQuality;
    return probeQualityTier({
      deviceMemoryGb: (navigator as { deviceMemory?: number }).deviceMemory,
      hardwareConcurrency: navigator.hardwareConcurrency,
      devicePixelRatio: window.devicePixelRatio,
    });
  });
  const adaptive = useMemo(() => new AdaptiveQuality(quality), []);

  // Publish the player for the inspection harness and the console. The E2E
  // suite asserts on real movement, so it needs the same object the
  // simulation is stepping.
  useEffect(() => {
    const handle = window.__someMore;
    if (handle) {
      handle.player = player;
      handle.walkable = walkable;
      handle.tracks = tracks;
      handle.finds = campground.finds;
      handle.describeHearth = describeHearth;
      handle.describeOffering = describeOffering;
    }
  }, [player, walkable, tracks, campground]);

  // Inject the global stylesheet once.
  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = GLOBAL_CSS;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);

  // Push settings into every PS1 material whenever they change.
  useEffect(() => {
    applyRenderSettings(state.render);
  }, [state.render]);

  // --- Audio -------------------------------------------------------------
  useEffect(() => {
    const bridge = new AudioBridge();
    audioRef.current = bridge;
    return () => bridge.dispose();
  }, []);

  /*
   * What this campsite sounds like.
   *
   * Every environment has had a written soundscape since the catalogue was
   * authored — a wind character and what it moves through, an insect density,
   * how much of the bed is moving water, its reverb space, the level of its
   * quiet floor. The bridge used one hardcoded preset for all of them, so a
   * snowfield with no insects and a canyon with a river in it were the same
   * bed of pine wind.
   */
  useEffect(() => {
    const environment = getEnvironment(state.environmentId);
    if (!environment) return;
    audioRef.current?.setCampsite(environment.id, {
      wind: { ...environment.ambience.wind, usualMs: environment.weather.baseWind },
      waterPresence: environment.ambience.waterPresence,
      reverb: environment.ambience.reverb,
      nightFloorDb: environment.ambience.nightFloorDb,
      ground: environment.scene.ground,
      campsiteSeed: state.campsiteSeed,
    });
  }, [state.environmentId, state.campsiteSeed]);

  // --- Sync ----------------------------------------------------------------
  // Local-first: this establishes an anonymous account and a server-side
  // campsite in the background. Nothing in the ritual waits for it, and a
  // failure means the player carries on with a device-local Passport.
  useEffect(() => {
    const baseUrl = apiBaseUrl();
    const sync = new SyncEngine({ baseUrl: String(baseUrl) });
    syncRef.current = sync;
    void (async () => {
      const environment = getEnvironment(state.environmentId);
      const id = await sync.ensureCampsite(
        environment?.name ?? 'Camp',
        state.environmentId,
        hashSeed(state.campsiteSeed) % 2_147_483_647,
      );
      campsiteIdRef.current = id;
      /*
       * Once a photograph's bytes are somewhere better than `localStorage`,
       * the device stops carrying them — which is what lifts the twenty-four
       * cap off the Passport rather than merely raising it.
       */
      sync.onPhotoUploaded = (localId, remoteId, url) => store.markPhotoUploaded(localId, remoteId, url);
      /*
       * And the campsite's memory goes with it. A place that has met you is
       * device-local until this call: lose the phone and it has never met you.
       * Local-first as everything in `net/` is — a failure returns null and the
       * local memory is left byte-identical, so nobody notices.
       */
      if (id !== null) {
        const merged = await sync.syncCampsiteMemory(id, store.campsiteMemory());
        if (merged !== null) store.applyCampsiteMemory(merged);
      }
      void sync.drain();
    })();

    /*
     * Live ops and the code keyring, after the world is already running.
     *
     * Both are strictly background. The campsite was built from the compiled
     * catalogue and the overlay cache before this component mounted, so
     * everything here is about *next* time — plus the one thing that is safe
     * to change mid-session, which is the weather profile the model rolls
     * against (see `net/overlay.ts`). A failure of any kind leaves a campsite
     * that is identical to the one a player with no signal gets.
     */
    scanRef.current = new ScanFlow(sync.api, {
      keyring: keyringRef.current,
      onRedeemed: (result) => {
        store.recordRedeemedCode({
          id: result.redemption.id,
          awarded: result.awarded,
          batchId: result.batchId,
          redeemedAt: Date.parse(result.redemption.redeemedAt) || Date.now(),
        });
      },
    });

    void (async () => {
      const keys = await sync.api.fetchCodeKeys();
      if (keys.ok) {
        keyringRef.current.add(keys.value.keys);
        writeCachedKeys(keys.value.keys, keys.value.mintingKeyId);
      }
    })();

    void (async () => {
      const { result } = await refreshOverlay({
        environmentId: state.environmentId,
        baseUrl: String(baseUrl),
      });
      const live = liveApplicable(result);
      store.applyLiveContent({
        events: result.events,
        source: result.source,
        ...(live ? { weather: live.weather } : {}),
      });
    })();

    return () => sync.dispose();
  }, [state.environmentId, state.campsiteSeed, store]);

  /* --- A shared campfire -------------------------------------------------
   *
   * Only when a link says so. There is no lobby and no "multiplayer" mode
   * (spec §9): a campsite of one constructs nothing here and keeps calling the
   * simulation directly, which is why single-player behaviour is unchanged
   * rather than merely equivalent. A link with a `fire=` on it opens a socket,
   * and everything downstream — the shared timeline, the people, voice —
   * exists only for the life of that socket.
   *
   * Nothing in the ritual waits for any of it (ARCHITECTURE §1.5). If the
   * socket never opens, or opens and drops, the fire is still lit.
   */
  useEffect(() => {
    const intent = parseJoin(typeof location === 'undefined' ? '' : location.search);
    if (intent === null) return;

    const baseUrl = apiBaseUrl();
    /*
     * `token` and `ws` in the link are for the test harness, which puts two
     * independent players in two browser contexts without either bootstrapping
     * an account. On a public site a bearer token in a URL is a credential
     * anyone who sees the link can use, so they are honoured only in a build
     * that says it is a harness build, and stripped from the address either way.
     */
    const harness = import.meta.env['VITE_E2E'] === '1';
    const token = (harness ? intent.token : undefined) ?? persistedAuthToken();
    if (!harness && (intent.token !== undefined || intent.wsUrl !== undefined) && typeof history !== 'undefined') {
      const url = new URL(location.href);
      url.searchParams.delete('token');
      url.searchParams.delete('ws');
      history.replaceState(history.state, '', url.toString());
    }
    if (token === null) {
      /*
       * A link to somebody's fire, and no way to reach it from here: no
       * account yet, or no service behind this site at all. Said out loud in
       * the channel that does not depend on subtitles being on, because the
       * alternative was an ordinary campsite with no word about the link.
       */
      store.setNotice('No signal, so no way to their fire. This one is your own.');
      return;
    }

    const fire = new Campfire({
      transport: {
        url: (harness ? intent.wsUrl : undefined) ?? realtimeUrl(baseUrl),
        token,
        sessionId: intent.sessionId,
        ...(intent.join === undefined ? {} : { join: intent.join }),
        // The service only knows of a bearing, and that would be through the wood, or across the lake.
        approach: downTheTrail(),
      },
      // Every value here is derived from the session or the environment, so
      // that two clients rebuilding the same world rebuild the same world.
      ritualOptionsFor: (environmentId, sessionOriginMs) => {
        const environment = getEnvironment(environmentId);
        return {
          now: sessionOriginMs,
          skyEpochMs: nightEpoch(new Date(sessionOriginMs), -73),
          ...(environment ? { weatherProfile: environment.weather } : {}),
          ...(environment
            ? {
                world: worldContentFor(environment),
                walkableRadiusM: campsiteRadiusM(environment),
              }
            : {}),
        };
      },
      assists: () => ({
        autoRotate: store.state.accessibility.autoRotate,
        assemblyAssist: store.state.accessibility.assemblyAssist,
      }),
      onAdopt: (shared, seed, environmentId) => store.adoptRitual(shared, seed, environmentId),
      onHint: (line) => store.setNotice(line),
      // Everything the fire says out loud, said in text as well (spec §12). It goes by like any other: see `goesBy`.
      onSubtitle: (line) => store.setSubtitle(line),
      onChange: () => {
        /*
         * Republish the stage as well as nudging React.
         *
         * `setStageFromRitual` is otherwise only called by the render loop when
         * it *observes a transition*, and adopting a shared world swaps the
         * ritual out from under a ref that may already have consumed one. The
         * symptom was a joining player looking at a live campsite with the
         * title card still over it, invited to tap to walk in to a fire they
         * were already sitting at. It is idempotent, so calling it on every
         * campfire event costs a comparison.
         */
        store.setStageFromRitual();
        store.touch();
      },
    });

    bindCampfire(fire);
    store.campfire = fire;
    setCampfire(fire);
    /*
     * The socket opens after the world has drawn, not before it.
     *
     * The first draw compiles every material in the scene, and on a slow
     * device that is a stall of several seconds during which nothing else on
     * the main thread runs — including the handler that answers the socket
     * opening with the join message. The service closes a socket that has
     * not joined within ten seconds, reasonably, so a page whose first frame
     * took eleven was told "no join message arrived" and reached its own
     * campsite alone.
     *
     * This waited two animation frames after mount, on the theory that the
     * stall was in the commit before them. It was not, or not all of it: on a
     * runner with two browsers the guest's first frame took thirteen seconds
     * and the two frames had already gone by. So the gate is now the fact
     * itself — the render loop reporting its second frame, which is after the
     * first one has been drawn — and the transport also asks again if the
     * service gave up waiting (see `joinCameTooLate`).
     */
    let cancelled = false;
    if (framesDrawn.current >= 2) {
      fire.connect();
    } else {
      onDrawn.current = () => {
        if (cancelled) return;
        onDrawn.current = null;
        fire.connect();
      };
    }
    const handle = window.__someMore;
    if (handle) handle.campfire = fire;

    return () => {
      cancelled = true;
      bindCampfire(null);
      store.campfire = null;
      setCampfire(null);
      fire.dispose();
    };
  }, [store]);

  useEffect(() => {
    audioRef.current?.applySettings(state.audio);
  }, [state.audio]);

  /**
   * Folds the night back into this campsite's memory.
   *
   * On a slow cadence rather than every frame: everything it merges is
   * idempotent, and a campsite that remembers you is worth a write every half
   * minute. `pagehide` rather than `unload` because iOS never fires `unload`,
   * and a player who closes the tab from the app switcher is the ordinary
   * case, not the exception.
   */
  useEffect(() => {
    /*
     * The same cadence carries the memory to the service, because the merge is
     * idempotent and a snapshot is cheap. `void` rather than `await`: a slow
     * or missing service must not delay the local write, which is the one that
     * actually keeps the campsite.
     */
    const push = (memory: ReturnType<Store['rememberCampsite']>): void => {
      const campsiteId = campsiteIdRef.current;
      const sync = syncRef.current;
      if (campsiteId === null || sync === null) return;
      void sync.syncCampsiteMemory(campsiteId, memory).then((merged) => {
        if (merged !== null) store.applyCampsiteMemory(merged);
      });
    };
    const timer = setInterval(() => push(store.rememberCampsite()), 30_000);
    const remember = (): void => {
      push(store.rememberCampsite());
    };
    window.addEventListener('pagehide', remember);
    document.addEventListener('visibilitychange', remember);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', remember);
      document.removeEventListener('visibilitychange', remember);
      remember();
    };
  }, [store]);

  const unlockAudio = useCallback(() => {
    if (state.audioReady) return;
    void audioRef.current?.unlock().then((ok: boolean) => {
      if (!ok) return;
      // The campsite layout is the scene's business, so the positions are
      // pushed in from here rather than guessed by the audio engine.
      audioRef.current?.placeEmitters({
        fire: [0, 0.2, 0],
        machine: LAYOUT.machine,
      });
      store.set({ audioReady: true });
    });
  }, [state.audioReady, store]);
  /*
   * A page may be heard once somebody has pressed something, and a browser is
   * particular about which part of that it was: of a mouse it is the button
   * going down, of a finger its being lifted, and of a keyboard any key but
   * Escape. Asked at the wrong one it keeps quiet and says nothing about it. And
   * it was only asked when something was pressed down: whoever had no more than
   * the keys heard nothing all evening, and was shown none of the lines that go
   * with what is heard, and on a phone the whole way in was silent.
   */
  useEffect(() => {
    if (state.audioReady) return;
    const asked = ['pointerdown', 'pointerup', 'click', 'keydown'] as const;
    for (const type of asked) window.addEventListener(type, unlockAudio, true);
    return () => {
      for (const type of asked) window.removeEventListener(type, unlockAudio, true);
    };
  }, [state.audioReady, unlockAudio]);

  // --- Arrival walk ------------------------------------------------------
  /**
   * The walk in, as this campsite's own walk in.
   *
   * Every environment in the catalogue has had a five-beat arrival written for
   * it since the content was authored — the path, the first thing you hear
   * before anything is visible, the first thing that resolves out of the dark,
   * what the ground does underfoot, and the beat where the place is finally
   * *there*. None of it had ever been shown to anybody: twelve campsites, one
   * five-second dolly, the same words on all of them, which were no words.
   *
   * The beats land in order across the walk. `walkSeconds` in the manifest is
   * how long an unhurried walk in would really take — twenty to forty seconds,
   * which is right for a walk and much too long to be made to watch — so the
   * dolly takes a fraction of it, and a second tap skips the rest. Nobody
   * should be held in a title sequence.
   */
  const arrival = useMemo(() => getEnvironment(state.environmentId)?.arrival ?? null, [state.environmentId]);
  /** What nobody would guess about doing something here, by what it is. */
  const tips = useMemo((): Readonly<Record<string, string | undefined>> => getEnvironment(state.environmentId)?.says.tips ?? {}, [state.environmentId]);

  // One thing is said on the way in. See `state/arrival.ts` for why it is one and not five.
  const walkFor = walkMs(arrival, state.render.reducedMotion);
  const wayLine = useMemo(() => {
    const says = getEnvironment(state.environmentId)?.says;
    return says ? saidOnTheWay(says.way, ritual.options.visitIndex) : '';
  }, [state.environmentId, ritual]);

  const [walking, setWalking] = useState(false);

  const beginArrival = useCallback(() => {
    if (arrivingRef.current || ritual.stage !== 'arriving') return;
    arrivingRef.current = true;
    setWalking(true);
    let last = performance.now();
    let walked = 0;
    // One picture takes up no more than a fifth of the walk, so that a stall
    // cannot swallow it. No less than that either: at a quarter of a second
    // each, a device that draws two a second walked in at half the speed.
    const longest = walkFor / 5;
    const tick = () => {
      if (skipArrival.current) arrivalRef.current = 1;
      const now = performance.now();
      walked += Math.min(longest, now - last);
      last = now;
      const t = skipArrival.current ? 1 : Math.min(1, walked / walkFor);
      arrivalRef.current = easeInOut(t);
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        // World places the player at the fireside on the stage change, so
        // every route in lands identically.
        arriveAction(ritual);
        store.touch();
      }
    };
    requestAnimationFrame(tick);
  }, [ritual, store, walkFor]);

  /** Set by a tap during the walk. Nobody is held in a title sequence. */
  const skipArrival = useRef(false);

  /**
   * Throws the stone in hand.
   *
   * The hand is where the player is standing, at chest height, and the bearing
   * is where they are facing — so you throw at the water you are looking at,
   * not at a designated spot.
   */
  const throwHeldStone = useCallback(() => {
    const water = ritual.water;
    if (!water) return;
    const eye = eyePosition(player);
    const held = throwRef.current;
    const thrown = skipStone(
      ritual,
      {
        power: held.power,
        // Elevation comes from where the player is actually looking. Down at
        // the water is a flat throw; up over it is a lob, and the physics
        // punishes a lob exactly as it should.
        elevation: clamp01((player.pitch + 0.24) / 0.62),
        tilt: held.tilt,
        spin: held.spin,
        bearing: player.facing,
      },
      vec3(eye.x, eye.y - 0.22, eye.z),
    );
    if (thrown) audioRef.current?.playFoley('stick');
    store.touch();
  }, [ritual, player, store]);

  /**
   * What is holding the line: a finger on the button, by its number, or a key.
   *
   * Winding in is the one thing here that is held rather than pressed, because
   * the whole of playing a fish is knowing when to stop.
   */
  const winding = useRef<number | 'key' | null>(null);
  useEffect(
    () =>
      onLetGo((was) => {
        for (const held of [winding, dipping]) if (was(held.current)) held.current = null;
      }),
    [],
  );
  const handleWind = useCallback((by: number | 'key' | null) => {
    winding.current = by;
  }, []);

  /**
   * And what is holding a finger in a rock pool, from down beside one: a key, or
   * the button. A finger on the glass does it itself, and goes where it points;
   * these go where they are looking.
   */
  const dipping = useRef<number | 'key' | null>(null);
  const handleDip = useCallback((by: number | 'key' | null) => {
    dipping.current = by;
  }, []);

  /**
   * What is holding the note, the same way, and where on the glass it began.
   *
   * Up from there is higher. It is the one thing here that is slid as it is
   * held, and it goes by how far the thumb has gone and not by where it is: a
   * button in the corner has nothing above it to aim at.
   */
  const calling = useRef<{ readonly by: number | 'key'; readonly fromY: number } | null>(null);
  const handleCall = useCallback(
    (by: number | 'key' | null, fromY = 0) => {
      if (by === null) {
        if (calling.current) {
          stopCalling(ritual);
          stopWhistling(ritual);
        }
        calling.current = null;
      } else if (calling.current === null && callOut(ritual)) {
        calling.current = { by, fromY };
        // What said there was somebody to call to has been taken at its word.
        store.setNotice(null);
      } else if (calling.current === null && blowOnGrass(ritual)) calling.current = { by, fromY };
      store.touch();
    },
    [ritual, store],
  );
  useEffect(() => {
    const slide = (event: PointerEvent) => {
      if (calling.current?.by !== event.pointerId) return;
      const up = calling.current.fromY - event.clientY;
      bendTheCall(ritual, up / SLID_ALL_THE_WAY_PX);
      pullTheBlade(ritual, up / PULLED_ALL_THE_WAY_PX);
    };
    const stop = onLetGo((was) => {
      if (was(calling.current?.by)) handleCall(null);
    });
    window.addEventListener('pointermove', slide, true);
    return () => {
      window.removeEventListener('pointermove', slide, true);
      stop();
    };
  }, [ritual, handleCall]);

  /**
   * What is walking them on along a rail, for somebody who has one finger for
   * it, or a mouse, and where across the glass that began. From there, which
   * way it goes is their weight. Somebody with keys or a pad has all of it in
   * those, and it comes to the same thing.
   */
  const walkingOn = useRef<{ readonly by: number | 'key'; readonly fromX: number } | null>(null);
  const handleWalkOn = useCallback(
    (by: number | 'key' | null, _y = 0, fromX = 0) => {
      walkingOn.current = by === null ? null : (walkingOn.current ?? { by, fromX });
      intentRef.current.move = by === null ? keyboard.intent() : { forward: 1, strafe: 0 };
      store.touch();
    },
    [keyboard, store],
  );
  useEffect(() => {
    const slide = (event: PointerEvent) => {
      const on = walkingOn.current;
      if (on?.by !== event.pointerId) return;
      intentRef.current.move = { forward: 1, strafe: Math.max(-1, Math.min(1, (event.clientX - on.fromX) / LEANT_ALL_THE_WAY_PX)) };
    };
    const stop = onLetGo((was) => {
      if (was(walkingOn.current?.by)) handleWalkOn(null);
    });
    window.addEventListener('pointermove', slide, true);
    return () => {
      window.removeEventListener('pointermove', slide, true);
      stop();
    };
  }, [handleWalkOn]);

  /** And back to the fire, from so far out that nobody wants to hold anything down for all of it. */
  const handleWalkBack = useCallback(() => {
    const fire = walkable.interactables.find(({ id }) => id === 'fire');
    if (fire) Object.assign(intentRef.current, { target: overTo(fire, player, walkable), sit: false });
    store.touch();
  }, [walkable, player, store]);

  /**
   * What has hold of the jaw, or the wings: a key, or a finger, on the button or
   * on the glass. And the finger on the glass, which takes them along with it.
   *
   * The first press puts a hand up. After that a short one makes it something
   * else and a long one works it, and a finger that is off at once was never
   * holding anything: it is only moving them.
   */
  const lastTurned = useRef(0);
  const working = useRef<number | 'key' | null>(null);
  const sliding = useRef<{ readonly by: number; x: number; y: number; far: number } | null>(null);
  const handleHands = useCallback(
    (by: number | 'key' | null, meant = true) => {
      const { shadowPlay } = ritual;
      if (!shadowPlay) return;
      if (by === null) {
        if (working.current !== null) stopWorking(shadowPlay, meant);
        working.current = null;
      } else if (shadowPlay.being === null) {
        // What was said about the evening has been taken at its word.
        if (putHandsUp(ritual)) store.setNotice(null);
      } else if (working.current === null) {
        working.current = by;
        workHands(shadowPlay);
      }
      store.touch();
    },
    [ritual, store],
  );
  useEffect(
    () =>
      onLetGo((was, event) => {
        if (was(working.current)) handleHands(null, event.type === 'pointerup');
        if (was(sliding.current?.by)) sliding.current = null;
      }),
    [handleHands],
  );

  /**
   * A finger over the gap they have an ear to: a key, or the button, or one that
   * has been kept still on the glass. And the one on the glass, which has hold of
   * the stones and takes them along with it.
   */
  const covering = useRef<number | 'key' | null>(null);
  const leaning = useRef<{ readonly by: number; readonly since: number; readonly from: { readonly x: number; readonly y: number }; x: number; y: number; slid: boolean; readonly pull: Pull } | null>(null);
  const handleOver = useCallback(
    (by: number | 'key' | null) => {
      if (by === null) {
        covering.current = null;
        fingerOverGap(ritual, false);
      } else if (covering.current === null && isListening(ritual)) {
        covering.current = by;
        fingerOverGap(ritual, true);
      }
      store.touch();
    },
    [ritual, store],
  );

  /** Back through the book, or on, a page or a pair of them at a time. */
  const handleTurn = useCallback(
    (by: 1 | -1) => {
      if (ritual.register && turnPage(ritual.register, by)) store.touch();
    },
    [ritual, store],
  );

  /** The whole of the rod, a press at a time: take it, cast, strike, put the fish back. */
  const handleRod = useCallback(() => {
    switch (ritual.fishing.phase) {
      case 'stowed':
        // It takes both hands. The stone goes back where it came from.
        dropStone(ritual.skipping);
        takeFishingRod(ritual);
        store.report(seen('you pick up the rod'));
        break;
      case 'nibble':
        strikeLine(ritual);
        break;
      case 'landed':
        releaseCatch(ritual);
        break;
      case 'playing':
      case 'casting':
        break;
      default:
        if (castLine(ritual, 0.55, player.facing)) audioRef.current?.playFoley('stick');
        else store.report('the water is too far off from here');
    }
    store.touch();
  }, [ritual, player, store]);
  const handleStowRod = useCallback(() => {
    stowFishingRod(ritual);
    store.report(seen('you lean the rod back on the bank'));
    store.touch();
  }, [ritual, store]);

  /** The torch: off the log, on and off, and back from behind the sheet if that is where they stood it. */
  const handleTorch = useCallback(() => {
    const { torch, mothSheet } = ritual;
    if (torch.stood && !(mothSheet && canReachSheet(mothSheet, player))) store.report('you left it behind the sheet');
    else {
      const [held, stood] = [torch.held, torch.stood !== null];
      if (held) toggleTorch(ritual);
      else takeTorchFromLog(ritual);
      store.report(seen(held ? describeTorch(torch) : stood ? 'you take the torch back' : 'you pick the torch up off the log'));
      audioRef.current?.playFoley('stick');
    }
    store.touch();
  }, [ritual, player, store]);

  /** Acts on one named thing, by id. The world offers; it never menus. */
  const useReach = useCallback((id: string) => {
    /*
     * Somewhere there is wood.
     *
     * Checked before the switch because the places are named by the campsite
     * rather than by this file: which patches exist, where they are and what
     * is at them all come out of the catalogue's own fuel profile.
     */
    /*
     * One of the named things at this campsite.
     *
     * Same shape as the firewood: what it is comes from the catalogue, and it
     * says so the first time you come to it. Checked before the switch below
     * because which ones exist is decided by the environment and not by this
     * file.
     */
    /*
     * Crouching over one of the campsite's small things — and standing up.
     *
     * A latch rather than a press, because `stepDiscovery` wants the
     * `inspecting` condition held continuously for five to twelve seconds and
     * drains it at one and a half times that rate when it lapses. Setting it
     * for one frame on a tap would find nothing, ever, and would have looked
     * exactly like a working feature.
     *
     * The ref is what World writes into presence every step; this only
     * decides which thing, and pressing again straightens you up.
     */
    if (id.startsWith('look:')) {
      const secretId = id.slice(5);
      const climbs = walkable.interactables.some((one) => one.id === id && one.climbs);
      if (inspectingRef.current === secretId) {
        inspectingRef.current = null;
        stopLooking(ritual);
        store.report(seen(climbs ? 'you climb down' : 'you straighten up'));
        return;
      }
      if (climbs && !canClimb(ritual)) {
        store.report(seen('your hands are full'));
        return;
      }
      const curio = lookCloser(ritual, secretId);
      if (!curio) return;
      inspectingRef.current = secretId;
      store.report(seen(`you ${climbs ? 'climb up to' : 'look closely at'} ${midSentence(curio.label)}${curio.reads ? `: ${curio.reads}` : ''}`));
      // On a ladder it is their boots that are heard.
      if (!climbs) audioRef.current?.playFoley('stick');
      store.touch();
      return;
    }

    // Getting down to a rock pool, and up again. The same latch.
    if (poolNamed(ritual, id) !== null) {
      const up = inspectingRef.current === id;
      inspectingRef.current = up ? null : id;
      store.report(seen(up ? 'you straighten up' : 'you get down beside it'));
      audioRef.current?.playFootstep('gravel', 0.5);
      store.touch();
      return;
    }

    /*
     * Walking out.
     *
     * The night is folded into this campsite's memory first, and then the
     * page is reloaded into the next one. A reload rather than an in-place
     * swap because leaving genuinely is a boot: the live-ops overlay, the
     * server campsite registration and the SM-01's introduction all happen
     * once at module scope, and a world rebuilt around them mid-session
     * would be a world where three things quietly still belonged to the
     * campsite you left. Fading out as you walk up a trail is the one moment
     * in this product where a reload is not a seam.
     */
    if (id === 'trailhead') {
      const next = nextCampsite(
        rootSeed(() => state.campsiteSeed),
        store.foundEnvironments(),
        state.environmentId,
      );
      settleAt(next);
      store.report(seen('you walk back up the trail'));
      audioRef.current?.playFoley('stick');
      /*
       * The interval and `pagehide` both fold the night away, and this is the
       * one path that leaves deliberately — so it writes locally now rather
       * than relying on the browser to fire an event during a navigation.
       * The service half is best-effort and is not waited on: a campsite you
       * walked out of is kept whether or not there is any signal.
       */
      const memory = store.rememberCampsite();
      const campsiteId = campsiteIdRef.current;
      if (campsiteId !== null) void syncRef.current?.syncCampsiteMemory(campsiteId, memory);
      window.setTimeout(() => location.assign(location.pathname), 900);
      return;
    }

    if (id === GET_UP.id) {
      putHandsDown(ritual);
      store.touch();
      return;
    }

    // The book out of the tin, once they have been told what it is, and back in it.
    if (id === PUT_BACK.id) {
      putBackRegister(ritual);
      store.touch();
      return;
    }
    if (id === registerId(ritual) && ritual.landmarks.some((one) => one.id === id && one.introduced)) {
      // What was said about the tin has been taken at its word.
      if (takeOutRegister(ritual)) store.setNotice(null);
      store.touch();
      return;
    }

    // An ear to the wall, and away from it again.
    if (id === STRAIGHTEN_UP.id) {
      leaveTheWall(ritual);
      store.touch();
      return;
    }
    if (id === wallId(ritual) && ritual.landmarks.some((one) => one.id === id && one.introduced)) {
      if (listenAtWall(ritual)) store.setNotice(null);
      store.touch();
      return;
    }

    /*
     * Into the box, and out of it.
     *
     * The first time they come to it, it says what it is, as everything here
     * does. After that it is something to get into.
     */
    const { soak } = ritual;
    if (soak && id === tubId(ritual) && (player.climb || ritual.landmarks.some((one) => one.id === id && one.introduced))) {
      if (player.climb) {
        if (player.climb.out) return;
        if (ritual.stargazing.posture === 'reclined') lieBack(ritual, false);
        climbOut(player);
        standFromSeat(ritual);
      } else {
        const not = whyNotGetIn(soak);
        if (not) store.report(not);
        else {
          const ground = terrainHeight(soak.x, soak.z, walkable.seed, walkable.amplitude, walkable.basin);
          climbIn(player, id, seatInTub(soak, ground));
          sitOnSeat(ritual, id);
        }
      }
      store.touch();
      return;
    }

    /*
     * The sheet, which there is always one more thing to do to: hang it, put a
     * light behind it, put your nose to it, and step back.
     */
    if (id === sheetId(ritual) && ritual.landmarks.some((one) => one.id === id && one.introduced)) {
      switch (nextAtSheet(ritual, inspectingRef.current === id)) {
        case 'hang it':
          hangSheet(ritual.mothSheet!);
          break;
        case 'stand the torch':
          standTorchBehindSheet(ritual);
          break;
        case 'look closer':
          inspectingRef.current = id;
          store.report(seen('you put your nose to it'));
          break;
        case 'step back':
          inspectingRef.current = null;
          store.report(seen('you step back from it'));
          break;
      }
      store.touch();
      return;
    }

    const met = visitLandmark(ritual, id);
    if (met) {
      if (!store.tell(id, met.telling ? inTurns(met.telling) : [])) store.report(seen(met.label));
      audioRef.current?.playFoley('stick');
      store.touch();
      return;
    }
    if (patchAt(ritual.gathering, id)) {
      const result = gatherFuel(ritual, id);
      if (result.full) {
        store.setNotice('Your arms are full. Take it back to the fire first.');
      } else if (result.empty) {
        store.setNotice('Nothing left here worth carrying.');
      } else if (result.taken) {
        audioRef.current?.playFoley('stick');
        // The catalogue's own line about this place, once, the first time you
        // take anything from it. After that there is what is in your arms to look at.
        if (result.introduction) store.setNotice(result.introduction);
        else store.report(seen(describeArmful(ritual.gathering)));
      }
      store.touch();
      return;
    }
    switch (id) {
      case 'woodpile': {
        const environment = getEnvironment(state.environmentId);
        const woodId = environment?.fuel.sources[0]?.woodId ?? 'oak';
        tendFire(ritual, { type: 'add-log', woodId });
        audioRef.current?.playFoley('stick');
        break;
      }
      case 'fire':
        /*
         * Hands full of wood means putting wood on. Hands empty means poking
         * the coals. Same reach, same gesture, and no mode anywhere: what you
         * are holding decides what touching a fire means, which is true of
         * fires and true of hands.
         */
        if (ritual.gathering.armful.length > 0) {
          layFuel(ritual);
          audioRef.current?.playFoley('stick');
          store.report(seen(describeArmful(ritual.gathering)));
        } else if (ritual.fire.flame <= 0.02 && ritual.fire.emberMass <= 0.03) {
          /*
           * A pit with nothing in it. Raking does nothing here — there is
           * nothing under the ash to uncover — so the same reach puts a light
           * to whatever has been laid instead.
           *
           * The answer is said plainly either way. A strike that does not take
           * is the most confusing thing this verb can do, and the difference
           * between "there is nothing dry in there" and "it did not catch this
           * time" is the difference between going to look for better tinder
           * and simply trying again.
           */
          /*
           * Read the bed, not the flame.
           *
           * `strikeSpark` puts heat into the coals and lights the tinder; the
           * flame itself is computed by `stepFire` and is still exactly what
           * it was until the next step runs. Comparing flame here reported
           * "the light does not take" over a fire visibly going up.
           */
          const before = ritual.fire.emberTemp;
          tendFire(ritual, { type: 'strike' });
          const tinder = ritual.fire.logs.some((log) => log.grade === 'tinder' && log.mass > 0);
          if (!tinder) {
            store.setNotice('It wants something fine and dry to start it.');
          } else if (ritual.fire.emberTemp > before + 1) {
            audioRef.current?.playFoley('stick');
            store.setNotice('Feed it while it is hungry.');
          } else {
            store.setNotice('The light does not take. Damp, probably.');
          }
        } else {
          tendFire(ritual, { type: 'rake' });
        }
        break;
      case 'marshmallows':
        // Offered by day as well, because the tin is there by day as well: so
        // it says when, rather than doing nothing and leaving you to guess.
        if (ritual.nightOver) store.setNotice(describeTooEarly());
        else if (ritual.stage === 'at-fire' || ritual.stage === 'after') beginRoastingAction(ritual);
        break;
      case 'machine':
        if (ritual.stage === 'machine') {
          operateMachine(ritual, { type: 'load' });
        } else if (ritual.stage === 'at-fire' || ritual.stage === 'after') {
          // Somebody put one in and went home. From here on it goes as one of their own would.
          if (isLeftInIt(ritual)) {
            takeOver();
            break;
          }
          /*
           * What this site's unit is like, a sentence each time you ask, until
           * it has all been said.
           *
           * The catalogue writes a line about every campsite's SM-01 — the
           * concrete pad older than the machine, the damp in the door gasket
           * that means the first close of the night rarely takes — and it went
           * nowhere. Recognising a unit is the whole point of it being
           * serialised, worn and quirky (§3.5), and you cannot recognise
           * something nobody ever described to you.
           */
          const note = ritual.options.world.machine?.flavourNote;
          if (store.tell('machine', note ? inTurns(note) : [])) break;
          // And then there is having a look in it, which a mouse could do and nothing else.
          operateMachine(ritual, { type: canPerform(ritual.machine, 'close-door') ? 'close-door' : 'open-door' });
        }
        break;
      case 'log-seat':
        // Sitting down is the least flashy thing here and possibly the most
        // important: it is the strongest generator of stillness in the
        // product, which is what the wildlife and the discovery models read.
        intentRef.current.sit = !player.seated;
        if (player.seated) standFromSeat(ritual);
        else sitOnSeat(ritual, 'log-seat');
        break;
      case 'rail':
        if (isUp(ritual.rail)) stepOffRail(ritual);
        else stepUpOnRail(ritual);
        break;
      case CHAIR.id:
        intentRef.current.sit = !player.seated;
        if (player.seated) standFromSeat(ritual);
        else sitOnSeat(ritual, CHAIR.id);
        break;
      case 'torch':
        handleTorch();
        break;
      case 'stones': {
        const stone = takeStone(ritual);
        if (stone) store.report(seen(stone.note));
        break;
      }
      case 'water-edge':
        // Standing at the water with a stone in hand, the thing to do is throw
        // it. With nothing in hand, you reach down for one.
        if (ritual.skipping.held) throwHeldStone();
        else {
          const stone = takeStone(ritual);
          if (stone) store.report(seen(stone.note));
        }
        break;
      case 'rod':
        handleRod();
        break;
      case 'radio':
        if (leftTheRadio.current) break;
        // A hand on it switches it on. Nobody crouches over a dead radio.
        if (!ritual.radio.on) toggleRadio(ritual, true);
        store.setOverlay('radio');
        audioRef.current?.playFoley('stick');
        break;
      case OTHER_SET:
        // There is the one key on it that anybody would press.
        audioRef.current?.page('press');
        store.report(seen(toggleOtherSet(ritual) ? 'The other radio is on' : 'The other radio is off'));
        break;
      default:
        break;
    }
    store.touch();
  }, [player, walkable, ritual, state.environmentId, store, throwHeldStone, handleRod, handleTorch]);

  useEffect(() => {
    if (window.__someMore) window.__someMore.use = useReach;
  }, [useReach]);

  /** The plug, by its chain: up and over the side, or back in the hole. */
  const handlePlug = useCallback(() => {
    const { soak } = ritual;
    if (!soak || !canReachTub(soak, player)) return;
    pullPlug(soak);
    store.touch();
  }, [ritual, player, store]);

  /** Acts on whatever is within reach: the reach button and the reach key. */
  const handleUse = useCallback(() => {
    // With a hand on the radio, that is what the button and the key let go of: where it is, or where they are, if they have it with them.
    if (store.state.overlay === 'radio') {
      if (ritual.radio.stands === null) {
        const at = placeForRadio(player, walkable, ritual.radio.home);
        if (!at) {
          store.setNotice('There is no room to put it down here.');
          return;
        }
        // Somebody who was on their way somewhere stops to do that.
        delete intentRef.current.target;
        player.moveTarget = player.goingTo = null;
        putRadioDown(ritual, at);
        audioRef.current?.playFoley('stick');
      }
      store.setOverlay('none');
      return;
    }
    const target = offered(ritual, player, walkable);
    if (target) useReach(target.id);
  }, [ritual, player, walkable, store, useReach]);

  /** The radio's own small button, and its key. With a hand on it, it comes along with them. And once it has, this is what puts a hand on it. */
  const handleRadio = useCallback(() => {
    if (store.state.overlay === 'radio') {
      if (ritual.radio.stands !== null) {
        takeRadio(ritual);
        audioRef.current?.playFoley('stick');
      }
      store.setOverlay('none');
    } else if (ritual.radio.stands === null && canWorkRadio(ritual)) {
      if (!ritual.radio.on) toggleRadio(ritual, true);
      store.setOverlay('radio');
    }
  }, [ritual, store]);
  // And nobody has a hand on it who has gone on to something that wants them both.
  const letsGoOfIt = isAnchored(state.stage) || state.stage === 'arriving' || (ritual.radio.stands === null && !canWorkRadio(ritual));
  useEffect(() => {
    if (letsGoOfIt && store.state.overlay === 'radio') store.setOverlay('none');
  }, [letsGoOfIt, store]);

  /*
   * The acts that had no way in except a key.
   *
   * Lying back, raising the binoculars, narrowing the torch and asking what
   * is around you were bound to c, v, g and q and to nothing else, so a phone
   * or mouse player could sit, hold the torch and pick up a stone and never
   * once do any of these. The same intents the keys reach, offered on screen
   * when they apply.
   */
  /** Whether they were on the log when they lay back, or on their feet. */
  const satBefore = useRef(false);
  const handleLieBack = useCallback(() => {
    const reclined = ritual.stargazing.posture !== 'reclined';
    // Nobody lies down on a ladder, and from down at something small they get up first.
    if (reclined && ritual.presence.onLadder) return;
    if (reclined && ritual.looking !== null) {
      inspectingRef.current = null;
      stopLooking(ritual);
    }
    lieBack(ritual, reclined);
    // And getting up puts them back the way they were. It used to leave them
    // sitting on the ground, where nothing offers "Stand up".
    if (reclined) satBefore.current = intentRef.current.sit === true;
    intentRef.current.sit = reclined || satBefore.current;
    store.touch();
  }, [ritual, store]);
  const handleBinoculars = useCallback(() => {
    raiseBinoculars(ritual, !ritual.stargazing.binoculars);
    store.touch();
  }, [ritual, store]);
  const handleTorchFocus = useCallback(() => {
    if (!ritual.torch.held) return;
    twistTorchHead(ritual);
    store.report(seen(describeTorch(ritual.torch)));
    store.touch();
  }, [ritual, store]);
  const handleSurvey = useCallback(() => {
    // The store's own copy, since a key is listened for with whatever was so when that began.
    if (store.state.survey !== null) store.setSurvey(null);
    else store.setSurvey(surveySurroundings(ritual, player, walkable, { places: ritual.presence.places }), waysFrom(ritual, player, walkable));
  }, [ritual, player, walkable, store]);

  // --- Pointer handling --------------------------------------------------
  const dragging = useRef(false);
  /**
   * The finger that is on the world.
   *
   * Every finger's movement arrives here, and one controller was given all of
   * it: walking with the left thumb and looking with the right measured each
   * from where the other was, and threw the view round by a third of a turn at
   * a time.
   */
  const hand = useRef<number | null>(null);

  /*
   * How far the stick has been pulled back, for the guidance line only.
   *
   * Kept out of the store: it changes on every pointer move of a drag, and the
   * store notifies every subscriber. The ref is what the guard reads so a
   * render only happens when the *rounded* value moves — which is roughly ten
   * times across a whole pull rather than once per pointer event.
   */
  const [withdraw, setWithdraw] = useState(0);
  const withdrawRef = useRef(0);
  const reportWithdraw = useCallback((value: number) => {
    const rounded = Math.round(value * 10) / 10;
    if (rounded === withdrawRef.current) return;
    withdrawRef.current = rounded;
    setWithdraw(rounded);
  }, []);

  /*
   * Taking the marshmallow off the fire.
   *
   * Above the pointer handlers because they call it: the pull that carries the
   * stick to the plate is a drag, not a button, so this is now part of the
   * interaction rather than something the HUD does afterwards.
   */
  const handleFinishRoasting = useCallback(() => {
    reportWithdraw(0);
    // One that has dropped off wants another, and by daylight there is not another to be had.
    if (ritual.marshmallow.fallen && ritual.nightOver) store.setNotice(describeTooEarly());
    finishRoasting(ritual);
    store.touch();
  }, [ritual, store, reportWithdraw]);

  /**
   * Set by the fire pit while a piece of fuel is being dragged.
   *
   * The pit's own handlers run first — they are native listeners on the canvas
   * and these are React handlers on the element around it — so by the time a
   * pointer event reaches here, this already says whether the gesture belongs
   * to the wood.
   */
  const grabbedFuel = useRef<string | null>(null);
  /** And whether it was on the SM-01, which stands in the way of the ground behind it. */
  const onTheMachine = useRef(false);
  /** Or on the s'more in their hand, which is in the way of the ground as well. */
  const onTheSmore = useRef<{ side: number; pointerId: number } | null>(null);

  /** Stages where the fire is the thing in front of you and your hands are free. */
  const FIRESIDE_STAGES: ReadonlySet<string> = new Set(['at-fire', 'roasting', 'after']);

  /** What is on the stump under a point on the page: a piece being carried, or the top of the stack. */
  const findOnStump = useCallback(
    (clientX: number, clientY: number, held = 1) => {
      const renderer = rendererRef.current;
      if (!renderer) return null;
      const { left, top, width, height } = renderer.gl.domElement.getBoundingClientRect();
      const ndcX = ((clientX - left) / width) * 2 - 1;
      const ndcY = 1 - ((clientY - top) / height) * 2;
      return onBench(renderer.camera, ndcX, ndcY, stackTop(ritual.assembly) + CARRIED_UP * held);
    },
    [ritual],
  );
  const carryPiece = useCallback(
    (clientX: number, clientY: number) => {
      const to = bench.move(clientX, clientY, ritual.assembly, findOnStump);
      if (to) moveComponent(ritual, vec3(to.x, LOWERED, to.z), ritual.assembly.heldRotation);
    },
    [bench, ritual, findOnStump],
  );
  const setPieceDown = useCallback(() => {
    const kind = ritual.assembly.heldKind;
    if (kind === null) return;
    placeComponent(ritual);
    audioRef.current?.playFoley(kind === 'graham-top' ? 'squish' : 'graham-snap');
    store.touch();
  }, [ritual, store]);

  const onPointerDown = useCallback(
    (event: React.PointerEvent) => {
      if (isAPage(state.overlay)) return;
      // By a press on the world, and not by one on a button: with the keys in
      // one hand nearly everybody has a mouse in the other for those. Two of
      // them are on the screen for the keys alone, and went from under the press.
      if (event.target === rendererRef.current?.gl.domElement) store.setControls('pointer');

      if (ritual.stage === 'arriving') {
        if (arrivingRef.current) skipArrival.current = true;
        else beginArrival();
        return;
      }

      // A piece of wood in hand. The drag belongs to the fire.
      if (grabbedFuel.current !== null) return;

      /*
       * A press that landed on a control is not a press on the world.
       *
       * These handlers sit on the element wrapping both the canvas and the
       * HUD, so every press on the reach prompt, the drawn thumb pad or a
       * corner button also arrived here as a press on the campsite — and a
       * press that lifts without travelling is a tap, which walks you to
       * whatever ground is under it. Pressing "Put a light to it" therefore
       * struck the match *and* set off toward a point a metre and a half
       * ahead, and by the time you got there the prompt under your thumb was
       * "Take a log", because the woodpile had come into reach and the fire
       * had gone out of it. Eight presses later there were eight logs in a
       * cold pit and no second match. Reported as a flake in the fire suite;
       * it is the interface walking away from the thing it just offered.
       *
       * The HUD already means this — its root is `pointerEvents: 'none'` and
       * only the controls themselves turn it back on. What it had no way to
       * say is that the press stops at the control.
       */
      if (event.target !== rendererRef.current?.gl.domElement) return;
      // One finger has the world at a time. `isPrimary` is a hand that has
      // just come back to an untouched screen, whatever we thought was down.
      if (hand.current !== null && hand.current !== event.pointerId && !event.isPrimary) return;
      hand.current = event.pointerId;

      // With an ear to the wall, it is the stones that they have hold of.
      if (isListening(ritual)) {
        const [x, y] = [event.clientX, event.clientY];
        leaning.current = { by: event.pointerId, since: performance.now(), from: { x, y }, x, y, slid: false, pull: { along: 0, up: 0, at: 0 } };
        (event.target as Element).setPointerCapture?.(event.pointerId);
        return;
      }

      // With their hands up to the fire, that is where those are.
      if (ritual.shadowPlay?.being) {
        sliding.current = { by: event.pointerId, x: event.clientX, y: event.clientY, far: 0 };
        handleHands(event.pointerId);
        (event.target as Element).setPointerCapture?.(event.pointerId);
        return;
      }

      // On the stump, with a s'more to build: the press is a hand on a piece.
      // Anywhere else it is still looking round, or walking off.
      if (ritual.stage === 'assembling') {
        if (bench.isOther(event.pointerId)) return;
        const holding = ritual.assembly.heldKind !== null;
        const touch = event.pointerType === 'touch';
        if (atTheStump(player) && bench.begin(event.pointerId, event.clientX, event.clientY, touch, holding, findOnStump)) {
          if (!holding) holdComponent(ritual);
          carryPiece(event.clientX, event.clientY);
          store.touch();
          (event.target as Element).setPointerCapture?.(event.pointerId);
          return;
        }
      }

      // A stone in hand at the water's edge: the drag *is* the throw. It
      // takes priority over looking and walking, the same way the roasting
      // drag takes priority once there is a marshmallow on the stick.
      if (!isAnchored(ritual.stage) && ritual.skipping.held && atTheWater(reach)) {
        throwGesture.current = {
          x0: event.clientX,
          y0: event.clientY,
          lastX: event.clientX,
          lastAt: event.timeStamp,
          flick: 0,
        };
        (event.target as Element).setPointerCapture?.(event.pointerId);
        return;
      }

      // Exploring: one finger serves both looking and walking. The gesture
      // stays undecided until it either travels (look) or lifts (tap).
      if (!isAnchored(ritual.stage)) {
        /*
         * The old floating joystick, only where there is no drawn pad.
         *
         * They are two answers to one question and they write to the same
         * movement intent: with both live, a canvas drag and a thumb on the
         * pad take turns overwriting each other, and letting go of one leaves
         * whatever the other last said standing. The drawn pad wins wherever
         * it exists, because a control you can see beats one you cannot.
         */
        const biting = onTheSmore.current?.pointerId === event.pointerId;
        movement.useJoystick = state.accessibility.virtualJoystick && !coarsePointer && !biting;
        // When the finger came down, and not when there was time to hear about it. On
        // something slow a picture can take longer than anybody's tap.
        movement.begin(event.clientX, event.clientY, event.timeStamp);
        (event.target as Element).setPointerCapture?.(event.pointerId);
        return;
      }
      if (ritual.stage === 'roasting') {
        dragging.current = true;
        roastControl.begin(event.clientX, event.clientY);
        blowDetector.reset();
        (event.target as Element).setPointerCapture?.(event.pointerId);
      }
    },
    [state.overlay, ritual, roastControl, blowDetector, beginArrival, store, reach, bench, player, findOnStump, carryPiece, handleHands],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent) => {
      if (grabbedFuel.current !== null) return;
      const gesture = throwGesture.current;
      if (gesture) {
        // Pull back for power, across for how the stone is cocked in the hand.
        const held = throwRef.current;
        held.power = clamp01((event.clientY - gesture.y0) / 190);
        held.tilt = clamp01(0.36 + (event.clientX - gesture.x0) / 420);
        // Spin is a flick, so it is measured from speed rather than distance —
        // which is what it is in a real hand.
        const now = event.timeStamp;
        const dt = Math.max(1, now - gesture.lastAt);
        const speed = Math.abs(event.clientX - gesture.lastX) / dt;
        gesture.flick = Math.max(gesture.flick * 0.86, speed);
        gesture.lastX = event.clientX;
        gesture.lastAt = now;
        held.spin = clamp01(gesture.flick / 1.6);
        return;
      }
      if (ritual.stage === 'assembling') {
        if (bench.isOther(event.pointerId)) return;
        // A mouse has it whether or not a button is down, once it is picked up.
        const following = event.pointerType === 'mouse' && event.buttons === 0 && atTheStump(player);
        if (bench.pressed || (following && ritual.assembly.heldKind !== null)) {
          carryPiece(event.clientX, event.clientY);
          return;
        }
      }
      if (hand.current !== null && hand.current !== event.pointerId) return;
      const lean = leaning.current;
      if (lean && ritual.listening) {
        // One that is over a gap goes further before it has let go of that, as nobody's is ever quite still.
        const over = covering.current === lean.by;
        const off = Math.hypot(event.clientX - lean.from.x, event.clientY - lean.from.y);
        if (!lean.slid && off < (over ? 3 * SLIPS_PX : SLIPS_PX)) return;
        if (lean.slid) {
          const { innerWidth, innerHeight } = window;
          const by = pulledBy(event.clientX - lean.x, event.clientY - lean.y, innerHeight, innerWidth / innerHeight);
          moveEar(ritual.listening, by.along, by.up);
          pullsOn(lean.pull, by, performance.now() / 1000);
        } else {
          if (over) handleOver(null);
          lean.pull.at = performance.now() / 1000;
        }
        Object.assign(lean, { x: event.clientX, y: event.clientY, slid: true });
        return;
      }
      const slide = sliding.current;
      if (slide && ritual.shadowPlay) {
        const [dx, dy] = [event.clientX - slide.x, event.clientY - slide.y];
        const was = slide.far;
        Object.assign(slide, { x: event.clientX, y: event.clientY, far: was + Math.hypot(dx, dy) });
        if (slide.far < SLIPS_PX) return;
        if (was < SLIPS_PX && working.current === slide.by && (ritual.shadowPlay.heldS ?? 0) < PRESS_S) handleHands(null, false);
        const { innerWidth, innerHeight } = window;
        const by = (px: number): number => draggedBy(px, innerHeight, innerWidth / innerHeight);
        moveHands(ritual.shadowPlay, by(dx), -by(dy));
        return;
      }
      if (!isAnchored(ritual.stage) && ritual.stage !== 'arriving') {
        const look = movement.move(event.clientX, event.clientY);
        if (look) {
          // There can be several of these for one picture, and each says only how far since the last.
          const { yaw, pitch } = intentRef.current.look ?? NO_LOOK;
          intentRef.current.look = { yaw: yaw + look.yaw, pitch: pitch + look.pitch };
        }
        if (movement.gesture === 'joystick') intentRef.current.move = movement.joystick();
        return;
      }
      if (!dragging.current) return;
      if (ritual.stage === 'roasting') {
        roastControl.move(event.clientX, event.clientY);
        // Pulled all the way back past the fire: it is off the heat and on its
        // way to the plate. See `withdrawToPlate` — this used to be a button.
        if (roastControl.withdrawProgress >= 1) {
          roastControl.resetWithdraw();
          roastControl.end();
          dragging.current = false;
          handleFinishRoasting();
          return;
        }
        reportWithdraw(roastControl.withdrawProgress);
        // A shake while it is alight blows it out — no microphone required.
        if (ritual.marshmallow.burning && blowDetector.sample(event.clientX, event.timeStamp)) {
          if (blowOutMarshmallow(ritual)) {
            audioRef.current?.playFoley('blow-out');
            store.touch();
          }
        }
      }
    },
    [ritual, roastControl, blowDetector, store, handleFinishRoasting, reportWithdraw, bench, player, carryPiece, handleHands, handleOver],
  );

  const handleBite = useCallback(
    (position: number) => {
      takeBiteAction(ritual, position);
      audioRef.current?.playFoley('bite');
      // Cold enough, and the chocolate goes with a crack of its own.
      if (ritual.bite.fracturedThisBite) audioRef.current?.playFoley('chocolate-fracture');
      if (state.accessibility.haptics && typeof navigator.vibrate === 'function') navigator.vibrate(18);
      store.touch();
    },
    [ritual, state.accessibility.haptics, store],
  );

  /** What to do about a tap on the world, and one that is waiting for whatever was pressed to hear about it. */
  const tapOn = useRef<(x: number, y: number, onMachine: boolean) => void>(() => undefined);
  const tapped = useMemo(() => new UntilClick(), []);

  const onPointerUp = useCallback((event: React.PointerEvent) => {
    if (hand.current !== null && hand.current !== event.pointerId) return;
    hand.current = null;
    // Whatever the press turns out to have been, the next one starts clean.
    const pressedMachine = onTheMachine.current;
    onTheMachine.current = false;
    const mouthful = onTheSmore.current?.pointerId === event.pointerId ? onTheSmore.current : null;
    onTheSmore.current = null;
    if (throwGesture.current) {
      throwGesture.current = null;
      throwHeldStone();
      return;
    }
    if (bench.isOther(event.pointerId)) return;
    if (bench.pressed) {
      if (event.type === 'pointercancel') bench.cancel();
      else if (bench.end()) setPieceDown();
      return;
    }
    if (!isAnchored(ritual.stage) && ritual.stage !== 'arriving') {
      const wasJoystick = movement.gesture === 'joystick';
      const { still } = movement;
      const tap = movement.end(event.timeStamp);
      if (wasJoystick) intentRef.current.move = { forward: 0, strafe: 0 };
      /*
       * A press on what is in their hand is a bite, and that is all it is.
       *
       * It was a tap on the ground behind it as well, so every mouthful sent
       * them off for a walk, and the next one was aimed at a s'more swinging
       * about in the hand of somebody walking. Decided by where the press
       * landed, because by the time it lifts the s'more has moved.
       */
      if (mouthful) {
        if (still && event.type !== 'pointercancel') handleBite(mouthful.side);
        return;
      }
      if (tap) tapped.keep(() => tapOn.current(tap.x, tap.y, pressedMachine), event.isPrimary);
      return;
    }
    if (!dragging.current) return;
    dragging.current = false;
    roastControl.end();
  }, [ritual, roastControl, throwHeldStone, bench, setPieceDown, handleBite, tapped]);

  /*
   * Setting the s'more down and walking away from it.
   *
   * Where it goes is the player's: they walked there, and where they put it is
   * where something has to come to get it. Somebody who wants an animal to
   * come right in to the firelight can leave it by the pit; somebody who would
   * rather watch from a distance can leave it at the edge of the clearing.
   * That is a real choice about how close you want something wild to come.
   *
   * Where they are looking, and as near to it as there is room (`setDownSpot`).
   * Their head goes down after it, because from there a level look has it just
   * under the bottom of the picture.
   *
   * This and taking it out are declared up here, and not with the other
   * actions, because the keyboard effect below closes over both and a
   * dependency array cannot name a `const` declared after it.
   */
  const handleLeaveSandwich = useCallback(() => {
    const { x, z } = setDownSpot(player, walkable);
    if (!leaveSandwichAction(ritual, x, z)) return;
    glanceRef.current = { x, z };
    store.report(seen('you set it down on the ground and step back from it'));
    audioRef.current?.playFoley('stick');
    store.touch();
  }, [ritual, player, store, walkable]);

  const handleTakeSandwich = useCallback(() => {
    takeSandwichAction(ritual);
    store.touch();
  }, [ritual, store]);

  // --- Keyboard ----------------------------------------------------------
  useEffect(() => {
    /** The arrows turn their head, or, with their hands up to the fire, a pencil in one of them or an ear to the wall, take that along. */
    const lookOrPush = (): { yaw: number; pitch: number } => {
      const look = keyboard.look();
      const { shadowPlay, register, listening } = ritual;
      if (shadowPlay?.being) pushHands(shadowPlay, Math.sign(look.yaw), Math.sign(look.pitch));
      // The rest of the wall is off to their left.
      else if (listening?.ear) pushEar(listening, Math.sign(look.yaw), Math.sign(look.pitch));
      else if (register?.pencil) pushPencil(register, Math.sign(look.yaw), Math.sign(look.pitch));
      else return look;
      return NO_LOOK;
    };
    /** With the book open: across it with the two keys that go sideways, and one that is the pencil. True if that is what it was. */
    const keyToTheBook = ({ key, repeat }: KeyboardEvent): boolean => {
      const { register } = ritual;
      if (!register || !isReading(ritual)) return false;
      const by = key === 'a' || key === 'A' ? -1 : key === 'd' || key === 'D' ? 1 : 0;
      if (by !== 0) {
        // Held, it goes on through it, and no faster than the leaves of it do.
        if (repeat && performance.now() - lastTurned.current < RIFFLES_MS) return true;
        lastTurned.current = performance.now();
        handleTurn(by);
        return true;
      }
      if (key !== 'h') return false;
      if (repeat) return true;
      // Up off the page to begin with, so that they can see where it is.
      if (register.pencil) handleDip('key');
      else {
        turnPage(register, pagesOf(register));
        if (canDrawOn(register)) writeInRegister(ritual, ...BEGINS, false);
        store.touch();
      }
      return true;
    };
    const onKey = (event: KeyboardEvent) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (event.key === 'Escape') {
        if (state.overlay === 'none') button?.blur();
        store.setOverlay('none');
        return;
      }
      if (isAPage(state.overlay)) return;
      // Whatever they last used is what the guidance line should describe.
      // Escape is excluded on purpose: dismissing an overlay is not a
      // statement about how somebody intends to play.
      store.setControls('keyboard');
      // With a hand on the radio, what turns it is the radio's. Anything else is somebody going on to something else, but for walking about with it.
      if (state.overlay === 'radio') {
        if (isForTheSet(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === 'e') {
          if (!event.repeat) handleUse();
          return;
        }
      }
      if (event.key === 'n') {
        if (!event.repeat) handleRadio();
        return;
      }
      if (state.overlay === 'radio' && (ritual.radio.stands !== null || !WALKS.includes(event.key))) store.setOverlay('none');
      /*
       * One key does one thing.
       *
       * Enter on a button presses the button, and it used to act on the world
       * as well: "Take a log" took two, and shutting Settings at the stump
       * left every Enter picking up a cracker and opening Settings again. So
       * a button you have moved to keeps its own keys, and any other key is
       * back to the campsite. One that only a mouse has touched is not where
       * anybody is — nothing on the screen says so — and gives way at once.
       */
      if (button !== null) {
        const press = event.key === 'Enter' || event.key === ' ';
        if (press && button.matches(':focus-visible')) return;
        if (press) event.preventDefault();
        if (press || event.key.length === 1 || event.key.startsWith('Arrow')) button.blur();
      }
      /*
       * What is around me (audit A5).
       *
       * Everything else the interface says is about something that just
       * changed. This is the one thing you can *ask*, and the campsite is a
       * place rather than a sequence of prompts partly because of it. It never
       * volunteers — a world that describes itself unprompted is one nobody is
       * standing in — and it is delivered on the screen as well as to the live
       * region, because a survey that only some people can have is the §12 rule
       * broken by the feature written to keep it. On the screen it is the way
       * to each thing, and to the live region it is sentences.
       */
      if (event.key === 'q') {
        handleSurvey();
        return;
      }
      // Who is at the fire. A key as well as a button, because every social
      // act at a shared fire needs a non-gestural path (spec §12).
      if (event.key === 'k' && campfire !== null) {
        store.setOverlay('campfire');
        return;
      }
      if (ritual.stage === 'arriving' && (event.key === 'Enter' || event.key === ' ')) {
        beginArrival();
      }
      /*
       * Walking and looking on the keyboard, as an alternate control scheme
       * (spec §12). WASD walks; the arrows look.
       *
       * The look half is the one that was missing, and it was missing
       * completely: `player.facing` only ever moved from a pointer look delta
       * or from walking toward a tapped point, so on the keyboard alone a
       * player could translate around the campsite and never turn — no sky, no
       * aiming the torch, no facing the water to fish, no looking at an
       * animal. Every one of §5.2's activities was behind a pointer.
       *
       * A held key is a *rate*, not a delta, so it goes in `lookRate` and the
       * simulation multiplies it by `dt`. Putting it in `look` would have made
       * one keypress turn the player once per fixed step — which is the bug
       * the pointer path had.
       */
      if (keyToTheBook(event)) return;
      if (!isAnchored(ritual.stage) && ritual.stage !== 'arriving') {
        const before = keyboard.active;
        keyboard.down(event.key);
        if (keyboard.active || before) {
          intentRef.current.move = keyboard.intent();
          // A stone in the hand borrows the arrows to wind itself up, exactly
          // as a stone in the hand borrows the drag, and a piece of the s'more
          // borrows them to be moved. Looking resumes the moment it leaves. And
          // while there is a note in the air, up is where the note goes.
          const handsFull =
            ritual.skipping.held || calling.current !== null || (ritual.stage === 'assembling' && ritual.assembly.heldKind !== null);
          intentRef.current.lookRate = handsFull ? NO_LOOK : lookOrPush();
        }
        // Once a press. Held down, it took the torch, lit it, and put it out.
        const enter = event.key === 'Enter' || event.key === ' ';
        if (enter && !event.repeat && ritual.stage === 'eating') handleBite(nextMouthful(ritual.bite.depths));
        else if ((event.key === 'e' || enter) && !event.repeat) handleUse();
      }
      // Keyboard alternatives for the secondary activities (spec §12). Every
      // one of them reaches the same intent the gesture does; none of them
      // opens a menu.
      if (!isAnchored(ritual.stage) && ritual.stage !== 'arriving') {
        if (event.key === 'f') handleTorch();
        if (event.key === 'g' && ritual.torch.held) {
          // Twisting the head. Flood for close in, spot for the treeline — and
          // the spot is what scares things off from further away.
          twistTorchHead(ritual);
          store.report(seen(describeTorch(ritual.torch)));
          store.touch();
        }
        // Your hands, and your voice if it is held. Up breaks it, as sliding does.
        // Down beside a rock pool there is nobody to call to, and it is one of them that goes in. Or by a box of hot water, or up at the sheet.
        if (event.key === 'h' && !event.repeat) {
          if (isListening(ritual)) handleOver('key');
          else if ((ritual.tidepools?.over ?? null) !== null || (ritual.soak && canReachTub(ritual.soak, player)) || ritual.mothSheet?.close) handleDip('key');
          // And by a fire with a wall of rock behind it, up to that.
          else if (ritual.shadowPlay?.being || (whyNoShadows(ritual) === null && !canCallOut(ritual))) handleHands('key');
          else handleCall('key');
        }
        // Back, from a long way out. By the fire it is what puts a marshmallow out.
        if (event.key === 'b' && !event.repeat && isFarOut(ritual)) handleWalkBack();
        // The lever is this one too, but not from here.
        if (event.key === 'p' && !event.repeat && ritual.stage !== 'machine' && ritual.stage !== 'reveal') handlePlug();
        if (event.key === 'ArrowUp' && calling.current) bendTheCall(ritual, 1);
        if (calling.current && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) pushTheBlade(ritual, event.key === 'ArrowUp' ? 1 : -1);
        // Lying back. The camera stays the player's own eyes; what changes is
        // that the sky is steady enough to actually look at.
        if (event.key === 'c') handleLieBack();
        if (event.key === 'v') {
          raiseBinoculars(ritual, !ritual.stargazing.binoculars);
          store.touch();
        }
        // Setting the s'more down, on the keyboard (§12). Gated on the stage
        // rather than left to the simulation's own refusal, because `l` is the
        // SM-01's load key and the machine stage is not anchored — both
        // branches see the same press.
        if (event.key === 'l' && ritual.stage === 'eating') handleLeaveSandwich();
        // Winding the stone up on the keyboard: the same three numbers the
        // drag writes.
        if (ritual.skipping.held) {
          const held = throwRef.current;
          if (event.key === 'ArrowUp') held.power = clamp01(held.power + 0.08);
          if (event.key === 'ArrowDown') held.power = clamp01(held.power - 0.08);
          if (event.key === 'ArrowLeft') held.tilt = clamp01(held.tilt - 0.05);
          if (event.key === 'ArrowRight') held.tilt = clamp01(held.tilt + 0.05);
          if (event.key === '[') held.spin = clamp01(held.spin - 0.12);
          if (event.key === ']') held.spin = clamp01(held.spin + 0.12);
          if (event.key === 't') throwHeldStone();
          if (event.key === 'x') {
            dropStone(ritual.skipping);
            store.touch();
          }
        }
        if (ritual.fishing.phase !== 'stowed' && !event.repeat) {
          // One key for the whole rod: cast, strike and go on holding to wind
          // in, put the fish back. The reach key does the same as the button.
          const { phase } = ritual.fishing;
          if ((event.key === 'r' || event.key === 'e') && (phase === 'nibble' || phase === 'playing')) handleWind('key');
          if (event.key === 'r') handleRod();
          if (event.key === 'x') handleStowRod();
        }
      }
      // Keyboard alternative to the roasting drag (spec §12).
      if (ritual.stage === 'roasting') {
        if (event.key === 'ArrowUp') roastControl.nudge(-0.04, 0);
        if (event.key === 'ArrowDown') roastControl.nudge(0.04, 0);
        if (event.key === 'ArrowLeft') roastControl.nudge(0, -0.22);
        if (event.key === 'ArrowRight') roastControl.nudge(0, 0.22);
        // Applied here rather than left for the next frame: see
        // `applyRoastPose`. Presses that arrive between two frames must all
        // reach the marshmallow, not just the last one.
        applyRoastPose(
          roastControl,
          ritual,
          bearingFromFire(player),
          state.accessibility.autoRotate <= 0,
        );
        // Holding "further away" past the end of the band carries the stick to
        // the plate, exactly as a drag does. No second mechanism.
        if (roastControl.withdrawProgress >= 1) {
          roastControl.resetWithdraw();
          handleFinishRoasting();
        } else {
          reportWithdraw(roastControl.withdrawProgress);
        }
        if (event.key === 'b' && blowOutMarshmallow(ritual)) store.touch();
      }

      /*
       * Assembly, on the keyboard.
       *
       * This stage was reachable by pointer drag and by nothing else: pick up
       * happens on `pointerdown`, the offset comes from pointer travel, and
       * set-down happens on `pointerup`. Roasting and exploring both had a
       * keyboard alternative from the start; assembly never did, which meant
       * the ritual simply stopped here for anyone who cannot drag — and §12
       * asks for an alternate control scheme, not a shorter ritual.
       *
       * It reaches the same three calls the drag reaches, so placement still
       * genuinely matters: what you set down where is recorded and shows up on
       * the finished sandwich. This is not a "Build" button (§1.3).
       */
      if (ritual.stage === 'assembling') {
        const assembly = ritual.assembly;
        if (event.key === 'Enter' || event.key === ' ') {
          if (assembly.heldKind) {
            setPieceDown();
          } else {
            holdComponent(ritual);
            // As low as a pointer has it. From where it is picked up it lands
            // hard, and shed three times the crumbs for being done with a key.
            moveComponent(ritual, vec3(0, LOWERED, 0), 0);
            store.touch();
          }
        } else if (assembly.heldKind) {
          // A step small enough that the stack still comes out handmade: the
          // drag writes offsets of a few millimetres and so does this.
          const step = 0.003;
          let right = 0;
          let away = 0;
          let rotation = assembly.heldRotation;
          let moved = true;
          switch (event.key) {
            case 'ArrowUp':
              away = step;
              break;
            case 'ArrowDown':
              away = -step;
              break;
            case 'ArrowLeft':
              right = -step;
              break;
            case 'ArrowRight':
              right = step;
              break;
            case '[':
              rotation -= 0.08;
              break;
            case ']':
              rotation += 0.08;
              break;
            default:
              moved = false;
          }
          if (moved) {
            const by = stepOnBench(player.facing, right, away);
            const { x, z } = assembly.heldOffset;
            const to = setDown(assembly, { x: x + by.x, z: z + by.z }) ?? { x, z };
            moveComponent(ritual, vec3(to.x, LOWERED, to.z), rotation);
            store.touch();
          }
        }
      }

      /*
       * The SM-01, on the keyboard.
       *
       * Its controls are meshes inside the canvas, so until now the whole of
       * §3.2 — the door, the latch, the program, the confirm, the lever — was
       * a pointer-only sequence. One key per control, never one key for the
       * run: the twelve stages are the product, and a single "go" key would be
       * the canned-video substitution §1.3 rules out. `canPerform` decides
       * what a key means where a control does two things, which is exactly
       * what the mesh under the pointer does.
       */
      if ((ritual.stage === 'machine' || ritual.stage === 'reveal') && !event.repeat) {
        const machine = ritual.machine;
        const operate = (action: MachineAction): void => {
          if (operateMachine(ritual, action)) store.touch();
        };
        switch (event.key) {
          case 'l':
            operate({ type: 'load' });
            break;
          case 'd':
            operate(canPerform(machine, 'close-door') ? { type: 'close-door' } : { type: 'open-door' });
            break;
          case 'x':
            operate(
              canPerform(machine, 'engage-latch') ? { type: 'engage-latch' } : { type: 'release-latch' },
            );
            break;
          case '1':
            operate({ type: 'set-program', program: 'soft-set' });
            break;
          case '2':
            operate({ type: 'set-program', program: 'standard' });
            break;
          case '3':
            operate({ type: 'set-program', program: 'deep-freeze' });
            break;
          case 'Enter':
          case ' ':
            if (canPerform(machine, 'take-sandwich')) handleTakeSandwich();
            else operate({ type: 'confirm' });
            break;
          case 'p':
            operate({ type: 'pull-lever' });
            break;
          default:
            break;
        }
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (winding.current === 'key') winding.current = null;
      if (event.key === 'h' && calling.current?.by === 'key') handleCall(null);
      if (event.key === 'h' && dipping.current === 'key') handleDip(null);
      if (event.key === 'h' && working.current === 'key') handleHands(null);
      if (event.key === 'h' && covering.current === 'key') handleOver(null);
      if (event.key === 'ArrowUp' && calling.current) bendTheCall(ritual, 0);
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') pushTheBlade(ritual, 0);
      keyboard.up(event.key);
      goByTheKeys();
    };
    const goByTheKeys = (): void => {
      intentRef.current.move = keyboard.intent();
      intentRef.current.lookRate = ritual.skipping.held || calling.current !== null ? NO_LOOK : lookOrPush();
    };
    settleKeys.current = goByTheKeys;
    // Losing focus mid-stride must not leave the player walking forever — or,
    // worse, turning forever, which a rate very much would.
    const onBlur = () => {
      keyboard.clear();
      intentRef.current.move = { forward: 0, strafe: 0 };
      intentRef.current.lookRate = NO_LOOK;
      if (ritual.shadowPlay) pushHands(ritual.shadowPlay, 0, 0);
      if (ritual.register) pushPencil(ritual.register, 0, 0);
      if (ritual.listening) pushEar(ritual.listening, 0, 0);
      pushTheBlade(ritual, 0);
      movement.cancel();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    state.overlay,
    state.accessibility.autoRotate,
    ritual,
    roastControl,
    beginArrival,
    // Both are called from the roasting branch: the pull to the plate is a
    // keyboard act as well as a drag, so a stale closure here would be a stale
    // `ritual` inside it.
    handleFinishRoasting,
    reportWithdraw,
    store,
    keyboard,
    movement,
    handleUse,
    handleRadio,
    handleCall,
    handleDip,
    handleHands,
    handleOver,
    handleTurn,
    handlePlug,
    handleWalkBack,
    handleTorch,
    handleTakeSandwich,
    handleBite,
    handleLeaveSandwich,
    handleSurvey,
    player,
    throwHeldStone,
    campfire,
  ]);

  // --- Simulation-driven audio and subtitles ------------------------------
  /*
   * The two lines that go by themselves, and for how many seconds they have.
   *
   * Counted in the simulation's own seconds, which allow a frame at most a
   * quarter of one. By the clock on the wall a line said while the first frames
   * were still compiling was taken down a tenth of a second after it could
   * first be read, and on a slow enough device before that.
   */
  const caption = useRef<GoingBy | null>(null);
  const sight = useRef<GoingBy | null>(null);
  /** What the campsite would like to say, and whether anybody is saying anything. The HUD knows that. */
  const asides = useRef(new Asides());
  const speaking = useRef(false);
  const handleSpeaking = useCallback((is: boolean) => {
    speaking.current = is;
  }, []);
  /** They have had that hint. */
  const handleTold = useCallback((hint: string) => store.tellOnce(hint), [store]);
  const listenerScratch = useRef({ eye: vec3(), look: vec3() });
  /** The last weather change already announced, so it is said once. */
  const lastWeatherAt = useRef(-1);
  const lastDiscovery = useRef<DiscoveryEvent | null>(null);
  /** What has begun, and nobody has seen any of it yet. */
  const begun = useRef<DiscoveryEvent | null>(null);
  const lastSkip = useRef<SkipEvent | null>(null);
  const lastFish = useRef<FishingEvent | null>(null);
  const lastCall = useRef<CallingEvent | null>(null);
  const lastBlown = useRef<WhistleEvent | null>(null);
  const lastOnRail = useRef<RailEvent | null>(null);
  /** What there is at the end of the line that they have just got to, and when that was. */
  const atTheEnd = useRef<{ readonly at: number; readonly turns: readonly string[] } | null>(null);
  const lastInPool = useRef<TidepoolEvent | null>(null);
  const saidOfPools = useRef(new Map<string, number>());
  const lastInTub = useRef<SoakEvent | null>(null);
  const lastAtSheet = useRef<MothSheetEvent | null>(null);
  const saidOfSheets = useRef(new Map<string, number>());
  const lastShadow = useRef<ShadowPlayEvent | null>(null);
  const lastWritten = useRef<RegisterEvent | null>(null);
  const lastAtWall = useRef<ListeningEvent | null>(null);
  const saidOfWalls = useRef<SaidOfWall>({ hz: 0 });
  const offeringsTold = useRef(0);
  const giftTold = useRef(false);
  /** Whether daybreak and the fire's decline have already been remarked on. */
  const toldDaybreak = useRef(false);
  const toldFireLow = useRef(false);
  /** The pit is remarked on once, on the way in, or not at all. */
  const saidHearth = useRef(false);
  /** Which of this campsite's activities have introduced themselves. */
  const activitiesMet = useRef<Set<string>>(new Set());

  /** What the screen last said of its own accord. See `changesByItself`. */
  const lastSaid = useRef('');
  const lastSky = useRef<object | null>(null);
  /** The one in their hand, for as long as it is the same one. */
  const inHand = useRef<SandwichRecord | null>(null);

  const onSimStep = useCallback(
    (r: RitualState) => {
      if (keyboard.moved()) settleKeys.current();
      const bridge = audioRef.current;
      let cue: AudioCue | null = null;
      if (bridge) {
        // The listener has to move with the player or nothing is anywhere: the
        // radio on the log and an animal behind you both depend on it.
        const scratch = listenerScratch.current;
        bridge.listener(eyePosition(player, scratch.eye), lookDirection(player, scratch.look));
        const inWhat = ({ x, z }: { readonly x: number; readonly z: number }) => indoorsAt(walkable.indoors, x, z)?.of ?? null;
        bridge.indoors(inWhat(player.position));
        // And the radios: theirs wherever that is, and one that somebody left on.
        const own = heardFrom(r.radio, player);
        bridge.placeRadio('own', own.x, own.y, own.z, inWhat(r.radio.stands ?? player.position));
        const other = campground.otherSet?.at;
        if (other) bridge.placeRadio('other', other.x, other.y, other.z, inWhat(other));
        cue = bridge.update(r);
      }

      // Subtitles for information-bearing sounds (spec §12: nothing is
      // delivered through a single channel).
      const events = r.machine.events;
      if (events.length > 0) {
        store.report(describeMachineEvent(events));
      }
      /*
       * What there is to try with the thing they have just started doing, at a
       * campsite where that is not to be guessed: that the torch has another
       * setting, or that somebody out on the water will answer.
       *
       * What doing it is like was said here as well, nine sentences to a
       * campsite, over the thing itself as they began it. Nobody lying back
       * under a ragged patch of sky needs to be told that it is one. That is in
       * the manifest still, for whoever draws the next campsite.
       */
      const doingNow =
        r.fishing.phase === 'soaking' || r.fishing.phase === 'nibble'
          ? 'fishing'
          : r.stargazing.posture === 'reclined' || r.stargazing.binoculars
            ? 'stargazing'
            : r.radio.on
              ? 'radio'
              : r.torch.on
                ? 'flashlight'
                : r.skipping.held || r.skipping.phase === 'flying'
                  ? 'stone-skipping'
                  : canCallOut(r)
                    ? // The one that is said as it is offered. It is an invitation.
                      r.calling.place!.activityId
                    : null;
      // They are about the campsite. Nobody is lying on the platform who is lying back four hundred metres down the line from it.
      if (doingNow && !isAway(r) && !activitiesMet.current.has(doingNow)) {
        activitiesMet.current.add(doingNow);
        const tip = tips[doingNow];
        const what = `${state.environmentId}:${doingNow}`;
        if (tip && !store.hasTold(what)) {
          // That there is somebody to call to is an invitation, and comes before how it is done.
          if (canCallOut(r)) store.explain(what, tip);
          else asides.current.add({ what, words: tip });
        }
      }

      /*
       * The campsite saying what it is like, when the saying is true.
       *
       * A remark is made once, ever, on an evening when it is so: the one about
       * the wind when the wind gets up, the one about the cold when the night
       * turns cold. A sound a long way off goes to the subtitles, because that
       * is what it is, and somebody who cannot hear it still has to be told
       * about it (§12). What it is, that is, and not what to make of it.
       */
      if (r.place.remark) {
        const what = `${state.environmentId}:${r.place.remark.id}`;
        if (!store.hasTold(what)) asides.current.add({ what, words: r.place.remark.telling });
      }
      if (r.place.heard) {
        store.report(asHeard(r.place.heard.label));
        const felt = FELT_MS[r.place.heard.id];
        if (felt && store.state.accessibility.haptics && typeof navigator.vibrate === 'function') navigator.vibrate(felt);
      }

      /*
       * A s'more, in their hand: a page in the Passport.
       *
       * As it gets there and not as they reach for it. At a shared fire it is
       * a moment before it does, and reaching twice in that moment was two
       * pages of the same one, and one for somebody it had not been for.
       */
      if (r.sandwich !== inHand.current) {
        inHand.current = r.sandwich;
        if (r.sandwich) {
          store.saveSandwich(r.sandwich);
          // Queued, never awaited. The Passport already has it.
          const campsiteId = campsiteIdRef.current;
          if (campsiteId) {
            try {
              syncRef.current?.enqueueSandwich(r.sandwich, campsiteId);
            } catch {
              // A mapping failure must never cost the player their sandwich.
            }
          }
        }
      }

      /*
       * The night turning over into its next part.
       *
       * It is to be seen, in the sky and up in the corner, so it is read out
       * and not written over the sky.
       *
       * To somebody who is here to be told, that is, and so with the weather
       * and the fire. The title can be left up for as long as anybody likes,
       * and there is one thing on it to read.
       */
      const here = r.stage !== 'arriving';
      if (r.windowChangedTo && here) {
        const said = describeWindow(r.windowChangedTo);
        if (said) store.report(seen(said));
      }
      // What the weather is about to do. It is said as the change starts, the best part of a minute before that
      // gets here: long enough to sweep the ash over the coals, or to find what is dry.
      const weatherEvent = r.weatherEvents[r.weatherEvents.length - 1];
      if (weatherEvent && weatherEvent.at !== lastWeatherAt.current) {
        lastWeatherAt.current = weatherEvent.at;
        if (here) asides.current.add({ what: 'weather', words: weatherEvent.telling, soon: true });
      }
      /*
       * What the campsite gives up when somebody looks properly.
       *
       * `ritual.discoveryEvents` had no reader anywhere in the client: the
       * simulation had been accumulating finds and trimming them off the back
       * of the log, unread, since discovery was built. Twenty-eight of the
       * catalogue's secrets could not fire at all and the other nineteen fired
       * into nothing.
       *
       * `noticing` is deliberately quiet — the world leaning in at 60% of the
       * hold, which is the player's only sign that staying put is working. It
       * is three words, not a marker and not a meter (§5.3).
       */
      for (const event of since(r.discoveryEvents, lastDiscovery)) {
        // What they were to stay for is here.
        if (event.kind !== 'noticing') asides.current.drop('noticing');
        if (event.kind === 'discovered') {
          // And they go on looking at it for as long as they like. What they have seen happen before needs nobody to tell them what it is.
          if (!event.again) store.recount(inTurns(event.telling));
        } else if (event.kind === 'began') {
          begun.current = event;
          if (event.heard) store.report(asHeard(event.heard));
          const where = turnFor(event.secretId, player);
          if (event.shows) store.report(seen(where ? `${event.shows}, ${where}` : event.shows));
        } else if (event.kind === 'went-on') {
          if (event.heard) store.report(asHeard(event.heard));
        } else if (inspectingRef.current !== null) {
          // Down at a thing, it can be seen to be opening. Anywhere else there is nothing yet to see, and it is going on being there that does it.
          store.report(seen('keep looking'));
        } else asides.current.add({ what: 'noticing', words: 'Stay a while.', soon: true });
      }
      /*
       * Something is going on that there is to see, and they have had their back
       * to it since it began. It would be a pity. Once, and never about one that
       * they have seen before.
       */
      if (begun.current) {
        const { secretId, at, again } = begun.current;
        const one = r.discovery.happenings.find((happening) => happening.secretId === secretId);
        if (!one || again || one.seenS > 0 || one.spec.seenS === undefined) begun.current = null;
        else if (r.discovery.elapsed - at > HAD_THEIR_BACK_TO_IT_S && isWorthTurningFor(secretId, player)) asides.current.add({ what: LOOK, words: secretId, soon: true });
      }
      /*
       * And what the pit looks like tonight, said once, when you are over it.
       *
       * The one line in the product that is about what *you* did last time
       * rather than about where you are: coals still going under the ash you
       * raked over them, or a cold pit and a wet woodpile. The words come from
       * the simulation, like every other line the world speaks, and there is
       * never a number in them — no nights kept, no run, nothing to protect.
       *
       * On reaching the pit rather than on arriving at the campsite: you find
       * out what is in a pit by standing over it. And only to somebody who has
       * been here before. On a first evening nobody has left anything in it.
       */
      if (!saidHearth.current && here && r.presence.places.includes('fireside')) {
        saidHearth.current = true;
        const pit = r.options.visitIndex > 1 ? describeHearth(r.hearth) : null;
        if (pit) asides.current.add({ what: 'hearth', words: pit, theirs: true });
      }

      /*
       * The night running out, and the fire getting away from you.
       *
       * Both are the world observing itself, in the notice channel every other
       * remark uses, and neither is an alarm. Both are read as a *state* the
       * simulation holds against a remark already made, rather than from a
       * flag true for one step: this loop runs once a frame over a simulation
       * that may have stepped many times since it last ran, and these are the
       * two rarest lines in the product. The fire's re-arms only once it has
       * genuinely been brought back up; daybreak happens once a night.
       *
       * Somebody at the fireside is looking at what has become of it.
       */
      // One that was down when they came is how they found it. The pit has its own words for that, once they are at it.
      if (!here) toldFireLow.current = r.fireLow;
      if (here && r.nightOver && !toldDaybreak.current) {
        toldDaybreak.current = true;
        store.setNotice(describeDaybreak());
      } else if (r.fireLow && !toldFireLow.current) {
        toldFireLow.current = true;
        if (r.presence.places.includes('fireside')) store.report(seen(describeFailingFire(r.fire)));
        else store.setNotice(describeFailingFire(r.fire));
      }
      if (!r.fireLow) toldFireLow.current = false;

      /*
       * And something carrying off what you left out.
       *
       * The one line the offering gets. It goes in the notice channel rather
       * than the subtitle one because it is the world reporting on itself
       * rather than a sound being described, and it names the animal and stops
       * — there is nothing to congratulate anybody for.
       *
       * Read as a count against the last one told, the way the discovery log
       * above is read, rather than from a flag true for one simulation step.
       * This loop runs once a frame over a simulation that steps thirty times
       * a second, so a one-step flag is a line the player may simply never be
       * shown — and it is the rare things, which this is, that get missed.
       */
      if (r.offeringTaken && r.offeringsTaken !== offeringsTold.current) {
        offeringsTold.current = r.offeringsTaken;
        store.setNotice(describeOffering(r.offeringTaken));
      }
      // And something putting down what it has brought them. Anybody who was looking saw that.
      if (r.gift?.tonight && !giftTold.current) {
        giftTold.current = true;
        const { by, to } = r.gift.spec;
        const [who, where] = [r.wildlife.roster.find(({ id }) => id === by), r.landmarks.find(({ id }) => id === to)];
        if (who && where) store.report(seen(`the ${midSentence(who.label)} puts something down on ${midSentence(where.label)}`));
      }

      if (r.marshmallow.ignitedThisStep) store.report(seen('the marshmallow catches fire'));
      // The radio and the wildlife say what they are: the copy comes from the
      // simulation (`describeReception`, `describeSighting`), never from here.
      if (cue && cue.text !== caption.current?.text) store.setSubtitle(cue.text);
      // A caption has its two and a half seconds once whoever was speaking has done, if that is not long after the sound.
      caption.current = goesBy(caption.current, store.state.subtitle, SIM_DT, store.state.notice !== null);
      if (caption.current === null) store.setSubtitle(null);
      sight.current = goesBy(sight.current, store.state.seen, SIM_DT);
      if (sight.current === null) store.setSeen(null);

      // And then the campsite, if it has something to say and there is nothing else to listen to.
      const free = here && (r.stage === 'at-fire' || r.stage === 'after') && inspectingRef.current === null && store.state.survey === null && !isAPage(store.state.overlay);
      const aside = asides.current.next(SIM_DT, !free || speaking.current, r.wildlife.stillnessSeconds, isTakingPlace(r.discovery));
      if (aside?.what === LOOK) {
        // Which way that is by now. Once they have turned to it nobody has to say so.
        if (begun.current && isWorthTurningFor(aside.words, player)) {
          store.setNotice(`Look ${turnFor(aside.words, player)}.`);
          begun.current = null;
        }
      } else if (aside) {
        store.setNotice(aside.words);
        // About tonight, those, and there is another tonight tomorrow.
        if (!['weather', 'hearth', 'noticing'].includes(aside.what)) store.tellOnce(aside.what);
      }

      /*
       * What the water has to say for itself.
       *
       * The simulation has written down every touch of a skipped stone, "how
       * loud the plip is", and everything that ever happened to a line, since
       * both were built, and nothing read either: a stone crossed the lake in
       * silence, and a fish was hooked, lost or landed without a word.
       */
      for (const event of since(r.skipEvents, lastSkip)) {
        const big = event.kind === 'sunk' ? 0.55 : clamp01(event.speedMs / 40);
        if (event.kind === 'sunk' || event.kind === 'skip') bridge?.playPlop(big, event.distanceM);
      }
      const { fishing } = r;
      if (fishing.phase === 'playing') playLine(r, winding.current === null ? 0 : 1);
      for (const event of since(r.fishingEvents, lastFish)) {
        if (event.kind === 'missed') store.report(event.label);
        if (event.kind === 'released') store.report(seen(event.label));
        if (event.kind === 'lost') store.setNotice(`${event.label.charAt(0).toUpperCase()}${event.label.slice(1).replace(/\.$/, '')}.`);
        if (event.kind === 'landed') store.setNotice(describeCatch(fishing.caught[fishing.caught.length - 1]!));
        if (event.kind === 'landed' || event.kind === 'lost' || event.kind === 'released') bridge?.playPlop(0.8);
        else if (event.kind === 'nibble') bridge?.playPlop(0.12, fishing.castDistanceM);
        else if (event.kind === 'cast') bridge?.playPlop(0.22, fishing.castDistanceM);
      }
      // Your own voice, back, and whoever has something to say to it. Not a word
      // about how it went: what comes back is all there is to go by.
      for (const event of since(r.callingEvents, lastCall)) {
        const { echoes, answered } = r.calling.place!;
        const said =
          event.kind === 'returned'
            ? echoes[event.which]![event.clap ? 'clap' : 'voice']
            : event.kind === 'answered'
              ? answered![event.near ? 'near' : 'far']
              : undefined;
        if (said) store.report(said);
      }
      // And whoever is in the rock pools, about a light or the end of a finger.
      for (const event of since(r.tidepoolEvents, lastInPool)) {
        store.report(saidOfPool(event, r, saidOfPools.current));
        if (event.kind === 'dipped') bridge?.playPlop(0.14);
        else if (event.kind === 'lifted') bridge?.playFoley('drips');
        else if (event.kind === 'darted') bridge?.playFoley('flick');
        else if (event.kind === 'crab' && event.did === 'went in') bridge?.playFoley('bottle-cap');
      }
      // And the box, by whoever has a hand in it, or all of them.
      for (const event of since(r.soakEvents, lastInTub)) store.report(saidOfSoak(event, r.soak!));
      // And whoever has turned up on the sheet, and what they make of a finger.
      for (const event of since(r.mothSheetEvents, lastAtSheet)) store.report(saidOfSheet(event, r, saidOfSheets.current));
      // And what their own hands have turned into, on the rock.
      for (const event of since(r.shadowPlayEvents, lastShadow)) store.report(saidOfShadows(event));
      for (const event of since(r.registerEvents, lastWritten)) store.report(saidOfRegister(event));
      // How it went with a blade of grass, and which way it was wrong.
      for (const event of since(r.whistleEvents, lastBlown)) {
        store.report(saidOfWhistle(event, r.whistleEvents, player.facing));
        // What one is as they pick it, and that it takes several goes as the first of those comes to nothing.
        if (!r.whistle!.can && (event.kind === 'picked' || event.kind === 'blew')) {
          activitiesMet.current.add(WHISTLING);
          const tip = tips[WHISTLING];
          if (tip) store.tell(WHISTLING, inTurns(tip));
        }
      }
      // Up on a rail: which way it is going, and, when it has gone, how far that was. Nobody writes it down.
      for (const event of since(r.railEvents, lastOnRail)) {
        store.report(saidOfRail(event, r.rail!));
        if (event.kind === 'up') {
          // A line of it each time they get up there, and nothing to press for the next one: what there is to press is to get down.
          const line = inTurns(tips['rail-walking'] ?? '')[r.rail!.times - 1];
          if (line) store.setNotice(line);
        } else if (event.kind === 'reached') {
          const { found } = r.options.world.rail!.ends[event.end > 0 ? 'out' : 'back'];
          atTheEnd.current = { at: event.at, turns: inTurns(found) };
          store.recount(atTheEnd.current.turns);
        } else if (event.kind === 'off') {
          // What they were holding down was to go along it, and is not to go on down the bank.
          if (walkingOn.current) handleWalkOn(null);
          const end = atTheEnd.current;
          if (event.fell || event.farM >= 1) store.recount([howFar(event.farM), ...(end && event.at - end.at < TOLD_BY_S ? end.turns : [])]);
        }
      }
      // And what comes through the wall, to an ear that is up against it.
      for (const event of since(r.listeningEvents, lastAtWall)) store.report(saidOfWall(event, r.listening!, saidOfWalls.current));
      const lean = leaning.current;
      if (lean && !lean.slid && covering.current === null && performance.now() - lean.since >= PRESS_S * 1000) handleOver(lean.by);
      // It lives at the water. Gone from there, it has been left there.
      if (fishing.phase !== 'stowed' && walkable.basin && bankDistance(walkable.basin, player.position.x, player.position.z) > 6) {
        handleStowRod();
      }

      // Whoever is looking for the way somewhere has it turn as they turn.
      if (store.state.survey !== null) store.setWays(waysFrom(r, player, walkable));

      const beside = (r.soak && canReachTub(r.soak, player)) || (r.mothSheet && canReachSheet(r.mothSheet, player));
      const says = `${changesByItself(r, player.seated, throwRef.current)}/${beside}`;
      // The sun has moved, and the light is only handed on when the page is drawn again. Somebody
      // sitting still at dawn is not doing anything else that would have it drawn.
      if (says !== lastSaid.current || r.stargazing.sky !== lastSky.current) {
        lastSaid.current = says;
        lastSky.current = r.stargazing.sky;
        store.touch();
      }
    },
    [player, store, walkable, campground, tips, handleStowRod, handleOver, handleWalkOn],
  );

  /**
   * Turns a tap into either a destination or an interaction.
   *
   * The ground point is found by marching the camera ray against the terrain
   * height function rather than raycasting the mesh: the same analytic
   * function the simulation walks on, so where you tap and where you arrive
   * cannot disagree.
   */
  const handleTap = useCallback(
    (screenX: number, screenY: number, onMachine: boolean) => {
      const renderer = rendererRef.current;
      if (!renderer) return;
      // With a hand on the radio they can look about them. A tap is off to something else, and takes the hand off it: unless it is coming with them.
      if (store.state.overlay === 'radio' && ritual.radio.stands !== null) {
        store.setOverlay('none');
        leftTheRadio.current = true;
        setTimeout(() => (leftTheRadio.current = false), 0);
      }
      /*
       * A tap on the machine is on the machine.
       *
       * The ground under it was looked for past it, so pressing a button on
       * its panel sent the player off round the back of the thing to a spot
       * four metres behind the button. From within reach it is a hand on the
       * control and nobody goes anywhere; from further off it is the way over.
       */
      if (onMachine) {
        const machine = walkable.interactables.find(({ id }) => id === 'machine');
        if (!machine) return;
        if (!reachesMachine(ritual, player, walkable)) {
          Object.assign(intentRef.current, { target: overTo(machine, player, walkable), sit: false });
        }
        return;
      }
      const canvas = renderer.gl.domElement;
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((screenX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((screenY - rect.top) / rect.height) * 2 - 1);

      const ground = groundPointAt(renderer.camera, ndcX, ndcY, walkable);
      if (!ground) return;

      if (ritual.rail) {
        // On the rail beside them is up on to it. And up there, anywhere on the line is where they are going.
        const beside = railBeside(LINE, ground.x, ground.z);
        if (isUp(ritual.rail) && Math.abs(onLine(LINE, ground.x, ground.z).aside) < WAY_OUT.halfWideM) return;
        if (beside && Math.abs(beside.asideM) < ON_THE_RAIL_M && Math.hypot(ground.x - player.position.x, ground.z - player.position.z) < STEPS_UP_FROM_M && stepUpOnRail(ritual)) {
          store.touch();
          return;
        }
      }

      // Tapping on or beside a thing walks you to it rather than through it.
      Object.assign(intentRef.current, { target: pointedAt(ground, player, walkable), sit: false });
    },
    [walkable, player, ritual, store],
  );
  tapOn.current = handleTap;

  // A finger that comes off the wall as soon as it was on it has pointed at one of the stones, or at somewhere to go instead. One that was still going has sent it along.
  useEffect(() => {
    return onLetGo((was, event) => {
      const [lean, over] = [leaning.current, covering.current];
      if (was(over)) handleOver(null);
      if (!lean || !was(lean.by)) return;
      leaning.current = null;
      const renderer = rendererRef.current;
      const fold = foldAt(ritual);
      const ear = ritual.listening?.ear;
      if (event.type !== 'pointerup' || over === lean.by || !renderer || !fold || !ear) return;
      if (lean.slid) {
        const on = goesOn(lean.pull, performance.now() / 1000);
        if (on) listenThere(ritual.listening!, ear.along + on.along, ear.up + on.up);
        return;
      }
      const { left, top, width, height } = renderer.gl.domElement.getBoundingClientRect();
      const { position } = renderer.camera;
      const along = new ThreeVector3(((lean.x - left) / width) * 2 - 1, 1 - ((lean.y - top) / height) * 2, 0.5).unproject(renderer.camera).sub(position).normalize();
      const stone = stoneAt(fold, position, along, (x, z) => terrainHeight(x, z, walkable.seed, walkable.amplitude, walkable.basin));
      if (stone) listenThere(ritual.listening!, stone.along, stone.up);
      else handleTap(lean.x, lean.y, false);
      store.touch();
    });
  }, [ritual, store, walkable, handleOver, handleTap]);

  // --- Actions -----------------------------------------------------------
  /** Whether they have found their feet, on this visit or an earlier one. */
  const steps = useRef(0);
  const [onFoot, setOnFoot] = useState(ritual.options.visitIndex > 1);

  /** Where the last of them was. */
  const lastStep = useRef<Vec3 | null>(null);
  const handleFootfall = useCallback(
    (weight: number, on?: 'iron') => {
      const [from, to] = [lastStep.current, { ...player.position }];
      lastStep.current = to;
      audioRef.current?.playFootstep(on ?? underfoot(getEnvironment(state.environmentId)?.scene.ground, ritual, walkable, to), weight, from !== null && creaksUnder(walkable, from, to));
      // Theirs, and not the last of the walk in, which nobody is pressing anything for.
      const { forward = 0, strafe = 0 } = intentRef.current.move ?? {};
      if (forward === 0 && strafe === 0 && (player.moveTarget === null || ritual.stage === 'arriving')) return;
      steps.current += 1;
      if (steps.current === FOUND_THEIR_FEET) setOnFoot(true);
    },
    [player, ritual, state.environmentId, walkable],
  );

  // A bolt overhead is a second and a bit off, and one over the hills is six.
  const handleStrike = useCallback((near: number) => audioRef.current?.thunder(1.2 + (1 - near) * 4.8), []);

  /*
   * What the interface sounds like, from one place: anything that is a button
   * is pressed, anything that slides has notches, and a page is paper. What
   * somebody does with their hands has a sound of its own, and says so.
   */
  useEffect(() => {
    const control = (event: Event, which: string): boolean =>
      event.target instanceof Element && event.target.closest(which) !== null && event.target.closest('[data-by-hand]') === null;
    const press = (event: Event): void => {
      if (control(event, 'button, input[type=checkbox]')) audioRef.current?.page('press');
    };
    const notch = (event: Event): void => {
      if (control(event, 'input[type=range]')) audioRef.current?.page('notch');
    };
    window.addEventListener('click', press, true);
    window.addEventListener('input', notch, true);
    return () => {
      window.removeEventListener('click', press, true);
      window.removeEventListener('input', notch, true);
    };
  }, []);
  const pageUp = isAPage(state.overlay) || state.survey !== null;
  const wasUp = useRef(pageUp);
  useEffect(() => {
    if (pageUp !== wasUp.current) audioRef.current?.page(pageUp ? 'open' : 'shut');
    wasUp.current = pageUp;
  }, [pageUp]);
  const hadMore = useRef(false);
  useEffect(() => {
    if (hadMore.current && state.notice !== null) audioRef.current?.page('next');
    hadMore.current = state.noticeMore;
  }, [state.notice, state.noticeMore]);

  /** What they have just come upon is in there already, and not from the next time the evening is written down. */
  const openPassport = useCallback(() => {
    store.rememberCampsite();
    store.setOverlay('passport');
  }, [store]);

  const handlePhoto = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    // Re-render synchronously so the drawing buffer holds a frame to read.
    renderer.gl.render(renderer.scene, renderer.camera);
    const canvas = renderer.gl.domElement;
    const photo = capturePhoto(canvas, {
      environmentId: state.environmentId,
      stage: ritual.stage,
      caption: smoreInFrame(ritual)?.caption ?? describeMoment(ritual),
    });
    /*
     * Tell the simulation what was in the frame.
     *
     * This is the call `photograph` was written for and never got. Made
     * before the Passport opens, so the world has already recorded the
     * sighting by the time the player is looking at the picture of it — and
     * made from the same camera that produced the pixels, so what the sim is
     * told matches what the photograph actually shows.
     */
    const subjects = subjectsInFrame(renderer.camera, ritual, walkable);
    if (subjects.length > 0) photograph(ritual, subjects);

    if (photo) {
      store.addPhoto(photo);
      openPassport();
      // The photograph is already in the Passport as a data URL, which is what
      // the player is looking at. Whether it also reaches object storage is a
      // background fact they are never asked to care about, and the queue
      // survives a reload if it does not happen tonight.
      syncRef.current?.enqueuePhoto(photo, campsiteIdRef.current);
    }
  }, [state.environmentId, ritual, walkable, store, openPassport]);

  /*
   * What the fire is asking for, if anything.
   *
   * Read from the simulation rather than from a timer, so the prompt appears
   * because the fire is genuinely dying back or genuinely smothered — which is
   * also the moment a person would look up from the marshmallow and notice.
   */
  const fireWantsWood = ritual.fire.flame < 0.34;
  const fireWantsRaking = ritual.fire.oxygen < 0.55 && ritual.fire.emberMass > 0.2;
  /*
   * Rain in the air, and an open fire under it.
   *
   * The diegetic route is to sweep the ash over the coals with your hand, and
   * that is the one the game teaches. This offers the same act to a player who
   * cannot perform a directional drag, and — because weather announces itself
   * a minute ahead — it appears while there is still time to use it.
   */
  const fireWantsBanking = rainIsComing(ritual.weather) && ritual.fire.ashCover < 0.55;

  /** Who else is roasting one, at a shared fire. There is one stick, so until they are done there is not one for you. */
  const maker = ritual.whose === 'theirs' && ritual.making === 'roasting' ? (campfire?.maker ?? null) : null;
  const stickHolder = maker === null ? null : campfire!.roster.nameOf(maker);

  const handleAddLog = useCallback(() => {
    tendFire(ritual, { type: 'add-log', woodId: 'oak' });
    store.touch();
  }, [ritual, store]);

  const handleRake = useCallback(() => {
    tendFire(ritual, { type: 'rake' });
    store.touch();
  }, [ritual, store]);

  const handleBank = useCallback(() => {
    tendFire(ritual, { type: 'bank' });
    store.explain('ash over the coals', 'Ash over the coals. They will keep.');
    store.touch();
  }, [ritual, store]);

  // What the device can carry, from what its frames cost it, and the count of
  // frames the loop has reported, which is what the socket waits on above.
  const onFrame = useCallback(
    (gapMs: number, costMs: () => number) => {
      framesDrawn.current += 1;
      if (framesDrawn.current === 2) onDrawn.current?.();
      if (pinnedQuality !== null) return;
      const next = adaptive.sample(gapMs, costMs);
      if (next !== quality) setQuality(next);
    },
    [adaptive, quality, pinnedQuality],
  );

  // --- Installed, and on a phone ------------------------------------------
  /**
   * The live viewport, the worker, and the screen staying awake.
   *
   * The viewport is read continuously rather than once, because `dpr` below is
   * derived from its height: a phone turned on its side halves the height and
   * would otherwise keep rendering at the internal resolution it chose in
   * portrait, which on a 390x844 screen is about twice the pixels it should be.
   * That is a frame-rate defect only a rotating device ever shows.
   */
  const viewport = useViewportSize();
  /*
   * The bezel is off under high contrast: a brushed-steel gradient round the
   * edge of the frame is exactly the kind of decoration the setting exists to
   * spend its contrast budget on something else.
   */
  const showFrame = !state.accessibility.highContrast;

  useEffect(() => {
    // Not in dev: a worker holding a cache-first copy of an unbundled module
    // graph is a debugging session nobody asked for. `vite.config.ts` serves a
    // self-unregistering worker there instead.
    if (import.meta.env.PROD) pwa.register();
  }, []);

  // Forty-five seconds of watching a machine work, with both hands off the
  // glass, is exactly when a phone decides nobody is there.
  useWakeLock(
    ritual.machine.stage === 'processing' ||
      ritual.machine.stage === 'freezing' ||
      ritual.machine.stage === 'transforming',
  );

  /**
   * Comes back with the sound still on.
   *
   * iOS moves an `AudioContext` to `interrupted` when the app goes to the
   * background — a phone call, the app switcher, a notification — and does not
   * bring it back on its own. Without this, taking a call during a machine run
   * and returning finds a silent campfire, which for a product whose whole
   * machine narrative is carried by sound is the same as it being broken.
   * `unlock()` is safe to call again: it reuses the engine and only starts the
   * beds once.
   */
  useEffect(() => {
    if (!state.audioReady) return;
    const resume = (): void => {
      if (document.visibilityState !== 'visible') return;
      void audioRef.current?.unlock();
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [state.audioReady]);

  const dpr = useMemo(() => {
    // Low internal resolution, upscaled with nearest by the browser
    // (ADR-0003). This is the single largest performance lever in the build.
    const { height } = internalRenderSize(viewport.width, viewport.height, QUALITY[quality], state.render);
    return Math.max(0.12, Math.min(1, height / Math.max(1, viewport.height)));
  }, [quality, state.render, viewport.width, viewport.height]);

  const book = placeBook(viewport.width * dpr, viewport.height * dpr, 1 / dpr, state.accessibility.textScale, state.accessibility.highContrast);

  const picture = useMemo(() => rendererSettings(QUALITY[quality]), [quality]);

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: TOKENS.night }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      // Before it gets to the canvas: anything in the world that was pressed has the last word on where they go.
      onClickCapture={() => tapped.settle()}
    >
      <Canvas
        dpr={dpr}
        gl={picture.gl}
        camera={{ position: LAYOUT.trailStart, fov: 62, near: 0.05, far: 200 }}
        onCreated={({ gl, scene, camera, setEvents }) => {
          rendererRef.current = { gl, scene, camera };
          setEvents({ compute: aimedWhenPressed() });
          gl.setClearColor(0x070a0f, 1);
          /*
           * The world, named (spec §12, audit A5).
           *
           * Everything a player does out here is pixels as far as assistive
           * technology is concerned, and an unlabelled canvas is announced as
           * nothing at all. This does not pretend to make a 3D campsite
           * navigable without sight — the HUD's live regions carry the state
           * changes, and what is still missing is any way to *survey* what is
           * there, which is recorded as open in the audit. What it does is
           * stop the largest element on the page being anonymous.
           */
          gl.domElement.setAttribute('role', 'img');
          gl.domElement.setAttribute(
            'aria-label',
            'The campsite, in three dimensions. What happens here is described in the lines above and below it.',
          );
          // Exposed for the visual-inspection harness and the browser console.
          const handle = window.__someMore;
          if (handle) handle.three = { gl, scene, camera };
        }}
        shadows={picture.shadows}
      >
        <World
          store={store}
          state={state}
          onUse={useReach}
          roastControl={roastControl}
          onLiftSandwich={handleTakeSandwich}
          onFootfall={handleFootfall}
          onStrike={handleStrike}
          quality={quality}
          inspectingRef={inspectingRef}
          freeRef={freeRef}
          dippingRef={dipping}
          onPlug={handlePlug}
          glanceRef={glanceRef}
          onFrame={onFrame}
          arrivalRef={arrivalRef}
          onSimStep={onSimStep}
          player={player}
          intentRef={intentRef}
          campground={campground}
          tracks={tracks}
          onReachChange={setReach}
          grabbedFuelRef={grabbedFuel}
          onTheMachineRef={onTheMachine}
          onTheSmoreRef={onTheSmore}
        />
        <Swing settings={state.render} onFoot={ON_THEIR_FEET.has(ritual.stage)} />

        {/* The other people, when there are any. Nothing is constructed and
            nothing is drawn at a campsite of one. */}
        {campfire !== null && (
          <CampfireScene
            fire={campfire}
            ritual={ritual}
            settings={state.render}
            player={player}
            walkable={walkable}
            textScale={state.accessibility.textScale}
            tracks={tracks}
            inspectingRef={inspectingRef}
            ladders={ladders}
            audio={audioRef}
            micMuted={campfire.voice.muted}
          />
        )}
      </Canvas>

      {/*
        The device, over the world and under the HUD.

        Both are furniture rather than channels: nothing here is a control and
        nothing here says anything, so they carry no label, take no pointer,
        and sit between the canvas and the readable layer. The bezel is off
        under high contrast, where a brushed-steel gradient round the edge is
        exactly the sort of decoration that eats the contrast budget the
        setting exists to protect.
      */}
      <MotionBlink />
      <MotionVignette />
      <Frame width={viewport.width} enabled={showFrame} reducedMotion={state.render.reducedMotion} />

      <Hud
        frameInset={bezelInset(viewport.width, showFrame)}
        ritual={ritual}
        // Reachable with `k` as well, because every social act here needs a path that is not a gesture (spec §12).
        company={
          campfire !== null && !isAPage(state.overlay)
            ? {
                text: campfire.roster.visible.length > 0 ? `${headcount(campfire.roster.visible.length + 1)} at the fire` : campfireStatusWord(campfire.status),
                onOpen: () => store.setOverlay('campfire'),
              }
            : null
        }
        reach={reach}
        grip={throwRef.current}
        seated={player.seated}
        stickHolder={stickHolder}
        onUse={handleUse}
        onLieBack={handleLieBack}
        onBinoculars={handleBinoculars}
        onTorchFocus={handleTorchFocus}
        onSurvey={handleSurvey}
        onWind={handleWind}
        onCall={handleCall}
        onWalkOn={handleWalkOn}
        onWalkBack={handleWalkBack}
        onRadio={handleRadio}
        onDip={handleDip}
        onHands={handleHands}
        onOver={handleOver}
        onTurn={handleTurn}
        book={{ overhead: book.overhead, clearPx: Math.round(book.clear / dpr) }}
        tub={ritual.soak && canReachTub(ritual.soak, player) ? ritual.soak : null}
        onPlug={handlePlug}
        sheet={ritual.mothSheet && canReachSheet(ritual.mothSheet, player) ? ritual.mothSheet : null}
        onTorch={handleTorch}
        onStowRod={handleStowRod}
        /*
         * Nothing is offered while your hands are full of sandwich.
         *
         * Eating used to be an anchored stage, so the player had no position
         * worth speaking of and no reach prompt could appear. Freeing the camera
         * left them standing wherever the ritual finished — which is at the
         * machine — and the campsite politely offered them "The SM-01" while
         * they were biting into a s'more, on top of the bite targets. The
         * collision is how it was found; the nonsense is the actual defect.
         */
        exploring={
          !isAnchored(state.stage) &&
          state.stage !== 'arriving' &&
          !(ritual.sandwich !== null && !ritual.bite.finished)
        }
        stage={state.stage}
        subtitle={state.subtitle}
        controls={state.controls}
        notice={state.notice}
        noticeMore={state.noticeMore}
        withdraw={withdraw}
        onFoot={onFoot}
        survey={state.survey}
        ways={state.ways}
        textScale={state.accessibility.textScale}
        highContrast={state.accessibility.highContrast}
        subtitlesEnabled={state.accessibility.subtitles}
        seen={state.seen}
        told={toldOf(state.passport)}
        keepHints={state.accessibility.keepHints}
        onTold={handleTold}
        onSpeaking={handleSpeaking}
        {...(/* Exactly when walking is live, which is not the same as
                `exploring` above: that one also hides while a sandwich is in
                hand, and you can absolutely walk around eating one. This is
                the condition the pointer handler uses to decide whether
                movement input means anything, so the pad is on screen if and
                only if it would do something. And not over a book, nor over what
                they have knelt down to look at. */
        coarsePointer &&
        !isReading(ritual) &&
        ritual.looking === null &&
        !isAnchored(state.stage) &&
        state.stage !== 'arriving' &&
        state.overlay === 'none'
          ? {
              stick: <ThumbStick onMove={handleStick} textScale={state.accessibility.textScale} />,
            }
          : {})}
        {...((state.stage === 'eating' || state.stage === 'after') && ritual.sandwich && state.overlay === 'none'
          ? {
              biteRing: (
                <BiteRing
                  onBite={handleBite}
                  finished={ritual.bite.finished}
                  depths={ritual.bite.depths}
                />
              ),
            }
          : {})}
        {...(state.overlay === 'radio'
          ? {
              dock: (
                <RadioDial
                  ritual={ritual}
                  width={viewport.width - 2 * bezelInset(viewport.width, showFrame)}
                  height={viewport.height - 2 * bezelInset(viewport.width, showFrame)}
                  textScale={state.accessibility.textScale}
                  highContrast={state.accessibility.highContrast}
                  byFinger={coarsePointer}
                  byKeys={state.controls === 'keyboard'}
                  campsiteSeed={state.campsiteSeed}
                  onNotch={() => audioRef.current?.page('notch')}
                  onChange={() => store.touch()}
                />
              ),
            }
          : {})}
        onOpenPassport={openPassport}
        onOpenSettings={() => store.setOverlay('settings')}
        onFinishRoasting={handleFinishRoasting}
        onTakeSandwich={handleTakeSandwich}
        onLeaveSandwich={handleLeaveSandwich}
        inspecting={inspectingRef.current}
        freeRef={freeRef}
        onPhoto={handlePhoto}
        onOpenTerminal={() => store.setOverlay('terminal')}
      />

      {/* "Keep this campsite" and "there is a newer one" — both quiet, both
          dismissible, and neither of them allowed anywhere near the ritual. */}
      <PwaNotices
        stage={state.stage}
        overlayOpen={state.overlay !== 'none'}
        textScale={state.accessibility.textScale}
        highContrast={state.accessibility.highContrast}
      />

      {/* Fire tending affordances, shown only where they make sense */}
      {/* Kept as an accessibility fallback for anyone who cannot walk to the
          woodpile or aim a tap; the diegetic route is to reach for them. */}
      {/*
        Offered when they would do something, not for the whole roast.

        These two sat on screen for every second of roasting, which is the
        opposite of the spec's ethos -- you are supposed to reach for the
        woodpile, not press a button labelled with what pressing it does. They
        cannot simply go: while roasting your hands are on the stick and
        movement is locked, so there is no route to the woodpile without
        abandoning the marshmallow, and a fire you cannot feed is worse than a
        button.

        So they appear when the fire actually wants them. A flame dying back
        wants wood; a bed of coals that has gone quiet under ash wants raking.
        The rest of the time the frame belongs to the fire. Simplified gestures
        keeps both permanently, because for somebody relying on that setting a
        control that comes and goes is worse than one that is always there.
      */}
      {/*
        Raking is a thing you can do with a stick in your hand. Feeding the
        fire is not.
        
        "Add wood" was the shortcut that let a player skip the only genuinely
        consequential decision at the campsite. The woodpile has always handed
        back the species of the log you reached for, and the six woods differ
        by a factor of three in how fast they burn and by more than that in the
        bed they leave -- so a button that picks for you is a button that plays
        the fire game on your behalf and then hands you a worse sandwich for
        reasons you cannot see.
        
        Taking it away is what makes the rhythm real: you set the marshmallow
        down, walk to the pile, choose, and come back. Nothing is lost by
        leaving the fire for a minute -- the ember bed has a quarter of an hour
        in it -- and that is exactly the slack the night is supposed to have.
        
        Simplified gestures keeps both controls, because for somebody relying
        on that setting a walk to the woodpile is not a rhythm, it is a wall.
      */}
      {/*
        Only while your hands are free and you are at the fire.

        These sat over the top of the reveal and the first bite until this
        condition existed: a player looking at the sandwich they came for was
        being offered two controls for a fire behind them.
      */}
      {FIRESIDE_STAGES.has(state.stage) &&
        state.accessibility.simplifiedGestures &&
        state.overlay === 'none' && (
        <div
          style={{
            position: 'fixed',
            // In landscape on a notched phone the left inset is 59 pixels, and
            // without this both of these sit under the camera housing.
            left: 'calc(14px + env(safe-area-inset-left, 0px))',
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            zIndex: 25,
          }}
        >
          {state.accessibility.simplifiedGestures && (
            <SideButton label="Add wood" onClick={handleAddLog} textScale={state.accessibility.textScale} />
          )}
          {(state.stage === 'roasting' || fireWantsRaking) && (
            <SideButton label="Rake coals" onClick={handleRake} textScale={state.accessibility.textScale} />
          )}
          {(
            <SideButton label="Bank the coals" onClick={handleBank} textScale={state.accessibility.textScale} />
          )}
        </div>
      )}


      {state.overlay === 'passport' && (
        <Passport
          passport={state.passport}
          campsiteSeed={state.campsiteSeed}
          textScale={state.accessibility.textScale}
          highContrast={state.accessibility.highContrast}
          /*
            The bezel, in screen pixels.

            The drawn panels lay themselves out in buffer pixels and have to
            inset by the rail before they choose a rectangle, or the page is
            drawn partly under the steel. `Frame` still publishes it as
            `--sm-frame-inset`, which is what `PixelPanel` falls back to when
            nobody passes it; this is the same number by the route that cannot
            be missed.
          */
          frameInset={bezelInset(viewport.width, showFrame)}
          onClose={() => store.setOverlay('none')}
          onAddCode={() => store.setOverlay('scan')}
          onLink={(provider) => {
            /*
             * Optimistic, and then honest.
             *
             * The Passport is already this device's, so linking uploads it
             * rather than replacing it (spec §6.1) and showing it linked
             * immediately is the right first move. What was missing is the
             * second one: the service can refuse — a deployment with no Apple
             * or Google credentials answers `service_not_configured` rather
             * than trusting an id token nobody verified — and the booklet went
             * on saying "Linked with google" anyway. A Passport that claims an
             * account exists when none does is the one lie this object may not
             * tell.
             */
            const previous = state.passport.linkedProvider;
            store.set({ passport: { ...state.passport, linkedProvider: provider } });
            void syncRef.current?.link(provider, `dev-credential:${provider}`).then((linked) => {
              if (linked) return;
              store.set({ passport: { ...store.state.passport, linkedProvider: previous } });
              // Not a transcript of a sound, so not a subtitle: this has to
              // arrive whether or not subtitles are switched on.
              store.setNotice('No signing in here yet. Your Passport stays on this device.');
            });
          }}
        />
      )}

      {/*
        The wrapper code panel (spec §14, ADR-0008).

        Opened from the Passport, never on the boot path, and never constructed
        before somebody asks for it — the camera in particular is only reached
        by pressing a button that says so.
      */}
      {state.overlay === 'scan' && scanRef.current && (
        <Scan
          flow={scanRef.current}
          textScale={state.accessibility.textScale}
          highContrast={state.accessibility.highContrast}
          frameInset={bezelInset(viewport.width, showFrame)}
          onClose={() => store.setOverlay('none')}
          onCampInvite={(token) => {
            /*
             * A `camp` code is a campfire invitation, and its signature has
             * already been checked on this device — so a forged QR never
             * reaches the invite table. Then the service is asked where it
             * leads, and if a fire is lit there this page walks down the link
             * to it, invite in hand for the handshake. This used to stop at a
             * subtitle and a console line.
             */
            store.setSubtitle('[an invitation to someone else’s fire]');
            void (async () => {
              const result = await syncRef.current?.resolveInvite(token);
              if (result === undefined || !result.ok) {
                store.setNotice('That fire is out of reach tonight.');
                return;
              }
              if (result.value.sessionId === null) {
                store.setNotice(`Nobody is at ${result.value.campsiteName} tonight.`);
                return;
              }
              const url = new URL(location.href);
              url.search = '';
              url.searchParams.set('fire', result.value.sessionId);
              url.searchParams.set('invite', token);
              location.assign(url.toString());
            })();
          }}
        />
      )}

      {state.overlay === 'settings' && (
        <Settings
          render={state.render}
          accessibility={state.accessibility}
          audio={state.audio}
          frameInset={bezelInset(viewport.width, showFrame)}
          onRender={(partial) => store.updateRender(partial)}
          onAccessibility={(partial) => store.updateAccessibility(partial)}
          onAudio={(partial) => store.updateAudio(partial)}
          onClose={() => store.setOverlay('none')}
        />
      )}

      {campfire !== null && state.overlay === 'campfire' && (
        <CampfirePanel
          fire={campfire}
          textScale={state.accessibility.textScale}
          highContrast={state.accessibility.highContrast}
          frameInset={bezelInset(viewport.width, showFrame)}
          onClose={() => store.setOverlay('none')}
        />
      )}

      {state.overlay === 'terminal' && ritual.sandwich && (
        <Terminal
          sandwich={ritual.sandwich}
          textScale={state.accessibility.textScale}
          highContrast={state.accessibility.highContrast}
          frameInset={bezelInset(viewport.width, showFrame)}
          sync={syncRef.current}
          onClose={() => store.setOverlay('none')}
        />
      )}

      {/* The opening image: a trail in the dark. */}
      {state.stage === 'arriving' && (
        <Title
          line={walking ? wayLine : getEnvironment(state.environmentId)?.name ?? ''}
          walking={walking}
          textScale={state.accessibility.textScale}
          reducedMotion={state.render.reducedMotion}
          width={viewport.width}
          height={viewport.height}
        />
      )}
    </div>
  );
}

/** Shared, never mutated: the simulation only ever reads a look rate. */
const NO_LOOK = { yaw: 0, pitch: 0 } as const;
/** The keys that are feet. */
const WALKS: readonly string[] = ['w', 'a', 's', 'd'];

/** Between one leaf and the next, for a key that is held. */
const RIFFLES_MS = 210;
/** As far up as a thumb slides without the hand it is on moving. */
const SLID_ALL_THE_WAY_PX = 80;
/** A blade of grass is a thing to be particular about, so there is more of this one to every bit of that. */
const PULLED_ALL_THE_WAY_PX = 130;
/** And as far across as one slides, with all of somebody's weight behind it. */
const LEANT_ALL_THE_WAY_PX = 60;
/** Somebody who comes off a rail sooner after getting to the end of it than this has not read yet what is there. */
const TOLD_BY_S = 10;

/** What there is to hear, as its caption has it. */
const asHeard = (what: string): string => `${what.charAt(0).toLowerCase()}${what.slice(1)}`;

/** Something has been going on behind somebody's back for this long, seconds, before they are told which way to look. */
const HAD_THEIR_BACK_TO_IT_S = 25;
const LOOK = 'look';
/** A tap this near to the middle of a rail is on it, metres, and one from any further off than that is a walk. */
const ON_THE_RAIL_M = 0.22;
const STEPS_UP_FROM_M = 2.2;
/** A finger that has gone less far than this has not gone anywhere: nobody's is quite still. */
const SLIPS_PX = 8;

/** As anybody would say it, coming back from the woodpile. */
function headcount(people: number): string {
  return ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'][people] ?? 'A crowd';
}

/** Steps somebody takes before nobody has to tell them how. */
const FOUND_THEIR_FEET = 3;

/** When what is in front of them is the place, and not something in their hands. */
const ON_THEIR_FEET: ReadonlySet<RitualStage> = new Set(['arriving', 'at-fire', 'after']);

function SideButton({ label, onClick, textScale }: { label: string; onClick: () => void; textScale: number }): React.ReactElement {
  return (
    <button
      className="sm-focus"
      onClick={onClick}
      style={{
        ...type(textScale),
        background: 'linear-gradient(180deg, rgba(46,54,66,0.82), rgba(14,18,24,0.86))',
        color: 'rgba(232,224,205,0.92)',
        border: '2px solid rgba(166,179,194,0.34)',
        boxShadow: 'inset 2px 2px 0 rgba(200,215,235,0.20), inset -2px -2px 0 rgba(0,0,0,0.55)',
        padding: `${7 * textScale}px ${12 * textScale}px`,
        borderRadius: 0,
      }}
    >
      {label}
    </button>
  );
}

/** Eight bite targets arranged around the sandwich, matching the model. */
function BiteRing({
  onBite,
  finished,
  depths,
}: {
  onBite: (position: number) => void;
  finished: boolean;
  /** How much of each side has gone, which is what decides how it is held. */
  depths: readonly number[];
}): React.ReactElement {
  /*
   * Whether a keyboard is in the ring. Local, because nothing else needs it
   * and because the alternative — a global "is this a keyboard session" flag —
   * would be wrong: a player using both a mouse and a keyboard should get the
   * ring while they are tabbing and the clean shot the moment they are not.
   */
  const [keyboard, setKeyboard] = useState(false);
  // Said and not drawn. The hand has gone, which is the picture of it; the
  // words were left hanging over the fire by themselves.
  if (finished) return <span style={SR_ONLY}>Nothing left but crumbs.</span>;
  /*
   * A ring, not a row.
   *
   * These were eight buttons in a straight horizontal line at uniform spacing,
   * and two art reviews in a row read them as a progress counter — the first
   * when they still had the numerals 1 to 8 in them, the second after the
   * numerals had been replaced with pictures. Replacing the numbers was not
   * enough, because the *arrangement* was the tell: eight identical things
   * evenly spaced along a line is a meter however they are drawn, and §5.3
   * does not care what is inside the boxes.
   *
   * So they go where they actually are. The model has eight bite positions
   * around the sandwich; the control is now those eight positions, laid out
   * the way the sandwich is laid out, with the target for the near side at the
   * bottom and the far side at the top. It stops reading as a count because a
   * ring cannot count — there is no first one and no last one — and it starts
   * reading as what it is, which is a choice about where to bite.
   *
   * 44px targets, on as small a circle as they can be on without sharing any
   * pixels: eight squares at 45 degrees want a radius of the target times root
   * two, and 52 put a thumb in a seam on whichever of them the DOM had last.
   * They do not grow with the text. Nothing is written on them, nobody reaches
   * for one with a finger, and on the smallest phone at the largest size they
   * were over the buttons.
   */
  const target = 44;
  const radius = Math.ceil(target * Math.SQRT2);
  const box = radius * 2 + target;
  return (
    <div
      /*
       * Painted out, and painted back in the moment a keyboard arrives.
       *
       * The bite is done on the s'more itself now — `Sandwich` has always
       * carried a click handler that works out which side was touched from
       * where the ray hit, so the ring was a second way to say the same thing
       * and it was saying it badly. Two art reviews read these eight sprites
       * as scenery: "eight identical 8x8 flat brown squares with a notch,
       * evenly distributed, no scale variation, no motion", floating in the
       * middle of the payoff shot, at the emotional climax of the game.
       *
       * They are not scenery and they are not decoration either — they are the
       * only path to a bite for somebody who cannot use a pointer (§12), and
       * they are what a screen reader reads. So the elements stay exactly
       * where they were, at full size, in the document, in the right order,
       * and only their paint is taken away: `opacity: 0`, never `display:
       * none`, `visibility: hidden` or `aria-hidden`, which is the same rule
       * the drawn panels follow.
       *
       * And the ring comes back the instant one of them takes focus, because
       * a control that cannot be seen cannot be aimed at. A player tabbing
       * into the ring sees it appear under their focus ring; a player with a
       * thumb or a mouse touches the sandwich and never learns it was there.
       */
      onFocus={() => setKeyboard(true)}
      onBlur={() => setKeyboard(false)}
      style={{
        position: 'relative',
        width: box,
        height: box,
        flex: '0 0 auto',
        opacity: keyboard ? 1 : 0,
        // No transition: reduced motion is a setting and a control appearing
        // is not the place to spend it (§12).
        pointerEvents: keyboard ? 'auto' : 'none',
      }}
    >
      {Array.from({ length: 8 }, (_, i) => {
        // The near side at the bottom, clockwise from there, and turned when the
        // s'more is turned in the hand — so a keyboard player and a thumb are
        // talking about the same bite.
        const seen = sideAsSeen(i, depths);
        const angle = Math.PI / 2 + (seen / 8) * Math.PI * 2;
        return (
          <button
            key={i}
            className="sm-focus"
            aria-label={`Bite from side ${i + 1}`}
            onClick={() => onBite(i)}
            style={{
              position: 'absolute',
              left: box / 2 + Math.cos(angle) * radius - target / 2,
              top: box / 2 + Math.sin(angle) * radius - target / 2,
              width: target,
              height: target,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 0,
              background: 'transparent',
              border: 'none',
            }}
          >
            {/* The sprites run clockwise from the top, and the sides from the bottom. */}
            <Sprite name={biteSprite(seen + 4)} scale={1} />
          </button>
        );
      })}
    </div>
  );
}

/** Screen NDC → a walkable ground point, via the shared height function. */
function groundPointAt(
  camera: THREE.Camera,
  ndcX: number,
  ndcY: number,
  walkable: WalkableWorld,
): { x: number; y: number; z: number } | null {
  const direction = new ThreeVector3(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
  const hit = marchToGround(
    camera.position.x,
    camera.position.y,
    camera.position.z,
    direction.x,
    direction.y,
    direction.z,
    (x, z) => footing(walkable, x, z),
  );
  if (!hit) return null;
  // Never accept a destination outside the campsite.
  const distance = Math.hypot(hit.x, hit.z);
  if (distance > walkable.radius) {
    const scale = (walkable.radius - 0.4) / distance;
    return { x: hit.x * scale, y: hit.y, z: hit.z * scale };
  }
  return hit;
}

/** True when the thing in reach is the water or the stones beside it. */
function atTheWater(reach: Interactable | null): boolean {
  return reach !== null && (reach.id === 'water-edge' || reach.id === 'stones');
}

/**
 * The bearer token this device already has.
 *
 * `SyncEngine` writes the session here when it bootstraps an anonymous
 * account, and the socket needs the same one — the realtime edge shares an
 * auth model with the REST API rather than having a second one. Read rather
 * than plumbed so that a campsite of one constructs nothing.
 */
function persistedAuthToken(): string | null {
  try {
    const raw = localStorage.getItem('some-more/session/v1');
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as { auth?: { token?: unknown } };
    const token = parsed.auth?.token;
    return typeof token === 'string' && token.length > 0 ? token : null;
  } catch {
    return null;
  }
}

function campfireStatusWord(status: string): string {
  switch (status) {
    case 'joined':
      return 'At the fire';
    case 'joining':
    case 'connecting':
      return 'Walking in';
    case 'reconnecting':
      return 'Trail quiet';
    default:
      return 'Your own fire';
  }
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

/** What the machine is up to. That it has done, and that it will not, are to be heard; there are lights on it for the rest. */
function describeMachineEvent(events: readonly MachineEvent[]): Said | null {
  if (events.includes('completion-tone')) return 'the machine finishes';
  if (events.includes('compressor-start')) return seen('the compressor starts');
  if (events.includes('latch-clunk')) return seen('the latch clunks shut');
  if (events.includes('beep-reject')) return 'two low beeps: no';
  if (events.includes('vapour-release')) return seen('cold vapour spills out');
  if (events.includes('stage-blue')) return seen('the light turns blue');
  if (events.includes('door-seal')) return seen('the door seals');
  return null;
}

/** The one that a photograph is of: on the tray in front of them, or in their hand and not yet eaten. */
function smoreInFrame({ stage, onTray, sandwich }: RitualState): SandwichRecord | null {
  return stage === 'reveal' ? onTray : stage === 'eating' ? sandwich : null;
}

function describeMoment(ritual: RitualState): string {
  switch (ritual.stage) {
    case 'at-fire':
      return 'By the fire';
    case 'roasting':
      return 'Roasting';
    default:
      return 'The campsite';
  }
}

export { vec3 };
