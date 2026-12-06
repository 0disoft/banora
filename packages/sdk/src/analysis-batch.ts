import type { RecordController } from './controller.js';
import type { RecordLocator } from './sgf.js';
import {
  captureRecordSelection,
  RECORD_SELECTION_LIMITS,
  sameRecordSource,
} from './record-selection.js';
import { analysisFailure, createAnalysisContext } from './analysis-context.js';
import { AnalysisToken } from './analysis-cancellation.js';
import { providerFailure, providerSnapshot, settingsSnapshot } from './analysis-provider.js';
import { analysisRequestLimits } from './analysis-request.js';
import { normalizeAnalysisResult } from './analysis-result.js';
import type {
  AnalysisCompletion,
  AnalysisFailure,
  AnalysisProvider,
  AnalysisRequest,
  AnalysisRequestOptions,
  AnalysisResult,
  AnalysisSettings,
} from './analysis-types.js';

export const ANALYSIS_BATCH_LIMITS = Object.freeze({ ...RECORD_SELECTION_LIMITS, concurrency: 4 });

export interface AnalysisBatchOptions {
  readonly concurrency?: number;
  readonly request?: AnalysisRequestOptions;
}

export type AnalysisBatchRow = Readonly<
  { target: RecordLocator } & (
    | { status: 'queued' | 'running' | 'cancelled' }
    | { status: 'ready'; result: AnalysisResult }
    | { status: 'error'; error: AnalysisFailure }
  )
>;

export interface AnalysisBatchState {
  readonly status: 'idle' | 'running' | 'complete' | 'cancelled' | 'stale';
  readonly rows: readonly AnalysisBatchRow[];
}

interface Pending {
  readonly token: AnalysisToken;
  deliver?: (outcome: { ok: true; value: unknown } | { ok: false; error: unknown }) => void;
}

let sequence = 0;

/** One explicitly started, ordered batch over a borrowed controller and provider. */
export class AnalysisBatchSession {
  #source: ReturnType<typeof captureRecordSelection> | undefined;
  #controller: RecordController | undefined;
  #provider: AnalysisProvider | undefined;
  readonly #settings: AnalysisSettings;
  readonly #concurrency: number;
  readonly #limits: AnalysisRequest['limits'];
  readonly #id: number;
  #state: AnalysisBatchState;
  #cursor = 0;
  #pending = new Map<number, Pending>();
  #listeners = new Set<(state: AnalysisBatchState) => void>();
  #unsubscribe: (() => void) | undefined;
  #resolve: ((state: AnalysisBatchState) => void) | undefined;
  #completion: Promise<AnalysisBatchState> | undefined;

