/**
 * What is that? Which things in the scene are drawn at a place in the picture.
 *
 *   npm run look:what -- <build> "<campsite>;<hour>;<x,z,facing,pitch>;<weather>;<rain>" <across,down> [size]
 *   npm run look:what -- now "loonwater_narrows;noon;4,-2,0.6,-0.3" 0.8,0.7
 *
 * Across and down are 0 to 1, from the top left. Each thing in the scene is
 * hidden in turn and the picture drawn again: whatever that changes there was
 * drawn there, however it was drawn, which reading the code cannot tell you.
 */

import { open, place } from './world.mjs';

const [build, text, where, size = '14'] = process.argv.slice(2);
if (!build || !text || !where) throw new Error('npm run look:what -- <build> "<campsite>;<hour>;<x,z,facing,pitch>" <across,down> [size]');

const world = await open(build);
const { env, at, options } = place(text);
const { page, stand } = await world.visit(env, options);
if (at) await stand(...at);
else await page.waitForTimeout(1300);
const [across, down] = where.split(',').map(Number);
const drawn = await page.evaluate(
  ({ across, down, size }) => {
    const { gl, scene, camera } = window.__someMore.three;
    const { width, height } = gl.domElement;
    const paper = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
    const there = () => {
      gl.render(scene, camera);
      paper.drawImage(gl.domElement, 0, 0);
      return paper.getImageData(Math.round(width * across - size / 2), Math.round(height * down - size / 2), size, size).data.slice();
    };
    const things = [];
    scene.traverse((it) => {
      if ((it.isMesh || it.isPoints || it.isLine) && it.visible) things.push(it);
    });
    const all = there();
    const found = [];
    for (const it of things) {
      it.visible = false;
      const without = there();
      it.visible = true;
      const changed = without.reduce((sum, value, i) => sum + Math.abs(value - all[i]), 0) / (size * size * 3);
      if (changed < 0.4) continue;
      const names = [];
      for (let up = it; up; up = up.parent) if (up.name) names.push(up.name);
      found.push({ names: names.join(' < ') || '(no name)', kind: it.type, of: it.isInstancedMesh ? it.count : 1, changed: Number(changed.toFixed(1)) });
    }
    return found.sort((a, b) => b.changed - a.changed).slice(0, 8);
  },
  { across, down, size: Number(size) },
);
console.table(drawn);
await world.done();
