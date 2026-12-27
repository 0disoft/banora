import { CourseLearningHistory } from '@0disoft/banora/course-player';
import { pairedPlans } from '../examples/studio/course-pairs.js';
import { expect, test } from 'bun:test';
import {
  compareAssignmentGrowth,
  courseGrowth,
  learningSummary,
  recommendSupplements,
  summarizeCourseClass,
  CourseLessonCompiler,
  createAssignmentResultsSession,
  courseProgressFile,
  serializeCourseProgress,
} from '@0disoft/banora/course';
import type { CourseClassReport, CourseAssignmentReport } from '@0disoft/banora/course';
import { createCourseJobs } from '../examples/studio/course-jobs.js';
const courseId = crypto.randomUUID();
const publication = () => ({
  courseId,
  editionId: 'a'.repeat(64),
  assignmentId: crypto.randomUUID(),
});
const counts = (correct: number, incorrect = 0, hints = 0) => ({ correct, incorrect, hints });
const cell = counts(0, 1),
  solved = counts(1);
function matrix(rows: ReturnType<typeof counts>[][]): CourseClassReport {
  return {
    schemaVersion: 'banora.course-class/v1',
    learners: ['L1', 'L2', 'L3'],
    assignments: rows.map((cells, i) => ({
      title: 'Title',
      publication: publication(),
      puzzles: [
        {
          chapter: 'ch',
          chapterTitle: 'Chapter',
          title: 'Puzzle',
          puzzle: 'p',
          fingerprint: (i === 6 ? 'b' : 'a').repeat(64),
          cells,
          attempted: 0,
          unattempted: 0,
          attemptRate: null,
          correctRate: null,
          ...counts(0),
        },
      ],
    })),
  };
}
test('growth follows input order and separates missing attempts, changed grading and unrelated courses', () => {
  const data = matrix(
    [cell, cell, solved, solved, cell, counts(0, 0, 1), solved, solved].map((c) => [c, cell, cell]),
  );
  const before = JSON.stringify(data);
  const report = courseGrowth(data, 'L1');
  expect(report.rows.map((r) => r.status)).toEqual([
    'baseline',
    'stalled',
    'improved',
    'maintained',
    'relapsed',
    'unattempted',
    'changed',
    'changed',
  ]);
  expect(report.rows[6]?.previous).toBeNull();
  expect(report.rows.every((r) => r.observed === null)).toBe(true);
  expect(courseGrowth(data, 'L1')).toEqual(report);
  expect(JSON.stringify(data)).toBe(before);
  const other = {
    ...data,
    assignments: data.assignments.map((a, i) =>
      i === 1 ? { ...a, publication: { ...publication(), courseId: crypto.randomUUID() } } : a,
    ),
  };
  expect(courseGrowth(other, 'L1').rows[1]?.previous).toBeNull();
  expect(() => courseGrowth(data, 'wrong')).toThrow();
});
test('event counts remain optional, scoped, bounded by graded submissions and never change growth', () => {
  const data = matrix([[counts(2, 1, 1), cell, cell]]);
  const key = 'ch/p/' + 'a'.repeat(64);
  const event = { key, type: 'correct' as const, assisted: false, at: 100, id: 'private-event' };
  const text = learningSummary(data.assignments[0]!.publication!, [
    event,
    { ...event, assisted: true },
  ]);
  expect(text).not.toContain('private-event');
  expect(text).not.toContain('"at"');
  const row = courseGrowth(data, 'L1', [text]).rows[0];
  expect(row?.observed).toEqual({ correct: 2, incorrect: 0, independent: 1, hints: 0 });
  expect(row?.cumulative).toEqual(counts(2, 1, 1));
  expect(() => courseGrowth(data, 'L2', [text])).toThrow();
  expect(() => courseGrowth(data, 'L1', [text, text])).toThrow();
  expect(() => courseGrowth(data, 'L1', [learningSummary(publication(), [event])])).toThrow();
  expect(() => courseGrowth(data, 'L1', [text.replace(key, 'ch/q/' + 'a'.repeat(64))])).toThrow();
  expect(() =>
    courseGrowth(data, 'L1', [JSON.stringify({ schemaVersion: 'banora.learning-backup/v1' })]),
  ).toThrow();
});
test('supplement suggestions explain errors, hints, missing attempts and exclude clean solves', () => {
  const data = matrix([
    [counts(1, 0, 1), cell, solved],
    [counts(0), solved, solved],
  ]);
  expect(recommendSupplements(data, 0, 'individual')).toEqual([
    { learners: ['L1'], puzzles: [{ index: 0, reasons: ['hints'] }] },
    { learners: ['L2'], puzzles: [{ index: 0, reasons: ['errors', 'unsolved'] }] },
  ]);
  expect(recommendSupplements(data, 0, 'group')[0]?.learners).toEqual(['L1', 'L2']);
  expect(recommendSupplements(data, 1, 'group')).toEqual([]);
  expect(recommendSupplements(data, 1, 'individual')[0]?.puzzles[0]?.reasons).toEqual([
    'unattempted',
  ]);
});
test('batch isolates stale grades and returns independent verified supplements without modifying source', async () => {
  const compiler = new CourseLessonCompiler();
  const sgf = '(;SZ[5])';
  const source = new Blob([
    JSON.stringify({
      schemaVersion: 'banora.study-project/v1',
      title: 'Test',
      checkpoint: {
        schemaVersion: 'banora.checkpoint/v1',
        sgf,
        baselineSgf: sgf,
        rules: { suicide: 'forbid', ko: 'simple', passStones: false },
        selection: { gameIndex: 0, path: [] },
      },
      positions: [],
      puzzles: [
        JSON.stringify({
          schemaVersion: 'banora.puzzle/v1',
          id: 'p',
          title: 'Pass',
          prompt: 'Pass',
          sgf,
          tree: { id: 'root', children: [{ id: 'pass', move: null, result: 'correct' }] },
        }),
      ],
    }),
  ]);
  const chapter = await compiler.createChapter(source, { id: 'ch', positions: [], puzzles: ['p'] });
  const file = await compiler.savePackage({
    courseId,
    assignmentId: crypto.randomUUID(),
    title: 'Course',
    chapters: [chapter],
  });
  const original = await file.text();
  const session = await createAssignmentResultsSession([
    { course: file },
    { course: file, assignmentId: crypto.randomUUID() },
  ]);
  const empty = await session.update([]);
  const { publication: pub, puzzles } = empty.assignments[0]!;
  const fingerprint = puzzles[0]!.fingerprint;
  const key = { chapter: 'ch', puzzle: 'p', fingerprint };
  const submission = serializeCourseProgress(
    courseProgressFile(pub, [{ ...key, replicas: [{ id: 'a'.repeat(32), ...counts(1) }] }]),
  );
  const roster = [{ id: 'Alias', submissions: [submission, submission] }];
  const report = await session.update(roster);
  const second = serializeCourseProgress(
    courseProgressFile(empty.assignments[1]!.publication!, [
      { ...key, replicas: [{ id: 'c'.repeat(32), ...counts(0, 4) }] },
    ]),
  );
  const paired = await session.update([
    { id: 'Alias', submissions: [submission, submission, second, second] },
  ]);
  expect(compareAssignmentGrowth(paired, 0, 1)[0]).toMatchObject({
    paired: 1,
    labels: { relapsed: ['Alias'] },
  });
  const snapshot = structuredClone(report);
  Object.assign(report.learners[0]!.results[0]![0]!, { correct: 999 });
  Object.assign(report.assignments[0]!.puzzles[0]!, { fingerprint: 'mutated' });
  expect(await session.update(roster)).toEqual(snapshot);
  expect(summarizeCourseClass(snapshot).assignments[0]?.puzzles[0]?.correct).toBe(1);
  const good = { title: 'Practice', assignment: 0, publication: pub, puzzles: [key] };
  const rows = await createCourseJobs()({
    kind: 'course-supplement-batch',
    input: {
      source: file,
      locale: 'en',
      selections: [good, { ...good, puzzles: [{ ...key, fingerprint: 'bad' }] }, good],
    },
  });
  if (!Array.isArray(rows) || !rows[0]?.ok || !rows[2]?.ok) throw Error('Missing batch results');
  expect(rows[1]).toEqual({ ok: false, reason: 'invalid' });
  expect(rows[0].record.publication.assignmentId).not.toBe(pub.assignmentId);
  expect(rows[0].record.publication.assignmentId).not.toBe(rows[2].record.publication.assignmentId);
  expect(rows[2].record.publication.courseId).toBe(courseId);
  expect(await rows[0].html.text()).toContain(fingerprint);
  expect(await file.text()).toBe(original);
});

