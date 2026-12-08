import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectKataGoFiles } from '../packages/cli/src/katago-host/identity.js';
import { checkKataGo, KataGoPreflightError } from '../packages/cli/src/katago-host/preflight.js';

test('the shared KataGo host binds all three assets and notices a changed configuration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'banora-engine-identity-'));
  const paths = {
    binary: join(root, 'binary'),
    model: join(root, 'model'),
    config: join(root, 'config'),
  };
  try {
    await Promise.all(Object.entries(paths).map(([name, path]) => writeFile(path, name)));
    const assets = await inspectKataGoFiles(paths);
    const hash = (value: string) => createHash('sha256').update(value).digest('hex');
    expect(assets.failure).toBeUndefined();
    expect(assets.identity()).toEqual({
      engine: 'KataGo',
      executableSha256: hash('binary'),
      modelSha256: hash('model'),
      configSha256: hash('config'),
    });
    await writeFile(paths.config, 'changed configuration');
    expect(assets.identity).toThrow('Engine files changed');
    const missing = await inspectKataGoFiles({ ...paths, model: root });
    expect(missing.identity).toThrow('Engine model unavailable');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('KataGo preflight bounds late replies, rejects raw engine errors, and cleans up on success', async () => {
  let active: AbortSignal | undefined;
  const hang = checkKataGo(
    (_query, signal) => {
      active = signal;
      return new Promise(() => {});
    },
    undefined,
    20,
  );
  await expect(hang).rejects.toThrow('KataGo preflight timed out.');
  expect(active?.aborted).toBe(true);
  await expect(checkKataGo(async () => 'malformed, private engine data')).rejects.toThrow(
    KataGoPreflightError,
  );
  await checkKataGo(async (query, signal) => {
    active = signal;
    const { id, maxVisits } = JSON.parse(query);
    expect(maxVisits).toBe(4);
    return JSON.stringify({
      id,
      turnNumber: 0,
      rootInfo: { currentPlayer: 'B', winrate: 0.5, scoreLead: 0 },
    });
  });
  expect(active?.aborted).toBe(true);
});
