import { expect, spyOn, test } from 'bun:test';
import { DocumentSession } from '../src/document.js';

test('nonadjacent comparison uses endpoint values and original node order even after reverts', async () => {
  const doc = DocumentSession.fromSgf(
    '(;SZ[9](;B[aa])(;B[bb]))(;SZ[9]' + ';B[];W[]'.repeat(60) + ')',
  );
  const base = doc.getSnapshot();
  const a = base.reference({ gameIndex: 0, path: [0] })!,
    b = base.reference({ gameIndex: 0, path: [1] })!;
  const other = base.reference({ gameIndex: 1, path: [] })!;
  const mid = doc.transact({
    baseRevision: base.revisionId,
    transactionId: 'first',
    operations: [
      { op: 'select', target: b },
      { op: 'comment', text: 'second' },
      { op: 'select', target: a },
      { op: 'comment', text: 'first' },
      { op: 'select', target: other },
      { op: 'comment', text: 'second game' },
      { op: 'select', target: base.selection },
      { op: 'comment', text: 'temporary' },
    ],
  });
  const end = doc.transact({
    baseRevision: mid.revisionId,
    transactionId: 'revert',
    operations: [{ op: 'comment', text: '' }],
  });
  const diff = await doc.compareRevisionsAsync(base.revisionId, end.revisionId);
  expect(diff.modified).toEqual([other, b, a]);
  expect(diff).toEqual(doc.compareRevisions(base.revisionId, end.revisionId));
  expect(Object.isFrozen(diff.modified)).toBe(true);
  expect(await doc.compareRevisionsAsync(end.revisionId, base.revisionId)).toMatchObject({
    modified: [other, b, a],
  });
  await expect(doc.compareRevisionsAsync(base.revisionId, 'unknown')).rejects.toThrow(
    'Unknown revision',
  );
});

test('sparse branch swaps keep only live additions and removals', async () => {
  const doc = DocumentSession.fromSgf(
    '(;SZ[9](;B[aa])(;B[bb]))(;SZ[9]' + ';B[];W[]'.repeat(50) + ')',
  );
  const base = doc.getSnapshot();
  const play = (transactionId: string) =>
    doc.transact({
      transactionId,
      baseRevision: base.revisionId,
      operations: [{ op: 'play', point: null }],
    });
  const left = play('l'),
    leftNode = doc.getSnapshot().selection;
  doc.undo();
  const right = play('r'),
    rightNode = doc.getSnapshot().selection;
  expect(await doc.compareRevisionsAsync(left.revisionId, right.revisionId)).toMatchObject({
    added: [rightNode],
    removed: [leftNode],
    modified: [base.selection],
  });
});

test('abort during a receipt scan rejects without changing history, and active head changes cannot redirect an in-flight comparison', async () => {
  const doc = DocumentSession.fromSgf('(;SZ[9]' + ';B[];W[]'.repeat(1500) + ')');
  const start = doc.getSnapshot();
  const cut = doc.transact({
    transactionId: 'cut',
    baseRevision: start.revisionId,
    operations: [
      { op: 'select', target: start.reference({ gameIndex: 0, path: [0] })! },
      { op: 'remove' },
    ],
  });
  const ids = [start.revisionId, cut.revisionId] as const;
  const before = doc.getSnapshot();
  const reason = new Error('superseded');
  const abort = new AbortController();
  await expect(
    doc.compareRevisionsAsync(...ids, { signal: AbortSignal.abort(reason) }),
  ).rejects.toBe(reason);
  const clock = spyOn(performance, 'now');
  let time = 0;
  clock.mockImplementation(() => (time += 8));
  try {
    const pending = doc.compareRevisionsAsync(...ids, { signal: abort.signal });
    abort.abort(reason);
    await expect(pending).rejects.toBe(reason);
    expect(doc.getSnapshot()).toBe(before);
    const next = doc.compareRevisionsAsync(...ids);
    doc.undo();
    expect(await next).toEqual(doc.compareRevisions(...ids));
    expect(doc.getSnapshot()).toBe(start);
  } finally {
    clock.mockRestore();
  }
});

test('mixed receipt keeps the game and stable names in both directions at equal size', async () => {
  const doc = DocumentSession.fromSgf('(;SZ[9])(;SZ[9];B[aa])');
  const base = doc.getSnapshot();
  const root = base.reference({ gameIndex: 1, path: [] })!;
  const removed = base.reference({ gameIndex: 1, path: [0] })!;
  doc.transact({
    transactionId: 'swap',
    baseRevision: base.revisionId,
    operations: [
      { op: 'select', target: removed },
      { op: 'remove' },
      { op: 'select', target: root },
      { op: 'play', point: null },
    ],
  });
  const next = doc.getSnapshot();
  const added = next.selection;
  expect(added.gameId).toBe(root.gameId);
  expect(added.nodeId).not.toBe(removed.nodeId);
  const forward = doc.compareRevisions(base.revisionId, next.revisionId);
  expect(forward).toMatchObject({ added: [added], removed: [removed], modified: [root] });
  expect(Object.isFrozen(forward.added[0])).toBe(true);
  expect(await doc.compareRevisionsAsync(next.revisionId, base.revisionId)).toMatchObject({
    added: [removed],
    removed: [added],
    modified: [root],
  });
});
