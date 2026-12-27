import type { RulePolicy } from '@0disoft/banora/core';
import { teachingPuzzle, teachingPuzzles } from '../examples/studio/training-puzzle.js';
import { remaining } from '../examples/studio/training-teaching.js';
import { PuzzleSession, recordPracticeAttempt } from '@0disoft/banora/puzzle';
import { matchApproval } from '../examples/studio/training-approval.js';
import { RecordController } from '@0disoft/banora/controller';
import { expect, spyOn, test } from 'bun:test';
import { decodeTraining, encodeTraining } from '../examples/studio/training-file.js';
import { sourceDigest } from '../examples/studio/training-database.js';
import { projected } from '../examples/studio/training-store.js';

const sgf = '(;SZ[9]C[복습];B[aa])(;SZ[9]C[other])';
const digest = await sourceDigest(sgf);
const bytes = new Blob([sgf]).size;
const move = { x: 1, y: 1 };
const candidate = {
  move,
  principalVariation: [move],
  rank: 0,
  scoreLoss: 0,
  visits: 1,
  winProbabilityBlack: 0.5,
  scoreLeadBlack: 1,
};
const item = {
  id: 'mistake-' + digest.slice(0, 48),
  filename: 'test.sgf',
  digest,
  sourceBytes: bytes,
  tag: 'test',
  locator: { gameIndex: 0, path: [] },
  played: { color: 'black', move: { x: 0, y: 0 } },
  moveNumber: 1,
  loss: 1,
  measured: false,
  engine: { engine: 'test', executableSha256: digest, modelSha256: digest, configSha256: digest },
  limits: { maxVisits: 1, maxPvLength: 1, includeOwnership: false },
  visits: 1,
  providerId: 'test',
  rules: { ko: 'simple', suicide: 'forbid', passStones: false } satisfies RulePolicy,
  approved: [candidate],
  recommendation: candidate,
  progress: { stage: 1, streak: 1, lastAttempt: 0, due: 259200000, independentAt: 0 },
  incorrect: true,
};
async function file(items: unknown[], source = sgf) {
  const json = JSON.stringify({ items, sources: [{ digest, bytes }] });
  return new Blob([
    'banora.personal-training/v1\n',
    new Blob([json]).size.toString(16).padStart(8, '0'),
    '\n',
    await sourceDigest(json),
    '\n',
    json,
    source,
  ]);
}
test('training transfer preserves approval, grading, progress and whole collection without local revision', async () => {
  const bundle = await decodeTraining(await file([item]));
  const encoded = await encodeTraining(bundle);
  const copy = await decodeTraining(encoded);
  expect(copy.items[0]?.revision).not.toBe(bundle.items[0]?.revision);
  expect(copy.items[0]?.tree.children?.map((c) => c.result)).toEqual(['correct', 'incorrect']);
  expect(copy.items[0]?.progress).toEqual(item.progress);
  expect(await copy.blobs.get(digest)?.text()).toBe(sgf);
  expect(await encoded.text()).toEqual(await (await file([item])).text());
});
test('v1 training files retain streaks beyond the last review stage and reject inconsistent stages', async () => {
  let progress = recordPracticeAttempt(undefined, 'correct', 1);
  for (let at = 2; at <= 5; at++) progress = recordPracticeAttempt(progress, 'correct', at);
  expect(progress).toMatchObject({ streak: 5, stage: 4, due: 5 + 30 * 86400000 });
  const restored = await decodeTraining(await file([{ ...item, progress }]));
  expect(restored.items[0]?.progress).toEqual(progress);
  const invalid = { ...progress, stage: 5 };
  expect(() => recordPracticeAttempt(invalid, 'correct', 6)).toThrow('Invalid practice attempt');
  await expect(decodeTraining(await file([{ ...item, progress: invalid }]))).rejects.toThrow(
    'Invalid personal training file',
  );
});

