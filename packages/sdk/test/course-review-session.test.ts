import { expect, test } from 'bun:test';
import { CourseReviewSession } from '../src/course-review-session.js';
import { progressEvent, progressKey, progressSummary } from '../src/course-progress.js';
import type { PuzzleProgress, ProgressEvent } from '../src/course-progress.js';

const keys = Array.from({ length: 22 }, (_, i) => ({
  chapter: 'intro',
  puzzle: 'p' + i,
  fingerprint: 'a'.repeat(64),
}));
function store() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}
const correct = { type: 'correct', assisted: false } as const;
test('adaptive streaks use only observed independent solves and classic scheduling is reversible', () => {
  const storage = store();
  const key = keys[0]!;
  const id = progressKey(key);
  const session = new CourseReviewSession('scope', keys, storage);
  const actor = 'a'.repeat(32);
  let item: PuzzleProgress = progressEvent(key, undefined, actor, correct, 50);
  expect(session.mastery(key, item).streak).toBe(0);
  const record = (event: ProgressEvent, now: number) => {
    const before = item;
    item = progressEvent(key, before, actor, event, now);
    session.record(key, event, before, item);
  };
  record(correct, 100);
  record(correct, 200);
  expect(session.schedule(key, item)).toEqual(progressSummary(item));
  session.policy = 'adaptive';
  expect(session.schedule(key, item).due).toBe(200 + 7 * 86400000);
  const restored = new CourseReviewSession('scope', keys, storage);
  expect(restored.mastery(key, item)).toEqual({ streak: 2, stage: 2, independentAt: 200 });
  expect(new CourseReviewSession('other', keys, storage).mastery(key, item).stage).toBe(0);
  expect(restored.mastery(key, progressEvent(key, item, actor, correct, 201)).stage).toBe(0);
  session.policy = 'classic';
  expect(session.schedule(key, item)).toEqual(progressSummary(item));
  session.policy = 'adaptive';
  record({ type: 'hint' }, 300);
  expect(session.schedule(key, item).due).toBe(300);
  expect(session.mastery(key, item).streak).toBe(0);
  record({ ...correct, assisted: true }, 400);
  expect(session.schedule(key, item).due).toBe(400 + 86400000);
  expect(session.start('hints', 5, new Map([[id, item]]))).toEqual([id]);
  record({ type: 'incorrect', assisted: false }, 500);
  expect(session.schedule(key, item).due).toBe(500);
  expect(session.start('mistakes', 5, new Map([[id, item]]))).toEqual([id]);
});
test('sessions resume the remaining exact keys, never advance on hint and survive unavailable storage', () => {
  const storage = store();
  const session = new CourseReviewSession('a', keys, storage);
  for (const count of [5, 10, 20] as const)
    expect(session.start('today', count, new Map())).toHaveLength(count);
  const key = keys[0]!;
  const hint = progressEvent(key, undefined, 'a'.repeat(32), { type: 'hint' }, 100);
  session.record(key, { type: 'hint' }, undefined, hint);
  expect(session.pending).toHaveLength(20);
  session.record(key, correct, hint, progressEvent(key, hint, 'a'.repeat(32), correct, 101));
  expect(new CourseReviewSession('a', keys, storage).pending).toEqual(
    keys.slice(1, 20).map(progressKey),
  );
  expect(new CourseReviewSession('a', keys.slice(2), storage).pending).toEqual([]);
  session.clear();
  expect(new CourseReviewSession('a', keys, storage).pending).toEqual([]);
  const local = new CourseReviewSession('a', keys, {
    getItem: () => '{',
    setItem: () => {
      throw Error('denied');
    },
  });
  expect(local.start('today', 5, new Map())).toHaveLength(5);
  expect(local.persistent).toBe(false);
});

test('stale players preserve unrelated review queue, mastery and policy updates', () => {
  const storage = store();
  const open = () => new CourseReviewSession('shared', keys, storage);
  const first = open(),
    second = open();
  const pending = first.start('today', 10, new Map());
  second.policy = 'adaptive';
  expect(open().pending).toEqual(pending);
  const answer = (session: CourseReviewSession, index: number) => {
    const key = keys[index]!;
    const item = progressEvent(key, undefined, 'a'.repeat(32), correct, 100);
    session.record(key, correct, undefined, item);
    return item;
  };
  const item = answer(first, 0);
  expect(open().policy).toBe('adaptive');
  expect(open().pending).toEqual(pending.slice(1));
  answer(second, 15);
  const restored = open();
  expect(restored.mastery(keys[0]!, item).streak).toBe(1);
  expect(restored.pending).toEqual(pending.slice(1));
  restored.clear();
  answer(first, 1);
  expect(open().pending).toEqual([]);
});

