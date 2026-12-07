import type { AnalysisReview } from '@0disoft/banora/analysis';
import { DraftError, DraftStore } from './draft-store.js';
import type { ReviewJobSource, SavedReviewJob } from './draft-store.js';

export interface ReviewLease {
  source: ReviewJobSource;
  revision: string | undefined;
  blocked?: boolean;
}

/** One local slot. Serialize writes and coalesce progress while the engine keeps running. */
export class ReviewJournal {
  readonly #store = new DraftStore();
  #pending?: { lease: ReviewLease; review: AnalysisReview };
  #writing?: Promise<void>;
  #timer?: ReturnType<typeof setTimeout>;
  #closed = false;

  constructor(
    private readonly notice: (lease: ReviewLease, message: 'saved' | 'conflict' | 'failed') => void,
  ) {}

  async start(source: ReviewJobSource): Promise<ReviewLease> {
    await this.flush();
    return { source, revision: await this.#store.reviewRevision() };
  }

  async restore(): Promise<SavedReviewJob | undefined> {
    await this.flush();
    return this.#store.readReviewJob();
  }

  schedule(lease: ReviewLease, review: AnalysisReview): void {
    if (this.#closed || lease.blocked) return;
    this.#pending = { lease, review };
    this.#timer ??= setTimeout(() => void this.flush(), 600);
  }

  flush(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    return (this.#writing ??= this.#drain().finally(() => {
      this.#writing = undefined;
      if (this.#pending) return this.flush();
    }));
  }

  async #drain(): Promise<void> {
    while (this.#pending) {
      const { lease, review } = this.#pending;
      this.#pending = undefined;
      if (lease.blocked) continue;
      try {
        const progress = await review.saveProgress();
        lease.revision = await this.#store.saveReviewJob(lease.source, progress, lease.revision);
        if (!this.#closed && !this.#pending) this.notice(lease, 'saved');
      } catch (error) {
        const conflict = error instanceof DraftError && error.code === 'conflict';
        lease.blocked = conflict;
        if (!this.#closed) this.notice(lease, conflict ? 'conflict' : 'failed');
      }
    }
  }

  stopSaving(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#pending = undefined;
  }

  close(): void {
    this.#closed = true;
    void this.flush().finally(() => this.#store.close());
  }
}
