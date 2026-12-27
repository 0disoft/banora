import { getRuleProfile } from './rules.js';
import type { DocumentSession, DocumentSnapshot } from './document.js';
import { revisionSource } from './revision-source.js';
import type { ControllerState, RecordController } from './controller.js';
import type { Color, Point } from './core.js';
import { cachedAnalysisContext } from './analysis-context.js';
import { providerSnapshot, settingsSnapshot } from './analysis-provider.js';
import { analysisRequestLimits } from './analysis-request.js';
import { normalizeAnalysisResult } from './analysis-result.js';
import { AnalysisWork, completeAnalysis } from './analysis-work.js';
import type {
  AnalysisCancellation,
  AnalysisContext,
  AnalysisProvider,
  AnalysisRequest,
  AnalysisRequestOptions,
  AnalysisResult,
  AnalysisSettings,
} from './analysis-types.js';
import { pointToSgf, recordLocatorFor } from './sgf.js';
import type { RecordLocator, SgfNode } from './sgf.js';

export const ANALYSIS_REVIEW_LIMITS = Object.freeze({
  positions: 512,
  nodes: 2048,
  bytes: 16 * 1024 * 1024,
  concurrency: 2,
});
const schema = 'banora.analysis-review/v1';
const progressSchema = 'banora.analysis-review-progress/v1';
const digestPattern = /^[a-f0-9]{64}$/;
const fingerprintBatchSize = 16;
const verifyArchive = Symbol('verify analysis review archive');

/** Validate an attached archive without retaining a second copy of its analysis rows. */
export function validateAnalysisReviewArchive(
  controller: RecordController,
  settings: AnalysisSettings,
  text: string,
): Promise<void> {
  return AnalysisReview[verifyArchive](controller, settings, text);
}

/**
 * Locate individual rows in the archive emitted by #serialize. JSON.parse
 * still validates the header and each row. Other layouts use the full reader.
 */
function savedReviewRows(text: string) {
  if (!text.startsWith('{"schemaVersion":"banora.analysis-review/v1",') || !text.endsWith(']}'))
    return;
  const key = ',"rows":[';
  const boundary = text.indexOf(key);
  if (boundary < 0) return;
  let header: ReturnType<typeof JSON.parse>;
  try {
    header = JSON.parse(text.slice(0, boundary) + '}');
  } catch {
    return;
  }
  const end = text.length - 2;
  const spans: [start: number, end: number][] = [];
  let row = boundary + key.length;
  let depth = 0;
  let quoted = false;
  for (let index = row; index < end; index++) {
    const ch = text.charCodeAt(index);
    if (quoted) {
      if (ch === 92) index++;
      else if (ch === 34) quoted = false;
    } else if (ch === 34) quoted = true;
    else if (ch === 123 || ch === 91) depth++;
    else if (ch === 125 || ch === 93) {
      if (!depth) return;
      depth--;
    } else if (ch === 44 && !depth) {
      spans.push([row, index]);
      if (spans.length >= ANALYSIS_REVIEW_LIMITS.positions) return;
      row = index + 1;
    }
  }
  if (quoted || depth) return;
  if (row !== end || spans.length) spans.push([row, end]);
  return {
    header,
    length: spans.length,
    read(index: number) {
      const [start, end] = spans[index]!;
      return JSON.parse(text.slice(start, end));
    },
  };
}

/** A host supplies hashes of the actual executable, model, and configuration. */
export interface AnalysisEngineIdentity {
  readonly engine: string;
  readonly executableSha256: string;
  readonly modelSha256: string;
  readonly configSha256: string;
}
export function parseAnalysisEngineIdentity(value: unknown): AnalysisEngineIdentity {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('Invalid analysis engine identity');
  const { engine, executableSha256, modelSha256, configSha256 } = value as AnalysisEngineIdentity;
  if (
    typeof engine !== 'string' ||
    !/^[A-Za-z0-9._-]{1,64}$/.test(engine) ||
    [executableSha256, modelSha256, configSha256].some(
      (hash) => typeof hash !== 'string' || !digestPattern.test(hash),
    )
  )
    throw new TypeError('Invalid analysis engine identity');
  return Object.freeze({ engine, executableSha256, modelSha256, configSha256 });
}

export interface AnalysisReviewPosition {
  readonly nodeId: string;
  readonly moveNumber: number;
  /** The graph must not connect this point to the previous setup epoch. */
  readonly breakBefore: boolean;
  readonly status: 'queued' | 'running' | 'ready' | 'error' | 'gap';
  readonly result?: AnalysisResult;
  readonly origin?: 'live' | 'cache' | 'file';
}

export interface AnalysisReviewComparison {
  readonly move: AnalysisReviewMove;
  readonly played: AnalysisResult['candidates'][number] | null;
  readonly recommended: AnalysisResult['candidates'][number] | null;
}

export interface AnalysisReviewMove {
  readonly positionIndex: number | null;
  readonly moveNumber: number;
  readonly color: Color;
  readonly scoreLoss: number | null;
  readonly unavailable?: 'candidate-missing' | 'incomplete' | 'unsupported';
  readonly alternative?: readonly (Point | null)[];
}

export const ANALYSIS_REVIEW_MEASUREMENT_LIMITS = Object.freeze({
  maxVisits: 64,
  entries: 32,
  bytes: 16384,
});
const measurementSchema = 'banora.analysis-review-measurements/v1';
export interface AnalysisReviewMoveProvider extends AnalysisProvider {
  analyzeMove(
    request: AnalysisRequest,
    cancellation: AnalysisCancellation,
    move: Point | null,
  ): Promise<unknown>;
}
export interface AnalysisReviewMeasurement {
  readonly positionIndex: number;
  readonly fingerprint: string;
  readonly playedScore: number;
  readonly referenceScore: number;
  readonly scoreLoss: number;
  readonly maxVisits: number;
}

const sameMove = (a: Point | null, b: Point | null) =>
  a === null || b === null ? a === b : a.x === b.x && a.y === b.y;

