import { RecordController } from './controller.js';
import type { CommandResult } from './controller.js';
import type { RecordCheckpoint } from './checkpoint.js';
import type { Point } from './core.js';
import { documentForks } from './record-import.js';
import { indexRecord } from './record-runtime.js';
import { recordNodeAt } from './sgf.js';
import type { RecordLocator, SgfNode } from './sgf.js';

export interface NodeReference {
  readonly documentId: string;
  readonly gameId: string;
  readonly nodeId: string;
}
export type DocumentOperation =
  | { readonly op: 'select'; readonly target: NodeReference }
  | { readonly op: 'comment'; readonly text: string }
  | { readonly op: 'play'; readonly point: Point | null }
  | { readonly op: 'reorder'; readonly index: number }
  | { readonly op: 'remove' }
  | {
      readonly op: 'capture';
      readonly checkpoint: RecordCheckpoint;
      readonly nodeIds: readonly (string | null)[];
    };
export interface DocumentTransaction {
  readonly baseRevision: string;
  readonly transactionId: string;
  readonly operations: readonly DocumentOperation[];
}
export interface DocumentReceipt {
  readonly revisionId: string;
  readonly transactionId: string;
  readonly parentRevisionIds: readonly string[];
  readonly changedNodeIds: readonly string[];
}
interface Entry extends DocumentTransaction {
  readonly revisionId: string;
}
export interface DocumentRevision {
  readonly revisionId: string;
  readonly parentRevisionId: string | null;
  readonly transactionId: string | null;
  readonly selection: NodeReference;
  readonly changedNodeCount: number;
  readonly current: boolean;
}
export interface RevisionComparison {
  readonly from: string;
  readonly to: string;
  readonly before: NodeReference;
  readonly after: NodeReference;
  readonly added: readonly NodeReference[];
  readonly removed: readonly NodeReference[];
  readonly modified: readonly NodeReference[];
}
export interface DocumentCheckpoint {
  readonly schemaVersion: 'banora.checkpoint/v2';
  readonly documentId: string;
  readonly initialRevisionId: string;
  readonly origin: RecordCheckpoint;
  readonly revisions: readonly Entry[];
  readonly revisionId: string;
  readonly redo: readonly string[];
}
export interface DocumentSnapshot {
  readonly documentId: string;
  readonly revisionId: string;
  readonly selection: NodeReference;
  getNode(target: NodeReference): SgfNode['properties'] | null;
  getChildren(target: NodeReference): readonly NodeReference[];
  reference(locator: RecordLocator): NodeReference | null;
  locate(target: NodeReference): RecordLocator | null;
}
export const DOCUMENT_AUTOMATION_SCHEMA = Object.freeze({
  schemaVersion: 'banora.automation/v2',
  checkpoint: 'banora.checkpoint/v2',
  operations: Object.freeze(['select', 'comment', 'play', 'reorder', 'remove', 'capture']),
  maxOperations: 128,
  maxRevisions: 256,
  maxBytes: 64 * 1024 * 1024,
});
function check(ok: unknown, message = 'Invalid document'): asserts ok {
  if (!ok) throw new TypeError(message);
}
function id(value: unknown): asserts value is string {
  check(typeof value === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(value));
}
function exact(value: object, keys: string[]) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k)),
  );
}
function copy<T>(input: T, limit = DOCUMENT_AUTOMATION_SCHEMA.maxBytes): T {
  const text = JSON.stringify(input);
  check(
    text && text.length <= limit && new TextEncoder().encode(text).length <= limit,
    'Document size limit',
  );
  return JSON.parse(text);
}
function normalize(tx: DocumentTransaction): DocumentTransaction {
  exact(tx, ['transactionId', 'baseRevision', 'operations']);
  id(tx.transactionId);
  id(tx.baseRevision);
  check(
    Array.isArray(tx.operations) &&
      tx.operations.length > 0 &&
      tx.operations.length <= DOCUMENT_AUTOMATION_SCHEMA.maxOperations,
  );
  const operations = tx.operations.map((item: DocumentOperation): DocumentOperation => {
    const { op } = item;
    switch (op) {
      case 'select': {
        exact(item, ['op', 'target']);
        exact(item.target, ['documentId', 'gameId', 'nodeId']);
        const { documentId, gameId, nodeId } = item.target;
        id(documentId);
        id(gameId);
        id(nodeId);
        return { op, target: { documentId, gameId, nodeId } };
      }
      case 'comment':
        exact(item, ['op', 'text']);
        check(typeof item.text === 'string');
        return { op, text: item.text };
      case 'play': {
        exact(item, ['op', 'point']);
        if (item.point === null) return { op, point: null };
        exact(item.point, ['x', 'y']);
        const { x, y } = item.point;
        check(Number.isSafeInteger(x) && Number.isSafeInteger(y));
        return { op, point: { x, y } };
      }
      case 'reorder':
        exact(item, ['op', 'index']);
        check(Number.isSafeInteger(item.index));
        return { op, index: item.index };
      case 'capture':
        exact(item, ['op', 'checkpoint', 'nodeIds']);
        check(
          tx.operations.length === 1 && Array.isArray(item.nodeIds) && item.nodeIds.length <= 50000,
        );
        for (const key of item.nodeIds) if (key !== null) id(key);
        return { op, checkpoint: item.checkpoint, nodeIds: item.nodeIds };
      case 'remove':
        exact(item, ['op']);
        return { op };
      default:
        throw new TypeError('Unknown document operation');
    }
  });
  return { transactionId: tx.transactionId, baseRevision: tx.baseRevision, operations };
}
function accept(result: CommandResult) {
  if (!result.ok) throw new Error(result.reason);
}
function frame(
  controller: RecordController,
  documentId: string,
  revisionId: string,
  prior = new Map<string, string>(),
) {
  const { record, node } = controller.getState();
  const { nodes, games } = indexRecord(record);
  const names = new Map<string, string>(),
    locals = new Map<string, string>();
  for (const key of nodes.keys()) {
    const name = prior.get(key) ?? (key.startsWith('e') ? revisionId + '_' + key : key);
    names.set(key, name);
    locals.set(name, key);
  }
  function ref(key: string): NodeReference {
    return Object.freeze({
      documentId,
      gameId: names.get(record.games[games.get(key)!]!.id)!,
      nodeId: names.get(key)!,
    });
  }
  function resolve(target: NodeReference) {
    const key = locals.get(target.nodeId);
    return key && target.documentId === documentId && ref(key).gameId === target.gameId
      ? nodes.get(key)
      : undefined;
  }
  const snapshot: DocumentSnapshot = {
    documentId,
    revisionId,
    selection: ref(node.id),
    getNode: (target) => resolve(target)?.properties ?? null,
    getChildren: (target) =>
      Object.freeze((resolve(target)?.children ?? []).map((child) => ref(child.id))),
    reference: (locator) => {
      const found = recordNodeAt(record, locator);
      return found ? ref(found.id) : null;
    },
    locate: (target) => {
      const found = resolve(target);
      return found ? controller.locateNode(found.id) : null;
    },
  };
  return { controller, names, nodes, locals, resolve, ref, snapshot: Object.freeze(snapshot) };
}
type Frame = ReturnType<typeof frame>;
function changes(before: Frame, after: Frame) {
  const changed: string[] = [];
  for (const [key, node] of before.nodes) {
    const next = after.nodes.get(after.locals.get(before.names.get(key)!) ?? '');
    if (
      next !== node &&
      (!next ||
        JSON.stringify(node.properties) !== JSON.stringify(next.properties) ||
        node.children.length !== next.children.length ||
        node.children.some(
          (child, i) => before.names.get(child.id) !== after.names.get(next.children[i]!.id),
        ))
    )
      changed.push(before.names.get(key)!);
  }
  for (const key of after.nodes.keys())
    if (!before.locals.has(after.names.get(key)!)) changed.push(after.names.get(key)!);
  return Object.freeze(changed);
}