test('training files count the candidate in addition to the SDK continuation limit', async () => {
  const line = Array.from({ length: 32 }, (_, i) => ({ x: 1 + (i % 7), y: 1 + Math.floor(i / 7) }));
  for (const maxPvLength of [0, 1, 16, 31]) {
    const limits = { ...item.limits, maxPvLength };
    const recommendation = { ...candidate, principalVariation: line.slice(0, maxPvLength + 1) };
    const approved = [
      { ...candidate, principalVariation: line.slice(0, Math.min(31, maxPvLength + 1)) },
    ];
    const entry = { ...item, limits, approved, recommendation };
    const bundle = await decodeTraining(await file([entry]));
    const restored = await decodeTraining(await encodeTraining(bundle));
    expect(restored.items[0]?.approved).toEqual(approved);
    expect(restored.items[0]?.recommendation).toEqual(recommendation);

    const tooLong = {
      ...candidate,
      principalVariation: line.slice(0, approved[0]!.principalVariation.length + 1),
    };
    await expect(decodeTraining(await file([{ ...entry, approved: [tooLong] }]))).rejects.toThrow();
    if (maxPvLength < 31)
      await expect(
        decodeTraining(await file([{ ...entry, recommendation: tooLong }])),
      ).rejects.toThrow();
  }
});
test('training restore enforces review provider IDs before returning any entries', async () => {
  for (const providerId of ['a', 'KataGo_9-' + 'x'.repeat(55)]) {
    const restored = await decodeTraining(await file([{ ...item, providerId }]));
    expect(restored.items[0]?.providerId).toBe(providerId);
  }
  const id = 'mistake-' + '0'.repeat(48);
  for (const providerId of ['', 'two words', 'a'.repeat(65), 'engine.1', 42]) {
    await expect(decodeTraining(await file([item, { ...item, id, providerId }]))).rejects.toThrow();
  }
});
test('training transfer rejects damaged data even with a recomputed metadata checksum', async () => {
  for (const entries of [
    [item, item],
    Array(129).fill(item),
    [{ ...item, locator: { gameIndex: 1, path: [] } }],
    [{ ...item, moveNumber: 3 }],
    [{ ...item, limits: { maxVisits: 1, maxPvLength: 1 } }],
    [{ ...item, limits: { ...item.limits, maxPvLength: 257 } }],
    [{ ...item, rules: { ...item.rules, ko: null } }],
    [{ ...item, progress: { ...item.progress, stage: 4 } }],
    [{ ...item, progress: { ...item.progress, lastAttempt: -1 } }],
    [{ ...item, approved: [{ ...candidate, principalVariation: [move, move] }] }],
    [{ ...item, sourceBytes: bytes - 1 }],
  ]) {
    await expect(decodeTraining(await file(entries))).rejects.toThrow();
  }
  const invalidUtf8 = new Uint8Array(await (await file([item])).arrayBuffer());
  invalidUtf8[invalidUtf8.length - 1] = 0xff;
  await expect(decodeTraining(new Blob([invalidUtf8]))).rejects.toThrow();
  await expect(decodeTraining(await file([item], sgf.replace('other', 'alter')))).rejects.toThrow();
  await expect(
    decodeTraining(new Blob(['banora.personal-training/v1\n00800001\n', '0'.repeat(64), '\n{}'])),
  ).rejects.toThrow();
  await expect(decodeTraining(new Blob(['{}']))).rejects.toThrow();
});
test('projected usage accounts for kept conflicts and releases replaced originals only at last reference', async () => {
  const bundle = await decodeTraining(await file([item]));
  const local = { ...bundle.items[0]!, digest: 'a'.repeat(64), sourceBytes: 32 * 1024 * 1024 };
  const preview = { local: [local], conflicts: [local], identical: 0, added: 0 };
  expect(projected(preview, bundle, new Map()).writes).toHaveLength(0);
  const replace = new Map([[item.id, 'replace' as const]]);
  expect(projected(preview, bundle, replace).usage.bytes).toBe(bytes);
  preview.local.push({ ...local, id: 'other' });
  expect(projected(preview, bundle, replace).full).toBe(true);
});

