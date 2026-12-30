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
  /** How much of a bow there is opposite the moon. */
  uBow: { value: 0 } as THREE.IUniform<number>,
};

/** Wants `skyNoise` and `skyThickness`, `uSkyTime` and `uMoonWay`, all of which `sky.ts` has. */
export const SKY_LIGHTS_GLSL = /* glsl */ `
uniform vec4 uCurtain;
uniform vec4 uCurtainToo;
uniform vec4 uFarStorm;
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
