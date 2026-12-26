import { historyBudget, type HistoryBudget } from './document-budget.js';
export type { HistoryBudget } from './document-budget.js';
import { revisionSources } from './revision-source.js';
import {
  planMerge,
  sameProperties,
  type MergeChoice,
  type MergeConflict,
} from './document-merge.js';
export type { MergeChoice, MergeConflict } from './document-merge.js';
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
interface MergeRecord {
  readonly commonRevision: string;
  readonly mergeIndependentDeletions: boolean;
  readonly choices: Readonly<Record<string, MergeChoice>>;
}
interface Entry extends DocumentTransaction {
  readonly parentRevisionIds: readonly string[];
  readonly legacyIndex?: number;
  readonly merge?: MergeRecord;
  readonly revisionId: string;
}
export class MergeBaseError extends Error {
  readonly candidates: readonly string[];
  constructor(
    readonly code: 'ambiguous-base' | 'invalid-base' | 'incomplete-history',
    candidates: readonly string[] = [],
  ) {
    super(
      code === 'incomplete-history'
        ? 'Exchange a shared checkpoint before merging incomplete history.'
        : code === 'invalid-base' && !candidates.length
          ? 'No common revision covers all shared edits. Compare the full checkpoints.'
          : 'Choose one of the listed common revisions.',
    );
    this.name = 'MergeBaseError';
    this.candidates = Object.freeze([...candidates]);
  }
}
function incompleteProvenance(entry?: Entry) {
  return (
    entry?.legacyIndex !== undefined &&
    entry.transactionId.startsWith('merge_') &&
    entry.operations[0]?.op === 'capture'
  );
}
export interface DocumentDelta {
  readonly schemaVersion: 'banora.document-delta/v2';
  readonly documentId: string;
  readonly bases: readonly { readonly revisionId: string; readonly digest: string }[];
  readonly head: string;
  readonly entries: readonly Entry[];
  readonly digest: string;
}
export interface DocumentBaseOffer {
  readonly schemaVersion: 'banora.document-bases/v1';
  readonly documentId: string;
  readonly bases: DocumentDelta['bases'];
  readonly historyDigest: string;
}

export class DeltaBaseError extends TypeError {
  constructor(readonly baseRevision: string) {
    super('Missing or wrong base. Request the single-base delta without a base offer.');
    this.name = 'DeltaBaseError';
  }
}

