import { expect, spyOn, test } from 'bun:test';
import { DeltaBaseError, DocumentSession } from '../src/document.js';
import { documentForks } from '../src/record-import.js';

function comment(session: DocumentSession, id: string, text: string) {
  return session.transact({
    baseRevision: session.getSnapshot().revisionId,
    transactionId: id,
    operations: [{ op: 'comment', text }],
  }).revisionId;
}
async function pair() {
  const left = DocumentSession.fromSgf('(;SZ[9]XX[original])');
  const base = left.getSnapshot().revisionId;
  const right = DocumentSession.open(left.createCheckpoint());
  const a = comment(left, 'first', 'left text');
  const b = comment(right, 'second', 'right text');
  const review = await left.previewMerge(await right.createDelta(base));
  const joined = review.resolve({ [review.conflicts[0]!.key]: 'incoming' });
  const file = joined.createCheckpoint();
  const receiver = DocumentSession.open({
    ...file,
    revisionId: a,
    revisions: file.revisions.slice(0, -1),
  });
  const offer = await receiver.createBaseOffer([b, a]);
  return { left, right, joined, receiver, base, a, b, file, offer };
}

test('two verified tips send and replay only the join without sharing mutable session state', async () => {
  const { joined, receiver, base, file, offer, a, b } = await pair();
  expect(JSON.stringify(offer)).not.toContain('left text');
  const full = await joined.createDelta(base);
  const short = await joined.createDelta(base, { offer });
  expect(short.bases.map((row) => row.revisionId)).toEqual([base, b, a]);
  expect(short.entries).toEqual(full.entries.slice(-1));
  const before = receiver.createCheckpoint();
  const forks = spyOn(documentForks, 'get');
  try {
    const preview = await receiver.previewMerge(short);
    const one = preview.resolve(),
      two = preview.resolve();
    expect(forks).toHaveBeenCalledTimes(1);
    expect(one.createCheckpoint()).toEqual(file);
    expect(two.createCheckpoint()).toEqual(file);
    expect(one.undo()).toBe(true);
    comment(one, 'private', 'new');
    expect(two.createCheckpoint()).toEqual(file);
    expect(receiver.createCheckpoint()).toEqual(before);
    const retry = await two.previewMerge(short);
    expect(retry.mode).toBe('unchanged');
    const prior = two.getSnapshot().revisionId;
    expect(retry.resolve().undo()).toBe(true);
    expect(two.getSnapshot().revisionId).toBe(prior);
  } finally {
    forks.mockRestore();
  }
});

test('invalid or stale offers cannot hide history and missing receiver bases request full delivery', async () => {
  const { joined, receiver, base, offer, left, a, b } = await pair();
  const full = await joined.createDelta(base);
  for (const invalid of [
    { ...offer, documentId: 'wrong' },
    { ...offer, historyDigest: 'wrong' },
    { ...offer, bases: offer.bases.map((row) => ({ ...row, digest: '0'.repeat(64) })) },
    { ...offer, bases: [{ revisionId: 'unknown', digest: '0'.repeat(64) }] },
  ]) {
    expect(await joined.createDelta(base, { offer: invalid })).toEqual(full);
  }
  await expect(receiver.createBaseOffer([a, a])).rejects.toThrow();
  await expect(
    joined.createDelta(base, { offer: { ...offer, bases: [offer.bases[0], offer.bases[0]] } }),
  ).rejects.toThrow();
  const short = await joined.createDelta(base, { offer });
  const before = left.createCheckpoint();
  await expect(left.previewMerge(short)).rejects.toBeInstanceOf(DeltaBaseError);
  expect(left.createCheckpoint()).toEqual(before);
  expect((await left.previewMerge(full)).resolve().exportLegacy()).toEqual(joined.exportLegacy());
  const saved = receiver.createCheckpoint();
  const altered = DocumentSession.open({
    ...saved,
    revisions: saved.revisions.map((entry) =>
      entry.revisionId === b ? { ...entry, transactionId: 'different' } : entry,
    ),
  });
  const different = await altered.createBaseOffer([b, a]);
  expect(different.bases).toEqual(offer.bases);
  expect(different.historyDigest).not.toBe(offer.historyDigest);
  expect(await joined.createDelta(base, { offer: different })).toEqual(full);
});

test('compact and full delivery produce the same conflict, resolution and first-parent undo', async () => {
  const { receiver, joined, base, offer } = await pair();
  comment(receiver, 'third', 'later local edit');
  const before = receiver.createCheckpoint();
  const normal = await receiver.previewMerge(await joined.createDelta(base));
  const short = await receiver.previewMerge(await joined.createDelta(base, { offer }));
  expect(short.conflicts).toHaveLength(1);
  expect(short.conflicts).toEqual(normal.conflicts);
  expect(short.commonRevision).toBe(normal.commonRevision);
  const key = short.conflicts[0]!.key;
  expect(short.inspectConflict(key)).toEqual(normal.inspectConflict(key));
  for (const choice of ['incoming', 'local'] as const) {
    const choices = { [key]: choice };
    const result = short.resolve(choices);
    expect(result.exportLegacy()).toEqual(normal.resolve(choices).exportLegacy());
    const reopened = DocumentSession.open(result.createCheckpoint());
    expect(reopened.undo()).toBe(true);
    expect(reopened.exportLegacy()).toEqual(receiver.exportLegacy());
  }
  expect(receiver.createCheckpoint()).toEqual(before);
});

test('compact delivery retains the full journal budget and aborts an over-limit replay atomically', async () => {
  const { receiver, joined, base, offer } = await pair();
  for (let i = 0; i < 253; i++) comment(receiver, 'local' + i, String(i));
  comment(joined, 'additional', 'after the join');
  const before = receiver.createCheckpoint();
  const short = await joined.createDelta(base, { offer });
  expect(short.entries).toHaveLength(2);
  await expect(receiver.previewMerge(short)).rejects.toThrow('Document history limit');
  expect(receiver.createCheckpoint()).toEqual(before);
});
