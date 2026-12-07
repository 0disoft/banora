import { readFile, unlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { readScenarioResult } from './scenario-result.js';
import {
  studyPerformanceFixtureSha256,
  writeStudyPerformanceFixture,
} from './study-performance-fixture.js';

export async function browserStudyPerformance(
  output: string,
  session: string,
  studyBaseline: boolean,
  runScenario: (input: string) => Promise<string>,
): Promise<void> {
  const samples = Number(process.env.BANORA_STUDY_SAMPLES ?? 5);
  if (!Number.isSafeInteger(samples) || samples < 5 || samples > 20)
    throw Error('Use 5 to 20 study performance samples.');
  const fixture = resolve(output, 'study-performance-fixture.json');
  const report = resolve(output, 'study-performance-samples.json');
  await writeStudyPerformanceFixture(fixture);
  const variants = studyBaseline ? ['baseline', 'candidate'] : ['candidate'];
  const downloads = Object.fromEntries(
    variants.map((variant) => [
      variant,
      Array.from({ length: samples + 1 }, (_, index) =>
        resolve(output, `${session}-${variant}-${index}.json`),
      ),
    ]),
  );
  type Sample = Record<'open' | 'export', Record<string, number>>;
  const data = readScenarioResult(
    await runScenario(JSON.stringify({ fixture, samples, downloads })),
  ) as { browser: string; results: Record<string, Sample[]> } | undefined;
  if (!data?.results || !data.browser) throw Error('Study performance scenario did not complete.');
  for (const paths of Object.values(downloads)) {
    for (const path of paths) {
      const bytes = await readFile(path);
      if (
        bytes.byteLength !== 10_735_967 ||
        createHash('sha256').update(bytes).digest('hex') !==
          '61fc5114f965ea7819379948dbfa4a1cccabd8081c650c0b8c6a8c7f48154137'
      )
        throw Error('Maximum study exported bytes changed.');
      await unlink(path);
    }
  }
  type PhaseSummary = Record<string, { median: number; p95: number }>;
  const summaries: Record<string, Record<'open' | 'export', PhaseSummary>> = {};
  for (const variant of variants) {
    const measured = data.results[variant];
    if (measured?.length !== samples) throw Error('Incomplete study performance report.');
    const summarize = (phase: 'open' | 'export'): PhaseSummary =>
      Object.fromEntries(
        Object.keys(measured[0]![phase]).map((metric) => {
          const values = measured.map((sample) => sample[phase][metric]!).sort((a, b) => a - b);
          if (values.some((value) => !Number.isFinite(value) || value < 0))
            throw Error('Invalid study performance sample.');
          return [
            metric,
            {
              median: values[Math.ceil(samples * 0.5) - 1]!,
              p95: values[Math.ceil(samples * 0.95) - 1]!,
            },
          ];
        }),
      );
    summaries[variant] = { open: summarize('open'), export: summarize('export') };
  }
  const baseline = summaries.baseline;
  const candidate = summaries.candidate!;
  const targets = baseline && {
    openMedian: candidate.open.elapsedMs!.median <= baseline.open.elapsedMs!.median * 0.85,
    exportMedian: candidate.export.elapsedMs!.median <= baseline.export.elapsedMs!.median,
    openLongestTaskP95: candidate.open.longestTaskMs!.p95 <= baseline.open.longestTaskMs!.p95,
    exportLongestTaskP95: candidate.export.longestTaskMs!.p95 <= baseline.export.longestTaskMs!.p95,
  };
  await writeFile(
    report,
    JSON.stringify(
      { ...data, fixtureSha256: studyPerformanceFixtureSha256, summaries, targets },
      null,
      2,
    ) + '\n',
  );
  console.log(JSON.stringify({ browser: data.browser, samples, summaries, targets }, null, 2));
  if (targets && Object.values(targets).includes(false))
    throw Error('Study performance targets were missed. See the paired browser samples.');
}
