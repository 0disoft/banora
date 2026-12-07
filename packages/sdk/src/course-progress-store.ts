import {
  courseProgressFile,
  mergeCourseProgress,
  progressEvent,
  progressKey,
  readCourseProgress,
  serializeCourseProgress,
} from './course-progress.js';
import type { ProgressEvent, PuzzleProgress, PuzzleProgressKey } from './course-progress.js';

const database = 'banora.lesson.progress';
const storeName = 'courses';
const deadline = 2500;
const actorId = /^[a-f0-9]{32}$/;
const newActor = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

type Change = (items: readonly PuzzleProgress[], actor: string) => readonly PuzzleProgress[];

function openStorage(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      reject(Error('Lesson storage timed out'));
    }, deadline);
    request.onupgradeneeded = () => {
      if (timedOut) request.transaction?.abort();
      else request.result.createObjectStore(storeName);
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

/** Hold one bounded course document with a transaction shared by all open lessons. */
export class CourseProgressStore {
  #items: readonly PuzzleProgress[] = [];
  #pending = Promise.resolve();
  #storage?: Promise<IDBDatabase>;
  #closed = false;
  #persistent = true;
  readonly #actor = newActor();
  readonly #volatileActor = newActor();

  constructor(readonly course: string) {}

  get persistent() {
    return this.#persistent;
  }

  items() {
    return this.#items;
  }

  merge(items: readonly PuzzleProgress[]) {
    return this.#queue((existing) => mergeCourseProgress(existing, items));
  }

  record(key: PuzzleProgressKey, event: ProgressEvent, now: number) {
    return this.#queue((items, actor) =>
      mergeCourseProgress(items, [
        progressEvent(
          key,
          items.find((item) => progressKey(item) === progressKey(key)),
          actor,
          event,
          now,
        ),
      ]),
    );
  }

  async export(keys: ReadonlySet<string>) {
    await this.#queue((items) => items);
    return serializeCourseProgress(
      courseProgressFile(
        this.course,
        this.#items.filter((item) => keys.has(progressKey(item))),
      ),
    );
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

  #queue(change: Change) {
    if (this.#closed) return Promise.reject(Error('Lesson storage closed'));
    const work = this.#pending.then(() => this.#apply(change));
    this.#pending = work.catch(() => {});
    return work;
  }

  async #apply(change: Change) {
    let bestKnown = this.#items;
    let invalid: { error: unknown } | undefined;
    const apply = (items: readonly PuzzleProgress[], actor: string) => {
      const next = change(items, actor);
      return { items: next, text: serializeCourseProgress(courseProgressFile(this.course, next)) };
    };
    if (this.#persistent) {
      try {
        const db = await (this.#storage ??= openStorage());
        this.#items = await new Promise((resolve, reject) => {
          const transaction = db.transaction(storeName, 'readwrite');
          const storage = transaction.objectStore(storeName);
          const request = storage.get(this.course);
          let updated = this.#items;
          const timer = setTimeout(() => {
            try {
              transaction.abort();
            } catch {
              // The database can commit before dispatching its completion event.
            }
          }, deadline);
          transaction.oncomplete = () => {
            clearTimeout(timer);
            resolve(updated);
          };
          transaction.onabort = () => {
            clearTimeout(timer);
            reject(Error('Could not persist lesson progress'));
          };
          request.onsuccess = () => {
            const saved = request.result;
            try {
              if (saved) {
                if (
                  typeof saved.actor !== 'string' ||
                  !actorId.test(saved.actor) ||
                  typeof saved.text !== 'string'
                )
                  throw Error('Invalid local progress');
                bestKnown = mergeCourseProgress(
                  readCourseProgress(saved.text, this.course).items,
                  this.#items,
                );
              }
            } catch {
              // A corrupt stored file must not be overwritten by a fallback session.
              transaction.abort();
              return;
            }
            const actor = saved?.actor ?? this.#actor;
            let next;
            try {
              next = apply(bestKnown, actor);
            } catch (error) {
              invalid = { error };
              transaction.abort();
              return;
            }
            updated = next.items;
            try {
              if (next.text !== saved?.text && next.items.length)
                storage.put({ actor, text: next.text }, this.course);
            } catch {
              transaction.abort();
            }
          };
        });
        return;
      } catch {
        if (invalid) throw invalid.error;
        this.#persistent = false;
      }
    }
    this.#items = apply(bestKnown, this.#volatileActor).items;
  }
}
