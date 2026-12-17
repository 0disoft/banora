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
