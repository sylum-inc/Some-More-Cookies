/**
 * verbs — the twelve things a player does to the fire and to the world.
 *
 * These live on buttons, so they are read in a quarter second, side by side,
 * over and over. That makes consistency worth more here than invention: the
 * set shares one bed of coals, one stick, one kind of hand and one kind of
 * motion mark, so a verb is understood by what CHANGES between icons rather
 * than by being studied on its own.
 *
 * The vocabulary:
 *
 *   coals   the ember bed. It takes no arguments on purpose — five buttons in
 *           a row must share one floor, and a floor that drifts three pixels
 *           per icon makes the whole bar jitter as the eye moves along it.
 *   stick   three pixels thick, lit along its upper-left edge. On the tool
 *           verbs there is no hand at all: the shaft simply runs to the edge
 *           of the art box, and a tool leaving the cell reads as held. A fist
 *           drawn around it only ever read as a mitten.
 *   hand    cream, entering from the upper right, with a blue (sky) cuff
 *           behind it. It is cut on the OUTER contour — finger gaps that
 *           `outline()` fills with ink — so it is a hand in flat black and not
 *           only in colour. Where the hand appears next to food it drops a
 *           value, so it is never the same mass as the marshmallow.
 *   motion  a `steel4` arrow: two-pixel shaft, three-deep solid head, never
 *           shorter than eight pixels. Steel is the one ramp no verb uses as
 *           a material, which is the point — motion must not be the same
 *           value as matter, or the mark reads as a thing rather than a move.
 *
 * `accent` appears exactly once in the family, on the bundle in verb-take,
 * because that is the palette's rule: the accent is what the world wants you
 * to look at, and the thing you are about to pick up is the only such thing
 * in these twelve.
 *
 * Every sprite keeps its ink inside x,y 4..27 so `outline()` and `shadow()`
 * have margin to live in and nothing bleeds into the atlas neighbour.
 */

import { radio } from './objects.mjs';

/** Motion is steel. No verb draws a steel object, so nothing else is this colour. */
const MOTION = 'steel4';

/* -------------------------------------------------------------------------- */
/* Shared vocabulary                                                          */
/* -------------------------------------------------------------------------- */

/**
 * The bed of coals: dark at the rim, hot through the middle.
 *
 * No parameters. The fire is the floor of this set and a floor is only a floor
 * if it is in the same place on every button.
 */
function coals(pix) {
  pix.disc(16, 25, 9, 2.6, 'ember1');
  pix.disc(16, 25, 7.6, 1.9, 'ember2');
  pix.dither(9, 23, 14, 3, 'ember3');
  pix.disc(15, 24.7, 4, 1, 'ember3');
  pix.set(12, 24, 'ember4');
  pix.set(13, 24, 'ember4');
  pix.set(18, 25, 'ember4');
  pix.set(20, 24, 'ember3');
}

/**
 * The stick: three pixels thick, dark on the trailing side, lit on the side
 * facing the upper-left light. Steep sticks thicken sideways and shallow ones
 * thicken vertically, which keeps the width even at any angle.
 */
function stick(pix, x0, y0, x1, y1) {
  const steep = Math.abs(y1 - y0) >= Math.abs(x1 - x0);
  const ox = steep ? 1 : 0;
  const oy = steep ? 0 : 1;
  pix.line(x0 + ox, y0 + oy, x1 + ox, y1 + oy, 'wood2');
  pix.line(x0, y0, x1, y1, 'wood3');
  pix.line(x0 - ox, y0 - oy, x1 - ox, y1 - oy, 'wood4');
}

/** A cut log: a capsule of discs, with a pale sawn end at (x1,y1). */
function logBody(pix, x0, y0, x1, y1, r) {
  const along = (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const [x, y] = along(i / steps);
    pix.disc(x, y, r, r, 'wood1');
  }
  for (let i = 0; i <= steps; i++) {
    const [x, y] = along(i / steps);
    pix.disc(x - 0.3, y - 0.6, r - 0.6, r - 0.6, 'wood2');
  }
  for (let i = 0; i <= steps; i += 2) {
    const [x, y] = along(i / steps);
    pix.disc(x - 0.6, y - 1.2, r - 1.7, r - 1.7, 'wood3');
  }
  pix.disc(x1, y1, r - 0.4, r - 0.4, 'wood2');
  pix.disc(x1 - 0.3, y1 - 0.3, r - 1.4, r - 1.4, 'wood4');
}

/**
 * Bites a notch out of the top contour of whatever is already drawn in a
 * column. Bark on a log has to be cut out of the SILHOUETTE — painted on the
 * inside it vanishes the moment the icon is small, which is always.
 */
function notchTop(pix, x, depth = 1) {
  for (let y = 0; y < pix.height; y++) {
    if (pix.get(x, y) === 'none') continue;
    for (let d = 0; d < depth; d++) pix.set(x, y + d, 'none');
    return;
  }
}

/** The sleeve. Drawn before the hand, so the hand sits in front of it. */
function cuff(pix, cx, cy) {
  pix.disc(cx, cy, 3, 3, 'sky1');
  pix.disc(cx - 0.3, cy - 0.3, 2.4, 2.4, 'sky3');
  pix.set(cx - 2, cy - 2, 'sky4');
  pix.set(cx - 1, cy - 2, 'sky4');
}

/**
 * A hand from the back, fingers hanging down, reaching for what is below it.
 *
 * The fingers are separate two-pixel columns with one-pixel gaps, which
 * `outline()` fills with ink: the separations are cuts in the outer contour
 * rather than lines painted inside a blob, so this is still a hand when the
 * whole icon is a flat black cut-out. It is drawn cream1..cream3 — a value
 * below the marshmallow, so a hand over food is never mistaken for more food.
 */
function handDown(pix, cx, cy) {
  const left = cx - 4;
  // The back of the hand slopes up toward the wrist, and the fingers step
  // shorter across it. A flat block with even stubs is just one more layer on
  // a stack of layers; a wedge with a raked edge is a hand.
  pix.poly(
    [[left + 3, cy - 5], [left + 9, cy - 5], [left + 9, cy], [left, cy], [left, cy - 2]],
    'cream2',
  );
  pix.line(left + 3, cy - 5, left + 9, cy - 5, 'cream3');
  pix.line(left, cy - 2, left + 3, cy - 5, 'cream3');
  [5, 4, 3].forEach((h, i) => {
    const x = left + i * 3;
    pix.rect(x, cy, 2, h, 'cream2');
    pix.set(x, cy, 'cream3');
    pix.rect(x, cy + h - 1, 2, 1, 'cream1');
  });
  // Thumb, tucked under on the near side.
  pix.rect(left - 2, cy - 3, 2, 4, 'cream2');
  pix.set(left - 2, cy - 3, 'cream3');
  pix.set(left - 2, cy, 'cream1');
}

