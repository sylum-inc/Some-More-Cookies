/**
 * Which half of an authored note a player is allowed to hear.
 *
 * `ActivityEntry.note` turned out to be written in two voices at once. Most of
 * it is prose about the place, meant for whoever is standing there:
 *
 *     "A cane pole, a cork float, and a lantern hung over the rail. You watch
 *      the float in black water. Sometimes it goes under."
 *
 * and then, in the same field, a sentence addressed to the team that built it:
 *
 *     "It is the most patient activity in the game and people love it."
 *
 * Twenty-two of a hundred and thirteen notes carry a sentence like that — "the
 * reference implementation", "the shot this environment exists to produce",
 * "this is the reason the audio engine has a canyon impulse response". They
 * are worth keeping: they are the clearest record anywhere of what each
 * campsite is *for*, and a manifest is exactly where that record belongs.
 *
 * What they cannot do is reach a player, and the first time the client started
 * reading activity notes out as notices, they did — somebody sitting at a fire
 * in the cicada bottoms was told that fishing is "the most patient activity in
 * the game and people love it", which is a sentence that removes the fire, the
 * night and the person from the room in one move.
 *
 * So: this splits the two voices at presentation time, and a test in
 * `catalogue.test.ts` pins the player-facing half of all hundred and thirteen
 * so that what a player is told is something a person has read.
 *
 * The rule is deliberately blunt — a sentence naming the game, the catalogue,
 * the product, an environment as an environment, or what people in general
 * will do, is a sentence about the artefact rather than about the place. Blunt
 * is the right shape here: a false positive costs one sentence of flavour, and
 * a false negative breaks the fiction in front of somebody.
 */

/**
 * Words that only appear when the author has stepped outside the fiction.
 *
 * `reference` catches both "the reference implementation" and "the reference
 * radio site". `experience` catches the one note that appraises itself as an
 * experience, and `intended` the ones that say what it is meant to feel like.
 * None of these occurs anywhere in the catalogue in an in-world sense, and the
 * pinned test above is what keeps that true.
 */
const OUT_OF_WORLD =
  /\b(the game|the catalogue|(?:the|entire|whole) product|product (?:shot|photography)|product-photography|environments?|players?|mechanic|tutorial|PS1|low-poly|the audio engine|reference|people will|people love|experience|intended|success curve)\b/i;

/**
 * Splits on sentence ends, keeping the punctuation with its sentence.
 *
 * The lookbehind for an abbreviation is not decoration. A sticker in the
 * catalogue reads "DEPT. OF PARKS · CLEARED, with a second stamp beneath it in
 * a language the game never translates", and a naive split cut it after
 * "DEPT." — so the filter kept the abbreviation and threw the sticker away.
 * A full stop after a short run of capitals is an abbreviation, not the end of
 * a sentence.
 */
function sentences(text: string): string[] {
  return text
    .split(/(?<![A-Z]{1,5})(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * The part of an authored note a player may be shown.
 *
 * Returns an empty string when the whole note is written to the team, which is
 * a real answer: four notes in the catalogue are, and showing nothing is
 * better than showing any of them.
 */
export function inWorld(note: string): string {
  return sentences(note)
    .filter((sentence) => !OUT_OF_WORLD.test(sentence))
    .join(' ');
}

/** True when a note carries a sentence that is addressed to the team. */
export function hasAuthorAside(note: string): boolean {
  return sentences(note).some((sentence) => OUT_OF_WORLD.test(sentence));
}

const wordsIn = (text: string): number => text.split(/\s+/).filter((word) => word.length > 0).length;

/** Every sentence of a note a player may be shown, in the order it was written. */
export function sentencesOf(note: string): string[] {
  return sentences(inWorld(note));
}

/**
 * A note as it is told to somebody who goes on asking: a sentence at a time.
 *
 * One that opens on a word or two ("Enormous.", "Seven of them.") has not said
 * anything yet, so the sentence after it comes too.
 */
export function inTurns(note: string): string[] {
  const turns: string[] = [];
  let turn = '';
  for (const sentence of sentencesOf(note)) {
    turn = turn === '' ? sentence : `${turn} ${sentence}`;
    if (wordsIn(turn) < 4) continue;
    turns.push(turn);
    turn = '';
  }
  // Two words left over at the end belong to what was said before them.
  if (turn !== '') turns.push([turns.pop(), turn].filter(Boolean).join(' '));
  return turns;
}

/**
 * As much of a note as anybody is told who has not asked: its first sentence.
 *
 * The campsites were written in paragraphs, and the paragraphs were put on the
 * screen: a hundred and eighty words in the first half minute at Pine Hollow,
 * over a picture of the things they describe. What a place says for itself is
 * one sentence. The rest is there for whoever asks, a sentence to a press, and
 * all of it at once for whoever asks what is around them.
 */
export function opening(note: string): string {
  return inTurns(note)[0] ?? '';
}

/**
 * The whole sentences from the start of a note that come to no more than this
 * many words, or nothing when the first of them is already longer.
 *
 * For a line with only so long on the screen. Half a sentence is not a shorter
 * sentence, so what does not fit is left for another time.
 */
export function asMuchAs(note: string, words: number): string {
  const said: string[] = [];
  for (const sentence of sentencesOf(note)) {
    if (wordsIn([...said, sentence].join(' ')) > words) break;
    said.push(sentence);
  }
  return said.join(' ');
}
