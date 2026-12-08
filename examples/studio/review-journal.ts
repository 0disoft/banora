import type { AnalysisReview } from '@0disoft/banora/analysis';
import { DraftError, DraftStore } from './draft-store.js';
import type { ReviewJobEntry, ReviewJobSource, SavedReviewJob } from './draft-store.js';

export interface ReviewLease {
  source: ReviewJobSource;
  revision: string | undefined;
  committed?: Set<number>;
  blocked?: boolean;
}

/** Serialize transactions and coalesce terminal rows independently for each review. */
export class ReviewJournal {
  readonly #store = new DraftStore();
  readonly #pending = new Map<ReviewLease, AnalysisReview>();
  #writing?: Promise<void>;
  #timer?: ReturnType<typeof setTimeout>;
  #closed = false;

  constructor(
    private readonly notice: (
      lease: ReviewLease,
      message: 'saved' | 'conflict' | 'failed' | 'full',
    ) => void,
  ) {}

  async list(): Promise<readonly ReviewJobEntry[]> {
    await this.flush();
    return this.#store.listReviewJobs();
  }

  async restore(id?: string): Promise<SavedReviewJob | undefined> {
    await this.flush();
    const key = id || (await this.#store.listReviewJobs())[0]?.id;
    return key ? this.#store.readReviewJob(key) : undefined;
  }

  async remove(entry: ReviewJobEntry) {
    await this.flush();
    await this.#store.deleteReviewJob(entry);
  }

  schedule(lease: ReviewLease, review: AnalysisReview): void {
    if (this.#closed || lease.blocked) return;
    this.#pending.set(lease, review);
    this.#timer ??= setTimeout(() => void this.flush(), 600);
  }

  flush(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    return (this.#writing ??= this.#drain().finally(() => {
      this.#writing = undefined;
      if (this.#pending.size) return this.flush();
    }));
  }

  async #drain(): Promise<void> {
    while (this.#pending.size) {
      const [lease, review] = this.#pending.entries().next().value!;
      this.#pending.delete(lease);
      if (lease.blocked) continue;
      try {
        const update = await review.progressUpdate(lease.committed);
        if (update.base !== undefined || update.rows.length) {
          lease.revision = await this.#store.saveReviewJob(
            lease.source,
            review.branch.gameIndex + 1,
            update,
            lease.revision,
          );
          lease.committed ??= new Set();
          for (const { index } of update.rows) lease.committed.add(index);
        }
        // An earlier write can finish after more results have been scheduled.
        if (!this.#closed && !this.#pending.has(lease)) this.notice(lease, 'saved');
      } catch (error) {
        const code = error instanceof DraftError ? error.code : 'failed';
        lease.blocked = code === 'conflict';
        if (!this.#closed)
          this.notice(lease, code === 'conflict' || code === 'full' ? code : 'failed');
      }
    }
  }

  stopSaving(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#pending.clear();
  }

  close(): void {
    this.#closed = true;
    void this.flush().finally(() => this.#store.close());
  }
}
