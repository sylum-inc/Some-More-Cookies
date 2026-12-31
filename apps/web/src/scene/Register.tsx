/**
 * The book out of the tin, held open in front of them.
 *
 * It goes with the head, a dot of it to a dot of the picture whatever shape that
 * is, so that five people's handwriting is something to read. What is over the
 * top of it is what everybody who has signed it was looking at, and a drag
 * beside the book still turns their head to it.
 *
 * One hand holds it open, thumb down the middle, and lifts that out of the way of
 * a leaf that is going over. The other has the pencil in it, and that is on the
 * paper exactly where the finger is, or the mouse, or where the arrows have
 * taken it.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  canDrawOn,
  isOnTheRight,
  isReading,
  liftPencil,
  PAGE,
  pagesOf,
  ROOM,
  seePages,
  turnPage,
  writeInRegister,
  type PlayerState,
  type RegisterState,
  type RitualState,
} from '@somemore/sim';
import { createPs1Material, releasePs1Material, type RenderSettings } from '../render/ps1.js';
import { createHoldingGeometry, createPencilGeometry, createWritingGeometry, DOT_M, OpenBook, Pages, SLOTS, viewOf, type View } from '../render/register.js';
import { LAND, STRIP } from '../render/skyline.js';
import { LitInTheHand, type HandLamp, type HandRig } from './HandLights.js';
import { useHeldFinger } from './heldFinger.js';
import { dayOf, Leaves, onTheirLeft, placeBook, satDown, turnedBy, type ReadingSeat } from './register.js';

/** It is never nearer the eye than this. A small picture would have it in their face, and the arm that is drawing on it cut in half. */
const NEAREST_M = 0.22;
/** Past the edges of the book, dots, and it is still the book: nobody who is drawing on it means to get up. */
const MARGIN = 14;
/** A leaf comes up off it no more than this much of the way to the eye. */
const LIFTS = 0.42;
/** How far down out of the picture it is before they have it up. */
const PUT_BY = PAGE.tall + 60;
/** Seconds of nothing being drawn, and the hand is taken off it so that they can see. */
const IDLE_S = 1.2;
/** From the foot of its middle: where that hand is then, and where it is when there is no pencil in it. */
const RESTS = { x: PAGE.wide + 9, y: 4 } as const;
const AWAY = { x: PAGE.wide + 96, y: -120 } as const;
/** How far off the paper the point is, dots, when it is not on it. */
const HOVERS = 5;
/** What the thumb gets out of the way by, dots, for a leaf. */
const DIPS = 40;

/** +Z away and +X to their left, metres from the foot of its middle. The last is a torch, with both hands wanted for something else: under their chin. */
const reading = (side: number): HandRig => {
  const warm: HandLamp = { at: [side * 0.2, 0.17, -0.2], colour: 0xffc890, strength: 0.3, reach: 1.2, decay: 1 };
  const cool: HandLamp = { at: [-side * 0.16, 0.26, -0.22], colour: 0xa8c4e4, strength: 0.16, reach: 1.2, decay: 1 };
  const torch: HandLamp = { at: [0, 0.14, -0.17], colour: 0xfff0d2, strength: 0.34, reach: 0.9, decay: 1.2 };
  return [warm, cool, torch];
};

export interface RegisterProps {
  ritual: RitualState;
  register: RegisterState;
  player: PlayerState;
  settings: RenderSettings;
  /** Where they sit with it, and so when they have. */
  seat: ReadingSeat;
  /** Which way what there is to draw is. */
  towards: number;
  textScale: number;
  /** Whether the buttons have what they are called written on them, which is most of a phone. */
  named: boolean;
  handMaterial: THREE.Material;
  /** What is holding the pencil to it that is not a finger. */
  dippingRef?: React.RefObject<number | 'key' | null>;
  /** Written here, so that a finger moved about on it does not turn their head. */
  grabbedRef?: React.RefObject<string | null>;
  /** Written here: whether it is in the picture, and so whether anything else in a hand is not. */
  upRef: React.RefObject<boolean>;
}