/**
 * An open palm, fingers up. The one-pixel gaps between fingers are left empty
 * on purpose: `outline()` fills them with ink, which is darker and cheaper
 * than drawing the separations by hand.
 */
function openHand(pix, cx, cy) {
  const left = cx - 7;
  [3, 5, 5, 3].forEach((h, i) => {
    const x = left + i * 3;
    pix.rect(x, cy - h, 2, h + 2, 'cream3');
    pix.set(x, cy - h, 'cream4');
  });
  pix.rect(left, cy, 11, 4, 'cream3');
  pix.rect(left, cy + 3, 11, 1, 'cream1');
  pix.rect(left, cy, 4, 1, 'cream4');
  // Thumb, out to the right.
  pix.rect(left + 11, cy - 1, 3, 3, 'cream3');
  pix.set(left + 11, cy - 1, 'cream4');
  pix.set(left + 13, cy + 1, 'cream1');
}

/**
 * The motion mark: two-pixel shaft, solid three-deep head, tip at (x,y).
 *
 * Eight pixels is the floor. Below that the head outweighs the stem and the
 * whole mark collapses into a four-point sparkle, which is a glint, which is
 * a thing, which is the opposite of what an arrow is for.
 */
function arrow(pix, x, y, dx, dy, len = 8, key = MOTION) {
  const n = Math.max(8, len);
  const px = -dy;
  const py = dx;
  for (let i = 0; i <= 2; i++) {
    const bx = x - dx * i;
    const by = y - dy * i;
    pix.line(bx - px * i, by - py * i, bx + px * i, by + py * i, key);
  }
  for (let i = 3; i <= n; i++) {
    pix.set(x - dx * i, y - dy * i, key);
    pix.set(x - dx * i + px, y - dy * i + py, key);
  }
}

/** A spark: two by two, so `outline()` leaves a lit core rather than a dot. */
function spark(pix, x, y, key = 'ember4') {
  pix.rect(x, y, 2, 2, key);
}

/** A head, same cream as the hands. Used by the two body verbs. */
function head(pix, cx, cy) {
  pix.disc(cx, cy, 3.2, 3.2, 'cream1');
  pix.disc(cx - 0.4, cy - 0.4, 2.6, 2.6, 'cream3');
  pix.set(cx - 2, cy - 2, 'cream4');
  pix.set(cx - 1, cy - 2, 'cream4');
}

/** The floor the two body verbs stand on. Both of them, at the same height. */
function ground(pix, x, w) {
  pix.rect(x, 25, w, 2, 'stone2');
  pix.dither(x, 25, w, 1, 'stone3');
}

/** A ladder of iron, straight up. */
function ladder(pix, x, top, foot) {
  const half = 6;
  for (let y = top + 3; y < foot - 1; y += 5) {
    pix.rect(x - half, y, half * 2, 2, 'steel2');
    pix.rect(x - half, y, half * 2, 1, 'steel4');
  }
  for (const [side, lit, dark] of [[-half - 1, 'steel4', 'steel3'], [half, 'steel3', 'steel1']]) {
    pix.rect(x + side, top, 1, foot - top + 1, lit);
    pix.rect(x + side + 1, top, 1, foot - top + 1, dark);
  }
}

/** The end of a rail, as anybody sees it who has ever looked: wide at the top, no waist, and wide at the bottom. */
function railEnd(pix, x, y) {
  pix.rect(x - 4, y, 9, 3, 'steel3');
  pix.rect(x - 4, y, 9, 1, 'steel4');
  pix.rect(x - 1, y + 3, 3, 4, 'steel2');
  pix.rect(x + 1, y + 3, 1, 4, 'steel1');
  pix.rect(x - 5, y + 7, 11, 2, 'steel2');
  pix.rect(x - 5, y + 7, 11, 1, 'steel3');
}

/** Somebody with an arm out to each side, one foot in front of the other, over to one side by `lean`. */
function balancing(pix, x, y, lean) {
  const over = (up) => Math.round((lean * up) / 14);
  // From the feet up: both legs come down to the one place.
  pix.poly([[x - 2, y], [x + 1, y], [x + 2 + over(8), y - 8], [x - 3 + over(8), y - 8]], 'sky2');
  pix.line(x - 2, y - 1, x - 3 + over(8), y - 8, 'sky3');
  pix.poly([[x - 3 + over(7), y - 7], [x + 2 + over(7), y - 7], [x + 3 + over(14), y - 15], [x - 4 + over(14), y - 15]], 'sky3');
  pix.line(x - 3 + over(7), y - 8, x - 4 + over(14), y - 15, 'sky4');
  // And level is what arms are for.
  const [ax, ay] = [x + over(13), y - 13];
  for (const side of [-1, 1]) {
    const drop = Math.round(side * lean * 0.5);
    pix.line(ax + side * 3, ay, ax + side * 10, ay + drop, 'sky3');
    pix.line(ax + side * 3, ay + 1, ax + side * 10, ay + 1 + drop, side < 0 ? 'sky3' : 'sky2');
    pix.rect(ax + side * 11 - (side < 0 ? 1 : 0), ay + drop, 2, 2, 'cream3');
  }
  head(pix, x + over(18), y - 18);
}

/* -------------------------------------------------------------------------- */
/* The verbs                                                                  */
/* -------------------------------------------------------------------------- */

/** A bath plug hanging from the top of the picture, the middle of it here. */
function plugOnItsChain(pix, x, y) {
  for (let up = y - 5; up >= 0; up -= 3) {
    pix.line(x, up, x, up + 1, 'steel4');
    pix.set(x - 1, up + 1, 'steel3');
    pix.set(x + 1, up, 'steel2');
  }
  pix.rect(x - 1, y - 4, 3, 2, 'steel3');
  pix.poly([[x - 6, y - 2], [x + 6, y - 2], [x + 4, y + 4], [x - 4, y + 4]], 'ember1');
  pix.poly([[x - 6, y - 2], [x - 1, y - 2], [x - 1, y + 4], [x - 4, y + 4]], 'ember2');
  pix.line(x - 6, y - 2, x + 5, y - 2, 'ember3');
}

