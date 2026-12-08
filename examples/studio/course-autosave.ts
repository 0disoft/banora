import { DraftError, DraftStore } from './draft-store.js';
import type { CourseRecoveryDraft } from './course-jobs.js';
import type { CourseLibraryEntry } from './course-library.js';

type Target = { id: string; revision?: string; conflict: boolean };
type Status = 'saving' | 'saved' | 'conflict' | 'full' | 'failed';

export class CourseAutosave {
  readonly #store = new DraftStore();
  #target: Target = { id: crypto.randomUUID(), conflict: false };
  #pending?: { target: Target; draft: CourseRecoveryDraft };
  #writing?: Promise<void>;
  #timer?: ReturnType<typeof setTimeout>;
  #closed = false;

  constructor(
    private readonly enabled: () => boolean,
    private readonly notice: (status: Status, entry?: CourseLibraryEntry) => void,
  ) {}

  get id() {
    return this.#target.id;
  }

  schedule(draft: CourseRecoveryDraft) {
    if (!this.enabled() || this.#closed || this.#target.conflict) return;
    this.#pending = { target: this.#target, draft };
    this.notice('saving');
    this.#timer ??= setTimeout(() => void this.flush(), 400);
  }

  flush(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    return (this.#writing ??= this.#drain().finally(() => {
      this.#writing = undefined;
      if (this.#pending) return this.flush();
    }));
  }

  async #drain() {
    while (this.#pending) {
      const { draft, target } = this.#pending;
      this.#pending = undefined;
      if (!this.enabled() || target.conflict || this.#target !== target) continue;
      try {
        const saved = await this.#store.saveCourseDraft(target.id, draft, target.revision);
        target.revision = saved.revision;
        if (this.#target === target && !this.#pending && !this.#closed && this.enabled())
          this.notice('saved', saved);
      } catch (error) {
        const code = error instanceof DraftError ? error.code : 'failed';
        target.conflict = code === 'conflict';
        if (this.#target === target && !this.#closed && this.enabled())
          this.notice(code === 'conflict' || code === 'full' ? code : 'failed');
      }
    }
  }

  async list() {
    await this.flush();
    return this.#store.listCourses();
  }

  async read(id: string) {
    await this.flush();
    return this.#store.readCourseDraft(id);
  }

  async remove(entry: CourseLibraryEntry, signal: AbortSignal) {
    await this.flush();
    signal.throwIfAborted();
    const target = this.#target;
    await this.#store.deleteCourseDraft(entry);
    const active = target.id === entry.id && this.#target === target;
    if (active) this.accept();
    return active;
  }

  accept(entry?: CourseLibraryEntry) {
    this.stop();
    this.#target = entry
      ? { id: entry.id, revision: entry.revision, conflict: false }
      : { id: crypto.randomUUID(), conflict: false };
  }

  stop() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#pending = undefined;
  }

  dispose() {
    this.#closed = true;
    void this.flush().finally(() => this.#store.close());
  }
}
