/**
 * The Some More SM-01 transformation freezer (spec §3).
 *
 * Late-1990s industrial refrigeration, early-Y2K technology, restrained
 * functional minimalism. Silver aluminium, chipped institutional enamel,
 * smoked translucent plastic, dark rubber. Colour is functional only: amber
 * while hot and processing, icy blue while freezing and transforming.
 *
 * Every control is a real object the player operates. There is no "run" button
 * anywhere in this file, and there is no readout of anything countable: the
 * machine says what it is doing in words for a screen reader, and in light and
 * motion for everybody else (spec §5.3).
 *
 * The cabinet's shape and its unwrap live in `render/machineShell.ts`, which
 * has no React in it and can therefore be built and photographed offline. That
 * is deliberate: the unwrap is the part of this object most likely to be
 * silently wrong, and a render feature that is silently discarded looks
 * exactly like one that was never written.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  canPerform,
  coldness,
  displayText,
  indicatorColor,
  type MachineAction,
  type MachineState,
} from '@somemore/sim';
import type { MachineMark, MachineStand, Weathered } from '@somemore/content';
import {
  RIME_SHEET,
  chamberTexture,
  createLinerGeometry,
  createRimeGeometry,
  createTrayGeometry,
  puffTexture,
} from '../render/chamber.js';
import {
  CONFIRM,
  DESK_AT,
  DESK_LEAN,
  KEY,
  LAMP,
  PROGRAM_KEYS,
  READOUT,
  createConfirmGeometry,
  createKeyGeometry,
  createLensGeometry,
  keyTexture,
} from '../render/controlDesk.js';
import { seenThroughIt } from '../render/mist.js';
import { createWaterMaterial, type WaterUniforms } from '../render/water.js';
import { createPs1Material, pointSize, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import {
  BODY,
  CHAMBER,
  DOOR,
  DOOR_HINGE,
  GASKET,
  HANDLE_AT,
  LEVER_AT,
  LEVER_BALL,
  PANEL,
  TUBE,
  WINDOW,
  buildAluminiumTrim,
  buildDoorHandle,
  buildDoorLeaf,
  buildEnamelShell,
  buildGrilleSlats,
  buildLatch,
  buildLever,
  buildRubberTrim,
  buildSlabFrame,
} from '../render/machineShell.js';
import { createPlateTexture, createReadoutTexture, paintReadout } from '../render/machinePrint.js';
import { Rime, Scraps, cabinetRime, createGlow, doorRime, type RimeSheet } from '../render/rime.js';
import { PUDDLE, SETTLED_SHEET, landsOn, noGlow, puddleOf, runsMarked, settle, settledTexture } from '../render/settled.js';
import {
  MACHINE_ATLAS_SIZE,
  MACHINE_DOOR_ATLAS_SIZE,
  createMachineBodyEmissive,
  createMachineBodyTexture,
  createMachineDoorTexture,
  getTexture,
  type Outdoors,
} from '../render/textures.js';
import {
  GO_TARGET,
  LATCH_AT,
  LATCH_TARGET,
  LEVER_TARGET,
  MOUTH_TARGET,
  PROGRAM_TARGET,
  nextControl,
  type MachineControl,
} from './machineControls.js';

export interface MachineProps {
  machine: MachineState;
  settings: RenderSettings;
  onAction: (action: MachineAction) => void;
  /** Highlights whichever control the player should operate next. */
  hintEnabled?: boolean;
  /** How dark it is out, 0..1, asked every frame. The light over it is on a photocell. */
  darkness?: () => number;
  /** What it stands on at this campsite, and what else there is to see on it. */
  stands?: MachineStand | undefined;
  shows?: readonly MachineMark[] | undefined;
  /** What the weather there has done to its paint, and what colour the ground is that splashes up it, by day. */
  weathered?: Weathered | undefined;
  /** How many it has made for whoever is playing, up to this evening: where there is a tally, those are on it. */
  mine?: number;
  mud?: number | undefined;
  /** What the water of a puddle there is the colour of. */
  water?: string | undefined;
  /** How wet everything is, 0..1, asked every frame as well. */
  wet?: () => number;
}

/**
 * How big the painted skin is drawn.
 *
 * `low` used to get half, on the reasoning that a buffer 180 lines tall could
 * not show more. From where somebody stands to work it that is still 128 lines
 * to the metre, and half the sheet has 71: the name on the sign came out as
 * bars. The whole of it is a quarter of a megabyte.
 */
const ATLAS_SIZE = MACHINE_ATLAS_SIZE;
const DOOR_ATLAS_SIZE = MACHINE_DOOR_ATLAS_SIZE;

/**
 * The two colours light leaks from the vents in, per §3.1's table.
 *
 * Built once from hex, which `THREE.Color` reads as sRGB and converts into the
 * renderer's linear working space. Setting `.setRGB` with hand-mixed sRGB
 * ratios instead is the mistake this codebase has now made twice: the numbers
 * look right in the source and arrive about a stop and a half too dark.
 */
const VENT_AMBER = new THREE.Color(0xff8b33);
const VENT_ICE = new THREE.Color(0x9fd8ff);

/** Every shade a control can be lit, by what it is waiting for. */
const RESTING = 0;
const WAITING = 0.95;
const UNDER_THE_HAND = 1.7;

/** The colour of anything on it that is only saying it is ready (§3.1). */
const READY = 0xfff3df;
/** And of the lamp in it with the door open. */
const OPEN_DOOR = new THREE.Color(0xfff4e2);

/** How much air comes out of it at a time, and how big a breath is. */
const BREATHS = 44;
const BREATH_M = 0.17;
const OUT_OF_IT = new THREE.Vector3();

/**
 * Where each breath of the cold has got to: standing in the chamber, out over
 * the lip, down the front of the machine, and away along the ground.
 *
 * It is lit by the lamp in there, so it is white where it comes out and hardly
 * there by the time it is at anybody's feet. And what is in the chamber thins
 * faster than what has left it, because what they opened the door for is
 * behind it.
 */