export const SPRITES = [
  {
    // A near-vertical shaft driven straight down, its tip swallowed by the bed
    // and the coals parted around it. Upright bar, split floor — nothing else
    // in the set has that silhouette.
    name: 'verb-poke',
    draw(pix) {
      coals(pix);
      stick(pix, 19, 5, 15, 22);

      // The tip goes IN: embers painted back over the last two rows of shaft.
      pix.set(14, 22, 'ember2');
      pix.set(15, 22, 'ember3');
      pix.set(16, 22, 'ember4');

      // The bed parts around it — a dark slot with a hot lip either side.
      pix.set(15, 23, 'ember1');
      pix.set(16, 23, 'ink2');
      pix.set(15, 24, 'ink2');
      pix.set(16, 24, 'ember1');
      pix.set(12, 23, 'ember4');
      pix.set(13, 23, 'ember3');
      pix.set(19, 23, 'ember3');
      pix.set(20, 23, 'ember4');

      spark(pix, 10, 17, 'ember4');
      spark(pix, 7, 12, 'ember3');
      spark(pix, 11, 11, 'ember4');
      pix.outline();
    },
  },

  {
    // The same shaft laid almost flat and dragged left, with a spill of embers
    // hauled out of the bed behind the tip. The trail is part of the shape:
    // the fire itself is smeared sideways, which no other verb does.
    name: 'verb-rake',
    draw(pix) {
      coals(pix);

      // Heaped ahead of the tip and spilled behind it. The heap rises well
      // clear of the bed line, so the drag is in the silhouette and not only
      // in the colour.
      pix.poly([[4, 27], [6, 22], [9, 19], [12, 23], [11, 27]], 'ember1');
      pix.poly([[5, 27], [7, 23], [9, 20], [11, 23], [10, 27]], 'ember2');
      pix.poly([[6, 26], [8, 22], [10, 22], [10, 25], [8, 26]], 'ember3');
      pix.set(8, 20, 'ember4');
      pix.set(9, 21, 'ember4');
      pix.set(6, 24, 'ember3');

      stick(pix, 27, 14, 13, 22);
      arrow(pix, 5, 10, -1, 0, 9);
      pix.outline();
    },
  },

  {
    // Ash pulled over the fire for the night. No stick at all: the mound IS
    // the verb, and a mound is unlike anything else on the bar. Embers still
    // glow out from under both feet of it.
    name: 'verb-bank',
    draw(pix) {
      coals(pix);
      pix.poly([[7, 27], [9, 22], [13, 19], [18, 19], [23, 21], [25, 25], [26, 27]], 'stone1');
      pix.poly([[9, 27], [11, 23], [14, 20], [18, 20], [22, 22], [23, 26], [24, 27]], 'stone2');
      pix.poly([[10, 26], [13, 21], [18, 21], [21, 23], [19, 25], [12, 26]], 'stone3');
      pix.dither(11, 21, 10, 4, 'stone4');
      pix.set(14, 20, 'stone4');
      pix.set(15, 20, 'stone4');
      pix.set(16, 20, 'stone4');
      // Crumbly at the crown — ash heaped by hand, not a boulder.
      notchTop(pix, 12, 1);
      notchTop(pix, 17, 1);
      notchTop(pix, 21, 1);

      // Still alight: through the ash, and out from under both feet.
      pix.set(15, 23, 'ember3');
      pix.set(19, 24, 'ember3');
      pix.set(7, 25, 'ember3');
      pix.set(7, 26, 'ember4');
      pix.set(24, 27, 'ember4');
      pix.set(25, 27, 'ember3');

      arrow(pix, 20, 13, 0, 1, 8);
      pix.outline();
    },
  },

  {
    // A log lowered onto the fire. No hand: a round leaving the frame reads as
    // carried, and a fist drawn round it only ever fused with it into one
    // horizontal sausage. Tilted well off the rake's shallow shaft, twice its
    // thickness, ringed at the sawn face and notched along the bark, held
    // clear above the bed with the drop marked in the gap.
    name: 'verb-add-log',
    draw(pix) {
      coals(pix);
      logBody(pix, 25, 8, 15, 16, 2.8);
      // Growth rings on the sawn face — the one detail that names a cut log.
      pix.ring(15, 16, 1.6, 1.6, 'wood2');
      pix.set(15, 16, 'wood4');
      // Bark bitten out of the top edge.
      notchTop(pix, 18, 1);
      notchTop(pix, 21, 1);
      notchTop(pix, 24, 1);

      arrow(pix, 6, 21, 0, 1, 8);
      pix.outline();
    },
  },

  {
    // A match at the instant it takes. One long diagonal, corner to corner:
    // family-standard shaft lit up its upper-left edge, a teardrop head fatter
    // at the tip than the wood, and sparks thrown off the head itself.
    name: 'verb-strike',
    draw(pix) {
      stick(pix, 26, 25, 13, 13);

      // Head: three discs down to nothing, so it tapers into the shaft.
      pix.disc(9.5, 9.5, 3, 3, 'ember1');
      pix.disc(11.5, 11.5, 2.2, 2.2, 'ember1');
      pix.disc(13, 13, 1.6, 1.6, 'ember1');
      pix.disc(9.2, 9.2, 2.2, 2.2, 'ember2');
      pix.disc(11.2, 11.2, 1.5, 1.5, 'ember2');
      pix.disc(9, 9, 1.4, 1.4, 'ember3');
      pix.set(8, 8, 'ember4');
      pix.set(9, 8, 'ember4');
      pix.set(8, 9, 'ember4');

      // Sparks, touching the head rather than floating near it.
      spark(pix, 5, 7, 'ember4');
      spark(pix, 9, 5, 'ember3');
      spark(pix, 5, 11, 'ember3');
      pix.outline();
    },
  },

  {
    // Breath on embers. Two tapering bands enter from the left edge and run
    // all the way into the bed — one continuous gesture, in sky blue so it is
    // plainly air and not another cream object — and the flame leans away.
    name: 'verb-blow',
    draw(pix) {
      coals(pix);

      // The flame leans right, off the wind. A symmetric spike reads as a leaf.
      pix.poly([[13, 23], [15, 18], [17, 13], [20, 17], [19, 23]], 'ember2');
      pix.poly([[15, 22], [16, 18], [17, 15], [19, 18], [18, 22]], 'ember3');
      pix.poly([[16, 21], [17, 17], [18, 20], [17, 21]], 'ember4');
      spark(pix, 20, 10, 'ember3');

      // Breath: fat where it enters, thin where it lands, touching the coals.
      const band = (pts) => {
        for (let i = 0; i + 1 < pts.length; i++) {
          pix.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 'sky4');
        }
        pix.line(pts[0][0], pts[0][1] + 1, pts[1][0], pts[1][1] + 1, 'sky3');
        pix.set(pts[0][0], pts[0][1] + 2, 'sky3');
      };
      band([[4, 10], [8, 13], [11, 17], [13, 23]]);
      band([[4, 17], [8, 20], [11, 23]]);
      pix.outline();
    },
  },

  {
    // Picking something up: open palm below with the sleeve straight beneath
    // the wrist, the bundle held clear above it, motion falling either side.
    // The one accent in the family is that bundle.
    name: 'verb-take',
    draw(pix) {
      cuff(pix, 13, 24);
      openHand(pix, 15, 20);

      // A tied bundle. Two ears and a neck, so the silhouette names an object
      // to be picked up rather than reading as a coin or a yolk.
      pix.line(13, 4, 15, 7, 'wood2');
      pix.line(19, 4, 17, 7, 'wood2');
      pix.disc(16, 9, 3.2, 2.6, 'wood2');
      pix.disc(16, 8.7, 2.4, 1.9, 'accent');
      pix.rect(15, 6, 3, 1, 'wood1');
      pix.set(14, 8, 'cream4');
      pix.set(15, 8, 'cream4');
      pix.set(18, 10, 'wood1');

      arrow(pix, 6, 13, 0, 1, 8);
      arrow(pix, 25, 13, 0, 1, 8);
      pix.outline();
    },
  },

  {
    // Sitting: the same body as verb-stand, folded onto a log — and standing
    // on the same floor, so the figure does not hop between the two buttons.
    name: 'verb-sit',
    draw(pix) {
      ground(pix, 5, 20);
      logBody(pix, 24, 22, 14, 22, 2.4);

      pix.poly([[13, 12], [18, 12], [19, 20], [13, 20]], 'sky3');
      pix.rect(13, 12, 2, 8, 'sky4');
      pix.rect(18, 13, 1, 7, 'sky2');
      // Thigh forward, shin down to the floor.
      pix.rect(8, 18, 6, 3, 'sky2');
      pix.rect(8, 18, 6, 1, 'sky3');
      pix.rect(8, 21, 3, 4, 'sky2');
      pix.rect(8, 21, 1, 4, 'sky3');
      head(pix, 15, 9);
      pix.rect(12, 14, 2, 5, 'sky4');
      pix.rect(10, 18, 2, 2, 'cream3');
      pix.outline();
    },
  },

  {
    // Standing: upright, feet on the same floor as verb-sit, one mark rising
    // clear of the body.
    name: 'verb-stand',
    draw(pix) {
      ground(pix, 5, 20);
      pix.poly([[12, 11], [18, 11], [18, 19], [12, 19]], 'sky3');
      pix.rect(12, 11, 2, 8, 'sky4');
      pix.rect(17, 11, 1, 8, 'sky2');
      pix.rect(10, 12, 2, 6, 'sky3');
      pix.rect(18, 12, 2, 6, 'sky2');
      pix.rect(10, 18, 2, 2, 'cream3');
      pix.rect(18, 18, 2, 2, 'cream2');
      pix.rect(12, 19, 2, 6, 'sky2');
      pix.rect(16, 19, 2, 6, 'sky2');
      pix.rect(12, 19, 1, 6, 'sky3');
      head(pix, 15, 8);
      arrow(pix, 25, 6, 0, -1, 8);
      pix.outline();
    },
  },

  {
    // Looking: one eye, wide, lit from the upper left like everything else —
    // cream4 in the top-left quarter down to cream1 in the bottom-right, with
    // a lid shadow under the upper lid. Three pale lashes so the silhouette is
    // an eye and not a diamond.
    name: 'verb-look',
    draw(pix) {
      pix.line(10, 12, 7, 8, 'cream2');
      pix.line(16, 9, 16, 4, 'cream2');
      pix.line(22, 12, 25, 8, 'cream2');

      pix.poly([[5, 16], [16, 8], [27, 16], [16, 24]], 'cream2');
      pix.poly([[5, 16], [16, 8], [16, 16]], 'cream4');
      pix.poly([[16, 8], [27, 16], [16, 16]], 'cream3');
      pix.poly([[16, 16], [27, 16], [16, 24]], 'cream1');
      // The upper lid casts down onto the white.
      pix.line(7, 16, 16, 10, 'cream1');
      pix.line(16, 10, 25, 16, 'cream1');

      pix.disc(16, 16, 4.4, 4.4, 'sky2');
      pix.disc(15.6, 15.6, 3.4, 3.4, 'sky3');
      pix.disc(16, 16, 1.8, 1.8, 'ink2');
      pix.set(14, 14, 'cream4');
      pix.set(15, 14, 'cream4');
      pix.outline();
    },
  },

  {
    // The camera: steel body, one big lens, a sparkle where the flash sits.
    name: 'verb-photo',
    draw(pix) {
      pix.rect(9, 8, 6, 3, 'steel3');
      pix.rect(5, 11, 22, 13, 'steel2');
      pix.rect(5, 11, 22, 1, 'steel3');
      pix.rect(5, 23, 22, 1, 'steel1');
      pix.rect(26, 11, 1, 13, 'steel1');
      pix.disc(17, 17, 6, 6, 'steel1');
      pix.disc(17, 17, 5, 5, 'steel3');
      pix.disc(17, 17, 3.6, 3.6, 'steel1');
      pix.disc(17, 17, 2.6, 2.6, 'sky2');
      pix.disc(16.4, 16.4, 1.4, 1.4, 'sky3');
      pix.set(15, 15, 'cream4');
      pix.rect(7, 13, 3, 2, 'steel3');
      pix.set(7, 13, 'cream4');
      pix.line(21, 4, 21, 7, 'cream4');
      pix.line(19, 6, 23, 6, 'cream4');
      pix.outline();
    },
  },

  {
    // A s'more set down and the hand lifting off it. The fingers come all the
    // way to the top graham so hand and food are one action, the stack is bit
    // and offset so it is a s'more and not a layer cake, and the hand sits a
    // value below the marshmallow so it is never read as another layer.
    name: 'verb-leave-out',
    draw(pix) {
      ground(pix, 9, 16);

      pix.rect(11, 22, 12, 3, 'cream2');
      pix.rect(11, 22, 12, 1, 'cream3');
      pix.rect(11, 20, 12, 2, 'choc2');
      pix.rect(11, 20, 12, 1, 'choc3');
      // Marshmallow, squeezed out past the biscuit on both sides.
      pix.rect(12, 17, 10, 3, 'cream4');
      pix.rect(12, 19, 10, 1, 'cream2');
      pix.set(11, 18, 'cream3');
      pix.set(22, 18, 'cream3');
      // Top graham, offset a pixel and bitten at the far corner.
      pix.rect(12, 14, 12, 3, 'cream2');
      pix.rect(12, 14, 12, 1, 'cream3');
      pix.set(15, 15, 'cream1');
      pix.set(18, 15, 'cream1');
      pix.set(20, 16, 'cream1');
      for (const [x, y] of [[21, 14], [22, 14], [23, 14], [22, 15], [23, 15], [23, 16]]) {
        pix.set(x, y, 'none');
      }

      cuff(pix, 24, 7);
      handDown(pix, 18, 9);
      arrow(pix, 6, 8, 0, -1, 8);
      pix.outline();
    },
  },

  {
    // Calling out: a face from the side with a hand up at the mouth of it, and
    // the call going away. The arcs are drawn as motion is, in steel.
    name: 'verb-call',
    draw(pix) {
      pix.poly([[4, 27], [4, 25], [7, 22], [12, 22], [14, 25], [14, 27]], 'sky2');
      pix.poly([[4, 26], [4, 25], [7, 22], [11, 22], [12, 24]], 'sky3');
      // Hair, and then the face in front of it.
      pix.disc(9.4, 11.4, 5.4, 6.4, 'wood1');
      pix.disc(9, 10.8, 4.6, 5.4, 'wood2');
      pix.line(5, 8, 8, 5, 'wood3');
      pix.rect(8, 18, 4, 5, 'cream1');
      pix.poly([[9, 9], [14, 8], [15, 12], [16, 14], [14, 15], [14, 20], [10, 20], [8, 15]], 'cream2');
      pix.poly([[9, 10], [13, 9], [14, 13], [12, 14], [9, 14]], 'cream3');
      pix.set(13, 11, 'ink');
      pix.set(13, 12, 'ink');
      // Wide open.
      pix.rect(12, 16, 4, 3, 'ink');
      pix.rect(12, 18, 2, 1, 'ember1');
      // The hand, at the far side of it: three fingers, and a thumb this side.
      pix.line(13, 27, 17, 22, 'sky3');
      pix.line(14, 27, 18, 22, 'sky4');
      pix.line(15, 27, 19, 22, 'sky2');
      pix.poly([[16, 18], [20, 18], [21, 22], [17, 23]], 'cream3');
      for (const [x, top] of [[17, 11], [20, 10]]) {
        pix.poly([[x, top], [x + 1, top], [x + 1, 18], [x, 18]], 'cream3');
        pix.set(x, top, 'cream4');
        pix.set(x, top + 1, 'cream4');
      }
      pix.line(17, 22, 20, 22, 'cream1');
      pix.line(16, 18, 16, 20, 'cream4');
      // And away.
      for (const [r, wide] of [[7, 30], [11, 34]]) {
        for (let a = -wide; a <= wide; a += 4) {
          const [x, y] = [16 + Math.cos((a * Math.PI) / 180) * r, 15 + Math.sin((a * Math.PI) / 180) * r];
          pix.set(Math.round(x), Math.round(y - 1), MOTION);
          pix.set(Math.round(x) + 1, Math.round(y - 1), MOTION);
        }
      }
      pix.outline();
    },
  },

  {
    // A finger in the water: the hand from over the right shoulder, and the
    // rings going away from where the end of it is.
    name: 'verb-dip',
    draw(pix) {
      pix.disc(13, 23.5, 12, 6.5, 'sky2');
      pix.disc(13, 24, 10.5, 5, 'sky1');
      pix.ring(11.5, 23.5, 8.5, 4, 'sky3');
      pix.ring(11.5, 23.5, 4.5, 2.2, MOTION);
      // The sleeve, and the cuff of it.
      pix.poly([[31, 0], [31, 9], [27, 13], [21, 7], [25, 1]], 'ember1');
      pix.poly([[31, 0], [25, 1], [21, 7], [23, 9], [28, 4], [31, 3]], 'ember2');
      pix.line(21, 7, 27, 13, 'cream1');
      pix.line(20, 8, 26, 14, 'cream1');
      // The hand, shut, and one finger of it not.
      pix.poly([[20, 8], [26, 14], [24, 18], [20, 19], [16, 15], [16, 10]], 'cream2');
      pix.poly([[19, 9], [16, 10], [16, 14], [20, 14], [23, 12]], 'cream3');
      pix.line(19, 19, 21, 16, 'cream1');
      pix.line(22, 19, 24, 16, 'cream1');
      pix.poly([[16, 10], [18, 13], [15, 18], [12, 24], [10, 24], [12, 17]], 'cream3');
      pix.line(16, 11, 13, 17, 'cream4');
      pix.line(12, 18, 10, 23, 'cream4');
      pix.line(17, 15, 13, 23, 'cream1');
      pix.set(10, 24, 'cream4');
      pix.outline();
    },
  },

  {
    // The plug, up on its chain, and what it was in: water going round and down.
    name: 'verb-unplug',
    draw(pix) {
      pix.disc(12, 24, 11, 5.4, 'sky2');
      pix.ring(12, 24, 11, 5.4, 'sky3');
      pix.ring(12, 24.4, 7, 3.4, 'sky4');
      pix.disc(12, 25, 3.6, 1.8, 'ink');
      pix.line(5, 22, 9, 25, 'sky3');
      pix.line(19, 26, 15, 25, 'sky3');
      plugOnItsChain(pix, 21, 12);
      // Up and away.
      for (const x of [12, 13]) pix.line(x, 17, x, 7, MOTION);
      pix.poly([[8, 9], [12, 4], [13, 4], [17, 9]], MOTION);
      pix.outline();
    },
  },

  {
    // And the plug, on its way back to a hole in some boards.
    name: 'verb-plug',
    draw(pix) {
      pix.poly([[1, 24], [8, 18], [25, 18], [31, 24], [24, 30], [6, 30]], 'wood2');
      pix.line(4, 21, 28, 21, 'wood1');
      pix.line(2, 25, 30, 25, 'wood1');
      pix.line(8, 18, 25, 18, 'wood3');
      pix.disc(16, 25, 7, 3.2, 'steel2');
      pix.disc(16, 25.4, 5.6, 2.2, 'ink');
      plugOnItsChain(pix, 16, 11);
      for (const x of [5, 6]) pix.line(x, 4, x, 11, MOTION);
      pix.poly([[1, 10], [10, 10], [6, 15], [5, 15]], MOTION);
      pix.outline();
    },
  },

  {
    // A sheet on a line: pegged at one end, and still being pulled out along it.
    name: 'verb-hang',
    draw(pix) {
      for (const x of [3, 28]) {
        pix.line(x, 4, x, 29, 'wood3');
        pix.line(x + 1, 4, x + 1, 29, 'wood1');
      }
      pix.line(4, 7, 27, 7, 'wood4');
      // Down as far as it goes this side, and the last of it on its way across.
      pix.poly([[5, 8], [15, 8], [17, 12], [14, 17], [15, 25], [5, 26]], 'cream3');
      pix.poly([[12, 8], [15, 8], [17, 12], [14, 17], [15, 25], [12, 25], [11, 16]], 'cream2');
      pix.line(8, 11, 9, 25, 'cream2');
      pix.line(5, 8, 12, 8, 'cream4');
      pix.line(5, 23, 14, 22, 'sky3');
      for (const x of [6, 12]) {
        pix.rect(x, 5, 2, 5, 'wood2');
        pix.set(x, 5, 'wood4');
      }
      arrow(pix, 26, 14, 1, 0, 8);
      pix.outline();
    },
  },

  {
    // The same sheet from the front with a light behind it, and something that has seen it.
    name: 'verb-light-behind',
    draw(pix) {
      for (const x of [3, 28]) {
        pix.line(x, 4, x, 29, 'wood3');
        pix.line(x + 1, 4, x + 1, 29, 'wood1');
      }
      pix.line(4, 7, 27, 7, 'wood4');
      pix.rect(5, 8, 22, 18, 'cream1');
      pix.disc(15, 17, 10, 8, 'cream2');
      pix.disc(15, 17, 7.6, 6.2, 'cream3');
      pix.disc(15, 17, 5, 4.2, 'cream4');
      pix.disc(15, 17, 2.4, 2, 'ember4');
      for (const x of [3, 4, 28, 29]) pix.line(x, 8, x, 26, x === 3 || x === 28 ? 'wood3' : 'wood1');
      for (const x of [7, 23]) pix.rect(x, 5, 2, 5, 'wood2');
      // Two wings and a body, flat against it.
      pix.poly([[21, 13], [25, 10], [25, 14], [22, 16]], 'ink');
      pix.poly([[20, 13], [16, 10], [16, 14], [19, 16]], 'ink');
      pix.rect(20, 12, 2, 5, 'ink');
      pix.outline();
    },
  },

  {
    // The same finger that goes in the water, and what has walked up to the end of it.
    name: 'verb-touch',
    draw(pix) {
      // The sleeve, and the cuff of it.
      pix.poly([[31, 6], [31, 17], [28, 20], [21, 13], [25, 7]], 'ember1');
      pix.poly([[31, 6], [25, 7], [21, 13], [23, 15], [28, 10], [31, 9]], 'ember2');
      pix.line(21, 13, 27, 19, 'cream1');
      pix.line(20, 14, 26, 20, 'cream1');
      // The hand, shut, and one finger of it not.
      pix.poly([[20, 14], [26, 20], [24, 24], [20, 25], [16, 21], [16, 16]], 'cream2');
      pix.poly([[19, 15], [16, 16], [16, 20], [20, 20], [23, 18]], 'cream3');
      pix.line(19, 25, 21, 22, 'cream1');
      pix.line(22, 25, 24, 22, 'cream1');
      pix.poly([[17, 16], [18, 20], [13, 20], [8, 20], [8, 17], [12, 17]], 'cream3');
      pix.line(9, 17, 16, 17, 'cream4');
      pix.line(9, 20, 17, 20, 'cream1');
      // Standing on the end of it with its wings up.
      pix.poly([[9, 14], [2, 6], [2, 11], [6, 15]], 'choc3');
      pix.poly([[10, 14], [16, 5], [17, 10], [13, 15]], 'choc3');
      pix.line(3, 7, 8, 13, 'wood4');
      pix.line(15, 7, 11, 13, 'wood4');
      pix.disc(4, 10, 1, 1, 'cream4');
      pix.disc(14.6, 9.4, 1, 1, 'cream4');
      pix.rect(9, 11, 2, 6, 'cream2');
      pix.line(8, 9, 7, 7, 'choc3');
      pix.line(11, 9, 12, 7, 'choc3');
      pix.outline();
    },
  },

  {
    // The rod going back in the fork it was leaning in, with the line wound on.
    name: 'verb-rod-back',
    draw(pix) {
      ground(pix, 12, 16);
      // The forked stick, behind.
      stick(pix, 23, 26, 21, 14);
      pix.line(21, 14, 17, 9, 'wood3');
      pix.line(22, 14, 18, 9, 'wood2');
      pix.line(22, 14, 26, 9, 'wood3');
      pix.line(23, 14, 27, 9, 'wood2');
      // The rod, across it.
      pix.line(14, 18, 25, 3, 'wood4');
      pix.line(15, 18, 26, 3, 'wood2');
      pix.line(10, 25, 14, 18, 'cream3');
      pix.line(11, 25, 15, 18, 'cream2');
      pix.line(12, 25, 16, 18, 'cream1');
      pix.disc(17, 20, 2.4, 2.4, 'steel2');
      pix.disc(16.6, 19.6, 1.4, 1.4, 'steel4');
      arrow(pix, 7, 20, 0, 1, 9);
      pix.outline();
    },
  },

  {
    // A hand up to a light, and what that is on the rock: ears, and a long nose.
    name: 'verb-shadow',
    draw(pix) {
      pix.disc(14.5, 13.5, 13.5, 12.5, 'ember1');
      pix.disc(14.5, 13.5, 12, 11, 'ember2');
      pix.disc(14, 12.5, 10, 9, 'ember3');
      pix.dither(5, 4, 19, 3, 'ember2');
      pix.disc(13, 11, 5, 4, 'ember4');
      pix.dither(7, 6, 13, 11, 'ember3');
      pix.poly([[11, 4], [13, 3], [15, 9], [16, 9], [18, 3], [20, 4], [20, 12], [22, 18], [22, 25], [13, 25], [13, 17], [6, 16], [3, 14], [3, 12], [10, 9]], 'ink');
      pix.set(12, 11, 'ember3');
      pix.set(13, 11, 'ember3');
      pix.line(4, 14, 9, 14, 'ember2');
      // The sleeve, and the hand that it is.
      pix.poly([[24, 27], [31, 25], [31, 31], [23, 31]], 'ember1');
      pix.poly([[24, 27], [28, 26], [27, 31], [23, 31]], 'ember2');
      pix.line(23, 26, 30, 24, 'cream1');
      pix.poly([[22, 16], [24, 16], [25, 20], [27, 20], [28, 15], [30, 16], [29, 25], [23, 26], [22, 23], [17, 23], [17, 21], [21, 20]], 'cream2');
      pix.line(22, 16, 23, 20, 'cream4');
      pix.line(28, 16, 27, 20, 'cream3');
      pix.poly([[18, 21], [23, 20], [26, 21], [25, 24], [23, 23], [18, 22]], 'cream3');
      pix.outline();
    },
  },

  {
    // An ear, and a gap in a wall with something coming out of it.
    name: 'verb-listen',
    draw(pix) {
      pix.poly([[1, 3], [8, 3], [9, 5], [9, 11], [1, 11]], 'stone3');
      pix.line(1, 3, 8, 3, 'stone4');
      pix.line(1, 11, 9, 11, 'stone1');
      pix.poly([[1, 18], [7, 18], [8, 20], [8, 28], [1, 28]], 'stone2');
      pix.line(1, 18, 7, 18, 'stone4');
      pix.dither(2, 6, 5, 4, 'stone2');
      pix.dither(2, 22, 5, 5, 'stone3');
      pix.rect(1, 12, 6, 6, 'ink');
      for (const [r, wide] of [[4, 34], [8, 34]]) {
        for (let a = -wide; a <= wide; a += 6) {
          const [x, y] = [6 + Math.cos((a * Math.PI) / 180) * r, 15 + Math.sin((a * Math.PI) / 180) * r];
          pix.set(Math.round(x), Math.round(y), MOTION);
          pix.set(Math.round(x) + 1, Math.round(y), MOTION);
        }
      }
      // The rim of it, and what is inside the rim, and the way in.
      pix.poly([[18, 6], [21, 3], [26, 3], [30, 7], [30, 14], [27, 19], [26, 24], [23, 28], [19, 28], [17, 25], [18, 20], [17, 15], [17, 9]], 'cream3');
      pix.poly([[29, 8], [30, 8], [30, 14], [27, 19], [26, 24], [23, 28], [21, 28], [24, 24], [25, 19], [28, 14]], 'cream2');
      pix.line(20, 4, 26, 3, 'cream4');
      pix.line(18, 7, 20, 4, 'cream4');
      pix.poly([[20, 9], [22, 6], [25, 6], [27, 9], [26, 14], [23, 17], [22, 21], [20, 20], [20, 15]], 'cream1');
      pix.poly([[22, 10], [24, 9], [25, 11], [23, 14], [22, 14]], 'cream3');
      pix.rect(19, 15, 3, 3, 'ink');
      pix.set(20, 24, 'cream4');
      pix.set(21, 25, 'cream4');
      pix.outline();
    },
  },

  {
    // The end of a finger, over the same thing.
    name: 'verb-cover',
    draw(pix) {
      pix.poly([[1, 3], [15, 3], [16, 5], [16, 11], [1, 11]], 'stone3');
      pix.line(1, 3, 15, 3, 'stone4');
      pix.line(1, 11, 16, 11, 'stone1');
      pix.dither(3, 6, 11, 4, 'stone2');
      pix.poly([[1, 22], [13, 22], [14, 24], [14, 29], [1, 29]], 'stone2');
      pix.line(1, 22, 13, 22, 'stone4');
      pix.dither(3, 25, 9, 4, 'stone3');
      pix.poly([[1, 13], [6, 13], [6, 20], [1, 20]], 'stone3');
      pix.line(1, 13, 6, 13, 'stone4');
      pix.line(1, 20, 6, 20, 'stone1');
      pix.rect(7, 12, 5, 10, 'ink');
      // The sleeve, and the cuff of it, and the hand shut but for one finger.
      pix.poly([[31, 8], [31, 20], [28, 23], [22, 16], [26, 9]], 'ember1');
      pix.poly([[31, 8], [26, 9], [22, 16], [24, 18], [28, 12], [31, 11]], 'ember2');
      pix.line(22, 15, 28, 22, 'cream1');
      pix.line(21, 16, 27, 23, 'cream1');
      pix.poly([[20, 15], [26, 22], [25, 26], [20, 27], [17, 23], [17, 17]], 'cream2');
      pix.poly([[20, 16], [17, 17], [17, 21], [21, 21], [24, 20]], 'cream3');
      pix.line(20, 27, 22, 23, 'cream1');
      pix.line(23, 27, 25, 24, 'cream1');
      pix.poly([[19, 16], [19, 20], [14, 20], [9, 20], [8, 18], [9, 16], [13, 16]], 'cream3');
      pix.line(9, 16, 18, 16, 'cream4');
      pix.line(10, 20, 18, 20, 'cream1');
      pix.set(9, 17, 'cream4');
      pix.set(10, 17, 'cream4');
      pix.outline();
    },
  },

  {
    // Two thumbs, from behind, and a blade of grass held up between them.
    name: 'verb-whistle',
    draw(pix) {
      for (const side of [0, 1]) {
        const x = (at) => (side ? 31 - at : at);
        const line = (x1, y1, x2, y2, ink) => pix.line(x(x1), y1, x(x2), y2, ink);
        // The rest of the hand, shut, and narrower where it comes to the wrist.
        pix.poly([[x(3), 17], [x(7), 14], [x(14), 15], [x(14), 31], [x(8), 31], [x(7), 27], [x(3), 23]], 'cream2');
        line(4, 18, 8, 19, 'cream1');
        line(3, 20, 7, 21, 'cream1');
        line(4, 23, 8, 24, 'cream1');
        line(8, 28, 8, 30, 'cream1');
        // The thumb, standing up out of it, with the nail of it this way.
        pix.poly([[x(9), 11], [x(10), 8], [x(13), 8], [x(14), 10], [x(14), 25], [x(12), 28], [x(9), 24]], 'cream3');
        line(9, 12, 9, 24, 'cream1');
        line(9, 11, 10, 8, 'cream2');
        pix.poly([[x(11), 10], [x(13), 10], [x(13), 14], [x(11), 14]], 'cream4');
        line(11, 19, 13, 19, 'cream2');
      }
      // It is held for as long as the thumbs are, and over the top of them it does as it likes.
      pix.line(15, 7, 15, 26, 'green2');
      pix.line(16, 7, 16, 26, 'green3');
      pix.poly([[15, 8], [15, 4], [17, 1], [20, 1], [23, 2], [25, 5], [22, 4], [19, 4], [18, 8]], 'green3');
      pix.line(15, 7, 16, 2, 'green2');
      pix.line(18, 2, 22, 2, 'green4');
      // And away.
      for (const side of [-1, 1]) {
        for (const [r, wide] of [[11, 20], [14, 25]]) {
          for (let a = -wide; a <= wide; a += 4) {
            const [dx, dy] = [Math.cos((a * Math.PI) / 180) * r, Math.sin((a * Math.PI) / 180) * r];
            pix.set(Math.round(15.5 + side * dx), Math.round(12 + dy * 0.9), MOTION);
          }
        }
      }
      pix.outline();
    },
  },

  {
    // Up on it, with an arm out to each side.
    name: 'verb-rail',
    draw(pix) {
      railEnd(pix, 15, 23);
      balancing(pix, 15, 22, 3);
      pix.outline();
    },
  },

  {
    // And down again, beside it.
    name: 'verb-rail-off',
    draw(pix) {
      railEnd(pix, 8, 22);
      pix.rect(15, 29, 15, 2, 'stone2');
      pix.dither(15, 29, 15, 1, 'stone3');
      pix.poly([[19, 13], [25, 13], [25, 22], [19, 22]], 'sky3');
      pix.rect(19, 13, 2, 9, 'sky4');
      pix.rect(24, 13, 1, 9, 'sky2');
      pix.rect(17, 14, 2, 7, 'sky3');
      pix.rect(25, 14, 2, 7, 'sky2');
      pix.rect(17, 21, 2, 2, 'cream3');
      pix.rect(25, 21, 2, 2, 'cream2');
      pix.rect(19, 22, 2, 7, 'sky2');
      pix.rect(19, 22, 1, 7, 'sky3');
      pix.rect(23, 22, 2, 7, 'sky2');
      head(pix, 22, 10);
      arrow(pix, 8, 18, 0, 1, 10);
      pix.outline();
    },
  },

  {
    // Up a ladder, as far as it goes.
    name: 'verb-climb',
    draw(pix) {
      ladder(pix, 13, 3, 28);
      arrow(pix, 25, 5, 0, -1, 12);
      pix.outline();
    },
  },

  {
    // And back down it.
    name: 'verb-climb-down',
    draw(pix) {
      ladder(pix, 13, 3, 28);
      arrow(pix, 25, 26, 0, 1, 12);
      pix.outline();
    },
  },

  {
    // And along it, to where it goes: two rails that meet, and an arrow up the middle of them.
    name: 'verb-rail-on',
    draw(pix) {
      for (const [y, half] of [[28, 13], [23, 10], [19, 8], [15, 6], [12, 4]]) {
        pix.line(16 - half - 1, y, 15 + half + 1, y, 'wood3');
        if (y > 14) pix.line(16 - half - 1, y + 1, 15 + half + 1, y + 1, 'wood1');
      }
      for (const side of [-1, 1]) {
        const x = (at) => 15.5 + side * at;
        pix.line(Math.round(x(11.5)), 31, Math.round(x(1.5)), 5, 'steel4');
        pix.line(Math.round(x(10.5)), 31, Math.round(x(1)), 6, 'steel3');
        pix.line(Math.round(x(12.5)), 31, Math.round(x(2)), 5, 'steel2');
      }
      arrow(pix, 15, 10, 0, -1, 13, 'ember4');
      pix.outline();
    },
  },

  {
    // Somebody a long way from a fire, and which way they are going.
    name: 'verb-walk-back',
    draw(pix) {
      pix.rect(2, 26, 28, 2, 'stone2');
      pix.dither(2, 26, 28, 1, 'stone3');
      // It is small, because it is a long way off.
      pix.line(3, 25, 11, 25, 'wood3');
      pix.line(4, 24, 10, 24, 'wood2');
      pix.poly([[5, 23], [3, 20], [4, 17], [6, 18], [7, 13], [10, 17], [11, 20], [9, 23]], 'ember2');
      pix.poly([[6, 23], [5, 20], [6, 18], [7, 16], [9, 19], [8, 23]], 'ember3');
      pix.poly([[6, 23], [7, 19], [8, 21], [8, 23]], 'ember4');
      // Mid stride, and leaning into it.
      pix.poly([[19, 12], [24, 12], [25, 19], [20, 19]], 'sky3');
      pix.line(19, 12, 20, 18, 'sky4');
      pix.line(24, 13, 25, 18, 'sky2');
      pix.poly([[20, 19], [22, 19], [19, 25], [16, 25]], 'sky3');
      pix.poly([[23, 19], [25, 19], [28, 25], [25, 25]], 'sky2');
      pix.line(18, 14, 16, 18, 'sky3');
      pix.line(17, 14, 15, 18, 'sky3');
      pix.rect(14, 18, 2, 2, 'cream3');
      head(pix, 21, 8);
      arrow(pix, 5, 6, -1, 0, 10);
      pix.outline();
    },
  },

  {
    // The book people sign, and the pencil that is kept with it.
    name: 'verb-sign',
    draw(pix) {
      openBook(pix, 27);
      for (const [y, to] of [[12, 13], [15, 11], [18, 13]]) pix.line(6, y, to, y + 1, 'cream1');
      pix.line(18, 14, 23, 13, 'cream1');
      // The pencil, with the point of it on the clean page.
      pix.line(19, 20, 28, 5, 'ember4');
      pix.line(20, 20, 29, 5, 'ember3');
      pix.line(21, 20, 29, 7, 'ember2');
      pix.set(28, 4, 'ember1');
      pix.set(29, 4, 'ember1');
      pix.set(19, 20, 'cream3');
      pix.set(19, 21, 'steel1');
      pix.set(18, 22, 'steel1');
      pix.outline();
    },
  },

  {
    // A leaf of it on the way over to the right, which is back.
    name: 'verb-page-back',
    draw(pix) {
      openBook(pix, 28);
      leafUp(pix, 1);
      arrow(pix, 10, 5, -1, 0, 11);
      pix.outline();
    },
  },

  {
    // And to the left, which is on.
    name: 'verb-page-on',
    draw(pix) {
      openBook(pix, 28);
      leafUp(pix, -1);
      arrow(pix, 21, 5, 1, 0, 11);
      pix.outline();
    },
  },

  {
    // On its strap, and on the way to wherever they are going.
    name: 'verb-radio-along',
    draw(pix) {
      const strap = [[5, 16], [7, 9], [11, 4], [16, 2], [21, 4], [25, 9], [27, 16]];
      for (let i = 1; i < strap.length; i++) {
        const [[x0, y0], [x1, y1]] = [strap[i - 1], strap[i]];
        pix.line(x0, y0 + 1, x1, y1 + 1, 'wood2');
        pix.line(x0, y0, x1, y1, 'wood4');
      }
      arrow(pix, 22, 11, 1, 0, 11);
      radio(pix, 3, 15);
      pix.outline();
    },
  },

  {
    // Back where it was, on top of the log.
    name: 'verb-radio-back',
    draw(pix) {
      radio(pix, 3, 1);
      arrow(pix, 15, 25, 0, 1, 8);
      pix.rect(2, 27, 28, 4, 'wood2');
      pix.line(2, 27, 29, 27, 'wood3');
      pix.line(4, 29, 14, 29, 'wood1');
      pix.line(18, 30, 27, 30, 'wood1');
      pix.outline();
    },
  },

  {
    // Shut, and on its way down into the tin.
    name: 'verb-put-away',
    draw(pix) {
      pix.poly([[9, 4], [23, 4], [23, 16], [9, 16]], 'green2');
      pix.poly([[9, 4], [12, 4], [12, 16], [9, 16]], 'green1');
      pix.line(13, 5, 22, 5, 'green3');
      pix.rect(15, 8, 6, 3, 'cream3');
      pix.line(23, 5, 23, 16, 'cream2');
      arrow(pix, 5, 14, 0, 1, 9);
      arrow(pix, 27, 14, 0, 1, 9);
      // The front of the tin, and what can be seen of the back of it.
      pix.line(6, 17, 25, 17, 'steel2');
      pix.poly([[4, 19], [28, 19], [27, 28], [5, 28]], 'steel3');
      pix.line(4, 19, 28, 19, 'cream4');
      pix.line(6, 27, 26, 27, 'steel2');
      pix.poly([[22, 20], [27, 20], [26, 27], [21, 27]], 'steel2');
      pix.outline();
    },
  },
];

/** A book lying open: two pages that come up from the middle, and a green cover under both. */
function openBook(pix, foot) {
  pix.poly([[3, foot - 17], [16, foot - 14], [29, foot - 17], [29, foot], [16, foot + 1], [3, foot]], 'green2');
  pix.poly([[4, foot - 18], [11, foot - 18], [15, foot - 16], [15, foot - 1], [11, foot - 3], [4, foot - 3]], 'cream4');
  pix.poly([[28, foot - 18], [21, foot - 18], [17, foot - 16], [17, foot - 1], [21, foot - 3], [28, foot - 3]], 'cream3');
  pix.line(16, foot - 15, 16, foot - 1, 'cream1');
  pix.line(4, foot - 2, 11, foot - 2, 'cream2');
  pix.line(28, foot - 2, 21, foot - 2, 'cream2');
}

/** One page of that, up on its edge and leaning the way it is going. */
function leafUp(pix, way) {
  const at = (x) => 16 + (x - 16) * way;
  pix.poly([[16, 26], [at(19), 12], [at(24), 9], [at(22), 23]], 'cream2');
  pix.line(16, 26, at(19), 12, 'cream4');
  pix.line(at(19), 12, at(24), 9, 'cream4');
}
