import { afterEach, beforeEach, expect, test } from 'bun:test';
import { chmod, mkdtemp, open, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { saveOutput } from '../packages/cli/src/io.js';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'banora-output-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

test('an occupied temporary path is never deleted or published, including with force', async () => {
  const output = join(root, 'output.svg');
  const temporary = join(root, '.banora-collision.tmp');
  await writeFile(temporary, 'someone else');
  await writeFile(output, 'original output');
  for (const force of [false, true]) {
    let removals = 0;
    await expect(
      saveOutput(output, 'replacement', [], force, {
        createId: () => 'collision',
        unlink: async () => {
          removals++;
        },
      }),
    ).rejects.toMatchObject({ code: 'output' });
    expect(removals).toBe(0);
    expect(await readFile(temporary, 'utf8')).toBe('someone else');
    expect(await readFile(output, 'utf8')).toBe('original output');
  }
});

for (const phase of ['write', 'close'] as const)
  test(`a ${phase} failure closes and removes only its own partial temporary file`, async () => {
    const output = join(root, 'output.svg');
    await writeFile(output, 'original output');
    let closes = 0;
    await expect(
      saveOutput(output, 'replacement', [], true, {
        createId: () => 'partial',
        open: async (path, flags) => {
          const file = await open(path, flags);
          return {
            writeFile: async () => {
              await file.writeFile('partial content');
              if (phase === 'write') throw Error('private write failure');
            },
            close: async () => {
              closes++;
              await file.close();
              if (phase === 'close') throw Error('private close failure');
            },
          };
        },
      }),
    ).rejects.toMatchObject({ code: 'output' });
    expect(closes).toBe(1);
    expect(await readFile(output, 'utf8')).toBe('original output');
    expect(await readdir(root)).toEqual(['output.svg']);
  });

test('exclusive publication preserves an existing output and cleans its own completed temporary file', async () => {
  const output = join(root, 'output.svg');
  await writeFile(output, 'original output');
  await expect(saveOutput(output, 'replacement', [], false)).rejects.toMatchObject({
    code: 'output',
  });
  expect(await readFile(output, 'utf8')).toBe('original output');
  expect(await readdir(root)).toEqual(['output.svg']);
});

test('normal publication and force replacement return the exact path and leave no temporary files', async () => {
  const output = join(root, 'output.svg');
  expect(await saveOutput(output, 'first', [], false)).toBe(resolve(output));
  expect(await readFile(output, 'utf8')).toBe('first');
  expect(await saveOutput(output, 'second', [], true)).toBe(resolve(output));
  expect(await readFile(output, 'utf8')).toBe('second');
  expect(await readdir(root)).toEqual(['output.svg']);
});

test('input protection runs before any temporary file is created', async () => {
  const input = join(root, 'input.sgf');
  await writeFile(input, 'source content');
  let creations = 0;
  await expect(
    saveOutput(input, 'replacement', [input], true, {
      open: async () => {
        creations++;
        throw Error('must not open');
      },
    }),
  ).rejects.toMatchObject({ code: 'output' });
  expect(creations).toBe(0);
  expect(await readFile(input, 'utf8')).toBe('source content');
  expect(await readdir(root)).toEqual(['input.sgf']);
});

test('private reports restrict access before writing and retain it on publication and replacement', async () => {
  const output = join(root, 'results.json');
  for (const force of [false, true]) {
    let requested: number | undefined;
    const text = JSON.stringify({ revision: Number(force) });
    await saveOutput(output, text, [], force, {
      ownerOnly: true,
      open: async (path, flags, mode) => {
        requested = mode;
        return open(path, flags, mode);
      },
    });
    expect(requested).toBe(0o600);
    if (process.platform !== 'win32') expect((await stat(output)).mode & 0o077).toBe(0);
    expect(await readFile(output, 'utf8')).toBe(text);
    expect(await readdir(root)).toEqual(['results.json']);
  }
});

test('forced replacement never widens private output permissions before or after publication', async () => {
  const output = join(root, 'review.sgf');
  await writeFile(output, 'original');
  for (const mode of [0o600, 0o640, 0o400]) {
    if (process.platform !== 'win32') await chmod(output, mode);
    let temporaryMode = 0;
    await saveOutput(output, 'updated', [], true, {
      open: async (path, flags, requested) => {
        const file = await open(path, flags, requested);
        temporaryMode = (await file.stat()).mode & 0o777;
        return file;
      },
    });
    if (process.platform !== 'win32') {
      expect(temporaryMode).toBe(mode & ~process.umask());
      expect((await stat(output)).mode & 0o777).toBe(temporaryMode);
    }
    expect(await readFile(output, 'utf8')).toBe('updated');
  }
});

test('force still creates a missing output and private reports remain restricted', async () => {
  const output = join(root, 'report.json');
  await saveOutput(output, 'new', [], true);
  expect(await readFile(output, 'utf8')).toBe('new');
  if (process.platform !== 'win32') await chmod(output, 0o644);
  await saveOutput(output, 'private', [], true, { ownerOnly: true });
  if (process.platform !== 'win32')
    expect((await stat(output)).mode & 0o777).toBe(0o600 & ~process.umask());
  expect(await readFile(output, 'utf8')).toBe('private');
});
