import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { RecordController } from '@0disoft/banora';
import { AnalysisReview } from '@0disoft/banora/analysis';
import * as course from '@0disoft/banora/course';
import { exportCourseLesson, exportCoursePreview } from '@0disoft/banora/course-lesson';
import { createStudyProject, serializeStudyProject } from '@0disoft/banora/study-project';

const previous = process.argv[2] === 'previous';
const dir = 'saved/';
const write = (name, text) => writeFile(dir + name, text, { flag: 'wx' });
const read = (name) => readFile(dir + name, 'utf8');
const settings = { profile: 'japanese-territory' };
const lineage = '9360a4cb-99ec-4f10-aafb-74e1b1b2f4ad';
const sgf = '(;FF[4]SZ[5]KM[6.5]XX[retain];B[aa]C[opening];W[bb])';
const controller = new RecordController({ sgf });
const data = (html, id) => JSON.parse(html.match(new RegExp('id="' + id + '">([^<]*)<'))[1]);
const cli = (args, expectedExit = 0) => {
  const result = spawnSync(
    process.execPath,
    ['node_modules/@0disoft/banora-cli/dist/main.js', ...args],
    {
      encoding: 'utf8',
      timeout: 30_000,
      windowsHide: true,
    },
  );
  assert.equal(result.status, expectedExit);
  assert.equal(result.stderr, '');
  return JSON.parse(result.stdout);
};

