import { isOnBoard, pass, play, setup } from './core.js';
import type { Color, MoveFailure, Point, Position, RulePolicy, SetupStone } from './core.js';
import {
  createSgfNode,
  DEFAULT_SGF_LIMITS,
  decodeSgf,
  expandSgfPoints,
  isSgfPass,
  parseSgf,
  pointFromSgf,
  pointToSgf,
  recordLocatorFor,
} from './sgf.js';
import type { RecordLocator, SgfDiagnostic, SgfLimits, SgfNode, SgfRecord } from './sgf.js';
import { documentForks, controllerImports, RecordImports } from './record-import.js';
import {
  indexRecord,
  refreshCommentIndex,
  rememberSnapshotNodes,
  replaceRecordChildren,
  sameRecordContent,
  sgfColor,
} from './record-runtime.js';
import type { RecordContentCache, RecordIndex } from './record-runtime.js';
import { RecordNavigation } from './record-navigation.js';
import { RecordValidation } from './record-validation.js';
import { RecordPositionCache } from './record-position-cache.js';
import { createStroke, decodeStrokes, encodeStroke, strokeLimits } from './annotations.js';
import type { Stroke, StrokeStyle } from './annotations.js';
export type { Stroke, StrokeStyle } from './annotations.js';
import { CHECKPOINT_SCHEMA } from './checkpoint.js';
import { prepareRecordCheckpoint } from './checkpoint-validation.js';
import type { RecordCheckpoint } from './checkpoint.js';
import { matches } from './json-schema.js';
import { inheritCommentNumbering } from './record-numbering-key.js';
import {
  buildCommentBatch,
  CommentBatchError,
  normalizeComment,
  replaceComment,
} from './comment-batch.js';
import type { CommentChange, CommentBatchPreview } from './comment-batch.js';
export type { CommentChange, CommentBatchPreview, CommentBatchEdit } from './comment-batch.js';
import { buildGameInfo, readGameInfo } from './game-info.js';
import type { GameInfo, GameInfoPatch } from './game-info.js';
export type { GameInfo, GameInfoPatch } from './game-info.js';

export type MarkerKind = 'triangle' | 'square' | 'circle' | 'cross' | 'label';
export type MoveAssessment = 'good' | 'bad';
/** Imported SGF emphasis values 1/2 share the same visual assessment. */
export function getMoveAssessment(node: SgfNode): MoveAssessment | null {
  if (!node.properties.B && !node.properties.W) return null;
  return ['1', '2'].includes(node.properties.BM?.[0] ?? '')
    ? 'bad'
    : ['1', '2'].includes(node.properties.TE?.[0] ?? '')
      ? 'good'
      : null;
}
export interface Marker {
  readonly point: Point;
  readonly kind: MarkerKind;
  readonly label?: string;
}
export type ConnectionKind = 'line' | 'arrow';
export interface Connection {
  readonly kind: ConnectionKind;
  readonly from: Point;
  readonly to: Point;
}
export interface ControllerState {
  readonly record: SgfRecord;
  readonly node: SgfNode;
  readonly position: Position;
  readonly path: readonly string[];
  readonly gameIndex: number;
  readonly dirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly markers: readonly Marker[];
  readonly connections: readonly Connection[];
  readonly strokes: readonly Stroke[];
  /** Increases only when a successful import replaces this controller's record. */
  readonly recordGeneration: number;
}
export type ControllerFailure =
  | MoveFailure
  | 'unsaved-changes'
  | 'node-not-found'
  | 'no-history'
  | 'invalid-annotation'
  | 'invalid-edit'
  | 'import'
  | 'invalid-export'
  | 'invalid-checkpoint'
  | 'stale-preview'
  | 'limit';
export type CommandResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: ControllerFailure;
      readonly diagnostics?: readonly SgfDiagnostic[];
    };
export interface ControllerOptions {
  readonly sgf?: string | Uint8Array;
  readonly size?: number;
  readonly rules?: Partial<RulePolicy>;
  readonly limits?: Partial<SgfLimits>;
}
export interface ExportTicket {
  readonly id: number;
  readonly text: string;
}
/** Immutable review data; only the issuing live controller can apply it. */
export interface RecordImportPreview {
  readonly record: SgfRecord;
  readonly node: SgfNode;
}
export type ImportPreparation =
  | { readonly ok: true; readonly preview: RecordImportPreview }
  | Extract<CommandResult, { readonly ok: false }>;
export interface RecordCheckpointPreview {
  readonly checkpoint: RecordCheckpoint;
}
export type CheckpointPreparation =
  | { readonly ok: true; readonly preview: RecordCheckpointPreview }
  | Extract<CommandResult, { readonly ok: false }>;
