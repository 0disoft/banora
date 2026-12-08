import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