function preorder(source: RecordController) {
  const result: { node: SgfNode; game: number }[] = [];
  const pending = source
    .getState()
    .record.games.map((node, game) => ({ node, game }))
    .reverse();
  while (pending.length) {
    const item = pending.pop()!;
    result.push(item);
    for (let i = item.node.children.length - 1; i >= 0; i--)
      pending.push({ node: item.node.children[i]!, game: item.game });
  }
  return result;
}

export class DocumentSession {
  #current: Frame;
  #origin: RecordCheckpoint;
  #initial: string;
  #frames = new Map<string, Frame>();
  #entries: Entry[] = [];
  #parents = new Map<string, string>();
  #redo: string[] = [];
  #receipts = new Map<string, { signature: string; receipt: DocumentReceipt }>();
  #listeners = new Set<(snapshot: DocumentSnapshot) => void>();
  #work = 0;
  #bytes = 0;
  private constructor(origin: RecordCheckpoint, documentId: string, initial: string) {
    id(documentId);
    id(initial);
    const controller = new RecordController();
    accept(controller.loadCheckpoint(origin));
    this.#origin = controller.createCheckpoint();
    this.#initial = initial;
    this.#current = frame(controller, documentId, initial);
    this.#frames.set(initial, this.#current);
    this.#bytes = new TextEncoder().encode(JSON.stringify(this.#origin)).length + 1024;
    check(this.#bytes <= DOCUMENT_AUTOMATION_SCHEMA.maxBytes);
  }
  static migrate(input: unknown) {
    const controller = new RecordController();
    accept(controller.loadCheckpoint(input));
    return new DocumentSession(
      controller.createCheckpoint(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    );
  }
  static fromSgf(sgf: string) {
    return DocumentSession.migrate(new RecordController({ sgf }).createCheckpoint());
  }
  static open(input: unknown) {
    const data = copy(input) as DocumentCheckpoint;
    exact(data, [
      'schemaVersion',
      'documentId',
      'initialRevisionId',
      'origin',
      'revisions',
      'revisionId',
      'redo',
    ]);
    check(
      data.schemaVersion === 'banora.checkpoint/v2' &&
        Array.isArray(data.revisions) &&
        data.revisions.length <= DOCUMENT_AUTOMATION_SCHEMA.maxRevisions &&
        Array.isArray(data.redo) &&
        data.redo.length <= data.revisions.length,
    );
    const session = new DocumentSession(data.origin, data.documentId, data.initialRevisionId);
    for (const entry of data.revisions) {
      const { revisionId, ...tx } = entry;
      id(revisionId);
      check(revisionId.length <= 80);
      check(!session.#frames.has(revisionId) && !session.#receipts.has(tx.transactionId));
      session.#current = session.#lookup(tx.baseRevision);
      session.#commit(normalize(tx), revisionId);
    }
    session.#current = session.#lookup(data.revisionId);
    let parent = data.revisionId;
    for (const key of [...data.redo].reverse()) {
      check(session.#parents.get(key) === parent);
      parent = key;
    }
    session.#redo = data.redo;
    return session;
  }
  #lookup(key: string) {
    const value = this.#frames.get(key);
    check(value, 'Unknown revision');
    return value;
  }
  /** Bind an exact materialization. Local node IDs are scoped to this controller generation. */
  bindEditor(editor: RecordController) {
    const generation = editor.getState().recordGeneration;
    let baseRevision = this.getSnapshot().revisionId;
    let last = JSON.stringify(this.exportLegacy());
    check(last === JSON.stringify(editor.createCheckpoint()), 'Editor does not match document');
    const keys = new Map<string, string>();
    const sync = () => {
      const current = preorder(this.#current.controller);
      preorder(editor).forEach(({ node }, i) =>
        keys.set(node.id, this.#current.names.get(current[i]!.node.id)!),
      );
    };
    sync();
    return () => {
      check(
        editor.getState().recordGeneration === generation &&
          baseRevision === this.getSnapshot().revisionId,
        'Stale editor',
      );
      const checkpoint = editor.createCheckpoint(),
        text = JSON.stringify(checkpoint);
      if (text !== last) {
        const nodeIds = preorder(editor).map(({ node }) => {
          const key = keys.get(node.id);
          return key && this.#current.locals.has(key) ? key : null;
        });
        const receipt = this.transact({
          transactionId: crypto.randomUUID(),
          baseRevision,
          operations: [{ op: 'capture', checkpoint, nodeIds }],
        });
        baseRevision = receipt.revisionId;
        last = text;
        sync();
      }
      return this.createCheckpoint();
    };
  }
  /** Journal order, including revisions outside the active branch. */
  listRevisions(): readonly DocumentRevision[] {
    const current = this.getSnapshot().revisionId;
    const describe = (revisionId: string, entry?: Entry) =>
      Object.freeze({
        revisionId,
        parentRevisionId: entry?.baseRevision ?? null,
        transactionId: entry?.transactionId ?? null,
        selection: this.#lookup(revisionId).snapshot.selection,
        changedNodeCount: entry
          ? this.#receipts.get(entry.transactionId)!.receipt.changedNodeIds.length
          : 0,
        current: revisionId === current,
      });
    return Object.freeze([
      describe(this.#initial),
      ...this.#entries.map((entry) => describe(entry.revisionId, entry)),
    ]);
  }
  getRevision(revisionId: string): DocumentSnapshot {
    return this.#lookup(revisionId).snapshot;
  }
  exportRevision(revisionId: string): RecordCheckpoint {
    return this.#lookup(revisionId).controller.createCheckpoint();
  }
  compareRevisions(from: string, to: string): RevisionComparison {
    const before = this.#lookup(from),
      after = this.#lookup(to);
    const added: NodeReference[] = [],
      removed: NodeReference[] = [],
      modified: NodeReference[] = [];
    if (before !== after) {
      const entry = this.#entries.find(
        (item) =>
          (item.revisionId === to && item.baseRevision === from) ||
          (item.revisionId === from && item.baseRevision === to),
      );
      const ids = entry
        ? this.#receipts.get(entry.transactionId)!.receipt.changedNodeIds
        : changes(before, after);
      for (const id of ids) {
        const a = before.locals.get(id),
          b = after.locals.get(id);
        if (!a) added.push(after.ref(b!));
        else if (!b) removed.push(before.ref(a));
        else modified.push(after.ref(b));
      }
    }
    return Object.freeze({
      from,
      to,
      before: before.snapshot.selection,
      after: after.snapshot.selection,
      added: Object.freeze(added),
      removed: Object.freeze(removed),
      modified: Object.freeze(modified),
    });
  }
  /** Move the persisted head. Subsequent commits branch without dropping the old tip. */
  restoreRevision(revisionId: string, baseRevision: string): DocumentSnapshot {
    const current = this.getSnapshot();
    check(baseRevision === current.revisionId, 'Stale revision');
    const next = this.#lookup(revisionId);
    if (next === this.#current) return current;
    const path: string[] = [];
    let key: string | undefined = current.revisionId;
    while (key && key !== revisionId) {
      path.push(key);
      key = this.#parents.get(key);
    }
    this.#redo = key ? [...this.#redo, ...path] : [];
    this.#current = next;
    this.#notify();
    return next.snapshot;
  }
  getSnapshot() {
    return this.#current.snapshot;
  }
  subscribe(listener: (snapshot: DocumentSnapshot) => void) {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }
  #queue: DocumentSnapshot[] = [];
  #notifying = false;
  #notify() {
    this.#queue.push(this.getSnapshot());
    if (this.#notifying) return;
    this.#notifying = true;
    try {
      while (this.#queue.length) {
        const snapshot = this.#queue.shift()!;
        for (const listener of [...this.#listeners]) {
          if (!this.#listeners.has(listener)) continue;
          try {
            listener(snapshot);
          } catch {
            console.error('Banora document listener failed');
          }
        }
      }
    } finally {
      this.#notifying = false;
    }
  }
  transact(input: DocumentTransaction) {
    const tx = normalize(copy(input));
    const previous = this.#receipts.get(tx.transactionId);
    if (previous) {
      check(previous.signature === JSON.stringify(tx), 'Transaction ID conflict');
      return previous.receipt;
    }
    check(tx.baseRevision === this.getSnapshot().revisionId, 'Stale revision');
    const receipt = this.#commit(tx, crypto.randomUUID());
    this.#notify();
    return receipt;
  }
  #commit(tx: DocumentTransaction, revisionId: string): DocumentReceipt {
    const before = this.#current;
    const work = this.#work + before.nodes.size * tx.operations.length;
    const entry = { ...tx, revisionId };
    const bytes = this.#bytes + new TextEncoder().encode(JSON.stringify(entry)).length + 128;
    check(
      this.#entries.length < DOCUMENT_AUTOMATION_SCHEMA.maxRevisions &&
        work <= 2000000 &&
        bytes <= DOCUMENT_AUTOMATION_SCHEMA.maxBytes,
      'Document history limit',
    );
    const stage = documentForks.get(before.controller)!(
      this.#entries.length * DOCUMENT_AUTOMATION_SCHEMA.maxOperations,
    );
    let names = before.names;
    for (const action of tx.operations) {
      switch (action.op) {
        case 'capture': {
          accept(stage.loadCheckpoint(action.checkpoint, { discardChanges: true }));
          const next = preorder(stage),
            previous = before.controller.getState().record.games;
          check(
            next.length === action.nodeIds.length &&
              stage.getState().record.games.length === previous.length,
          );
          names = new Map();
          const seen = new Set<string>();
          for (const [i, { node, game }] of next.entries()) {
            const key = action.nodeIds[i] ?? revisionId + '_c' + i;
            const gameId = before.names.get(previous[game]!.id)!;
            if (node === stage.getState().record.games[game]) check(key === gameId);
            if (action.nodeIds[i] !== null)
              check(
                before.resolve({ documentId: before.snapshot.documentId, gameId, nodeId: key }),
              );
            check(!seen.has(key));
            seen.add(key);
            names.set(node.id, key);
          }
          break;
        }
        case 'select': {
          const target = before.resolve(action.target);
          check(target, 'Unknown node');
          accept(stage.goTo(target.id));
          break;
        }
        case 'play':
          accept(stage.play(action.point));
          break;
        case 'comment':
          accept(stage.setComment(action.text));
          break;
        case 'reorder':
          accept(stage.reorderBranch(stage.getState().node.id, action.index));
          break;
        case 'remove':
          accept(stage.removeBranch());
          break;
      }
    }
    stage.createCheckpoint();
    const result = frame(stage, before.snapshot.documentId, revisionId, names);
    const receipt = Object.freeze({
      revisionId,
      transactionId: tx.transactionId,
      parentRevisionIds: Object.freeze([tx.baseRevision]),
      changedNodeIds: changes(before, result),
    });
    this.#frames.set(revisionId, result);
    this.#parents.set(revisionId, tx.baseRevision);
    this.#entries.push(entry);
    this.#redo = [];
    this.#current = result;
    this.#work = work;
    this.#bytes = bytes;
    this.#receipts.set(tx.transactionId, { signature: JSON.stringify(tx), receipt });
    return receipt;
  }
  undo() {
    const key = this.getSnapshot().revisionId,
      parent = this.#parents.get(key);
    if (!parent) return false;
    this.#redo.push(key);
    this.#current = this.#lookup(parent);
    this.#notify();
    return true;
  }
  redo() {
    const key = this.#redo.pop();
    if (!key) return false;
    this.#current = this.#lookup(key);
    this.#notify();
    return true;
  }
  exportLegacy() {
    return this.#current.controller.createCheckpoint();
  }
  createCheckpoint(): DocumentCheckpoint {
    const { revisionId, documentId } = this.getSnapshot();
    return copy({
      schemaVersion: 'banora.checkpoint/v2',
      documentId,
      initialRevisionId: this.#initial,
      origin: this.#origin,
      revisions: this.#entries,
      revisionId,
      redo: this.#redo,
    });
  }
}
export function executeDocumentAutomation(input: unknown) {
  const request = input as {
    schemaVersion: string;
    checkpoint: DocumentCheckpoint;
    transaction: DocumentTransaction;
  };
  exact(request, ['schemaVersion', 'checkpoint', 'transaction']);
  check(request.schemaVersion === 'banora.automation/v2');
  const session = DocumentSession.open(request.checkpoint);
  const receipt = session.transact(request.transaction);
  return {
    schemaVersion: 'banora.automation/v2' as const,
    receipt,
    checkpoint: session.createCheckpoint(),
  };
}
