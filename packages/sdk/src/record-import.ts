import { decodePreparedImport } from './record-import-wire.js';
import type { RecordImportWire } from './record-import-wire.js';
import { DEFAULT_SGF_LIMITS, decodeSgf, parseSgf, recordNodeAt } from './sgf.js';
import type { RecordLocator, SgfLimits, SgfResult } from './sgf.js';
import type { ImportPreparation, RecordImportPreview } from './controller.js';

/** Owns previews for one controller and one record generation at a time. */
export class RecordImports {
  readonly #limits: Partial<SgfLimits>;
  #previews = new WeakSet<RecordImportPreview>();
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
      typeof Worker === 'undefined' ||
      typeof document === 'undefined' ||
      typeof import.meta.url !== 'string' ||
      input.byteLength > (this.#limits.maxBytes ?? DEFAULT_SGF_LIMITS.maxBytes)
    )
      return this.prepare(input, locator);
    const previews = this.#previews;
    const lifetime = (this.#lifetime ??= new AbortController()).signal;
    const operation = signal ? AbortSignal.any([signal, lifetime]) : lifetime;
    const result = await prepareRecordInWorker(input, this.#limits, operation);
    operation.throwIfAborted();
    return previews === this.#previews
      ? this.#issue(result, locator)
      : { ok: false, reason: 'stale-preview' };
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
  }

  dispose(): void {
    this.#lifetime?.abort();
    this.invalidate();
  }
}

/** Only the SDK-owned worker can supply a prepared record to the controller. */
async function prepareRecordInWorker(
  input: Uint8Array,
  limits: Partial<SgfLimits>,
  signal: AbortSignal,
): Promise<SgfResult> {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./record-import-worker.ts', import.meta.url), {
    type: 'module',
  });
  let cancel: (() => void) | undefined;
  let result: RecordImportWire;
  try {
    result = await new Promise<RecordImportWire>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      worker.addEventListener(
        'message',
        (event: MessageEvent<RecordImportWire>) => resolve(event.data),
        {
          once: true,
        },
      );
      const fail = () => reject(new Error('SGF import worker failed'));
      worker.addEventListener('error', fail, { once: true });
      worker.addEventListener('messageerror', fail, { once: true });
      const bytes = new Uint8Array(input);
      worker.postMessage({ bytes, limits }, [bytes.buffer]);
    });
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel);
    worker.terminate();
  }
  return decodePreparedImport(result, signal);
}
