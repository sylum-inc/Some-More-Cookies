import { describe, expect, it } from 'vitest';
import { clustersOf, joinedByHand } from '../src/render/clusters.js';

const FAMILY = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}';
const FLAG = '\u{1f1f3}\u{1f1f4}';
const WAVE = '\u{1f44b}\u{1f3fd}';

const texts = (parts: readonly { text: string }[]): string[] => parts.map((part) => part.text);

describe('text cut into letters', () => {
  it('is one unit to a letter in plain writing', () => {
    expect(texts(clustersOf('So, a s’more.'))).toEqual([...'So, a s’more.']);
    expect(clustersOf('abc').map((part) => part.at)).toEqual([0, 1, 2]);
    expect(clustersOf('')).toEqual([]);
  });

  it('keeps a mark with the letter it goes over', () => {
    expect(texts(clustersOf('Jose\u0301!'))).toEqual(['J', 'o', 's', 'e\u0301', '!']);
  });

  it('keeps a joined picture, a skin tone and a flag whole, and says where each starts', () => {
    const text = `a${FAMILY}b${FLAG}${FLAG}c${WAVE}`;
    expect(texts(clustersOf(text))).toEqual(['a', FAMILY, 'b', FLAG, FLAG, 'c', WAVE]);
    for (const part of clustersOf(text)) expect(text.startsWith(part.text, part.at)).toBe(true);
  });

  it('does the same by hand, where the browser has no segmenter', () => {
    for (const text of [`a${FAMILY}b${FLAG}${FLAG}c${WAVE}`, 'Jose\u0301!', 'こんばんは', 'plain', 'a\u200db', '❤️ yes']) {
      expect(joinedByHand(text), text).toEqual([...clustersOf(text)]);
    }
  });

  it('loses nothing', () => {
    for (const text of ['Zürich', 'naïve\nfiancée', `x${FAMILY}`, 'नमस्ते', '\u200d', '\u0301']) {
      expect(texts(clustersOf(text)).join(''), text).toBe(text);
      expect(texts(joinedByHand(text)).join(''), text).toBe(text);
    }
  });
});
