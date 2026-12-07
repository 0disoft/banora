import type { RecordCheckpoint } from '@0disoft/banora/checkpoint';
import type { StudyProject } from '@0disoft/banora/study-project';
import { ANALYSIS_REVIEW_LIMITS } from '@0disoft/banora/analysis';
import type { AnalysisReviewProgressUpdate, AnalysisSettings } from '@0disoft/banora/analysis';
import type { CourseRecoveryDraft } from './course-jobs.js';

type CourseDraftManifest = {
  readonly schemaVersion: 'banora.studio-course-draft/v1';
  readonly id: string[];
  readonly revision: string;
  readonly title: string;
  readonly lineage?: string;
  readonly chapters: readonly Omit<CourseRecoveryDraft['chapters'][number], 'source'>[];
};

export interface ReviewJobSource {
  readonly id: string;
  readonly filename: string;
  readonly checkpoint: RecordCheckpoint;
  readonly settings: AnalysisSettings;
}
export interface ReviewJobEntry {
  readonly id: string;
  readonly filename: string;
  readonly updatedAt?: number;
  readonly game?: number;
  readonly revision: string;
}
export interface SavedReviewJob extends ReviewJobSource {
  readonly revision: string;
  readonly progress: string;
  readonly committed?: ReadonlySet<number>;
}
type ReviewJobManifest = ReviewJobEntry & { readonly bytes: number };
type ReviewResultRecord = { readonly text: Blob; readonly index: number };
export const REVIEW_DRAFT_LIMIT = 4;

export type StudyDraftContent = Pick<StudyProject, 'title' | 'positions' | 'puzzles' | 'review'>;
export type StudyDraftSnapshot = StudyDraftContent & { readonly attachmentsId: string };

export const DRAFT_DATABASE = 'banora.studio.drafts';
export const DRAFT_LIMIT = 20;
export const DRAFT_BACKUP_BYTES = 64 * 1024 * 1024;
export interface DraftEntry {
  readonly schemaVersion: 'banora.studio-draft/v1';
  readonly id: string;
  readonly filename: string;
  readonly updatedAt: number;
  readonly revision: number;
}
export interface StudioDraft extends DraftEntry {
  readonly checkpoint: RecordCheckpoint;
  readonly study?: StudyDraftContent;
}
export type DraftErrorCode =
  | 'unavailable'
  | 'blocked'
  | 'quota'
  | 'full'
  | 'conflict'
  | 'invalid'
  | 'timeout'
  | 'failed';
export class DraftError extends Error {
  constructor(readonly code: DraftErrorCode) {
    super(`Draft storage: ${code}.`);
  }
}
export function safeDraftFilename(input: string): string {
  // oxlint-disable-next-line eslint/no-control-regex -- Remove unsafe filename/control characters from authored names.
  return input.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-').slice(0, 100) || 'untitled.sgf';
}
export function isDraftEntry(input: unknown): input is DraftEntry {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const data = input as Record<string, unknown>;
  return (
    data.schemaVersion === 'banora.studio-draft/v1' &&
    typeof data.id === 'string' &&
    /^[\w-]{1,80}$/.test(data.id) &&
    typeof data.filename === 'string' &&
    data.filename.length > 0 &&
    data.filename.length <= 100 &&
    safeDraftFilename(data.filename) === data.filename &&
    Number.isSafeInteger(data.updatedAt) &&
    (data.updatedAt as number) >= 0 &&
    (data.updatedAt as number) <= 8_640_000_000_000_000 &&
    Number.isSafeInteger(data.revision) &&
    (data.revision as number) >= 1
  );
}
function storageError(error: unknown): DraftError {
  if (error instanceof DraftError) return error;
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  return new DraftError(
    name === 'QuotaExceededError' ? 'quota' : name === 'SecurityError' ? 'unavailable' : 'failed',
  );
}
function guarded(fail: (error: DraftError) => void, action: () => void): () => void {
  return () => {
    try {
      action();
    } catch (error) {
      fail(storageError(error));
    }
  };
}
export interface DraftListing {
  readonly entries: readonly { id: string; entry: DraftEntry | null }[];
  readonly total: number;
}

