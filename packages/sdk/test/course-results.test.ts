import { expect, test } from 'bun:test';
import { RecordController } from '../src/controller.js';
import {
  CourseLessonCompiler,
  createCourseChapter,
  renderCourseLessonHtml,
  reportCourseProgress,
  serializeCourseBundle,
} from '../src/course.js';
import { createStudyProject } from '../src/study-project.js';

const lineage = '9360a4cb-99ec-4f10-aafb-74e1b1b2f4aa';
const sourceId = 'a'.repeat(32);

test('teacher reports merge v1 and v2 submissions by learner and preserve current grading identity', async () => {
  const controller = new RecordController({ sgf: '(;SZ[5])' });
  try {
    const study = await createStudyProject(controller, {
      title: 'Study',
      puzzles: ['pass', 'changed', 'unattempted'].map((id) =>
        JSON.stringify({
          schemaVersion: 'banora.puzzle/v1',
          id,
          title: id,
          prompt: 'Pass.',
          sgf: '(;SZ[5])',
          tree: { id: 'root', children: [{ id: 'pass', move: null, result: 'correct' }] },
        }),
      ),
    });
    const chapter = await createCourseChapter(JSON.stringify(study), {
      id: 'opening',
      positions: [],
      puzzles: ['pass', 'changed', 'unattempted'],
    });
    const input = serializeCourseBundle({
      schemaVersion: 'banora.course/v1',
      title: 'Class',
      lineage,
      chapters: [chapter],
    });
    const html = await renderCourseLessonHtml(input, '');
    const fingerprints = JSON.parse(html.match(/id="lesson-learning">([^<]+)/)![1]!)
      .fingerprints[0];
    const progress = (version: number, correct: number, scope = lineage) =>
      JSON.stringify({
        schemaVersion: 'banora.lesson-progress/v' + version,
        course: scope,
        items: [
          { puzzle: 'pass', fingerprint: fingerprints[0], correct },
          { puzzle: 'changed', fingerprint: 'b'.repeat(64), correct: 4 },
          { puzzle: 'removed', fingerprint: 'c'.repeat(64), correct: 4 },
        ].map(({ correct, ...item }) => ({
          ...item,
          chapter: chapter.id,
          replicas: [{ id: sourceId, correct, incorrect: 0, hints: 0 }],
        })),
      });
    const latest = progress(2, 2);
    const older = progress(1, 1);
    const learners = [
      {
        id: 'Student A',
        submissions: [
          new Blob(['\uFEFF', older]),
          latest,
          latest,
          progress(2, 4, '9360a4cb-99ec-4f10-aafb-74e1b1b2f4bb'),
          new Blob([new Uint8Array([255])]),
        ],
      },
      { id: 'Student B', submissions: [older] },
      { id: 'Student C', submissions: [] },
    ];
    const report = await reportCourseProgress(input, learners);
    expect(report.course.scope).toBe(lineage);
    expect(report.puzzles.map(({ puzzle }) => puzzle)).toEqual(['pass', 'changed', 'unattempted']);
    expect(report.learners[0]).toEqual({
      id: 'Student A',
      submissions: ['accepted', 'accepted', 'accepted', 'other-course', 'invalid'],
      removed: 1,
      results: [
        { status: 'matched', correct: 2, incorrect: 0, hints: 0 },
        { status: 'changed', correct: 0, incorrect: 0, hints: 0 },
        { status: 'unattempted', correct: 0, incorrect: 0, hints: 0 },
      ],
    });
    expect(report.learners[1]?.results[0]?.correct).toBe(1);
    expect(report.learners[2]?.results.every(({ status }) => status === 'unattempted')).toBe(true);
    expect(JSON.stringify(report)).not.toContain(sourceId);
    const compiler = new CourseLessonCompiler();
    const prepared = await compiler.prepare(await compiler.open(input));
    expect(await reportCourseProgress(prepared, learners)).toEqual(report);
    await expect(reportCourseProgress(prepared, [learners[0]!, learners[0]!])).rejects.toThrow(
      'duplicate course learner',
    );
    const limited = await reportCourseProgress(prepared, [
      {
        id: 'Bounded',
        submissions: [new Blob([' '.repeat(16 * 1024 * 1024 + 1)]), older],
      },
    ]);
    expect(limited.learners[0]?.submissions).toEqual(['limit', 'accepted']);
    const editionOnly = serializeCourseBundle({
      schemaVersion: 'banora.course/v1',
      title: 'Class',
      chapters: [chapter],
    });
    const blank = await reportCourseProgress(editionOnly, []);
    const oldScope = blank.course.scope;
    expect(oldScope).toMatch(/^edition:[a-f0-9]{64}$/);
    const exact = await reportCourseProgress(editionOnly, [
      { id: 'Old reader', submissions: [progress(1, 1, oldScope), latest] },
    ]);
    expect(exact.learners[0]?.submissions).toEqual(['accepted', 'other-course']);
  } finally {
    controller.dispose();
  }
});
