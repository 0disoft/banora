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
  workflow = false,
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
      ...(workflow && { lineage: '4060a4cb-99ec-4f10-aafb-74e1b1b2f5cc' }),
    });
  const project = JSON.parse(source);
  delete project.review;
  project.checkpoint.sgf = project.checkpoint.sgf.replaceAll('"', 'x');
  let large = await createCourseChapter(JSON.stringify(project), {
    id: 'more',
    positions: [0],
    puzzles: [],
  });
  const target = workflow ? COURSE_LIMITS.fileBytes : COURSE_LIMITS.bytes - 1024;
  const padding = target - Buffer.byteLength(pack([first, large]));
  large = await createCourseChapter(large.source + ' '.repeat(padding), large);
  const fixtures = [];
  for (const [name, chapters] of [
    ['source-32mib', [first, second]],
    [workflow ? 'course-exact-64mib' : 'course-near-64mib', [first, large]],
  ] as const) {
    const bundle = pack(chapters);
    const path = resolve(output, (workflow ? 'workflow-' : '') + name + '.banora-course.json');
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
  const samples = workflow ? Number(process.env.BANORA_COURSE_SAMPLES ?? 20) : 5;
  if (!Number.isSafeInteger(samples) || samples < 1 || samples > 60)
    throw Error('Set BANORA_COURSE_SAMPLES to an integer from 1 to 60.');
  const response = await run(JSON.stringify({ fixtures, samples }));
  if (workflow) {
    const result = readScenarioResult(response) as
      | { browser: string; results: { name: string; runs: unknown }[] }
      | undefined;
    if (!result?.browser || result.results?.length !== fixtures.length)
      throw Error('Course workflow benchmark did not complete:\n' + response);
    const report = { ...result, fixtures, samples };
    const path = resolve(output, 'course-workflow-samples.json');
    await writeFile(path, JSON.stringify(report, null, 2) + '\n');
    const results = result.results.map(({ runs: _runs, ...comparison }) => comparison);
    console.log(JSON.stringify({ ...report, results, path }, null, 2));
    return;
  }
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
