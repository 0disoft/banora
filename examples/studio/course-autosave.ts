import { DraftError, DraftStore } from './draft-store.js';
import type { CourseRecoveryDraft } from './course-jobs.js';

export class CourseAutosave {
  readonly #store = new DraftStore();
  #revision?: string;
  #pending?: CourseRecoveryDraft;
  #writing?: Promise<void>;
  #timer?: ReturnType<typeof setTimeout>;
  #closed = false;
  #conflict = false;

  constructor(
    private readonly enabled: () => boolean,
    private readonly notice: (status: 'saving' | 'saved' | 'conflict' | 'failed') => void,
  ) {}

  schedule(draft: CourseRecoveryDraft) {
    if (!this.enabled() || this.#closed || this.#conflict) return;
    this.#pending = draft;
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
      const draft = this.#pending;
      this.#pending = undefined;
      if (!this.enabled() || this.#conflict) continue;
      try {
        this.#revision = await this.#store.saveCourseDraft(draft, this.#revision);
        if (!this.#pending && !this.#closed && this.enabled()) this.notice('saved');
      } catch (error) {
        this.#conflict = error instanceof DraftError && error.code === 'conflict';
        if (!this.#closed && this.enabled()) this.notice(this.#conflict ? 'conflict' : 'failed');
      }
    }
  }

  async read() {
    await this.flush();
    return this.#store.readCourseDraft();
  }

  accept(revision: string | undefined) {
    this.#revision = revision;
    this.#conflict = false;
  }

  async currentRevision() {
    await this.flush();
    return this.#store.courseRevision();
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