/** Studio-owned local storage. Two stores keep listings independent of SGF payload size. */
const studyKey = (id: string) => [id, 'study-attachments'];
const reviewSlot = ['local-review-job'];
const reviewSource = ['local-review-source'];
const reviewCatalog = ['local-review-catalog'];
const reviewCatalogSchema = 'banora.studio-review-catalog/v1';
const reviewBase = (id: string) => ['local-review-base', id];
const reviewRow = (id: string, index: number) => ['local-review-result', id, index];
const reviewRows = (id: string) =>
  IDBKeyRange.bound(reviewRow(id, 0), reviewRow(id, ANALYSIS_REVIEW_LIMITS.positions - 1));
const reviewId = /^[A-Za-z0-9_-]{1,80}$/;
const courseSlot = ['local-course-draft'];
const courseSourceKey = (sha256: string) => ['local-course-source', sha256];

function reviewEntries(value: unknown): readonly ReviewJobManifest[] {
  if (value === undefined) return [];
  const data = value as { schemaVersion?: string; jobs?: ReviewJobManifest[] };
  if (
    data?.schemaVersion !== reviewCatalogSchema ||
    !Array.isArray(data?.jobs) ||
    data.jobs.length > REVIEW_DRAFT_LIMIT ||
    data.jobs.some(
      (job) =>
        !job ||
        !reviewId.test(job.id) ||
        typeof job.revision !== 'string' ||
        typeof job.filename !== 'string' ||
        !Number.isSafeInteger(job.updatedAt) ||
        job.updatedAt! < 0 ||
        job.updatedAt! > 8_640_000_000_000_000 ||
        !Number.isSafeInteger(job.bytes) ||
        job.bytes < 0 ||
        job.bytes > ANALYSIS_REVIEW_LIMITS.bytes,
    )
  )
    throw new DraftError('invalid');
  return data.jobs;
}

function legacyReview(job: unknown) {
  if (!job) return;
  const metadata = job as {
    schemaVersion?: string;
    revision?: string;
    jobId?: string;
    progress?: Blob;
  };
  if (
    metadata.schemaVersion !== 'banora.studio-review-job/v1' ||
    typeof metadata.revision !== 'string' ||
    typeof metadata.jobId !== 'string' ||
    !reviewId.test(metadata.jobId) ||
    !(metadata.progress instanceof Blob) ||
    metadata.progress.size > ANALYSIS_REVIEW_LIMITS.bytes
  )
    throw new DraftError('invalid');
  return { id: metadata.jobId, progress: metadata.progress, revision: metadata.revision };
}

function legacySource(
  store: IDBObjectStore,
  id: string,
  consume: (source: ReviewJobSource) => void,
  fail: (error: DraftError) => void,
) {
  const request = store.get(reviewSource);
  request.onsuccess = guarded(fail, () => {
    const source = request.result?.source as ReviewJobSource | undefined;
    if (!source || source.id !== id || typeof source.filename !== 'string')
      return fail(new DraftError('invalid'));
    consume(source);
  });
}