try {
  if (previous) {
    await mkdir(dir);
    const study = await createStudyProject(controller, {
      title: 'Original source',
      positions: [{ target: { gameIndex: 0, path: [0] }, caption: 'Opening diagram' }],
      puzzles: [
        JSON.stringify({
          schemaVersion: 'banora.puzzle/v1',
          id: 'pass',
          title: 'Pass puzzle',
          prompt: 'Pass.',
          sgf: '(;SZ[5])',
          tree: { id: 'root', children: [{ id: 'answer', move: null, result: 'correct' }] },
        }),
      ],
    });
    const source = '\ufeff' + serializeStudyProject(study);
    const chapter = await course.createCourseChapter(source, {
      id: 'opening',
      positions: [0],
      puzzles: ['pass'],
    });
    const teacher = course.serializeCourseBundle({
      schemaVersion: 'banora.course/v1',
      title: 'Original lesson',
      lineage,
      chapters: [chapter],
    });
    await write('course.json', teacher);
    await write('original-study.json', source);
    await write('checkpoint.json', JSON.stringify(controller.createCheckpoint()));
    const review = new AnalysisReview(controller, settings);
    await review.run(
      {
        id: 'portable-fixture',
        analyze: async (request) => ({
          requestId: request.id,
          contextKey: request.context.key,
          root: { winProbabilityBlack: 0.4, scoreLeadBlack: 0.5, visits: 16 },
          candidates: [],
        }),
      },
      {
        engine: 'KataGo',
        executableSha256: 'a'.repeat(64),
        modelSha256: 'b'.repeat(64),
        configSha256: 'c'.repeat(64),
      },
    );
    await write('review.json', await review.save());
    await write('review-progress.json', await review.saveProgress());
    const html = await exportCourseLesson(teacher);
    const learning = data(html, 'lesson-learning');
    await write('lesson.json', JSON.stringify(data(html, 'lesson-data')));
    await write('learning.json', JSON.stringify(learning));
    const progress = {
      schemaVersion: 'banora.lesson-progress/v1',
      course: learning.lineage,
      items: [
        {
          chapter: 'opening',
          puzzle: 'pass',
          fingerprint: learning.fingerprints[0][0],
          replicas: [{ id: 'a'.repeat(32), correct: 1, incorrect: 2, hints: 0 }],
        },
      ],
    };
    await write('progress-v1.json', JSON.stringify(progress));
    await write(
      'progress-v2.json',
      JSON.stringify({ ...progress, schemaVersion: 'banora.lesson-progress/v2' }),
    );
  }

  const teacher = await read('course.json');
  const original = await read('original-study.json');
  const opened = await course.openCourseBundle(teacher);
  assert.equal(opened.chapters[0].source, original);
  const checked = await course.checkCourse(teacher);
  assert(checked.ok);
  const html = await exportCourseLesson(checked.lesson);
  assert.equal(JSON.stringify(data(html, 'lesson-data')), await read('lesson.json'));
  assert.equal(JSON.stringify(data(html, 'lesson-learning')), await read('learning.json'));
  assert.equal((await exportCoursePreview(checked.lesson)).replace(' data-preview', ''), html);
  const damaged = teacher.replace('Opening diagram', 'Altered diagram');
  assert.deepEqual((await course.checkCourse(damaged)).issue, {
    code: 'source-changed',
    chapter: 'opening',
  });
  const checkpoint = JSON.parse(await read('checkpoint.json'));
  assert(controller.loadCheckpoint(checkpoint, { discardChanges: true }).ok);
  assert.deepEqual(controller.createCheckpoint(), checkpoint);
  const savedReview = await read('review.json');
  const review = await AnalysisReview.open(controller, settings, savedReview);
  assert.equal(await review.save(), savedReview);
  const progress = await AnalysisReview.openProgress(
    controller,
    settings,
    await read('review-progress.json'),
  );
  assert.equal(progress.readyCount, JSON.parse(savedReview).rows.length);

  assert.equal(
    cli(['course-check', '--input', dir + 'course.json']).version,
    checked.lesson.version,
  );
  const chapterOutput = dir + (previous ? 'old-chapter.json' : 'new-chapter.json');
  assert(
    cli([
      'course-chapter',
      '--input',
      dir + 'course.json',
      '--chapter',
      'opening',
      '--output',
      chapterOutput,
    ]).ok,
  );
  assert.equal(await readFile(chapterOutput, 'utf8'), original);
  assert(cli(['--help']).commands.some(({ name }) => name === 'review-batch'));
  if (!previous) {
    const learners = [
      {
        id: 'Student A',
        submissions: [await read('progress-v1.json'), await read('progress-v2.json')],
      },
    ];
    const report = await course.reportCourseProgress(checked.lesson, learners);
    assert.equal(report.schemaVersion, 'banora.course-results/v1');
    assert.deepEqual(report.learners[0].submissions, ['accepted', 'accepted']);
    assert.deepEqual(report.learners[0].results, [
      { status: 'matched', correct: 1, incorrect: 2, hints: 0 },
    ]);
    await write(
      'submissions.json',
      JSON.stringify({
        schemaVersion: 'banora.course-submissions/v1',
        course: 'course.json',
        learners: [{ id: 'Student A', files: ['progress-v1.json', 'progress-v2.json'] }],
      }),
    );
    assert.deepEqual(
      cli(['course-results', '--manifest', dir + 'submissions.json']).report,
      report,
    );
    assert(
      cli([
        'course-results',
        '--manifest',
        dir + 'submissions.json',
        '--output',
        dir + 'report.json',
      ]).ok,
    );
    assert.deepEqual(JSON.parse(await read('report.json')), report);
    assert(
      !cli(
        [
          'course-results',
          '--manifest',
          dir + 'submissions.json',
          '--output',
          dir + 'progress-v1.json',
          '--force',
        ],
        4,
      ).ok,
    );
    assert.equal(await read('progress-v1.json'), learners[0].submissions[0]);
    await write(
      'partial.json',
      JSON.stringify({
        schemaVersion: 'banora.course-submissions/v1',
        course: 'course.json',
        learners: [{ id: 'Student A', files: ['progress-v1.json', 'absent.json'] }],
      }),
    );
    const partial = cli(['course-results', '--manifest', dir + 'partial.json'], 3);
    assert.deepEqual(partial.report.learners[0].submissions, ['accepted', 'invalid']);
  }
} finally {
  controller.dispose();
}
