/**
 * What the sky has in it on a night you would tell somebody about: an aurora, a
 * storm too far off to hear, and a rainbow by the moon.
 *
 * All three are part of the sky (`sky.ts`) and not things hung in front of it,
 * so cloud goes over them, the hills stand against them, and they are in the
 * water.
 */

import * as THREE from 'three';

/** Written once a frame by `scene/skyShow.ts`. */
export const LIGHTS = {
  /** The way to a curtain (x, z), how far off its foot is, in its own heights, and how bright it is. */
  uCurtain: { value: new THREE.Vector4(0, -1, 4, 0) } as THREE.IUniform<THREE.Vector4>,
  /** And another, for a night with two. */
  uCurtainToo: { value: new THREE.Vector4(0, 1, 4, 0) } as THREE.IUniform<THREE.Vector4>,
  /** The way to a far storm (x, z), how much of it is lit just now, and which part, -1..1. */
  uFarStorm: { value: new THREE.Vector4(0, -1, 0, 0) } as THREE.IUniform<THREE.Vector4>,
  /** A storm that goes by: the way to the middle of it (x, z), how high it has got, radians, and how much of it there is. */
  uStorm: { value: new THREE.Vector4(0, -1, 0.1, 0) } as THREE.IUniform<THREE.Vector4>,
  /** How far the top of it has spread, 0..1, which way along the horizon it goes, 1 or -1, and how big everything about it is for how far off it is. */
  uStormTo: { value: new THREE.Vector3(0, 1, 1) } as THREE.IUniform<THREE.Vector3>,
  /** Where the light inside it is, along and up from the foot of it, radians, how much there is of that, and how much there always is. */
  uStormLit: { value: new THREE.Vector4(0, 0.1, 0, 0) } as THREE.IUniform<THREE.Vector4>,
  /** How much of a bow there is opposite the moon. */
  uBow: { value: 0 } as THREE.IUniform<number>,
};

/**
 * What shape a storm is, on a sheet of glass held up in front of it: across, in
 * what would be radians in the middle of it, and up, in how high it has got.
 *
 * A tower, as wide as it is at the bottom, in the middle and at the top, and
 * leaning. What it runs out into when it cannot go any higher, which is a good
 * deal further on the side it is going to: as thick as that where it leaves the
 * tower, and very soon thinner, like the bell of a trumpet. And astern of it the
 * ones that are still coming up, each lower than the last.
 */
const STORM = {
  foot: 0.165,
  waist: 0.108,
  neck: 0.145,
  leans: 0.05,
  ahead: [0.2, 1.0],
  astern: [0.17, 0.42],
  thick: [0.31, 0.05],
  others: 0.66,
  othersM: 0.62,
} as const;

