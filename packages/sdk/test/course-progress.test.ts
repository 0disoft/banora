import { expect, test } from 'bun:test';
import { compilePuzzle } from '../src/puzzle-authoring.js';
import type { PuzzleDefinition } from '../src/puzzle-types.js';
import { coursePuzzleFingerprint } from '../src/course-puzzle-identity.js';
import {
  COURSE_PROGRESS_LIMITS,
  courseProgressFile,
  legacyProgress,
  mergeCourseProgress,
  progressEvent,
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