export class DraftStore {
  #opening: Promise<IDBDatabase> | undefined;
  #closed = false;
  constructor(private readonly factory: IDBFactory | undefined = globalThis.indexedDB) {}
  #open(): Promise<IDBDatabase> {
    if (this.#closed || !this.factory) return Promise.reject(new DraftError('unavailable'));
    return (this.#opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      let settled = false;
      const request = this.factory!.open(DRAFT_DATABASE, 1);
      const timer = setTimeout(() => fail(new DraftError('timeout')), 5000);
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(storageError(error));
      };
      request.onupgradeneeded = () => {
        if (settled || this.#closed) {
          request.transaction?.abort();
          return;
        }
        request.result.createObjectStore('entries', { keyPath: 'id' });
        request.result.createObjectStore('drafts', { keyPath: 'id' });
      };
      request.onblocked = () => fail(new DraftError('blocked'));
      request.onerror = () => fail(request.error);
      request.onsuccess = () => {
        const db = request.result;
        if (settled || this.#closed) {
          db.close();
          fail(new DraftError('unavailable'));
          return;
        }
        settled = true;
        clearTimeout(timer);
        const opening = this.#opening;
        const forget = () => {
          if (this.#opening === opening) this.#opening = undefined;
        };
        db.onclose = forget;
        db.onversionchange = () => {
          db.close();
          forget();
        };
        resolve(db);
      };
    }).catch((error) => {
      this.#opening = undefined;
      throw storageError(error);
    }));
  }
  async #transaction<T>(
    mode: IDBTransactionMode,
    action: (
      transaction: IDBTransaction,
      result: (value: T) => void,
      fail: (error: DraftError) => void,
    ) => void,
  ): Promise<T> {
    const db = await this.#open();
    if (this.#closed) throw new DraftError('unavailable');
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(['entries', 'drafts'], mode);
      let value: T;
      let failure: DraftError | undefined;
      const timer = setTimeout(() => {
        failure = new DraftError('timeout');
        transaction.abort();
      }, 10_000);
      transaction.oncomplete = () => {
        clearTimeout(timer);
        resolve(value);
      };
      transaction.onabort = () => {
        clearTimeout(timer);
        reject(failure ?? storageError(transaction.error));
      };
      transaction.onerror = (event) => {
        failure ??= storageError((event.target as IDBRequest).error ?? transaction.error);
      };
      try {
        action(
          transaction,
          (result) => {
            value = result;
          },
          (error) => {
            failure = error;
            transaction.abort();
          },
        );
      } catch (error) {
        failure = storageError(error);
        transaction.abort();
      }
    }).catch((error) => {
      throw storageError(error);
    });
  }
  list(): Promise<DraftListing> {
    return this.#transaction('readonly', (transaction, result) => {
      const store = transaction.objectStore('entries');
      const values = store.getAll(undefined, DRAFT_LIMIT + 1),
        keys = store.getAllKeys(undefined, DRAFT_LIMIT + 1),
        count = store.count();
      count.onsuccess = () =>
        result({
          total: count.result,
          entries: keys.result.flatMap((key, index) =>
            typeof key === 'string'
              ? [
                  {
                    id: key,
                    entry: isDraftEntry(values.result[index])
                      ? (values.result[index] as DraftEntry)
                      : null,
                  },
                ]
              : [],
          ),
        });
    });
  }
  get(id: string): Promise<unknown> {
    return this.#transaction('readonly', (transaction, result, fail) => {
      const drafts = transaction.objectStore('drafts');
      const request = drafts.get(id);
      request.onsuccess = guarded(fail, () => {
        const draft = request.result;
        const attachmentsId = draft?.study?.attachmentsId;
        if (attachmentsId === undefined) {
          result(draft);
          return;
        }
        const attachment = drafts.get(studyKey(id));
        attachment.onsuccess = guarded(fail, () => {
          const value = attachment.result;
          if (typeof attachmentsId !== 'string' || value?.attachmentsId !== attachmentsId) {
            fail(new DraftError('invalid'));
            return;
          }
          const restore = (review: StudyDraftContent['review']) => ({
            ...draft,
            study: {
              title: draft.study.title,
              positions: draft.study.positions,
              puzzles: value.puzzles,
              ...(review && { review }),
            },
          });
          const review = value.review;
          if (review?.archive instanceof Blob) {
            const archive = review.archive as Blob;
            result(archive.text().then((text) => restore({ ...review, archive: text })));
          } else result(restore(review));
        });
      });
    });
  }
  courseRevision(): Promise<string | undefined> {
    return this.#transaction('readonly', (transaction, result) => {
      const request = transaction.objectStore('drafts').get(courseSlot);
      request.onsuccess = () => result(request.result?.revision);
    });
  }

  readCourseDraft(): Promise<{ revision: string; draft: CourseRecoveryDraft } | undefined> {
    return this.#transaction('readonly', (transaction, result, fail) => {
      const store = transaction.objectStore('drafts');
      const request = store.get(courseSlot);
      request.onsuccess = guarded(fail, () => {
        const manifest = request.result as CourseDraftManifest | undefined;
        if (!manifest) return result(undefined);
        if (
          manifest.schemaVersion !== 'banora.studio-course-draft/v1' ||
          typeof manifest.revision !== 'string' ||
          typeof manifest.title !== 'string' ||
          !Array.isArray(manifest.chapters)
        )
          return fail(new DraftError('invalid'));
        const chapters: CourseRecoveryDraft['chapters'][number][] = [];
        const sources = new Map<string, Blob>();
        const hashes = new Set(manifest.chapters.map(({ sourceSha256 }) => sourceSha256));
        if (!hashes.size)
          return result({
            revision: manifest.revision,
            draft: { title: manifest.title, chapters, lineage: manifest.lineage },
          });
        for (const sha256 of hashes) {
          if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256))
            return fail(new DraftError('invalid'));
          const source = store.get(courseSourceKey(sha256));
          source.onsuccess = guarded(fail, () => {
            const blob = source.result?.source;
            if (!(blob instanceof Blob)) return fail(new DraftError('invalid'));
            sources.set(sha256, blob);
            if (sources.size !== hashes.size) return;
            for (const chapter of manifest.chapters)
              chapters.push({ ...chapter, source: sources.get(chapter.sourceSha256)! });
            result({
              revision: manifest.revision,
              draft: { title: manifest.title, chapters, lineage: manifest.lineage },
            });
          });
        }
      });
    });
  }

  saveCourseDraft(
    draft: CourseRecoveryDraft,
    expectedRevision: string | undefined,
  ): Promise<string> {
    return this.#transaction('readwrite', (transaction, result, fail) => {
      const store = transaction.objectStore('drafts');
      const request = store.get(courseSlot);
      request.onsuccess = guarded(fail, () => {
        const previous = request.result as CourseDraftManifest | undefined;
        if (previous?.revision !== expectedRevision) return fail(new DraftError('conflict'));
        const previousSources = new Set(
          previous?.chapters?.map(({ sourceSha256 }) => sourceSha256),
        );
        const nextSources = new Set<string>();
        const chapters = draft.chapters.map(
          ({ source, sourceSha256, id, title, positions, puzzles }) => {
            if (!previousSources.has(sourceSha256) && !nextSources.has(sourceSha256))
              store.put({ id: courseSourceKey(sourceSha256), source });
            nextSources.add(sourceSha256);
            return { sourceSha256, id, title, positions, puzzles };
          },
        );
        for (const sha256 of previousSources)
          if (!nextSources.has(sha256)) store.delete(courseSourceKey(sha256));
        const revision = crypto.randomUUID();
        const manifest: CourseDraftManifest = {
          id: courseSlot,
          schemaVersion: 'banora.studio-course-draft/v1',
          revision,
          title: draft.title,
          lineage: draft.lineage,
          chapters,
        };
        store.put(manifest);
        result(revision);
      });
    });
  }
  listReviewJobs(): Promise<readonly ReviewJobEntry[]> {
    return this.#withReviewCatalog('readonly', (store, jobs, legacy, result, fail) => {
      if (!legacy || jobs.some(({ id }) => id === legacy.id)) return result(jobs);
      legacySource(
        store,
        legacy.id,
        ({ id, filename }) => result([...jobs, { id, filename, revision: legacy.revision }]),
        fail,
      );
    });
  }

  async readReviewJob(id: string): Promise<SavedReviewJob | undefined> {
    if (!reviewId.test(id)) return;
    const stored = await this.#withReviewCatalog<
      | {
          source: ReviewJobSource;
          revision: string;
          progress: Blob;
          rows?: readonly ReviewResultRecord[];
        }
      | undefined
    >('readonly', (store, jobs, legacy, result, fail) => {
      const entry = jobs.find((job) => job.id === id);
      if (!entry) {
        if (legacy?.id !== id) return result(undefined);
        return legacySource(
          store,
          id,
          (source) => result({ source, progress: legacy.progress, revision: legacy.revision }),
          fail,
        );
      }
      const base = store.get(reviewBase(id));
      const rows = store.getAll(reviewRows(id), ANALYSIS_REVIEW_LIMITS.positions);
      rows.onsuccess = guarded(fail, () => {
        const value = base.result;
        const records = rows.result as ReviewResultRecord[];
        if (
          value?.source?.id !== id ||
          !(value.progress instanceof Blob) ||
          value.progress.size > ANALYSIS_REVIEW_LIMITS.bytes ||
          records.some(
            ({ text, index }) =>
              !(text instanceof Blob) ||
              !Number.isSafeInteger(index) ||
              index < 0 ||
              index >= ANALYSIS_REVIEW_LIMITS.positions,
          ) ||
          records.reduce((bytes, { text }) => bytes + text.size, 0) > ANALYSIS_REVIEW_LIMITS.bytes
        )
          return fail(new DraftError('invalid'));
        result({
          source: value.source,
          revision: entry.revision,
          progress: value.progress,
          rows: records,
        });
      });
    });
    if (!stored) return;
    let progress = await stored.progress.text();
    let committed: Set<number> | undefined;
    if (stored.rows) {
      const data = JSON.parse(progress);
      if (!Array.isArray(data?.rows) || data.rows.length > ANALYSIS_REVIEW_LIMITS.positions)
        throw new DraftError('invalid');
      committed = new Set();
      const decoded = await Promise.all(
        stored.rows.map(async ({ index, text }) => ({ index, row: JSON.parse(await text.text()) })),
      );
      for (const { index, row } of decoded) {
        if (index >= data.rows.length || committed.has(index)) throw new DraftError('invalid');
        data.rows[index] = row;
        committed.add(index);
      }
      progress = JSON.stringify(data);
      if (new Blob([progress]).size > ANALYSIS_REVIEW_LIMITS.bytes) throw new DraftError('invalid');
    }
    return { ...stored.source, progress, revision: stored.revision, committed };
  }

  saveReviewJob(
    source: ReviewJobSource,
    game: number,
    update: { base?: string; rows: readonly AnalysisReviewProgressUpdate[] },
    expectedRevision: string | undefined,
  ): Promise<string> {
    const base = update.base === undefined ? undefined : new Blob([update.base]);
    const { id } = source;
    if (!reviewId.test(id)) return Promise.reject(new DraftError('invalid'));
    return this.#withReviewCatalog('readwrite', (store, jobs, legacy, result, fail) => {
      const current = jobs.find((job) => job.id === id);
      const old = legacy?.id === id ? legacy : undefined;
      if ((current?.revision ?? old?.revision) !== expectedRevision)
        return fail(new DraftError('conflict'));
      if (!current && !old && jobs.length + Number(Boolean(legacy)) >= REVIEW_DRAFT_LIMIT)
        return fail(new DraftError('full'));
      if (Boolean(base) === Boolean(current)) return fail(new DraftError('invalid'));
      const bytes = update.rows.reduce(
        (total, row) => total + row.bytesAdded,
        base?.size ?? current?.bytes ?? 0,
      );
      if (!Number.isSafeInteger(bytes) || bytes > ANALYSIS_REVIEW_LIMITS.bytes)
        return fail(new DraftError('full'));
      for (const { index, text } of update.rows)
        store.add({ id: reviewRow(id, index), index, text: new Blob([text]) });
      if (base) store.add({ id: reviewBase(id), source, progress: base });
      if (old) {
        store.delete(reviewSlot);
        store.delete(reviewSource);
      }
      const revision = crypto.randomUUID();
      const entry = { id, revision, filename: source.filename, game, updatedAt: Date.now(), bytes };
      store.put({
        id: reviewCatalog,
        schemaVersion: reviewCatalogSchema,
        jobs: [entry, ...jobs.filter((job) => job.id !== id)],
      });
      result(revision);
    });
  }

  deleteReviewJob(entry: ReviewJobEntry): Promise<void> {
    return this.#withReviewCatalog('readwrite', (store, jobs, legacy, result, fail) => {
      const current = jobs.find(({ id }) => id === entry.id);
      const old = legacy?.id === entry.id ? legacy : undefined;
      if ((current?.revision ?? old?.revision) !== entry.revision)
        return fail(new DraftError('conflict'));
      if (old) {
        store.delete(reviewSlot);
        store.delete(reviewSource);
      }
      if (current) {
        store.delete(reviewBase(entry.id));
        store.delete(reviewRows(entry.id));
        store.put({
          id: reviewCatalog,
          schemaVersion: reviewCatalogSchema,
          jobs: jobs.filter(({ id }) => id !== entry.id),
        });
      }
      result(undefined);
    });
  }

  #withReviewCatalog<T>(
    mode: IDBTransactionMode,
    use: (
      store: IDBObjectStore,
      jobs: readonly ReviewJobManifest[],
      legacy: ReturnType<typeof legacyReview>,
      result: (value: T) => void,
      fail: (error: DraftError) => void,
    ) => void,
  ): Promise<T> {
    return this.#transaction(mode, (transaction, result, fail) => {
      const store = transaction.objectStore('drafts');
      const catalog = store.get(reviewCatalog);
      const slot = store.get(reviewSlot);
      slot.onsuccess = guarded(fail, () => {
        const jobs = reviewEntries(catalog.result);
        use(store, jobs, legacyReview(slot.result), result, fail);
      });
    });
  }
  /** Compare revisions inside the same serialized read/write transaction. */
  save(draft: StudioDraft, expectedRevision: number, study?: StudyDraftSnapshot): Promise<void> {
    if (
      !isDraftEntry(draft) ||
      draft.revision !== expectedRevision + 1 ||
      !Number.isSafeInteger(expectedRevision) ||
      expectedRevision < 0
    )
      return Promise.reject(new DraftError('invalid'));
    return this.#transaction('readwrite', (transaction, result, fail) => {
      const entries = transaction.objectStore('entries');
      const existing = entries.get(draft.id);
      existing.onsuccess = guarded(fail, () => {
        if (
          expectedRevision === 0
            ? existing.result !== undefined
            : !isDraftEntry(existing.result) || existing.result.revision !== expectedRevision
        ) {
          fail(new DraftError('conflict'));
          return;
        }
        const count = entries.count();
        count.onsuccess = guarded(fail, () => {
          if (expectedRevision === 0 && count.result >= DRAFT_LIMIT) {
            fail(new DraftError('full'));
            return;
          }
          const { checkpoint, study: _study, ...entry } = draft;
          const drafts = transaction.objectStore('drafts');
          const previousAttachments = existing.result?.attachmentsId;
          if (study) {
            const { attachmentsId, title, positions, puzzles, review } = study;
            entries.put({ ...entry, attachmentsId });
            drafts.put({ ...entry, checkpoint, study: { title, positions, attachmentsId } });
            if (attachmentsId !== previousAttachments) {
              // Blob-backed archives avoid serializing the full review in the IndexedDB request.
              // Keep a string if UTF-8 decoding would change any of its code units.
              const storedReview = review && {
                settings: review.settings,
                archive:
                  review.archive.startsWith('\uFEFF') || /[\uD800-\uDFFF]/u.test(review.archive)
                    ? review.archive
                    : new Blob([review.archive]),
              };
              drafts.put({ id: studyKey(draft.id), attachmentsId, puzzles, review: storedReview });
            }
          } else {
            entries.put(entry);
            drafts.put({ ...entry, checkpoint });
            drafts.delete(studyKey(draft.id));
          }
          result(undefined);
        });
      });
    });
  }
  /** A changed draft requires refreshing the list before explicit deletion. */
  remove(id: string, expectedRevision: number | null): Promise<void> {
    return this.#transaction('readwrite', (transaction, result, fail) => {
      const request = transaction.objectStore('entries').get(id);
      request.onsuccess = guarded(fail, () => {
        const entry = request.result;
        if (
          entry !== undefined &&
          (isDraftEntry(entry) ? entry.revision !== expectedRevision : expectedRevision !== null)
        ) {
          fail(new DraftError('conflict'));
          return;
        }
        transaction.objectStore('entries').delete(id);
        transaction.objectStore('drafts').delete(id);
        transaction.objectStore('drafts').delete(studyKey(id));
        result(undefined);
      });
    });
  }
  close(): void {
    this.#closed = true;
    void this.#opening?.then(
      (db) => db.close(),
      () => {},
    );
  }
}
