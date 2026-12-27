import type { TrainingSummary } from './training-store.js';
import { trainingLimits } from './training-database.js';

export interface DailyOptions {
  due: boolean;
  untried: boolean;
  tag: string;
  limit: number;
}

export class DailySession {
  readonly entries: readonly TrainingSummary[];
  private index = 0;
  private state: 'ready' | 'saving' | 'stopped' = 'ready';
  completed = 0;
  skipped = 0;
  constructor(
    items: readonly TrainingSummary[],
    options: DailyOptions,
    readonly started = Date.now(),
  ) {
    if (
      !Number.isInteger(options.limit) ||
      options.limit < 1 ||
      options.limit > trainingLimits.items
    )
      throw new RangeError('Invalid practice limit');
    this.entries = items
      .filter(
        (i) =>
          (!options.tag || options.tag === i.tag) &&
          (i.progress ? options.due && i.progress.due <= started : options.untried),
      )
      .sort((a, b) => (a.progress?.due ?? 0) - (b.progress?.due ?? 0))
      .slice(0, options.limit)
      .map((item) => ({ ...item }));
  }
  get current() {
    return this.state === 'stopped' ? undefined : this.entries[this.index];
  }
  get active() {
    return this.state !== 'stopped';
  }
  stop() {
    this.state = 'stopped';
  }
  skip(entry: TrainingSummary) {
    if (this.state !== 'ready' || this.current !== entry) return false;
    this.skipped++;
    this.index++;
    return true;
  }
  async record(entry: TrainingSummary, commit: () => Promise<unknown>) {
    if (this.state !== 'ready' || this.current !== entry) return false;
    this.state = 'saving';
    try {
      await commit();
    } catch (error) {
      this.stop();
      throw error;
    }
    if (!this.active) return false;
    this.completed++;
    this.index++;
    this.state = 'ready';
    return true;
  }
}
