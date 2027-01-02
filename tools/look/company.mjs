/**
 * Other people at the fire, to be looked at.
 *
 *   npm run look:company -- <build> <sheet> "<campsite>;<hour>;<x,z,facing,pitch>;<who>;<who>" …
 *   npm run look:company -- now friends "pine_hollow;night;2.4,1,3.5,-0.2;-1.5,0.9,-0.5,seated;0.4,-1.6,1.8,roasting"
 *
 * Each of the others is `x,z,facing,doing`, and there are up to three of them.
 * `doing` is anything a page says of itself while it is at somebody's fire, or
 * a gesture, or several with a `+` between them: `seated+eating`, `wave`. One
 * who is `roasting` picks up the stick and holds it over the coals. `arriving`
 * has them come down the trail, and `leaving` go back up it, so many seconds
 * ago: `0,0,0,arriving@6`. Who they are is in `friends.mjs`.
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { departurePathFrom } from '../../packages/protocol/src/realtime.js';
import { downTheTrail } from '../../apps/web/src/scene/company.js';
import { relative } from '../lib/io.mjs';
import { has, openCompany } from './friends.mjs';
import { OUT } from './world.mjs';

const [build, sheet, ...places] = process.argv.slice(2);
if (!build || !sheet || !places.length) throw new Error('npm run look:company -- <build> <sheet> "<campsite>;<hour>;<x,z,facing,pitch>;<who>;<who>" …');
const company = await openCompany(build);
for (const [index, text] of places.entries()) {
  const [env, hour, where, ...who] = text.split(';');
  const { stand, friend, page, picture, leave, context } = await company.visit(env, { hour: hour || 'night' });
  let wait = 4500;
  for (const one of who) {
    const [x, z, facing, doing = 'idle'] = one.split(',').map((said, i) => (i < 3 ? Number(said) : said));
    const [what, seconds] = doing.split('@');
    const walks = what === 'arriving' || what === 'leaving';
    const other = await friend({ there: what !== 'arriving', approach: downTheTrail() });
    await has(other, { x, z, facing }, walks ? 'idle' : doing);
    if (!walks) continue;
    wait = Number(seconds ?? 6) * 1000;
    if (what === 'leaving') {
      await page.waitForTimeout(1500);
      other.leaves(departurePathFrom(downTheTrail()));
    }
  }
  if (where) await stand(...where.split(',').map(Number));
  await page.waitForTimeout(wait);
  writeFileSync(join(OUT, `${sheet}-${index}.png`), await picture());
  leave();
  await context.close();
  console.log(relative(join(OUT, `${sheet}-${index}.png`)));
}
await company.done();
process.exit(0);