function spill(geometry: THREE.BufferGeometry, t: number, strength: number, day: number): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const color = geometry.getAttribute('color') as THREE.BufferAttribute;
  const breadth = geometry.getAttribute('breadth') as THREE.BufferAttribute;
  const part = (from: number, to: number, at: number): number => Math.min(1, Math.max(0, (at - from) / (to - from)));
  for (let i = 0; i < BREATHS; i++) {
    const along = (t * 0.26 + i / BREATHS) % 1;
    const [side, own] = [((i * 0.618034) % 1) * 2 - 1, (i * 0.754878) % 1];
    const out = part(0.12, 0.42, along);
    const down = part(0.34, 0.66, along);
    const away = part(0.56, 1, along);
    position.setXYZ(
      i,
      side * (0.2 + down * 0.08 + away * (0.2 + own * 0.3)),
      0.42 + own * 0.24 * (1 - out) - down * down * 0.36,
      0.02 + own * 0.12 + out * 0.26 + down * 0.06 + away * (0.25 + own * 0.35),
    );
    const lit = 1 - down * 0.72 * (1 - day);
    const thick = Math.min(1, along / 0.06) * (1 - away) * (strength * strength + (strength - strength * strength) * out);
    color.setXYZW(i, 0.86 * lit, 0.95 * lit, lit, thick * (0.62 - down * 0.24));
    breadth.setX(i, 0.9 + own * 0.3 + down * 0.5 + away * 1.1);
  }
  position.needsUpdate = true;
  color.needsUpdate = true;
  breadth.needsUpdate = true;
}

/** And what comes up off a warm deck where the frost has come down on it. */
const OFF_THE_DECK = 16;

function steamOff(geometry: THREE.BufferGeometry, t: number, wet: number, day: number): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const color = geometry.getAttribute('color') as THREE.BufferAttribute;
  const breadth = geometry.getAttribute('breadth') as THREE.BufferAttribute;
  for (let i = 0; i < OFF_THE_DECK; i++) {
    const up = (t * 0.17 + i / OFF_THE_DECK) % 1;
    const [side, own] = [((i * 0.618034) % 1) * 2 - 1, (i * 0.754878) % 1];
    const at = BREATHS + i;
    position.setXYZ(at, -0.12 + side * 0.5 + Math.sin(up * 4 + i) * 0.05, 0.06 + up * (0.42 + own * 0.2), 0.42 + own * 0.45 + up * 0.08);
    const lit = 0.55 + 0.4 * day - up * 0.15;
    color.setXYZW(at, 0.94 * lit, 0.96 * lit, lit, wet * 0.34 * Math.min(1, up / 0.15) * (1 - up) ** 1.4);
    breadth.setX(at, 0.8 + up * 1.3 + own * 0.3);
  }
  position.needsUpdate = true;
  color.needsUpdate = true;
  breadth.needsUpdate = true;
}