test('training reader rejects oversized input before reading and bounds metadata reads to the header', async () => {
  class Oversized extends Blob {
    override get size() {
      return 40 * 1024 * 1024 + 103;
    }
    override slice(): Blob {
      throw Error('unexpected read');
    }
  }
  await expect(decodeTraining(new Oversized())).rejects.toThrow('Invalid personal training file');
  class HugeMetadata extends Blob {
    override get size() {
      return 9 * 1024 * 1024;
    }
    override slice(start?: number, end?: number) {
      if (start !== 0 || end !== 102) throw Error('unexpected read');
      return new Blob(['banora.personal-training/v1\n00800001\n', '0'.repeat(64), '\n']);
    }
  }
  await expect(decodeTraining(new HugeMetadata())).rejects.toThrow(
    'Invalid personal training file',
  );
});
test('training replay reuses a source only under matching rules and releases it on failure', async () => {
  const entries = Array.from({ length: 8 }, (_, i) => ({
    ...item,
    id: 'mistake-' + i.toString(16).padStart(48, '0'),
    rules: { ...item.rules, passStones: i % 2 === 1 },
  }));
  const dispose = spyOn(RecordController.prototype, 'dispose');
  try {
    const restored = await decodeTraining(await file(entries));
    expect(restored.items.map((entry) => entry.rules)).toEqual(entries.map((entry) => entry.rules));
    // One evidence controller and one batch compiler per distinct rule set.
    expect(dispose).toHaveBeenCalledTimes(4);
    expect(restored.items.map((entry) => entry.id)).toEqual(entries.map((entry) => entry.id));
    dispose.mockClear();
    await expect(
      decodeTraining(await file([entries[0], { ...entries[2], approved: [candidate, candidate] }])),
    ).rejects.toThrow();
    expect(dispose).toHaveBeenCalledTimes(2);
    dispose.mockClear();
    await expect(
      decodeTraining(await file([entries[0], { ...entries[1], moveNumber: 3 }])),
    ).rejects.toThrow();
    expect(dispose).toHaveBeenCalledTimes(3);
  } finally {
    dispose.mockRestore();
  }
});
test('training transfer retains one SGF across 128 entries and refuses an additional local entry', async () => {
  const data = Array.from({ length: 128 }, (_, i) => ({
    ...item,
    id: 'mistake-' + i.toString(16).padStart(48, '0'),
  }));
  const dispose = spyOn(RecordController.prototype, 'dispose');
  let bundle: Awaited<ReturnType<typeof decodeTraining>>;
  try {
    const original = await file(data);
    bundle = await decodeTraining(original);
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(await (await encodeTraining(bundle)).text()).toBe(await original.text());
    expect(dispose).toHaveBeenCalledTimes(4);
    dispose.mockClear();
    await expect(
      decodeTraining(
        await file([...data.slice(0, -1), { ...data[127], approved: [candidate, candidate] }]),
      ),
    ).rejects.toThrow();
    expect(dispose).toHaveBeenCalledTimes(2);
  } finally {
    dispose.mockRestore();
  }
  expect(bundle.items.length).toBe(128);
  expect(bundle.blobs.size).toBe(1);
  const empty = { local: [], conflicts: [], identical: 0, added: 128 };
  const full = projected(empty, bundle, new Map());
  expect(full.full).toBe(false);
  expect(full.usage.bytes).toBe(bytes);
  expect(full.usage.references[digest]).toBe(128);
  expect(
    projected({ ...empty, local: [{ ...bundle.items[0]!, id: 'other' }] }, bundle, new Map()).full,
  ).toBe(true);
});

