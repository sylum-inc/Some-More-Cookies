/**
 * How long anything is that comes up on the screen by itself.
 *
 * Two rows of a plate at a time, whoever is speaking. What a campsite's own file
 * says is held to that where the file is (`packages/content`). This is the rest
 * of it: what is written in the code.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { ENVIRONMENTS, inTurns, isOfTheGame, PLATE, rowsOf } from '@somemore/content';
import { WOOD_TYPES, describeCatch, describeOffering, residentsOf } from '@somemore/sim';

import { onTheKey, signsOf } from '../src/ui/voice.js';

const ROOT = new URL('../../../', import.meta.url);
const named = (dir: string, names: readonly string[] | RegExp): readonly string[] =>
  readdirSync(new URL(dir, ROOT)).filter((name) => (names instanceof RegExp ? names.test(name) : names.includes(name))).map((name) => dir + name);
/** Everything that puts a line on a plate. The books, the terminal and the settings are pages, and somebody has opened those. */
const SPEAK = [
  ...named('packages/sim/src/', /\.ts$/),
  ...named('apps/web/src/', ['App.tsx']),
  ...named('apps/web/src/scene/', /\.tsx?$/),
  ...named('apps/web/src/ui/', ['Hud.tsx']),
  ...named('apps/web/src/net/', ['campfire.ts', 'replication.ts', 'roster.ts']),
];
/** And what is in there that is not one: what goes wrong for whoever is writing the game, and what is only read out. */
const NOT_THERE = /^packages\/sim\/src\/(activity|discovery|variation|survey)\.ts$/;
/** The campsite as it is described to somebody who has it read to them. */
const READ_OUT = ['The campsite, in three dimensions. What happens here is described in the lines above and below it.'];

/** As it is on the plate, where a key is a key. */
const drawn = (line: string): string => signsOf(line).map(({ press, does }) => (press === null ? does : `${onTheKey(press)} ${does}`)).join(' ');

/** What is written between quotation marks in a file, with a short name in every gap that is left for one. */
function sentences(path: string): readonly { readonly text: string; readonly line: number }[] {
  const file = ts.createSourceFile(path, readFileSync(new URL(path, ROOT), 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: { text: string; line: number }[] = [];
  const look = (node: ts.Node): void => {
    const text = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : ts.isTemplateExpression(node) ? node.head.text + node.templateSpans.map(({ literal }) => `Priya${literal.text}`).join('') : ts.isJsxText(node) ? node.text.trim() : '';
    // Words, that is, and not a colour or the way to a file.
    if (/[A-Za-z]{2,} [a-z]/.test(text) && !/void main|gl_|vec[234]|\dpx|;\s*$|\{\n|https?:/.test(text)) found.push({ text: text.replace(/\s+/g, ' '), line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
    ts.forEachChild(node, look);
  };
  look(file);
  return found;
}

/** And the pages: somebody has opened those, and that is no reason to have them read a letter. */
const PAGES = [
  ...named('apps/web/src/ui/', ['Passport.tsx', 'Settings.tsx', 'Scan.tsx', 'Terminal.tsx', 'Campfire.tsx']),
  ...named('apps/web/src/net/', ['codes.ts', 'timeline.ts', 'order.ts']),
  ...named('apps/web/src/pwa/', ['PwaNotices.tsx']),
];

describe('a line on a page they have opened', () => {
  it('is two rows of that page at the most, and says nothing of how the thing is built', () => {
    const all = PAGES.flatMap((path) => sentences(path).map((one) => ({ path, ...one })));
    expect(all.length).toBeGreaterThan(100);
    const tell = ({ path, line, text }: (typeof all)[number]): string => `${path}:${line} ${text}`;
    expect(all.filter(({ text }) => text.length > 76).map(tell)).toEqual([]);
    expect(all.filter(({ text }) => /README|server|session|configured?\b|provider|signature|_/.test(text)).map(tell)).toEqual([]);
  });
});

describe('a line that comes up by itself', () => {
  const all = SPEAK.filter((path) => !NOT_THERE.test(path)).flatMap((path) => sentences(path).map((one) => ({ path, ...one })));
  // What a piece of wood is like is told a sentence at a time, to whoever goes on asking.
  const woods = new Set(Object.values(WOOD_TYPES).map(({ note }) => note));

  it('is two rows at the most, wherever in the code it is written', () => {
    expect(all.length).toBeGreaterThan(400);
    const long = all.filter(({ text }) => rowsOf(drawn(text)) > PLATE.rows && !woods.has(text) && !READ_OUT.includes(text));
    expect(long.map(({ path, line, text }) => `${path}:${line} ${text}`)).toEqual([]);
  });

  it('is about where they are, and not about a game', () => {
    const said = all.filter(({ text }) => /^\[?[A-Z].*[.\]]$/.test(text) && isOfTheGame(text));
    expect(said.map(({ path, line, text }) => `${path}:${line} ${text}`)).toEqual([]);
  });

  it('is two rows with the longest names in it that there are', () => {
    const lines = [
      ...ENVIRONMENTS.flatMap(({ wildlife }) => wildlife.map(({ label }) => describeOffering({ label }))),
      ...ENVIRONMENTS.flatMap(({ scene: { water } }) => (water ? residentsOf(water) : [])).map(({ label, note, unseen }) => (unseen ? note : describeCatch({ label, note } as Parameters<typeof describeCatch>[0]))),
      ...Object.values(WOOD_TYPES).flatMap(({ label, note }) => inTurns(`${label}. ${note}`)),
    ];
    expect(lines.length).toBeGreaterThan(80);
    expect(lines.filter((line) => rowsOf(line) > PLATE.rows)).toEqual([]);
  });
});
