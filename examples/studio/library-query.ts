import {
  createAsyncRecordSearchSession,
  selectContinuation,
  type Continuation,
  type PositionPattern,
  type RecordSearchCriteria,
  type RecordSearchSession,
  type RecordSearchHit,
} from '@0disoft/banora/record-search';
import {
  UnavailableSourceError,
  LibraryIndexes,
  readSource,
  parseSource,
  type LibraryEntry,
} from './record-library.js';
export type Selection = Pick<Continuation, 'color' | 'move'>;
export interface Query {
  selection?: Selection;
  entry: LibraryEntry;
  pattern?: PositionPattern;
  criteria?: RecordSearchCriteria;
  offset: number;
}
export function sliceResults(session: RecordSearchSession, offset: number, selection?: Selection) {
  if (selection) session = selectContinuation(session, selection);
  const hits: RecordSearchHit[] = [];
  for (let i = offset; i < Math.min(session.total, offset + 10); i++)
    hits.push(session.page({ offset: i, limit: 1 }).hits[0]!);
  return {
    hits,
    total: session.total,
    continuations: offset === 0 ? session.continuations : undefined,
  };
}
export type LibraryPage = ReturnType<typeof sliceResults>;

// Keep the existing structured-clone format for workers loaded by earlier Studio tabs.
interface LibraryFailure {
  invalid: boolean;
  unavailable: boolean;
}
export type LibraryReply = { page: LibraryPage } | { transportError: true } | LibraryFailure;

export function encodeLibraryFailure(error: unknown): LibraryFailure {
  return {
    invalid: error instanceof TypeError,
    unavailable: error instanceof UnavailableSourceError,
  };
}
export function decodeLibraryFailure(reply: LibraryFailure): Error {
  if (reply?.unavailable) return new UnavailableSourceError();
  return reply?.invalid ? new TypeError() : Error('Library search failed');
}

export class LibraryQuery {
  private indexes = new LibraryIndexes();
  private last?: { key: string; session: RecordSearchSession };
  async run({ entry, pattern, criteria, offset, selection }: Query, signal: AbortSignal) {
    const key = JSON.stringify([entry.digest, pattern, criteria]);
    if (this.last?.key !== key) {
      const read = async () => parseSource(await readSource(entry, signal), signal);
      const session = criteria
        ? await createAsyncRecordSearchSession(await read(), criteria, { signal })
        : await (
            await this.indexes.get(entry.digest, read, signal)
          ).searchAsync(pattern!, { signal });
      signal.throwIfAborted();
      this.last = { key, session };
    }
    return sliceResults(this.last.session, offset, selection);
  }
}
