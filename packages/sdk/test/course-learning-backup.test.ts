import { expect, test } from 'bun:test';
import { CourseReviewSession } from '../src/course-review-session.js';
import { CourseProgressStore } from '../src/course-progress-store.js';
import {
  COURSE_ARCHIVE_LIMITS,
  progressKey,
  progressSummary,
  parseCourseProgress,
} from '../src/course-progress.js';
import { coursePublicationScope } from '../src/course-publication.js';
import { CourseLearningHistory } from '../src/course-learning-history.js';

const course = '4060a4cb-99ec-4f10-aafb-74e1b1b2f5cc';
const a = { chapter: 'first', puzzle: 'alpha', fingerprint: 'a'.repeat(64) },
  b = { ...a, puzzle: 'beta' };
const id = progressKey(a);
const good = { type: 'correct', assisted: false } as const;
const bad = { type: 'incorrect', assisted: false } as const;
const now = Date.now();
function memory() {
  const map = new Map<string, string>();
  return {
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}
async function source(version: 1 | 2 | 3) {
  const publication =
    version === 3
      ? { courseId: course, editionId: 'a'.repeat(64), assignmentId: course }
      : undefined;
  const scope = publication ? coursePublicationScope(publication) : course;
  const store = new CourseProgressStore(scope, true, publication);
  const session = new CourseReviewSession(scope, [a, b], memory(), 'adaptive');
  session.history.configure(true);
  session.start('today', 10, store.items());
  await store.record(a, good, now);
  session.record(a, good, undefined, store.items().get(id)!);
  const progress = await store.export(version === 1 ? new Set([id]) : undefined);
  const text = session.exportBackup(progress);
  store.close();
  return { scope, publication, text, progress };
}
for (const version of [1, 2, 3] as const)
  test(
    'private restore retains v' +
      version +
      ' progress and an exact pending session without double counting',
    async () => {
      const { scope, publication, text, progress } = await source(version);
      expect(parseCourseProgress(progress).schemaVersion).toBe(
        `banora.lesson-progress/v${version}`,
      );
      expect(() => parseCourseProgress(text)).toThrow();
      const storage = memory();
      const target = new CourseProgressStore(scope, true, publication);
      const session = new CourseReviewSession(scope, [a, b], storage);
      await session.restoreBackup(text, target, { review: 'keep' });
      expect(session.pending).toEqual([]);
      expect(session.policy).toBe('classic');
      expect(session.history.entries()).toHaveLength(0);
      for (let i = 0; i < 2; i++)
        expect(
          await session.restoreBackup(text, target, { review: 'replace', history: true }),
        ).toEqual({ skipped: 0 });
      expect(progressSummary(target.items().get(id)).correct).toBe(1);
      const next = new CourseReviewSession(scope, [a, b], storage);
      expect(next.pending).toEqual([progressKey(b)]);
      expect(next.policy).toBe('adaptive');
      expect(next.size).toBe(10);
      expect(next.mastery(a, target.items().get(id)).streak).toBe(1);
      expect(next.history.settings.enabled).toBe(false);
      expect(next.history.entries()).toHaveLength(1);
      expect(await target.export(version === 1 ? new Set([id]) : undefined)).toBe(progress);
      target.close();
    },
  );
test('newer progress invalidates imported mastery and pending rows, bad metadata is rejected before writes', async () => {
  const { text } = await source(2);
  const session = new CourseReviewSession(course, [a, b]);
  const target = new CourseProgressStore(course, true);
  for (const change of [
    { scope: 'other' },
    { review: { ...JSON.parse(text).review, queue: ['bogus'] } },
    { events: [{ id: 'invalid' }] },
  ]) {
    await expect(
      session.restoreBackup(JSON.stringify({ ...JSON.parse(text), ...change }), target, {
        review: 'replace',
      }),
    ).rejects.toThrow();
    expect(target.items().size).toBe(0);
  }
  await expect(
    session.restoreBackup(text, new CourseProgressStore('other', true), { review: 'replace' }),
  ).rejects.toThrow();
  await target.record(a, bad, now + 100);
  await target.record(b, good, now + 200);
  expect(await session.restoreBackup(text, target, { review: 'replace' })).toEqual({ skipped: 2 });
  expect(session.mastery(a, target.items().get(id)).streak).toBe(0);
  expect(session.pending).toEqual([]);
  expect(progressSummary(target.items().get(id)).incorrect).toBe(1);
  target.close();
});
test('history requires opt-in, expires, limits and deduplicates observed outcomes', () => {
  const data = memory();
  const history = new CourseLearningHistory(course, new Set([id]), data);
  history.record(id, good, now);
  expect(history.summary(now)).toEqual({
    attempts: 0,
    hints: 0,
    independentRate: null,
    recurrenceRate: null,
  });
  history.configure(true, 7, 5);
  history.record(id, bad, now - 8 * 86400000);
  history.record(id, bad, now - 4);
  history.record(id, { type: 'hint' }, now - 3);
  history.record(id, bad, now - 2);
  history.record(id, { ...good, assisted: true }, now - 1);
  history.record(id, good, now);
  expect(history.summary(now)).toEqual({
    attempts: 4,
    hints: 1,
    independentRate: 0.25,
    recurrenceRate: 0.5,
  });
  history.merge(history.entries());
  expect(history.entries()).toHaveLength(5);
  history.configure(false, 7, 2);
  history.record(id, bad, now);
  expect(history.entries()).toHaveLength(2);
  const reload = new CourseLearningHistory(course, new Set([id]), data);
  expect(reload.entries()).toEqual(history.entries());
  expect(() => reload.configure(true, 366)).toThrow();
  expect(() => reload.configure(true, 30, 1001)).toThrow();
  reload.clear();
  expect(reload.entries()).toEqual([]);
});
test('failed storage retry retains memory and an interrupted restore cannot change the session', async () => {
  const { text } = await source(1);
  const store = new CourseProgressStore(course);
  await store.record(a, good, now);
  expect(store.persistent).toBe(false);
  await expect(store.recover()).rejects.toThrow();
  expect(progressSummary(store.items().get(id)).correct).toBe(1);
  const session = new CourseReviewSession(course, [a, b]);
  const abort = new AbortController();
  await expect(
    session.restoreBackup(
      text,
      {
        merge: async () => {
          abort.abort();
        },
        items: () => store.items(),
      },
      { review: 'replace', history: true, signal: abort.signal },
    ),
  ).rejects.toThrow();
  expect(session.pending).toEqual([]);
  expect(session.history.entries()).toHaveLength(0);
  store.close();
});

test('stale players retain new events, respect deletion and stop when recording is turned off', () => {
  const data = memory();
  const first = new CourseLearningHistory(course, new Set([id]), data);
  first.configure(true);
  const second = new CourseLearningHistory(course, new Set([id]), data);
  first.record(id, good, now);
  second.record(id, bad, now + 1);
  expect(first.entries()).toHaveLength(2);
  first.clear();
  expect(second.entries()).toHaveLength(0);
  first.configure(false);
  second.record(id, bad, now + 2);
  expect(first.entries()).toHaveLength(0);
});
test('retrying unavailable event storage preserves pending and durable events', () => {
  const data = memory();
  const disk = new CourseLearningHistory(course, new Set([id]), data);
  disk.configure(true);
  disk.record(id, good, now);
  const local = new CourseLearningHistory(course, new Set([id]));
  local.configure(true);
  local.record(id, bad, now + 1);
  local.retry(data);
  expect(disk.entries().map((e) => e.type)).toEqual(['correct', 'incorrect']);
});

test('storage recovery preserves failed history deletion and opt-out without losing later events', () => {
  const disk = memory();
  let blocked = false;
  const session = new CourseReviewSession(course, [a], {
    getItem: disk.getItem,
    setItem(key, value) {
      if (blocked) throw new DOMException('Storage full', 'QuotaExceededError');
      disk.setItem(key, value);
    },
  });
  const history = session.history;
  history.configure(true);
  history.record(id, good, now);
  blocked = true;
  history.clear();
  history.configure(false, 7, 10);
  expect(history.persistent).toBe(false);
  const other = new CourseLearningHistory(course, new Set([id]), disk);
  other.record(id, bad, now + 1);
  session.retryStorage();
  expect(history.persistent).toBe(false);
  expect(history.entries()).toEqual([]);
  expect(history.settings.enabled).toBe(false);
  blocked = false;
  session.retryStorage();
  expect(history.persistent).toBe(true);
  const reopened = new CourseReviewSession(course, [a], disk).history;
  expect(reopened.settings).toEqual({ enabled: false, days: 7, limit: 10 });
  reopened.record(id, good, now + 2);
  expect(reopened.entries().map((entry) => entry.type)).toEqual(['incorrect']);
});

test('retry does not resurrect events cleared by another player or override its opt-out', () => {
  const disk = memory();
  const other = new CourseLearningHistory(course, new Set([id]), disk);
  other.configure(true);
  other.record(id, good, now);
  const history = new CourseLearningHistory(course, new Set([id]), {
    getItem: disk.getItem,
    setItem() {
      throw Error('Read-only');
    },
  });
  history.record(id, bad, now + 1);
  other.clear();
  other.configure(false);
  history.retry(disk);
  expect(history.persistent).toBe(true);
  expect(history.settings.enabled).toBe(false);
  expect(other.entries().map((entry) => entry.type)).toEqual(['incorrect']);
});

test('the next attempt after a failed write honors concurrent deletion, new events and opt-out', () => {
  const disk = memory();
  const other = new CourseLearningHistory(course, new Set([id]), disk);
  other.configure(true);
  other.record(id, good, now);
  let blocked = true;
  const history = new CourseLearningHistory(course, new Set([id]), {
    getItem: disk.getItem,
    setItem(key, value) {
      if (blocked) throw Error('Storage full');
      disk.setItem(key, value);
    },
  });
  history.record(id, bad, now + 1);
  expect(history.persistent).toBe(false);
  other.clear();
  other.record(id, { type: 'hint' }, now + 2);
  other.configure(false);
  blocked = false;
  history.record(id, good, now + 3);
  expect(history.persistent).toBe(true);
  expect(history.settings.enabled).toBe(false);
  expect(other.entries().map((entry) => entry.type)).toEqual(['incorrect', 'hint']);
  expect(other.settings.enabled).toBe(false);
});

test('an unsuccessful history read cannot overwrite the durable snapshot', () => {
  const disk = memory();
  const other = new CourseLearningHistory(course, new Set([id]), disk);
  other.configure(true);
  const history = new CourseLearningHistory(course, new Set([id]), disk);
  other.record(id, good, now);
  const read = disk.getItem;
  disk.getItem = () => {
    throw Error('Unavailable');
  };
  history.record(id, bad, now + 1);
  expect(history.persistent).toBe(false);
  disk.getItem = read;
  expect(other.entries().map((entry) => entry.type)).toEqual(['correct']);
  history.retry();
  expect(other.entries().map((entry) => entry.type)).toEqual(['correct', 'incorrect']);
});

test('a readable opt-out stops recording even when recovery still cannot write', () => {
  const disk = memory();
  const other = new CourseLearningHistory(course, new Set([id]), disk);
  other.configure(true);
  const history = new CourseLearningHistory(course, new Set([id]), {
    getItem: disk.getItem,
    setItem() {
      throw Error('Read-only');
    },
  });
  history.record(id, bad, now);
  other.configure(false);
  history.record(id, good, now + 1);
  expect(history.persistent).toBe(false);
  expect(history.settings.enabled).toBe(false);
  expect(history.entries().map((entry) => entry.type)).toEqual(['incorrect']);
  history.retry(disk);
  expect(other.entries().map((entry) => entry.type)).toEqual(['incorrect']);
  expect(other.settings.enabled).toBe(false);
});

test('removing site data revokes recording in an open lesson and excludes old events from backups', async () => {
  const { scope, progress } = await source(1);
  const data = memory();
  const session = new CourseReviewSession(scope, [a, b], data);
  const history = session.history;
  history.configure(true, 7, 10);
  history.record(id, good, now);
  expect(history.entries()).toHaveLength(1);
  data.clear();
  expect(JSON.parse(session.exportBackup(progress)).events).toEqual([]);
  expect(history.settings).toEqual({ enabled: false, days: 90, limit: 500 });
  history.configure(true);
  history.record(id, bad, now + 1);
  data.clear();
  history.record(id, good, now + 2);
  expect(history.settings.enabled).toBe(false);
  expect(new CourseReviewSession(scope, [a, b], data).history.entries()).toEqual([]);
});

test('explicit deletion repairs malformed history, keeping valid settings and unrelated review data', () => {
  for (const raw of ['{', JSON.stringify({ enabled: true, days: 7, limit: 10, events: [null] })]) {
    const disk = memory();
    const key = 'banora.learning-events/v1/' + course;
    disk.setItem(key, raw);
    const open = () => new CourseReviewSession(course, [a], disk);
    const session = open();
    session.policy = 'adaptive';
    session.retryStorage();
    expect(session.history.persistent).toBe(false);
    expect(disk.getItem(key)).toBe(raw);
    session.history.clear();
    expect(session.history.persistent).toBe(true);
    const next = open();
    expect(next.policy).toBe('adaptive');
    expect(next.history.persistent).toBe(true);
    expect(next.history.entries()).toEqual([]);
    expect(next.history.settings).toEqual(
      raw === '{'
        ? { enabled: false, days: 90, limit: 500 }
        : { enabled: true, days: 7, limit: 10 },
    );
  }
});

test('deletion distinguishes unavailable reads from damaged data and retries failed writes', () => {
  let raw = '{';
  let readable = false,
    writable = false,
    writes = 0;
  const disk = {
    getItem() {
      if (!readable) throw Error('Read unavailable');
      return raw;
    },
    setItem(_key: string, value: string) {
      writes++;
      if (!writable) throw Error('Write unavailable');
      raw = value;
    },
  };
  const history = new CourseLearningHistory(course, new Set([id]), disk);
  history.clear();
  expect(writes).toBe(0);
  readable = true;
  history.retry();
  expect(writes).toBe(0);
  history.clear();
  expect(writes).toBe(1);
  expect(history.persistent).toBe(false);
  writable = true;
  history.retry();
  expect(history.persistent).toBe(true);
  expect(JSON.parse(raw).events).toEqual([]);
});

test('retry preserves an explicit backup replacement across failed review writes', async () => {
  const { scope, text } = await source(2);
  const target = new CourseProgressStore(scope, true);
  const disk = memory();
  const open = () => new CourseReviewSession(scope, [a, b], disk);
  try {
    const prior = open();
    await target.record(b, good, now);
    const local = target.items().get(progressKey(b))!;
    prior.record(b, good, undefined, local);
    const original = prior.start('today', 5, target.items(), now);
    expect(original).toContain(id);

    const session = new CourseReviewSession(scope, [a, b], {
      getItem: disk.getItem,
      setItem() {
        throw new DOMException('Storage full', 'QuotaExceededError');
      },
    });
    // The local answer for b conflicts with the backup's pending row.
    expect(await session.restoreBackup(text, target, { review: 'replace' })).toEqual({
      skipped: 1,
    });
    const restored = target.items().get(id);
    function checkReplacement(review: CourseReviewSession) {
      expect(review.policy).toBe('adaptive');
      expect(review.size).toBe(10);
      expect(review.pending).toEqual([]);
      expect(review.mastery(a, restored).streak).toBe(1);
      expect(review.mastery(b, local).streak).toBe(0);
    }
    expect(session.persistent).toBe(false);
    checkReplacement(session);
    session.retryStorage();
    expect(session.persistent).toBe(false);
    checkReplacement(session);
    const unchanged = open();
    expect(unchanged.policy).toBe('classic');
    expect(unchanged.pending).toEqual(original);
    expect(unchanged.mastery(b, local).streak).toBe(1);

    session.retryStorage(disk);
    expect(session.persistent).toBe(true);
    checkReplacement(session);
    checkReplacement(open());
    expect(progressSummary(target.items().get(id)).correct).toBe(1);
    expect(target.items().get(progressKey(b))).toEqual(local);
  } finally {
    target.close();
  }
});

test('backup restore commits at the replica limit and leaves all learning state intact on overflow', async () => {
  const { scope, text } = await source(2);
  const limit = COURSE_ARCHIVE_LIMITS.replicas;
  for (const count of [limit - 1, limit]) {
    const target = new CourseProgressStore(scope, true);
    const disk = memory();
    const open = () => new CourseReviewSession(scope, [a, b], disk);
    const session = open();
    try {
      const replicas = Array.from({ length: count }, (_, index) => ({
        id: 'legacy:' + index.toString(16).padStart(64, '0'),
        correct: 1,
        incorrect: 0,
        hints: 0,
      }));
      await target.merge([{ ...a, replicas }]);
      session.history.configure(true);
      await target.record(b, bad, now);
      session.record(b, bad, undefined, target.items().get(progressKey(b))!);
      expect(session.start('mistakes', 5, target.items(), now)).toEqual([progressKey(b)]);
      const initialProgress = await target.export();
      const before = session.exportBackup(initialProgress);
      const storedBefore = open().exportBackup(initialProgress);
      expect(JSON.parse(storedBefore)).toStrictEqual(JSON.parse(before));
      const restore = session.restoreBackup(text, target, { review: 'replace', history: true });
      if (count < limit) {
        await restore;
        expect(target.items().get(id)?.replicas).toHaveLength(limit);
        expect(progressSummary(target.items().get(id)).correct).toBe(limit);
        const reopened = open();
        expect(reopened.policy).toBe('adaptive');
        expect(reopened.history.entries()).toHaveLength(2);
      } else {
        await expect(restore).rejects.toThrow('Too many lesson progress sources');
        const progress = await target.export();
        expect(session.exportBackup(progress)).toBe(before);
        expect(open().exportBackup(progress)).toBe(storedBefore);
        await target.record(b, good, now + 1);
        expect(progressSummary(target.items().get(progressKey(b)))).toMatchObject({
          correct: 1,
          incorrect: 1,
        });
      }
    } finally {
      target.close();
    }
  }
});