/** Mounted after the world is, so that this runs after the head has moved and not before. */
export function Register(props: RegisterProps): React.ReactElement | null {
  const [there, setThere] = useState(false);
  useEffect(() => setThere(true), []);
  return there ? <InTheirHands {...props} /> : null;
}

const ease = (from: number, to: number, rate: number, dt: number): number => (Math.abs(to - from) < 0.002 ? to : to + (from - to) * Math.exp(-rate * dt));

function InTheirHands({
  ritual,
  register,
  player,
  settings,
  seat,
  towards,
  textScale,
  named,
  handMaterial,
  dippingRef,
  grabbedRef,
  upRef,
}: RegisterProps): React.ReactElement {
  const { gl, size } = useThree();
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const held = useRef<THREE.Group>(null);
  const lap = useRef<THREE.Group>(null);
  const thumb = useRef<THREE.Mesh>(null);
  const writing = useRef<THREE.Group>(null);

  const book = useMemo(() => new OpenBook(), []);
  useEffect(() => () => book.dispose(), [book]);
  const paper = useMemo(() => createPs1Material({ tier: 'hero', settings, map: book.texture, roughness: 1, sheen: 0, vertexColors: true }), [settings, book]);
  useEffect(
    () => () => {
      releasePs1Material(paper);
      paper.dispose();
    },
    [paper],
  );
  const hands = useMemo(() => ({ holding: createHoldingGeometry(), writing: createWritingGeometry(), pencil: createPencilGeometry() }), []);
  useEffect(() => () => Object.values(hands).forEach((made) => made.dispose()), [hands]);
  /** What a finger can land on: all of it, and a little more. */
  const board = useMemo(() => {
    const made = new THREE.PlaneGeometry((PAGE.wide + MARGIN) * 2 * DOT_M, (PAGE.tall + MARGIN * 2) * DOT_M);
    return made.translate(0, (PAGE.tall / 2) * DOT_M, 0);
  }, []);
  useEffect(() => () => board.dispose(), [board]);
  const rig = useMemo(() => reading(onTheirLeft(seat, { x: 0, z: 0 }) ? 1 : -1), [seat]);

  const pages = useMemo(() => {
    let seen: View | null = null;
    const view = (): View | null => {
      const { image } = LAND.uLand.value as THREE.DataTexture;
      // Whoever paints the country has done so by the time anybody can have sat down.
      if (!seen && image.width === STRIP.width) seen = viewOf(image.data as Uint8Array, towards);
      return seen;
    };
    return new Pages(register, view, (at) => dayOf(at, ritual.options.now + ritual.elapsed * 1000));
  }, [register, ritual, towards]);

  /** How far up it is, which of its leaves is on the way over, how far along it has slid, and what the hand with the pencil is doing. */
  const now = useRef({
    up: 0,
    slid: null as number | null,
    dip: 0,
    pen: { ...AWAY, off: HOVERS, idle: 0, was: '' } as { x: number; y: number; off: number; idle: number; was: string },
  });
  const leaves = useRef<Leaves | null>(null);
  const grip = useRef<'pencil' | { readonly from: number; at: number } | null>(null);
  const scratch = useMemo(() => ({ size: new THREE.Vector2(), from: new THREE.Vector3(), along: new THREE.Vector3(), back: new THREE.Matrix4() }), []);

  useEffect(
    () => () => {
      upRef.current = false;
    },
    [upRef],
  );

  /** Where on the book that line comes to: dots from the foot of its middle, right and up. */
  const dotsAt = (from: THREE.Vector3, along: THREE.Vector3): readonly [number, number] => {
    const { from: o, along: d, back } = scratch;
    back.copy(lap.current!.matrixWorld).invert();
    o.copy(from).applyMatrix4(back);
    d.copy(from).add(along).applyMatrix4(back).sub(o);
    const far = -o.z / d.z;
    return [(o.x + d.x * far) / DOT_M, (o.y + d.y * far) / DOT_M];
  };
  const isOnClean = (x: number, y: number): boolean => canDrawOn(register) && x >= 0 && x < PAGE.wide && y >= 0 && y < PAGE.tall;
  const pencilTo = (x: number, y: number, down: boolean): boolean => writeInRegister(ritual, x - ROOM.left - 0.5, PAGE.tall - ROOM.top - y - 0.5, down);

  const finger = useHeldFinger({
    id: () => 'register',
    reach: (from, along, aimed) => {
      if (!isReading(ritual) || !lap.current) return false;
      if (!aimed) return register.pencil !== null && writeInRegister(ritual, register.pencil.x, register.pencil.y, true);
      const [x, y] = dotsAt(from, along);
      // What it is depends on where it went down, and it is that until it comes up.
      grip.current ??= isOnClean(x, y) ? 'pencil' : { from: x, at: x };
      if (grip.current === 'pencil') pencilTo(x, y, true);
      else grip.current.at = x;
      return true;
    },
    letGo: () => {
      const was = grip.current;
      grip.current = null;
      liftPencil(register);
      if (was === null || was === 'pencil' || register.page === null) return;
      turnPage(register, turnedBy(was.from, was.at, register.across, isOnTheRight(register, register.page)));
    },
    dippingRef,
    grabbedRef,
  });
  /** A mouse over a clean page has the pencil with it, and there is no need of an arrow as well. */
  const hover = (event: ThreeEvent<PointerEvent>): void => {
    if (event.pointerType !== 'mouse' || event.buttons !== 0 || grip.current !== null) return;
    const [x, y] = dotsAt(event.ray.origin, event.ray.direction);
    const clean = isOnClean(x, y);
    if (clean) pencilTo(x, y, false);
    document.body.style.cursor = clean ? 'none' : 'pointer';
  };

  useFrame((_, delta) => {
    const group = held.current;
    if (!group || !lap.current || !thumb.current || !writing.current) return;
    const dt = Math.min(0.1, delta);
    const { reducedMotion } = settings;
    const at = now.current;

    const { x: wide, y: tall } = gl.getDrawingBufferSize(scratch.size);
    const place = placeBook(wide, tall, size.width / wide, textScale, named);
    seePages(register, place.across);
    const open = register.page !== null;
    const there = open && satDown(seat, player) > 0.6;
    at.up = reducedMotion ? Number(there) : ease(at.up, there ? 1 : 0, there ? 7 : 10, dt);
    upRef.current = group.visible = at.up > 0.01;
    if (!open && !group.visible) {
      leaves.current = at.slid = null;
      Object.assign(at.pen, AWAY);
      return;
    }
    finger.step(camera);

    // The leaves of it, and no faster than there is something on them.
    const right = open ? Leaves.openAt(register) : null;
    if (right !== null) leaves.current ??= new Leaves(right);
    const going = leaves.current;
    if (!going) return;
    if (right !== null) going.go(right, dt, going.next(right).every((page) => pages.has(page)), reducedMotion);
    const { showing, over } = going;
    const last = pagesOf(register) - 1;
    // One at a time: what there is to see, what there is about to be, and then what is either side of that.
    const [left] = showing;
    const wanted = [...showing, ...(right === null ? [] : going.next(right)), ...(over === null ? [left - 1, left - 2, left + 2, left + 3] : [])];
    const unmade = wanted.find((page) => page >= -1 && page <= last && !pages.has(page));
    if (unmade !== undefined) pages.of(unmade);
    const fresh = pages.step(dt, reducedMotion);
    for (const slot of SLOTS) if (slot < 2 || over !== null) book.lay(slot, pages.of(showing[slot]!), fresh && showing[slot] === last);

    // As big as its dots are, and as far off as that makes it.
    const across = Math.tan((camera.fov * Math.PI) / 360);
    const near = (DOT_M * tall) / (2 * across);
    // Up off the rest of them and over, but not into their face.
    book.turn(over, Math.min(1, (LIFTS * near) / (PAGE.wide * DOT_M)));
    const k = Math.max(1, NEAREST_M / near);
    const wideDot = (2 * near * across * camera.aspect) / wide;
    const middle = open && !isOnTheRight(register, register.page!) ? place.middle.left : place.middle.right;
    at.slid = at.slid === null || reducedMotion ? middle : ease(at.slid, middle, 12, dt);
    const [x, y] = [Math.round(at.slid), Math.round(place.foot + (1 - at.up) * PUT_BY)];
    group.position.copy(camera.position);
    group.quaternion.copy(camera.quaternion);
    lap.current.position.set((x - wide / 2) * wideDot * k, (tall / 2 - y) * DOT_M * k, -near * k);
    lap.current.scale.set((wideDot / DOT_M) * k, k, k);

    const moving = over === null || reducedMotion ? 0 : Math.sin(Math.PI * over);
    at.dip = ease(at.dip, moving > 0 ? 1 : 0, 16, dt);
    thumb.current.position.set(0, -at.dip * DIPS * DOT_M, 0);

    // And the pencil.
    const { pen } = at;
    const { pencil } = register;
    const spot = pencil ? `${pencil.x},${pencil.y},${pencil.down}` : '';
    pen.idle = spot === pen.was && !pencil?.down ? pen.idle + dt : 0;
    pen.was = spot;
    const using = open && over === null && pencil !== null;
    const to = !using ? AWAY : pen.idle > IDLE_S ? RESTS : { x: ROOM.left + pencil.x + 0.5, y: PAGE.tall - ROOM.top - pencil.y - 0.5 };
    const off = using && pencil.down ? 0 : HOVERS;
    // On the paper it is where the mark is. On its way to it, it is quick.
    const far = Math.hypot(to.x - pen.x, to.y - pen.y);
    if ((off === 0 && far < 40) || reducedMotion) Object.assign(pen, { x: to.x, y: to.y, off });
    else {
      const rate = using && pen.idle === 0 ? 34 : 9;
      pen.x = ease(pen.x, to.x, rate, dt);
      pen.y = ease(pen.y, to.y, rate, dt);
      pen.off = ease(pen.off, off, 30, dt);
    }
    writing.current.visible = Math.hypot(AWAY.x - pen.x, AWAY.y - pen.y) > 4;
    // Its frame is turned round: +X is to their left, and +Z goes away from them.
    writing.current.position.set(-pen.x * DOT_M, pen.y * DOT_M, -pen.off * DOT_M);
  });

  return (
    <group ref={held} name="open-register" visible={false}>
      <group ref={lap}>
        <mesh geometry={book.geometry} material={paper} scale={DOT_M} castShadow={false} frustumCulled={false} />
        <mesh
          geometry={board}
          // Never drawn, and so it does not matter what of. One of its own would be another thing to build.
          material={paper}
          visible={false}
          raycast={function board(this: THREE.Mesh, ray, hits) {
            if (isReading(ritual)) THREE.Mesh.prototype.raycast.call(this, ray, hits);
          }}
          {...finger.onIt}
          onPointerMove={(event: ThreeEvent<PointerEvent>) => {
            hover(event);
            finger.onIt.onPointerMove?.(event);
          }}
        />
        <group rotation={[0, Math.PI, 0]}>
          <mesh ref={thumb} geometry={hands.holding} material={handMaterial} castShadow={false} frustumCulled={false} />
          <group ref={writing} visible={false}>
            <mesh geometry={hands.writing} material={handMaterial} castShadow={false} frustumCulled={false} />
            <mesh geometry={hands.pencil} material={paper} castShadow={false} frustumCulled={false} />
          </group>
          <LitInTheHand rig={rig} level={(lamp) => (lamp === 2 && !(ritual.torch.held && ritual.torch.on) ? 0 : now.current.up)} />
        </group>
      </group>
    </group>
  );
}
