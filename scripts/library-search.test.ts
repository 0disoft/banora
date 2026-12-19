import { encodeLibraryFailure, decodeLibraryFailure } from '../examples/studio/library-query.js';
import { expect, test } from 'bun:test';
import { searchLibrary, type FetchPage } from '../examples/studio/library-search.js';
import type { Query, LibraryPage } from '../examples/studio/library-query.js';
import { UnavailableSourceError } from '../examples/studio/record-library.js';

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
