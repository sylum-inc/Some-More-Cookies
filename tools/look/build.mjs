/**
 * Builds the game as it is now and keeps it under a name, out of the way of
 * every other build.
 *
 *   npm run look:build -- before
 *   ...a change...
 *   npm run look:build -- after
 *
 * It is a harness build, the kind the browser suites use: `window.__someMore`
 * is there, and the picture stays at the middle setting.
 */

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { REPO_ROOT, relative } from '../lib/io.mjs';
import { OUT } from './world.mjs';

const [name] = process.argv.slice(2);
if (!name || !/^[\w-]+$/.test(name)) throw new Error('npm run look:build -- <name>');
const dist = join(OUT, name, 'dist');
execFileSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], {
  cwd: join(REPO_ROOT, 'apps', 'web'),
  env: { ...process.env, VITE_E2E: '1' },
  stdio: 'inherit',
});
console.log(`${name}: ${relative(dist)}`);