export interface AnalysisReviewProgressUpdate {
  readonly index: number;
  readonly text: string;
  /** Extra UTF-8 bytes when this row replaces its empty row in the progress file. */
  readonly bytesAdded: number;
}

const hasSetup = (node: SgfNode) =>
  Boolean(node.properties.PL || node.properties.AB || node.properties.AW || node.properties.AE);

function contextFields(context: AnalysisContext, moves: AnalysisContext['moves'] | string) {
  const { initial, position, profile, scoring, komi, handicap } = context;
  return [
    initial.width,
    initial.height,
    initial.board,
    initial.toPlay,
    initial.rules,
    initial.captures,
    initial.passPrisoners,
    initial.previousBoard,
    initial.consecutivePasses,
    position.board,
    position.toPlay,
    position.captures,
    position.passPrisoners,
    profile,
    scoring,
    komi,
    handicap,
    moves,
  ];
}

function contextSignature(context: AnalysisContext): string {
  return JSON.stringify(contextFields(context, context.moves));
}

async function fingerprint(
  context: AnalysisContext | null,
  provenance: string,
): Promise<string | null> {
  if (!context) return null;
  const input = new TextEncoder().encode(provenance + contextSignature(context));
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', input));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function resultPayload(result: AnalysisResult) {
  return {
    root: result.root,
    candidates: result.candidates.map(({ move, rank, principalVariation, ...metrics }) => ({
      move,
      rank,
      principalVariation,
      winProbabilityBlack: metrics.winProbabilityBlack,
      scoreLeadBlack: metrics.scoreLeadBlack,
      visits: metrics.visits,
    })),
    ...(result.ownership === null ? {} : { ownership: result.ownership }),
  };
}

export interface ReviewReuseDiagnostic {
  readonly index: number;
  readonly outcome: 'reused' | 'pending' | 'conflict' | 'gap';
  readonly sources: readonly {
    readonly revisionId: string;
    readonly status: 'matched' | 'missing' | 'not-ready' | 'input-mismatch' | 'invalid-result';
  }[];
}

export interface ReviewSelection {
  readonly from?: number;
  readonly to?: number;
  readonly color?: Color;
  readonly indices?: readonly number[];
  readonly budget?: number;
}

export interface ReviewRunSelection extends ReviewSelection {
  readonly cache?: AnalysisReviewCache;
  readonly reuseBeforeBudget?: boolean;
}
interface CacheState {
  entries: Map<string, string>;
  bytes: number;
  generation: number;
}
const caches = new WeakMap<AnalysisReviewCache, CacheState>();

/** Only normalized live answers are admitted. Keys and payloads are bounded together. */
export class AnalysisReviewCache {
  constructor() {
    caches.set(this, { entries: new Map(), bytes: 0, generation: 0 });
  }
  get size() {
    return caches.get(this)!.entries.size;
  }
  clear() {
    const state = caches.get(this)!;
    state.entries.clear();
    state.bytes = 0;
    state.generation++;
  }
}
function remember(state: CacheState, key: string, value: string) {
  const size = (key.length + value.length) * 2;
  const limit = 16 * 1024 * 1024;
  if (size > limit) return;
  const remove = (k: string) => {
    state.bytes -= 2 * (k.length + state.entries.get(k)!.length);
    state.entries.delete(k);
  };
  if (state.entries.has(key)) remove(key);
  while (state.entries.size >= 512 || state.bytes + size > limit)
    remove(state.entries.keys().next().value!);
  state.entries.set(key, value);
  state.bytes += size;
}

let sequence = 0;