async function fingerprint(data: unknown) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(data)),
  );
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('');
}
function baseFingerprint(source: Frame) {
  return fingerprint([
    source.controller.createCheckpoint(),
    preorder(source.controller).map(({ node }) => source.names.get(node.id)),
  ]);
}
export interface DocumentRevision {
  readonly revisionId: string;
  readonly parentRevisionIds: readonly string[];
  readonly incompleteProvenance: boolean;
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
  readonly schemaVersion: 'banora.checkpoint/v3';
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
  schemaVersion: 'banora.automation/v3',
  checkpoint: 'banora.checkpoint/v3',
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
interface LegacyDelta {
  schemaVersion: 'banora.document-delta/v1';
  documentId: string;
  baseRevision: string;
  baseDigest: string;
  entries: readonly { index: number; entry: Omit<Entry, 'parentRevisionIds'> }[];
  digest: string;
}
function upgradeDelta(data: LegacyDelta, journal: readonly Entry[]): DocumentDelta {
  exact(data, ['schemaVersion', 'documentId', 'baseRevision', 'baseDigest', 'entries', 'digest']);
  let head = data.baseRevision;
  const start = journal.find((e) => e.revisionId === head);
  let last = start?.legacyIndex ?? -1;
  check(!start || start.legacyIndex !== undefined, 'Expected a migrated base');
  const entries = data.entries.map((item) => {
    exact(item, ['index', 'entry']);
    const { entry, index } = item;
    check(
      Number.isSafeInteger(index) &&
        index > last &&
        index < DOCUMENT_AUTOMATION_SCHEMA.maxRevisions &&
        entry.baseRevision === head,
      'Invalid delta lineage',
    );
    head = entry.revisionId;
    last = index;
    return legacyEntry(entry, index);
  });
  return {
    schemaVersion: 'banora.document-delta/v2',
    documentId: data.documentId,
    bases: [{ revisionId: data.baseRevision, digest: data.baseDigest }],
    head,
    entries,
    digest: data.digest,
  };
}
function legacyEntry(entry: Omit<Entry, 'parentRevisionIds'>, index: number): Entry {
  exact(entry, ['transactionId', 'baseRevision', 'operations', 'revisionId']);
  return { ...entry, parentRevisionIds: [entry.baseRevision], legacyIndex: index };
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
  let lastEditorId = 0;
  for (const key of nodes.keys()) {
    if (key.startsWith('e')) lastEditorId = Math.max(lastEditorId, Number(key.slice(1)));
    const name = prior.get(key) ?? (key.startsWith('e') ? revisionId + '_' + key : key);
    names.set(key, name);
    locals.set(name, key);
  }
  const onlyGame = record.games.length === 1 ? names.get(record.games[0]!.id) : undefined;
  function ref(key: string) {
    return namedRef(names.get(key)!, key);
  }
  function namedRef(nodeId: string, key?: string): NodeReference {
    return Object.freeze({
      documentId,
      gameId: onlyGame ?? names.get(record.games[games.get(key ?? locals.get(nodeId)!)!]!.id)!,
      nodeId,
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
  revisionSources.set(snapshot, { controller, names, ref });
  return {
    controller,
    names,
    nodes,
    locals,
    resolve,
    ref,
    namedRef,
    lastEditorId,
    snapshot: Object.freeze(snapshot),
  };
}
type Frame = ReturnType<typeof frame>;
function sameNodeContent(left: Frame, a: SgfNode, right: Frame, b: SgfNode) {
  return (
    sameProperties(a, b) &&
    a.children.length === b.children.length &&
    a.children.every((child, i) => left.names.get(child.id) === right.names.get(b.children[i]!.id))
  );
}

// The merge planner only reconciles properties and child lists present in the base.
function coversSharedEdits(base: Frame, left: Frame, right: Frame) {
  for (const [id, key] of left.locals) {
    if (base.locals.has(id)) continue;
    const other = right.locals.get(id);
    if (other === undefined) continue;
    if (!sameNodeContent(left, left.nodes.get(key)!, right, right.nodes.get(other)!)) return false;
  }
  return true;
}
/** Frame locals follow node insertion order. Checkpoint even on unchanged spans. */
function* scanChanges(
  before: Frame,
  after: Frame,
  emit: (id: string, a: string | undefined, b: string | undefined) => void,
  candidates?: Set<string>,
) {
  if (candidates?.size === 0) return;
  let visited = 0,
    retained = 0;
  for (const [key, node] of before.nodes) {
    if (++visited % 512 === 0) yield;
    const id = before.names.get(key)!;
    if (candidates && !candidates.delete(id)) continue;
    const local = after.locals.get(id);
    if (local === undefined) emit(id, key, undefined);
    else {
      retained++;
      const next = after.nodes.get(local)!;
      if (next !== node && !sameNodeContent(before, node, after, next)) emit(id, key, local);
    }
    if (candidates?.size === 0) return;
  }
  if (!candidates && retained === after.locals.size) return;
  for (const [id, key] of after.locals) {
    if (candidates ? candidates.delete(id) : !before.locals.has(id)) emit(id, undefined, key);
    if (++visited % 512 === 0) yield;
    if (candidates?.size === 0) return;
  }
}
function finishScan<T>(steps: Generator<void, T>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
function changes(before: Frame, after: Frame) {
  const changed: string[] = [];
  finishScan(scanChanges(before, after, (id) => changed.push(id)));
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

// Avoid nested timer clamping while giving input and abort events a turn.
function yieldComparison() {
  return new Promise<void>((resolve) => {
    if (typeof MessageChannel === 'undefined') {
      setTimeout(resolve, 0);
      return;
    }
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      port2.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

export class DocumentSession {
  #current: Frame;
  #origin: RecordCheckpoint;
  #initial: string;
  #frames = new Map<string, Frame>();
  #entries: Entry[] = [];
  #parents = new Map<string, readonly string[]>();
  #redo: string[] = [];
  #receipts = new Map<string, { signature: string; receipt: DocumentReceipt }>();
  #listeners = new Set<(snapshot: DocumentSnapshot) => void>();
  #work = 0;
  #bytes = 0;
  private constructor(
    origin: RecordCheckpoint,
    documentId: string,
    initial: string,
    source?: DocumentSession,
  ) {
    if (source) {
      // Published frames never receive edits. Each commit forks its controller.
      // Copy the session-owned containers and budgets, never its listeners.
      this.#origin = source.#origin;
      this.#initial = source.#initial;
      this.#current = source.#current;
      this.#frames = new Map(source.#frames);
      this.#entries = source.#entries.slice();
      this.#parents = new Map(source.#parents);
      this.#redo = source.#redo.slice();
      this.#receipts = new Map(source.#receipts);
      this.#work = source.#work;
      this.#bytes = source.#bytes;
      return;
    }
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
  #fork() {
    return new DocumentSession(this.#origin, this.getSnapshot().documentId, this.#initial, this);
  }
  static migrate(input: unknown) {
    if (
      input &&
      typeof input === 'object' &&
      Reflect.get(input, 'schemaVersion') === 'banora.checkpoint/v2'
    )
      return DocumentSession.open(input);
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
    const data = copy(input) as Omit<DocumentCheckpoint, 'schemaVersion'> & {
      schemaVersion: string;
    };
    const legacy = data.schemaVersion === 'banora.checkpoint/v2';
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
      (legacy || data.schemaVersion === 'banora.checkpoint/v3') &&
        Array.isArray(data.revisions) &&
        data.revisions.length <= DOCUMENT_AUTOMATION_SCHEMA.maxRevisions &&
        Array.isArray(data.redo) &&
        data.redo.length <= data.revisions.length,
    );
    const session = new DocumentSession(data.origin, data.documentId, data.initialRevisionId);
    for (const [index, entry] of data.revisions.entries()) {
      session.#replay(legacy ? legacyEntry(entry, index) : entry);
    }
    session.#current = session.#lookup(data.revisionId);
    let parent = data.revisionId;
    for (const key of [...data.redo].reverse()) {
      check(session.#parents.get(key)?.[0] === parent);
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
    const sync = (frame: Frame, nodes: ReturnType<typeof preorder>) => {
      const current = preorder(frame.controller);
      nodes.forEach(({ node }, i) => keys.set(node.id, frame.names.get(current[i]!.node.id)!));
    };
    sync(this.#current, preorder(editor));
    let previewed:
      | {
          state: ReturnType<RecordController['getState']>;
          nodes: ReturnType<typeof preorder>;
          text: string;
          tx: DocumentTransaction;
          revisionId: string;
        }
      | undefined;
    const prepare = () => {
      check(
        editor.getState().recordGeneration === generation &&
          baseRevision === this.getSnapshot().revisionId,
        'Stale editor',
      );
      const checkpoint = editor.createCheckpoint(),
        text = JSON.stringify(checkpoint);
      const prior = previewed;
      previewed = undefined;
      if (text === last) return;
      const state = editor.getState();
      if (prior?.state === state && prior.text === text) return prior;
      const nodes = preorder(editor);
      const nodeIds = nodes.map(({ node }) => {
        const key = keys.get(node.id);
        return key && this.#current.locals.has(key) ? key : null;
      });
      let operation: DocumentOperation = { op: 'capture', checkpoint, nodeIds };
      const before = this.#current;
      const { node } = state;
      const key = keys.get(node.id);
      const local = key && before.locals.get(key);
      if (
        local &&
        nodeIds.length === before.nodes.size &&
        preorder(before.controller).every(({ node }, i) => before.names.get(node.id) === nodeIds[i])
      ) {
        const stage = documentForks.get(before.controller)!(
          this.#entries.length * DOCUMENT_AUTOMATION_SCHEMA.maxOperations,
        );
        const comment = node.properties.C?.[0] ?? '';
        const selecting = before.snapshot.selection.nodeId !== key;
        const result = selecting ? stage.goTo(local) : stage.setComment(comment);
        if (result.ok && JSON.stringify(stage.createCheckpoint()) === text) {
          operation = selecting
            ? { op: 'select', target: before.ref(local) }
            : { op: 'comment', text: comment };
        }
      }
      const tx = normalize({
        transactionId: crypto.randomUUID(),
        baseRevision,
        operations: [operation],
      });
      return { tx, text, state, nodes, revisionId: crypto.randomUUID() };
    };
    const save = () => {
      const pending = prepare();
      if (pending) {
        const receipt = this.#transact(pending.tx, pending.revisionId);
        baseRevision = receipt.revisionId;
        last = pending.text;
        // Subscribers may edit either side synchronously during publication.
        sync(this.#lookup(receipt.revisionId), pending.nodes);
      }
      return this.createCheckpoint();
    };
    return Object.assign(save, {
      preview: (): HistoryBudget => {
        const pending = prepare();
        previewed = pending;
        return pending
          ? this.#cost({
              ...pending.tx,
              revisionId: pending.revisionId,
              parentRevisionIds: [pending.tx.baseRevision],
            }).remaining
          : historyBudget(
              DOCUMENT_AUTOMATION_SCHEMA,
              this.#entries.length,
              this.#work,
              this.#bytes,
            );
      },
    });
  }
  /** Journal order, including revisions outside the active branch. */
  listRevisions(): readonly DocumentRevision[] {
    const current = this.getSnapshot().revisionId;
    const describe = (revisionId: string, entry?: Entry) =>
      Object.freeze({
        revisionId,
        parentRevisionIds: this.#parents.get(revisionId) ?? Object.freeze([]),
        incompleteProvenance: incompleteProvenance(entry),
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
  // Receipts describe the edge to baseRevision, including a merge's first parent.
  // Walk the journal backwards until the two paths meet. A node touched on
  // either path still needs an endpoint comparison (edits may have reverted).
  #candidates(from: string, to: string, size: number) {
    const ids = new Set<string>();
    let remaining = Math.min(2048, Math.floor(size / 8));
    for (let i = this.#entries.length - 1; i >= 0 && from !== to; i--) {
      const entry = this.#entries[i]!;
      if (entry.revisionId === from) from = entry.baseRevision;
      else if (entry.revisionId === to) to = entry.baseRevision;
      else continue;
      const changed = this.#receipts.get(entry.transactionId)!.receipt.changedNodeIds;
      remaining -= changed.length;
      if (remaining < 0) return;
      for (const id of changed) ids.add(id);
    }
    if (from === to) return ids;
  }
  #compare(from: string, to: string): RevisionComparison | Generator<void, RevisionComparison> {
    const before = this.#lookup(from),
      after = this.#lookup(to);
    const added: NodeReference[] = [],
      removed: NodeReference[] = [],
      modified: NodeReference[] = [];
    function finish() {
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
    if (before === after) return finish();
    const entry = this.#entries.find(
      (item) =>
        (item.revisionId === to && item.baseRevision === from) ||
        (item.revisionId === from && item.baseRevision === to),
    );
    function emit(id: string, a: string | undefined, b: string | undefined) {
      if (!a) added.push(after.namedRef(id, b));
      else if (!b) removed.push(before.namedRef(id, a));
      else modified.push(after.namedRef(id, b));
    }
    const ids = entry ? this.#receipts.get(entry.transactionId)!.receipt.changedNodeIds : undefined;
    function receiptRange(receipt: readonly string[], start: number, end: number) {
      // A receipt ID exists on at least one side. Probe the smaller side
      // first so bulk deletions and additions only need one membership test.
      const shrinking = before.locals.size > after.locals.size;
      const first = shrinking ? after : before,
        second = shrinking ? before : after;
      for (let i = start; i < end; i++) {
        const id = receipt[i]!;
        if (!first.locals.has(id)) (shrinking ? removed : added).push(second.namedRef(id));
        else if (!second.locals.has(id)) (shrinking ? added : removed).push(first.namedRef(id));
        else modified.push(after.namedRef(id));
      }
    }
    if (ids && ids.length <= 512) {
      receiptRange(ids, 0, ids.length);
      return finish();
    }
    const candidates = ids ? undefined : this.#candidates(from, to, before.nodes.size);
    function* scan() {
      if (ids) {
        for (let i = 0; i < ids.length; i += 512) {
          receiptRange(ids, i, Math.min(i + 512, ids.length));
          yield;
        }
      } else yield* scanChanges(before, after, emit, candidates);
      return finish();
    }
    return scan();
  }
  compareRevisions(from: string, to: string): RevisionComparison {
    const result = this.#compare(from, to);
    return 'added' in result ? result : finishScan(result);
  }
  /** Compare two fixed revisions cooperatively. Aborting never publishes a partial diff. */
  async compareRevisionsAsync(
    from: string,
    to: string,
    { signal }: { signal?: AbortSignal } = {},
  ): Promise<RevisionComparison> {
    signal?.throwIfAborted();
    const steps = this.#compare(from, to);
    if ('added' in steps) return steps;
    let start = performance.now();
    for (;;) {
      const step = steps.next();
      if (step.done) return step.value;
      if (performance.now() - start < 4) continue;
      await yieldComparison();
      signal?.throwIfAborted();
      start = performance.now();
    }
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
      key = this.#parents.get(key)?.[0];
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
    return this.#transact(input);
  }
  #transact(input: DocumentTransaction, revisionId?: string) {
    const tx = normalize(copy(input));
    const previous = this.#receipts.get(tx.transactionId);
    if (previous) {
      check(previous.signature === JSON.stringify(tx), 'Transaction ID conflict');
      return previous.receipt;
    }
    check(tx.baseRevision === this.getSnapshot().revisionId, 'Stale revision');
    const receipt = this.#commit(tx, revisionId ?? crypto.randomUUID());
    this.#notify();
    return receipt;
  }
  #cost(entry: Entry) {
    const work = this.#work + this.#current.nodes.size * entry.operations.length;
    const bytes = this.#bytes + new TextEncoder().encode(JSON.stringify(entry)).length + 128;
    return {
      work,
      bytes,
      remaining: historyBudget(DOCUMENT_AUTOMATION_SCHEMA, this.#entries.length + 1, work, bytes),
    };
  }
  #commit(
    tx: DocumentTransaction,
    revisionId: string,
    metadata: Pick<Entry, 'parentRevisionIds' | 'merge' | 'legacyIndex'> = {
      parentRevisionIds: [tx.baseRevision],
    },
  ): DocumentReceipt {
    const before = this.#current;
    check(
      !this.#frames.has(revisionId) && !this.#receipts.has(tx.transactionId),
      'Revision or transaction ID conflict',
    );
    const entry = { ...tx, revisionId, ...metadata };
    const { work, bytes, remaining } = this.#cost(entry);
    check(remaining.fits, 'Document history limit');
    const stage = documentForks.get(before.controller)!(
      // Reserve even the IDs of nodes removed earlier in this transaction.
      entry.legacyIndex === undefined
        ? before.lastEditorId
        : entry.legacyIndex * DOCUMENT_AUTOMATION_SCHEMA.maxOperations,
    );
    let names = before.names;
    for (const [ordinal, action] of tx.operations.entries()) {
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
                before.resolve({ documentId: before.snapshot.documentId, gameId, nodeId: key }) ||
                  (entry.merge &&
                    this.#lookup(entry.parentRevisionIds[1]!).resolve({
                      documentId: before.snapshot.documentId,
                      gameId,
                      nodeId: key,
                    })),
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
        case 'play': {
          accept(stage.play(action.point));
          const local = stage.getState().node.id;
          if (entry.legacyIndex === undefined && !names.has(local)) {
            if (names === before.names) names = new Map(names);
            names.set(local, revisionId + '_p' + ordinal);
          }
          break;
        }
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
      parentRevisionIds: Object.freeze([...entry.parentRevisionIds]),
      changedNodeIds: changes(before, result),
    });
    this.#frames.set(revisionId, result);
    this.#parents.set(revisionId, receipt.parentRevisionIds);
    this.#entries.push(entry);
    this.#redo = [];
    this.#current = result;
    this.#work = work;
    this.#bytes = bytes;
    this.#receipts.set(tx.transactionId, { signature: JSON.stringify(tx), receipt });
    return receipt;
  }
  #ancestry(head: string, firstOnly = false) {
    const seen = new Set<string>();
    const stack = [head];
    while (stack.length) {
      const key = stack.pop()!;
      if (seen.has(key)) continue;
      seen.add(key);
      const parents = this.#parents.get(key);
      if (parents) stack.push(...(firstOnly ? parents.slice(0, 1) : parents));
    }
    return seen;
  }

  #mergeBase(
    local: ReadonlySet<string>,
    incoming: ReadonlySet<string>,
    requested: string | undefined,
    divergent: { head: Frame; incoming: Frame } | undefined,
  ) {
    const shared = new Set([...incoming].filter((key) => local.has(key)));
    // Every parent of a shared revision is itself shared. Removing immediate
    // parents from the full intersection therefore leaves exactly its tips.
    const tips = new Set(shared);
    for (const key of shared)
      for (const parent of this.#parents.get(key) ?? []) tips.delete(parent);
    if (
      divergent &&
      this.#entries.some(
        (entry) =>
          incompleteProvenance(entry) &&
          local.has(entry.revisionId) !== incoming.has(entry.revisionId),
      )
    )
      throw new MergeBaseError('incomplete-history');
    const candidates = [...tips]
      .filter(
        (id) =>
          !divergent || coversSharedEdits(this.#lookup(id), divergent.head, divergent.incoming),
      )
      .sort();
    if (!candidates.length || (requested !== undefined && !candidates.includes(requested)))
      throw new MergeBaseError('invalid-base', candidates);
    if (requested === undefined && tips.size !== 1)
      throw new MergeBaseError('ambiguous-base', candidates);
    return requested ?? candidates[0]!;
  }

  ancestryOf(revisionId: string) {
    const current = this.getSnapshot().revisionId;
    if (this.#ancestry(current, true).has(revisionId)) return 'primary';
    return this.#ancestry(current).has(revisionId) ? 'merged' : 'unrelated';
  }

  #replay(entry: Entry) {
    const { revisionId, parentRevisionIds: parents, merge, legacyIndex, ...raw } = entry;
    id(revisionId);
    const tx = normalize(raw);
    check(
      revisionId.length <= 80 &&
        !this.#frames.has(revisionId) &&
        !this.#receipts.has(tx.transactionId),
      'Revision or transaction ID conflict',
    );
    check(
      Array.isArray(parents) &&
        parents.length === (merge === undefined ? 1 : 2) &&
        parents[0] === tx.baseRevision,
      'Invalid parents',
    );
    this.#current = this.#lookup(tx.baseRevision);
    if (legacyIndex !== undefined)
      check(
        merge === undefined &&
          Number.isSafeInteger(legacyIndex) &&
          legacyIndex >= 0 &&
          legacyIndex < DOCUMENT_AUTOMATION_SCHEMA.maxRevisions,
      );
    if (merge !== undefined) {
      exact(merge, ['commonRevision', 'choices', 'mergeIndependentDeletions']);
      const incoming = this.#lookup(parents[1]!);
      check(
        typeof merge.mergeIndependentDeletions === 'boolean' &&
          parents[0] !== parents[1] &&
          this.#ancestry(parents[0]!).has(merge.commonRevision) &&
          this.#ancestry(parents[1]!).has(merge.commonRevision),
        'Invalid merge ancestry',
      );
      const expected = planMerge(
        this.#lookup(merge.commonRevision),
        this.#current,
        incoming,
        merge.mergeIndependentDeletions,
      ).capture(merge.choices);
      check(
        JSON.stringify(tx.operations) === JSON.stringify([expected]),
        'Merge capture does not match parents',
      );
    }
    this.#commit(tx, revisionId, {
      parentRevisionIds: parents,
      ...(merge !== undefined && { merge }),
      ...(legacyIndex !== undefined && { legacyIndex }),
    });
  }

  /** Advertise only revisions explicitly selected by the receiver. */
  async createBaseOffer(revisionIds: readonly string[]): Promise<DocumentBaseOffer> {
    check(
      Array.isArray(revisionIds) &&
        revisionIds.length > 0 &&
        revisionIds.length <= DOCUMENT_AUTOMATION_SCHEMA.maxRevisions &&
        new Set(revisionIds).size === revisionIds.length,
      'Invalid base selection',
    );
    const ids = [...revisionIds];
    const known = new Set<string>();
    const bases = [];
    for (const revisionId of ids) {
      id(revisionId);
      const source = this.#lookup(revisionId);
      for (const key of this.#ancestry(revisionId)) known.add(key);
      bases.push({ revisionId, digest: await baseFingerprint(source) });
    }
    return {
      schemaVersion: 'banora.document-bases/v1',
      documentId: this.getSnapshot().documentId,
      bases,
      historyDigest: await this.#historyDigest(known),
    };
  }

  #historyDigest(known: ReadonlySet<string>) {
    const entries = this.#entries.filter((entry) => known.has(entry.revisionId));
    entries.sort((a, b) => (a.revisionId < b.revisionId ? -1 : 1));
    return fingerprint([this.#initial, this.#origin, entries]);
  }

  async #verifiedBases(input: unknown, wanted: ReadonlySet<string>, head: string) {
    const offer = copy(input, 64 * 1024) as DocumentBaseOffer;
    exact(offer, ['schemaVersion', 'documentId', 'bases', 'historyDigest']);
    check(
      offer.schemaVersion === 'banora.document-bases/v1' &&
        Array.isArray(offer.bases) &&
        offer.bases.length > 0 &&
        offer.bases.length <= DOCUMENT_AUTOMATION_SCHEMA.maxRevisions,
      'Invalid base offer',
    );
    if (offer.documentId !== this.getSnapshot().documentId) return [];
    const known = new Set<string>(),
      tips = new Set<string>();
    for (const base of offer.bases) {
      exact(base, ['revisionId', 'digest']);
      id(base.revisionId);
      check(!tips.has(base.revisionId), 'Duplicate base');
      if (!this.#frames.has(base.revisionId)) return [];
      tips.add(base.revisionId);
      for (const key of this.#ancestry(base.revisionId)) known.add(key);
    }
    // Equal endpoint boards need not have the same intervening transactions.
    if ((await this.#historyDigest(known)) !== offer.historyDigest) return [];
    for (const key of known) for (const parent of this.#parents.get(key) ?? []) tips.delete(parent);
    const verified = [];
    for (const base of offer.bases) {
      if (!tips.has(base.revisionId) || !wanted.has(base.revisionId) || base.revisionId === head)
        continue;
      if ((await baseFingerprint(this.#lookup(base.revisionId))) !== base.digest) return [];
      verified.push(base);
    }
    return verified;
  }

  /** Without an offer this retains the single-base v2 wire format. */
  async createDelta(
    baseRevision: string,
    options: { readonly offer?: unknown } = {},
  ): Promise<DocumentDelta> {
    const base = this.#lookup(baseRevision);
    const { revisionId: head, documentId } = this.getSnapshot();
    const wanted = this.#ancestry(head);
    check(head !== baseRevision && wanted.has(baseRevision), 'Expected an earlier ancestor');
    for (const key of this.#ancestry(baseRevision)) wanted.delete(key);
    const bases = [{ revisionId: baseRevision, digest: await baseFingerprint(base) }];
    if (options.offer !== undefined) {
      const extra = await this.#verifiedBases(options.offer, wanted, head);
      for (const proof of extra) {
        if (bases.length >= DOCUMENT_AUTOMATION_SCHEMA.maxRevisions) break;
        bases.push(proof);
        for (const key of this.#ancestry(proof.revisionId)) wanted.delete(key);
      }
    }
    const entries = this.#entries.filter((entry) => wanted.has(entry.revisionId));
    const body = {
      schemaVersion: 'banora.document-delta/v2' as const,
      documentId,
      bases,
      head,
      entries,
    };
    return copy({ ...body, digest: await fingerprint(body) });
  }

  /** Validate and replay outside the live session. Resolution returns an independent session. */
  async previewMerge(
    input: unknown,
    options: {
      readonly mergeIndependentDeletions?: boolean;
      readonly commonRevision?: string;
    } = {},
  ) {
    const data = copy(input) as DocumentDelta | LegacyDelta;
    const { digest, ...body } = data;
    const head = this.#current;
    const journalLength = this.#entries.length;
    const assertFresh = () =>
      check(this.#current === head && this.#entries.length === journalLength, 'Stale revision');
    check(
      data.documentId === head.snapshot.documentId &&
        Array.isArray(data.entries) &&
        data.entries.length > 0 &&
        data.entries.length <= DOCUMENT_AUTOMATION_SCHEMA.maxRevisions,
      'Wrong document or delta',
    );
    check((await fingerprint(body)) === digest, 'Damaged delta or wrong base');
    const delta =
      data.schemaVersion === 'banora.document-delta/v1' ? upgradeDelta(data, this.#entries) : data;
    exact(delta, ['schemaVersion', 'documentId', 'bases', 'head', 'entries', 'digest']);
    check(
      delta.schemaVersion === 'banora.document-delta/v2' &&
        Array.isArray(delta.bases) &&
        delta.bases.length > 0 &&
        delta.bases.length <= DOCUMENT_AUTOMATION_SCHEMA.maxRevisions,
      'Wrong document or delta',
    );
    const local = this.#ancestry(head.snapshot.revisionId);
    const known = new Set<string>(),
      roots = new Set<string>();
    for (const base of delta.bases) {
      exact(base, ['revisionId', 'digest']);
      id(base.revisionId);
      if (roots.size > 0 && !this.#frames.has(base.revisionId))
        throw new DeltaBaseError(delta.bases[0]!.revisionId);
      if (
        !local.has(base.revisionId) &&
        !roots.size &&
        this.#entries.some((e) => local.has(e.revisionId) && incompleteProvenance(e))
      )
        throw new MergeBaseError('incomplete-history');
      check(
        !roots.has(base.revisionId) && (roots.size > 0 || local.has(base.revisionId)),
        'Unrelated base revision',
      );
      if ((await baseFingerprint(this.#lookup(base.revisionId))) !== base.digest) {
        if (roots.size > 0) throw new DeltaBaseError(delta.bases[0]!.revisionId);
        throw new TypeError('Damaged delta or wrong base');
      }
      roots.add(base.revisionId);
      for (const key of this.#ancestry(base.revisionId)) known.add(key);
    }
    assertFresh();
    const staged = this.#fork();
    const existing = new Map(this.#entries.map((entry) => [entry.revisionId, entry]));
    const added = new Set<string>();
    for (const entry of delta.entries) {
      check(
        !known.has(entry.revisionId) &&
          Array.isArray(entry.parentRevisionIds) &&
          entry.parentRevisionIds.every((p: string) => known.has(p)),
        'Invalid delta lineage',
      );
      const prior = existing.get(entry.revisionId);
      if (prior) check(JSON.stringify(prior) === JSON.stringify(entry), 'Revision ID conflict');
      else staged.#replay(entry);
      known.add(entry.revisionId);
      added.add(entry.revisionId);
    }
    const incoming = staged.#lookup(delta.head);
    const ancestors = staged.#ancestry(delta.head);
    check(
      added.has(delta.head) && [...added, ...roots].every((k) => ancestors.has(k)),
      'Invalid delta lineage',
    );
    const baseRevision = delta.bases[0]!.revisionId;
    const prefix = 'merge_' + digest + '_';
    const duplicate =
      local.has(delta.head) ||
      this.#entries.some(
        (e) =>
          e.legacyIndex !== undefined &&
          e.transactionId.startsWith(prefix) &&
          local.has(e.revisionId),
      );
    const fast = ancestors.has(head.snapshot.revisionId);
    const commonRevision = staged.#mergeBase(
      local,
      ancestors,
      options.commonRevision,
      duplicate || fast ? undefined : { head, incoming },
    );
    const common = this.#lookup(commonRevision);
    const alreadyAppliedRevisions = duplicate
      ? added.size
      : [...added].filter((key) => local.has(key)).length;
    const mergeIndependentDeletions = options.mergeIndependentDeletions === true;
    const plan =
      duplicate || fast ? null : planMerge(common, head, incoming, mergeIndependentDeletions);
    let conflictIndex: Map<string, MergeConflict> | undefined;
    function inspectConflict(key: string) {
      assertFresh();
      conflictIndex ??= new Map(plan?.conflicts.map((item) => [item.key, item]));
      const conflict = conflictIndex.get(key);
      if (!conflict) throw new RangeError('Unknown merge conflict');
      const { nodeId, property } = conflict;
      function detail(source: Frame) {
        if (!nodeId || !property)
          return { locator: null, text: source.controller.createCheckpoint().sgf };
        const local = source.locals.get(nodeId)!;
        const node = source.nodes.get(local)!;
        const text = property
          .split('+')
          .map((field) => {
            const values = node.properties[field];
            if (!values) return field + ' ∅';
            if (field === 'C' && values.length === 1) return values[0]!;
            return field + ' ' + JSON.stringify(values);
          })
          .join('\n');
        return { locator: source.controller.locateNode(local), text };
      }
      return { base: detail(common), local: detail(head), incoming: detail(incoming) };
    }
    const resolve = (choices: Readonly<Record<string, MergeChoice>> = {}) => {
      assertFresh();
      if (!plan) check(Object.keys(choices).length === 0, 'Unexpected conflict resolution');
      if (duplicate) return this.#fork();
      const result = staged.#fork();
      result.#current = result.#lookup(fast ? delta.head : head.snapshot.revisionId);
      result.#redo = [];
      if (!fast) {
        const operation = plan!.capture(choices);
        const revisionId = crypto.randomUUID();
        const merge = {
          commonRevision: common.snapshot.revisionId,
          mergeIndependentDeletions,
          choices: copy(choices),
        };
        result.#commit(
          normalize({
            transactionId: 'merge_' + revisionId,
            baseRevision: head.snapshot.revisionId,
            operations: [operation],
          }),
          revisionId,
          { parentRevisionIds: [head.snapshot.revisionId, delta.head], merge },
        );
      }
      return result;
    };
    assertFresh();
    return Object.freeze({
      documentId: data.documentId,
      baseRevision,
      commonRevision,
      alreadyAppliedRevisions,
      pendingRevisions: added.size - alreadyAppliedRevisions,
      localRevision: head.snapshot.revisionId,
      incomingRevision: incoming.snapshot.revisionId,
      incomingChanges: duplicate ? 0 : changes(common, incoming).length,
      mode: duplicate
        ? ('unchanged' as const)
        : fast
          ? ('fast-forward' as const)
          : ('merge' as const),
      inspectConflict,
      assertFresh,
      conflicts: plan?.conflicts ?? Object.freeze([]),
      resolve,
    });
  }
  undo() {
    const key = this.getSnapshot().revisionId,
      parent = this.#parents.get(key)?.[0];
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
      schemaVersion: 'banora.checkpoint/v3',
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
  check(
    request.schemaVersion === 'banora.automation/v3' &&
      request.checkpoint?.schemaVersion === 'banora.checkpoint/v3',
  );
  const session = DocumentSession.open(request.checkpoint);
  const receipt = session.transact(request.transaction);
  return {
    schemaVersion: 'banora.automation/v3' as const,
    receipt,
    checkpoint: session.createCheckpoint(),
  };
}