test('paired comparisons use six exact participants out of ten, not attempt counts or file counts', () => {
  const assignments = matrix(Array.from({ length: 8 }, () => [cell])).assignments.map((a) => ({
    ...a,
    publication: a.publication!,
  }));
  const learners = Array.from({ length: 10 }, (_, i) => {
    const submissions: CourseAssignmentReport['learners'][number]['submissions'][number][] = [
      { status: 'accepted', assignment: 0 },
      { status: 'accepted', assignment: 0 },
    ];
    if (i < 8) submissions.push({ status: 'accepted', assignment: 7 });
    if (i === 9) submissions.push({ status: 'invalid' });
    const results = assignments.map((_, n) => {
      if (n === 0) return [{ puzzle: 0, ...counts(i >= 2 && i <= 4 ? 3 : 0, 10) }];
      if (n === 7 && i < 6) return [{ puzzle: 0, ...counts(i <= 2 ? 5 : 0, 7) }];
      if (n === 7 && i === 6) return [{ puzzle: 0, ...counts(0, 0, 2) }];
      return [];
    });
    return { id: 'L' + i, submissions, results };
  });
  const report: CourseAssignmentReport = {
    schemaVersion: 'banora.assignment-results/v1',
    assignments,
    learners,
    comparisons: [],
  };
  const before = JSON.stringify(report);
  const row = compareAssignmentGrowth(report, 0, 7)[0]!;
  expect(row.paired).toBe(6);
  expect(row.labels).toEqual({
    improved: ['L0', 'L1'],
    maintained: ['L2'],
    relapsed: ['L3', 'L4'],
    stalled: ['L5'],
  });
  expect(row.improvementRate).toBe(2 / 6);
  expect(row.excluded).toEqual({ missing: 1, unidentified: 1, unattempted: 2, changed: 0 });
  expect(compareAssignmentGrowth(report, 7, 0)[0]?.labels.improved).toEqual(['L3', 'L4']);
  expect(compareAssignmentGrowth(report, 0, 6)[0]).toMatchObject({
    status: 'changed',
    paired: 0,
    improvementRate: null,
    excluded: { changed: 10 },
  });
  expect(compareAssignmentGrowth(report, 0, 1)[0]?.improvementRate).toBeNull();
  expect(() => compareAssignmentGrowth(report, 0, 8)).toThrow();
  expect(() => compareAssignmentGrowth(report, 0, 0)).toThrow();
  expect(() =>
    compareAssignmentGrowth({ ...report, learners: [learners[0]!, learners[0]!] }, 0, 7),
  ).toThrow();
  expect(JSON.stringify(report)).toBe(before);
  const changed = {
    ...assignments[7]!,
    publication: { ...publication(), courseId: crypto.randomUUID() },
  };
  expect(
    compareAssignmentGrowth(
      { ...report, assignments: [...assignments.slice(0, 7), changed] },
      0,
      7,
    )[0]?.excluded.unidentified,
  ).toBe(10);
});
test('paired supplement grouping never broadens a selection to other people or puzzles', () => {
  const data = matrix([[cell, counts(0, 3, 1), cell]]);
  const first = data.assignments[0]!;
  const expanded = {
    ...data,
    assignments: [
      { ...first, puzzles: [first.puzzles[0]!, { ...first.puzzles[0]!, puzzle: 'q' }] },
    ],
  };
  const selection = new Map([
    [0, new Set(['L1', 'L2', 'L3'])],
    [1, new Set(['L3'])],
  ]);
  const plans = pairedPlans(expanded, 0, selection, true);
  expect(plans.map((p) => [p.learners, p.puzzles.map((q) => q.index)])).toEqual([
    [['L1', 'L2'], [0]],
    [['L3'], [0, 1]],
  ]);
  expect(plans[0]!.puzzles[0]!.reasons).toContain('hints');
  expect(pairedPlans(expanded, 0, selection, false)).toHaveLength(3);
  expect(pairedPlans(expanded, 0, new Map(), true)).toEqual([]);
  expect(
    pairedPlans(matrix([[solved, cell, cell]]), 0, new Map([[0, new Set(['L1'])]]), false),
  ).toEqual([]);
});

