import { expect, test } from 'bun:test';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { readStudioArguments, saveStudioProfile } from '../examples/katago-cli/studio-profiles.js';

test('the local launcher keeps its positional arguments and validates named profile files', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'banora-katago-profile-'));
  const file = resolve(directory, 'profile-classroom.json');
  const defaults = { config: resolve('analysis.cfg'), directory };
  try {
    const legacy = await readStudioArguments(
      ['engine in a folder', 'model.bin.gz', '--config', 'other.cfg', '--port', '8240'],
      defaults,
    );
    expect(legacy.paths).toEqual({
      binary: resolve('engine in a folder'),
      model: resolve('model.bin.gz'),
      config: resolve('other.cfg'),
    });
    expect(legacy.port).toBe(8240);
    expect(legacy.check).toBe(false);
    const saved = await readStudioArguments(
      ['engine', 'model', '--save-profile', 'classroom', '--check'],
      defaults,
    );
    expect(saved.save).toBe('classroom');
    expect(saved.profile).toBe('classroom');
    expect(saved.check).toBe(true);
    await saveStudioProfile(directory, 'classroom', saved.paths);
    await saveStudioProfile(directory, 'classroom', legacy.paths);
    const reopened = await readStudioArguments(['--profile', 'classroom'], defaults);
    expect(reopened.paths).toEqual(legacy.paths);
    expect(reopened.port).toBe(8239);
    await expect(readStudioArguments(['--profile', '../classroom'], defaults)).rejects.toThrow(
      'Usage',
    );
    await expect(
      readStudioArguments(['--profile', 'classroom', '--config', 'override.cfg'], defaults),
    ).rejects.toThrow('Usage');
    await expect(
      readStudioArguments(['--profile', 'classroom', '--port', '1', '--port', '2'], defaults),
    ).rejects.toThrow('Usage');
    await writeFile(
      file,
      JSON.stringify({
        schemaVersion: 'banora.local-katago-profile/v1',
        binary: '../relative',
        model: legacy.paths.model,
        config: legacy.paths.config,
      }),
    );
    await expect(readStudioArguments(['--profile', 'classroom'], defaults)).rejects.toThrow(
      'profile is missing, unreadable, or invalid',
    );
    await expect(readStudioArguments(['--profile', 'absent'], defaults)).rejects.toThrow(
      'profile is missing, unreadable, or invalid',
    );
  } finally {
    await rm(file, { force: true });
    await rmdir(directory);
  }
});
