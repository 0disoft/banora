import { expect, test } from 'bun:test';
import { CourseProgressStore } from '../src/course-progress-store.js';
import { coursePublicationScope } from '../src/course-publication.js';
import type { CourseResultsReport } from '../src/course-results.js';
import { compilePuzzle } from '../src/puzzle-authoring.js';
import type { PuzzleDefinition } from '../src/puzzle-types.js';
import { coursePuzzleFingerprint } from '../src/course-puzzle-identity.js';
import {
  COURSE_ARCHIVE_LIMITS,
  COURSE_PROGRESS_LIMITS,
  courseProgressFile,
  legacyProgress,
  mergeCourseProgress,
  progressEvent,
  progressKey,
  progressSummary,
  readCourseProgress,
  serializeCourseProgress,
} from '../src/course-progress.js';

const scope = '4060a4cb-99ec-4f10-aafb-74e1b1b2f5cc';
const key = { chapter: 'first', puzzle: 'solve', fingerprint: 'a'.repeat(64) };
const day = 86_400_000;

test('only initial position, rule history and playable grading determine the puzzle fingerprint', async () => {
  const classic: PuzzleDefinition = {
    schemaVersion: 'banora.puzzle/v1',
    id: 'solve',
    title: 'Original',
    prompt: 'Pass',
    sgf: '(;SZ[5])',
    tree: {
      id: 'root',
      children: [
        { id: 'right', move: null, result: 'correct' },
        { id: 'wrong', move: { x: 0, y: 0 }, result: 'incorrect' },
      ],
    },
  };
  const hash = (puzzle: PuzzleDefinition) => coursePuzzleFingerprint(compilePuzzle(puzzle));
  const before = await hash(classic);
  expect(
    await hash({
      ...classic,
      title: 'Revised',
      prompt: 'Edited',
      sgf: '(;SZ[5]GN[Name]C[new explanation])',
      tree: {
        id: 'updated',
        hints: [{ text: 'Look again.' }],
        children: [...classic.tree.children!]
          .reverse()
          .map((child) => ({ ...child, id: 'updated-' + child.id, feedback: 'Updated' })),
      },
    }),
  ).toBe(before);
  expect(await hash({ ...classic, sgf: '(;SZ[5]AB[bb])' })).not.toBe(before);
  expect(await hash({ ...classic, rules: { ko: 'none' } })).not.toBe(before);
  expect(
    await hash({
      ...classic,
      tree: {
        ...classic.tree,
        children: classic.tree.children!.map((entry) => ({
          ...entry,
          result: entry.result === 'correct' ? 'incorrect' : 'correct',
        })),
      },
    }),
  ).not.toBe(before);
  const superko = {
    ...classic,
    rules: { ko: 'situational-superko' as const },
    sgf: '(;SZ[5];B[bb];W[cc])',
    initial: { gameIndex: 0, path: [0, 0] },
  };
  expect(await hash(superko)).not.toBe(
    await hash({
      ...superko,
      sgf: '(;SZ[5]AB[bb]AW[cc]PL[B])',
      initial: { gameIndex: 0, path: [] },
    }),
  );
});

test('all-edition archives extend local history without changing v1 backup limits', () => {
  const actor = '1'.repeat(32);
  const items = Array.from({ length: COURSE_PROGRESS_LIMITS.items + 1 }, (_, index) =>
    progressEvent({ ...key, puzzle: 'old-' + index }, undefined, actor, { type: 'hint' }, 100),
  );
  expect(() => serializeCourseProgress(courseProgressFile(scope, items))).toThrow();
  const archive = serializeCourseProgress(courseProgressFile(scope, items, true));
  const reopened = readCourseProgress(archive, scope);
  expect(reopened.schemaVersion).toBe('banora.lesson-progress/v2');
  expect(reopened.items).toHaveLength(193);
  expect(mergeCourseProgress(reopened.items, reopened.items)).toEqual(reopened.items);
  expect(() => readCourseProgress(archive, 'different-course')).toThrow();

  const replicas = Array.from({ length: COURSE_ARCHIVE_LIMITS.replicas + 1 }, (_, index) => ({
    id: (index + 1).toString(16).padStart(32, '0'),
    correct: 1,
    incorrect: 0,
    hints: 0,
  }));
  const atLimit = [{ ...key, replicas: replicas.slice(0, COURSE_ARCHIVE_LIMITS.replicas) }];
  expect(() => serializeCourseProgress(courseProgressFile(scope, atLimit))).toThrow();
  expect(
    readCourseProgress(serializeCourseProgress(courseProgressFile(scope, atLimit, true)), scope)
      .items[0]?.replicas,
  ).toHaveLength(COURSE_ARCHIVE_LIMITS.replicas);
  expect(() =>
    serializeCourseProgress(courseProgressFile(scope, [{ ...key, replicas }], true)),
  ).toThrow();
});

