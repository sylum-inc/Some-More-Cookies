/**
 * The moon's face.
 *
 * It was a plain disc, so a thin crescent was drawn as a full moon, and it was
 * parked above the trees all night whether or not it had set. The astronomy has
 * always known better. So the lit part is worked out the way it really comes
 * about: the sun shines on a ball from where the sun is, and you see the side
 * that faces you. That gets the phase right, and points the horns away from the
 * sun, without anybody drawing eight moons.
 *
 * It is part of the sky (`sky.ts`) rather than an object in it. That is what
 * lets a cloud go in front of it, and puts it in the water.
 */

/** How big it looks, radians across half of it. Four times the real one. */
export const MOON_APPARENT_RADIUS = 0.04;

/**
 * The dark plains, as circles on the disc: x, y, radius. North up, as it stands
 * when it is due south, which is the way round everybody knows it.
 */
const SEAS: readonly (readonly [number, number, number])[] = [
  [-0.32, 0.42, 0.33], // Imbrium
  [0.2, 0.36, 0.2], // Serenitatis
  [0.4, 0.1, 0.24], // Tranquillitatis
  [0.72, 0.24, 0.12], // Crisium
  [0.62, -0.12, 0.16], // Fecunditatis
  [-0.62, 0.08, 0.3], // Procellarum
  [-0.26, -0.3, 0.22], // Nubium
  [-0.58, -0.32, 0.14], // Humorum
];

const f = (value: number): string => value.toFixed(3);

/** `skyMoon(dir)` is the light the moon adds to the sky in that direction. */
export const MOON_GLSL = /* glsl */ `
uniform vec3 uMoonWay;
uniform vec3 uMoonRight;
uniform vec3 uMoonUp;
uniform float uMoonLight;

vec3 skyMoon(vec3 dir) {
  if (uMoonLight <= 0.0 || dot(dir, uMoonWay) < ${Math.cos(MOON_APPARENT_RADIUS).toFixed(6)}) return vec3(0.0);
  vec2 at = vec2(dot(dir, uMoonRight), dot(dir, uMoonUp)) / ${Math.sin(MOON_APPARENT_RADIUS).toFixed(6)};
  vec3 facing = vec3(at, sqrt(max(1.0 - dot(at, at), 0.0)));
  vec3 sunOnMoon = vec3(dot(uMoonRight, uSunWay), dot(uMoonUp, uSunWay), -dot(uMoonWay, uSunWay));
  float lit = smoothstep(-0.04, 0.14, dot(facing, sunOnMoon));
  float sea = 0.0;
${SEAS.map(
  ([x, y, r]) =>
    `  sea = max(sea, smoothstep(${f(r * 1.15)}, ${f(r * 0.7)}, distance(at, vec2(${f(x)}, ${f(y)}))));`,
).join('\n')}
  // Tycho, and the pale ground thrown out round it.
  float ray = smoothstep(0.3, 0.04, distance(at, vec2(-0.08, -0.68)));
  vec3 face = mix(vec3(0.74, 0.78, 0.84), vec3(0.30, 0.34, 0.41), sea * 0.85);
  face = mix(face, vec3(0.94, 0.97, 1.0), ray * 0.6) * (0.78 + 0.22 * facing.z);
  // The dark part is lit a very little, by the earth.
  return mix(vec3(0.006, 0.008, 0.011), face, lit) * uMoonLight;
}
`;
