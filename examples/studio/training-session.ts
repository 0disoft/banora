import type { TrainingSummary } from './training-store.js';
import { trainingLimits } from './training-database.js';

export interface DailyOptions {
  due: boolean;
  untried: boolean;
  tag: string;
  limit: number;
}

export interface DailyCheckpoint {
  generation: string;
  remaining: Pick<TrainingSummary, 'id' | 'revision'>[];
  completed: number;
  skipped: number;
}

export function dailyPlan(items: readonly TrainingSummary[], options: DailyOptions, at: number) {
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > trainingLimits.items)
    throw new RangeError('Invalid practice limit');
  const tagged = items.filter((i) => !options.tag || options.tag === i.tag);
  const due = tagged.filter((i) => i.progress && i.progress.due <= at);
  const untried = tagged.filter((i) => !i.progress);
  const eligible = [
    ...(options.untried ? untried : []),
    ...(options.due ? due.sort((a, b) => a.progress!.due - b.progress!.due) : []),
  ];
  return {
    due: due.length,
    untried: untried.length,
    excluded: Math.max(0, eligible.length - options.limit),
    entries: eligible.slice(0, options.limit).map((item) => ({ ...item })),
  };
}

export function resumeEntries(items: readonly TrainingSummary[], saved: DailyCheckpoint) {
  const byId = new Map(items.map((i) => [i.id, i]));
  return saved.remaining.map(({ id, revision }) => {
    const entry = byId.get(id);
    if (!entry || entry.revision !== revision) throw Error('Daily practice changed');
    return { ...entry };
  });
}

export class DailySession {
  readonly generation = crypto.randomUUID();
  readonly entries: readonly TrainingSummary[];
  private index = 0;
  private state: 'ready' | 'saving' | 'stopped' = 'ready';
  completed = 0;
  skipped = 0;
  constructor(
    items: readonly TrainingSummary[],
    options: DailyOptions,
    readonly started = Date.now(),
    saved?: DailyCheckpoint,
  ) {
    if (saved) {
      this.entries = resumeEntries(items, saved);
      this.completed = saved.completed;
      this.skipped = saved.skipped;
    } else this.entries = dailyPlan(items, options, started).entries;
  }
  get total() {
    return this.entries.length - this.index + this.completed + this.skipped;
  }
  get checkpoint(): DailyCheckpoint | undefined {
    if (!this.current) return;
    return {
      generation: this.generation,
      completed: this.completed,
      skipped: this.skipped,
      remaining: this.entries.slice(this.index).map(({ id, revision }) => ({ id, revision })),
    };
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
  async record(
    entry: TrainingSummary,
    commit: () => Promise<unknown>,
    kind: 'grade' | 'skip' = 'grade',
  ) {
    if (this.state !== 'ready' || this.current !== entry) return false;
    this.state = 'saving';
    try {
      await commit();
    } catch (error) {
      this.stop();
      throw error;
    }
    if (!this.active) return false;
    if (kind === 'skip') this.skipped++;
    else this.completed++;
    this.index++;
    this.state = 'ready';
    return true;
  }
}