  constructor(
    controller: RecordController,
    provider: AnalysisProvider,
    settings: AnalysisSettings,
    targets: readonly RecordLocator[],
    options: AnalysisBatchOptions = {},
  ) {
    const concurrency = options.concurrency ?? 2;
    if (
      !Number.isInteger(concurrency) ||
      concurrency < 1 ||
      concurrency > ANALYSIS_BATCH_LIMITS.concurrency
    )
      throw new RangeError('Analysis batch concurrency must be 1 through 4');
    if (sequence >= Number.MAX_SAFE_INTEGER)
      throw new RangeError('Analysis batch identities exhausted');
    this.#id = ++sequence;
    this.#controller = controller;
    this.#provider = providerSnapshot(provider);
    this.#settings = settingsSnapshot(settings);
    this.#concurrency = concurrency;
    this.#limits = analysisRequestLimits(options.request ?? {});
    const source = captureRecordSelection(controller, targets);
    this.#source = source;
    this.#state = this.#snapshot(
      'idle',
      source.positions.map(({ locator }) =>
        Object.freeze({ target: locator, status: 'queued' as const }),
      ),
    );
    this.#unsubscribe = controller.subscribe(() => this.#checkSource());
  }

  getState(): AnalysisBatchState {
    this.#checkSource();
    return this.#state;
  }

  subscribe(listener: (state: AnalysisBatchState) => void): () => void {
    this.#listeners.add(listener);
    try {
      listener(this.#state);
    } catch (error) {
      this.#listeners.delete(listener);
      throw error;
    }
    return () => {
      this.#listeners.delete(listener);
    };
  }

  start(): Promise<AnalysisBatchState> {
    this.#checkSource();
    if (this.#state.status === 'stale') return Promise.resolve(this.#state);
    if (this.#completion) return this.#completion;
    if (this.#state.status !== 'idle') return Promise.resolve(this.#state);
    const completion = new Promise<AnalysisBatchState>((resolve) => {
      this.#resolve = resolve;
    });
    this.#completion = completion;
    this.#publish(this.#snapshot('running', this.#state.rows));
    this.#pump();
    return completion;
  }

  cancel(): void {
    if (this.#state.status === 'idle' || this.#state.status === 'running') this.#stop('cancelled');
  }

  dispose(): void {
    this.#listeners.clear();
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    this.cancel();
    this.#source = undefined;
    this.#provider = undefined;
    this.#controller = undefined;
  }

  #snapshot(
    status: AnalysisBatchState['status'],
    rows: readonly AnalysisBatchRow[],
  ): AnalysisBatchState {
    return Object.freeze({ status, rows: Object.freeze(rows) });
  }

  #publish(next: AnalysisBatchState): void {
    this.#state = next;
    for (const listener of [...this.#listeners]) {
      if (this.#state !== next) break;
      if (!this.#listeners.has(listener)) continue;
      try {
        listener(next);
      } catch {
        console.error('Banora analysis batch listener failed');
      }
    }
  }

  #row(index: number, row: AnalysisBatchRow): void {
    const rows = this.#state.rows.slice();
    rows[index] = Object.freeze(row);
    this.#publish(this.#snapshot('running', rows));
  }

  #checkSource(): void {
    if (!this.#source || this.#state.status === 'stale') return;
    try {
      if (sameRecordSource(this.#controller!.getState(), this.#source)) return;
    } catch {
      // A disposed controller is no longer a valid source.
    }
    this.#source = undefined;
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    this.#stop('stale');
  }

  #stop(status: 'cancelled' | 'stale'): void {
    const pending = [...this.#pending.values()];
    this.#pending.clear();
    for (const lease of pending) lease.deliver = undefined;
    const rows = this.#state.rows.map((row): AnalysisBatchRow =>
      status === 'cancelled' && (row.status === 'ready' || row.status === 'error')
        ? row
        : Object.freeze({ target: row.target, status: 'cancelled' }),
    );
    this.#publish(this.#snapshot(status, rows));
    for (const lease of pending) lease.token.cancel();
    this.#settle();
  }

  #settle(): void {
    this.#resolve?.(this.#state);
    this.#resolve = undefined;
  }

  #pump(): void {
    this.#checkSource();
    while (
      this.#state.status === 'running' &&
      this.#pending.size < this.#concurrency &&
      this.#cursor < this.#state.rows.length
    )
      this.#launch(this.#cursor++);
    if (this.#state.status === 'running' && !this.#pending.size) {
      this.#publish(this.#snapshot('complete', this.#state.rows));
      this.#settle();
    }
  }

  #launch(index: number): void {
    this.#checkSource();
    if (this.#state.status !== 'running') return;
    const { target } = this.#state.rows[index]!;
    let snapshot;
    try {
      snapshot = this.#controller!.inspectNode(this.#source!.positions[index]!.nodeId);
    } catch {
      // Isolate an unreplayable position from the rest of the batch.
    }
    const context = snapshot
      ? createAnalysisContext(snapshot, this.#settings)
      : analysisFailure('invalid-context', 'The selected position is unavailable.');
    if (!context.ok) {
      this.#row(index, { target, status: 'error', error: context });
      return;
    }
    const request: AnalysisRequest = Object.freeze({
      id: `batch-${this.#id}-${index + 1}`,
      context: context.value,
      providerId: this.#provider!.id,
      limits: this.#limits,
    });
    const lease: Pending = { token: new AnalysisToken() };
    lease.deliver = (outcome) => {
      this.#checkSource();
      if (this.#pending.get(index) !== lease) return;
      const completion: AnalysisCompletion = outcome.ok
        ? normalizeAnalysisResult(request, outcome.value)
        : providerFailure(outcome.error);
      // A provider-owned response may run getters during normalization.
      this.#checkSource();
      if (this.#pending.get(index) !== lease) return;
      this.#pending.delete(index);
      lease.deliver = undefined;
      lease.token.finish();
      this.#row(
        index,
        completion.ok
          ? { target, status: 'ready', result: completion.result }
          : { target, status: 'error', error: completion },
      );
      this.#pump();
    };
    this.#pending.set(index, lease);
    this.#row(index, { target, status: 'running' });
    if (!lease.deliver) return;
    try {
      const work = this.#provider!.analyze(request, lease.token);
      observe(work, lease);
    } catch (error) {
      observe(Promise.reject(error), lease);
    }
  }
}

function observe(work: Promise<unknown>, lease: Pending): void {
  // Retain only the detachable lease while a host request is unsettled.
  Promise.resolve(work).then(
    (value) => lease.deliver?.({ ok: true, value }),
    (error) => lease.deliver?.({ ok: false, error }),
  );
}
