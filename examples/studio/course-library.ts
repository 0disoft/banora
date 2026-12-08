import { COURSE_LIMITS, isCourseLineage } from '@0disoft/banora/course';
import type { CourseRecoveryDraft } from './course-jobs.js';
import { DraftError, guarded } from './draft-errors.js';

export interface CourseLibraryEntry {
  readonly id: string;
  readonly revision: string;
  readonly title: string;
  readonly updatedAt: number;
  readonly chapters: number;
}

type Chapter = Omit<CourseRecoveryDraft['chapters'][number], 'source'>;
type Draft = Omit<CourseRecoveryDraft, 'chapters'> & { chapters: readonly Chapter[] };
type Catalog = { entries: readonly CourseLibraryEntry[]; unreadableLegacy?: boolean };
type Source = { source: Blob };
type Reference = { references: number; bytes: number };
export type CourseLibraryListing = Catalog;
export const COURSE_LIBRARY_LIMIT = 20;

const oldCatalogKey = ['course-library-catalog'];
const oldDraftKey = (id: string) => ['course-library-draft', id];
const oldSourceKey = (hash: string) => ['course-library-source', hash];
const catalogKey = ['course-library-v2-catalog'];
const draftKey = (id: string) => ['course-library-v2-draft', id];
const sourceKey = (hash: string) => ['course-library-v2-source', hash];
const referenceKey = (hash: string) => ['course-library-v2-reference', hash];
const legacyKey = ['local-course-draft'];
const legacySource = (hash: string) => ['local-course-source', hash];
const legacyId = 'legacy';
const catalogSchema = 'banora.studio-course-library/v2';
const draftSchema = 'banora.studio-course-library-draft/v2';
const sha256 = /^[a-f0-9]{64}$/;
const identifier = /^[A-Za-z0-9_-]{1,80}$/;
const invalid = () => new DraftError('invalid');

type Receive<T> = (value: T) => void;
type Fail = (error: DraftError) => void;

function read<T>(store: IDBObjectStore, key: IDBValidKey, fail: Fail, receive: Receive<T>) {
  const request = store.get(key);
  request.onsuccess = guarded(fail, () => receive(request.result));
}

function storedDraft(input: unknown): input is Draft {
  const value = input as Draft | undefined;
  return (
    typeof value?.title === 'string' &&
    value.title.length <= COURSE_LIMITS.title &&
    (value.lineage === undefined || isCourseLineage(value.lineage)) &&
    (value.courseId === undefined || isCourseLineage(value.courseId)) &&
    (value.assignmentId === undefined || isCourseLineage(value.assignmentId)) &&
    Array.isArray(value.chapters) &&
    value.chapters.length <= COURSE_LIMITS.chapters &&
    value.chapters.every(
      (chapter) =>
        chapter && typeof chapter.sourceSha256 === 'string' && sha256.test(chapter.sourceSha256),
    )
  );
}

function putCatalog(store: IDBObjectStore, catalog: Catalog) {
  store.put({ id: catalogKey, schemaVersion: catalogSchema, ...catalog });
}

function putDraft(store: IDBObjectStore, id: string, draft: Draft) {
  store.put({ id: draftKey(id), schemaVersion: draftSchema, ...draft });
}

function readSources<T>(
  store: IDBObjectStore,
  hashes: Iterable<string>,
  key: (hash: string) => readonly string[],
  fail: Fail,
  receive: Receive<Map<string, T | undefined>>,
) {
  const keys = [...new Set(hashes)];
  const sources = new Map<string, T | undefined>();
  if (!keys.length) return receive(sources);
  for (const hash of keys) {
    read<T | undefined>(store, [...key(hash)], fail, (source) => {
      sources.set(hash, source);
      if (sources.size === keys.length) receive(sources);
    });
  }
}

type StoredCatalog = Catalog & { schemaVersion: string };

function checkedCatalog(saved: StoredCatalog, schema: string): Catalog {
  if (
    saved?.schemaVersion !== schema ||
    !Array.isArray(saved.entries) ||
    saved.entries.length > COURSE_LIBRARY_LIMIT ||
    saved.entries.some(
      (item) =>
        !item ||
        typeof item.id !== 'string' ||
        !identifier.test(item.id) ||
        typeof item.revision !== 'string' ||
        typeof item.title !== 'string' ||
        item.title.length > COURSE_LIMITS.title ||
        !Number.isSafeInteger(item.updatedAt) ||
        !Number.isSafeInteger(item.chapters) ||
        item.chapters < 0 ||
        item.chapters > COURSE_LIMITS.chapters,
    ) ||
    new Set(saved.entries.map(({ id }) => id)).size !== saved.entries.length
  )
    throw invalid();
  return { entries: saved.entries, unreadableLegacy: saved.unreadableLegacy === true };
}