interface EditOptions {
  grouped?: boolean;
  /** Validated comments and game information edits preserve replay positions. */
  commentOnly?: boolean;
  gameInfoOnly?: boolean;
}
interface EditEntry {
  record: SgfRecord;
  selected: string;
}
const markerProperties: Readonly<Record<MarkerKind, string>> = {
  triangle: 'TR',
  square: 'SQ',
  circle: 'CR',
  cross: 'MA',
  label: 'LB',
};

// No authored data is retained by a closed handle; live access is guarded below.
const disposedRecord: SgfRecord = Object.freeze({ games: Object.freeze([]) });

export class RecordController {
  #record: SgfRecord;
  #recordGeneration = 0;
  #selected: string;
  #index: RecordIndex;
  #rules: Partial<RulePolicy> | undefined;
  #limits: Partial<SgfLimits>;
  #baselineRecord: SgfRecord;
  #baselineContent: RecordContentCache = new WeakMap();
  #validation: RecordValidation;
  #navigation: RecordNavigation;
  #intent: symbol | undefined;
  #dirty = false;
  #undo: EditEntry[] = [];
  #redo: EditEntry[] = [];
  #group = false;
  #groupToken: symbol | undefined;
  #groupRecorded = false;
  #listeners = new Set<(state: ControllerState) => void>();
  #notifications: ControllerState[] = [];
  #snapshot: ControllerState | undefined;
  #notifying = false;
  #disposed = false;
  #nodeSequence = 0;
  #strokeSequence = 0;
  #ticketSequence = 0;
  #lastAcknowledged = 0;
  #tickets = new Map<number, { record: SgfRecord }>();
  #commentPreviews = new WeakSet<CommentBatchPreview>();
  #imports: RecordImports;

