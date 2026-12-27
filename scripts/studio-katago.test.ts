import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AnalysisReview } from '@0disoft/banora/analysis';
import { RecordController } from '@0disoft/banora/controller';
import { StudioKataGoConnection } from '../examples/studio/katago-connection.js';
import { serveLocalStudio } from '../examples/katago-cli/studio.js';

test('local Studio serves only its build and admits one same-origin analysis socket', async () => {
  const root = await mkdtemp(join(tmpdir(), 'banora-studio-katago-'));
  await mkdir(join(root, 'build'));
  const directory = await realpath(join(root, 'build'));
  await mkdir(join(directory, 'studio'));
  await writeFile(join(directory, 'studio', 'index.html'), '<title>Studio</title>');
  await writeFile(join(directory, 'private.txt'), 'Private host file');
  const launch = serveLocalStudio(directory, {
    binary: 'unused',
    model: 'unused',
    config: 'unused',
    cwd: root,
  });
  const { origin } = new URL(launch.url);
  const endpoint = origin + '/__banora/katago';
  let socket: WebSocket | undefined;
  try {
    expect(await (await fetch(launch.url)).text()).toBe('<title>Studio</title>');
    expect((await fetch(origin + '/private.txt')).status).toBe(404);
    expect((await fetch(endpoint, { headers: { Origin: 'https://example.test' } })).status).toBe(
      403,
    );
    expect(
      (await fetch(endpoint, { headers: { Host: 'example.test', Origin: origin } })).status,
    ).toBe(403);
    expect((await fetch(endpoint, { headers: { Origin: origin } })).status).toBe(426);
    // Bun's client supports custom upgrade headers alongside the standard web constructor.
    const BunWebSocket = WebSocket as typeof WebSocket &
      (new (url: string, options: { headers: Record<string, string> }) => WebSocket);
    socket = new BunWebSocket(endpoint.replace(/^http/, 'ws'), { headers: { Origin: origin } });
    const opened = Promise.withResolvers<void>();
    socket.addEventListener('open', () => opened.resolve(), { once: true });
    socket.addEventListener('error', () => opened.reject(Error('Socket did not open')), {
      once: true,
    });
    await opened.promise;
    const identity = Promise.withResolvers<string>();
    socket.addEventListener('message', ({ data }) => identity.resolve(data), { once: true });
    socket.send('{"id":"banora-review-identity","action":"identify"}');
    expect(await identity.promise).toBe('{"type":"banora.review-engine/v1","engine":null}');
    expect((await fetch(endpoint, { headers: { Origin: origin } })).status).toBe(409);
    const closed = Promise.withResolvers<number>();
    socket.addEventListener('close', (event) => closed.resolve(event.code), { once: true });
    socket.send(JSON.stringify({ id: 'unscoped', action: 'terminateAll' }));
    expect(await closed.promise).toBe(1008);
    expect((await fetch(endpoint, { headers: { Origin: origin } })).status).toBe(426);
    for (const invalid of [
      { maxVisits: 65 },
      { allowMoves: [{ player: 'B', moves: ['pass'], untilDepth: 2 }] },
      { allowMoves: [{ player: 'B', moves: ['pass', 'A1'], untilDepth: 1 }] },
      { id: 'review-1-1' },
    ]) {
      socket = new BunWebSocket(endpoint.replace(/^http/, 'ws'), { headers: { Origin: origin } });
      const ready = Promise.withResolvers<void>();
      socket.addEventListener('open', () => ready.resolve(), { once: true });
      socket.addEventListener('error', () => ready.reject(Error('Socket did not open')), {
        once: true,
      });
      await ready.promise;
      const refused = Promise.withResolvers<number>();
      socket.addEventListener('close', (event) => refused.resolve(event.code), { once: true });
      socket.send(
        JSON.stringify({
          id: 'measure-1-1',
          moves: [],
          analyzeTurns: [0],
          maxVisits: 64,
          includeOwnership: false,
          allowMoves: [{ player: 'B', moves: ['pass'], untilDepth: 1 }],
          ...invalid,
        }),
      );
      expect(await refused.promise).toBe(1008);
    }
  } finally {
    socket?.close();
    await launch.stop();
    await rm(root, { recursive: true, force: true });
  }
});

