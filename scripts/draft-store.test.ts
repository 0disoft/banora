import { expect, test } from 'bun:test';
import { DraftStore, isDraftEntry, safeDraftFilename } from '../examples/studio/draft-store.js';

test('draft metadata rejects unknown versions, unsafe names, invalid revisions and timestamps', () => {
  const entry = {
    schemaVersion: 'banora.studio-draft/v1',
    id: 'page-1',
    filename: '한국어.sgf',
    updatedAt: 0,
    revision: 1,
  };
  expect(isDraftEntry(entry)).toBe(true);
  for (const changes of [
    { schemaVersion: 'future' },
    { id: '../file' },
    { filename: '../a.sgf' },
    { filename: 'a\n.sgf' },
    { filename: '' },
    { filename: 'x'.repeat(101) },
    { updatedAt: -1 },
    { updatedAt: Infinity },
    { updatedAt: Number.MAX_SAFE_INTEGER },
    { revision: 0 },
    { revision: 1.5 },
  ])
    expect(isDraftEntry({ ...entry, ...changes })).toBe(false);
  expect(safeDraftFilename('')).toBe('untitled.sgf');
  expect(safeDraftFilename('C:\\private\nfile.sgf')).toBe('C--private-file.sgf');
});
test('unavailable draft storage rejects without browser access or data output', async () => {
  const store = new DraftStore(undefined);
  await expect(store.list()).rejects.toMatchObject({ code: 'unavailable' });
  store.close();
  await expect(store.get('page-1')).rejects.toMatchObject({ code: 'unavailable' });
});

test('blocked IndexedDB access does not prevent startup or poison explicit retries', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  let accesses = 0;
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    get() {
      accesses++;
      throw new DOMException('Fixture denial', 'SecurityError');
    },
  });
  try {
    const store = new DraftStore();
    expect(accesses).toBe(0);
    await expect(store.list()).rejects.toMatchObject({ code: 'unavailable' });
    await expect(store.list()).rejects.toMatchObject({ code: 'unavailable' });
    expect(accesses).toBe(2);
    store.close();
    await expect(store.list()).rejects.toMatchObject({ code: 'unavailable' });
    expect(accesses).toBe(2);
  } finally {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});

test('forced connection closure permits an explicit reopen without stale events evicting it', async () => {
  const payload = { checkpoint: 'retained fixture' };
  const connections: { close(): void; onclose?: () => void; onversionchange?: () => void }[] = [];
  const factory = {
    open() {
      let closed = false;
      const db = {
        close() {
          closed = true;
        },
        onclose: undefined as (() => void) | undefined,
        onversionchange: undefined as (() => void) | undefined,
        transaction() {
          if (closed) throw new DOMException('Closed fixture connection', 'InvalidStateError');
          const transaction = {
            oncomplete: undefined as (() => void) | undefined,
            objectStore() {
              return {
                get() {
                  const request = {
                    result: payload,
                    onsuccess: undefined as (() => void) | undefined,
                  };
                  queueMicrotask(() => {
                    request.onsuccess?.();
                    transaction.oncomplete?.();
                  });
                  return request;
                },
              };
            },
          };
          return transaction;
        },
      };
      connections.push(db);
      const request = { result: db, onsuccess: undefined as (() => void) | undefined };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  } as unknown as IDBFactory;
  const store = new DraftStore(factory);
  try {
    expect(await store.get('retained')).toEqual(payload);
    expect(connections).toHaveLength(1);
    const first = connections[0]!;
    first.close();
    first.onclose?.();
    expect(connections).toHaveLength(1); // No automatic reopen or replayed operation.
    expect(await store.get('retained')).toEqual(payload);
    expect(connections).toHaveLength(2);
    first.onclose?.();
    expect(await store.get('retained')).toEqual(payload);
    expect(connections).toHaveLength(2);
    connections[1]!.onversionchange?.();
    expect(await store.get('retained')).toEqual(payload);
    expect(connections).toHaveLength(3);
  } finally {
    store.close();
  }
  await expect(store.get('retained')).rejects.toMatchObject({ code: 'unavailable' });
  expect(connections).toHaveLength(3);
});

test('draft timeout settles a stalled abort and preserves final write outcomes', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const outcomes = ['stalled', 'commit', 'quota'];
  let aborts = 0;
  const db = {
    close() {},
    transaction() {
      const outcome = outcomes.shift();
      const tx = {
        error: new DOMException('Full', 'QuotaExceededError'),
        onabort() {},
        oncomplete() {},
        objectStore() {
          return {
            get() {
              const request = { result: undefined, onsuccess() {} };
              if (outcome !== 'stalled') queueMicrotask(() => request.onsuccess());
              return request;
            },
            delete() {},
          };
        },
        abort() {
          aborts++;
          if (outcome === 'stalled') return;
          queueMicrotask(() => (outcome === 'commit' ? tx.oncomplete() : tx.onabort()));
          throw new DOMException('Already committing', 'InvalidStateError');
        },
      };
      return tx;
    },
  };
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: {
      open() {
        const request = { result: db, onsuccess() {} };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    },
  });
  const store = new DraftStore();
  try {
    const [read, commit, quota] = await Promise.allSettled([
      store.get('stalled'),
      store.remove('commit', null),
      store.remove('quota', null),
    ]);
    expect(aborts).toBe(3);
    expect(read).toMatchObject({ status: 'rejected', reason: { code: 'timeout' } });
    expect(commit).toEqual({ status: 'fulfilled', value: undefined });
    expect(quota).toMatchObject({ status: 'rejected', reason: { code: 'quota' } });
  } finally {
    store.close();
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
}, 20000);
