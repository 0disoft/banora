import { advanceMastery, reviewDue } from './review-policy.js';
import { CourseLearningHistory, readEvents } from './course-learning-history.js';
import { progressKey, progressSummary, readCourseProgress } from './course-progress.js';
import type { PuzzleProgress, PuzzleProgressKey, ProgressEvent } from './course-progress.js';

export type ReviewPolicy = 'classic' | 'adaptive';
export type ReviewMode = 'today' | 'mistakes' | 'hints';
export type ReviewSize = 5 | 10 | 20;
export interface CourseMastery {
  readonly streak: number;
  readonly stage: number;
  readonly independentAt?: number;
}
type State = CourseMastery & { readonly stamp: string };
export interface ReviewStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
function stamp(item?: PuzzleProgress) {
  const { last, hintAt, correct, incorrect, hints } = progressSummary(item);
  return JSON.stringify([
    last?.at,
    last?.outcome,
    last?.assisted,
    hintAt,
    correct,
    incorrect,
    hints,
  ]);
}
export const learningBackupBytes = 18 * 1024 * 1024;
function sameProgress(a?: PuzzleProgress, b?: PuzzleProgress) {
  if (!a || !b) return a === b;
  const canonical = (item: PuzzleProgress) =>
    JSON.stringify(
      [...item.replicas]
        .sort((x, y) => x.id.localeCompare(y.id))
        .map((r) => [
          r.id,
          r.correct,
          r.incorrect,
          r.hints,
          r.hintAt,
          r.last?.at,
          r.last?.outcome,
          r.last?.assisted,
        ]),
    );
  return canonical(a) === canonical(b);
}
const initial = { streak: 0, stage: 0 };

interface Snapshot {
  policy: ReviewPolicy;
  mode: ReviewMode;
  size: ReviewSize;
  queue: string[];
  mastery: Map<string, State>;
}

function readState(raw: string | null | undefined, ids: ReadonlySet<string>): Snapshot | undefined {
  if (!raw || raw.length > 1024 * 1024) return;
  const state: Snapshot = {
    policy: 'classic',
    mode: 'today',
    size: 5,
    queue: [],
    mastery: new Map(),
  };
  try {
    const saved = JSON.parse(raw);
    if (['today', 'mistakes', 'hints'].includes(saved.mode)) state.mode = saved.mode;
    if ([5, 10, 20].includes(saved.size)) state.size = saved.size;
    if (saved.policy === 'adaptive') state.policy = 'adaptive';
    if (
      Array.isArray(saved.queue) &&
      saved.queue.length <= state.size &&
      saved.queue.every((id: unknown) => typeof id === 'string' && ids.has(id)) &&
      new Set(saved.queue).size === saved.queue.length
    )
      state.queue = saved.queue;
    if (Array.isArray(saved.mastery) && saved.mastery.length <= ids.size)
      for (const pair of saved.mastery) {
        if (!Array.isArray(pair)) continue;
        const [id, m] = pair;
        if (
          ids.has(id) &&
          Number.isSafeInteger(m?.streak) &&
          m.streak >= 0 &&
          m.stage === Math.min(4, m.streak) &&
          typeof m.stamp === 'string' &&
          m.stamp.length < 256 &&
          (m.independentAt === undefined
            ? m.streak === 0
            : Number.isSafeInteger(m.independentAt) && m.independentAt >= 0)
        ) {
          state.mastery.set(id, {
            stage: m.stage,
            streak: m.streak,
            stamp: m.stamp,
            independentAt: m.independentAt,
          });
        }
      }

    return state;
  } catch {
    return;
  }
}

