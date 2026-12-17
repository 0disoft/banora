import {
  archiveSchema,
  COURSE_ARCHIVE_LIMITS,
  courseProgressFile,
  mergeCourseProgress,
  progressEvent,
  progressKey,
  readCourseProgress,
  readProgressItem,
  serializeCourseProgress,
} from './course-progress.js';
import type { ProgressEvent, PuzzleProgress, PuzzleProgressKey } from './course-progress.js';
import type { CoursePublication } from './course-publication.js';

const database = 'banora.lesson.progress.puzzles';
const storeName = 'puzzles';
const legacyDatabase = 'banora.lesson.progress';
const deadline = 2500;
const actorId = /^[a-f0-9]{32}$/;
const newActor = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

interface StoredPuzzle {
  readonly actor: string;
  readonly item: PuzzleProgress;
}

function openStorage(name: string, store?: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      reject(Error('Lesson storage timed out'));
    }, deadline);
    request.onupgradeneeded = () => {
      if (!store || timedOut) request.transaction?.abort();
      else request.result.createObjectStore(store);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(Error('Lesson storage unavailable'));
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (timedOut) db.close();
      else {
        db.onversionchange = () => db.close();
        resolve(db);
      }
    };
  });
}

type ReadRequest = <T>(request: IDBRequest<T>, receive: (result: T) => void) => void;

function transact<T>(
  db: IDBDatabase,
  name: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore, read: ReadRequest, finish: (value: T) => void) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(name, mode);
    let result: T;
    let error: unknown = Error('Could not persist lesson progress');
    const abort = () => {
      try {
        transaction.abort();
      } catch {
        // The database can commit before dispatching its completion event.
      }
    };
    const timer = setTimeout(abort, deadline);
    const guard = (action: () => void) => {
      try {
        action();
      } catch (cause) {
        error = cause;
        abort();
      }
    };
    transaction.oncomplete = () => {
      clearTimeout(timer);
      resolve(result);
    };
    transaction.onabort = () => {
      clearTimeout(timer);
      reject(error);
    };
    guard(() =>
      operation(
        transaction.objectStore(name),
        (request, receive) => {
          request.onsuccess = () => guard(() => receive(request.result));
        },
        (value) => {
          result = value;
        },
      ),
    );
  });
}

function readRow(value: unknown): StoredPuzzle {
  if (
    !value ||
    typeof value !== 'object' ||
    !('actor' in value) ||
    typeof value.actor !== 'string' ||
    !actorId.test(value.actor) ||
    !('item' in value)
  )
    throw new TypeError('Invalid local lesson progress');
  return { actor: value.actor, item: readProgressItem(value.item) };
}

async function readLegacyCourse(course: string): Promise<readonly PuzzleProgress[]> {
  let db: IDBDatabase | undefined;
  try {
    db = await openStorage(legacyDatabase);
    const saved = await transact<unknown>(db, 'courses', 'readonly', (store, read, finish) =>
      read(store.get(course), finish),
    );
    if (saved && typeof saved === 'object' && 'text' in saved && typeof saved.text === 'string') {
      const payload = readCourseProgress(saved.text, course);
      if (payload.schemaVersion !== archiveSchema) return payload.items;
    }
  } catch {
    // An absent or damaged old store does not prevent saving new work.
  } finally {
    db?.close();
  }
  return [];
}

// The merge algorithm shares untouched replicas. Take ownership before queuing.
function snapshotProgress(items: readonly PuzzleProgress[]): PuzzleProgress[] {
  return items.map(({ chapter, puzzle, fingerprint, replicas }) => ({
    chapter,
    puzzle,
    fingerprint,
    replicas: replicas.map(({ id, correct, incorrect, hints, hintAt, last }) => ({
      id,
      correct,
      incorrect,
      hints,
      ...(hintAt !== undefined && { hintAt }),
      ...(last && { last: { at: last.at, outcome: last.outcome, assisted: last.assisted } }),
    })),
  }));
}

/** Write only the active puzzle. Course-wide reads are reserved for refresh and transfer. */
export class CourseProgressStore {
  #items = new Map<string, PuzzleProgress>();
  #pending = Promise.resolve();
  #storage?: Promise<IDBDatabase>;
  #closed = false;
  #lastSavedAt?: number;
  get lastSavedAt() {
    return this.#lastSavedAt;
  }
  #persistent: boolean;
  readonly #actor = newActor();
  readonly #volatileActor = newActor();

  constructor(
    readonly course: string,
    private readonly preview = false,
    private readonly publication?: CoursePublication,
  ) {
    if (publication) this.publication = { ...publication };
    this.#persistent = !preview;
  }

  get persistent() {
    return this.#persistent;
  }

  items() {
    return this.#items;
  }

