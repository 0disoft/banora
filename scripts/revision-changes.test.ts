import { expect, test } from 'bun:test';
import { DocumentSession } from '@0disoft/banora/automation';
import { describeChange, differenceWindow } from '../examples/studio/revision-changes.js';

test('revision rows preserve both paths, property values and ordered children across games', () => {
  const doc = DocumentSession.fromSgf('(;SZ[9])(;SZ[9](;B[aa]C[old])(;B[bb]))');
  const a = doc.getSnapshot();
  const root = a.reference({ gameIndex: 1, path: [] })!;
  const [left, right] = a.getChildren(root);
  doc.transact({
    transactionId: 'reorder',
    baseRevision: a.revisionId,
    operations: [
      { op: 'select', target: right! },
      { op: 'reorder', index: 0 },
      { op: 'comment', text: 'new' },
    ],
  });
  const b = doc.getSnapshot();
  expect(describeChange(a, b, root).children).toEqual({
    before: [left!.nodeId, right!.nodeId],
    after: [right!.nodeId, left!.nodeId],
  });
  expect(describeChange(a, b, right!)).toMatchObject({
    kind: 'Δ',
    from: { gameIndex: 1, path: [1] },
    to: { gameIndex: 1, path: [0] },
    properties: [{ key: 'C', before: undefined, after: ['new'] }],
  });
  doc.transact({
    transactionId: 'delete',
    baseRevision: b.revisionId,
    operations: [{ op: 'remove' }],
  });
  const c = doc.getSnapshot();
  expect(describeChange(b, c, right!)).toMatchObject({ kind: '−', to: null });
  expect(describeChange(c, b, right!)).toMatchObject({ kind: '+', from: null });
  doc.transact({
    transactionId: 'select',
    baseRevision: c.revisionId,
    operations: [{ op: 'select', target: a.selection }],
  });
  const diff = doc.compareRevisions(c.revisionId, doc.getSnapshot().revisionId);
  expect(diff).toMatchObject({
    added: [],
    removed: [],
    modified: [],
    before: root,
    after: a.selection,
  });
});

test('raw-only changes have no fabricated decoded fields', () => {
  const doc = DocumentSession.fromSgf('(;SZ[9]XX[x:y])');
  const a = doc.getSnapshot(),
    checkpoint = doc.exportLegacy();
  doc.transact({
    transactionId: 'escape',
    baseRevision: a.revisionId,
    operations: [
      {
        op: 'capture',
        checkpoint: { ...checkpoint, sgf: checkpoint.sgf.replace('x:y', 'x\\:y') },
        nodeIds: [a.selection.nodeId],
      },
    ],
  });
  const b = doc.getSnapshot();
  expect(doc.compareRevisions(a.revisionId, b.revisionId).modified).toEqual([a.selection]);
  expect(describeChange(a, b, a.selection)).toMatchObject({
    kind: 'Δ',
    properties: [],
    children: undefined,
  });
});

test('late edits and prefix deletions remain visible without splitting emoji at either edge', () => {
  const prefix = '해설'.repeat(100) + '🙂' + 'a'.repeat(38);
  const suffix = 'b'.repeat(78) + '🙂' + 'c'.repeat(90);
  const result = differenceWindow(prefix + '😀' + suffix, prefix + '😁' + suffix);
  expect(result.clipped).toBe(true);
  expect(result.before).toContain('😀');
  expect(result.after).toContain('😁');
  for (const text of [result.before, result.after])
    expect(new TextDecoder().decode(new TextEncoder().encode(text))).toBe(text);
  expect(differenceWindow(prefix, prefix + '끝').after).toEndWith('끝');
  expect(differenceWindow('a', 'b')).toEqual({ before: 'a', after: 'b', clipped: false });
});