  constructor(options: ControllerOptions = {}) {
    this.#rules = options.rules ? Object.freeze({ ...options.rules }) : undefined;
    this.#limits = Object.freeze({ ...options.limits });
    this.#validation = new RecordValidation(this.#limits);
    this.#imports = new RecordImports(this.#limits);
    const input = options.sgf ?? `(;FF[4]GM[1]CA[UTF-8]SZ[${options.size ?? 19}])`;
    const parsed =
      typeof input === 'string' ? parseSgf(input, this.#limits) : decodeSgf(input, this.#limits);
    if (!parsed.ok) throw new Error(parsed.diagnostics.map((item) => item.message).join('; '));
    this.#record = parsed.record;
    this.#selected = parsed.record.games[0]!.id;
    this.#index = indexRecord(this.#record);
    this.#navigation = new RecordNavigation(this.#index, this.#rules);
    this.#baselineRecord = this.#record;
    controllerImports.set(this, this.#imports);
    documentForks.set(this, (sequence) => {
      this.#assertLive();
      const stage = new RecordController();
      stage.#rules = this.#rules;
      stage.#nodeSequence = sequence;
      stage.#replaceRecord(this.#record, this.#selected, this.#baselineRecord);
      return stage;
    });
    this.getState();
  }

  #assertLive(): void {
    if (this.#disposed) throw new Error('RecordController is disposed');
  }
  getState(): ControllerState {
    this.#assertLive();
    if (this.#snapshot) return this.#snapshot;
    return (this.#snapshot = this.#state(this.#selected));
  }
  /** Inspect another node without navigation, editing or subscriber notifications. */
  inspectNode(id: string): ControllerState | null {
    this.#assertLive();
    if (!this.#index.nodes.has(id)) return null;
    return id === this.#selected ? this.getState() : this.#state(id);
  }
  /** Locate an existing node without replaying a position or navigating. */
  locateNode(id: string): RecordLocator | null {
    this.#assertLive();
    return this.#navigation.locate(id);
  }
  #state(id: string): ControllerState {
    const node = this.#index.nodes.get(id)!;
    const requested = this.#navigation.resolve(id);
    const { path, position } = requested;
    const values = node.properties.BPN;
    let strokes: readonly Stroke[];
    // Reuse only SDK-owned immutable ink in the existing eight requested slots.
    // C-only edits retain positions but may replace the node's property arrays.
    if (values) {
      if (!requested.ink || requested.ink.values !== values)
        requested.ink = { values, strokes: decodeStrokes(values, position) };
      strokes = requested.ink.strokes;
    } else strokes = decodeStrokes(values, position);
    const markers: Marker[] = [];
    for (const [kind, key] of Object.entries(markerProperties) as [MarkerKind, string][]) {
      for (const value of node.properties[key] ?? []) {
        if (kind === 'label')
          markers.push(
            Object.freeze({
              kind,
              point: pointFromSgf(value.slice(0, 2), position.width, position.height),
              label: value.slice(3),
            }),
          );
        else
          for (const point of expandSgfPoints(value, position.width, position.height)) {
            markers.push(Object.freeze({ kind, point: Object.freeze(point) }));
          }
      }
    }
    const connections: Connection[] = [];
    for (const [kind, key] of [
      ['line', 'LN'],
      ['arrow', 'AR'],
    ] as const) {
      for (const value of node.properties[key] ?? [])
        connections.push(
          Object.freeze({
            kind,
            from: pointFromSgf(value.slice(0, 2), position.width, position.height),
            to: pointFromSgf(value.slice(3), position.width, position.height),
          }),
        );
    }
    const state = Object.freeze({
      record: this.#record,
      node,
      position,
      path,
      gameIndex: this.#index.games.get(id)!,
      dirty: this.#dirty,
      recordGeneration: this.#recordGeneration,
      canUndo: this.#undo.length > 0,
      canRedo: this.#redo.length > 0,
      markers: Object.freeze(markers),
      connections: Object.freeze(connections),
      strokes,
    });
    rememberSnapshotNodes(state, this.#index);
    return state;
  }
  subscribe(listener: (state: ControllerState) => void): () => void {
    this.#assertLive();
    this.#listeners.add(listener);
    try {
      listener(this.getState());
    } catch (error) {
      this.#listeners.delete(listener);
      throw error;
    }
    return () => {
      this.#listeners.delete(listener);
    };
  }
  #notify(): void {
    this.#intent = undefined;
    this.#snapshot = undefined;
    this.#notifications.push(this.getState());
    if (this.#notifying) return;
    this.#notifying = true;
    try {
      while (this.#notifications.length) {
        const state = this.#notifications.shift()!;
        for (const listener of [...this.#listeners]) {
          if (!this.#listeners.has(listener)) continue;
          try {
            listener(state);
          } catch {
            console.error('Banora state listener failed');
          }
        }
      }
    } finally {
      this.#notifying = false;
    }
  }
  #reindex(commentOnly = false, prepared?: RecordIndex, positions?: RecordPositionCache): void {
    if (commentOnly) refreshCommentIndex(this.#index, this.#record);
    else {
      this.#index = prepared ?? indexRecord(this.#record);
      this.#navigation.clear();
      this.#navigation = new RecordNavigation(this.#index, this.#rules, positions);
    }
  }
  #refreshDirty(): void {
    this.#dirty = !sameRecordContent(this.#record, this.#baselineRecord, this.#baselineContent);
  }
  beginEditGroup(): () => void {
    this.#assertLive();
    this.endEditGroup();
    this.#group = true;
    const token = (this.#groupToken = Symbol('edit-group'));
    return () => {
      if (this.#groupToken === token) this.endEditGroup();
    };
  }
  endEditGroup(): void {
    this.#group = false;
    this.#groupRecorded = false;
    this.#groupToken = undefined;
  }

  #newNodeId(): string {
    let id: string;
    do {
      id = `e${++this.#nodeSequence}`;
    } while (this.#index.nodes.has(id));
    return id;
  }
  #editCurrent(state: ControllerState): boolean {
    this.#assertLive();
    return (
      this.#record === state.record &&
      this.#selected === state.node.id &&
      this.#recordGeneration === state.recordGeneration
    );
  }
  #edit(
    replacement: SgfNode,
    selected = this.#selected,
    target = this.#selected,
    options: EditOptions = {},
  ): CommandResult {
    const path = this.#navigation.path(target);
    let updated = replacement;
    for (let i = path.length - 2; i >= 0; i--) {
      const parent = this.#index.nodes.get(path[i]!)!;
      updated = replaceRecordChildren(
        parent,
        parent.children.map((child) => (child.id === path[i + 1] ? updated : child)),
      );
    }
    const game = this.#index.games.get(target)!;
    const candidate = Object.freeze({
      games: Object.freeze(
        this.#record.games.map((root, index) => (index === game ? updated : root)),
      ),
    });
    const diagnostics = this.#validation.validate(
      this.#record,
      this.#index,
      candidate,
      options.commentOnly
        ? [{ nodeId: target, after: replacement.properties.C?.[0] ?? '' }]
        : undefined,
      options.gameInfoOnly
        ? { before: this.#index.nodes.get(target)!, after: replacement }
        : undefined,
    );
    if (diagnostics) return { ok: false, reason: 'limit', diagnostics };
    return this.#commit(candidate, selected, options);
  }
  /** Commit only a candidate already validated by this controller. */
  #commit(candidate: SgfRecord, selected: string, options: EditOptions = {}): CommandResult {
    // Rejected candidates must leave the active comment session intact.
    if (!options.grouped) this.endEditGroup();
    if (!this.#group || !this.#groupRecorded) {
      this.#undo.push({ record: this.#record, selected: this.#selected });
      if (this.#undo.length > 100) this.#undo.shift();
      this.#groupRecorded = true;
    }
    this.#redo = [];
    if (options.commentOnly) inheritCommentNumbering(this.#record, candidate);
    this.#record = candidate;
    this.#selected = selected;
    if (options.gameInfoOnly) {
      // Replay does not read game information. Subscribers still see the new root
      // and invalidate any scoring or analysis state that depends on komi.
      const root = candidate.games[this.#index.games.get(selected)!]!;
      this.#index.nodes.set(root.id, root);
    } else this.#reindex(options.commentOnly);
    this.#refreshDirty();
    this.#notify();
    return { ok: true };
  }

  /** Warm a position without selecting it. A missing or superseded record returns null. */
  async preparePositionAsync(
    id: string,
    { signal }: { signal?: AbortSignal } = {},
  ): Promise<Position | null> {
    this.#assertLive();
    const record = this.#record,
      navigation = this.#navigation;
    const current = () =>
      !this.#disposed && this.#record === record && this.#navigation === navigation;
    const position = await navigation.prepare(id, current, signal);
    signal?.throwIfAborted();
    return current() ? position : null;
  }

  /** Preserve the current selection until replay completes. The latest navigation wins. */
  async goToAsync(id: string, { signal }: { signal?: AbortSignal } = {}): Promise<CommandResult> {
    this.#assertLive();
    signal?.throwIfAborted();
    if (!this.#index.nodes.has(id)) return { ok: false, reason: 'node-not-found' };
    const intent = (this.#intent = Symbol());
    const current = () => !this.#disposed && this.#intent === intent;
    try {
      const position = await this.#navigation.prepare(id, current, signal);
      signal?.throwIfAborted();
      if (!position || !current()) return { ok: false, reason: 'stale-preview' };
      return this.goTo(id);
    } finally {
      if (this.#intent === intent) this.#intent = undefined;
    }
  }

  goTo(id: string): CommandResult {
    this.#intent = undefined;
    this.#assertLive();
    if (!this.#index.nodes.has(id)) return { ok: false, reason: 'node-not-found' };
    this.endEditGroup();
    if (this.#selected === id) return { ok: true };
    this.#selected = id;
    this.#notify();
    return { ok: true };
  }
  previous(): CommandResult {
    this.#assertLive();
    const parent = this.#index.parents.get(this.#selected);
    return parent ? this.goTo(parent) : { ok: false, reason: 'node-not-found' };
  }
  next(variation = 0): CommandResult {
    this.#assertLive();
    const next = this.#index.nodes.get(this.#selected)!.children[variation];
    return next ? this.goTo(next.id) : { ok: false, reason: 'node-not-found' };
  }
  play(point: Point | null): CommandResult {
    this.#assertLive();
    const state = this.getState();
    const result = point ? play(state.position, point) : pass(state.position);
    if (!result.ok) return result;
    const key = sgfColor(state.position.toPlay);
    const value = point ? pointToSgf(point) : '';
    const children = state.node.children;
    const existing =
      children.find((child) => child.properties[key]?.[0] === value) ??
      (point === null && isSgfPass('tt', state.position.width, state.position.height)
        ? children.find((child) => child.properties[key]?.[0] === 'tt')
        : undefined);
    if (!this.#editCurrent(state)) return { ok: false, reason: 'stale-preview' };
    if (existing) return this.goTo(existing.id);
    if (this.#index.nodes.size >= (this.#limits.maxNodes ?? 50_000))
      return { ok: false, reason: 'limit' };
    const id = this.#newNodeId();
    const child = createSgfNode(id, { [key]: [value] });
    return this.#edit(
      createSgfNode(
        state.node.id,
        state.node.properties,
        [...children, child],
        state.node.rawProperties,
      ),
      id,
    );
  }
  /** Mutually exclusive SGF move annotations; targeting another node preserves selection. */
  setMoveAssessment(assessment: MoveAssessment | null, nodeId = this.#selected): CommandResult {
    this.#assertLive();
    if (assessment !== null && assessment !== 'good' && assessment !== 'bad')
      return { ok: false, reason: 'invalid-annotation' };
    const node = this.#index.nodes.get(nodeId);
    if (!node) return { ok: false, reason: 'node-not-found' };
    if (!node.properties.B && !node.properties.W) return { ok: false, reason: 'invalid-edit' };
    const properties = { ...node.properties };
    for (const key of ['TE', 'BM', 'DO', 'IT']) delete properties[key];
    if (assessment) properties[assessment === 'good' ? 'TE' : 'BM'] = ['1'];
    if (
      ['TE', 'BM', 'DO', 'IT'].every(
        (key) => JSON.stringify(properties[key]) === JSON.stringify(node.properties[key]),
      )
    )
      return { ok: true };
    return this.#edit(
      createSgfNode(node.id, properties, node.children, node.rawProperties),
      this.#selected,
      node.id,
    );
  }
  /** Frozen authored information from the current game root; no defaults are inserted. */
  getGameInfo(): GameInfo {
    this.#assertLive();
    return readGameInfo(this.#record.games[this.#index.games.get(this.#selected)!]!);
  }
  /** One atomic undoable root edit, preserving the selected node and all other games. */
  setGameInfo(patch: GameInfoPatch): CommandResult {
    this.#assertLive();
    const record = this.#record,
      selected = this.#selected;
    const root = this.#record.games[this.#index.games.get(this.#selected)!]!;
    const result = buildGameInfo(
      root,
      patch,
      this.#limits.maxValueLength ?? DEFAULT_SGF_LIMITS.maxValueLength,
    );
    if (!result.ok) return result;
    this.#assertLive();
    if (this.#record !== record || this.#selected !== selected)
      return { ok: false, reason: 'stale-preview' };
    if (result.node === root) return { ok: true };
    return this.#edit(result.node, selected, root.id, { gameInfoOnly: true });
  }
  setComment(comment: string): CommandResult {
    this.#assertLive();
    comment = normalizeComment(comment);
    if (comment.length > (this.#limits.maxValueLength ?? 65_536))
      return { ok: false, reason: 'limit' };
    const node = this.#index.nodes.get(this.#selected)!;
    if ((node.properties.C?.[0] ?? '') === comment) return { ok: true };
    return this.#edit(replaceComment(node, comment), this.#selected, this.#selected, {
      grouped: true,
      commentOnly: true,
    });
  }
  /** Construct a validated preview without edits, navigation, notifications or export acknowledgment. */
  previewComments(
    changes: readonly CommentChange[],
  ):
    | { readonly ok: true; readonly preview: CommentBatchPreview }
    | Extract<CommandResult, { ok: false }> {
    this.#assertLive();
    try {
      const source = this.#record;
      const preview = buildCommentBatch(source, changes, () => {
        this.#assertLive();
        if (this.#record !== source) throw new CommentBatchError('stale-preview');
        return this.#index;
      });
      if (preview.edits.length) {
        const diagnostics = this.#validation.validate(
          this.#record,
          this.#index,
          preview.record,
          preview.edits,
        );
        if (diagnostics) return { ok: false, reason: 'limit', diagnostics };
      }
      this.#commentPreviews.add(preview);
      return Object.freeze({ ok: true, preview });
    } catch (error) {
      if (error instanceof CommentBatchError) return { ok: false, reason: error.reason };
      throw error;
    }
  }
  /** Apply a preview from this controller only while its source is still current. */
  applyComments(preview: CommentBatchPreview): CommandResult {
    this.#assertLive();
    if (!preview || !this.#commentPreviews.has(preview))
      return { ok: false, reason: 'invalid-edit' };
    if (preview.source !== this.#record) return { ok: false, reason: 'stale-preview' };
    if (!preview.edits.length) return { ok: true };
    return this.#commit(preview.record, this.#selected, { commentOnly: true });
  }
  /** Apply a checked bounded batch as one notification and Undo unit. */
  setComments(changes: readonly CommentChange[]): CommandResult {
    const result = this.previewComments(changes);
    return result.ok ? this.applyComments(result.preview) : result;
  }
  removeBranch(id = this.#selected): CommandResult {
    this.#assertLive();
    if (!this.#index.nodes.has(id)) return { ok: false, reason: 'node-not-found' };
    const parentId = this.#index.parents.get(id);
    if (!parentId) return { ok: false, reason: 'invalid-edit' };
    const parent = this.#index.nodes.get(parentId)!;
    const selected = this.#navigation.path(this.#selected).includes(id) ? parentId : this.#selected;
    return this.#edit(
      createSgfNode(
        parent.id,
        parent.properties,
        parent.children.filter((child) => child.id !== id),
        parent.rawProperties,
      ),
      selected,
      parentId,
    );
  }
  reorderBranch(id: string, index: number): CommandResult {
    this.#assertLive();
    const node = this.#index.nodes.get(id);
    if (!node) return { ok: false, reason: 'node-not-found' };
    const parentId = this.#index.parents.get(id);
    if (!parentId) return { ok: false, reason: 'invalid-edit' };
    const parent = this.#index.nodes.get(parentId)!;
    if (!Number.isInteger(index) || index < 0 || index >= parent.children.length)
      return { ok: false, reason: 'invalid-edit' };
    if (parent.children[index]!.id === id) return { ok: true };
    const children = parent.children.filter((child) => child.id !== id);
    children.splice(index, 0, node);
    return this.#edit(
      createSgfNode(parent.id, parent.properties, children, parent.rawProperties),
      this.#selected,
      parentId,
    );
  }
  setSetup(stones: readonly SetupStone[], toPlay?: Color): CommandResult {
    this.#assertLive();
    const state = this.getState();
    const validated = setup(state.position, stones, toPlay);
    if (!validated.ok) return validated;
    if (!stones.length && toPlay === undefined) return { ok: true };
    const append = !!(state.node.properties.B || state.node.properties.W);
    const properties = append
      ? ({} as Record<string, readonly string[]>)
      : { ...state.node.properties };
    const points = new Map<string, Color | null>();
    for (const [key, color] of [
      ['AB', 'black'],
      ['AW', 'white'],
      ['AE', null],
    ] as const) {
      for (const value of properties[key] ?? [])
        for (const point of expandSgfPoints(value, state.position.width, state.position.height))
          points.set(pointToSgf(point), color);
      delete properties[key];
    }
    let changed = append || (toPlay !== undefined && properties.PL?.[0] !== sgfColor(toPlay));
    for (const stone of stones) {
      const point = pointToSgf(stone);
      if (points.get(point) !== stone.color) changed = true;
      points.set(point, stone.color);
    }
    if (!this.#editCurrent(state)) return { ok: false, reason: 'stale-preview' };
    if (!changed) return { ok: true };
    for (const [key, color] of [
      ['AB', 'black'],
      ['AW', 'white'],
      ['AE', null],
    ] as const) {
      const values = [...points]
        .filter(([, placed]) => placed === color)
        .map(([point]) => point)
        .sort();
      if (values.length) properties[key] = values;
    }
    if (toPlay !== undefined) properties.PL = [sgfColor(toPlay)];
    if (!append)
      return this.#edit(
        createSgfNode(state.node.id, properties, state.node.children, state.node.rawProperties),
      );
    const child = createSgfNode(this.#newNodeId(), properties);
    return this.#edit(
      createSgfNode(
        state.node.id,
        state.node.properties,
        [...state.node.children, child],
        state.node.rawProperties,
      ),
      child.id,
    );
  }
  setConnection(from: Point, to: Point, kind: ConnectionKind, present = true): CommandResult {
    this.#assertLive();
    const state = this.getState();
    if (
      !isOnBoard(state.position, from) ||
      !isOnBoard(state.position, to) ||
      (from.x === to.x && from.y === to.y) ||
      !['line', 'arrow'].includes(kind)
    )
      return { ok: false, reason: 'invalid-annotation' };
    const key = kind === 'line' ? 'LN' : 'AR';
    const canonical = (value: string) =>
      kind === 'line' ? value.split(':').sort().join(':') : value;
    const target = canonical(`${pointToSgf(from)}:${pointToSgf(to)}`);
    if (!this.#editCurrent(state)) return { ok: false, reason: 'stale-preview' };
    const existing = state.node.properties[key] ?? [];
    const contained = existing.some((value) => canonical(value) === target);
    if (contained === present) return { ok: true };
    const values = present
      ? [...existing, target]
      : existing.filter((value) => canonical(value) !== target);
    const properties = { ...state.node.properties };
    if (values.length) properties[key] = values;
    else delete properties[key];
    return this.#edit(
      createSgfNode(state.node.id, properties, state.node.children, state.node.rawProperties),
    );
  }
  addStroke(points: readonly Point[], style: StrokeStyle = {}): CommandResult {
    this.#assertLive();
    const state = this.getState();
    if (!Array.isArray(points)) return { ok: false, reason: 'invalid-annotation' };
    if (
      state.strokes.length >= strokeLimits.strokes ||
      state.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0) + points.length >
        strokeLimits.pointsPerNode
    )
      return { ok: false, reason: 'limit' };
    let id: string;
    do {
      id = `ink${++this.#strokeSequence}`;
    } while (state.strokes.some((stroke) => stroke.id === id));
    let stroke: Stroke;
    try {
      stroke = createStroke(id, points, state.position, style);
    } catch {
      return { ok: false, reason: 'invalid-annotation' };
    }
    if (!this.#editCurrent(state)) return { ok: false, reason: 'stale-preview' };
    const properties = {
      ...state.node.properties,
      BPN: [...(state.node.properties.BPN ?? []), encodeStroke(stroke)],
    };
    return this.#edit(
      createSgfNode(state.node.id, properties, state.node.children, state.node.rawProperties),
    );
  }
  removeStroke(id: string): CommandResult {
    this.#assertLive();
    const state = this.getState();
    const index = state.strokes.findIndex((stroke) => stroke.id === id);
    if (index < 0) return { ok: true };
    return this.#removeStrokes(index);
  }
  clearStrokes(): CommandResult {
    this.#assertLive();
    if (!this.getState().strokes.length) return { ok: true };
    return this.#removeStrokes();
  }
  #removeStrokes(index?: number): CommandResult {
    const node = this.getState().node;
    const properties = { ...node.properties };
    const raw = { ...node.rawProperties };
    for (const fields of [properties, raw]) {
      const kept = index === undefined ? undefined : fields.BPN?.filter((_, i) => i !== index);
      if (kept?.length) fields.BPN = kept;
      else delete fields.BPN;
    }
    return this.#edit(createSgfNode(node.id, properties, node.children, raw));
  }
  setMarker(point: Point, kind: MarkerKind | null, label = 'A'): CommandResult {
    this.#assertLive();
    const state = this.getState();
    if (
      !isOnBoard(state.position, point) ||
      (kind !== null && !Object.hasOwn(markerProperties, kind)) ||
      label.length > (this.#limits.maxValueLength ?? 65_536) ||
      (kind === 'label' && !label.length)
    ) {
      return { ok: false, reason: 'invalid-annotation' };
    }
    label = label.replace(/[\r\n\t\v\f]/g, ' ');
    const existing = state.markers.filter(
      (marker) => marker.point.x === point.x && marker.point.y === point.y,
    );
    if (
      (kind === null && !existing.length) ||
      (existing.length === 1 &&
        existing[0]!.kind === kind &&
        (kind !== 'label' || existing[0]!.label === label))
    )
      return { ok: true };
    const properties = { ...state.node.properties };
    const target = pointToSgf(point);
    if (!this.#editCurrent(state)) return { ok: false, reason: 'stale-preview' };
    for (const [markerKind, key] of Object.entries(markerProperties)) {
      const values = properties[key] ?? [];
      const filtered =
        markerKind === 'label'
          ? values.filter((value) => value.slice(0, 2) !== target)
          : values
              .flatMap((value) =>
                expandSgfPoints(value, state.position.width, state.position.height).map(pointToSgf),
              )
              .filter((value) => value !== target);
      if (filtered.length) properties[key] = filtered;
      else delete properties[key];
    }
    if (kind !== null) {
      const key = markerProperties[kind];
      properties[key] = [
        ...(properties[key] ?? []),
        kind === 'label' ? `${target}:${label.replace(/[\r\n\t\v\f]/g, ' ')}` : target,
      ];
    }
    if (JSON.stringify(properties) === JSON.stringify(state.node.properties)) return { ok: true };
    return this.#edit(
      createSgfNode(state.node.id, properties, state.node.children, state.node.rawProperties),
    );
  }
  undo(): CommandResult {
    this.#assertLive();
    const entry = this.#undo.pop();
    if (!entry) return { ok: false, reason: 'no-history' };
    this.endEditGroup();
    this.#redo.push({ record: this.#record, selected: this.#selected });
    this.#record = entry.record;
    this.#selected = entry.selected;
    this.#reindex();
    this.#refreshDirty();
    this.#notify();
    return { ok: true };
  }
  redo(): CommandResult {
    this.#assertLive();
    const entry = this.#redo.pop();
    if (!entry) return { ok: false, reason: 'no-history' };
    this.endEditGroup();
    this.#undo.push({ record: this.#record, selected: this.#selected });
    this.#record = entry.record;
    this.#selected = entry.selected;
    this.#reindex();
    this.#refreshDirty();
    this.#notify();
    return { ok: true };
  }
  loadSgf(
    input: string | Uint8Array,
    options: { discardChanges?: boolean; locator?: RecordLocator } = {},
  ): CommandResult {
    const prepared = this.prepareImport(input, options);
    return prepared.ok ? this.applyImport(prepared.preview, options) : prepared;
  }
  /** Validate once under this controller's limits before asking the host for replacement approval. */
  prepareImport(
    input: string | Uint8Array,
    options: { locator?: RecordLocator } = {},
  ): ImportPreparation {
    this.#assertLive();
    return this.#imports.prepare(input, options.locator);
  }
  /** Decode byte input in the SDK's browser worker when available. The preview still requires approval. */
  async prepareImportAsync(
    input: Uint8Array,
    options: { locator?: RecordLocator; signal?: AbortSignal } = {},
  ): Promise<ImportPreparation> {
    this.#assertLive();
    return this.#imports.prepareAsync(input, options);
  }
  /** Apply an issued immutable preview without parsing again. Imports invalidate every older preview. */
  applyImport(
    preview: RecordImportPreview,
    options: { discardChanges?: boolean } = {},
  ): CommandResult {
    this.#assertLive();
    if (!this.#imports.owns(preview)) return { ok: false, reason: 'stale-preview' };
    if (this.#dirty && !options.discardChanges) return { ok: false, reason: 'unsaved-changes' };
    this.#replaceRecord(preview.record, preview.node.id, preview.record);
    return { ok: true };
  }

  #replaceRecord(
    record: SgfRecord,
    selected: string,
    baseline: SgfRecord,
    recovery?: {
      rules: RulePolicy;
      positions: RecordPositionCache;
      serialized?: readonly [string, string];
      dirty?: boolean;
      index?: RecordIndex;
    },
  ): void {
    this.endEditGroup();
    this.#record = record;
    this.#recordGeneration++;
    this.#selected = selected;
    if (recovery) this.#rules = recovery.rules;
    this.#imports.invalidate();
    this.#undo = [];
    this.#redo = [];
    this.#tickets.clear();
    this.#baselineRecord = baseline;
    this.#baselineContent = new WeakMap();
    this.#validation.clear();
    this.#reindex(false, recovery?.index, recovery?.positions);
    if (recovery) {
      if (recovery.serialized) {
        this.#validation.rememberSerialized(record, recovery.serialized[0]);
        if (baseline !== record)
          this.#validation.rememberSerialized(baseline, recovery.serialized[1]);
      }
    }
    if (recovery?.dirty === undefined) this.#refreshDirty();
    else this.#dirty = recovery.dirty;
    this.#notify();
  }
  /** Portable recovery data; creating a checkpoint never acknowledges an SGF export. */
  createCheckpoint(): RecordCheckpoint {
    this.#assertLive();
    const state = this.getState();
    const selection = recordLocatorFor(this.#record, state.gameIndex, state.path);
    if (!selection) throw new RangeError('Record exceeds the portable checkpoint envelope.');
    const checkpoint: RecordCheckpoint = Object.freeze({
      schemaVersion: 'banora.checkpoint/v1',
      sgf: this.#validation.serialize(this.#record),
      baselineSgf: this.#validation.serialize(this.#baselineRecord),
      selection,
      rules: state.position.rules,
    });
    if (!matches(checkpoint, CHECKPOINT_SCHEMA))
      throw new RangeError('Record exceeds the portable checkpoint envelope.');
    return checkpoint;
  }
  /** Validate before replacement; restored history begins a new session. */
  loadCheckpoint(input: unknown, options: { discardChanges?: boolean } = {}): CommandResult {
    this.#assertLive();
    const positions = new RecordPositionCache();
    const parsed = prepareRecordCheckpoint(input, this.#limits, positions);
    if (!parsed.ok)
      return { ok: false, reason: 'invalid-checkpoint', diagnostics: parsed.diagnostics };
    if (this.#dirty && !options.discardChanges) return { ok: false, reason: 'unsaved-changes' };
    this.#replaceRecord(parsed.record, parsed.node.id, parsed.baseline, {
      rules: parsed.value.rules,
      positions,
    });
    return { ok: true };
  }
  /** Prepare a checkpoint in the SDK's worker when available, without changing the board. */
  prepareCheckpointAsync(
    input: unknown,
    options: { signal?: AbortSignal } = {},
  ): Promise<CheckpointPreparation> {
    this.#assertLive();
    return this.#imports.prepareCheckpointAsync(input, options.signal);
  }
  /** Apply a live controller-owned preview after the host approves replacement. */
  applyCheckpoint(
    preview: RecordCheckpointPreview,
    options: { discardChanges?: boolean } = {},
  ): CommandResult {
    this.#assertLive();
    const prepared = this.#imports.checkpoint(preview);
    if (!prepared) return { ok: false, reason: 'stale-preview' };
    if (this.#dirty && !options.discardChanges) return { ok: false, reason: 'unsaved-changes' };
    this.#replaceRecord(prepared.record, prepared.node.id, prepared.baseline, {
      rules: prepared.value.rules,
      positions: prepared.positions,
      serialized: prepared.serialized,
      dirty: prepared.dirty,
      index: prepared.index,
    });
    return { ok: true };
  }
  prepareExport(): ExportTicket {
    this.#assertLive();
    const id = ++this.#ticketSequence;
    this.#tickets.set(id, { record: this.#record });
    if (this.#tickets.size > 8) this.#tickets.delete(this.#tickets.keys().next().value!);
    return Object.freeze({ id, text: this.#validation.serialize(this.#record) });
  }
  acknowledgeExport(id: number): CommandResult {
    this.#assertLive();
    const baseline = this.#tickets.get(id);
    if (baseline === undefined || id <= this.#lastAcknowledged)
      return { ok: false, reason: 'invalid-export' };
    this.#baselineRecord = baseline.record;
    this.#baselineContent = new WeakMap();
    this.#lastAcknowledged = id;
    for (const key of this.#tickets.keys()) if (key <= id) this.#tickets.delete(key);
    this.#refreshDirty();
    this.#notify();
    return { ok: true };
  }
  cancelExport(id: number): void {
    this.#assertLive();
    this.#tickets.delete(id);
  }
  dispose(): void {
    this.#disposed = true;
    this.#imports.dispose();
    controllerImports.delete(this);
    this.endEditGroup();
    this.#snapshot = undefined;
    this.#listeners.clear();
    this.#notifications = [];
    this.#tickets.clear();
    this.#navigation.clear();
    this.#baselineContent = new WeakMap();

    this.#validation.clear();
    this.#record = disposedRecord;
    this.#baselineRecord = disposedRecord;
    this.#undo = [];
    this.#redo = [];
    this.#index.nodes.clear();
    this.#index.parents.clear();
    this.#index.games.clear();
  }
}
