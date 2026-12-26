import {
  LibraryQuery,
  encodeLibraryFailure,
  decodeLibraryFailure,
} from '../examples/studio/library-query.js';
import { expect, test } from 'bun:test';
import { searchLibrary, type FetchPage } from '../examples/studio/library-search.js';
import type { Query, LibraryPage } from '../examples/studio/library-query.js';
import { LibraryLane } from '../examples/studio/library-lane.js';
import { listRecords, UnavailableSourceError } from '../examples/studio/record-library.js';

const file = (name: string, digest = name) => ({ name, digest, bytes: 10, games: 1, metadata: '' });
const query = { criteria: { query: 'opening' } };
const page: LibraryPage = { total: 12, hits: [], continuations: undefined };

test('a missing representative retries the surviving copies once and pages from the new source', async () => {
  const calls: string[] = [];
  const lane = {
    async run({ entry, offset }: Query) {
      calls.push(entry.name + '@' + offset);
      if (entry.name === 'missing') throw new UnavailableSourceError();
      return page;
    },
  };
  const files = [file('missing', 'x'), file('single'), file('copy', 'x'), file('last', 'x')];
  const progress: number[][] = [];
  const pages: FetchPage[] = [];
  const result = await searchLibrary(
    files,
    [lane],
    query,
    new AbortController().signal,
    (batch) => {
      progress.push([batch.done, batch.total]);
      if (batch.page) pages.push(batch.fetch);
    },
  );
  expect(result).toEqual({ total: 36, failed: 1 });
  expect(progress).toEqual([
    [1, 0],
    [2, 12],
    [4, 36],
  ]);
  await pages[1]!(10);
  expect(calls).toEqual(['missing@0', 'single@0', 'copy@0', 'copy@10']);
});

test('unreadable stored blob fails only its own file and a healthy copy remains searchable', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const healthy = new Blob(['(;SZ[9]C[opening])']);
  const broken = new Blob([healthy]);
  broken.arrayBuffer = async () => {
    throw new DOMException('Fixture read failure', 'NotReadableError');
  };
  const digest = Buffer.from(
    await crypto.subtle.digest('SHA-256', await healthy.arrayBuffer()),
  ).toString('hex');
  const reads: string[] = [];
  const db = {
    close() {},
    transaction() {
      const tx = {
        oncomplete: () => {},
        objectStore() {
          return {
            get(name: string) {
              reads.push(name);
              const request = { result: name === 'broken' ? broken : healthy, onsuccess: () => {} };
              queueMicrotask(() => {
                request.onsuccess();
                tx.oncomplete();
              });
              return request;
            },
          };
        },
      };
      return tx;
    },
  };
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: {
      open() {
        const request = { result: db, onsuccess: () => {} };
        queueMicrotask(() => request.onsuccess());
        return request;
      },
    },
  });
  try {
    const hits: string[] = [];
    const result = await searchLibrary(
      [file('broken', digest), file('healthy', digest)],
      [new LibraryQuery()],
      query,
      new AbortController().signal,
      (batch) => {
        if (batch.page) hits.push(...batch.page.hits.map((hit) => hit.excerpt));
      },
    );
    expect(reads).toEqual(['broken', 'healthy']);
    expect(result).toEqual({ total: 1, failed: 1 });
    expect(hits).toEqual(['opening']);
  } finally {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});

test('cancelled lanes never publish late pages or start queued files', async () => {
  const controller = new AbortController();
  const started: string[] = [];
  const replies: Array<(page: LibraryPage) => void> = [];
  const lane = {
    run({ entry }: Query) {
      started.push(entry.name);
      return new Promise<LibraryPage>((resolve) => replies.push(resolve));
    },
  };
  const published: string[] = [];
  const result = searchLibrary(
    [file('a'), file('b'), file('c')],
    [lane, lane],
    query,
    controller.signal,
    (batch) => published.push(...batch.entries.map((e) => e.name)),
  );
  expect(started).toEqual(['a', 'b']);
  controller.abort(Error('cancel'));
  for (const resolve of replies) resolve(page);
  await expect(result).rejects.toThrow('cancel');
  expect(started).toEqual(['a', 'b']);
  expect(published).toEqual([]);
});

test('worker errors retain the original payload and library retry classification', () => {
  const invalid = encodeLibraryFailure(new TypeError('bad pattern'));
  const missing = encodeLibraryFailure(new UnavailableSourceError());
  const failed = encodeLibraryFailure(new Error('read failed'));
  expect(invalid).toEqual({ invalid: true, unavailable: false });
  expect(missing).toEqual({ invalid: false, unavailable: true });
  expect(failed).toEqual({ invalid: false, unavailable: false });
  expect(decodeLibraryFailure(structuredClone(invalid))).toBeInstanceOf(TypeError);
  expect(decodeLibraryFailure(structuredClone(missing))).toBeInstanceOf(UnavailableSourceError);
  expect(decodeLibraryFailure(structuredClone(failed)).constructor).toBe(Error);
});

test('cancelled database opens release the local lane and close late connections', async () => {
  const db = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const worker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  const lane = new LibraryLane();
  try {
    Object.defineProperty(globalThis, 'Worker', { configurable: true, value: undefined });
    for (const mode of ['text', 'position']) {
      const started = Promise.withResolvers<void>();
      let opens = 0,
        closed = 0;
      const request = {
        result: {
          close() {
            closed++;
          },
        },
        onsuccess() {},
      };
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: {
          open() {
            if (++opens > 1) throw Error('next request reached storage');
            started.resolve();
            return request;
          },
        },
      });
      const job = new AbortController();
      const base = { entry: file('a'), offset: 0 };
      const first = lane.run(
        mode === 'text' ? { ...base, ...query } : { ...base, pattern: { rows: ['X'] } },
        job.signal,
      );
      await started.promise;
      job.abort();
      const second = lane.run({ ...base, ...query }, new AbortController().signal);
      await expect(first).rejects.toMatchObject({ name: 'AbortError' });
      await expect(second).rejects.toThrow('next request reached storage');
      request.onsuccess();
      expect(closed).toBe(1);
      expect(opens).toBe(2);
    }
  } finally {
    lane.stop();
    if (worker) Object.defineProperty(globalThis, 'Worker', worker);
    else Reflect.deleteProperty(globalThis, 'Worker');
    if (db) Object.defineProperty(globalThis, 'indexedDB', db);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});

test('an unresponsive library open times out and a late upgrade is aborted', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  let aborted = false;
  const request = {
    transaction: {
      abort() {
        aborted = true;
      },
    },
    onupgradeneeded() {},
  };
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: { open: () => request },
  });
  try {
    await expect(listRecords()).rejects.toMatchObject({ name: 'TimeoutError' });
    request.onupgradeneeded();
    expect(aborted).toBe(true);
  } finally {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
}, 10000);
