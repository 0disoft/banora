import { createSgfNode } from './sgf.js';
import { replaceRecordChildren } from './record-runtime.js';
import type { RecordIndex } from './record-runtime.js';
import type { SgfNode, SgfRecord } from './sgf.js';

export interface CommentChange {
  readonly nodeId: string;
  readonly text: string;
  readonly expectedText?: string;
}
export interface CommentBatchEdit {
  readonly nodeId: string;
  readonly before: string;
  readonly after: string;
}
export interface CommentBatchPreview {
  readonly source: SgfRecord;
  readonly record: SgfRecord;
  readonly edits: readonly CommentBatchEdit[];
}
export class CommentBatchError extends Error {
  constructor(readonly reason: 'invalid-edit' | 'node-not-found' | 'stale-preview' | 'limit') {
    super('Comment batch rejected');
    this.name = 'CommentBatchError';
  }
}
export function normalizeComment(text: string): string {
  return text.replace(/\r\n|\n\r|\r/g, '\n').replace(/[\t\v\f]/g, ' ');
}

function commentEdit(node: SgfNode, change: CommentChange): CommentBatchEdit | undefined {
  const before = node.properties.C?.[0] ?? '';
  if (change.expectedText !== undefined && before !== change.expectedText)
    throw new CommentBatchError('stale-preview');
  if (change.text === before) return undefined;
  return Object.freeze({ nodeId: node.id, before, after: change.text });
}

export function replaceComment(node: SgfNode, text: string, children = node.children): SgfNode {
  const properties = { ...node.properties };
  if (text) properties.C = [text];
  else delete properties.C;
  return createSgfNode(node.id, properties, children, node.rawProperties);
}

/** Internal candidate builder; the controller alone validates limits and issues previews. */
export function buildCommentBatch(
  record: SgfRecord,
  changes: readonly CommentChange[],
  getIndex?: () => RecordIndex,
): CommentBatchPreview {
  if (!Array.isArray(changes)) throw new CommentBatchError('invalid-edit');
  if (changes.length > 256) throw new CommentBatchError('limit');
  const requested = new Map<string, CommentChange>();
  let length = 0;
  for (const change of Array.from(changes)) {
    if (
      !change ||
      typeof change !== 'object' ||
      Array.isArray(change) ||
      Object.keys(change).some((key) => !['nodeId', 'text', 'expectedText'].includes(key)) ||
      typeof change.nodeId !== 'string' ||
      change.nodeId.length < 1 ||
      change.nodeId.length > 128 ||
      typeof change.text !== 'string' ||
      (change.expectedText !== undefined && typeof change.expectedText !== 'string') ||
      requested.has(change.nodeId)
    )
      throw new CommentBatchError('invalid-edit');
    const text = normalizeComment(change.text);
    length += change.text.length + (change.expectedText?.length ?? 0);
    if (text.length > 65_536 || (change.expectedText?.length ?? 0) > 65_536 || length > 1_048_576)
      throw new CommentBatchError('limit');
    requested.set(change.nodeId, { ...change, text });
  }
  // Reading host inputs can edit the record and even undo back to a rebuilt index.
  const index = getIndex?.();
  // Preserve the full
  // traversal/work guard for oversized records and multi-target batches.
  if (index && index.nodes.size <= 50_000 && requested.size <= 1) {
    const change = requested.values().next().value;
    const edits: CommentBatchEdit[] = [];
    let candidate = record;
    if (change) {
      const node = index.nodes.get(change.nodeId);
      if (!node) throw new CommentBatchError('node-not-found');
      const edit = commentEdit(node, change);
      if (edit) {
        edits.push(edit);
        let updated = replaceComment(node, edit.after);
        let parentId = index.parents.get(node.id);
        while (parentId != null) {
          const parent = index.nodes.get(parentId)!;
          const childId = updated.id;
          updated = replaceRecordChildren(
            parent,
            parent.children.map((child) => (child.id === childId ? updated : child)),
          );
          parentId = index.parents.get(parentId);
        }
        candidate = Object.freeze({
          games: Object.freeze(
            record.games.map((root) => (root.id === updated.id ? updated : root)),
          ),
        });
      }
    }
    return Object.freeze({ source: record, record: candidate, edits: Object.freeze(edits) });
  }
  const edits: CommentBatchEdit[] = [];
  const resolved = new Map<string, CommentBatchEdit | undefined>();
  const replacements = new Map<SgfNode, SgfNode>();
  const pending: { node: SgfNode; visited: boolean }[] = record.games
    .map((node) => ({ node, visited: false }))
    .reverse();
  let count = 0;
  while (pending.length) {
    const { node, visited } = pending.pop()!;
    if (!visited) {
      if (++count > 50_000) throw new CommentBatchError('limit');
      const change = requested.get(node.id);
      if (change) {
        const edit = commentEdit(node, change);
        resolved.set(node.id, edit);
        if (edit) edits.push(edit);
      }
      pending.push({ node, visited: true });
      for (let index = node.children.length - 1; index >= 0; index--)
        pending.push({ node: node.children[index]!, visited: false });
      continue;
    }
    const edit = resolved.get(node.id);
    const changedChild = node.children.some((child) => replacements.has(child));
    if (!edit && !changedChild) continue;
    const children = node.children.map((child) => replacements.get(child) ?? child);
    if (!edit) {
      replacements.set(node, replaceRecordChildren(node, children));
      continue;
    }
    replacements.set(node, replaceComment(node, edit.after, children));
  }
  if (resolved.size !== requested.size) throw new CommentBatchError('node-not-found');
  const candidate = edits.length
    ? Object.freeze({
        games: Object.freeze(record.games.map((root) => replacements.get(root) ?? root)),
      })
    : record;
  return Object.freeze({ source: record, record: candidate, edits: Object.freeze(edits) });
}