export function Machine({
  machine,
  settings,
  onAction,
  hintEnabled = true,
  darkness = () => 1,
  stands,
  shows,
  weathered,
  mine = 0,
  mud,
  water,
  wet = () => 0,
}: MachineProps): React.ReactElement {
  const doorRef = useRef<THREE.Group>(null);
  const leverRef = useRef<THREE.Group>(null);
  const latchRef = useRef<THREE.Group>(null);
  const keyRefs = useRef<(THREE.Mesh | null)[]>([]);
  const confirmRef = useRef<THREE.Mesh>(null);
  const workLightRef = useRef<THREE.SpotLight>(null);
  const indicatorLightRef = useRef<THREE.PointLight>(null);
  const chamberLightRef = useRef<THREE.PointLight>(null);
  const coldLightRef = useRef<THREE.PointLight>(null);
  const doorRimeRef = useRef<THREE.Mesh>(null);
  const cabinetRimeRef = useRef<THREE.Mesh>(null);
  const chamberRimeRef = useRef<THREE.Mesh>(null);
  const scrapsRef = useRef<THREE.Mesh>(null);
  /** Which sheet of frost is painted next. */
  const turn = useRef(0);
  const vapourRef = useRef<THREE.Points>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  /*
   * The painted cabinet.
   *
   * This used to be `getTexture('enamel')` — a 128 px tile of near-white noise
   * — multiplied by a warm grey, on geometry whose UVs run 0..1 across every
   * box face. Three separate things were wrong with that and only the first
   * was visible in a screenshot.
   *
   * The colour put the machine within a few per cent of the handheld's own
   * cream bezel, so at any distance where the panel detail had gone the SM-01
   * dissolved into the frame around the screen. The tile carried no wear, no
   * graphic and no information about *where* anything was, so the machine the
   * game is named after had no food cue anywhere on it: it read as a kiosk, an
   * ATM, a small appliance. And the 0..1-per-face UVs meant the same tile was
   * stretched over the 0.86 m front and over a 0.03 m corner post, which is
   * the texel-density bug that made the grille slats read as a flat dark
   * rectangle until somebody looked at them.
   *
   * All three are the same fix: unwrap the cabinet onto its own elevations at
   * one honest scale, and paint the elevations.
   */
  const outdoors = useMemo<Outdoors | undefined>(
    () => (weathered && mud !== undefined ? { ...weathered, mud, dusty: shows?.includes('dusty') ?? false, salty: shows?.includes('rusted') ?? false } : undefined),
    [weathered, mud, shows],
  );
  const bodyTexture = useMemo(
    () =>
      createMachineBodyTexture({
        serial: machine.identity.serial,
        wear: machine.identity.wear,
        size: ATLAS_SIZE,
        ...(outdoors ? { outdoors } : {}),
      }),
    [machine.identity.serial, machine.identity.wear, outdoors],
  );
  const ventGlow = useMemo(() => createMachineBodyEmissive(ATLAS_SIZE), []);
  const doorTexture = useMemo(
    () =>
      createMachineDoorTexture({
        serial: machine.identity.serial,
        wear: machine.identity.wear,
        size: DOOR_ATLAS_SIZE,
      }),
    [machine.identity.serial, machine.identity.wear],
  );

  const enamel = useMemo(
    () =>
      createPs1Material({
        tier: 'ps1Plus',
        settings,
        map: bodyTexture,
        emissive: 0xff8b33,
        emissiveMap: ventGlow,
        // Off at rest. The frame loop raises it while the machine works and
        // swings it from amber to ice as the transformation turns real.
        emissiveIntensity: 0,
        roughness: 0.62,
        metalness: 0.04,
        holdsSnow: 0.9,
      }),
    [bodyTexture, ventGlow, settings],
  );
  const doorEnamel = useMemo(
    () => createPs1Material({ tier: 'ps1Plus', settings, map: doorTexture, roughness: 0.62, metalness: 0.04 }),
    [doorTexture, settings],
  );
  const aluminium = useMemo(
    () => createPs1Material({ tier: 'ps1Plus', settings, map: getTexture('aluminium', { size: 128 }), color: 0x8e9195, roughness: 0.52, metalness: 0.7 }),
    [settings],
  );
  const rubber = useMemo(
    () => createPs1Material({ tier: 'ps1Plus', settings, map: getTexture('rubber', { size: 64 }), roughness: 0.95 }),
    [settings],
  );
  /*
   * What a hand takes hold of, each with a light of its own.
   *
   * The one to use next used to have a pale see-through box drawn over it: a
   * pane the size of the door, a slab standing in the air round the lever. Now
   * the thing itself lights up, which is what it would do if somebody had
   * thought about it, and it is three fewer things to draw.
   */
  const grips = useMemo(() => {
    const metal = (): THREE.MeshStandardMaterial => {
      const map = getTexture('aluminium', { size: 128 });
      return createPs1Material({
        tier: 'ps1Plus', settings, map, color: 0x8e9195, roughness: 0.52, metalness: 0.7,
        emissive: READY, emissiveMap: map, emissiveIntensity: 0,
      });
    };
    const key = (): THREE.MeshStandardMaterial =>
      createPs1Material({
        tier: 'ps1Plus', settings, map: keyTexture(), vertexColors: true, roughness: 0.6,
        emissive: READY, emissiveMap: keyTexture(), emissiveIntensity: 0,
      });
    return { door: metal(), latch: metal(), lever: metal(), confirm: key(), programs: PROGRAM_KEYS.map(key) };
  }, [settings]);
  useEffect(
    () => () => {
      for (const material of [grips.door, grips.latch, grips.lever, grips.confirm, ...grips.programs]) material.dispose();
    },
    [grips],
  );
  const smokedPlastic = useMemo(
    () =>
      createPs1Material({
        tier: 'ps1Plus',
        settings,
        map: getTexture('smokedPlastic', { size: 64 }),
        roughness: 0.3,
        metalness: 0.1,
        transparent: true,
        // Smoked, not opaque: the file's own first line says you can watch
        // the transformation happen, and at 0.72 the s'more on the tray was
        // invisible behind it for the whole run.
        opacity: 0.55,
      }),
    [settings],
  );

  const plateTexture = useMemo(() => createPlateTexture(machine.identity, outdoors?.salty), [machine.identity, outdoors?.salty]);
  useEffect(() => () => plateTexture.dispose(), [plateTexture]);
  const plateMaterial = useMemo(
    () => createPs1Material({ tier: 'ps1Plus', settings, map: plateTexture, roughness: 0.6 }),
    [plateTexture, settings],
  );
  useEffect(() => () => plateMaterial.dispose(), [plateMaterial]);

  const steel = useMemo(
    () => createPs1Material({ tier: 'ps1Plus', settings, map: chamberTexture(), roughness: 0.92 }),
    [settings],
  );
  useEffect(() => () => steel.dispose(), [steel]);
  /*
   * The frost, on the door and in behind it. Two sheets of it, because the door
   * swings and because each machine freezes its own way.
   */
  const rime = useMemo(() => {
    const { serial, quirks } = machine.identity;
    const { ways } = machine.outside;
    const on = (sheet: Rime, geometry: THREE.BufferGeometry, lit: THREE.Texture = sheet.texture) => {
      const material = createPs1Material({
        tier: 'ps1Plus', settings, map: sheet.texture, roughness: 0.7,
        emissive: 0x000000, emissiveMap: lit,
      });
      material.alphaTest = 0.5;
      return { sheet, geometry, material, shown: '' };
    };
    const laid = (name: string, { across, down, panes, runs, geometry }: RimeSheet, lit?: THREE.Texture) =>
      on(new Rime(across, down, ways, `${serial}-${name}`, panes, runs), geometry, lit);
    const layout = doorRime(ways);
    const glow = createGlow(layout.glass);
    const door = laid('door', layout, glow);
    const falls = ways.to === 'sheets' ? new Scraps(door.sheet, serial, landsOn(stands)) : null;
    const scraps = falls && { falls, material: createPs1Material({ tier: 'ps1Plus', settings, map: falls.texture, roughness: 0.7, emissive: 0x000000, emissiveMap: falls.texture, side: THREE.DoubleSide }) };
    if (scraps) scraps.material.alphaTest = 0.5;
    return {
      // What is on the glass has the chamber's lamp behind it.
      door,
      scraps,
      cabinet: laid('cabinet', cabinetRime(ways, quirks.some(({ id }) => id === 'early-frost'))),
      // In there it is the machine's own cold and nobody's weather.
      chamber: on(new Rime(RIME_SHEET.across, RIME_SHEET.down, { ...ways, spreads: 'ferns', to: 'air', on: undefined }, serial), createRimeGeometry()),
      glow,
    };
  }, [machine.identity, machine.outside, settings, stands]);
  useEffect(
    () => () => {
      for (const { sheet, geometry, material } of [rime.door, rime.cabinet, rime.chamber]) {
        sheet.texture.dispose();
        geometry.dispose();
        material.dispose();
      }
      rime.glow.dispose();
      rime.scraps?.falls.texture.dispose();
      rime.scraps?.falls.geometry.dispose();
      rime.scraps?.material.dispose();
    },
    [rime],
  );
  const { gl, camera, scene } = useThree();
  useEffect(() => {
    // Before anybody could have got as far as the lever, so that nothing sticks when the first of it comes.
    const later = window.setTimeout(() => {
      for (const { geometry, material } of [rime.door, ...(rime.scraps ? [{ geometry: rime.scraps.falls.geometry, material: rime.scraps.material }] : [])]) {
        void gl.compileAsync(new THREE.Mesh(geometry, material), camera, scene).catch(() => undefined);
      }
    }, 3000);
    return () => window.clearTimeout(later);
  }, [rime, gl, camera, scene]);
  /** What is under it here, and round the foot of it, and on the top. */
  const settled = useMemo(() => {
    if (!stands) return null;
    const { paint, geometry, hung, dark } = settle(stands, shows ?? [], machine.identity.serial, runsMarked(machine.identity.lifetimeRuns) + mine);
    const map = settledTexture(paint);
    // The same kind of material as the landmarks are, so that there is not one more to get ready.
    const material = createPs1Material({ tier: 'ps1Plus', settings, map, emissive: 0xffffff, emissiveMap: noGlow(), roughness: 1, sheen: 0.35, vertexColors: true, holdsSnow: 1, flecks: [SETTLED_SHEET, 0.22] });
    return { geometry, hung, map, material, dark };
  }, [stands, shows, machine.identity.serial, machine.identity.lifetimeRuns, mine, settings]);
  useEffect(
    () => () => {
      if (!settled) return;
      settled.geometry?.dispose();
      settled.hung?.dispose();
      settled.map.dispose();
      releasePs1Material(settled.material);
      settled.material.dispose();
    },
    [settled],
  );
  const puddle = useMemo(() => {
    if (!shows?.includes('puddle') || !water) return null;
    const material = createWaterMaterial(settings, 'tarn', 0.72, water, { value: new THREE.Vector4(0.0016, 0.02, 0, 0) });
    const own = material.userData['water'] as WaterUniforms;
    // The machine is between it and the fire. And it is a mirror before it is anything else, there is so little of it.
    own.uFlame.value.w = 0;
    own.uFireOn.value.set(0, 1);
    own.uGlaze.value = 3;
    return { geometry: puddleOf(machine.identity.serial), material };
  }, [shows, water, machine.identity.serial, settings]);
  useEffect(
    () => () => {
      if (!puddle) return;
      puddle.geometry.dispose();
      releasePs1Material(puddle.material);
      puddle.material.dispose();
    },
    [puddle],
  );
  const inside = useMemo(
    () => ({ liner: createLinerGeometry(), tray: createTrayGeometry() }),
    [],
  );
  useEffect(() => () => Object.values(inside).forEach((geometry) => geometry.dispose()), [inside]);

  /*
   * The cabinet's static geometry, merged by material.
   *
   * Empty dependency arrays because every input is a module constant: this is
   * built once per mount and the shape never varies by campsite or by
   * settings. Disposed on unmount, because unlike a JSX `<boxGeometry>` —
   * which react-three-fiber owns and cleans up — geometry passed in through
   * the `geometry` prop belongs to whoever made it, and the machine remounts
   * whenever the campsite changes.
   */
  const enamelShell = useMemo(() => buildEnamelShell(), []);
  const aluminiumTrim = useMemo(() => buildAluminiumTrim(), []);
  const rubberTrim = useMemo(() => buildRubberTrim(), []);
  const grilleSlats = useMemo(() => buildGrilleSlats(), []);
  const doorLeaf = useMemo(() => buildDoorLeaf(), []);
  const doorGasket = useMemo(() => buildSlabFrame(GASKET, WINDOW), []);
  /**
   * One material for the seven slats, which used to carry seven identical ones.
   *
   * And a bare `MeshStandardMaterial` with no map, which is the last one in the
   * world scene: every other surface on this cabinet goes through
   * `createPs1Material` and wears a tile, so the grille was the one part of the
   * SM-01 that had no affine swim, no jitter-consistent shading and no grain —
   * a flat dark rectangle in the middle of a textured machine.
   */
  const grillePlastic = useMemo(
    () =>
      createPs1Material({
        tier: 'ps1Plus',
        settings,
        map: getTexture('smokedPlastic', { size: 64 }),
        color: 0x6e737a,
        roughness: 0.9,
      }),
    [settings],
  );
  const deskParts = useMemo(
    () => ({
      programs: ([0, 1, 2] as const).map((which) => createKeyGeometry(which)),
      confirm: createConfirmGeometry(),
      lens: createLensGeometry(),
      handle: buildDoorHandle(),
      latch: buildLatch(),
      lever: buildLever(),
    }),
    [],
  );
  useEffect(() => {
    const owned = [
      enamelShell, aluminiumTrim, rubberTrim, grilleSlats, doorLeaf, doorGasket,
      ...deskParts.programs, deskParts.confirm, deskParts.lens, deskParts.handle, deskParts.latch, deskParts.lever,
    ];
    return () => {
      for (const geometry of owned) geometry.dispose();
      grillePlastic.dispose();
    };
  }, [enamelShell, aluminiumTrim, rubberTrim, grilleSlats, doorLeaf, doorGasket, deskParts, grillePlastic]);

  /**
   * The lamp's glass.
   *
   * It was a flat colour, and with nothing lit behind it that colour was black:
   * a hole in the front of the machine. Unlit it is dark amber glass, which the
   * light over the desk finds the edge of.
   */
  const lensMaterial = useMemo(
    () =>
      createPs1Material({
        tier: 'ps1Plus', settings, map: keyTexture(), color: 0x4a2c14, roughness: 0.18,
        emissive: 0x000000, emissiveMap: keyTexture(), emissiveIntensity: 1.5,
      }),
    [settings],
  );
  useEffect(() => () => lensMaterial.dispose(), [lensMaterial]);
  /*
   * What the tube's light points at, which has to be in the scene to be
   * anywhere. A light's own target is not, unless somebody puts it there: this
   * one was given a place and left out, so it stayed at the middle of the
   * world, and the light meant for the controls shone at the campfire.
   */
  const workLightAim = useMemo(() => new THREE.Object3D(), []);
  const tubeMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), []);
  useEffect(() => () => tubeMaterial.dispose(), [tubeMaterial]);

  const readout = useMemo(() => createReadoutTexture(), []);
  const readoutMaterial = useMemo(() => new THREE.MeshBasicMaterial({ map: readout, toneMapped: false }), [readout]);
  useEffect(
    () => () => {
      readout.dispose();
      readoutMaterial.dispose();
    },
    [readout, readoutMaterial],
  );
  const flickers = useMemo(
    () => machine.identity.quirks.some((quirk) => quirk.id === 'flicker-segment'),
    [machine.identity],
  );

  // Cold air that spills out when the door opens.
  const vapourGeometry = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const many = BREATHS + OFF_THE_DECK;
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(many * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(many * 4), 4));
    geometry.setAttribute('breadth', new THREE.BufferAttribute(new Float32Array(many), 1));
    return geometry;
  }, []);
  const vapourMaterial = useMemo(() => {
    const material = new THREE.PointsMaterial({
      map: puffTexture(),
      vertexColors: true,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
      // three's own fog paints a thing out where this game's hazes it.
      fog: false,
    });
    // It opens out as it goes, which a point has no way of doing by itself.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute float breadth;\n${shader.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = size * breadth;')}`;
    };
    return material;
  }, []);
  useEffect(
    () => () => {
      vapourGeometry.dispose();
      vapourMaterial.dispose();
    },
    [vapourGeometry, vapourMaterial],
  );

  const shownRef = useRef('');

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;

    // --- Door -------------------------------------------------------------
    const door = doorRef.current;
    if (door) {
      // Hinged at the left edge and swung wide — about 120°, the way an
      // upright freezer actually opens. At 90° the door sits square across
      // the opening and hides the chamber from anyone standing in front of
      // it, which is exactly where the player stands for the reveal.
      door.rotation.y = -machine.door * DOOR_HINGE.swing;
    }

    // --- Latch and lever --------------------------------------------------
    const latch = latchRef.current;
    if (latch) latch.rotation.z = -machine.latch * 1.15;
    const lever = leverRef.current;
    if (lever) lever.rotation.x = machine.lever * 1.05;

    // --- Indicator --------------------------------------------------------
    const [r, g, b] = indicatorColor(machine);
    // The amber lamp is an incandescent: it breathes rather than switching.
    const breathe = machine.amber > 0.1 ? 0.92 + Math.sin(t * 2.2) * 0.08 * settings.flicker : 1;
    lensMaterial.emissive.setRGB(r * breathe, g * breathe, b * breathe);
    if (indicatorLightRef.current) {
      indicatorLightRef.current.color.setRGB(
        r || 0.001,
        g || 0.001,
        b || 0.001,
      );
      // Dim white is a lamp that is on. It is not one that lights anything.
      indicatorLightRef.current.intensity = Math.max(0, Math.max(r, g, b) - 0.4) * 0.33;
    }

    /*
     * --- Vent light -------------------------------------------------------
     *
     * The condenser bay, the drip-tray slot and the plant vents at the back,
     * lit through the emissive mask. This is the machine's only readable state
     * from more than three metres away: a run takes the better part of a
     * minute and, before this, a working SM-01 and a dead one were the same
     * object from across the clearing. It is light and colour, not a bar and
     * not a countdown — §5.3 leaves that as the only honest option, and §3.1's
     * table already says what the two colours mean.
     */
    const cold = coldness(machine);
    const level = Math.max(machine.amber, cold * 0.85);
    // Reduced motion gets the same light, held still (PRODUCT_SPEC §12).
    const shimmer = settings.reducedMotion ? 1 : 0.88 + Math.sin(t * 1.7) * 0.12 * settings.flicker;
    enamel.emissive.lerpColors(VENT_AMBER, VENT_ICE, cold > 0 ? cold / (cold + machine.amber + 1e-6) : 0);
    // `fireBrightness` is the accessibility control for how hard anything in
    // this world is allowed to glow, and this glows.
    enamel.emissiveIntensity = level * 0.85 * settings.fireBrightness * shimmer;
    if (coldLightRef.current) coldLightRef.current.intensity = cold * 1.1;

    // --- What is waiting for a hand ---------------------------------------
    const pulse = settings.reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(t * 3.1);
    const next = nextControl(machine);
    const lit = (id: MachineControl): number =>
      !hintEnabled || next !== id ? RESTING : hovered === id ? UNDER_THE_HAND : WAITING * pulse;
    const ease = settings.reducedMotion ? 1 : 1 - Math.exp(-14 * delta);
    grips.door.emissiveIntensity = lit('door');
    grips.latch.emissiveIntensity = lit('latch');
    grips.lever.emissiveIntensity = lit('lever');
    const choosing = canPerform(machine, 'set-program');
    PROGRAM_KEYS.forEach(({ program }, i) => {
      // Like the keys on an old radio: the one that is in stays in, with its
      // light on, until another one goes down.
      const chosen = machine.program === program;
      const material = grips.programs[i];
      if (material) {
        const under = choosing && hintEnabled && hovered === `program-${program}`;
        material.emissiveIntensity = under ? 0.8 : chosen ? 0.42 : choosing && hintEnabled ? 0.1 : RESTING;
      }
      const cap = keyRefs.current[i];
      if (cap) cap.position.z += ((chosen ? -KEY.travel : 0) - cap.position.z) * ease;
    });
    grips.confirm.emissiveIntensity = machine.confirmed ? 0.42 : lit('confirm') * 0.8;
    if (confirmRef.current) {
      confirmRef.current.position.z += ((machine.confirmed ? -CONFIRM.travel : 0) - confirmRef.current.position.z) * ease;
    }

    // --- The tube over the sign -------------------------------------------
    // On a photocell, like every light that is left on in a wood.
    const night = Math.min(1, Math.max(0, darkness() * 1.4 - 0.1));
    if (workLightRef.current) workLightRef.current.intensity = 0.25 + night * 1.95;
    tubeMaterial.color.setScalar(0.5 + night * 0.5);
    // What it stands on gets darker by night with the floor round it, though
    // not as much: pale concrete on black earth was a lamp. And in the rain.
    if (settled) {
      const soaked = wet();
      settled.material.color.setScalar((1 - settled.dark * night) * (1 - 0.34 * soaked));
      settled.material.roughness = 1 - 0.55 * soaked;
    }

    // --- In the chamber ---------------------------------------------------
    // White when the door is open, like any freezer. Shut, it is whatever the
    // machine is doing in there, which is what the window is for.
    if (chamberLightRef.current) {
      const working = (1 - machine.door) * level * 3 * settings.fireBrightness * shimmer;
      chamberLightRef.current.color.copy(enamel.emissive).lerp(OPEN_DOOR, machine.door);
      chamberLightRef.current.intensity = machine.door * 0.22 + working;
    }

    // --- Frost ------------------------------------------------------------
    const { come, gone, washed } = machine.outside;
    const sheets = [
      { on: rime.door, mesh: doorRimeRef.current, much: come, less: gone },
      // Less of it in there, so that there is somewhere for the s'more to be.
      { on: rime.chamber, mesh: chamberRimeRef.current, much: machine.frost * 0.72, less: 0 },
      { on: rime.cabinet, mesh: cabinetRimeRef.current, much: come, less: gone },
    ];
    let painted = false;
    sheets.forEach((_, i) => {
      // One of them at a time, and every one of them in its turn.
      const which = (turn.current + i) % sheets.length;
      const { on, mesh, much, less } = sheets[which]!;
      const any = much > 0.005 || on.sheet.marked;
      if (mesh) mesh.visible = any && (mesh.visible || !painted || on.shown !== '');
      // And only when there is anything new to see, which is not every frame.
      const now = [much, less, washed].map((part) => Math.round(part * 200)).join();
      if (!any || now === on.shown || painted) return;
      painted = true;
      turn.current = which + 1;
      on.shown = now;
      on.sheet.show(much, less, washed);
      if (mesh) mesh.visible = true;
    });
    if (rime.scraps && scrapsRef.current && door) scrapsRef.current.visible = rime.scraps.falls.step(settings.reducedMotion ? 1 : come > 0 ? gone : 1, door, delta);
    rime.door.material.emissive.copy(enamel.emissive).multiplyScalar(level * 0.8 * settings.fireBrightness * shimmer * (1 - machine.door));

    // --- Cold air -----------------------------------------------------------
    const vapour = vapourRef.current;
    if (vapour) {
      const { wet } = machine.outside;
      const spills = machine.vapour > 0.01;
      vapour.visible = spills || wet > 0.01;
      if (vapour.visible) {
        vapourMaterial.size = pointSize(BREATH_M, state.camera);
        vapourMaterial.opacity = seenThroughIt(vapour.getWorldPosition(OUT_OF_IT).distanceTo(state.camera.position));
        const still = settings.reducedMotion ? 0 : t;
        if (spills) spill(vapourGeometry, still, machine.vapour, 1 - night);
        if (wet > 0.01) steamOff(vapourGeometry, still, wet, 1 - night);
        vapourGeometry.setDrawRange(spills ? 0 : BREATHS, (spills ? BREATHS : 0) + (wet > 0.01 ? OFF_THE_DECK : 0));
      }
    }

    // --- Readout ------------------------------------------------------------
    // A worn unit's log says one segment is intermittent. A few times a minute,
    // for a fifth of a second, it is.
    const text = displayText(machine);
    const dropped = flickers && !settings.reducedMotion && Math.sin(Math.floor(t * 5) * 12.9898) > 0.93;
    if (`${text}${dropped}` !== shownRef.current) {
      shownRef.current = `${text}${dropped}`;
      paintReadout(readout, text, dropped);
    }
  });

  /*
   * Pressing one thing presses one thing.
   *
   * A ray goes on through whatever it meets, and everything along it that
   * answers to a press is told. That is how the programmes could be pressed
   * through a shut door, by somebody who knew where on it to press.
   */
  const act = (action: MachineAction) => (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    onAction(action);
  };

  const canClose = canPerform(machine, 'close-door');
  const canLatch = canPerform(machine, 'engage-latch');
  const canConfirm = canPerform(machine, 'confirm');
  const canPull = canPerform(machine, 'pull-lever');
  const canRelease = canPerform(machine, 'release-latch');
  const canOpen = canPerform(machine, 'open-door');
  /*
   * Putting the s'more in, which had no pointer target at all.
   *
   * Every other control on this cabinet is a mesh you click: the door, the
   * latch, the three programmes, the confirm, the lever. Loading was the one
   * step of twelve that existed solely as the `L` key, so on a touchscreen the
   * ritual simply stopped at "Put it in." with nothing to put it in with. The
   * first person to play this said, in as many words, that they did not know
   * how to get the sandwich into the machine. They were right: there was no
   * way.
   *
   * It went unnoticed because every end-to-end test -- acceptance, access, and
   * `mobile.spec.ts`, whose whole subject is whether the ritual fits in the
   * hand -- performs this step through `window.__someMore.actions`, the debug
   * bridge. A suite that reaches around the interaction it is testing will
   * report that the ritual works right up until somebody tries it.
   */
  // And only for somebody who has one. The lit pad was in there for anybody who
  // had opened its door to have a look, and pressing it froze nothing at all.
  const canLoad = hintEnabled && canPerform(machine, 'load');

  const pointerProps = (id: string) => ({
    onPointerOver: (event: { stopPropagation: () => void }) => {
      event.stopPropagation();
      setHovered(id);
      if (typeof document !== 'undefined') document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      setHovered((current) => (current === id ? null : current));
      if (typeof document !== 'undefined') document.body.style.cursor = 'auto';
    },
  });

  return (
    <group name="sm-01">
      {/*
        The cabinet's static shell, merged.

        This was thirty-seven separate boxes on three shared materials — the
        single largest draw-call spender in the product, at a measured 117 of
        a 120 budget for the arrival frame. Every one of them has a fixed
        transform inside this group and none of them is a pointer target, so
        they are three meshes now. What moves (the door, the latch, the
        lever), what is touched (the tray, the programmes, the confirm) and
        what comes and goes (the frost, the window, the hints) is untouched
        below.

        Everything added since — the crown board, the hinges, the drip tray,
        the placard's mounting plate — went into these same three geometries
        for the same reason. The budget the SM-01 has left is triangles, not
        draw calls, so detail is bought with paint and with merged boxes and
        never with another mesh.
      */}
      <mesh material={enamel} geometry={enamelShell} castShadow receiveShadow />
      <mesh material={aluminium} geometry={aluminiumTrim} castShadow />
      <mesh material={rubber} geometry={rubberTrim} />
      {settled?.geometry && <mesh name="stands-on" material={settled.material} geometry={settled.geometry} receiveShadow />}
      {puddle && <mesh name="puddle" material={puddle.material} geometry={puddle.geometry} position={[PUDDLE.x, PUDDLE.y, PUDDLE.z]} renderOrder={1} />}

      {/* --- Chamber and door ------------------------------------------- */}
      <mesh material={steel} geometry={inside.liner} />
      <mesh ref={chamberRimeRef} name="chamber-rime" material={rime.chamber.material} geometry={rime.chamber.geometry} visible={false} />
      <mesh ref={cabinetRimeRef} name="cabinet-rime" material={rime.cabinet.material} geometry={rime.cabinet.geometry} visible={false} />
      {rime.scraps && <mesh ref={scrapsRef} name="fallen-rime" material={rime.scraps.material} geometry={rime.scraps.falls.geometry} visible={false} frustumCulled={false} />}

      <mesh name="tray" material={steel} geometry={inside.tray} receiveShadow />

      {/*
        A lit pad on the tray while it is waiting to be loaded, and the whole of
        the open mouth to press.

        The tray is a thin aluminium shelf inside a dark box, and "click the
        shelf" is not a thing anybody guesses. This is the same hint treatment
        the lever and the latch get, on the one control that needed it most and
        did not have it.
      */}
      {canLoad && (
        <>
          <mesh
            position={[0, CHAMBER.centreY - CHAMBER.height / 2 + 0.023, BODY.depth / 2 - 0.18]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[CHAMBER.width - 0.09, 0.26]} />
            <meshBasicMaterial
              color={0xffd9a0}
              transparent
              opacity={hovered === 'tray' ? 0.34 : 0.2}
              toneMapped={false}
            />
          </mesh>
          <mesh
            name="target-mouth"
            visible={false}
            position={[...MOUTH_TARGET.at]}
            onClick={act({ type: 'load' })}
            {...pointerProps('tray')}
          >
            <boxGeometry args={[...MOUTH_TARGET.size]} />
          </mesh>
        </>
      )}

      <group ref={doorRef} position={[...DOOR_HINGE.at]}>
        {/*
          The door is a frame around the window, not a slab with a pane glued
          to its face.

          It was a slab. The smoked pane sat proud of an unbroken 55 mm of
          enamel, so nothing behind it could ever show: the s'more on the tray
          was drawn every frame of the run and seen in none of them, and the
          pane's own comment -- "you can watch the transformation happen" --
          was a description of an intention. The same is true of the gasket
          behind it, which was a second solid sheet. Both are cut the way the
          chamber mouth is cut into the front face above.

          Its skin is its own texture rather than the body atlas, because the
          leaf swings 120° away from everything else on the cabinet and its UVs
          are in its own frame. Same material count, so it costs nothing — and
          it is where the best wear on the whole object lives, since the door
          is the part the player's own hand is about to be all over.
        */}
        <mesh
          name="door"
          material={doorEnamel}
          geometry={doorLeaf}
          castShadow
          onClick={canClose ? act({ type: 'close-door' }) : canOpen ? act({ type: 'open-door' }) : undefined}
          {...pointerProps('door')}
        />
        {/* Smoked window, set into the hole: you can watch the transformation happen */}
        <mesh
          material={smokedPlastic}
          position={[WINDOW.x, WINDOW.y, 0.024]}
          onClick={canClose ? act({ type: 'close-door' }) : canOpen ? act({ type: 'open-door' }) : undefined}
          {...pointerProps('door')}
        >
          <boxGeometry args={[WINDOW.width, WINDOW.height, 0.048]} />
        </mesh>
        {/* Frost, on the glass and then on the enamel round it. A sheet over
            the whole cabinet washed it out to a white slab, and it is the door
            that somebody is looking at. */}
        <mesh ref={doorRimeRef} name="door-rime" material={rime.door.material} geometry={rime.door.geometry} visible={false} />
        {/* Door gasket, a rubber frame with the same hole in it */}
        <mesh material={rubber} geometry={doorGasket} />
        {/* Handle */}
        <mesh material={grips.door} geometry={deskParts.handle} position={[...HANDLE_AT]} castShadow />
        {/* And whatever somebody has tied to it. */}
        {settled?.hung && <mesh name="hung-on-it" geometry={settled.hung} material={settled.material} castShadow />}
      </group>

      {/* --- Latch ------------------------------------------------------- */}
      <group ref={latchRef} position={[...LATCH_AT]}>
        <mesh material={grips.latch} geometry={deskParts.latch} castShadow />
        <mesh
          name="target-latch"
          visible={false}
          position={[...LATCH_TARGET.at]}
          onClick={canLatch ? act({ type: 'engage-latch' }) : canRelease ? act({ type: 'release-latch' }) : undefined}
          {...pointerProps('latch')}
        >
          <boxGeometry args={[...LATCH_TARGET.size]} />
        </mesh>
      </group>

      {/* --- Rating plate ------------------------------------------------- */}
      {/* On the aluminium plate that is part of the trim, a millimetre proud. */}
      <mesh
        material={plateMaterial}
        position={[
          PANEL.plate.x,
          PANEL.plate.y,
          BODY.depth / 2 + PANEL.plate.depth - 0.007 + PANEL.decal.standoff,
        ]}
      >
        <planeGeometry args={[PANEL.decal.width, PANEL.decal.height]} />
      </mesh>

      {/*
        --- The desk ---------------------------------------------------------

        What answers to a press is not what is drawn: see `PressTarget`.
        `visible={false}` keeps it out of the picture and not out of the way of
        a ray.
      */}
      <group position={[DESK_AT[0], DESK_AT[1], DESK_AT[2]]} rotation={[-DESK_LEAN, 0, 0]} name="desk">
        <mesh material={readoutMaterial} position={[READOUT.x, READOUT.y, 0.002]}>
          <planeGeometry args={[READOUT.width, READOUT.height]} />
        </mesh>
        <mesh material={lensMaterial} geometry={deskParts.lens} position={[LAMP.x, LAMP.y, 0.008]} />
        <pointLight ref={indicatorLightRef} position={[LAMP.x, LAMP.y, 0.2]} distance={2.2} decay={1.4} />

        {PROGRAM_KEYS.map(({ program, x }, i) => (
          <group key={program} position={[x, KEY.y, 0]}>
            <mesh
              ref={(mesh) => {
                keyRefs.current[i] = mesh;
              }}
              geometry={deskParts.programs[i]}
              material={grips.programs[i]}
            />
            <mesh
              name={`target-${program}`}
              visible={false}
              position={[...PROGRAM_TARGET.at]}
              onClick={canPerform(machine, 'set-program') ? act({ type: 'set-program', program }) : undefined}
              {...pointerProps(`program-${program}`)}
            >
              <boxGeometry args={[...PROGRAM_TARGET.size]} />
            </mesh>
          </group>
        ))}

        <group position={[CONFIRM.x, CONFIRM.y, 0.006]}>
          <mesh ref={confirmRef} geometry={deskParts.confirm} material={grips.confirm} />
          <mesh
            name="target-confirm"
            visible={false}
            position={[...GO_TARGET.at]}
            onClick={canConfirm ? act({ type: 'confirm' }) : undefined}
            {...pointerProps('confirm')}
          >
            <boxGeometry args={[...GO_TARGET.size]} />
          </mesh>
        </group>
      </group>

      {/* --- Lever: the commitment moment -------------------------------- */}
      <group ref={leverRef} position={[LEVER_AT.x, LEVER_AT.y, LEVER_AT.z]}>
        <mesh material={grips.lever} geometry={deskParts.lever} castShadow />
        <mesh material={rubber} position={[0, LEVER_BALL.y, LEVER_BALL.z]}>
          <sphereGeometry args={[0.032, 8, 6]} />
        </mesh>
        <mesh
          name="target-lever"
          visible={false}
          position={[...LEVER_TARGET.at]}
          onClick={canPull ? act({ type: 'pull-lever' }) : undefined}
          {...pointerProps('lever')}
        >
          <boxGeometry args={[...LEVER_TARGET.size]} />
        </mesh>
      </group>

      {/* --- Grille and service panel ------------------------------------ */}
      <mesh geometry={grilleSlats} material={grillePlastic} />

      {/* Chamber lamp. A freezer lights its own interior when the door opens —
          functional, diegetic, and the only reason the tray and the sandwich
          are legible standing in a dark campsite. */}
      <pointLight
        ref={chamberLightRef}
        position={[0, CHAMBER.centreY + 0.15, BODY.depth / 2 - 0.1]}
        distance={1.1}
        decay={1.4}
        intensity={0}
      />

      {/*
        The tube over the sign, and what it throws.

        Down and a little back: on the sign, on the desk, down the door and on
        the ground somebody stands on, and not on the trees behind it, which the
        hood is between. It falls off with distance and not with the square of
        it, which is what a tube does. Set a little in front of the glass, so
        that a door standing under it is lit and not only grazed.
      */}
      <mesh material={tubeMaterial} position={[0, TUBE.y, TUBE.z]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[TUBE.radius, TUBE.radius, TUBE.length, 6]} />
      </mesh>
      <primitive object={workLightAim} position={[0, 0.6, 0.25]} />
      <spotLight
        ref={workLightRef}
        position={[0, TUBE.y - 0.01, TUBE.z + 0.17]}
        target={workLightAim}
        angle={1.08}
        penumbra={0.6}
        distance={4.5}
        decay={1}
        intensity={0}
        color={0xe9efe6}
      />

      {/* Cold pool of light on the floor while the machine runs. Up at the
          vents it comes out of: at the height of a boot it was a white spot
          the size of one. */}
      <pointLight
        ref={coldLightRef}
        position={[0, 0.26, BODY.depth / 2 + 0.42]}
        distance={2.4}
        decay={2}
        intensity={0}
        color={0x9fd8ff}
      />

      {/* Never left out for being out of the picture. That is worked out once,
          from where the points were to begin with, which is the floor, and at
          the reveal nobody is looking at the floor: it was never drawn. */}
      <points ref={vapourRef} geometry={vapourGeometry} material={vapourMaterial} frustumCulled={false} />
    </group>
  );
}