/** Explicit review over the path to the selected node and its first-child continuation. */
export class AnalysisReview {
  readonly branch: RecordLocator;
  readonly limits: AnalysisRequest['limits'];
  readonly #source: Pick<ControllerState, 'record' | 'recordGeneration'>;
  readonly #ruleText: readonly string[];
  readonly #contexts: (AnalysisContext | null)[] = [];
  readonly #rows: AnalysisReviewPosition[] = [];
  readonly #moveAtRow: (AnalysisReviewComparison | undefined)[] = [];
  #moves?: readonly AnalysisReviewMove[];
  readonly #played: (Color | undefined)[] = [];
  #engine?: AnalysisEngineIdentity;
  #providerId?: string;
  #unprovenProvider?: AnalysisProvider;
  #nextRequest = 0;
  #fingerprints?: Promise<readonly (string | null)[]>;
  readonly #id: number;
  #job?: {
    pending: Map<AnalysisWork, () => void>;
    notify: () => void;
  };

  readonly #controller: RecordController;
  #revision?: DocumentSnapshot;
  static forRevision(
    snapshot: DocumentSnapshot,
    settings: AnalysisSettings,
    options?: AnalysisRequestOptions,
    from?: RecordLocator,
  ) {
    const review = new AnalysisReview(revisionSource(snapshot).controller, settings, options, from);
    review.#revision = snapshot;
    return review;
  }
  static async openRevision(snapshot: DocumentSnapshot, settings: AnalysisSettings, text: string) {
    const review = await AnalysisReview.open(revisionSource(snapshot).controller, settings, text);
    review.#revision = snapshot;
    return review;
  }
  /** Use Studio's scoring policy and the target selection, retaining the source engine and limits. */
  static async rebaseArchive(from: DocumentSnapshot, to: DocumentSnapshot, text: string) {
    const prior = await AnalysisReview.openRevision(from, AnalysisReview.#settings(from), text);
    return prior.rebaseRevision(to, AnalysisReview.#settings(to));
  }
  static #settings(snapshot: DocumentSnapshot) {
    const rules = revisionSource(snapshot).controller.getState().position.rules;
    return {
      scoring: getRuleProfile(
        rules.passStones
          ? 'aga-area'
          : rules.suicide === 'allow'
            ? 'tromp-taylor'
            : 'japanese-territory',
      ).scoring,
    };
  }
  /** The first parent sets the engine, provider and request limits for the new review. */
  static async rebaseMerge(
    session: DocumentSession,
    revisionId: string,
    leftText: string,
    rightText: string,
    from?: RecordLocator,
  ) {
    const parents = session
      .listRevisions()
      .find((row) => row.revisionId === revisionId)?.parentRevisionIds;
    if (parents?.length !== 2) throw new TypeError('Expected a two-parent merge revision');
    const target = session.getRevision(revisionId);
    const open = (id: string, text: string) => {
      const snapshot = session.getRevision(id);
      return AnalysisReview.openRevision(snapshot, AnalysisReview.#settings(snapshot), text);
    };
    const left = await open(parents[0]!, leftText);
    const right = await open(parents[1]!, rightText);
    const review = AnalysisReview.forRevision(
      target,
      AnalysisReview.#settings(target),
      left.limits,
      from,
    );
    review.#engine = left.#engine;
    review.#providerId = left.#providerId;
    const { left: fromLeft, right: fromRight, shared, conflicts } = review.#reuseFrom(left, right);
    return {
      review,
      left: fromLeft,
      right: fromRight,
      shared,
      conflicts,
      pending: review.plan().positions,
    };
  }
  /** Immutable evidence at rebase time. Later execution and file exports do not modify it. */
  get reuseDiagnostics(): readonly ReviewReuseDiagnostic[] {
    return this.#diagnostics;
  }
  #diagnostics: readonly ReviewReuseDiagnostic[] = Object.freeze([]);
  #reuseFrom(left: AnalysisReview, right?: AnalysisReview) {
    const first = left.#candidateFor(this);
    const second = right ? right.#candidateFor(this) : undefined;
    const sources = {
      left: [] as number[],
      right: [] as number[],
      shared: [] as number[],
      conflicts: [] as number[],
    };
    const diagnostics: ReviewReuseDiagnostic[] = [];
    for (const [index, row] of this.#rows.entries()) {
      if (row.status !== 'queued') {
        diagnostics.push(Object.freeze({ index, outcome: 'gap', sources: Object.freeze([]) }));
        continue;
      }
      const one = first(index),
        two = second?.(index);
      const evidence = [
        Object.freeze({ revisionId: left.#revision!.revisionId, status: one.status }),
      ];
      if (two && right)
        evidence.push(
          Object.freeze({ revisionId: right.#revision!.revisionId, status: two.status }),
        );
      const a = one.result,
        b = two?.result;
      let outcome: ReviewReuseDiagnostic['outcome'] = 'pending';
      if (a && b && JSON.stringify(resultPayload(a)) !== JSON.stringify(resultPayload(b))) {
        sources.conflicts.push(index);
        outcome = 'conflict';
      } else {
        const result = a ?? b;
        if (result) {
          sources[a && b ? 'shared' : a ? 'left' : 'right'].push(index);
          this.#set(index, 'ready', result, right || one.origin === 'file' ? 'file' : 'cache');
          outcome = 'reused';
        }
      }
      diagnostics.push(Object.freeze({ index, outcome, sources: Object.freeze(evidence) }));
    }
    this.#diagnostics = Object.freeze(diagnostics);
    return sources;
  }
  referenceAt(index: number) {
    const row = this.#rows[index];
    return row && this.#revision ? revisionSource(this.#revision).ref(row.nodeId) : null;
  }
  get revisionId() {
    return this.#revision?.revisionId;
  }
  /** Rebind only proven rows whose stable node and complete engine input still match. */
  rebaseRevision(snapshot: DocumentSnapshot, settings: AnalysisSettings, from?: RecordLocator) {
    if (!this.#revision || this.#revision.documentId !== snapshot.documentId)
      throw new TypeError('Different review document');
    if (this.running || !this.#engine || !this.#providerId)
      throw new Error('Expected an idle review with a proven engine');
    this.#assertSource();
    const next = AnalysisReview.forRevision(snapshot, settings, this.limits, from);
    const engine = this.#engine,
      providerId = this.#providerId;
    next.#engine = engine;
    next.#providerId = providerId;
    next.#reuseFrom(this);
    return next;
  }
  #candidateFor(next: AnalysisReview) {
    const previous = revisionSource(this.#revision!);
    const target = revisionSource(next.#revision!);
    const rows = new Map(this.#rows.map((row, i) => [previous.names.get(row.nodeId)!, i]));
    return (index: number) => {
      const oldIndex = rows.get(target.names.get(next.#rows[index]!.nodeId)!);
      if (oldIndex === undefined) return { status: 'missing' } as const;
      const old = this.#rows[oldIndex]!;
      if (old.status !== 'ready' || !old.result) return { status: 'not-ready' } as const;
      const context = next.#contexts[index]!;
      if (
        this.#reuseKey(this.#contexts[oldIndex]!, this.#engine!, this.#providerId!) !==
        next.#reuseKey(context, next.#engine!, next.#providerId!)
      )
        return { status: 'input-mismatch' } as const;
      const request = next.#request(index, next.#providerId!);
      const result = normalizeAnalysisResult(request, {
        ...resultPayload(old.result),
        requestId: request.id,
        contextKey: context.key,
      });
      if (result.ok)
        return { status: 'matched', result: result.result, origin: old.origin } as const;
      return { status: 'invalid-result' } as const;
    };
  }
  #reuseKey(context: AnalysisContext, engine: AnalysisEngineIdentity, providerId: string) {
    // Only in-memory keys use fixed-width moves. SGF coordinates never contain '-'.
    let history = '';
    for (const { color, move } of context.moves)
      history += (color === 'black' ? 'B' : 'W') + (move ? pointToSgf(move) : '--');
    return JSON.stringify([
      engine,
      providerId,
      this.#ruleText,
      this.limits,
      contextFields(context, history),
      context.initial.moveNumber,
      context.position.moveNumber,
      context.position.previousBoard,
      context.position.consecutivePasses,
    ]);
  }
  constructor(
    controller: RecordController,
    settings: AnalysisSettings,
    options: AnalysisRequestOptions = { maxVisits: 256 },
    from?: RecordLocator,
  ) {
    if (sequence >= Number.MAX_SAFE_INTEGER) throw new RangeError('Review identities exhausted');
    this.#controller = controller;
    this.#id = ++sequence;
    this.limits = analysisRequestLimits(options);
    const source = controller.getState();
    this.#source = { record: source.record, recordGeneration: source.recordGeneration };
    const gameIndex = from?.gameIndex ?? source.gameIndex;
    const root = source.record.games[gameIndex];
    if (!root) throw new RangeError('Review game is unavailable');
    this.#ruleText = root.properties.RU ?? [];
    const path = from?.path ?? recordLocatorFor(source.record, gameIndex, source.path)?.path;
    if (!Array.isArray(path) || path.length >= ANALYSIS_REVIEW_LIMITS.nodes)
      throw new RangeError('Review branch is unavailable or exceeds its limit');
    const branch: number[] = [];
    const read = cachedAnalysisContext();
    const policy = settingsSnapshot(settings);
    let node: SgfNode | undefined = root;
    for (let depth = 0; node; depth++) {
      if (depth >= ANALYSIS_REVIEW_LIMITS.nodes) throw new RangeError('Review branch is too long');
      const snapshot = controller.inspectNode(node.id);
      const captured = snapshot && read(snapshot, policy);
      const setup = hasSetup(node);
      if (!depth || setup || node.properties.B || node.properties.W) {
        if (this.#rows.length >= ANALYSIS_REVIEW_LIMITS.positions)
          throw new RangeError('Review exceeds its position limit');
        const context = captured?.ok ? captured.value : null;
        this.#contexts.push(context);
        this.#played.push(node.properties.B ? 'black' : node.properties.W ? 'white' : undefined);
        this.#rows.push(
          Object.freeze({
            nodeId: node.id,
            moveNumber: snapshot?.position.moveNumber ?? depth,
            breakBefore: setup,
            status: context ? 'queued' : 'gap',
          }),
        );
      }
      const child: number = path[depth] ?? 0;
      if (
        !Number.isSafeInteger(child) ||
        child < 0 ||
        (depth < path.length && !node.children[child])
      )
        throw new RangeError('Review branch is unavailable');
      node = node.children[child];
      if (node) branch.push(child);
    }
    this.branch = Object.freeze({ gameIndex, path: Object.freeze(branch) });
  }

  get rows(): readonly AnalysisReviewPosition[] {
    return this.#rows.slice();
  }
  get engine(): AnalysisEngineIdentity | undefined {
    return this.#engine;
  }
  get running(): boolean {
    return this.#job !== undefined;
  }

  /** Score the recorded move using the candidates at its preceding position. */
  get moves(): readonly AnalysisReviewMove[] {
    if (this.#moves) return this.#moves;
    const moves: AnalysisReviewMove[] = [];
    for (let i = 0; i < this.#rows.length; i++) {
      if (this.#played[i]) moves.push(this.#move(i));
    }
    return (this.#moves = Object.freeze(moves));
  }

  /** Compare the next recorded move against the analysis at this zero-based position. */
  comparisonAt(positionIndex: number): AnalysisReviewComparison | null {
    if (
      !Number.isSafeInteger(positionIndex) ||
      positionIndex < 0 ||
      !this.#played[positionIndex + 1]
    )
      return null;
    return this.#comparison(positionIndex + 1);
  }

  #move(i: number): AnalysisReviewMove {
    return this.#comparison(i).move;
  }

  #comparison(i: number): AnalysisReviewComparison {
    const cached = this.#moveAtRow[i];
    if (cached) return cached;
    const row = this.#rows[i]!;
    const before = this.#contexts[i - 1];
    const after = this.#contexts[i];
    const played = after?.moves.at(-1);
    const point = played?.move;
    const color = this.#played[i]!;
    const valid =
      !row.breakBefore &&
      before &&
      after &&
      after.moves.length === before.moves.length + 1 &&
      played?.color === color &&
      color === before.position.toPlay;
    const prior = this.#rows[i - 1];
    const candidates = valid ? prior?.result?.candidates : undefined;
    const actual =
      point === undefined ? undefined : candidates?.find(({ move }) => sameMove(move, point));
    const alternative = actual && candidates?.find((candidate) => candidate.scoreLoss === 0);
    const move = Object.freeze({
      positionIndex: i ? i - 1 : null,
      moveNumber: row.moveNumber,
      color,
      scoreLoss: actual?.scoreLoss ?? null,
      ...(!actual && {
        unavailable:
          !valid || prior?.status === 'gap' || row.status === 'gap'
            ? ('unsupported' as const)
            : candidates
              ? ('candidate-missing' as const)
              : ('incomplete' as const),
      }),
      ...(alternative && { alternative: alternative.principalVariation }),
    });
    const comparison = Object.freeze({
      move,
      played: actual ?? null,
      recommended: alternative ?? null,
    });
    this.#moveAtRow[i] = comparison;
    return comparison;
  }

  /** Identify a playable review position without display text or engine results. */
  async practiceId(index: number): Promise<string> {
    this.#assertSource();
    const context = this.#contexts[index];
    if (!context) throw Error('Review position is unavailable');
    const digest = await fingerprint(context, String(this.branch.gameIndex));
    this.#assertSource();
    return 'review-' + digest!.slice(0, 48);
  }

  /** Stable across file names and collection order. Includes the recorded mistake. */
  async practiceSource(index: number, measurement?: AnalysisReviewMeasurement) {
    this.#assertSource();
    const row = this.#rows[index],
      context = this.#contexts[index];
    const played = this.#contexts[index + 1]?.moves.at(-1);
    const move = this.moves.find((m) => m.positionIndex === index);
    const locator = row && this.#controller.locateNode(row.nodeId);
    if (
      !Number.isInteger(index) ||
      !context ||
      !row?.result ||
      !this.#engine ||
      !locator ||
      !played ||
      !move
    )
      throw Error('A verified reviewed move is required');
    let loss = move.scoreLoss;
    if (measurement) {
      if (measurement.positionIndex !== index) throw Error('Measurement position mismatch');
      const [verified] = await this.openMeasurements(
        JSON.stringify({ schemaVersion: measurementSchema, entries: [measurement] }),
      );
      loss = verified!.scoreLoss;
    }
    if (!loss || loss <= 0) throw Error('A positive measured loss is required');
    const hash = await fingerprint(context, JSON.stringify(['practice-v1', played]));
    this.#assertSource();
    return {
      id: 'mistake-' + hash!.slice(0, 48),
      locator,
      played,
      loss,
      moveNumber: move.moveNumber,
      engine: this.#engine,
      providerId: row.result.providerId,
      limits: this.limits,
      visits: row.result.root.visits,
      rules: context.position.rules,
      candidates: row.result.candidates,
      origin: row.origin,
      measured: Boolean(measurement),
    };
  }

  #measurementInputs(index: number) {
    const move =
      Number.isInteger(index) && index >= 0 && this.#played[index + 1]
        ? this.#move(index + 1)
        : undefined;
    const context = this.#contexts[index];
    const after = this.#contexts[index + 1];
    const played = after?.moves.at(-1);
    const reference = this.#rows[index]?.result?.candidates.find(
      ({ scoreLoss }) => scoreLoss === 0,
    );
    if (
      !this.#engine ||
      !move ||
      move.unavailable !== 'candidate-missing' ||
      !context ||
      !after ||
      !played ||
      !reference
    )
      throw Error('This review move cannot be measured');
    return { context, after, played, reference, engine: this.#engine, move };
  }

  async #measurementFingerprint(index: number) {
    const { context, after, reference, engine } = this.#measurementInputs(index);
    return (await fingerprint(
      context,
      JSON.stringify([
        measurementSchema,
        engine,
        this.#providerId,
        this.branch.gameIndex,
        index,
        contextSignature(after),
        reference.move,
      ]),
    ))!;
  }

  canMeasure(index: number): boolean {
    try {
      this.#measurementInputs(index);
      return true;
    } catch {
      return false;
    }
  }

  /** Evaluate the recorded and reference move with equivalent, restricted searches. */
  async measureMove(
    index: number,
    provider: AnalysisReviewMoveProvider,
    identity: AnalysisEngineIdentity,
    signal: AbortSignal,
  ): Promise<AnalysisReviewMeasurement> {
    this.#assertSource();
    signal.throwIfAborted();
    const { context, played, reference, engine, move } = this.#measurementInputs(index);
    if (
      this.running ||
      provider.id !== this.#providerId ||
      JSON.stringify(parseAnalysisEngineIdentity(identity)) !== JSON.stringify(engine)
    )
      throw Error('The analysis engine or its settings do not match this review');
    const maxVisits = ANALYSIS_REVIEW_MEASUREMENT_LIMITS.maxVisits;
    const limits = analysisRequestLimits({ maxVisits, maxPvLength: 2, includeOwnership: false });
    const search = async (at: Point | null) => {
      this.#assertSource();
      signal.throwIfAborted();
      const request = Object.freeze({
        id: `measure-${this.#id}-${++this.#nextRequest}`,
        providerId: provider.id,
        context,
        limits,
      });
      const work = new AnalysisWork();
      return new Promise<number>((resolve, reject) => {
        const cancel = () => {
          work.cancel();
          reject(signal.reason);
        };
        signal.addEventListener('abort', cancel, { once: true });
        work.start(
          { id: provider.id, analyze: (query, token) => provider.analyzeMove(query, token, at) },
          request,
          (outcome) => {
            signal.removeEventListener('abort', cancel);
            work.finish();
            const response = completeAnalysis(request, outcome);
            const candidate =
              response.ok && response.result.candidates.find(({ move }) => sameMove(move, at));
            if (!candidate || !candidate.visits)
              reject(Error('The restricted move was not evaluated'));
            else resolve(candidate.scoreLeadBlack);
          },
        );
      });
    };
    const playedScore = await search(played.move);
    const referenceScore = await search(reference.move);
    const hash = await this.#measurementFingerprint(index);
    signal.throwIfAborted();
    this.#assertSource();
    const scoreLoss = Math.max(
      0,
      (referenceScore - playedScore) * (move.color === 'black' ? 1 : -1),
    );
    return Object.freeze({
      positionIndex: index,
      fingerprint: hash,
      playedScore,
      referenceScore,
      scoreLoss,
      maxVisits,
    });
  }

  /** Optional sidecar, scoped to the validated v1 review and its engine. */
  async openMeasurements(text: string): Promise<readonly AnalysisReviewMeasurement[]> {
    this.#assertSource();
    if (
      text.length > ANALYSIS_REVIEW_MEASUREMENT_LIMITS.bytes ||
      new TextEncoder().encode(text).length > ANALYSIS_REVIEW_MEASUREMENT_LIMITS.bytes
    )
      throw Error('Review measurements exceed their size limit');
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (
      data?.schemaVersion !== measurementSchema ||
      !Array.isArray(data.entries) ||
      data.entries.length > ANALYSIS_REVIEW_MEASUREMENT_LIMITS.entries
    )
      throw Error('Invalid review measurements');
    const indices = new Set<number>();
    const values = [];
    for (const entry of data.entries) {
      const { positionIndex, fingerprint: hash, playedScore, referenceScore, maxVisits } = entry;
      if (
        !Number.isInteger(positionIndex) ||
        indices.has(positionIndex) ||
        ![playedScore, referenceScore].every(
          (score) => Number.isFinite(score) && Math.abs(score) <= 1e9,
        ) ||
        maxVisits !== ANALYSIS_REVIEW_MEASUREMENT_LIMITS.maxVisits ||
        hash !== (await this.#measurementFingerprint(positionIndex))
      )
        throw Error('Measurements do not match the current review');
      const color = this.#played[positionIndex + 1];
      const scoreLoss = Math.max(0, (referenceScore - playedScore) * (color === 'black' ? 1 : -1));
      indices.add(positionIndex);
      values.push(
        Object.freeze({
          positionIndex,
          fingerprint: hash,
          playedScore,
          referenceScore,
          scoreLoss,
          maxVisits,
        }),
      );
    }
    this.#assertSource();
    return Object.freeze(values);
  }

  async saveMeasurements(entries: readonly AnalysisReviewMeasurement[]): Promise<string> {
    const checked = await this.openMeasurements(
      JSON.stringify({ schemaVersion: measurementSchema, entries }),
    );
    return JSON.stringify({ schemaVersion: measurementSchema, entries: checked });
  }

  get readyCount(): number {
    return this.#rows.filter(({ status }) => status === 'ready').length;
  }

  #assertSource(): void {
    const state = this.#controller.getState();
    if (
      state.record !== this.#source.record ||
      state.recordGeneration !== this.#source.recordGeneration
    )
      throw Error('The review source has changed');
  }
  #request(index: number, providerId: string): AnalysisRequest {
    return Object.freeze({
      id: `review-${this.#id}-${++this.#nextRequest}`,
      providerId,
      context: this.#contexts[index]!,
      limits: this.limits,
    });
  }
  #set(
    index: number,
    status: AnalysisReviewPosition['status'],
    result?: AnalysisResult,
    origin: AnalysisReviewPosition['origin'] = 'live',
  ): void {
    const previous = this.#rows[index]!;
    this.#rows[index] = Object.freeze({ ...previous, status, ...(result && { result, origin }) });
    // A gap affects the incoming move. Candidates score the outgoing move.
    const gapChanged = (previous.status === 'gap') !== (status === 'gap');
    if (gapChanged) this.#moveAtRow[index] = undefined;
    if (gapChanged || result) {
      this.#moveAtRow[index + 1] = undefined;
      this.#moves = undefined;
    }
  }

  /** Inclusive zero-based position range. Explicit index order determines priority. */
  plan(selection: ReviewSelection = {}) {
    const {
      from = 0,
      to = this.#rows.length - 1,
      color,
      indices,
      budget = this.#rows.length * this.limits.maxVisits,
    } = selection;
    const valid = (i: number) => Number.isSafeInteger(i) && i >= 0 && i < this.#rows.length;
    if (
      !valid(from) ||
      !valid(to) ||
      from > to ||
      (color !== undefined && color !== 'black' && color !== 'white') ||
      !Number.isSafeInteger(budget) ||
      budget < 0 ||
      (indices !== undefined &&
        (!Array.isArray(indices) ||
          indices.length > this.#rows.length ||
          Array.from(indices).some((i) => !valid(i)) ||
          new Set(indices).size !== indices.length))
    )
      throw new RangeError('Invalid review selection');
    const pending = (indices ?? this.#rows.map((_, i) => i)).filter((i) => {
      const status = this.#rows[i]!.status;
      return (
        i >= from &&
        i <= to &&
        (!color || color === this.#contexts[i]?.position.toPlay) &&
        (status === 'queued' || status === 'error')
      );
    });
    const positions = pending.slice(0, Math.floor(budget / this.limits.maxVisits));
    return {
      positions,
      visits: positions.length * this.limits.maxVisits,
      deferred: pending.length - positions.length,
    };
  }

  /** Rank only measured losses, never substitute a missing candidate with zero. */
  mistakes(minimum = 1) {
    if (!Number.isFinite(minimum) || minimum < 0) throw new RangeError('Invalid loss threshold');
    return this.moves
      .flatMap((move) =>
        move.positionIndex !== null &&
        move.scoreLoss !== null &&
        move.scoreLoss > 0 &&
        move.scoreLoss >= minimum
          ? [{ index: move.positionIndex, loss: move.scoreLoss }]
          : [],
      )
      .sort((a, b) => b.loss - a.loss || a.index - b.index)
      .map((row) => row.index);
  }

  #execution(
    host: AnalysisProvider,
    identity: AnalysisEngineIdentity | undefined,
    selection: ReviewRunSelection,
  ) {
    if (this.#job) throw Error('Review is already running');
    this.#assertSource();
    const provider = providerSnapshot(host);
    const engine = identity && parseAnalysisEngineIdentity(identity);
    if (
      (this.#engine && JSON.stringify(engine) !== JSON.stringify(this.#engine)) ||
      (this.#unprovenProvider && (this.#unprovenProvider !== host || engine)) ||
      (this.#providerId && provider.id !== this.#providerId)
    )
      throw Error('The analysis engine or its settings do not match this review');
    const plan = this.plan(selection),
      planned = plan.positions;
    const cache = engine && selection.cache ? caches.get(selection.cache) : undefined;
    const remaining =
      cache && selection.reuseBeforeBudget
        ? this.plan({ ...selection, budget: undefined }).positions
        : planned;
    // Earlier live answers can evict later planned hits before their turn.
    const initial = cache && new Map(cache.entries);
    const generation = cache?.generation;
    let available = planned.length;
    const allocate = (request: AnalysisRequest) => {
      const key = cache && engine ? this.#reuseKey(request.context, engine, provider.id) : '';
      const hit = cache?.generation === generation ? initial?.get(key) : undefined;
      if (hit) {
        const result = normalizeAnalysisResult(request, {
          ...JSON.parse(hit),
          requestId: request.id,
          contextKey: request.context.key,
        });
        if (result.ok) return { key, hit, result: result.result };
      }
      if (available === 0) return;
      available--;
      return { key };
    };
    return {
      provider,
      engine,
      cache,
      remaining,
      allocate,
      plan,
      total: planned.length + plan.deferred,
    };
  }

  /** Estimate against the current cache without touching its LRU order or issuing requests. */
  estimate(
    host: AnalysisProvider,
    identity?: AnalysisEngineIdentity,
    selection: ReviewRunSelection = {},
  ) {
    const { provider, remaining, allocate, total, plan, cache } = this.#execution(
      host,
      identity,
      selection,
    );
    if (!cache?.entries.size)
      return {
        reused: 0,
        requests: plan.positions.length,
        deferred: plan.deferred,
        visits: plan.visits,
      };
    let reused = 0,
      requests = 0;
    for (const index of remaining) {
      const slot = allocate({
        id: 'preview-' + index,
        providerId: provider.id,
        context: this.#contexts[index]!,
        limits: this.limits,
      });
      if (slot?.hit) reused++;
      else if (slot) requests++;
    }
    return {
      reused,
      requests,
      deferred: total - reused - requests,
      visits: requests * this.limits.maxVisits,
    };
  }

  async run(
    host: AnalysisProvider,
    identity?: AnalysisEngineIdentity,
    onProgress: () => void = () => {},
    selection: ReviewRunSelection = {},
  ): Promise<void> {
    const { provider, engine, cache, remaining, allocate } = this.#execution(
      host,
      identity,
      selection,
    );
    const generation = cache?.generation;
    this.#providerId = provider.id;
    if (engine) this.#engine = engine;
    else this.#unprovenProvider = host;
    const job = { pending: new Map<AnalysisWork, () => void>(), notify: onProgress };
    this.#job = job;
    const stop = this.#controller.subscribe((state) => {
      if (
        state.record !== this.#source.record ||
        state.recordGeneration !== this.#source.recordGeneration
      )
        this.cancel();
    });
    let cursor = 0;
    const runLane = async () => {
      while (this.#job === job && cursor < remaining.length) {
        const index = remaining[cursor++]!;
        await new Promise<void>((resolve) => {
          const request = this.#request(index, provider.id);
          const slot = allocate(request);
          if (!slot) {
            resolve();
            return;
          }
          const { key } = slot;
          if (cache && slot.hit) {
            remember(cache, key, slot.hit);
            this.#set(index, 'ready', slot.result, 'cache');
            this.#notify(onProgress);
            resolve();
            return;
          }
          const work = new AnalysisWork();
          job.pending.set(work, () => {
            this.#set(index, 'queued');
            resolve();
          });
          this.#set(index, 'running');
          this.#notify(onProgress);
          if (this.#job !== job) return;
          work.start(provider, request, (outcome) => {
            const completion = completeAnalysis(request, outcome);
            if (this.#job !== job) return;
            try {
              this.#assertSource();
            } catch {
              this.cancel();
              return;
            }
            job.pending.delete(work);
            work.finish();
            const status = completion.ok
              ? 'ready'
              : completion.reason === 'unsupported' || completion.reason === 'unsupported-history'
                ? 'gap'
                : 'error';
            if (completion.ok && cache && cache.generation === generation)
              remember(cache, key, JSON.stringify(resultPayload(completion.result)));
            this.#set(index, status, completion.ok ? completion.result : undefined);
            this.#notify(onProgress);
            resolve();
          });
        });
      }
    };
    try {
      await Promise.all(Array.from({ length: ANALYSIS_REVIEW_LIMITS.concurrency }, runLane));
    } finally {
      stop();
      if (this.#job === job) this.#job = undefined;
    }
  }

  cancel(): void {
    const job = this.#job;
    if (!job) return;
    this.#job = undefined;
    for (const release of job.pending.values()) release();
    for (const work of job.pending.keys()) work.detach();
    for (const work of job.pending.keys()) work.cancel();
    this.#notify(job.notify);
  }

  #notify(listener: () => void): void {
    try {
      listener();
    } catch {
      console.error('Banora review listener failed');
    }
  }

  /** Replay one validated answer through the existing analysis view without an engine query. */
  providerFor(index: number): AnalysisProvider {
    const result = this.#rows[index]?.result;
    const context = this.#contexts[index];
    if (!result || !context) throw Error('Review position is unavailable');
    return {
      id: result.providerId,
      analyze: async (request) => {
        this.#assertSource();
        if (
          contextSignature(context) !== contextSignature(request.context) ||
          JSON.stringify(request.limits) !== JSON.stringify(this.limits)
        )
          throw Error('Review position does not match the selected position');
        return { ...resultPayload(result), requestId: request.id, contextKey: request.context.key };
      },
    };
  }

  async save(): Promise<string> {
    this.#assertSource();
    const text = await this.#serialize(schema, false);
    this.#assertSource();
    return text;
  }

  /** Capture local task progress, including a proven job that has yet to receive a result. */
  saveProgress(): Promise<string> {
    return this.#serialize(progressSchema, true);
  }

  /** Capture only terminal rows the host has not committed yet. Omit committed to initialize storage. */
  async progressUpdate(committed?: ReadonlySet<number>): Promise<{
    readonly base?: string;
    readonly rows: readonly AnalysisReviewProgressUpdate[];
  }> {
    const snapshot = this.rows;
    const hashes = await this.#contextFingerprints();
    const encoder = new TextEncoder();
    const emptyRow = (index: number) => JSON.stringify({ context: hashes[index] });
    const rows: AnalysisReviewProgressUpdate[] = [];
    for (const [index, row] of snapshot.entries()) {
      if ((row.status !== 'ready' && row.status !== 'gap') || committed?.has(index)) continue;
      const text = this.#rowText(row, hashes[index]!);
      rows.push({ index, text, bytesAdded: encoder.encode(text).length - emptyRow(index).length });
    }
    return {
      ...(!committed && {
        base:
          this.#header(progressSchema).slice(0, -1) +
          ',"rows":[' +
          snapshot.map((_, index) => emptyRow(index)).join(',') +
          ']}',
      }),
      rows,
    };
  }

  #header(format: string) {
    return JSON.stringify({
      schemaVersion: format,
      branch: this.branch,
      ruleText: this.#ruleText,
      engine: this.#engine,
      providerId: this.#providerId,
      limits: this.limits,
    });
  }

  #rowText(row: AnalysisReviewPosition, context: string | null) {
    return JSON.stringify({
      context,
      ...(row.status === 'gap' && { gap: true }),
      ...(row.result && { result: resultPayload(row.result) }),
    });
  }

  #createFingerprintReader(engine: AnalysisEngineIdentity, providerId: string | undefined) {
    const provenance = JSON.stringify([engine, providerId, this.limits]);
    return (start: number) =>
      Promise.all(
        this.#contexts
          .slice(start, start + fingerprintBatchSize)
          .map((context) => fingerprint(context, provenance)),
      );
  }

  #contextFingerprints() {
    if (!this.#engine) throw Error('A proven engine is required');
    const readBatch = this.#createFingerprintReader(this.#engine, this.#providerId);
    return (this.#fingerprints ??= (async () => {
      const hashes = [];
      for (let i = 0; i < this.#contexts.length; i += fingerprintBatchSize) {
        hashes.push(...(await readBatch(i)));
      }
      return hashes;
    })().catch((error) => {
      this.#fingerprints = undefined;
      throw error;
    }));
  }

  async #serialize(format: string, allowEmpty: boolean): Promise<string> {
    const rows = this.rows;
    if (!this.#engine || (!allowEmpty && !rows.some(({ status }) => status === 'ready')))
      throw Error('A proven engine and at least one result are required');
    const parts: string[] = [];
    const fingerprints = await this.#contextFingerprints();
    const prefix = this.#header(format).slice(0, -1) + ',"rows":[';
    const suffix = ']}';
    // Only the header contains free text. Rows contain hex digests and normalized numeric results.
    let size = new TextEncoder().encode(prefix).length + suffix.length;
    for (const [index, row] of rows.entries()) {
      const part = this.#rowText(row, fingerprints[index]!);
      size += part.length + (index ? 1 : 0);
      if (size > ANALYSIS_REVIEW_LIMITS.bytes)
        throw new RangeError('Review file exceeds its size limit');
      parts.push(part);
    }
    return prefix + parts.join(',') + suffix;
  }

  static async open(
    controller: RecordController,
    settings: AnalysisSettings,
    text: string,
  ): Promise<AnalysisReview> {
    return this.#open(controller, settings, text, false);
  }

  static async openProgress(
    controller: RecordController,
    settings: AnalysisSettings,
    text: string,
  ): Promise<AnalysisReview> {
    return this.#open(controller, settings, text, true);
  }

  static async [verifyArchive](
    controller: RecordController,
    settings: AnalysisSettings,
    text: string,
  ): Promise<void> {
    if (typeof text === 'string' && text.length <= ANALYSIS_REVIEW_LIMITS.bytes) {
      const saved = savedReviewRows(text);
      if (saved) {
        try {
          await this.#open(controller, settings, text, false, true, saved);
          return;
        } catch {
          // Preserve full-reader error precedence when an archive is invalid.
        }
      }
    }
    await this.#open(controller, settings, text, false, true);
  }

  static async #open(
    controller: RecordController,
    settings: AnalysisSettings,
    text: string,
    progress: boolean,
    verifyOnly = false,
    saved?: ReturnType<typeof savedReviewRows>,
  ): Promise<AnalysisReview> {
    if (
      typeof text !== 'string' ||
      text.length > ANALYSIS_REVIEW_LIMITS.bytes ||
      (/\P{ASCII}/u.test(text) &&
        new TextEncoder().encode(text).length > ANALYSIS_REVIEW_LIMITS.bytes)
    )
      throw new RangeError('Review file exceeds its size limit');
    const data = saved ? saved.header : JSON.parse(text);
    const rowCount = saved?.length ?? data?.rows?.length;
    if (
      !data ||
      data.schemaVersion !== (progress ? progressSchema : schema) ||
      !Number.isSafeInteger(data.branch?.gameIndex) ||
      !Array.isArray(data.branch?.path) ||
      (!saved && !Array.isArray(data.rows)) ||
      rowCount > ANALYSIS_REVIEW_LIMITS.positions ||
      typeof data.providerId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(data.providerId)
    )
      throw Error('Invalid review file');
    const engine = parseAnalysisEngineIdentity(data.engine);
    const review = new AnalysisReview(
      controller,
      settings,
      analysisRequestLimits(data.limits),
      data.branch,
    );
    if (
      JSON.stringify(review.branch.path) !== JSON.stringify(data.branch.path) ||
      JSON.stringify(review.#ruleText) !== JSON.stringify(data.ruleText) ||
      review.#rows.length !== rowCount
    )
      throw Error('The review does not match this game and branch');
    const readBatch = review.#createFingerprintReader(engine, data.providerId);
    let fingerprints: (string | null)[] = [];
    const verified: (string | null)[] = [];
    let hasResult = false;
    for (let index = 0; index < rowCount; index++) {
      const row = saved ? saved.read(index) : data.rows[index];
      if (verifyOnly && !saved) data.rows[index] = undefined;
      const offset = index % fingerprintBatchSize;
      if (!offset) {
        fingerprints = await readBatch(index);
        if (!verifyOnly) verified.push(...fingerprints);
      }
      if (!row || row.context !== fingerprints[offset])
        throw Error('The review does not match this position');
      if (row.gap === true) {
        if (row.result !== undefined) throw Error('Invalid saved gap');
        if (!verifyOnly) review.#set(index, 'gap');
        continue;
      }
      if (row.result === undefined) continue;
      if (!review.#contexts[index] || !row.result || typeof row.result !== 'object')
        throw Error('Invalid saved result');
      const request = review.#request(index, data.providerId);
      const result = normalizeAnalysisResult(request, {
        ...row.result,
        requestId: request.id,
        contextKey: request.context.key,
      });
      if (!result.ok) throw Error('Invalid saved result');
      hasResult = true;
      if (!verifyOnly) review.#set(index, 'ready', result.result, 'file');
    }
    if (!progress && !hasResult) throw Error('No saved analysis results');
    review.#assertSource();
    review.#engine = engine;
    review.#providerId = data.providerId;
    review.#fingerprints = Promise.resolve(verified);
    return review;
  }
}