test('lesson progress merges independent replicas, deduplicates transfers and schedules by the last attempt', () => {
  const legacy = legacyProgress('{"correct":4,"incorrect":2}', 'b'.repeat(64))!;
  expect(legacy).toEqual({ id: 'legacy:' + 'b'.repeat(64), correct: 4, incorrect: 2, hints: 0 });
  const existing = { ...key, replicas: [legacy] };
  expect(progressSummary(existing)).toMatchObject({ correct: 4, incorrect: 2, due: undefined });
  const first = '1'.repeat(32);
  const second = '2'.repeat(32);
  const hint = progressEvent(key, undefined, first, { type: 'hint' }, 100);
  expect(progressSummary(hint).due).toBe(100);
  const assisted = progressEvent(key, hint, first, { type: 'correct', assisted: true }, 200);
  expect(progressSummary(assisted).due).toBe(200 + day);
  const success = progressEvent(key, undefined, second, { type: 'correct', assisted: false }, 250);
  expect(progressSummary(success).due).toBe(250 + 3 * day);
  const miss = progressEvent(key, success, second, { type: 'incorrect', assisted: false }, 300);
  const merged = mergeCourseProgress([existing], [hint, assisted, success, miss]);
  expect(progressSummary(merged[0])).toMatchObject({
    correct: 6,
    incorrect: 3,
    hints: 1,
    due: 300,
  });
  const wire = serializeCourseProgress(courseProgressFile(scope, merged));
  const reopened = readCourseProgress('\ufeff' + wire, scope);
  expect(mergeCourseProgress(reopened.items, reopened.items)).toEqual(reopened.items);
  expect(() => readCourseProgress(wire, 'unrelated')).toThrow('Invalid lesson progress');
  expect(() => readCourseProgress(wire.replace('"correct":4', '"correct":-1'), scope)).toThrow();
  expect(() =>
    readCourseProgress(
      JSON.stringify({ ...reopened, items: [...reopened.items, ...reopened.items] }),
      scope,
    ),
  ).toThrow();
  expect(() => readCourseProgress(wire + ' '.repeat(COURSE_PROGRESS_LIMITS.bytes), scope)).toThrow(
    'size limit',
  );
});

test('a report puzzle used as a progress key exports only its identity fields', async () => {
  const row: CourseResultsReport['puzzles'][number] = {
    ...key,
    title: 'Puzzle',
    chapterTitle: 'Chapter',
  };
  const store = new CourseProgressStore(scope, true);
  try {
    await store.record(row, { type: 'hint' }, 100);
    await store.record(row, { type: 'correct', assisted: true }, 101);
    const backup = readCourseProgress(await store.export(), scope);
    expect(backup.items).toHaveLength(1);
    expect(backup.items[0]).toEqual({ ...key, replicas: expect.any(Array) });
    expect(progressSummary(backup.items[0])).toMatchObject({ hints: 1, correct: 1 });
  } finally {
    store.close();
  }
});

