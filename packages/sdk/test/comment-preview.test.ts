import { expect, test } from 'bun:test';
import { buildCommentBatch, CommentBatchError } from '../src/comment-batch.js';
import type { CommentChange } from '../src/comment-batch.js';
import { RecordController } from '../src/controller.js';
import { indexRecord } from '../src/record-runtime.js';
import { parseSgf, serializeSgf } from '../src/sgf.js';

const source =
  '(;SZ[9]C[a\\\nb]XX[keep];B[aa](;W[bb]C[left];B[cc])(;W[dd];B[ee]))(;SZ[13]C[other];B[ff])';

test('indexed single previews match full traversal for every root, branch, normalization and refusal', () => {
  const parsed = parseSgf(source);
  if (!parsed.ok) throw Error('Invalid fixture');
  const record = parsed.record,
    index = indexRecord(record);
  const unchanged = serializeSgf(record);
  const plans: readonly CommentChange[][] = [
    [],
    [{ nodeId: 'missing', text: 'new' }],
    ...[...index.nodes.values()].flatMap((node) => [
      [{ nodeId: node.id, text: 'new\r\n한국\t]\\', expectedText: node.properties.C?.[0] ?? '' }],
      [{ nodeId: node.id, text: '' }],
      [{ nodeId: node.id, text: node.properties.C?.[0] ?? '' }],
      [{ nodeId: node.id, text: 'new', expectedText: 'wrong expected text' }],
    ]),
  ];
  for (const changes of plans) {
    const run = (indexed: boolean) => {
      try {
        return buildCommentBatch(record, changes, indexed ? () => index : undefined);
      } catch (error) {
        if (!(error instanceof CommentBatchError)) throw error;
        return error.reason;
      }
    };
    const full = run(false),
      indexed = run(true);
    if (typeof full === 'string') expect(indexed).toBe(full);
    else {
      if (typeof indexed === 'string') throw Error(indexed);
      expect(indexed.source).toBe(record);
      expect(indexed.edits).toEqual(full.edits);
      expect(serializeSgf(indexed.record)).toBe(serializeSgf(full.record));
      expect(Object.isFrozen(indexed.record)).toBe(true);
      expect(Object.isFrozen(indexed.edits)).toBe(true);
      if (full.record === record) expect(indexed.record).toBe(record);
      else {
        const complete = indexRecord(full.record),
          current = indexRecord(indexed.record);
        for (const [id, original] of index.nodes)
          if (complete.nodes.get(id) === original) expect(current.nodes.get(id)).toBe(original);
      }
    }
    expect(serializeSgf(record)).toBe(unchanged);
  }
});

test('indexed controller previews preserve the 50000-node work limit and rejection precedence', () => {
  const controller = new RecordController({
    sgf: `(;SZ[5]C[base]${';B[]'.repeat(50_000)})`,
    limits: { maxNodes: 50_001 },
  });
  try {
    const before = controller.getState();
    for (const changes of [
      [],
      [{ nodeId: before.node.id, text: 'new' }],
      [{ nodeId: 'missing', text: 'new' }],
    ]) {
      expect(controller.previewComments(changes)).toMatchObject({ ok: false, reason: 'limit' });
      expect(controller.getState()).toBe(before);
    }
    expect(
      controller.previewComments([{ nodeId: before.node.id, text: 'new', expectedText: 'stale' }]),
    ).toMatchObject({ ok: false, reason: 'stale-preview' });
    expect(controller.getState()).toBe(before);
    expect(before.canUndo).toBe(false);
    expect(before.dirty).toBe(false);
  } finally {
    controller.dispose();
  }
});

test('direct and batch edits normalize new text but require exact stored text for approval', () => {
  const controller = new RecordController({ sgf: '(;SZ[9];B[aa]C[remove])' });
  try {
    const text = 'a\r\nb\n\rc\rd\te\vf\fg';
    const stored = 'a\nb\nc\nd e f g';
    const { node } = controller.getState();
    const child = node.children[0]!;
    expect(controller.setComment(text).ok).toBe(true);
    expect(controller.getState().node.properties.C).toEqual([stored]);
    const before = controller.getState();
    const remove = { nodeId: child.id, text: '', expectedText: 'remove' };
    const stale = { nodeId: node.id, text, expectedText: text };
    for (const changes of [[stale], [remove, stale]]) {
      expect(controller.previewComments(changes)).toEqual({ ok: false, reason: 'stale-preview' });
      expect(controller.getState()).toBe(before);
    }
    const result = controller.previewComments([remove, { ...stale, expectedText: stored }]);
    if (!result.ok) throw Error(result.reason);
    expect(result.preview.edits).toEqual([{ nodeId: child.id, before: 'remove', after: '' }]);
    expect(controller.applyComments(result.preview).ok).toBe(true);
    expect(controller.getState().node.properties.C).toEqual([stored]);
    expect(controller.getState().node.children[0]!.properties.C).toBeUndefined();
    expect(controller.undo().ok).toBe(true);
    expect(controller.getState().record).toBe(before.record);
  } finally {
    controller.dispose();
  }
});

test.each(['remove', 'edit', 'undo', 'navigate'] as const)(
  'comment preview uses the exact source index after a reentrant %s',
  (action) => {
    const controller = new RecordController({ sgf: '(;SZ[9]C[old];B[bb])' });
    try {
      const root = controller.getState().node;
      const nodeId = root.children[0]!.id;
      let armed = true;
      const result = controller.previewComments([
        {
          nodeId,
          get text() {
            if (armed) {
              armed = false;
              if (action === 'remove') controller.removeBranch(nodeId);
              else if (action === 'navigate') controller.goTo(nodeId);
              else {
                controller.setComment('transient');
                if (action === 'undo') controller.undo();
              }
            }
            return 'child';
          },
        },
      ]);
      if (action === 'remove' || action === 'edit') {
        expect(result).toEqual({ ok: false, reason: 'stale-preview' });
        expect(controller.getState().node.children.length).toBe(action === 'remove' ? 0 : 1);
        expect(controller.undo().ok).toBe(true);
        expect(controller.getState().node).toBe(root);
        return;
      }
      if (!result.ok) throw Error(result.reason);
      expect(result.preview.edits).toEqual([{ nodeId, before: '', after: 'child' }]);
      expect(controller.applyComments(result.preview).ok).toBe(true);
      expect(controller.getState().node.id).toBe(action === 'navigate' ? nodeId : root.id);
      expect(controller.getState().record.games[0]!.properties.C).toEqual(['old']);
      expect(controller.inspectNode(nodeId)?.node.properties.C).toEqual(['child']);
    } finally {
      controller.dispose();
    }
  },
);
