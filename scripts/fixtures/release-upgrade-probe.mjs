import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { RecordController } from '@0disoft/banora';
import { AnalysisReview } from '@0disoft/banora/analysis';
import * as course from '@0disoft/banora/course';
import { exportCourseLesson, exportCoursePreview } from '@0disoft/banora/course-lesson';
import { createStudyProject, serializeStudyProject } from '@0disoft/banora/study-project';

const previous = process.argv[2] === 'previous';
const rollback = process.argv[2] === 'rollback';
const dir = 'saved/';
const write = (name, text) => writeFile(dir + name, text, { flag: 'wx' });
const read = (name) => readFile(dir + name, 'utf8');
const settings = { profile: 'japanese-territory' };
const lineage = '9360a4cb-99ec-4f10-aafb-74e1b1b2f4ad';
const assignment = '1f2720a1-38a7-4231-928c-10751f638ea3';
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
    if (course.migrateCourseBundle) {
      const compiler = new course.CourseLessonCompiler();
      const draft = {
        ...(await compiler.open(teacher)),
        courseId: lineage,
        assignmentId: assignment,
      };
      const prepared = await compiler.prepare(draft);
      const base = await compiler.savePackage(draft);
      await write('baseline.banora-course', new Uint8Array(await base.arrayBuffer()));
      if (course.createCourseDelta) {
        const target = await compiler.savePackage({ ...draft, title: 'Previous edition update' });
        const delta = await course.createCourseDelta(base, target);
        await write('previous-target.banora-course', new Uint8Array(await target.arrayBuffer()));
        await write('previous-update.banora-delta', new Uint8Array(await delta.arrayBuffer()));
      }
      await write(
        'baseline-learning.json',
        JSON.stringify(data(await exportCourseLesson(prepared), 'lesson-learning')),
      );
      await write(
        'baseline-progress.json',
        course.serializeCourseProgress(
          course.courseProgressFile(prepared.publication, progress.items),
        ),
      );
    }
  }

  if (!previous) {
    const delta = await readFile(dir + 'previous-update.banora-delta').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (delta) {
      const base = await readFile(dir + 'baseline.banora-course');
      const restored = await course.applyCourseDelta(new Blob([base]), new Blob([delta]));
      assert.deepEqual(
        Buffer.from(await restored.arrayBuffer()),
        await readFile(dir + 'previous-target.banora-course'),
      );
    }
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
  const chapterOutput = dir + process.argv[2] + '-chapter.json';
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
  if (!previous && !rollback) {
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
    if (course.summarizeCourseClass)
      assert.deepEqual(
        cli(['course-results', '--manifest', dir + 'submissions.json', '--class-summary']).report,
        course.summarizeCourseClass(report),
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
    if (course.migrateCourseBundle) {
      const packageFile = 'portable.banora-course';
      const args = (command, input, output, ...flags) => [
        command,
        '--input',
        dir + input,
        '--output',
        dir + output,
        ...flags,
      ];
      assert(cli(args('course-migrate', 'course.json', packageFile)).ok);
      const binary = new Blob([await readFile(dir + packageFile)]);
      const portable = await course.openCourseBundle(binary);
      assert.equal(portable.manifest.courseId, lineage);
      assert.equal(
        new TextDecoder('utf-8', { ignoreBOM: true }).decode(
          await portable.sources.values().next().value.arrayBuffer(),
        ),
        original,
      );
      assert(
        cli(args('course-chapter', packageFile, 'portable-source.json', '--chapter', 'opening')).ok,
      );
      assert.equal(await read('portable-source.json'), original);
      assert(
        cli(args('course-export', packageFile, 'portable-lesson.html', '--assignment', assignment))
          .ok,
      );
      const learning = data(await read('portable-lesson.html'), 'lesson-learning');
      assert.equal(learning.publication.assignmentId, assignment);
      const items = JSON.parse(await read('progress-v1.json')).items;
      await write(
        'progress-v3.json',
        course.serializeCourseProgress(course.courseProgressFile(learning.publication, items)),
      );
      await write(
        'assignment-submissions.json',
        JSON.stringify({
          schemaVersion: 'banora.course-submissions/v2',
          course: packageFile,
          assignmentId: assignment,
          learners: [
            {
              id: 'Student A',
              files: ['progress-v1.json', 'progress-v2.json', 'progress-v3.json'],
            },
          ],
        }),
      );
      const assignmentReport = cli([
        'course-results',
        '--manifest',
        dir + 'assignment-submissions.json',
      ]).report;
      assert.deepEqual(assignmentReport.learners[0].submissions, [
        'historical',
        'historical',
        'accepted',
      ]);
      assert.equal(assignmentReport.learners[0].results[0].correct, 1);
      assert(cli(args('course-downgrade', packageFile, 'rollback-course.json')).ok);
      assert.equal(await read('course.json'), teacher);
      const baselineBytes = await readFile(dir + 'baseline.banora-course').catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (baselineBytes && course.coursePublicationRecord) {
        const baseline = new Blob([baselineBytes]);
        assert.equal(
          JSON.stringify(data(await exportCourseLesson(baseline), 'lesson-learning')),
          await read('baseline-learning.json'),
        );
        const baselineReport = await course.reportCourseProgress(baseline, [
          { id: 'Student A', submissions: [await read('baseline-progress.json')] },
        ]);
        assert.deepEqual(baselineReport.learners[0].submissions, ['accepted']);
        assert(cli(args('course-publication', 'baseline.banora-course', 'history.json')).ok);
        const compiler = new course.CourseLessonCompiler();
        const draft = await compiler.open(baseline);
        const revised = await compiler.createChapter(
          new Blob([original.replace('Opening diagram', 'Revised caption')]),
          draft.chapters[0],
        );
        const changed = await compiler.savePackage({ ...draft, chapters: [revised] });
        await write('revised.banora-course', new Uint8Array(await changed.arrayBuffer()));
        const impact = cli([
          'course-impact',
          '--previous',
          dir + 'baseline.banora-course',
          '--input',
          dir + 'revised.banora-course',
          '--history',
          dir + 'history.json',
        ]).impact;
        assert.deepEqual(impact.chapters[0].items[0].changes, ['caption']);
        assert.deepEqual(impact.publications[0].publication, baselineReport.course.publication);
        if (course.createCourseDelta) {
          const delta = ['course-diff', '--base', dir + 'baseline.banora-course'];
          assert(
            cli([
              ...delta,
              '--input',
              dir + 'revised.banora-course',
              '--output',
              dir + 'update.banora-delta',
            ]).ok,
          );
          const apply = ['course-apply', '--input', dir + 'update.banora-delta', '--base'];
          assert(
            cli([
              ...apply,
              dir + 'baseline.banora-course',
              '--output',
              dir + 'applied.banora-course',
            ]).ok,
          );
          assert.deepEqual(
            await readFile(dir + 'applied.banora-course'),
            await readFile(dir + 'revised.banora-course'),
          );
          cli(
            [...apply, dir + 'revised.banora-course', '--output', dir + 'wrong-base.banora-course'],
            2,
          );
          await assert.rejects(readFile(dir + 'wrong-base.banora-course'), { code: 'ENOENT' });
          const tampered = await readFile(dir + 'update.banora-delta');
          tampered[tampered.length - 1] ^= 1;
          await write('tampered.banora-delta', tampered);
          cli(
            [
              'course-apply',
              '--base',
              dir + 'baseline.banora-course',
              '--input',
              dir + 'tampered.banora-delta',
              '--output',
              dir + 'tampered.banora-course',
            ],
            2,
          );
          await assert.rejects(readFile(dir + 'tampered.banora-course'), { code: 'ENOENT' });
          cli(
            [
              ...apply,
              dir + 'baseline.banora-course',
              '--output',
              dir + 'baseline.banora-course',
              '--force',
            ],
            4,
          );
          assert.deepEqual(await readFile(dir + 'baseline.banora-course'), baselineBytes);
          const edition = data(await exportCourseLesson(changed), 'lesson-learning');
          const originalItems = JSON.parse(await read('baseline-progress.json')).items;
          await write(
            'revised-progress.json',
            course.serializeCourseProgress(
              course.courseProgressFile(edition.publication, originalItems),
            ),
          );
          await write(
            'multi-submissions.json',
            JSON.stringify({
              schemaVersion: 'banora.assignment-submissions/v1',
              assignments: [
                { course: 'baseline.banora-course' },
                { course: 'applied.banora-course' },
              ],
              learners: [
                { id: 'Student A', files: ['baseline-progress.json', 'revised-progress.json'] },
              ],
            }),
          );
          const multi = cli([
            'assignment-results',
            '--manifest',
            dir + 'multi-submissions.json',
          ]).report;
          if (course.summarizeCourseClass)
            assert.deepEqual(
              cli([
                'assignment-results',
                '--manifest',
                dir + 'multi-submissions.json',
                '--class-summary',
              ]).report,
              course.summarizeCourseClass(multi),
            );
          assert.deepEqual(multi.learners[0].submissions, [
            { status: 'accepted', assignment: 0 },
            { status: 'accepted', assignment: 1 },
          ]);
          assert.deepEqual(
            multi.learners[0].results.map(([cell]) => cell.correct),
            [1, 1],
          );
        }
      }
    }
  }
  if (rollback) {
    const restored = await read('rollback-course.json');
    assert.equal((await course.openCourseBundle(restored)).chapters[0].source, original);
    assert.equal(
      JSON.stringify(data(await exportCourseLesson(restored), 'lesson-data')),
      await read('lesson.json'),
    );
    assert(cli(['course-check', '--input', dir + 'rollback-course.json']).ok);
    const revised = await readFile(dir + 'revised.banora-course').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (revised) {
      assert((await course.checkCourse(new Blob([revised]))).ok);
      assert(cli(['course-check', '--input', dir + 'revised.banora-course']).ok);
    }
    const applied = await readFile(dir + 'applied.banora-course').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (applied) {
      assert.deepEqual(applied, revised);
      assert(cli(['course-check', '--input', dir + 'applied.banora-course']).ok);
      const lesson = await exportCourseLesson(new Blob([applied]));
      assert.equal(
        data(lesson, 'lesson-learning').publication.editionId,
        data(await exportCourseLesson(new Blob([revised])), 'lesson-learning').publication
          .editionId,
      );
    }
  }
} finally {
  controller.dispose();
}