test('fractional event times round-trip and nonfinite writes leave valid progress intact', async () => {
  const store = new CourseProgressStore(scope, true);
  try {
    await store.record(key, { type: 'hint' }, 123.5);
    await store.record(key, { type: 'correct', assisted: true }, 123.9);
    const saved = await store.export();
    const progress = readCourseProgress(saved, scope);
    expect(progressSummary(progress.items[0])).toMatchObject({ hintAt: 123, last: { at: 124 } });
    for (const now of [NaN, Infinity, -Infinity]) {
      await expect(store.record(key, { type: 'hint' }, now)).rejects.toThrow(RangeError);
      expect(await store.export()).toBe(saved);
    }
    await store.record(key, { type: 'incorrect', assisted: false }, 200.7);
    expect(progressSummary(readCourseProgress(await store.export(), scope).items[0]).last?.at).toBe(
      200,
    );
  } finally {
    store.close();
  }
});

test('queued imports own their input, including replicas and nested attempts', async () => {
  const store = new CourseProgressStore(scope, true);
  const last = { at: 100, outcome: 'correct' as const, assisted: false };
  const replica = { id: 'a'.repeat(32), correct: 1, incorrect: 0, hints: 0, last };
  const input = [{ ...key, replicas: [replica] }];
  try {
    const pending = store.merge(input);
    input.length = 0;
    await pending;
    const saved = await store.export();
    expect(readCourseProgress(saved, scope).items).toEqual([{ ...key, replicas: [replica] }]);
    replica.correct = 99;
    last.at = 8000;
    expect(await store.export()).toBe(saved);
  } finally {
    store.close();
  }
});

test('queued attempts retain each puzzle and outcome when callers reuse inputs', async () => {
  const store = new CourseProgressStore(scope, true);
  const request = { ...key };
  const event: { type: 'correct' | 'incorrect'; assisted: boolean } = {
    type: 'correct',
    assisted: false,
  };
  try {
    const first = store.record(request, event, 200);
    request.puzzle = 'second';
    event.type = 'incorrect';
    event.assisted = true;
    const second = store.record(request, event, 201);
    request.puzzle = 'third';
    event.type = 'correct';
    await Promise.all([first, second]);
    const { items } = readCourseProgress(await store.export(), scope);
    expect(items).toHaveLength(2);
    expect(progressSummary(items.find((item) => item.puzzle === key.puzzle))).toMatchObject({
      correct: 1,
      incorrect: 0,
      last: { at: 200, outcome: 'correct', assisted: false },
    });
    expect(progressSummary(items.find((item) => item.puzzle === 'second'))).toMatchObject({
      correct: 0,
      incorrect: 1,
      last: { at: 201, outcome: 'incorrect', assisted: true },
    });
  } finally {
    store.close();
  }
});

test('an export retains the original publication when the caller reuses its metadata', async () => {
  const publication: { courseId: string; editionId: string; assignmentId: string | null } = {
    courseId: scope,
    editionId: 'b'.repeat(64),
    assignmentId: null,
  };
  const original = { ...publication };
  const store = new CourseProgressStore(coursePublicationScope(original), true, publication);
  try {
    await store.record(key, { type: 'hint' }, 100);
    publication.assignmentId = 'fa4a93bf-a51a-4ef4-a4de-8f03f39a9633';
    const file = readCourseProgress(await store.export(), store.course);
    expect(file.publication).toEqual(original);
    expect(progressSummary(file.items[0]).hints).toBe(1);
  } finally {
    store.close();
  }
});

test('exports use the requested puzzles even when the selection changes during refresh', async () => {
  const second = { ...key, puzzle: 'second' };
  for (const publication of [
    undefined,
    { courseId: scope, editionId: 'b'.repeat(64), assignmentId: null },
  ]) {
    const course = publication ? coursePublicationScope(publication) : scope;
    const store = new CourseProgressStore(course, true, publication);
    try {
      await store.record(key, { type: 'hint' }, 100);
      await store.record(second, { type: 'hint' }, 101);
      const keys = new Set([progressKey(key)]);
      const pending = store.export(keys);
      keys.clear();
      keys.add(progressKey(second));
      expect(readCourseProgress(await pending, course).items.map(progressKey)).toEqual([
        progressKey(key),
      ]);
      expect(readCourseProgress(await store.export(keys), course).items.map(progressKey)).toEqual([
        progressKey(second),
      ]);
    } finally {
      store.close();
    }
  }
});
