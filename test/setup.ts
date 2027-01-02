/**
 * After every test, everything else gets a turn.
 *
 * vitest tells the process that started it about each test and waits for the
 * answer, and when there is none for a minute it calls the whole run a failure
 * with every test in it passed. An answer can only come in between two things
 * that are being worked on, and a file whose tests never wait for anything is one
 * thing from its first test to its last: the two that render an evening's sound
 * are over a minute of that on a busy machine.
 */
import { afterEach } from 'vitest';

// The real one, for a test that has put a clock of its own in its place.
const inTurn = setImmediate;

afterEach(() => new Promise<void>((done) => void inTurn(done)));