test('independent SGFs with equal locators and rules never share replay state', async () => {
  const bundle = await decodeTraining(await file([item]));
  const another = '(;SZ[9];B[cc])';
  const key = await sourceDigest(another);
  const blob = new Blob([another]);
  const saved = bundle.items[0]!;
  const second = {
    ...saved,
    id: 'mistake-' + key.slice(0, 48),
    digest: key,
    sourceBytes: blob.size,
    played: { ...saved.played, move: { x: 2, y: 2 } },
  };
  bundle.blobs.set(key, blob);
  bundle.items.push(second);
  const restored = await decodeTraining(await encodeTraining(bundle));
  expect(restored.items.map((i) => i.played.move)).toEqual([item.played.move, second.played.move]);
  expect(restored.items[1]?.tree.children?.at(-1)?.move).toEqual(second.played.move);
  await expect(
    encodeTraining({ ...bundle, items: [saved, { ...second, played: saved.played }] }),
  ).rejects.toThrow();
});

test('approval editor uses only matching analysis and the saved PV prefix', async () => {
  const saved = (await decodeTraining(await file([item]))).items[0]!;
  const data = { ...saved, origin: 'file' as const, candidates: [saved.recommendation] };
  expect(matchApproval(saved, data, digest)?.get(0)).toBe(1);
  expect(matchApproval(saved, data, 'other')).toBeUndefined();
  expect(matchApproval(saved, { ...data, measured: true }, digest)).toBeUndefined();
  expect(
    matchApproval(
      saved,
      { ...data, engine: { ...saved.engine, modelSha256: '0'.repeat(64) } },
      digest,
    ),
  ).toBeUndefined();
  expect(
    matchApproval(saved, { ...data, limits: { ...saved.limits, maxVisits: 12 } }, digest),
  ).toBeUndefined();
  const missing = {
    ...saved,
    approved: [{ ...saved.recommendation, move: null, principalVariation: [null] }],
  };
  expect(matchApproval(missing, data, digest)).toBeUndefined();
  const empty = { ...saved.recommendation, principalVariation: [] };
  expect(
    matchApproval(
      { ...saved, recommendation: empty },
      { ...data, candidates: [empty] },
      digest,
    )?.get(0),
  ).toBe(1);
  const longer = { ...saved.recommendation, principalVariation: [move, null] };
  expect(
    matchApproval(
      { ...saved, recommendation: longer },
      { ...data, candidates: [longer] },
      digest,
    )?.get(0),
  ).toBe(1);
});

test('teaching export contains only the playable position and approved grading', async () => {
  const saved = (await decodeTraining(await file([item]))).items[0]!;
  const exported = teachingPuzzle(saved, sgf);
  if (!exported) throw Error('Unexpected exclusion');
  expect(Object.keys(exported).sort()).toEqual([
    'initial',
    'rules',
    'schemaVersion',
    'sgf',
    'tree',
  ]);
  expect(exported.sgf).toBe('(;SZ[9]PL[B])');
  expect(JSON.stringify(exported)).not.toMatch(/복습|other|test|mistake-|digest|visits|progress/);
  for (const [x, status] of [
    [0, 'incorrect'],
    [1, 'correct'],
    [2, 'active'],
  ] as const) {
    const session = new PuzzleSession({
      ...exported,
      id: 'public',
      title: 'Lesson',
      prompt: 'Question',
    });
    try {
      expect(session.play({ x, y: x }).ok).toBe(true);
      expect(session.getState().status).toBe(status);
    } finally {
      session.dispose();
    }
  }
});
test('teaching export preserves a last move and refuses missing superko history or a changed answer', async () => {
  const saved = (await decodeTraining(await file([item]))).items[0]!;
  const source = '(;SZ[9]PB[Private];B[cc]C[Secret];W[dd](;B[aa])(;B[ee]))(;SZ[9])';
  const entry = { ...saved, locator: { gameIndex: 0, path: [0, 0] } };
  const exported = teachingPuzzle(entry, source);
  expect(exported?.sgf).toBe('(;SZ[9]PL[W]AB[cc];W[dd])');
  expect(exported?.initial).toEqual({ gameIndex: 0, path: [0] });
  expect(
    teachingPuzzle({ ...entry, rules: { ...entry.rules, ko: 'positional-superko' } }, source),
  ).toBeUndefined();
  expect(
    teachingPuzzle({ ...entry, approved: [{ ...candidate, principalVariation: [null] }] }, source),
  ).toBeUndefined();
});
test('teaching limits count existing IDs, UTF-8 bytes and the whole selected batch', () => {
  const entries = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, text: 'x' }));
  expect(remaining(entries)).toMatchObject({ count: 0, full: false });
  expect(remaining([...entries, { id: 'p8', text: 'x' }]).full).toBe(true);
  expect(remaining([entries[0]!, { id: 'P0', text: 'x' }]).duplicate).toBe(true);
  const text = '가'.repeat(349525);
  expect(remaining([{ id: 'p', text }, entries[0]!])).toMatchObject({ bytes: 0, full: false });
  expect(remaining([{ id: 'p', text }, ...entries.slice(0, 2)])).toMatchObject({
    bytes: -1,
    full: true,
  });
});

