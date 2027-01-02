/**
 * The animals, on one sheet, without starting the game.
 *
 *   npm run look:models -- shore_fox kit_fox
 *   npm run look:models -- loonwater_narrows
 *   npm run look:models -- all --brief
 *
 * `--brief` is two pictures of each, settled and in a hurry, and four kinds to a row.
 *
 * A model is a list of triangles and a painted sheet, so a hundred lines can
 * draw one: no browser, no campsite and no hour of the day, and all of them in
 * the time it takes to ask. It is for looking at shapes. How one looks where it
 * lives is what `npm run look` is for.
 */

import { ENVIRONMENTS } from '@somemore/content';
import { Body, Pose, type Doing } from '../../apps/web/src/render/animalMaker.js';
import { ANIMALS } from '../../apps/web/src/render/animalModels.js';
import { AnimalSheet } from '../../apps/web/src/render/animalSheet.js';
import { Plate, saveSheets, type Painted } from './plate.js';

const STILL: Doing = { time: 3.3, own: 0.37, speed: 0, beat: 0, aloft: 0, rest: 1, look: [0, 0], alarm: 0, interest: 0.8, slope: 0, lean: 0 };

interface View {
  readonly turn: number;
  readonly tip: number;
  readonly doing: Partial<Doing>;
  /** Only so much of it, from the front. */
  readonly close?: boolean;
}

const EVERY: readonly View[] = [
  { turn: -0.75, tip: 0.18, doing: {} },
  { turn: 0, tip: 0.08, doing: { rest: 0, speed: -1, beat: 0.1 } },
  { turn: 0, tip: 0.08, doing: { rest: 0, speed: -1, beat: 0.35 } },
  { turn: 2.5, tip: 0.35, doing: { rest: 0, speed: 0 } },
  { turn: -1.25, tip: 0.05, doing: { look: [0.2, 0] }, close: true },
  { turn: -0.6, tip: 0.3, doing: { rest: 0, speed: -2, aloft: 1, beat: 0.2 } },
];

function main(): void {
  const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
  const ids = [
    ...new Set(
      (wanted.length ? wanted : ['all']).flatMap((word) => {
        if (word === 'all') return Object.keys(ANIMALS);
        const camp = ENVIRONMENTS.find(({ id }) => id === word);
        return camp ? camp.wildlife.map(({ id }) => id).filter((id) => ANIMALS[id]) : [word];
      }),
    ),
  ];
  const brief = process.argv.includes('--brief');
  const views = brief ? [EVERY[0]!, EVERY[5]!] : EVERY;
  const abreast = brief ? 4 : 1;
  const plate = new Plate(176, 132, views.length * abreast, Math.ceil(ids.length / abreast));
  const sheet = new AnimalSheet(ids.length);
  const painted: Painted = { ...sheet.page, texels: sheet.texture.image.data as Uint8Array };

  ids.forEach((id, n) => {
    const [row, left] = [Math.floor(n / abreast), (n % abreast) * views.length];
    const model = ANIMALS[id];
    if (!model) throw new Error(`There is no ${id}. There is ${Object.keys(ANIMALS).join(', ')}.`);
    const cells = sheet.cells(id, model);
    const body = new Body(sheet.page);
    model.build(body, cells, 0);
    const hide = body.hide();
    const pose = new Pose(hide);
    const count = hide.goesWith.length;
    const at = new Float32Array(count * 3);
    console.log(`${id}: ${count / 3} triangles, ${hide.joints.length} joints, ${model.longM.toFixed(2)} m`);

    views.forEach(({ turn, tip, doing, close }, column) => {
      // -1 is an amble for something this size, and -2 as fast as it goes.
      const speed = doing.speed === -1 ? Math.sqrt(model.longM) * 1.1 : doing.speed === -2 ? 8 : (doing.speed ?? 0);
      model.pose(pose, { ...STILL, ...doing, speed });
      pose.write(at);
      const head = hide.named['head'];
      plate.draw(left + column, row, { at, uv: hide.uv, color: hide.color }, painted, { turn, tip, ...(close && head !== undefined ? { near: (i) => hide.goesWith[i] === head } : {}) });
    });
  });
  saveSheets('models-sheet', [painted]);
  console.log(`${plate.save('models')}, and models-sheet.png beside it`);
}

main();
