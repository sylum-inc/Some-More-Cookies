/**
 * Browser suites side by side, on one machine, against one finished build.
 *
 *   npm run e2e:beside -- <build> <how many at once> <suite> [suite…]
 *   npm run look:build -- now && npm run e2e:beside -- now 2 hands place fire
 *
 * `npm run e2e:suite` builds into `apps/web/dist` and serves it from there, so
 * a second one run beside it pulls the site out from under the first. Here each
 * suite has a port and a results directory to itself, and the build is one that
 * nothing writes to (`npm run look:build`). What it tested is that build, and
 * not whatever the source says by now.
 *
 * Two at once on four cores. `perf` and `visual` want the machine to themselves.
 */

import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT, relative } from '../lib/io.mjs';
import { OUT, each, siteAt } from '../look/world.mjs';

const [build, atOnce, ...suites] = process.argv.slice(2);
if (!build || !(Number(atOnce) > 0) || suites.length === 0) throw new Error('npm run e2e:beside -- <build> <how many at once> <suite> [suite…]');
const site = siteAt(build);
const logs = join(OUT, 'suites');
mkdirSync(logs, { recursive: true });

let failed = 0;
await each(suites, Number(atOnce), async (suite, index) => {
  const log = join(logs, `${suite}.log`);
  const child = spawn('npx', ['playwright', 'test', `--project=${suite}`, '--reporter=list'], {
    cwd: REPO_ROOT,
    env: { ...process.env, SOMEMORE_BUILT_SITE: site, SOMEMORE_PREVIEW_PORT: String(4500 + index) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const file = createWriteStream(log);
  let tail = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      file.write(chunk);
      tail = (tail + chunk).slice(-4000);
    });
  }
  const code = await new Promise((over) => child.on('close', over));
  file.end();
  if (code !== 0) failed += 1;
  const count = [...tail.matchAll(/^\s+(\d+ (?:passed|failed|skipped|flaky)[^\n]*)/gm)].map(([, found]) => found).join(', ');
  console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${suite.padEnd(12)} ${count}${code === 0 ? '' : `  ${relative(log)}`}`);
});
process.exitCode = failed ? 1 : 0;
