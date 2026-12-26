import { expect, test } from 'bun:test';
import { DocumentSession } from '@0disoft/banora/automation';
import {
  branchPath,
  commentPair,
  describeChange,
  differenceWindow,
  comparisonPages,
} from '../examples/studio/revision-changes.js';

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

test('literal quotes and empty markers never mask a comment change', () => {
  for (const text of ['', ' ', '∅']) {
    const pair = commentPair(text, JSON.stringify(text));
    expect(pair.before).not.toBe(pair.after);
    expect(JSON.parse(pair.before)).toBe(text);
    expect(JSON.parse(pair.after)).toBe(JSON.stringify(text));
  }
  expect(commentPair(undefined, '∅')).toEqual({ before: '∅', after: '"∅"' });
  expect(commentPair('a', 'b')).toEqual({ before: 'a', after: 'b' });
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

test('comparison page windows cross group boundaries without reading other rows', () => {
  let reads = 0;
  function group(prefix: string, size: number) {
    return new Proxy(
      Array.from({ length: size }, (_, i) => ({
        documentId: 'doc',
        gameId: 'game',
        nodeId: prefix + i,
      })),
      {
        get(target, key, receiver) {
          if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
          return Reflect.get(target, key, receiver);
        },
      },
    );
  }
  const selection = { documentId: 'doc', gameId: 'game', nodeId: 'root' };
  const diff = {
    from: 'a',
    to: 'b',
    before: selection,
    after: selection,
    added: group('+', 12),
    removed: group('-', 7),
    modified: group('m', 4),
  };
  const history = comparisonPages(diff, 'history'),
    merge = comparisonPages(diff, 'merge');
  expect(reads).toBe(0);
  expect(history.read(1).map((r) => r.nodeId)).toEqual([
    '+10',
    '+11',
    '-0',
    '-1',
    '-2',
    '-3',
    '-4',
    '-5',
    '-6',
    'm0',
  ]);
  expect(reads).toBe(10);
  expect(merge.read(0).map((r) => r.nodeId)).toEqual([
    '-0',
    '-1',
    '-2',
    '-3',
    '-4',
    '-5',
    '-6',
    'm0',
  ]);
  expect(reads).toBe(18);
  expect(merge.read(2).map((r) => r.nodeId)).toEqual(['+5', '+6', '+7', '+8', '+9', '+10', '+11']);
  expect(reads).toBe(25);
});

test('long paths show every fork between repeated runs without abbreviating short paths', () => {
  expect(branchPath([])).toBe('');
  expect(branchPath([0, 0, 0, 0, 0, 1])).toBe('1.1.1.1.1.2');
  expect(branchPath([...Array(18).fill(0), 2, ...Array(10).fill(0)])).toBe('1×18.3.1×10');
});
