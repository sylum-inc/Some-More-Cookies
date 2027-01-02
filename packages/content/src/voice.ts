/**
 * How a campsite's lines are told, and how long one may be.
 *
 * A campsite's file is written in two voices. Its notes are for whoever draws
 * the place and makes it sound: what a post looks like, what the wind does, and
 * now and then what the place is *for* ("the eeriest sound in the game"). What
 * it `says` is for whoever is standing there.
 *
 * There was one voice to begin with. The notes were the brief, and the notes
 * were what came up on the screen, with the sentences about the game taken out
 * on the way. But a note for somebody who has to draw a post describes the
 * post, and whoever has just walked up to it can see it. It was five hundred
 * and thirty sentences, half of them more than two rows and one of them ten,
 * over pictures of what they were about.
 */

/** How many letters there are to a row of a plate on a phone held upright, and how many rows of them anybody is asked to read at once. */
export const PLATE = { letters: 31, rows: 2 } as const;

/** How many rows of a plate it takes, broken between its words. */
export function rowsOf(line: string, letters: number = PLATE.letters): number {
  let [rows, used] = [0, letters];
  for (const { length } of line.split(/\s+/).filter(Boolean)) {
    if (used + 1 + length > letters) [rows, used] = [rows + 1, length];
    else used += 1 + length;
  }
  return rows;
}

/** One that opens on a word or two ("Seven.", "A porch.") has not said anything yet. */
const TOO_FEW_WORDS = 4;

/** A line as it is told to somebody who goes on asking: a sentence at a time, and the next along with one too short to be one. */
export function inTurns(line: string): string[] {
  const turns: string[] = [];
  let turn = '';
  for (const sentence of line.split(/(?<=[.!?])\s+/).filter(Boolean)) {
    turn = turn === '' ? sentence : `${turn} ${sentence}`;
    if (turn.split(/\s+/).length < TOO_FEW_WORDS) continue;
    turns.push(turn);
    turn = '';
  }
  // Two words left over at the end belong to what was said before them.
  if (turn !== '') turns.push([turns.pop(), turn].filter(Boolean).join(' '));
  return turns;
}

/** Words that only turn up when whoever is writing has stepped out of the campsite. */
const OF_THE_GAME =
  /\b(the game|the catalogue|(?:the|entire|whole) product|product (?:shot|photography)|product-photography|environments?|players?|mechanic|tutorial|PS1|low-poly|microphone|the mix|the audio engine|reference|people will|people love|experience|intended|success curve)\b/i;

/** Whether it is about the game, and not about the place. Blunt on purpose: it is one word to change if it is wrong. */
export const isOfTheGame = (line: string): boolean => OF_THE_GAME.test(line);