function withCatalog(store: IDBObjectStore, fail: Fail, receive: Receive<Catalog>) {
  read<StoredCatalog | undefined>(store, catalogKey, fail, (saved) => {
    if (saved !== undefined) return receive(checkedCatalog(saved, catalogSchema));
    read<StoredCatalog | undefined>(store, oldCatalogKey, fail, (old) => {
      if (old !== undefined) {
        const catalog = checkedCatalog(old, 'banora.studio-course-library/v1');
        return copyCatalog(store, catalog, fail, receive);
      }
      importSingleDraft(store, fail, receive);
    });
  });
}

function copyCatalog(
  store: IDBObjectStore,
  catalog: Catalog,
  fail: Fail,
  receive: Receive<Catalog>,
) {
  readSources<Draft & { schemaVersion: string }>(
    store,
    catalog.entries.map(({ id }) => id),
    oldDraftKey,
    fail,
    (drafts) => {
      const counts = new Map<string, number>();
      for (const [id, draft] of drafts) {
        if (draft?.schemaVersion !== 'banora.studio-course-library-draft/v1' || !storedDraft(draft))
          throw invalid();
        for (const hash of new Set(draft.chapters.map(({ sourceSha256 }) => sourceSha256)))
          counts.set(hash, (counts.get(hash) ?? 0) + 1);
        const { title, lineage, chapters } = draft;
        putDraft(store, id, { title, lineage, courseId: lineage ?? crypto.randomUUID(), chapters });
      }
      readSources<Source>(store, counts.keys(), oldSourceKey, fail, (sources) => {
        for (const [hash, row] of sources) {
          const source = row?.source;
          if (!(source instanceof Blob) || source.size > COURSE_LIMITS.sourceBytes) throw invalid();
          store.put({ id: sourceKey(hash), source });
          store.put({ id: referenceKey(hash), references: counts.get(hash)!, bytes: source.size });
        }
        putCatalog(store, catalog);
        receive(catalog);
      });
    },
  );
}

function importSingleDraft(store: IDBObjectStore, fail: Fail, receive: Receive<Catalog>) {
  read<(Draft & { schemaVersion: string; revision: string }) | undefined>(
    store,
    legacyKey,
    fail,
    (legacy) => {
      if (legacy === undefined) {
        const catalog = { entries: [] };
        putCatalog(store, catalog);
        return receive(catalog);
      }
      const unreadable = () => {
        const catalog = { entries: [], unreadableLegacy: true };
        putCatalog(store, catalog);
        receive(catalog);
      };
      if (
        legacy?.schemaVersion !== 'banora.studio-course-draft/v1' ||
        typeof legacy.revision !== 'string' ||
        !storedDraft(legacy)
      )
        return unreadable();
      readSources<{ source?: Blob }>(
        store,
        legacy.chapters.map(({ sourceSha256 }) => sourceSha256),
        legacySource,
        fail,
        (sources) => {
          if ([...sources.values()].some((row) => !(row?.source instanceof Blob)))
            return unreadable();
          for (const [hash, row] of sources) {
            const source = row!.source!;
            store.put({ id: sourceKey(hash), source });
            store.put({ id: referenceKey(hash), references: 1, bytes: source.size });
          }
          const { title, lineage, chapters, revision } = legacy;
          putDraft(store, legacyId, {
            title,
            lineage,
            courseId: lineage ?? crypto.randomUUID(),
            chapters,
          });
          const catalog = {
            entries: [{ id: legacyId, revision, title, updatedAt: 0, chapters: chapters.length }],
          };
          putCatalog(store, catalog);
          receive(catalog);
        },
      );
    },
  );
}

function getDraft(store: IDBObjectStore, id: string, fail: Fail, receive: Receive<Draft>) {
  read<Draft & { schemaVersion: string }>(store, draftKey(id), fail, (draft) => {
    if (draft?.schemaVersion !== draftSchema || !storedDraft(draft)) throw invalid();
    receive(draft);
  });
}

export function listCourses(
  store: IDBObjectStore,
  result: Receive<CourseLibraryListing>,
  fail: Fail,
) {
  withCatalog(store, fail, result);
}

