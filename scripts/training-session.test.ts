import { expect, test } from 'bun:test';
import { recordPracticeAttempt } from '@0disoft/banora/puzzle';
import { DailySession, dailyPlan } from '../examples/studio/training-session.js';
import type { TrainingSummary } from '../examples/studio/training-store.js';

const now = 1900000000000;
const options = { due: true, untried: true, tag: '', limit: 128 };
function item(id: string, at?: number, tag = 'A'): TrainingSummary {
  return {
    id,
    tag,
    revision: 'initial',
    filename: 'a.sgf',
    digest: 'a'.repeat(64),
    sourceBytes: 123,
    moveNumber: 1,
    loss: 1,
    ...(at === undefined ? {} : { progress: recordPracticeAttempt(undefined, 'incorrect', at) }),
  };
}
test('daily queues include the exact deadline, freeze revisions and respect type, tag and count', async () => {
  const list = [
    item('later', now + 1),
    item('exact', now),
    item('new'),
    item('earlier', now - 1, 'B'),
  ];
  const ids = (filter: Partial<typeof options>) =>
    new DailySession(list, { ...options, ...filter }, now).entries.map((i) => i.id);
  expect(ids({})).toEqual(['new', 'earlier', 'exact']);
  expect(ids({ tag: 'A', untried: false })).toEqual(['exact']);
  expect(ids({ due: false })).toEqual(['new']);
  expect(ids({ limit: 2 })).toEqual(['new', 'earlier']);
  for (const limit of [0, 1.2, 129, NaN]) expect(() => ids({ limit })).toThrow();
  const session = new DailySession(list, options, now);
  list[2]!.revision = 'changed';
  expect(session.current?.revision).toBe('initial');
  expect(await session.record(session.current!, () => Promise.resolve(), 'skip')).toBe(true);
  expect(session.skipped).toBe(1);
  expect(session.current?.id).toBe('earlier');
  expect(session.completed).toBe(0);
});
test('only the first terminal result commits, then a wrong answer is due in the next session', async () => {
  const first = item('a'),
    second = item('b');
  const session = new DailySession([first, second], options, now);
  const entry = session.current!;
  const pending = Promise.withResolvers<void>();
  let writes = 0;
  const commit = async () => {
    writes++;
    await pending.promise;
    first.progress = recordPracticeAttempt(undefined, 'incorrect', now);
  };
  const saving = session.record(entry, commit);
  expect(await session.record(entry, commit)).toBe(false);
  expect(await session.record(entry, commit, 'skip')).toBe(false);
  expect(session.current).toBe(entry);
  pending.resolve();
  expect(await saving).toBe(true);
  expect(session.current?.id).toBe('b');
  expect(await session.record(entry, commit)).toBe(false);
  expect(writes).toBe(1);
  expect(await session.record(session.current!, () => Promise.resolve(), 'skip')).toBe(true);
  expect(session.skipped).toBe(1);
  expect(session.current).toBeUndefined();
  expect(new DailySession([first], { ...options, untried: false }, now).current?.id).toBe('a');
});
test('save failure or stop cannot advance a pending session or retry a stale entry', async () => {
  for (const fail of [true, false]) {
    const session = new DailySession([item('a'), item('b')], options, now);
    const entry = session.current!;
    const pending = Promise.withResolvers<void>();
    const result = session.record(entry, () => pending.promise);
    if (fail) {
      pending.reject(Error('stale'));
      await expect(result).rejects.toThrow('stale');
    } else {
      session.stop();
      pending.resolve();
      expect(await result).toBe(false);
    }
    expect(session.current).toBeUndefined();
    expect(session.completed).toBe(0);
    expect(
      await session.record(entry, async () => {
        throw Error('duplicate');
      }),
    ).toBe(false);
  }
});
test('daily practice uses the existing 3, 7, 14, 30 day intervals', () => {
  const entry = item('a');
  let at = now;
  for (const days of [3, 7, 14, 30, 30]) {
    entry.progress = recordPracticeAttempt(entry.progress, 'correct', at);
    at += days * 86400000;
    expect(new DailySession([entry], options, at - 1).current).toBeUndefined();
    expect(new DailySession([entry], options, at).current?.id).toBe('a');
  }
});

test('preview and start agree for the selected tag at the inclusive boundary and both limits', () => {
  const items = [
    item('due', now),
    item('future', now + 1),
    item('other', now, 'B'),
    ...Array.from({ length: 127 }, (_, i) => item('new' + i)),
  ];
  for (const limit of [1, 128]) {
    const selected = { ...options, limit, tag: 'A' };
    const plan = dailyPlan(items, selected, now);
    expect(plan).toMatchObject({ due: 1, untried: 127, excluded: 128 - limit });
    const session = new DailySession(items, selected, now);
    expect(session.entries).toEqual(plan.entries);
    expect(session.current?.id).toBe('new0');
    expect(session.checkpoint?.remaining).toHaveLength(limit);
    expect(session.total).toBe(limit);
  }
});
test('resume preserves order and counts, changes generation and refuses deleted or replaced entries', async () => {
  const items = [item('a'), item('b'), item('c'), item('d')];
  const session = new DailySession(items, options, now);
  await session.record(session.current!, async () => {}, 'skip');
  await session.record(session.current!, async () => {});
  const state = session.checkpoint!;
  expect(state).toEqual({
    generation: session.generation,
    completed: 1,
    skipped: 1,
    remaining: [
      { id: 'c', revision: 'initial' },
      { id: 'd', revision: 'initial' },
    ],
  });
  const resumed = new DailySession(
    items.slice().reverse(),
    { ...options, limit: 1 },
    now + 1,
    state,
  );
  expect(resumed.generation).not.toBe(state.generation);
  expect(resumed.current?.id).toBe('c');
  expect(resumed.total).toBe(4);
  expect(() => new DailySession(items.slice(0, 3), options, now, state)).toThrow();
  items[3]!.revision = 'restored';
  expect(() => new DailySession(items, options, now, state)).toThrow();
});
