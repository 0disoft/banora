import { RecordController } from '@0disoft/banora/controller';
import { DEFAULT_SGF_LIMITS, sgfBoardSize } from '@0disoft/banora/sgf';
import type { SgfRecord } from '@0disoft/banora/sgf';
import {
  createAsyncPositionIndex,
  POSITION_INDEX_VERSION,
  encodePositionIndex,
  decodePositionIndex,
} from '@0disoft/banora/record-search';
import type { PositionSearchIndex } from '@0disoft/banora/record-search';

export interface LibraryEntry {
  name: string;
  digest: string;
  bytes: number;
  games: number;
  metadata: string;
}

async function fingerprint(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('');
}

function database(kind: 'library' | 'cache', signal?: AbortSignal): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const request =
      kind === 'library'
        ? indexedDB.open('banora.studio.sgf-library', 1)
        : indexedDB.open('banora.studio.position-index', POSITION_INDEX_VERSION);
    let abandoned = false;
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    };
    const fail = (error: unknown) => {
      abandoned = true;
      cleanup();
      reject(error);
    };
    const cancel = () => fail(signal?.reason);
    const timer = setTimeout(
      () => fail(new DOMException('Library open timed out', 'TimeoutError')),
      5000,
    );
    signal?.addEventListener('abort', cancel, { once: true });
    request.onblocked = () => fail(Error('Library open blocked'));
    request.onupgradeneeded = () => {
      if (abandoned) {
        request.transaction?.abort();
        return;
      }
      if (kind === 'library') {
        request.result.createObjectStore('entries', { keyPath: 'name' });
        request.result.createObjectStore('sources');
      } else {
        if (request.result.objectStoreNames.contains('indexes'))
          request.result.deleteObjectStore('indexes');
        request.result.createObjectStore('indexes');
      }
    };
    request.onerror = () => fail(request.error);
    request.onsuccess = () => {
      cleanup();
      if (abandoned) request.result.close();
      else resolve(request.result);
    };
  });
}

function waitForTransaction(tx: IDBTransaction, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    };
    const stop = (reason: unknown) => {
      cleanup();
      try {
        tx.abort();
      } catch (error) {
        // A committing write can no longer be rolled back. Report its actual outcome.
        if (
          tx.mode === 'readwrite' &&
          error instanceof DOMException &&
          error.name === 'InvalidStateError'
        )
          return;
      }
      reject(reason);
    };
    const cancel = () => stop(signal?.reason);
    const timer = setTimeout(
      () => stop(new DOMException('Library transaction timed out', 'TimeoutError')),
      10_000,
    );
    tx.oncomplete = () => {
      cleanup();
      resolve();
    };
    tx.onabort = () => {
      cleanup();
      reject(tx.error ?? Error('Library changed or full'));
    };
    if (signal?.aborted) cancel();
    else signal?.addEventListener('abort', cancel, { once: true });
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  signal: AbortSignal | undefined,
  run: (tx: IDBTransaction, finish: (value: T) => void) => void,
): Promise<T> {
  const db = await database('library', signal);
  try {
    signal?.throwIfAborted();
    const tx = db.transaction(['entries', 'sources'], mode);
    let output: T;
    run(tx, (value) => {
      output = value;
    });
    return await waitForTransaction(tx, signal).then(() => output);
  } finally {
    db.close();
  }
}

export function listRecords(signal?: AbortSignal): Promise<LibraryEntry[]> {
  return transaction('readonly', signal, (tx, finish) => {
    const request = tx.objectStore('entries').getAll();
    request.onsuccess = () => finish(request.result);
  });
}

export class UnavailableSourceError extends Error {
  constructor() {
    super('Missing or stale library source');
  }
}

export async function readSource(entry: LibraryEntry, signal?: AbortSignal) {
  const blob = await transaction<Blob | undefined>('readonly', signal, (tx, finish) => {
    const request = tx.objectStore('sources').get(entry.name);
    request.onsuccess = () => finish(request.result);
  });
  if (!(blob instanceof Blob)) throw new UnavailableSourceError();
  let buffer: ArrayBuffer;
  try {
    buffer = await blob.arrayBuffer();
  } catch (error) {
    if (
      error instanceof DOMException &&
      (error.name === 'NotReadableError' || error.name === 'NotFoundError')
    )
      throw new UnavailableSourceError();
    throw error;
  }
  const bytes = new Uint8Array(buffer);
  if ((await fingerprint(bytes)) !== entry.digest) throw new UnavailableSourceError();
  return bytes;
}

export async function parseSource(bytes: Uint8Array, signal: AbortSignal) {
  const reader = new RecordController();
  try {
    const result = await reader.prepareImportAsync(bytes, { signal }).catch((error) => {
      signal.throwIfAborted();
      if (typeof document === 'undefined' || typeof Worker === 'undefined') throw error;
      // Worker construction or loading can fail even when the API exists.
      return reader.prepareImport(bytes);
    });
    if (!result.ok) throw Error('Invalid SGF');
    return result.preview.record;
  } finally {
    reader.dispose();
  }
}

