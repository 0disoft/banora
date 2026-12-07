import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { COURSE_LIMITS, createCourseChapter, serializeCourseBundle } from '@0disoft/banora/course';
import type { CourseChapter } from '@0disoft/banora/course';
import { readScenarioResult } from './scenario-result.js';
import { writeStudyPerformanceFixture } from './study-performance-fixture.js';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');

export async function browserCoursePerformance(
  output: string,
  run: (input: string) => Promise<string>,
) {
  const study = resolve(output, 'course-performance-source.json');
  await writeStudyPerformanceFixture(study);
  const source = await readFile(study, 'utf8');
  const first = await createCourseChapter(source, { id: 'large', positions: [0], puzzles: [] });
  const shortSgf = '(;SZ[5];B[aa])';
  const second = await createCourseChapter(
    JSON.stringify({
      schemaVersion: 'banora.study-project/v1',
      title: 'Short chapter',
      checkpoint: {
        schemaVersion: 'banora.checkpoint/v1',
        sgf: shortSgf,
        baselineSgf: shortSgf,
        rules: { suicide: 'forbid', ko: 'simple', passStones: false },
        selection: { gameIndex: 0, path: [0] },
      },
      positions: [{ target: { gameIndex: 0, path: [0] } }],
      puzzles: [],
    }),
    { id: 'short', positions: [0], puzzles: [] },
  );
  const pack = (chapters: readonly CourseChapter[]) =>
    serializeCourseBundle({
      schemaVersion: 'banora.course/v1',
      title: 'Course benchmark',
      chapters,
    });
  const project = JSON.parse(source);
  delete project.review;
  project.checkpoint.sgf = project.checkpoint.sgf.replaceAll('"', 'x');
  let large = await createCourseChapter(JSON.stringify(project), {
    id: 'more',
    positions: [0],
    puzzles: [],
  });
  const padding = COURSE_LIMITS.bytes - Buffer.byteLength(pack([first, large])) - 1024;
  large = await createCourseChapter(large.source + ' '.repeat(padding), large);
  const fixtures = [];
  for (const [name, chapters] of [
    ['source-32mib', [first, second]],
    ['course-near-64mib', [first, large]],
  ] as const) {
    const bundle = pack(chapters);
    const path = resolve(output, name + '.banora-course.json');
    await writeFile(path, bundle);
    fixtures.push({ name, path, bytes: Buffer.byteLength(bundle), sha256: hash(bundle) });
  }
  type Sample = {
    elapsedMs: number;
    longestTaskMs: number;
    totalLongTaskMs: number;
    sha256: string;
  };
  type Series = Record<string, Record<'baseline' | 'candidate', Sample[]>>;
  const samples = 5;
  const response = await run(JSON.stringify({ fixtures, samples }));
  const result = readScenarioResult(response) as { browser: string; results: Series } | undefined;
  if (!result?.browser || !result.results)
    throw Error('Course benchmark did not complete:\n' + response);
  const summarize = (warm: Sample[]) =>
    Object.fromEntries(
      (['elapsedMs', 'longestTaskMs', 'totalLongTaskMs'] as const).map((metric) => {
        const series = warm.map((sample) => sample[metric]).sort((a, b) => a - b);
        if (series.some((value) => !Number.isFinite(value) || value < 0))
          throw Error('Invalid timing');
        return [metric, { median: series[2]!, p95: series[4]! }];
      }),
    );
  const comparisons = fixtures.map(({ name }) => {
    const { baseline, candidate } = result.results[name]!;
    if (
      baseline?.length !== samples + 1 ||
      candidate?.length !== samples + 1 ||
      baseline.some(({ sha256 }, index) => sha256 !== candidate[index]!.sha256)
    )
      throw Error(name + ' has missing samples or changed HTML bytes');
    const before = summarize(baseline.slice(1));
    const after = summarize(candidate.slice(1));
    return {
      name,
      before,
      after,
      cold: { baseline: baseline[0], candidate: candidate[0] },
      targets: {
        elapsed: after.elapsedMs!.median <= before.elapsedMs!.median * 0.8,
        responsiveness: after.longestTaskMs!.p95 <= before.longestTaskMs!.p95,
      },
    };
  });
  const report = { ...result, fixtures, samples, comparisons };
  await writeFile(
    resolve(output, 'course-performance-samples.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(JSON.stringify({ browser: result.browser, fixtures, comparisons }, null, 2));
  if (comparisons.some(({ targets }) => !targets.elapsed || !targets.responsiveness))
    throw Error('Course benchmark targets were missed. See the paired browser samples.');
}