/** Local scheduling hints never change portable progress or prove learner identity. */
export class CourseReviewSession {
  readonly #mastery = new Map<string, State>();
  readonly #ids: Set<string>;
  #storage?: ReviewStorage;
  readonly history: CourseLearningHistory;
  readonly #course: string;
  readonly #key: string;
  #queue: string[] = [];
  #mode: ReviewMode = 'today';
  #size: ReviewSize = 5;
  get mode() {
    return this.#mode;
  }
  get size() {
    return this.#size;
  }
  #policy: ReviewPolicy = 'classic';
  #persistent = false;
  #replacePending = false;
  #policyPending = false;
  #queuePending = false;
  readonly #pendingMastery = new Set<string>();
  readonly #consumed: string[] = [];
  constructor(
    scope: string,
    keys: readonly PuzzleProgressKey[],
    storage?: ReviewStorage,
    policy?: ReviewPolicy,
    course = scope,
  ) {
    this.#ids = new Set(keys.map(progressKey));
    this.#course = course;
    this.history = new CourseLearningHistory(scope, this.#ids, storage);
    this.#storage = storage;
    this.#key = 'banora.review/v1/' + scope;
    this.#persistent = !!storage;
    try {
      const saved = readState(storage?.getItem(this.#key), this.#ids);
      if (saved) {
        this.#mode = saved.mode;
        this.#size = saved.size;
        this.#policy = saved.policy;
        this.#queue = saved.queue;
        this.#mastery = saved.mastery;
      }
    } catch {
      this.#persistent = false;
    }
    if (policy !== undefined) {
      if (policy !== 'adaptive' && policy !== 'classic')
        throw new TypeError('Invalid review policy');
      this.#policy = policy;
      this.#policyPending = !this.#persistent;
    }
  }
  get persistent() {
    return this.#persistent;
  }
  get policy() {
    return this.#policy;
  }
  set policy(value: ReviewPolicy) {
    if (value !== 'classic' && value !== 'adaptive') throw new TypeError('Invalid review policy');
    this.#policy = value;
    this.#save('policy');
  }
  get pending(): readonly string[] {
    return [...this.#queue];
  }
  mastery(key: PuzzleProgressKey, item?: PuzzleProgress): CourseMastery {
    const saved = this.#mastery.get(progressKey(key));
    if (!saved || !item || saved.stamp !== stamp(item)) return { ...initial };
    const { stage, streak, independentAt } = saved;
    return { stage, streak, independentAt };
  }
  schedule(key: PuzzleProgressKey, item?: PuzzleProgress): ReturnType<typeof progressSummary> {
    const info = progressSummary(item);
    if (this.#policy === 'adaptive')
      info.due = reviewDue(info.last, info.hintAt, this.mastery(key, item));
    return info;
  }
  /** Call after the corresponding progress write succeeds. */
  record(
    key: PuzzleProgressKey,
    event: ProgressEvent,
    before: PuzzleProgress | undefined,
    after: PuzzleProgress,
  ) {
    const id = progressKey(key);
    if (!this.#ids.has(id) || progressKey(after) !== id || (before && progressKey(before) !== id))
      throw new TypeError('Unknown review puzzle');
    const old = this.mastery(key, before);
    const { last, hintAt } = progressSummary(after);
    const success =
      event.type === 'correct' &&
      !event.assisted &&
      last?.outcome === 'correct' &&
      !last.assisted &&
      last.at >= hintAt;
    this.#mastery.set(id, {
      ...advanceMastery(old, success ? last.at : undefined),
      stamp: stamp(after),
    });
    const timestamp = event.type === 'hint' ? hintAt : last?.at;
    if (timestamp !== undefined && timestamp >= 0) this.history.record(id, event, timestamp);
    const consumed = event.type !== 'hint' && this.#queue[0] === id;
    if (consumed) this.#queue.shift();
    this.#save({ id, consumed });
  }
  start(
    mode: ReviewMode,
    size: ReviewSize,
    items: ReadonlyMap<string, PuzzleProgress>,
    now = Date.now(),
  ) {
    if (![5, 10, 20].includes(size) || !['today', 'mistakes', 'hints'].includes(mode))
      throw new TypeError('Invalid review session');
    const rows = [];
    for (const id of this.#ids) {
      const item = items.get(id);
      const info = item ? this.schedule(item, item) : progressSummary(undefined);
      const mistake = info.last ? info.last.outcome === 'incorrect' : !!info.incorrect;
      const hinted =
        info.hintAt > (info.last?.at ?? -1) ||
        !!info.last?.assisted ||
        (!info.last && !!info.hints);
      if (
        mode === 'mistakes'
          ? !mistake
          : mode === 'hints'
            ? !hinted
            : info.due !== undefined
              ? info.due > now
              : !!info.correct && !mistake && !hinted
      )
        continue;
      rows.push({
        id,
        rank: mistake ? 0 : hinted ? 1 : info.due !== undefined ? 2 : 3,
        at: info.due ?? 0,
      });
    }
    this.#mode = mode;
    this.#size = size;
    this.#queue = rows
      .sort((a, b) => a.rank - b.rank || a.at - b.at)
      .slice(0, size)
      .map((row) => row.id);
    this.#save('queue');
    return this.pending;
  }
  /** Bind the portable progress to this exact review scope and puzzle set. */
  exportBackup(progress: string) {
    const file = readCourseProgress(progress, this.#course);
    const items = new Map(file.items.map((item) => [progressKey(item), item]));
    const mastery = [...this.#mastery].filter(
      ([id, state]) => items.has(id) && state.stamp === stamp(items.get(id)),
    );
    const text = JSON.stringify({
      schemaVersion: 'banora.learning-backup/v1',
      scope: this.#key,
      progress: file,
      review: {
        policy: this.policy,
        mode: this.mode,
        size: this.size,
        queue: this.pending,
        mastery,
      },
      events: this.history.entries(),
    });
    if (new TextEncoder().encode(text).length > learningBackupBytes)
      throw new RangeError('Learning backup too large');
    return text;
  }
  async restoreBackup(
    text: string,
    store: {
      readonly course?: string;
      merge(items: readonly PuzzleProgress[]): Promise<void>;
      items(): ReadonlyMap<string, PuzzleProgress>;
    },
    options: { review: 'keep' | 'replace'; history?: boolean; signal?: AbortSignal },
  ) {
    if (
      typeof text !== 'string' ||
      text.length > learningBackupBytes ||
      new TextEncoder().encode(text).length > learningBackupBytes
    )
      throw new RangeError('Learning backup too large');
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (
      data?.schemaVersion !== 'banora.learning-backup/v1' ||
      data.scope !== this.#key ||
      (store.course !== undefined && store.course !== this.#course) ||
      !data.progress ||
      !['keep', 'replace'].includes(options.review)
    )
      throw new TypeError('Invalid learning backup');
    const file = readCourseProgress(JSON.stringify(data.progress), this.#course);
    const saved = data.review;
    const parsed = readState(JSON.stringify(saved), this.#ids);
    if (
      !parsed ||
      !Array.isArray(saved.queue) ||
      !Array.isArray(saved.mastery) ||
      parsed.policy !== saved.policy ||
      parsed.mode !== saved.mode ||
      parsed.size !== saved.size ||
      parsed.queue.length !== saved.queue.length ||
      parsed.mastery.size !== saved.mastery.length
    )
      throw new TypeError('Invalid review state');
    const events = readEvents(data.events, this.#ids);
    const incoming = new Map(file.items.map((item) => [progressKey(item), item]));
    const replace = options.review === 'replace',
      history = options.history === true;
    const signal = options.signal;
    signal?.throwIfAborted();
    await store.merge(file.items);
    signal?.throwIfAborted();
    const current = store.items();
    const matches = (id: string) => sameProgress(incoming.get(id), current.get(id));
    let skipped = 0;
    if (replace) {
      this.#policy = parsed.policy;
      this.#mode = parsed.mode;
      this.#size = parsed.size;
      this.#queue = parsed.queue.filter(matches);
      skipped = parsed.queue.length - this.#queue.length;
      this.#mastery.clear();
      for (const [id, state] of parsed.mastery) {
        const item = incoming.get(id);
        const info = progressSummary(item);
        if (
          !item ||
          !matches(id) ||
          state.stamp !== stamp(item) ||
          state.streak > info.correct ||
          (state.streak > 0 &&
            (!info.last ||
              info.last.outcome !== 'correct' ||
              info.last.assisted ||
              state.independentAt !== info.last.at ||
              info.hintAt > info.last.at))
        ) {
          skipped++;
          continue;
        }
        this.#mastery.set(id, state);
      }
      this.#replacePending = true;
      this.#flush();
    }
    if (history) this.history.merge(events);
    return { skipped };
  }
  retryStorage(storage?: ReviewStorage) {
    if (storage) this.#storage = storage;
    if (!this.persistent) this.#flush(true);
    if (!this.history.persistent) this.history.retry(storage);
  }
  clear() {
    this.#queue = [];
    this.#save('queue');
  }
  #save(change: 'policy' | 'queue' | { id: string; consumed: boolean }) {
    if (change === 'policy') this.#policyPending = true;
    else if (change === 'queue') {
      this.#queuePending = true;
      this.#consumed.length = 0;
    } else {
      this.#pendingMastery.add(change.id);
      if (change.consumed && !this.#queuePending) this.#consumed.push(change.id);
    }
    this.#flush();
  }
  #flush(recovering = false) {
    if (!this.#storage) return;
    try {
      // Only an explicitly requested backup replacement owns the whole snapshot.
      const latest = this.#replacePending
        ? undefined
        : readState(this.#storage.getItem(this.#key), this.#ids);
      const state = latest ?? {
        policy: this.#policy,
        mode: this.#mode,
        size: this.#size,
        queue: this.#queue,
        mastery: this.#mastery,
      };
      if (latest) {
        if (this.#policyPending) latest.policy = this.#policy;
        if (this.#queuePending) {
          latest.mode = this.#mode;
          latest.size = this.#size;
          latest.queue = this.#queue;
        } else if (
          this.#consumed.length &&
          latest.mode === this.#mode &&
          latest.size === this.#size
        ) {
          // Another player may already have consumed part of the same queue.
          const original = [...this.#consumed, ...this.#queue];
          const offset = original.length - latest.queue.length;
          if (
            offset >= 0 &&
            offset < this.#consumed.length &&
            latest.queue.every((key, i) => key === original[offset + i])
          )
            latest.queue = this.#queue;
        }
        for (const id of this.#pendingMastery) latest.mastery.set(id, this.#mastery.get(id)!);
      }
      this.#storage.setItem(this.#key, JSON.stringify({ ...state, mastery: [...state.mastery] }));
      if (recovering && latest) {
        this.#policy = latest.policy;
        this.#mode = latest.mode;
        this.#size = latest.size;
        this.#queue = latest.queue;
        this.#mastery.clear();
        for (const [id, value] of latest.mastery) this.#mastery.set(id, value);
      }
      if (recovering || this.#replacePending) this.#persistent = true;
      this.#replacePending = this.#queuePending = this.#policyPending = false;
      this.#pendingMastery.clear();
      this.#consumed.length = 0;
    } catch {
      this.#persistent = false;
    }
  }
}