  refresh(historical: readonly PuzzleProgress[] = []) {
    if (this.preview) return this.#queue(async () => {});
    const snapshot = snapshotProgress(historical);
    return this.#queue(async () => {
      const legacy = this.publication ? [] : await readLegacyCourse(this.course);
      try {
        await this.#merge(mergeCourseProgress(legacy, snapshot));
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        // A full course can still load and add attempts to its existing puzzles.
        await this.#merge([]);
      }
    });
  }

  merge(items: readonly PuzzleProgress[]) {
    const snapshot = snapshotProgress(items);
    return this.#queue(() => this.#merge(snapshot));
  }

  record(input: PuzzleProgressKey, action: ProgressEvent, now: number) {
    const { chapter, puzzle, fingerprint } = input;
    const key = { chapter, puzzle, fingerprint };
    const event: ProgressEvent =
      action.type === 'hint' ? { type: 'hint' } : { type: action.type, assisted: action.assisted };
    return this.#queue(async () => {
      const id = progressKey(key);
      const update = (before: PuzzleProgress | undefined, actor: string) =>
        mergeCourseProgress(before ? [before] : [], [
          progressEvent(key, before, actor, event, now),
        ])[0]!;
      if (this.#persistent) {
        try {
          const db = await this.#open();
          const item = await transact<PuzzleProgress>(
            db,
            storeName,
            'readwrite',
            (store, read, finish) => {
              const rowKey = [this.course, id];
              read(store.get(rowKey), (value) => {
                const put = (row?: StoredPuzzle) => {
                  const actor = row?.actor ?? this.#actor;
                  const item = update(row?.item, actor);
                  store.put({ actor, item }, rowKey);
                  finish(item);
                };
                if (value !== undefined) {
                  const row = readRow(value);
                  if (progressKey(row.item) !== id)
                    throw new TypeError('Mismatched local progress');
                  this.#items.set(id, row.item);
                  put(row);
                } else {
                  read(store.count(this.#range()), (count) => {
                    if (count >= COURSE_ARCHIVE_LIMITS.items)
                      throw new RangeError('Too many lesson progress entries');
                    put();
                  });
                }
              });
            },
          );
          this.#lastSavedAt = Date.now();
          this.#items.set(id, item);
          return;
        } catch (error) {
          if (error instanceof RangeError) throw error;
          this.#persistent = false;
        }
      }
      if (!this.#items.has(id) && this.#items.size >= COURSE_ARCHIVE_LIMITS.items)
        throw new RangeError('Too many lesson progress entries');
      this.#items.set(id, update(this.#items.get(id), this.#volatileActor));
    });
  }

  async export(selection?: ReadonlySet<string>) {
    const keys = selection && new Set(selection);
    await this.refresh();
    const all = [...this.#items.values()];
    if (this.publication) {
      const items = keys ? all.filter((item) => keys.has(progressKey(item))) : all;
      return serializeCourseProgress(courseProgressFile(this.publication, items));
    }
    if (!keys) return serializeCourseProgress(courseProgressFile(this.course, all, true));
    const visible = all.filter((item) => keys.has(progressKey(item)));
    try {
      return serializeCourseProgress(courseProgressFile(this.course, visible));
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return serializeCourseProgress(courseProgressFile(this.course, visible, true));
    }
  }

  close() {
    this.#closed = true;
    void this.#pending.then(() =>
      this.#storage?.then(
        (db) => db.close(),
        () => {},
      ),
    );
  }

  #range() {
    return IDBKeyRange.bound([this.course], [this.course, []], false, true);
  }

  #open() {
    return (this.#storage ??= openStorage(database, storeName));
  }

  #queue(change: () => Promise<void>) {
    if (this.#closed) return Promise.reject(Error('Lesson storage closed'));
    const work = this.#pending.then(change);
    this.#pending = work.catch(() => {});
    return work;
  }

  #remember(items: readonly PuzzleProgress[]) {
    this.#items = new Map(items.map((item) => [progressKey(item), item]));
  }

  recover() {
    return this.#queue(async () => {
      if (this.preview || this.#persistent) return;
      await this.#storage?.then(
        (db) => db.close(),
        () => {},
      );
      this.#storage = undefined;
      const memory = [...this.#items.values()].map((item) => readProgressItem(item));
      await this.#merge(memory, true);
    });
  }
  async #merge(incoming: readonly PuzzleProgress[], recovering = false) {
    if (this.#persistent || recovering) {
      try {
        const db = await this.#open();
        let wrote = false;
        const next = await transact<readonly PuzzleProgress[]>(
          db,
          storeName,
          incoming.length ? 'readwrite' : 'readonly',
          (store, read, finish) => {
            let persistedKeys: IDBValidKey[] | undefined;
            if (recovering)
              read(store.getAllKeys(this.#range(), COURSE_ARCHIVE_LIMITS.items + 1), (keys) => {
                persistedKeys = keys;
              });
            read(store.getAll(this.#range(), COURSE_ARCHIVE_LIMITS.items + 1), (values) => {
              const rows = values.map(readRow);
              if (
                recovering &&
                rows.some((row, i) => {
                  const key = persistedKeys?.[i];
                  return (
                    !Array.isArray(key) ||
                    key.length !== 2 ||
                    key[0] !== this.course ||
                    key[1] !== progressKey(row.item)
                  );
                })
              )
                throw new TypeError('Mismatched stored progress');
              const existing = new Map(rows.map((row) => [progressKey(row.item), row]));
              if (rows.length !== existing.size || rows.length > COURSE_ARCHIVE_LIMITS.items)
                throw new TypeError('Invalid local lesson progress');
              const persisted = rows.map(({ item }) => item);
              if (!recovering) this.#remember(persisted);
              const merged = mergeCourseProgress(persisted, incoming);
              const changed = new Set(incoming.map(progressKey));
              for (const item of merged) {
                const id = progressKey(item);
                if (!changed.has(id)) continue;
                const old = existing.get(id);
                if (old && JSON.stringify(old.item) === JSON.stringify(item)) continue;
                wrote = true;
                store.put({ actor: old?.actor ?? this.#actor, item }, [this.course, id]);
              }
              finish(merged);
            });
          },
        );
        this.#persistent = true;
        if (wrote) this.#lastSavedAt = Date.now();
        this.#remember(next);
        return;
      } catch (error) {
        if (recovering || error instanceof RangeError) throw error;
        this.#persistent = false;
      }
    }
    this.#remember(mergeCourseProgress([...this.#items.values()], incoming));
  }
}
