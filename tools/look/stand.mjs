/**
 * Somebody standing there, looking at it: one picture for each place, and all
 * of them on one sheet.
 *
 *   npm run look -- <build> <sheet> "<campsite>;<hour>;<x,z,facing,pitch>;<weather>;<rain>;<animal>" …
 *   npm run look -- now floors "pine_hollow;noon" "ashfall_barrens;night;4,-2,0.6,-0.3;rain;0.6"
 *   npm run look -- now loon "loonwater_narrows;noon;3.2,3.2,0.78,-0.5;;;loon"
 *
 * With two builds, `before,after`, each place is there twice, side by side.
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { relative } from '../lib/io.mjs';
import { OUT, each, open, place } from './world.mjs';

const [builds, sheet, ...places] = process.argv.slice(2);
if (!builds || !sheet || places.length === 0) throw new Error('npm run look -- <build> <sheet> "<campsite>;<hour>;<x,z,facing,pitch>;<weather>;<rain>" …');

const names = builds.split(',');
const worlds = await Promise.all(names.map((name) => open(name)));
const shots = places.flatMap((text) => names.map((name, i) => ({ text, name, world: worlds[i] })));
const pictures = [];
await each(shots, 3, async ({ text, world }, index) => {
  const { env, at, animal, options } = place(text);
  const { context, page, stand, animal: setOut, picture } = await world.visit(env, options);
  if (at) await stand(...at);
  else await page.waitForTimeout(1300);
  // Snow lies because it has been falling, so it is given four minutes to.
  if (options.kind.startsWith('snow')) {
    await page.evaluate(() => window.__someMore.actions.advanceSeconds(240));
    if (at) await stand(...at);
  }
  if (animal) await setOut(animal);
  pictures[index] = await picture();
  writeFileSync(join(OUT, `${sheet}-${index}.png`), pictures[index]);
  await context.close();
});

const across = names.length > 1 ? names.length : Math.min(3, shots.length);
const page = await worlds[0].browser.newPage({ viewport: { width: across * 644, height: 400 } });
await page.setContent(`<style>
  body { margin: 0; display: grid; grid-template-columns: repeat(${across}, 640px); gap: 4px; background: #333; font: 13px monospace; color: #ddd }
  figure { margin: 0 } img { width: 640px; display: block; image-rendering: pixelated } figcaption { padding: 2px 6px }
</style>${shots.map(({ text, name }, i) => `<figure><img src="data:image/png;base64,${pictures[i].toString('base64')}"><figcaption>${i} ${names.length > 1 ? `${name}: ` : ''}${text}</figcaption></figure>`).join('')}`);
const path = join(OUT, `${sheet}.png`);
await page.screenshot({ path, fullPage: true });
await Promise.all(worlds.map((world) => world.done()));
console.log(relative(path));