test('an identity retry cannot consume the delayed reply from a timed-out socket', async () => {
  const current = {
    engine: 'KataGo-fixture',
    executableSha256: 'a'.repeat(64),
    modelSha256: 'b'.repeat(64),
    configSha256: 'c'.repeat(64),
  };
  const previous = { ...current, modelSha256: 'd'.repeat(64) };
  const pending = new Set<string>();
  let connections = 0;
  let requests = 0;
  let sendLate: (() => void) | undefined;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request, listener) {
      if (!listener.upgrade(request)) return new Response(null, { status: 400 });
    },
    websocket: {
      open() {
        connections++;
      },
      message(socket, data) {
        const request = JSON.parse(String(data));
        if (request.action !== 'identify') {
          if (request.id.startsWith('review-')) pending.add(request.id);
          return;
        }
        const reply = (profile: string, engine: typeof current) =>
          socket.send(JSON.stringify({ type: 'banora.review-engine/v1', engine, profile }));
        if (++requests === 1) {
          sendLate = () => {
            if (socket.readyState === 1) reply('Previous', previous);
          };
          return;
        }
        sendLate?.();
        reply('Current', current);
      },
    },
  });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const connection = new StudioKataGoConnection();
  const controller = new RecordController({ sgf: '(;SZ[9];B[aa])' });
  const review = new AnalysisReview(controller, { profile: 'japanese-territory' });
  try {
    Object.defineProperty(globalThis, 'location', { configurable: true, value: server.url });
    const provider = await connection.connect();
    const running = review.run(provider, previous);
    await expect(connection.identify()).rejects.toThrow('Local KataGo identity unavailable');
    expect(connection.failure).toBe('timeout');
    expect(connection.state).toBe('unavailable');
    expect(pending.size).toBe(2);
    await running;
    expect(review.rows.map((row) => row.status)).toEqual(['error', 'error']);
    expect(review.plan().positions).toEqual([0, 1]);
    expect(await connection.identify()).toEqual(current);
    expect(connections).toBe(2);
    expect(await connection.connect()).not.toBe(provider);
    expect(connection.profile).toBe('Current');
    expect(requests).toBe(2);
  } finally {
    connection.disconnect();
    controller.dispose();
    if (original) Object.defineProperty(globalThis, 'location', original);
    else Reflect.deleteProperty(globalThis, 'location');
    await server.stop(true);
  }
}, 15000);

test('a cancelled Studio probe never starts identity work on a shared connection', async () => {
  let requests = 0;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request, listener) {
      if (!listener.upgrade(request)) return new Response(null, { status: 400 });
    },
    websocket: {
      message(socket) {
        requests++;
        socket.send(
          JSON.stringify({ type: 'banora.review-engine/v1', engine: null, profile: 'Active' }),
        );
      },
    },
  });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const connection = new StudioKataGoConnection();
  const controller = new RecordController({ sgf: '(;SZ[9])' });
  const probe = (signal: AbortSignal) =>
    connection.probe(controller.getState(), { profile: 'japanese-territory' }, signal);
  try {
    Object.defineProperty(globalThis, 'location', { configurable: true, value: server.url });
    await probe(AbortSignal.abort());
    expect(connection.state).toBe('idle');
    const task = new AbortController();
    const pending = probe(task.signal);
    expect(connection.state).toBe('connecting');
    const shared = connection.connect();
    task.abort();
    await pending;
    const provider = await shared;
    expect(requests).toBe(0);
    expect(connection.profile).toBeUndefined();
    const next = new AbortController();
    const stale = connection.identify(next.signal);
    next.abort();
    await expect(stale).rejects.toBe(next.signal.reason);
    await connection.identify();
    expect(requests).toBe(1);
    expect(connection.profile).toBe('Active');
    expect(await connection.connect()).toBe(provider);
  } finally {
    connection.disconnect();
    controller.dispose();
    if (original) Object.defineProperty(globalThis, 'location', original);
    else Reflect.deleteProperty(globalThis, 'location');
    await server.stop(true);
  }
});
