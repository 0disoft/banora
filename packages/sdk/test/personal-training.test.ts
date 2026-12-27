import { expect, test } from 'bun:test';
import {
  createPracticePuzzles,
  createPracticePuzzle,
  PuzzleSession,
  recordPracticeAttempt,
} from '../src/puzzle.js';
import type { PracticeProgress } from '../src/puzzle.js';
import { CourseReviewSession } from '../src/course-review-session.js';
import { progressEvent } from '../src/course-progress.js';
import type { PuzzleProgress } from '../src/course-progress.js';
import { RecordController } from '../src/controller.js';
import { AnalysisReview } from '../src/analysis.js';
import type { AnalysisProvider } from '../src/analysis.js';

const source = {
  id: 'training',
  title: 'Review',
  prompt: 'Play',
  sgf: '(;SZ[9];B[aa](;W[bb])(;W[cc]))',
  initial: { gameIndex: 0, path: [0, 1] },
};
const first = { x: 1, y: 1 },
  other = { x: 3, y: 3 },
  finish = { x: 4, y: 4 };
test('approved choices alone become answer branches with explicit opponent replies', () => {
  expect(() => createPracticePuzzle(source, [])).toThrow();
  expect(() => createPracticePuzzle(source, [[first], [first]])).toThrow();
  expect(() => createPracticePuzzle(source, [[first]], first)).toThrow();
  expect(() => createPracticePuzzle(source, [[{ x: 2, y: 2 }]])).toThrow();
  expect(() => createPracticePuzzle(source, [[first, first]])).toThrow();
  const definition = createPracticePuzzle(source, [[first, null, finish], [other]], null);
  const game = new PuzzleSession(definition);
  game.play(finish);
  expect(game.getState().lastAnswer?.outcome).toBe('unlisted');
  expect(game.getState().line).toHaveLength(0);
  game.play(first);
  expect(game.getState().lastAnswer?.responses).toMatchObject([{ move: null, role: 'response' }]);
  expect(game.getState().status).toBe('active');
  game.play(finish);
  expect(game.getState().status).toBe('correct');
  game.restart();
  game.play(other);
  expect(game.getState().status).toBe('correct');
  game.restart();
  game.pass();
  expect(game.getState().status).toBe('incorrect');
  game.dispose();
});
test('personal practice matches adaptive course scheduling without touching assignment progress', () => {
  const key = { chapter: 'ch', puzzle: 'p', fingerprint: 'a'.repeat(64) };
  const course = new CourseReviewSession('example', [key], undefined, 'adaptive');
  let personal: PracticeProgress | undefined;
  let progress: PuzzleProgress | undefined;
  for (const [i, type] of (
    ['correct', 'correct', 'correct', 'correct', 'incorrect', 'correct'] as const
  ).entries()) {
    const at = 100 + i;
    const event = { type, assisted: false };
    const before = progress;
    progress = progressEvent(key, before, 'a'.repeat(32), event, at);
    course.record(key, event, before, progress);
    const snapshot = JSON.stringify(progress);
    personal = recordPracticeAttempt(personal, type, at);
    expect(personal.stage).toBe(course.mastery(key, progress).stage);
    expect(course.schedule(key, progress).due).toBe(personal.due);
    expect(JSON.stringify(progress)).toBe(snapshot);
  }
  expect(personal?.lastFailure).toBe(104);
  expect(() => recordPracticeAttempt(personal, 'incorrect', 1)).toThrow();
});
test('practice evidence binds the played move and context across collection order and rejects stale or unverified answers', async () => {
  const engine = {
    engine: 'fixture',
    modelSha256: 'a'.repeat(64),
    configSha256: 'b'.repeat(64),
    executableSha256: 'c'.repeat(64),
  };
  const provider: AnalysisProvider = {
    id: 'fixture',
    async analyze(r) {
      const metrics = { visits: 4, scoreLeadBlack: 0, winProbabilityBlack: 0.5 };
      return {
        requestId: r.id,
        contextKey: r.context.key,
        root: metrics,
        candidates: [null, first, other].map((move, rank) => ({
          ...metrics,
          rank,
          move,
          principalVariation: [move],
          scoreLeadBlack: -rank,
        })),
      };
    },
  };
  const sample = async (sgf: string, gameIndex = 0, proven = true) => {
    const controller = new RecordController({ sgf });
    const review = new AnalysisReview(
      controller,
      { profile: 'japanese-territory' },
      { maxVisits: 32 },
      { gameIndex, path: [] },
    );
    await review.run(provider, proven ? engine : undefined, undefined, { indices: [0] });
    return { review, controller };
  };
  const a = await sample('(;SZ[9]KM[6.5];B[bb])');
  const b = await sample('(;SZ[5])(;SZ[9]C[edited]KM[6.5];B[bb])', 1);
  const c = await sample('(;SZ[9]KM[6.5];B[dd])');
  const d = await sample('(;SZ[9]KM[7.5];B[bb])');
  const unverified = await sample('(;SZ[9]KM[6.5];B[bb])', 0, false);
  const snapshot = a.controller.getState();
  const entry = await a.review.practiceSource(0);
  expect(entry).toMatchObject({
    played: { move: first, color: 'black' },
    loss: 1,
    engine,
    locator: { gameIndex: 0, path: [] },
  });
  expect((await b.review.practiceSource(0)).id).toBe(entry.id);
  expect((await c.review.practiceSource(0)).id).not.toBe(entry.id);
  expect((await d.review.practiceSource(0)).id).not.toBe(entry.id);
  await expect(unverified.review.practiceSource(0)).rejects.toThrow();
  expect(a.controller.getState().record).toBe(snapshot.record);
  expect(a.controller.setComment('edited').ok).toBe(true);
  await expect(a.review.practiceSource(0)).rejects.toThrow();
  for (const item of [a, b, c, d, unverified]) item.controller.dispose();
});

test('batch definitions match single practice at each locator including replies, passes and wrong moves', () => {
  const rules = { passStones: true };
  const common = { sgf: source.sgf, rules };
  const entries = [
    {
      id: 'one',
      title: 'One',
      prompt: 'Play',
      initial: source.initial,
      approved: [[first, null, finish], [other]],
      incorrect: null,
    },
    {
      id: 'two',
      title: 'Two',
      prompt: 'Pass',
      initial: { gameIndex: 0, path: [0, 0] },
      approved: [[null]],
      incorrect: other,
    },
  ];
  const expected = entries.map(({ approved, incorrect, ...fields }) =>
    createPracticePuzzle({ ...common, ...fields }, approved, incorrect),
  );
  expect(createPracticePuzzles(common, entries)).toEqual(expected);
  expect(() =>
    createPracticePuzzles(common, [
      ...entries,
      { ...entries[0]!, initial: { gameIndex: 1, path: [] } },
    ]),
  ).toThrow();
  expect(() =>
    createPracticePuzzles(common, [...entries, { ...entries[1]!, approved: [[first]] }]),
  ).toThrow();
  expect(() =>
    createPracticePuzzles(common, [{ ...entries[0]!, approved: [Array(32).fill(null)] }]),
  ).toThrow();
  expect(() =>
    createPracticePuzzles(
      common,
      Array.from({ length: 129 }, () => entries[0]!),
    ),
  ).toThrow();
  expect(() => createPracticePuzzles(common, [])).toThrow();
  expect(() =>
    createPracticePuzzles({ ...common, sgf: '(;SZ[9]AB[bb])' }, [
      { ...entries[0]!, initial: { gameIndex: 0, path: [] } },
    ]),
  ).toThrow();
});