async function change(
  name: string,
  expected: string | undefined,
  signal: AbortSignal,
  next?: { entry: LibraryEntry; file: File },
) {
  const save = () =>
    transaction<void>('readwrite', signal, (tx, finish) => {
      const entries = tx.objectStore('entries'),
        sources = tx.objectStore('sources');
      const request = entries.getAll();
      request.onsuccess = () => {
        const all: LibraryEntry[] = request.result;
        const prior = all.find((e) => e.name === name);
        if (signal.aborted || prior?.digest !== expected) {
          tx.abort();
          return;
        }
        if (next) {
          const bytes =
            all.reduce((sum, e) => sum + e.bytes, 0) - (prior?.bytes ?? 0) + next.entry.bytes;
          if ((!prior && all.length >= 64) || bytes > 64 * 1024 * 1024) {
            tx.abort();
            return;
          }
          entries.put(next.entry);
          sources.put(next.file, name);
        } else {
          entries.delete(name);
          sources.delete(name);
        }
        finish();
      };
    });
  try {
    await save();
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error;
    await cache('clear', signal);
    await save();
  }
  if (expected && expected !== next?.entry.digest) await cache('delete', signal, expected);
}

export function removeRecord(entry: LibraryEntry, signal: AbortSignal) {
  return change(entry.name, entry.digest, signal);
}

export async function addRecord(
  file: File,
  signal: AbortSignal,
  approve: (name: string) => boolean,
) {
  if (file.size > DEFAULT_SGF_LIMITS.maxBytes) throw RangeError('SGF too large');
  const bytes = new Uint8Array(await file.arrayBuffer()),
    digest = await fingerprint(bytes);
  const prior = (await listRecords(signal)).find((entry) => entry.name === file.name);
  signal.throwIfAborted();
  if (prior?.digest === digest) return 'unchanged';
  if (prior && !approve(file.name)) return 'skipped';
  const record = await parseSource(bytes, signal);
  const fields = new Set<string>();
  for (const root of record.games) {
    const { width, height } = sgfBoardSize(root);
    fields.add(width + '×' + height);
    for (const key of ['GN', 'PB', 'PW', 'DT', 'RE']) {
      const value = root.properties[key]?.[0];
      if (value) fields.add(value);
    }
  }
  const entry = {
    name: file.name,
    digest,
    bytes: file.size,
    games: record.games.length,
    metadata: [...fields].join(' · '),
  };
  await change(file.name, prior?.digest, signal, { entry, file });
  return 'saved';
}

// Keep quota failures and cache format upgrades independent of the source transaction.
async function cache(
  action: 'read' | 'write' | 'delete' | 'clear',
  signal: AbortSignal,
  digest = '',
  bytes?: Uint8Array<ArrayBuffer>,
) {
  let db: IDBDatabase | undefined;
  try {
    const key = POSITION_INDEX_VERSION + ':' + digest;
    const checksum = bytes ? await fingerprint(bytes) : undefined;
    db = await database('cache', signal);
    signal.throwIfAborted();
    const tx = db.transaction('indexes', action === 'read' ? 'readonly' : 'readwrite');
    const store = tx.objectStore('indexes');
    const request =
      action === 'read'
        ? store.get(key)
        : action === 'write'
          ? store.put({ key, checksum, bytes }, key)
          : action === 'delete'
            ? store.delete(key)
            : store.clear();
    await waitForTransaction(tx, signal);
    if (action === 'read') {
      const value = request.result;
      if (
        value?.key === key &&
        value.bytes instanceof Uint8Array &&
        value.bytes.length <= 64 * 1024 * 1024 &&
        value.checksum === (await fingerprint(value.bytes))
      )
        return decodePositionIndex(value.bytes);
    }
  } catch {
    // Missing, malformed or unavailable cache: use the verified original.
  } finally {
    db?.close();
  }
  return undefined;
}

// Disposable derived data. File bytes and metadata stay in separate stores.
export class LibraryIndexes {
  #items = new Map<string, PositionSearchIndex>();
  async get(digest: string, read: () => Promise<SgfRecord>, signal: AbortSignal) {
    signal.throwIfAborted();
    let index = this.#items.get(digest);
    index ??= await cache('read', signal, digest);
    signal.throwIfAborted();
    if (!index) {
      index = await createAsyncPositionIndex(await read(), { signal });
      signal.throwIfAborted();
      await cache('write', signal, digest, encodePositionIndex(index));
      signal.throwIfAborted();
      // Another tab may have removed or replaced the source during replay.
      const active = await listRecords(signal).catch(() => undefined);
      if (active && !active.some((e) => e.digest === digest)) await cache('delete', signal, digest);
    }
    signal.throwIfAborted();
    this.#items.delete(digest);
    this.#items.set(digest, index);
    let size = 0;
    for (const value of this.#items.values()) size += value.size;
    while (this.#items.size > 1 && (size > 25000 || this.#items.size > 4)) {
      const oldest = this.#items.entries().next().value!;
      this.#items.delete(oldest[0]);
      size -= oldest[1].size;
    }
    return index;
  }
}