test('retained learning events round-trip through teacher summaries at the v1 limit', () => {
  const data = matrix([[counts(1001), cell, cell]]);
  const assigned = data.assignments[0]!.publication!;
  const key = 'ch/p/' + 'a'.repeat(64);
  const history = new CourseLearningHistory(courseId, new Set([key]));
  history.configure(true, 365, 1000);
  const at = Date.now();
  const events = Array.from({ length: 1001 }, (_, i) => ({
    key,
    at,
    type: 'correct' as const,
    assisted: false,
    id: i.toString(16).padStart(32, '0'),
  }));
  history.merge(events.slice(0, 1000));
  const summary = learningSummary(assigned, history.entries());
  expect(courseGrowth(data, 'L1', [summary]).rows[0]?.observed).toEqual({
    correct: 1000,
    independent: 1000,
    incorrect: 0,
    hints: 0,
  });
  expect(() => history.merge(events)).toThrow('Invalid learning history');
  expect(() => learningSummary(assigned, events)).toThrow('Expected assigned lesson events');
  const oversized = JSON.stringify({
    schemaVersion: 'banora.learning-summary/v1',
    publication: assigned,
    items: [{ key, ...counts(1001), independent: 1000 }],
  });
  expect(() => courseGrowth(data, 'L1', [oversized])).toThrow('Too many events');
});
