/**
 * Friends to have at a fire, for anything that wants to look at them.
 *
 * The service is the real one and so is the page. Each of the others is only
 * the far end of a socket, so they can be told where to be, which way to face
 * and what to be doing. `company.mjs` is the command that takes pictures of it.
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';

import { artifactPath } from '../lib/io.mjs';
import { open } from './world.mjs';

const REPO = artifactPath('..');

async function freePort() {
  const server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

/** The service, and a build to visit it with. */
export async function openCompany(build) {
  const world = await open(build);
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const socket = `ws://127.0.0.1:${port}/v1/realtime`;
  const service = spawn(process.execPath, ['--import', './runtime/ts-resolve.mjs', 'src/main.ts'], {
    cwd: join(REPO, 'services/api'),
    env: { ...process.env, PORT: String(port), LOG_LEVEL: 'error' },
    stdio: 'ignore',
  });

  let calls = 0;
  const call = async (path, { token, body } = {}) => {
    const response = await fetch(`${origin}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify({ idempotencyKey: `look-${process.pid}-${calls++}`, ...body }) } : {}),
    });
    const said = await response.json();
    if (!response.ok) throw new Error(`${path}: ${response.status} ${JSON.stringify(said)}`);
    return said;
  };
  for (let tries = 0; ; tries++) {
    try {
      await call('/v1/meta');
      break;
    } catch (error) {
      if (tries > 120) throw error;
      await new Promise((done) => setTimeout(done, 250));
    }
  }
  const somebody = async (name) => {
    const { account, auth } = await call('/v1/auth/anonymous', {
      body: { device: { deviceId: `device-look-${process.pid}-${calls}`, platform: 'web', appVersion: '0.3.0', locale: 'en-GB' }, displayName: name },
    });
    return { id: account.id, token: auth.token };
  };

  /** A campsite with a fire anybody with the link can come to, and the browser at it. */
  const visit = async (env, options = {}) => {
    const host = await somebody('Host');
    const campsite = await call('/v1/campsites', { token: host.token, body: { name: env, environmentId: env } });
    const invited = await call(`/v1/campsites/${campsite.id}/invites`, { token: host.token, body: { grantsRole: 'guest', maxUses: 20 } });
    const session = await call(`/v1/campsites/${campsite.id}/sessions`, { token: host.token, body: {} });
    const link = `fire=${encodeURIComponent(session.id)}&token=${encodeURIComponent(host.token)}&ws=${encodeURIComponent(socket)}`;
    const visited = await world.visit(env, { ...options, link });
    const sockets = [];

    /** Somebody else. They walk in, or with `there` they have been here all along. */
    const friend = async ({ there = true, approach } = {}) => {
      const me = await somebody('Friend');
      await call('/v1/campsites/join', { token: me.token, body: { join: { method: 'invite_link', token: (invited.invite ?? invited).token } } });
      const wire = new WebSocket(socket, ['somemore.v1', `somemore.bearer.${me.token}`]);
      sockets.push(wire);
      let seq = 1;
      const say = (message) => wire.readyState === 1 && wire.send(JSON.stringify({ seq: seq++, ...message }));
      const heard = [];
      await new Promise((done, failed) => {
        wire.onerror = () => failed(new Error('the socket would not open'));
        wire.onmessage = ({ data }) => {
          const message = JSON.parse(data);
          heard.push(message);
          if (heard.length > 200) heard.shift();
          if (message.t === 'error') console.log(`  the service says: ${message.code} ${message.message}`);
          if (message.t === 'snapshot') done();
        };
        const walk = there ? { waypoints: [{ x: 3, y: 0, z: 2 }, { x: 2.4, y: 0, z: 1 }], durationMs: 1000, silhouetteAtMs: 0, flashlight: false } : approach;
        wire.onopen = () => say({ t: 'join', sessionId: session.id, schemaVersion: '1.0.0', ...(walk ? { approach: walk } : {}) });
      });
      /** `doing` and whatever else a page says of itself. Said again every fifth of a second, as a page does. */
      let presence = null;
      const again = setInterval(() => presence && say({ t: 'presence', presence }), 200);
      wire.onclose = () => clearInterval(again);
      return {
        id: me.id,
        heard,
        say,
        is: (at) => {
          presence = { connection: 'connected', micMuted: true, ...at };
          say({ t: 'presence', presence });
        },
        does: (intent) => say({ t: 'input', intent }),
        takes: (objectId, objectKind, expectedSequence = 0) =>
          say({ t: 'authority', request: { objectId, objectKind, toAccountId: me.id, reason: 'grab', expectedSequence, leaseSeconds: 300 } }),
        /** By this way, or by the one they came. For somebody who has been here all along that is over in a second. */
        leaves: (path) => say({ t: 'depart', manner: 'walk_off', ...(path ? { path } : {}) }),
      };
    };
    return { ...visited, friend, session, leave: () => sockets.forEach((wire) => wire.close()) };
  };

  const done = async () => {
    service.kill('SIGTERM');
    await world.done();
  };
  // However this ends, the service is not left running behind it.
  process.on('exit', () => service.kill('SIGKILL'));
  return { ...world, visit, done };
}

const POSTURES = ['standing', 'crouching', 'seated', 'lying', 'soaking', 'calling', 'peering'];
const ACTIVITIES = ['idle', 'walking', 'roasting', 'assembling', 'machine', 'eating'];
const STICK = 'obj_marshmallow_1';
const TORCH = 'obj_torch_1';

/** Has one of them do all of this, for as long as the page is open. */
export async function has(one, { x, z, facing }, doing) {
  const words = doing.split('+');
  const { roasting, torch } = { roasting: words.includes('roasting'), torch: words.includes('torch') };
  one.is({
    position: { x, y: 0, z },
    facingY: facing,
    posture: words.find((word) => POSTURES.includes(word)) ?? 'standing',
    activity: words.find((word) => ACTIVITIES.includes(word)) ?? 'idle',
  });
  if (roasting) {
    one.takes(STICK, 'marshmallow');
    await new Promise((done) => setTimeout(done, 300));
    one.does({ kind: 'begin_roast', objectId: STICK });
    const out = Math.hypot(x, z) || 1;
    const position = { x: (x / out) * 0.16, y: 0.42, z: (z / out) * 0.16 };
    setInterval(() => one.does({ kind: 'move_marshmallow', objectId: STICK, position, rotation: 0.4 }), 250).unref();
  }
  if (torch) {
    one.takes(TORCH, 'prop');
    setInterval(() => one.does({ kind: 'move_prop', objectId: TORCH, position: { x, y: 1.1, z }, rotationY: facing }), 250).unref();
  }
  const gesture = words.find((word) => !POSTURES.includes(word) && !ACTIVITIES.includes(word) && word !== 'torch');
  if (gesture) setInterval(() => one.does({ kind: 'gesture', gesture, targetAccountId: null }), 1700).unref();
}