test('teaching checks one blob per source and one replay per policy while preserving order', async () => {
  const saved = (await decodeTraining(await file([item]))).items[0]!;
  const entries = Array.from({ length: 8 }, (_, i) => ({ ...saved, id: 'private-' + i }));
  const blob = new Blob([sgf]);
  const read = spyOn(blob, 'text');
  const dispose = spyOn(RecordController.prototype, 'dispose');
  try {
    const one = await teachingPuzzles({ items: entries, blobs: new Map([[digest, blob]]) });
    expect(read).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1 + 8 * 2);
    expect(one.every((r) => r.kind === 'ready')).toBe(true);
    expect(JSON.stringify(one)).not.toMatch(/private-|digest|test|visits|progress|복습/);
    const source = sgf.replace('복습', '새글');
    const second = new Blob([source]);
    const other = await sourceDigest(source);
    const results = await teachingPuzzles({
      items: entries.map((entry, i) => (i % 2 ? { ...entry, digest: other } : entry)),
      blobs: new Map([
        [digest, blob],
        [other, second],
      ]),
    });
    expect(results).toEqual(one);
    expect(read).toHaveBeenCalledTimes(2);
    expect(dispose).toHaveBeenCalledTimes(1 + 8 * 2 + 2 + 8 * 2);
  } finally {
    read.mockRestore();
    dispose.mockRestore();
  }
});
test('teaching separates missing records, stale revisions, changed grading and lost history', async () => {
  const saved = (await decodeTraining(await file([item]))).items[0]!;
  const source = '(;SZ[9];B[cc];W[dd];B[aa])';
  const key = await sourceDigest(source);
  const result = await teachingPuzzles({
    items: [
      saved,
      undefined,
      { ...saved, digest: 'absent' },
      { ...saved, approved: [{ ...candidate, principalVariation: [null] }] },
      {
        ...saved,
        locator: { gameIndex: 0, path: [0, 0] },
        rules: { ...saved.rules, ko: 'positional-superko' },
        digest: key,
        sourceBytes: source.length,
      },
    ],
    blobs: new Map([
      [digest, new Blob([sgf])],
      [key, new Blob([source])],
    ]),
  });
  expect(result.map((r) => r.kind)).toEqual(['ready', 'changed', 'source', 'changed', 'history']);
});

test('teaching distinguishes a failed read from a digest mismatch', async () => {
  const saved = (await decodeTraining(await file([item]))).items[0]!;
  const source = new Blob([sgf.replace('other', 'alter')]);
  const bundle = { items: [saved], blobs: new Map([[digest, source]]) };
  expect(await teachingPuzzles(bundle)).toEqual([{ kind: 'source' }]);
  const read = spyOn(source, 'text').mockRejectedValue(
    new DOMException('Interrupted', 'NotReadableError'),
  );
  try {
    expect(await teachingPuzzles(bundle)).toEqual([{ kind: 'failed' }]);
  } finally {
    read.mockRestore();
  }
});