test('reconnecting a memory session merges pending mastery without wiping a saved review', () => {
  const storage = store();
  const open = () => new CourseReviewSession('recover', keys, storage);
  const disk = open();
  disk.policy = 'adaptive';
  const pending = disk.start('today', 10, new Map());
  const first = keys[15]!,
    second = keys[16]!;
  const actor = 'b'.repeat(32);
  const prior = progressEvent(first, undefined, actor, correct, 100);
  disk.record(first, correct, undefined, prior);
  const local = new CourseReviewSession('recover', keys);
  const incoming = progressEvent(second, undefined, actor, correct, 101);
  local.record(second, correct, undefined, incoming);
  local.retryStorage(storage);
  for (const session of [local, open()]) {
    expect(session.persistent).toBe(true);
    expect(session.pending).toEqual(pending);
    expect(session.size).toBe(10);
    expect(session.policy).toBe('adaptive');
    expect(session.mastery(first, prior).streak).toBe(1);
    expect(session.mastery(second, incoming).streak).toBe(1);
  }
});

test('failed review writes replay only matching queue advances and keep concurrent policy edits', () => {
  for (const replaced of [false, true]) {
    const storage = store();
    const open = () => new CourseReviewSession('retry', keys, storage);
    const disk = open();
    const initial = disk.start('today', 10, new Map());
    const local = new CourseReviewSession('retry', keys, {
      getItem: storage.getItem,
      setItem() {
        throw Error('Unavailable');
      },
    });
    for (const key of keys.slice(0, 2))
      local.record(
        key,
        correct,
        undefined,
        progressEvent(key, undefined, 'a'.repeat(32), correct, 100),
      );
    disk.policy = 'adaptive';
    if (replaced) disk.clear();
    local.retryStorage();
    expect(local.persistent).toBe(false);
    expect(local.pending).toEqual(initial.slice(2));
    local.retryStorage(storage);
    expect(local.policy).toBe('adaptive');
    expect(local.pending).toEqual(replaced ? [] : initial.slice(2));
    expect(open().pending).toEqual(local.pending);
  }
});

test('retry advances a partially consumed queue only when the entire remaining sequence matches', () => {
  for (const changedTail of [false, true]) {
    const storage = store();
    const open = () => new CourseReviewSession('overlap', keys, storage);
    const other = open();
    const initial = other.start('today', 5, new Map(), 100);
    const local = new CourseReviewSession('overlap', keys, {
      getItem: storage.getItem,
      setItem() {
        throw Error('Unavailable');
      },
    });
    const solved = (index: number) =>
      progressEvent(keys[index]!, undefined, 'a'.repeat(32), correct, 100 + index);
    local.record(keys[0]!, correct, undefined, solved(0));
    local.record(keys[1]!, correct, undefined, solved(1));
    expect(local.persistent).toBe(false);
    expect(local.pending).toEqual(initial.slice(2));

    if (changedTail) {
      const items = new Map([[progressKey(keys[4]!), solved(4)]]);
      other.start('today', 5, items, 105);
    }
    other.record(keys[0]!, correct, undefined, solved(0));
    const remaining = changedTail
      ? [...initial.slice(1, 4), progressKey(keys[5]!)]
      : initial.slice(1);
    expect(open().pending).toEqual(remaining);

    local.retryStorage(storage);
    for (const review of [local, open()]) {
      expect(review.persistent).toBe(true);
      expect(review.pending).toEqual(changedTail ? remaining : initial.slice(2));
      expect(review.mastery(keys[1]!, solved(1)).streak).toBe(1);
    }
  }
});

test('review storage accepts capped stages and discards mismatched mastery', () => {
  const storage = store();
  const key = keys[0]!;
  const open = () => new CourseReviewSession('capped', [key], storage, 'adaptive');
  const session = open();
  let progress: PuzzleProgress | undefined;
  for (let at = 1; at <= 5; at++) {
    const before = progress;
    progress = progressEvent(key, before, 'a'.repeat(32), correct, at);
    session.record(key, correct, before, progress);
  }
  const restored = open();
  expect(restored.mastery(key, progress)).toEqual({ streak: 5, stage: 4, independentAt: 5 });
  expect(restored.schedule(key, progress).due).toBe(5 + 30 * 86400000);
  const invalid = new CourseReviewSession('capped', [key], {
    ...storage,
    getItem: (name) => storage.getItem(name)?.replace('"stage":4', '"stage":5') ?? null,
  });
  expect(invalid.mastery(key, progress).streak).toBe(0);
});
