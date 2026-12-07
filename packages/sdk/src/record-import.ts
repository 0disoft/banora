import { prepareRecordCheckpoint, replayCheckpointSelection } from './checkpoint-validation.js';
import type { RecordCheckpointResult } from './checkpoint-validation.js';
import { decodePreparedImport, yieldRecordPreparation } from './record-import-wire.js';
import type { RecordWorkerOutputs, RecordWorkerRequest } from './record-import-wire.js';
import { RecordPositionCache } from './record-position-cache.js';
import { DEFAULT_SGF_LIMITS, decodeSgf, parseSgf, recordNodeAt } from './sgf.js';
import type { RecordLocator, SgfLimits, SgfResult } from './sgf.js';
import type {
  CheckpointPreparation,
  ImportPreparation,
  RecordCheckpointPreview,
  RecordImportPreview,
} from './controller.js';

type CheckpointPayload = Extract<RecordCheckpointResult, { ok: true }> & {
  positions: RecordPositionCache;
  serialized?: readonly [string, string];
  dirty?: boolean;
};

const canUseRecordWorker = () =>
  typeof Worker !== 'undefined' &&
  typeof document !== 'undefined' &&
  typeof import.meta.url === 'string';

/** Owns previews for one controller and one record generation at a time. */
export class RecordImports {
  readonly #limits: Partial<SgfLimits>;
  #previews = new WeakSet<RecordImportPreview>();
  #checkpoints = new WeakMap<RecordCheckpointPreview, CheckpointPayload>();
  #lifetime: AbortController | undefined;

  constructor(limits: Partial<SgfLimits>) {
    this.#limits = limits;
  }

  prepare(input: string | Uint8Array, locator?: RecordLocator): ImportPreparation {
    const result =
      typeof input === 'string' ? parseSgf(input, this.#limits) : decodeSgf(input, this.#limits);
    return this.#issue(result, locator);
  }

  async prepareAsync(
    input: Uint8Array,
    { locator, signal }: { locator?: RecordLocator; signal?: AbortSignal },
  ): Promise<ImportPreparation> {
    signal?.throwIfAborted();
    if (
      !canUseRecordWorker() ||
      input.byteLength > (this.#limits.maxBytes ?? DEFAULT_SGF_LIMITS.maxBytes)
    )
      return this.prepare(input, locator);
    const previews = this.#previews;
    const operation = this.#signal(signal);
    const bytes = new Uint8Array(input);
    const wire = await runRecordWorker({ kind: 'sgf', bytes, limits: this.#limits }, operation, [
      bytes.buffer,
    ]);
    const result = await decodePreparedImport(wire, operation);
    operation.throwIfAborted();
    return previews === this.#previews
      ? this.#issue(result, locator)
      : { ok: false, reason: 'stale-preview' };
  }

  #signal(signal?: AbortSignal): AbortSignal {
    const lifetime = (this.#lifetime ??= new AbortController()).signal;
    return signal ? AbortSignal.any([signal, lifetime]) : lifetime;
  }

  async prepareCheckpointAsync(
    input: unknown,
    signal?: AbortSignal,
  ): Promise<CheckpointPreparation> {
    const operation = this.#signal(signal);
    operation.throwIfAborted();
    const checkpoints = this.#checkpoints;
    const positions = new RecordPositionCache();
    const issue = (
      parsed: RecordCheckpointResult,
      extra?: Pick<CheckpointPayload, 'serialized' | 'dirty'>,
    ): CheckpointPreparation => {
      if (!parsed.ok)
        return { ok: false, reason: 'invalid-checkpoint', diagnostics: parsed.diagnostics };
      if (checkpoints !== this.#checkpoints) return { ok: false, reason: 'stale-preview' };
      const preview = Object.freeze({ checkpoint: parsed.value });
      checkpoints.set(preview, { ...parsed, ...extra, positions });
      return { ok: true, preview };
    };
    if (!canUseRecordWorker())
      return issue(prepareRecordCheckpoint(input, this.#limits, positions));
    const wire = await runRecordWorker(
      { kind: 'checkpoint', input, limits: this.#limits },
      operation,
    );
    operation.throwIfAborted();
    if (!wire.ok) return issue(wire);
    const current = await decodePreparedImport(wire.record, operation);
    const baseline = wire.baseline ? await decodePreparedImport(wire.baseline, operation) : current;
    if (!current.ok || !baseline.ok) throw Error('Checkpoint worker returned invalid record data');
    const { selection, rules } = wire.value;
    const value = Object.freeze({
      ...wire.value,
      selection: Object.freeze({ ...selection, path: Object.freeze(selection.path) }),
      rules: Object.freeze(rules),
    });
    const node = recordNodeAt(current.record, selection);
    if (!node) throw Error('Checkpoint worker returned an invalid selection');
    let start = performance.now();
    for (const step of replayCheckpointSelection(current.record, value)) {
      positions.remember(step.node.id, step.depth, step.position);
      if (performance.now() - start >= 12) {
        await yieldRecordPreparation(operation);
        start = performance.now();
      }
    }
    return issue(
      { ok: true, value, record: current.record, baseline: baseline.record, node },
      {
        serialized: wire.serialized,
        dirty: wire.dirty,
      },
    );
  }

  checkpoint(preview: RecordCheckpointPreview): CheckpointPayload | undefined {
    return this.#checkpoints.get(preview);
  }

  #issue(result: SgfResult, locator?: RecordLocator): ImportPreparation {
    if (!result.ok) return { ok: false, reason: 'import', diagnostics: result.diagnostics };
    const target =
      locator === undefined ? result.record.games[0]! : recordNodeAt(result.record, locator);
    if (!target) return { ok: false, reason: 'node-not-found' };
    const preview = Object.freeze({ record: result.record, node: target });
    this.#previews.add(preview);
    return { ok: true, preview };
  }

  owns(preview: RecordImportPreview): boolean {
    return this.#previews.has(preview);
  }

  invalidate(): void {
    this.#previews = new WeakSet();
    this.#checkpoints = new WeakMap();
  }

  dispose(): void {
    this.#lifetime?.abort();
    this.invalidate();
  }
}

/** Only the SDK-owned worker can supply a prepared record to the controller. */
async function runRecordWorker<Kind extends keyof RecordWorkerOutputs>(
  request: RecordWorkerRequest & { kind: Kind },
  signal: AbortSignal,
  transfer: Transferable[] = [],
): Promise<RecordWorkerOutputs[Kind]> {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./record-import-worker.ts', import.meta.url), {
    type: 'module',
  });
  let cancel: (() => void) | undefined;
  try {
    return await new Promise<RecordWorkerOutputs[Kind]>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      worker.addEventListener(
        'message',
        (event: MessageEvent<RecordWorkerOutputs[Kind]>) => resolve(event.data),
        {
          once: true,
        },
      );
      const fail = () => reject(new Error('Record preparation worker failed'));
      worker.addEventListener('error', fail, { once: true });
      worker.addEventListener('messageerror', fail, { once: true });
      worker.postMessage(request, transfer);
    });
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel);
    worker.terminate();
  }
}
