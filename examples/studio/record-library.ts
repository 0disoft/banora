import { RecordController } from '@0disoft/banora/controller';
import { DEFAULT_SGF_LIMITS, sgfBoardSize } from '@0disoft/banora/sgf';
import type { SgfRecord } from '@0disoft/banora/sgf';
import { createAsyncPositionIndex } from '@0disoft/banora/record-search';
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

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('banora.studio.sgf-library', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('entries', { keyPath: 'name' });
      request.result.createObjectStore('sources');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction, finish: (value: T) => void) => void,
): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['entries', 'sources'], mode);
      let output: T;
      tx.oncomplete = () => resolve(output);
      tx.onabort = () => reject(tx.error ?? Error('Library changed or full'));
      run(tx, (value) => {
        output = value;
      });
    });
  } finally {
    db.close();
  }
}

export function listRecords(): Promise<LibraryEntry[]> {
  return transaction('readonly', (tx, finish) => {
    const request = tx.objectStore('entries').getAll();
    request.onsuccess = () => finish(request.result);
  });
}

export async function readSource(entry: LibraryEntry) {
  const blob = await transaction<Blob>('readonly', (tx, finish) => {
    const request = tx.objectStore('sources').get(entry.name);
    request.onsuccess = () => finish(request.result);
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if ((await fingerprint(bytes)) !== entry.digest) throw Error('Stale source');
  return bytes;
}

export async function parseSource(bytes: Uint8Array, signal: AbortSignal) {
  const reader = new RecordController();
  try {
    const result = await reader.prepareImportAsync(bytes, { signal });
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
  await transaction<void>('readwrite', (tx, finish) => {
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
  const prior = (await listRecords()).find((entry) => entry.name === file.name);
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

// Disposable derived data. File bytes and metadata stay in separate stores.
export class LibraryIndexes {
  #items = new Map<string, PositionSearchIndex>();
  clear() {
    this.#items.clear();
  }
  forget(digest: string) {
    this.#items.delete(digest);
  }
  async get(
    digest: string,
    read: () => Promise<SgfRecord>,
    signal: AbortSignal,
    onProgress: (n: number) => void,
  ) {
    signal.throwIfAborted();
    let index = this.#items.get(digest);
    if (!index) index = await createAsyncPositionIndex(await read(), { signal, onProgress });
    signal.throwIfAborted();
    this.#items.delete(digest);
    this.#items.set(digest, index);
    let size = 0;
    for (const value of this.#items.values()) size += value.size;
    while (size > 50000 || this.#items.size > 8) {
      const oldest = this.#items.entries().next().value!;
      this.#items.delete(oldest[0]);
      size -= oldest[1].size;
    }
    return index;
  }
}