/** How far out of that its heads stand, at the most. */
const HEADS = 0.028;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const step = (from: number, to: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * Whether what is over there is behind it, 0..1. The stars are not part of the
 * sky's own picture but a light on top of it, and there are none in front of a
 * storm. This is the outline of it with the furthest out that any of the heads
 * comes, which is near enough for a star. Takes any direction.
 */
export function behindTheStorm(x: number, y: number, z: number): number {
  const { x: wayX, y: wayZ, z: tall, w: there } = LIGHTS.uStorm.value;
  const ahead = x * wayX + z * wayZ;
  if (there <= 0 || ahead <= 0) return 0;
  const { x: spread, y: going, z: big } = LIGHTS.uStormTo.value;
  const up = y / ahead / tall;
  if (up > 1.3) return 0;
  const along = ((z * wayX - x * wayZ) / ahead / big) * going;
  const wide = mix(STORM.foot, STORM.waist, step(0, 0.45, up)) + (STORM.neck - STORM.waist) * step(0.55, 0.95, up);
  const off = Math.abs(along - STORM.leans * up * up);
  const high = tall / big;
  const tower = Math.min(wide - off, (0.99 + 0.07 * Math.exp(-off * off * 420) - 1.1 * Math.max(off - 0.05, 0) - up) * high) + HEADS;
  const others = along < 0 ? (STORM.others * (1 + along / STORM.othersM) - up) * high + HEADS * 1.3 : -1;
  const bank = 0.045 - 0.12 * step(0.4, 1, Math.abs(along)) - up * high + HEADS;
  const [from, to] = along > 0 ? STORM.ahead : STORM.astern;
  const reach = mix(from, to, spread);
  const out = Math.max(0, (Math.abs(along) - STORM.waist) / (reach - STORM.waist));
  const top = spread > 0.02 && out < 1 ? Math.min(1.02 - up, up - 1 + mix(STORM.thick[1], STORM.thick[0], (1 - out) ** 3)) * high : -1;
  return there * step(-0.006, 0.006, Math.max(tower, others, bank, top));
}

/** Wants `skyNoise` and `skyThickness`, `uSkyTime`, `uSunWay` and `uMoonWay`, all of which `sky.ts` has. */
export const SKY_LIGHTS_GLSL = /* glsl */ `
uniform vec4 uCurtain;
uniform vec4 uCurtainToo;
uniform vec4 uFarStorm;
uniform vec4 uStorm;
uniform vec3 uStormTo;
uniform vec4 uStormLit;
uniform float uBow;

/* How a curtain hangs, from above: how much nearer or further it is, along it. */
float curtainHangs(float along, float own) {
  return 0.80 * sin(along * 0.50 + uSkyTime * 0.019 + own)
    + 0.36 * sin(along * 1.60 - uSkyTime * 0.043 + own * 2.3)
    + 0.05 * sin(along * 3.70 + uSkyTime * 0.097 + own * 4.1);
}

/* Which side of the sheet the eye's line is, once it has climbed that high. */
float curtainSide(vec2 climbs, float high, vec4 lies, float own) {
  return climbs.y * high - lies.z - curtainHangs(climbs.x * high, own) * (0.6 + 0.16 * lies.z);
}

/*
 * A curtain, which is a sheet of light standing on its edge a hundred
 * kilometres up.
 *
 * It is worked out as one. The eye's line is followed up through the height of
 * it, and wherever that goes through the sheet there is light: more, the more
 * nearly it goes along it. So a fold is bright at its edge and the far side of
 * it shows through the near one, and nobody has drawn either.
 */
vec3 skyCurtain(vec3 dir, vec4 lies, float own) {
  float ahead = dot(dir.xz, lies.xy);
  if (lies.w <= 0.0 || dir.y < 0.02 || ahead <= 0.0) return vec3(0.0);
  /* How far across and how far out the line has gone for each height it has climbed. */
  vec2 climbs = vec2(dot(dir.xz, vec2(-lies.y, lies.x)), ahead) / dir.y;
  float level = length(climbs);
  float tallest = 0.9 + 2.1 * lies.w;
  float foot = curtainSide(climbs, 1.0, lies, own);
  vec3 light = vec3(0.0);

  /* It only sways so far either way, so there is only so much of the line to look along. */
  float sway = ${(0.8 + 0.36 + 0.05).toFixed(2)} * (0.6 + 0.16 * lies.z);
  float low = max(1.0, (lies.z - sway) / climbs.y);
  float stride = (min(1.0 + tallest, (lies.z + sway) / climbs.y) - low) / 14.0;
  float was = curtainSide(climbs, low, lies, own);
  for (int i = 1; i <= 14; i++) {
    if (stride <= 0.0) break;
    float high = low + float(i) * stride;
    float now = curtainSide(climbs, high, lies, own);
    if (was * now < 0.0) {
      /* Somewhere in that stride. Twice more, or every ray has a kink in it at each. */
      vec2 under = vec2(high - stride, was);
      vec2 over = vec2(high, now);
      float at = high;
      for (int k = 0; k < 3; k++) {
        at = over.x - (over.x - under.x) * over.y / (over.y - under.y);
        float side = curtainSide(climbs, at, lies, own);
        if (side * under.y < 0.0) over = vec2(at, side); else under = vec2(at, side);
      }
      /*
       * How squarely it goes through: one is straight at it. Where the sheet
       * turns back on itself there are two of them closer together than a
       * stride, and it goes out just before that.
       */
      float nudge = 0.02 / level;
      float square = abs(curtainSide(climbs, at + nudge, lies, own) - curtainSide(climbs, at - nudge, lies, own)) / 0.04;
      float depth = min(1.0 / max(square, 0.2), 2.2) * smoothstep(0.08, 0.36, square);

      /* It is made of rays, no two as tall, and they run along it. */
      float along = climbs.x * at * 30.0 / lies.z;
      float ray = skyNoise(vec2(along + uSkyTime * 0.23, own + uSkyTime * 0.11));
      float fine = skyNoise(vec2(along * 3.1 - uSkyTime * 0.4, own + 5.0 + uSkyTime * 0.17));
      float up = (at - 1.0) / tallest;
      float stands = 0.07 + 0.46 * ray * ray + 0.10 * fine;
      float lit = smoothstep(0.0, 0.05, up) * exp(-up / stands) * (1.0 - smoothstep(0.7, 1.0, up)) * (0.35 + 0.4 * ray + 0.35 * fine);
      /* And it is never lit from end to end. */
      lit *= 0.14 + 0.96 * smoothstep(0.28, 0.72, skyNoise(vec2(along * 0.06 - uSkyTime * 0.05, own + 9.0)));

      vec3 tone = mix(vec3(0.10, 0.80, 0.30), vec3(0.07, 0.46, 0.44), smoothstep(0.10, 0.34, up));
      tone = mix(tone, vec3(0.44, 0.10, 0.46), smoothstep(0.26, 0.72, up));
      light += tone * lit * depth;
    }
    was = now;
  }
  /* The air behind it is lit as well, a little. Under its foot is the darkest part of the sky. */
  float off = foot / (1.0 + lies.z);
  light += vec3(0.04, 0.30, 0.15) * (off > 0.0 ? 0.04 * exp(-off * 9.0) : 0.12 * exp(off * 2.2));
  return light * lies.w * smoothstep(0.02, 0.12, dir.y) * smoothstep(0.05, 0.42, ahead / length(dir.xz));
}

/*
 * A storm eighty kilometres off, which is a bank of cloud along the bottom of
 * the sky that nobody knew was there until it lit up from inside.
 */
vec3 skyFarStorm(vec3 dir) {
  if (uFarStorm.z <= 0.0 || dir.y < 0.0 || dir.y > 0.36) return vec3(0.0);
  float ahead = dot(dir.xz, uFarStorm.xy);
  if (ahead <= 0.0) return vec3(0.0);
  float along = atan(dot(dir.xz, vec2(-uFarStorm.y, uFarStorm.x)), ahead);
  /* Not the same cloud wherever it is. */
  float own = floor(dot(uFarStorm.xy, vec2(23.0, 41.0)));
  float heads = skyNoise(vec2(along * 6.0, own + 3.5)) * 0.62 + skyNoise(vec2(along * 17.0, own + 8.5)) * 0.26 + skyNoise(vec2(along * 46.0, own + 1.5)) * 0.12;
  float top = (0.03 + 0.20 * heads) * (1.0 - smoothstep(0.42, 0.80, abs(along)));
  float inside = smoothstep(top, top - 0.012, dir.y);
  /* What shows is how much of it there is between you and the light. */
  float lumps = skyThickness(vec2(along * 24.0, dir.y * 34.0));
  vec2 from = vec2((along - uFarStorm.w * 0.42) / 0.26, (dir.y - 0.06) / 0.12);
  float near = exp(-dot(from, from));
  vec3 cloud = mix(vec3(0.30, 0.17, 0.26), vec3(1.0, 0.74, 0.55), smoothstep(0.35, 0.70, lumps)) * near;
  vec3 air = vec3(0.30, 0.20, 0.32) * 0.30 * exp(-length(from) * 1.1);
  return (cloud * inside + air) * uFarStorm.z;
}

/* A cloud that is going up is made of round heads. How far into the nearest of them this is, and how far off the middle of that. */
vec3 stormHead(vec2 p) {
  vec2 cell = floor(p);
  vec3 best = vec3(-1.0, 0.0, 0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 at = cell + vec2(float(i), float(j));
      float lot = skyHash(at);
      vec2 off = p - at - 0.5 - 0.42 * (vec2(lot, skyHash(at + 17.0)) * 2.0 - 1.0);
      float wide = 0.56 + 0.40 * fract(lot * 7.31);
      float into = 1.0 - dot(off, off) / (wide * wide);
      if (into > best.x) best = vec3(into, off / wide);
    }
  }
  return best;
}

/*
 * A whole storm, forty kilometres off: a tower of cloud, flat on top where it
 * can go no higher, and lit from inside. What it is given is the sky behind it.
 *
 * On a sheet of glass and not round the sky, or a top that is flat would be a
 * bow. The heads of it hang from the top, so they go up as it does.
 */
vec3 skyStorm(vec3 dir, vec3 far) {
  float ahead = dot(dir.xz, uStorm.xy);
  if (uStorm.w <= 0.0 || dir.y < 0.0 || ahead <= 0.12) return far;
  float tall = uStorm.z;
  vec2 glass = vec2(dot(dir.xz, vec2(-uStorm.y, uStorm.x)) * uStormTo.y, dir.y) / ahead;
  float up = glass.y / tall;
  float along = glass.x / uStormTo.z;
  if (up > 2.6 || abs(along) > 2.4) return far;

  vec2 hangs = vec2(glass.x, glass.y - tall) / uStormTo.z;
  hangs += 0.016 * (vec2(skyNoise(hangs * 21.0), skyNoise(hangs * 21.0 + 9.0)) - 0.5);
  vec3 big = stormHead(hangs * vec2(13.0, 15.0) + 40.0);
  vec3 small = stormHead(hangs * vec2(33.0, 37.0) + 90.0);
  float heads = 0.022 * big.x + 0.009 * small.x;

  float wide = mix(${STORM.foot.toFixed(3)}, ${STORM.waist.toFixed(3)}, smoothstep(0.0, 0.45, up)) + ${(STORM.neck - STORM.waist).toFixed(3)} * smoothstep(0.55, 0.95, up);
  float axis = along - ${STORM.leans.toFixed(3)} * up * up;
  float high = tall / uStormTo.z;
  /* Rounded off at the top, and a part of it goes straight on up through what it has run out into. */
  float tower = min(wide - abs(axis), (0.99 + 0.07 * exp(-axis * axis * 420.0) - 1.1 * max(abs(axis) - 0.05, 0.0) - up) * high) + heads;
  float others = along < 0.0 ? (${STORM.others.toFixed(2)} * (1.0 + along / ${STORM.othersM.toFixed(2)}) - up) * high + heads * 1.3 : -1.0;
  float bank = 0.030 + 0.030 * skyNoise(vec2(along * 7.0, 3.5)) - 0.12 * smoothstep(0.4, 1.0, abs(along)) - glass.y / uStormTo.z + heads;
  float solid = max(tower, max(others, bank));

  /* What it has run out into is ice, and is combed the way it goes. */
  float reach = along > 0.0 ? mix(${STORM.ahead[0].toFixed(2)}, ${STORM.ahead[1].toFixed(2)}, uStormTo.x) : mix(${STORM.astern[0].toFixed(2)}, ${STORM.astern[1].toFixed(2)}, uStormTo.x);
  float gone = max(0.0, abs(along) - ${STORM.waist.toFixed(3)}) / (reach - ${STORM.waist.toFixed(3)});
  float combed = skyNoise(vec2(along * 6.0, hangs.y * 80.0 + along * 5.0)) - 0.5;
  float lumpy = skyNoise(vec2(along * 11.0, 5.5)) - 0.5;
  float bell = 1.0 - min(gone, 1.0);
  float sheet = min(1.0 + 0.014 * combed + 0.03 * lumpy - up, up - 1.0 + mix(${STORM.thick[1].toFixed(2)}, ${STORM.thick[0].toFixed(2)}, bell * bell * bell) + (0.06 * combed + 0.05 * lumpy) * gone) * high;
  sheet = uStormTo.x > 0.02 ? min(sheet, (1.0 - gone + 0.3 * combed) * 0.14) : -1.0;

  float there = max(smoothstep(0.0, 0.005, solid), smoothstep(0.0, 0.014, sheet)) * uStorm.w;
  if (there <= 0.0 && uStormLit.z <= 0.0) return far;

  /* How it is turned to whatever lights the sky, head by head, and smooth where it is ice. */
  float ice = max(smoothstep(0.0, 0.010, sheet) * (1.0 - smoothstep(-0.004, 0.012, solid)), smoothstep(0.80, 0.94, up) * (1.0 - smoothstep(0.985, 1.005, up)) * min(1.0, uStormTo.x * 2.0));
  vec3 turned = normalize(vec3(big.yz * 0.8 + small.yz * 0.45, 0.55 + max(big.x, 0.0)));
  turned = normalize(mix(turned, vec3(0.0, 0.3, 1.0), ice));
  vec3 lamp = vec3(dot(uLitFrom.xz, vec2(-uStorm.y, uStorm.x)) * uStormTo.y, uLitFrom.y, -dot(uLitFrom.xz, uStorm.xy));
  float face = clamp(0.5 + 0.5 * dot(turned, normalize(lamp + vec3(0.0, 0.0, 1e-4))), 0.0, 1.0);
  vec3 cloud = uCloud * 0.30 + uCloudLit * 0.34 * face * face * face;
  /* The top of it is thirteen kilometres up, and from there the sun goes down a good while later: what is left of that climbs the tower, and is red at the last. */
  float still = uSunWay.y + 0.064 * sqrt(min(up, 1.1));
  vec3 west = vec3(dot(uSunWay.xz, vec2(-uStorm.y, uStorm.x)) * uStormTo.y, uSunWay.y, -dot(uSunWay.xz, uStorm.xy));
  /* Through the ice it comes from whichever side it likes, and what has gone on up through that has it all round. */
  float caught = mix(smoothstep(-0.2, 1.0, dot(turned, west)), 0.55 + 0.5 * combed, max(ice, 0.7 * smoothstep(0.98, 1.01, up))) * smoothstep(0.0, 0.010, still) * (1.0 - smoothstep(0.04, 0.16, uSunWay.y));
  cloud += mix(vec3(0.62, 0.20, 0.17), vec3(0.86, 0.50, 0.27), smoothstep(0.004, 0.05, still)) * caught;

  /* What shows from inside is how much of it there is between you and the light. In the ice it goes a long way. */
  vec2 off = vec2(along, glass.y / uStormTo.z) - uStormLit.xy;
  vec2 from = off / mix(vec2(0.13, 0.10), vec2(0.34, 0.16), ice);
  float near = exp(-dot(from, from)) + 0.24 * exp(-length(from) * 0.9);
  float thin = mix(smoothstep(-0.25, 0.9, 0.68 * big.x + 0.32 * small.x), 0.55 + 0.7 * combed, ice);
  vec3 inside = mix(vec3(0.22, 0.12, 0.24), vec3(1.0, 0.77, 0.58), thin);
  float level = uStormLit.z * near + uStormLit.w * (0.3 + 0.7 * thin) * smoothstep(1.15, 0.1, up) * exp(-axis * axis * 22.0);
  cloud += inside * level;
  /* And there is a lot of air in front of it: more low down, and more the further off it is. */
  cloud = mix(cloud, far, mix(0.62, 0.10, smoothstep(0.35, 0.9, uStormTo.z)) + 0.34 * exp(-dir.y * 22.0));

  vec3 air = vec3(0.30, 0.20, 0.32) * 0.26 * exp(-length(off * vec2(6.0, 8.0))) * uStormLit.z * uStorm.w;
  return mix(far + air, cloud, there);
}

/*
 * A rainbow with the moon for a sun: forty-two degrees round the point opposite
 * it, and so faint that what anybody sees is a white arch with a warm side.
 */
vec3 skyBow(vec3 dir) {
  float off = -dot(dir, uMoonWay);
  if (uBow <= 0.0 || off < 0.72 || dir.y < 0.0) return vec3(0.0);
  float turn = degrees(acos(min(off, 1.0)));
  /* Sharp on the red side, and on the other it goes off into the light inside it. */
  float band = smoothstep(38.6, 41.4, turn) * (1.0 - smoothstep(41.9, 42.4, turn));
  vec3 hue = mix(vec3(0.42, 0.52, 1.0), vec3(0.62, 0.92, 0.74), smoothstep(39.6, 41.0, turn));
  hue = mix(hue, vec3(1.0, 0.56, 0.36), smoothstep(41.0, 42.0, turn));
  /* It stands in a shower, and a shower has thin places in it. */
  float along = atan(dot(dir.xz, vec2(-uMoonWay.z, uMoonWay.x)), -dot(dir.xz, uMoonWay.xz));
  float falls = 0.25 + 0.75 * smoothstep(0.2, 0.8, skyNoise(vec2(along * 3.0 + uSkyTime * 0.02, dir.y * 2.6)));
  float within = 1.0 - smoothstep(36.0, 41.4, turn);
  return (hue * band + vec3(0.5, 0.58, 0.72) * within * 0.16) * falls * uBow;
}
`;
