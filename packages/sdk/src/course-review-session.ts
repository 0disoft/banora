import { progressKey, progressSummary } from './course-progress.js';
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
const day = 86400000;
const intervals = [3, 3, 7, 14, 30];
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
  readonly #storage?: ReviewStorage;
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
  constructor(
    scope: string,
    keys: readonly PuzzleProgressKey[],
    storage?: ReviewStorage,
    policy?: ReviewPolicy,
  ) {
    this.#ids = new Set(keys.map(progressKey));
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
    if (
      this.#policy === 'adaptive' &&
      info.last?.outcome === 'correct' &&
      !info.last.assisted &&
      info.hintAt <= info.last.at
    ) {
      const mastery = this.mastery(key, item);
      if (mastery.independentAt === info.last.at)
        info.due = Math.min(8640000000000000, info.last.at + intervals[mastery.stage]! * day);
    }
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
    const streak = success ? Math.min(Number.MAX_SAFE_INTEGER, old.streak + 1) : 0;
    this.#mastery.set(id, {
      streak,
      stage: Math.min(4, streak),
      independentAt: success ? last.at : old.independentAt,
      stamp: stamp(after),
    });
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
  clear() {
    this.#queue = [];
    this.#save('queue');
  }
  #save(change: 'policy' | 'queue' | { id: string; consumed: boolean }) {
    if (!this.#storage) return;
    try {
      // Another player may have changed unrelated fields since we mounted.
      const latest = readState(this.#storage.getItem(this.#key), this.#ids);
      const state = latest ?? {
        policy: this.#policy,
        mode: this.#mode,
        size: this.#size,
        queue: this.#queue,
        mastery: this.#mastery,
      };
      if (change === 'policy') state.policy = this.#policy;
      else if (change === 'queue') {
        state.mode = this.#mode;
        state.size = this.#size;
        state.queue = this.#queue;
      } else {
        state.mastery.set(change.id, this.#mastery.get(change.id)!);
        if (
          latest &&
          change.consumed &&
          latest.mode === this.#mode &&
          latest.size === this.#size &&
          latest.queue[0] === change.id &&
          latest.queue.length === this.#queue.length + 1 &&
          this.#queue.every((key, i) => key === latest.queue[i + 1])
        )
          latest.queue.shift();
      }
      this.#storage.setItem(this.#key, JSON.stringify({ ...state, mastery: [...state.mastery] }));
    } catch {
      this.#persistent = false;
    }
  }
}
