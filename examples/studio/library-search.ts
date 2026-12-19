import type { LibraryLane } from './library-lane.js';
import type { LibraryPage, Query, Selection } from './library-query.js';
import { UnavailableSourceError, type LibraryEntry } from './record-library.js';

export type FetchPage = (offset: number, selection?: Selection) => Promise<LibraryPage>;

interface LibraryBatch {
  entries: readonly LibraryEntry[];
  page: LibraryPage | undefined;
  fetch: FetchPage;
  done: number;
  total: number;
}

export async function searchLibrary(
  files: readonly LibraryEntry[],
  lanes: readonly Pick<LibraryLane, 'run'>[],
  query: Pick<Query, 'criteria' | 'pattern'>,
  signal: AbortSignal,
  onBatch: (batch: LibraryBatch) => void,
) {
  const groups = new Map<string, LibraryEntry[]>();
  for (const entry of files) {
    const group = groups.get(entry.digest) ?? [];
    group.push(entry);
    groups.set(entry.digest, group);
  }
  const pending = [...groups.values()];
  // All lanes share the iterator, including copies queued after a failed read.
  const queue = pending.values();
  let total = 0,
    done = 0,
    failed = 0;
  await Promise.all(
    lanes.map(async (lane) => {
      for (const entries of queue) {
        signal.throwIfAborted();
        const entry = entries[0]!;
        const fetch: FetchPage = (offset, selection) =>
          lane.run({ entry, offset, selection, ...query }, signal);
        let page: LibraryPage | undefined;
        try {
          page = await fetch(0);
        } catch (error) {
          signal.throwIfAborted();
          if (error instanceof TypeError) throw error;
          // Only the representative was read. Other copies can still succeed.
          if (error instanceof UnavailableSourceError && entries.length > 1)
            pending.push(entries.splice(1));
          failed += entries.length;
        }
        signal.throwIfAborted();
        done += entries.length;
        total += (page?.total ?? 0) * entries.length;
        onBatch({ entries, page, fetch, done, total });
      }
    }),
  );
  signal.throwIfAborted();
  return { total, failed };
}