export function readCourse(
  store: IDBObjectStore,
  id: string,
  result: Receive<{ entry: CourseLibraryEntry; draft: CourseRecoveryDraft } | undefined>,
  fail: Fail,
) {
  withCatalog(store, fail, ({ entries }) => {
    const entry = entries.find((item) => item.id === id);
    if (!entry) return result(undefined);
    getDraft(store, id, fail, (draft) => {
      readSources<Source>(
        store,
        draft.chapters.map(({ sourceSha256 }) => sourceSha256),
        sourceKey,
        fail,
        (sources) => {
          const chapters = draft.chapters.map((chapter) => {
            const source = sources.get(chapter.sourceSha256)?.source;
            if (!(source instanceof Blob)) throw invalid();
            return { ...chapter, source };
          });
          const { title, lineage, courseId, assignmentId } = draft;
          result({ entry, draft: { title, lineage, courseId, assignmentId, chapters } });
        },
      );
    });
  });
}

function updateReferences(
  store: IDBObjectStore,
  previous: readonly Chapter[],
  next: ReadonlyMap<string, Blob>,
  fail: Fail,
  finish: () => void,
) {
  const old = new Set(previous.map(({ sourceSha256 }) => sourceSha256));
  const changed = [...old].filter((hash) => !next.has(hash));
  for (const hash of next.keys()) if (!old.has(hash)) changed.push(hash);
  readSources<Reference>(store, changed, referenceKey, fail, (sources) => {
    for (const [hash, row] of sources) {
      const adding = next.has(hash);
      if (row === undefined) {
        if (!adding) throw invalid();
        const source = next.get(hash)!;
        store.put({ id: sourceKey(hash), source });
        store.put({ id: referenceKey(hash), references: 1, bytes: source.size });
      } else {
        if (
          !Number.isSafeInteger(row.references) ||
          row.references < 1 ||
          (adding && row.bytes !== next.get(hash)!.size)
        )
          throw invalid();
        const references = row.references + (adding ? 1 : -1);
        if (references) store.put({ id: referenceKey(hash), references, bytes: row.bytes });
        else {
          store.delete(referenceKey(hash));
          store.delete(sourceKey(hash));
        }
      }
    }
    finish();
  });
}

export function saveCourse(
  store: IDBObjectStore,
  id: string,
  draft: CourseRecoveryDraft,
  expected: string | undefined,
  result: Receive<CourseLibraryEntry>,
  fail: Fail,
) {
  if (!identifier.test(id) || !storedDraft(draft)) throw invalid();
  const blobs = new Map<string, Blob>();
  let bytes = 0;
  const chapters = draft.chapters.map(
    ({ source, sourceSha256, id, title, positions, puzzles, positionIds }) => {
      if (!(source instanceof Blob) || source.size > COURSE_LIMITS.sourceBytes) throw invalid();
      if (!blobs.has(sourceSha256)) bytes += source.size;
      blobs.set(sourceSha256, source);
      return { sourceSha256, id, title, positions, puzzles, positionIds };
    },
  );
  if (bytes > COURSE_LIMITS.bytes) throw invalid();
  withCatalog(store, fail, (catalog) => {
    const current = catalog.entries.find((item) => item.id === id);
    if (current?.revision !== expected) throw new DraftError('conflict');
    if (!current && catalog.entries.length >= COURSE_LIBRARY_LIMIT) throw new DraftError('full');
    const commit = (previous: readonly Chapter[]) =>
      updateReferences(store, previous, blobs, fail, () => {
        const entry = {
          id,
          revision: crypto.randomUUID(),
          title: draft.title,
          updatedAt: Date.now(),
          chapters: chapters.length,
        };
        const { title, lineage, courseId, assignmentId } = draft;
        putDraft(store, id, { title, lineage, courseId, assignmentId, chapters });
        putCatalog(store, {
          ...catalog,
          entries: [entry, ...catalog.entries.filter((item) => item.id !== id)],
        });
        result(entry);
      });
    if (current) getDraft(store, id, fail, ({ chapters }) => commit(chapters));
    else commit([]);
  });
}

export function deleteCourse(
  store: IDBObjectStore,
  entry: CourseLibraryEntry,
  result: Receive<void>,
  fail: Fail,
) {
  withCatalog(store, fail, (catalog) => {
    if (catalog.entries.find(({ id }) => id === entry.id)?.revision !== entry.revision)
      throw new DraftError('conflict');
    getDraft(store, entry.id, fail, ({ chapters }) =>
      updateReferences(store, chapters, new Map(), fail, () => {
        store.delete(draftKey(entry.id));
        putCatalog(store, {
          ...catalog,
          entries: catalog.entries.filter(({ id }) => id !== entry.id),
        });
        result(undefined);
      }),
    );
  });
}
