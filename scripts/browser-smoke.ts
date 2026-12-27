import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';
import { requireScenarioResult, scenarioExpression } from './scenario-result.js';
import { releaseInput } from './release-artifacts.js';
import type { ReleaseManifest } from './release-artifacts.js';
import { serveLocalStudio } from '../examples/katago-cli/studio.js';
import { startKataGoProcess } from '../packages/cli/src/katago-host/process.js';
import { syntheticReview } from './performance.js';
import { browserMemory } from './browser-memory.js';
import { browserZoom } from './browser-zoom.js';
import { parseBrowserOptions } from './browser-options.js';
import { browserCoursePerformance } from './course-performance.js';
import { RecordController, PuzzleSession } from '@0disoft/banora';

const root = process.cwd();
const { browser, engine, scope } = parseBrowserOptions(process.argv.slice(2));
const release = await releaseInput();
const releaseVersion = release
  ? ((await Bun.file(resolve(release, 'manifest.json')).json()) as ReleaseManifest).packages[0]!
      .version
  : undefined;
const supports = (version: string) =>
  !releaseVersion || Bun.semver.satisfies(releaseVersion, version);
const baselinePath =
  scope === '--study-performance-only'
    ? process.env.BANORA_STUDY_BASELINE
    : scope === '--course-performance-only' || scope === '--course-workflow-only'
      ? process.env.BANORA_COURSE_BASELINE
      : undefined;
const baselineDirectory = baselinePath ? resolve(baselinePath) : undefined;
const studyBaseline = scope === '--study-performance-only' ? baselineDirectory : undefined;
const output = resolve(root, 'output/playwright');
await mkdir(output, { recursive: true });
const session = `banora-smoke-${process.pid}`;
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(request) {
    if (!['GET', 'HEAD'].includes(request.method))
      return new Response('Method not allowed', { status: 405 });
    const pathname = decodeURIComponent(new URL(request.url).pathname);
    const stress = /^\/performance\/(300|5000)\.sgf$/.exec(pathname);
    if (stress && (scope === '--performance-only' || scope === '--memory-only')) {
      const moves = Number(stress[1]);
      return new Response(
        syntheticReview(moves).replace(
          'XG[Authored benchmark]',
          `XG[Authored benchmark]GN[Browser review ${moves}]`,
        ),
        { headers: { 'Content-Type': 'application/x-go-sgf' } },
      );
    }
    const sdk = pathname.startsWith('/sdk/');
    const baseline = baselineDirectory && pathname.startsWith('/baseline/');
    const directory = baseline
      ? baselineDirectory
      : release
        ? resolve(release, sdk ? 'browser-sdk' : 'examples')
        : resolve(root, sdk ? 'packages/sdk/dist' : 'dist/examples');
    const relative = pathname.slice(baseline ? '/baseline/'.length : sdk ? 5 : 1);
    const path = resolve(directory, relative + (pathname.endsWith('/') ? 'index.html' : ''));
    if (!path.startsWith(directory + sep)) return new Response('Not found', { status: 404 });
    const file = Bun.file(path);
    if (!(await file.exists())) return new Response('Not found', { status: 404 });
    return new Response(file, { headers: { 'Cache-Control': 'no-store' } });
  },
});
async function cli(...args: string[]): Promise<string> {
  const child = Bun.spawn([process.execPath, 'run', 'playwright-cli', `-s=${session}`, ...args], {
    cwd: root,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0 || stdout.includes('### Error'))
    throw new Error(`Browser command failed:\n${stdout}\n${stderr}`);
  return stdout;
}
async function runScenario(
  file: string,
  options?: Parameters<typeof scenarioExpression>[1],
): Promise<string> {
  // File transport avoids Windows' command-line limit, including CRLF expansion.
  const script = resolve(output, `${session}-scenario.js`);
  await writeFile(
    script,
    scenarioExpression(
      await readFile(resolve(root, `scripts/${file}-scenario.js`), 'utf8'),
      options,
    ),
  );
  return cli('run-code', '--filename', script);
}
async function scenario(
  file: string,
  expected: string,
  options?: Parameters<typeof scenarioExpression>[1],
): Promise<void> {
  requireScenarioResult(await runScenario(file, options), expected);
}
async function browserPerformance(): Promise<void> {
  if (release) throw Error('Browser performance measures the current built checkout only.');
  const sourceHashes = async () => {
    const hashes: Record<string, string> = {};
    for (const name of ['packages/sdk/src/controller.ts', 'examples/studio/main.ts'])
      hashes[name] = createHash('sha256')
        .update(await readFile(resolve(root, name)))
        .digest('hex');
    return hashes;
  };
  const hashes = await sourceHashes();
  await scenario('browser-performance', 'banora-browser-performance-complete');
  if (JSON.stringify(hashes) !== JSON.stringify(await sourceHashes()))
    throw Error('Browser benchmark source changed during measurement. Rebuild and rerun.');
  const measured = JSON.parse(
    await readFile(resolve(output, 'browser-performance-samples.json'), 'utf8'),
  );
  if (measured.workloads?.length !== 4 || measured.samples !== 5 || measured.warmups !== 1)
    throw Error('Incomplete browser performance report.');
  const dimensions = new Set<string>();
  for (const workload of measured.workloads) {
    const key = `${workload.moves}/${workload.cpuRate}`;
    if (
      ![300, 5000].includes(workload.moves) ||
      ![1, 4].includes(workload.cpuRate) ||
      dimensions.has(key) ||
      workload.samples?.length !== 5
    )
      throw Error('Invalid browser performance workload.');
    dimensions.add(key);
    for (const sample of workload.samples)
      for (const value of Object.values(sample))
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
          throw Error('Invalid browser performance sample.');
  }
  const git = (args: string[]) => {
    const result = spawnSync('git', args, { encoding: 'utf8', timeout: 5000 });
    if (result.status !== 0) throw Error('Cannot identify browser benchmark source.');
    return result.stdout.trim();
  };
  const report = {
    schemaVersion: 'banora.browser-performance/v1',
    source: { commit: git(['rev-parse', 'HEAD']), dirty: !!git(['status', '--porcelain']), hashes },
    runtime: { platform: process.platform, arch: process.arch },
    method: {
      timing:
        'Native file change to rendered record heading plus two animation frames; navigation DOM click through two animation frames. Driver polling excluded.',
      memory:
        'Chromium JSHeapUsedSize snapshots before import, after import and after navigation; DOM counter after navigation. Not peak memory or retained memory after disposal.',
      limits:
        'Fresh contexts, one warmup and five samples per workload/profile. CPU rate 4 is emulation, not a physical low-spec device. Frame availability is not physical display latency. No timing pass/fail threshold.',
      autosave: false,
    },
    ...measured,
  };
  await writeFile(
    resolve(output, 'browser-performance.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(
    'Browser performance measured: 4 workload/profile pairs, 20 samples; report in output/playwright/browser-performance.json.',
  );
}
async function treeNavigation(): Promise<void> {
  await scenario('viewer-games', 'banora-viewer-games-complete');
  await scenario('viewer-tree', 'banora-viewer-tree-complete');
  await scenario('tree-navigation', 'banora-tree-navigation-complete');
  const saved = await readFile(resolve(output, 'tree-reused.sgf'), 'utf8');
  for (const value of [
    'XG[tree reuse]',
    'C[tail original]',
    'MN[700]',
    'GN[Second]',
    'C[second comment]',
  ])
    if (!saved.includes(value)) throw Error('Tree navigation/export lost authored record content.');
}
async function dropSmoke(): Promise<void> {
  await scenario('drop', 'banora-drop-complete');
  if (supports('>=0.3.0') && engine === 'chromium') {
    await scenario('background-import', 'banora-background-import-complete');
    const exported = await readFile(resolve(output, 'background-import.sgf'), 'utf8');
    for (const value of ['CA[UTF-8]', 'GN[Café]', 'XX[keep\\]wire]', 'C[fork 1]', 'C[fork 2]'])
      if (!exported.includes(value)) throw Error(`Background SGF export lost ${value}`);
  }
  const saved = await readFile(resolve(output, 'drop-preserved.sgf'), 'utf8');
  for (const value of [
    'CA[UTF-8]',
    'HA[2]',
    'KM[6.5]',
    'XX[drop-preserve]',
    'Unsaved drop note',
    'Black & 日本',
    'LB[ee:A]',
  ]) {
    if (!saved.includes(value)) throw new Error(`Dropped SGF export lost ${value}`);
  }
}
async function scoringSmoke(): Promise<void> {
  await scenario('scoring', 'banora-scoring-complete');
  const before = await readFile(resolve(output, 'scoring-before.sgf'), 'utf8');
  const after = await readFile(resolve(output, 'scoring-after.sgf'), 'utf8');
  if (before !== after || !after.includes('XX[score-preserve]'))
    throw new Error('Scoring changed the exported source record');
  await scenario('scoring-result', 'banora-scoring-result-complete');
  const resultBefore = await readFile(resolve(output, 'scoring-result-before.sgf'), 'utf8');
  const resultAfter = await readFile(resolve(output, 'scoring-result-after.sgf'), 'utf8');
  if (
    !resultAfter.includes('RE[W+3.5]') ||
    resultAfter.replace('RE[W+3.5]', 'RE[W+R]') !== resultBefore
  )
    throw Error('Confirmed scoring must change only the selected game RE');
}
async function puzzleSmoke(): Promise<void> {
  await scenario('puzzle', 'banora-puzzle-complete');
  await scenario('puzzle-locale', 'banora-puzzle-locale-complete');
  if (engine === 'chromium') await scenario('puzzle-disposal', 'banora-puzzle-disposal-complete');
  const diagram = await readFile(resolve(output, 'puzzle.svg'), 'utf8');
  if (
    !diagram.includes('xmlns="http://www.w3.org/2000/svg"') ||
    diagram.includes('data-cursor') ||
    (diagram.match(/data-stone=/g) ?? []).length !== 6
  )
    throw new Error('Puzzle diagram lost final stones or retained interactive cursor');
}
async function analysisSmoke(): Promise<void> {
  await scenario('analysis', 'banora-analysis-complete', {
    input: supports('>=3.10.0') ? 'preview' : undefined,
  });
  await scenario('analysis-locale', 'banora-analysis-locale-complete');
  if (engine === 'chromium')
    await scenario('analysis-disposal', 'banora-analysis-disposal-complete');
  if (engine === 'chromium') await scenario('katago-disposal', 'banora-katago-disposal-complete');
  const before = await readFile(resolve(output, 'analysis-before.sgf'), 'utf8'),
    after = await readFile(resolve(output, 'analysis-after.sgf'), 'utf8');
  if (before !== after || !after.includes('XX[analysis-preserve]'))
    throw Error('Analysis preview changed the exported source SGF');
  const diagram = await readFile(resolve(output, 'analysis.svg'), 'utf8');
  if (
    (diagram.match(/data-stone=/g) ?? []).length !== 6 ||
    diagram.includes('data-analysis-') ||
    diagram.includes('data-cursor')
  )
    throw Error('Analysis diagram lost PV stones or retained prediction/cursor overlays');
}
async function shareSmoke(): Promise<void> {
  await scenario('share', 'banora-sharing-complete: studio react vue svelte', {
    input: supports('>=0.5.0') ? 'tab-ownership' : undefined,
  });
  for (const name of ['studio', 'react', 'vue', 'svelte']) {
    const saved = await readFile(resolve(output, `${name}-share-before-open.sgf`), 'utf8');
    if (
      !saved.includes('unsaved sharing note') ||
      !saved.includes('XX[keep]') ||
      !saved.includes('BPN[')
    )
      throw new Error(`${name} share guard export lost record content`);
  }
}
async function textureConsumers(): Promise<void> {
  await scenario('texture-consumer', 'banora-texture-consumers-complete: studio react vue svelte');
  for (const name of ['studio', 'react', 'vue', 'svelte']) {
    const png = await readFile(resolve(output, `${name}-texture.png`));
    const svg = await readFile(resolve(output, `${name}-texture.svg`), 'utf8');
    if (
      png.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      (svg.match(/<image /g) ?? []).length !== 2 ||
      !svg.includes('data-texture="black"')
    )
      throw new Error(`${name} lost texture diagram assets`);
  }
}
async function animationConsumers(): Promise<void> {
  await scenario(
    'animation-consumer',
    'banora-animation-consumers-complete: studio react vue svelte',
  );
  for (const name of ['studio', 'react', 'vue', 'svelte']) {
    const png = await readFile(resolve(output, `${name}-animation.png`));
    const svg = await readFile(resolve(output, `${name}-animation.svg`), 'utf8');
    if (
      png.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      svg.includes('data-placement-animation') ||
      svg.includes('<animate')
    )
      throw new Error(`${name} diagram retained transient motion`);
  }
}
async function controlledConsumers(): Promise<void> {
  await scenario(
    'controlled-consumer',
    'banora-controlled-consumers-complete: vanilla react vue svelte',
  );
  for (const name of ['vanilla', 'react', 'vue', 'svelte']) {
    const png = await readFile(resolve(output, `controlled-${name}.png`));
    const svg = await readFile(resolve(output, `controlled-${name}.svg`), 'utf8');
    if (
      png.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      !svg.includes('xmlns="http://www.w3.org/2000/svg"') ||
      svg.includes('data-cursor') ||
      (svg.match(/data-stone=/g) ?? []).length !== 3
    )
      throw new Error(
        `${name} controlled diagram lost accepted host stones or retained interaction`,
      );
  }
}
async function localeSmoke(): Promise<void> {
  await scenario('locale', 'banora-locale-complete', {
    input: supports('>=1.15.0') ? 'translated' : supports('>=1.14.0') ? 'features' : undefined,
  });
  await scenario('touch-labels', 'banora-touch-labels-complete');
  await scenario('board-notices', 'banora-board-notices-complete');
  const passes = await readFile(resolve(output, 'localized-pass-preserved.sgf'), 'utf8');
  for (const value of ['XX[pass-locale]', 'B[]', 'W[tt]', 'MN[9]'])
    if (!passes.includes(value)) throw Error('Localized pass export lost authored move data');
  if (passes.includes('KM[')) throw Error('Missing komi presentation inserted an authored value');
  const sgf = await readFile(resolve(output, 'localized-preserved.sgf'), 'utf8');
  if (
    !sgf.includes('Authored English <tag> note') ||
    !sgf.includes('GN[Opening study]') ||
    !sgf.includes('PB[Black]')
  )
    throw Error('Localized export changed authored content');
}
async function playbackSmoke(): Promise<void> {
  await scenario('playback', 'banora-playback-complete: studio viewer react vue svelte browser');
  const sgf = await readFile(resolve(output, 'playback-preserved.sgf'), 'utf8');
  if (
    !sgf.includes('XX[retain]') ||
    !sgf.includes('0.47 0.53 -0.5 v=1015') ||
    (sgf.match(/;[BW]\[/g) ?? []).length !== 162
  )
    throw new Error('Timed playback changed the original SGF or recorded moves');
}
async function recoverySmoke(): Promise<void> {
  await scenario('recovery', 'banora-recovery-complete', {
    input: supports('>=3.9.0')
      ? 'handoff-check'
      : supports('>=3.8.0')
        ? 'reanalysis'
        : supports('>=3.7.0')
          ? 'bulk-review'
          : supports('>=3.6.0')
            ? 'async-comparison'
            : supports('>=3.5.0')
              ? 'comparison'
              : supports('>=3.4.0')
                ? 'graph'
                : supports('>=3.3.0')
                  ? 'reviews'
                  : supports('>=3.2.0')
                    ? 'compact'
                    : supports('>=3.1.0')
                      ? 'remerge'
                      : undefined,
  });
  const backup = JSON.parse(await readFile(resolve(output, 'recovery.banora.json'), 'utf8'));
  const denied = JSON.parse(await readFile(resolve(output, 'recovery-denied.banora.json'), 'utf8'));
  const future = JSON.parse(await readFile(resolve(output, 'recovery-future.banora.json'), 'utf8'));
  if (future.schemaVersion !== 'banora.studio-draft/v2')
    throw Error('Unknown draft backup was silently migrated or lost');
  const before = await readFile(resolve(output, 'recovery-before-restore.sgf'), 'utf8');
  const after = await readFile(resolve(output, 'recovery-reopened.sgf'), 'utf8');
  if (
    !backup.checkpoint.sgf.includes('unfinished 한국어 <tag>') ||
    !backup.checkpoint.baselineSgf.includes('C[original]') ||
    !denied.checkpoint.sgf.includes('denied but editable') ||
    !before.includes('C[before restore]') ||
    !after.includes('XX[keep]') ||
    !after.includes('unfinished 한국어 <tag>')
  )
    throw Error('Recovery backup/export downloads lost authored content or baseline');
}
async function preferencesSmoke(): Promise<void> {
  await scenario('preferences', 'banora-preferences-complete');
  const before = JSON.parse(
    await readFile(resolve(output, 'preferences-before.banora.json'), 'utf8'),
  );
  const after = JSON.parse(
    await readFile(resolve(output, 'preferences-after.banora.json'), 'utf8'),
  );
  if (
    JSON.stringify(before.checkpoint) !== JSON.stringify(after.checkpoint) ||
    before.filename !== after.filename ||
    !before.checkpoint?.sgf.includes('Preference reset keeps this 한국어 note')
  )
    throw Error('Settings reset changed the actual downloaded checkpoint');
}
async function searchSmoke() {
  await scenario('search', 'banora-search-complete', {
    input: supports('>=1.17.0')
      ? 'research'
      : supports('>=1.16.0')
        ? 'indexed'
        : supports('>=1.10.0')
          ? 'positions'
          : undefined,
  });
  const sgf = await readFile(resolve(output, 'search-edited.sgf'), 'utf8');
  if (
    !sgf.includes('XX[keep]') ||
    !sgf.includes('MN[700]') ||
    (sgf.match(/C\[Edited <img> 한국어\]/g) ?? []).length !== 4
  )
    throw Error('Search batch SGF export lost content');
  if (!supports('>=0.4.0') || engine !== 'chromium') return;
  await scenario('selected-positions', 'banora-selected-positions-complete');
  const book = JSON.parse(await readFile(resolve(output, 'selected-book.json'), 'utf8'));
  const targets = book.pages.flatMap((page: { positions: { target: unknown }[] }) =>
    page.positions.map(({ target }) => target),
  );
  const first = await readFile(resolve(output, 'selected-book-page-01.svg'), 'utf8');
  const last = await readFile(resolve(output, 'selected-book-page-02.svg'), 'utf8');
  const puzzle = await readFile(resolve(output, 'selected-book-puzzle.json'), 'utf8');
  if (
    book.schemaVersion !== 'banora.diagram-book/v1' ||
    JSON.stringify(targets) !==
      JSON.stringify([
        { gameIndex: 1, path: [0] },
        { gameIndex: 0, path: [0, 0] },
        { gameIndex: 0, path: [0, 1] },
      ]) ||
    !first.includes('An &lt;authored&gt; caption') ||
    !last.includes('Page 2 / 2') ||
    book.puzzles[0] !== 'class-puzzle.puzzle.json' ||
    JSON.parse(puzzle).id !== 'class-puzzle' ||
    !puzzle.endsWith('\n')
  )
    throw Error('Downloaded diagram pages, selection manifest or puzzle lost content');
  await localStudioScenario('studio-katago', 'banora-studio-katago-complete');
}
async function localStudioScenario(name: string, expected: string): Promise<void> {
  const cwd = resolve(root, '.tmp', session, name);
  await mkdir(cwd, { recursive: true });
  const child = resolve(root, 'scripts/fixtures/studio-katago-child.js');
  const examples = resolve(release ?? root, release ? 'examples' : 'dist/examples');
  const launcher = serveLocalStudio(
    await realpath(examples),
    { binary: process.execPath, model: child, config: child, cwd },
    (options) =>
      startKataGoProcess(options, {
        spawn: (_binary, _args, spawnOptions) => spawn(process.execPath, [child], spawnOptions),
      }),
    () => ({
      engine: 'KataGo-fixture',
      executableSha256: 'a'.repeat(64),
      modelSha256: 'b'.repeat(64),
      configSha256: 'c'.repeat(64),
    }),
    0,
    supports('>=0.12.0') ? 'Integration' : undefined,
  );
  try {
    const address = new URL(launcher.url);
    if (name === 'game-review' && supports('>=1.11.0')) address.searchParams.set('testPlan', '1');
    if (name === 'game-review' && supports('>=3.10.0'))
      address.searchParams.set('previewControls', '1');
    if (name === 'game-review' && supports('>=3.9.0')) address.searchParams.set('passInputs', '1');
    if (name === 'game-review' && supports('>=2.8.0')) address.searchParams.set('forecast', '1');
    if (name === 'review-library' && supports('>=3.9.0'))
      address.searchParams.set('deleteActive', '1');
    if ((name === 'review-practice' || name === 'training-batch') && supports('>=3.17.0'))
      address.searchParams.set('resumeDaily', '1');
    if (name === 'training-batch' && supports('>=3.19.0'))
      address.searchParams.set('dailyStorage', '1');
    if (name === 'review-practice' && supports('>=3.19.0'))
      address.searchParams.set('pairedReview', '1');
    if (name === 'review-practice' && supports('>=3.18.0'))
      address.searchParams.set('studentPreview', '1');
    if (name === 'review-practice' && supports('>=3.14.0'))
      address.searchParams.set('teaching', '1');
    if (name === 'review-practice' && supports('>=3.13.0'))
      address.searchParams.set('dailyTraining', '1');
    if (name === 'review-practice' && supports('>=3.12.0'))
      address.searchParams.set('trainingTransfer', '1');
    if (name === 'review-practice' && supports('>=3.11.0'))
      address.searchParams.set('pooledTraining', '1');
    if (name === 'review-practice' && supports('>=1.12.0'))
      address.searchParams.set('personal', '1');
    if (name === 'review-practice' && supports('>=1.5.0'))
      address.searchParams.set('testDrills', '1');
    if (name === 'study-project' && supports('>=0.8.0'))
      address.searchParams.set('studyDrafts', '1');
    await scenario(name, expected, { input: address.href });
  } finally {
    await launcher.stop();
  }
}
async function reviewSmoke(): Promise<void> {
  if (supports('>=0.6.0')) await localStudioScenario('game-review', 'banora-game-review-complete');
  if (supports('>=0.9.0'))
    await localStudioScenario('review-recovery', 'banora-review-recovery-complete');
  if (supports('>=0.12.0'))
    await localStudioScenario('review-library', 'banora-review-library-complete');
  if (supports('>=0.15.0'))
    await localStudioScenario('review-practice', 'banora-review-practice-complete');
  if (supports('>=3.16.0'))
    await localStudioScenario('training-batch', 'banora-training-batch-complete');
}
async function studySmoke(): Promise<void> {
  if (supports('>=0.7.0'))
    await localStudioScenario('study-project', 'banora-study-project-complete');
}
async function courseSmoke(): Promise<void> {
  if (supports('>=0.10.0'))
    await scenario('course', 'banora-course-complete', {
      isolated: true,
      input: supports('>=2.9.0') ? 'batch' : undefined,
    });
  if (supports('>=0.19.0')) {
    await scenario('course-library', 'banora-course-library-complete', { isolated: true });
    await scenario('course-preview', 'banora-course-preview-complete', {
      isolated: true,
      input: supports('>=1.15.0') ? 'translated' : undefined,
    });
  } else if (supports('>=0.11.0'))
    await scenario('course-recovery', 'banora-course-recovery-complete', { isolated: true });
  if (supports('>=0.13.0'))
    await scenario('course-learning', 'banora-course-learning-complete', {
      isolated: true,
      input: supports('>=1.13.0') ? 'backup' : supports('>=1.8.0') ? 'daily' : undefined,
    });
  if (supports('>=1.8.0'))
    await scenario('course-embed', 'banora-course-embed-complete', { isolated: true });
  if (supports('>=0.17.0'))
    await scenario('course-retry', 'banora-course-retry-complete', { isolated: true });
  if (supports('>=0.20.0'))
    await scenario('course-results', 'banora-course-results-complete', {
      isolated: true,
      input: supports('>=1.7.0') ? 'class' : undefined,
    });
  if (supports('>=1.0.0'))
    await scenario('course-publication', 'banora-course-publication-complete', {
      isolated: true,
      input: supports('>=1.14.0') ? 'growth' : undefined,
    });
  if (supports('>=1.1.0'))
    await scenario('course-impact', 'banora-course-impact-complete', {
      isolated: true,
      input: supports('>=3.9.0') ? 'recheck' : supports('>=3.4.0') ? 'merge' : undefined,
    });
  if (supports('>=1.2.0'))
    await scenario('course-delta-assignments', 'banora-course-delta-assignments-complete', {
      input: supports('>=1.14.0')
        ? 'growth'
        : supports('>=1.7.0')
          ? 'class'
          : supports('>=1.6.0')
            ? 'incremental'
            : undefined,
      isolated: true,
    });
}
async function menuSmoke(): Promise<void> {
  await scenario('menu', 'banora-menu-complete', {
    input: supports('>=3.9.0')
      ? 'workspace-nav'
      : supports('>=0.10.0')
        ? 'course'
        : supports('>=0.7.0')
          ? 'study'
          : supports('>=0.6.0')
            ? 'review'
            : undefined,
  });
}
async function editingSmoke(): Promise<void> {
  await scenario('editing', 'banora-editing-complete');
  const editing = await readFile(resolve(output, 'editing-roundtrip.sgf'), 'utf8');
  if (
    !editing.includes('XX[preserve]') ||
    !editing.includes('AR[') ||
    !editing.includes('LN[') ||
    !editing.includes('AB[ef]')
  )
    throw new Error('Extended edits lost in SGF export');
}
async function diagramSmoke(): Promise<void> {
  await scenario('diagram', 'banora-diagrams-complete');
  await scenario('headless-diagram', 'banora-headless-diagrams-complete');
  for (const name of ['studio', 'react', 'vue', 'svelte']) {
    const bytes = await readFile(resolve(output, `${name}-diagram.png`));
    if (bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a')
      throw new Error(`${name} exported an invalid PNG signature`);
    const svg = await readFile(resolve(output, `${name}-diagram.svg`), 'utf8');
    if (!svg.includes('xmlns="http://www.w3.org/2000/svg"') || svg.includes('data-cursor'))
      throw new Error(`${name} exported invalid/interactive SVG`);
  }
}
async function fullscreenSmoke(): Promise<void> {
  await scenario('fullscreen', 'banora-fullscreen-complete');
  if (
    (await readFile(resolve(output, 'fullscreen-before.sgf'), 'utf8')) !==
    (await readFile(resolve(output, 'fullscreen-after.sgf'), 'utf8'))
  )
    throw Error('Fullscreen changed the exported SGF');
}
async function workspaceSmoke(): Promise<void> {
  // Ownership assertions intentionally leave dirty tabs and native beforeunload enabled.
  await scenario('workspace', 'banora-workspace-complete', { isolated: true });
  if (supports('>=0.5.0'))
    await scenario('studio-export-ownership', 'banora-studio-export-ownership-complete', {
      isolated: true,
    });
}
async function desktopSmoke(address: string): Promise<void> {
  // Preserve each scenario and its artifact assertions; CDP input scopes stay in full smoke.
  const checks: readonly [string, () => Promise<void>][] = [
    ['puzzle-author', puzzleAuthorSmoke],
    ['game-info', () => scenario('game-info', 'banora-game-info-complete')],
    ['workspace', workspaceSmoke],
    ['sound', () => scenario('sound', 'banora-sound-complete')],
    ['sizing', () => scenario('sizing', 'banora-sizing-complete')],
    ['fullscreen', fullscreenSmoke],
    ['accessibility', () => scenario('accessibility', 'banora-accessibility-complete')],
    ['tree', treeNavigation],
    ['support', supportSmoke],
    ['search', searchSmoke],
    ['game-review', reviewSmoke],
    ['study-project', studySmoke],
    ['course', courseSmoke],
    ['preferences', preferencesSmoke],
    ['recovery', recoverySmoke],
    ['locale', localeSmoke],
    ['playback', playbackSmoke],
    ['controlled', () => scenario('controlled', 'banora-controlled-complete')],
    ['drop', dropSmoke],
    ['rules', () => scenario('rules', 'banora-rules-complete')],
    ['frameworks', () => scenario('framework', 'banora-frameworks-complete')],
    ['editing', editingSmoke],
    ['classic', () => scenario('global', 'banora-global-complete')],
    ['presentation', () => scenario('presentation', 'banora-presentation-complete')],
    ['diagrams', diagramSmoke],
    ['scoring', scoringSmoke],
    ['puzzle', puzzleSmoke],
    ['analysis', analysisSmoke],
    ['sharing', shareSmoke],
    ['texture-consumers', textureConsumers],
    ['animation-consumers', animationConsumers],
  ];
  for (const [name, run] of checks) {
    await cli('goto', `${address}/studio/`);
    await cli(
      'run-code',
      'async (page) => { await page.locator("#language").selectOption("en"); return "english-fixture"; }',
    );
    await run();
    console.log(`Desktop ${name} passed.`);
  }
  console.log(`Desktop browser smoke passed: ${checks.length} scopes on ${engine}.`);
}
async function puzzleAuthorSmoke(): Promise<void> {
  await scenario('puzzle-author', 'banora-puzzle-author-complete');
  const definition = JSON.parse(
    await readFile(resolve(output, 'studio-authored.puzzle.json'), 'utf8'),
  );
  if (
    definition.schemaVersion !== 'banora.puzzle/v1' ||
    definition.title !== 'Correct' ||
    definition.prompt !== 'Wrong move' ||
    definition.sgf.includes('Private other game')
  )
    throw Error('Puzzle download changed authored metadata or leaked an unrelated game');
  const session = new PuzzleSession(definition);
  try {
    if (
      !session.play({ x: 0, y: 0 }).ok ||
      !session.play({ x: 2, y: 2 }).ok ||
      session.getState().status !== 'correct'
    )
      throw Error('Downloaded puzzle does not replay correctly');
    session.restart();
    session.play({ x: 0, y: 0 });
    session.play({ x: 3, y: 3 });
    if (session.getState().status !== 'incorrect')
      throw Error('Downloaded puzzle lost its incorrect ending');
  } finally {
    session.dispose();
  }
  const model = new RecordController({
    sgf: '(;FF[4]GM[1]SZ[5]GN[Correct]C[Wrong move]XX[preserve];B[aa]C[First];W[bb](;B[cc]TE[1]C[Correct])(;B[dd]BM[1]C[Incorrect]))(;SZ[5]GN[Private other game])',
  });
  try {
    model.setComment('Dirty source');
    if (
      model.prepareExport().text !==
      (await readFile(resolve(output, 'puzzle-author-source.sgf'), 'utf8'))
    )
      throw Error('Puzzle authoring changed the original SGF or other game');
  } finally {
    model.dispose();
  }
}
async function supportSmoke() {
  await scenario('support', 'banora-support-complete');
  const json = await readFile(resolve(output, 'support-diagnostics.json'), 'utf8');
  const report = JSON.parse(json);
  if (
    report.schemaVersion !== 'banora.diagnostics/v1' ||
    !report.events.some(
      (event: { failure?: { code: string } }) => event.failure?.code === 'property',
    ) ||
    json.includes('Private')
  )
    throw Error('Downloaded support diagnostics failed validation');
}
try {
  const address = `http://127.0.0.1:${server.port}`;
  if (!(scope === '--zoom-only')) {
    await cli('open', `${address}/studio/`, '--browser', browser);
    requireScenarioResult(
      await cli(
        'run-code',
        `async (page) => { if (page.context().browser().browserType().name() !== '${engine}') throw Error('Unexpected browser engine'); return 'banora-engine-${engine}'; }`,
      ),
      `banora-engine-${engine}`,
    );
    console.log(`Browser engine: ${engine} (${browser})`);
    console.log((await cli('eval', '() => navigator.userAgent')).trim());
    // Capture actual UI references before interacting; scenario uses public roles
    // and selectors, never private SDK/controller hooks.
    await cli('snapshot');
    // Pin English for existing role-based fixtures; Studio itself follows host preferences.
    await cli(
      'run-code',
      'async (page) => { await page.locator("#language").selectOption("en"); return "english-fixture"; }',
    );
  }
  if (scope === '--zoom-only') {
    if (release) throw Error('Native zoom verification uses the current built checkout only.');
    await browserZoom(root, address);
  } else if (scope === '--memory-only') {
    if (release) throw Error('Browser memory measures the current built checkout only.');
    await scenario('controlled-disposal', 'banora-controlled-disposal-complete');
    await scenario('viewer-disposal', 'banora-viewer-disposal-complete');
    await scenario('analysis-disposal', 'banora-analysis-disposal-complete');
    await scenario('katago-disposal', 'banora-katago-disposal-complete');
    await scenario('puzzle-disposal', 'banora-puzzle-disposal-complete');
    await browserMemory(root, () => scenario('browser-memory', 'banora-browser-memory-complete'));
  } else if (scope === '--viewer-disposal-only') {
    await scenario('viewer-disposal', 'banora-viewer-disposal-complete');
    console.log(
      'Disposed viewer handles release input and record graphs; borrowed owners remain live.',
    );
  } else if (scope === '--performance-only') {
    await browserPerformance();
  } else if (scope === '--study-performance-only') {
    if (!supports('>=0.7.0')) throw Error('This build does not support study projects.');
    const { browserStudyPerformance } = await import('./study-performance.js');
    await browserStudyPerformance(output, session, !!studyBaseline, (input) =>
      runScenario('study-performance', { input }),
    );
  } else if (scope === '--hover-only') {
    await scenario('hover', 'banora-hover-complete');
    await scenario('comment-paint', 'banora-comment-paint-complete');
    console.log('Focused hover/comment paint smoke passed.');
  } else if (scope === '--ink-only') {
    await scenario('ink', 'banora-ink-complete');
    console.log('Focused ink smoke passed.');
  } else if (scope === '--desktop-only') {
    await desktopSmoke(address);
  } else if (scope === '--fullscreen-only') {
    await fullscreenSmoke();
    console.log(
      'Focused fullscreen smoke passed: native entry/exit, keyboard, locale, responsive controls and unchanged SGF.',
    );
  } else if (scope === '--sizing-only') {
    await scenario('sizing', 'banora-sizing-complete');
    if (
      (await readFile(resolve(output, 'resize-before.sgf'), 'utf8')) !==
      (await readFile(resolve(output, 'resize-after.sgf'), 'utf8'))
    )
      throw Error('Resizing changed the exported SGF');
    console.log(
      'Focused sizing smoke passed: size dropdown/custom, invisible edges/corners, keyboard/cancel, exports and responsive layout.',
    );
  } else if (scope === '--sound-only') {
    await scenario('sound', 'banora-sound-complete');
    console.log(
      'Focused sound smoke passed: actual native audio, mute, replay, silent history/tabs/imports, locales and preferences.',
    );
  } else if (scope === '--workspace-only') {
    await workspaceSmoke();
    const first = await readFile(resolve(output, 'workspace-first.sgf'), 'utf8');
    const second = await readFile(resolve(output, 'workspace-second.sgf'), 'utf8');
    if (
      !first.includes('SZ[19]') ||
      !first.includes('First board note') ||
      !second.includes('SZ[13]') ||
      !second.includes('Second board note')
    )
      throw Error('Workspace export lost independent content');
    console.log(
      'Focused workspace smoke passed: default size, tabs, independent history, close/export guards, playback, locales and narrow layouts.',
    );
  } else if (scope === '--tree-only') {
    await treeNavigation();
    console.log(
      'Focused variation tree smoke passed: keyboard focus, bounded tail rows, game/record/language changes, comment Undo and export/reopen.',
    );
  } else if (scope === '--accessibility-only') {
    await scenario('accessibility', 'banora-accessibility-complete');
    console.log(
      'Focused accessibility smoke passed: localized guard names, modal keyboard/cancel, narrow layouts and three framework sharing consumers.',
    );
  } else if (scope === '--support-only') {
    await supportSmoke();
    console.log(
      'Focused support smoke passed: consent/privacy, actual operation evidence/download, clear/reload, discovery, locale/mobile/menu and no remote requests.',
    );
  } else if (scope === '--search-only') {
    await searchSmoke();
    console.log(
      'Focused search smoke passed: all games/branches, paging, long paths, preview/apply/Undo, freshness, bounds and locale/mobile/menu.',
    );
  } else if (scope === '--review-only') {
    if (!supports('>=0.6.0')) throw Error('Game review requires Studio 0.6.0 or newer.');
    await reviewSmoke();
    console.log('Focused game review smoke passed.');
  } else if (scope === '--study-only') {
    if (!supports('>=0.7.0')) throw Error('Study projects require Studio 0.7.0 or newer.');
    await studySmoke();
    console.log('Focused study project smoke passed.');
  } else if (scope === '--course-only') {
    if (!supports('>=0.10.0')) throw Error('Courses require Studio 0.10.0 or newer.');
    await courseSmoke();
    console.log('Focused offline course smoke passed.');
  } else if (scope === '--course-performance-only') {
    if (release || !baselineDirectory)
      throw Error('Set BANORA_COURSE_BASELINE to a v0.10.0 examples build.');
    await browserCoursePerformance(output, (input) => runScenario('course-performance', { input }));
  } else if (scope === '--course-workflow-only') {
    if (!baselineDirectory || release)
      throw Error(
        'Set BANORA_COURSE_BASELINE to a previous examples build and run against a local build.',
      );
    await browserCoursePerformance(
      output,
      (input) => runScenario('course-workflow', { input }),
      true,
    );
  } else if (scope === '--preferences-only') {
    await preferencesSmoke();
    console.log(
      'Focused preferences smoke passed: migration, presentation, reset, record/draft retention, tabs, versions and denied storage.',
    );
  } else if (scope === '--recovery-only') {
    await recoverySmoke();
    console.log(
      'Focused recovery smoke passed: real IndexedDB, reload, two tabs, quotas/cap, backups, guards, deletion and locale/mobile controls.',
    );
  } else if (scope === '--locale-only') {
    await localeSmoke();
    console.log('Focused UI localization smoke passed.');
  } else if (scope === '--playback-only') {
    await playbackSmoke();
    console.log(
      'Playback smoke passed: speed/pause/end, keyboard guards, import, SGF preservation and six consumer lifecycles.',
    );
  } else if (scope === '--diagram-only') {
    await diagramSmoke();
    console.log(
      'Focused diagram smoke passed: existing SVG/PNG exports and headless XML/pixel parity.',
    );
  } else if (scope === '--controlled-only') {
    if (engine === 'chromium')
      await scenario('controlled-disposal', 'banora-controlled-disposal-complete');
    await scenario('controlled', 'banora-controlled-complete');
    await controlledConsumers();
    console.log(
      'Focused controlled-board smoke passed: common surface, four native consumers, host decisions, lifecycle, diagrams and touch confirmation.',
    );
  } else if (scope === '--analysis-only') {
    await analysisSmoke();
    console.log(
      'Focused analysis smoke passed: candidate metrics/PVs/ownership, keyboard/touch, exact freshness, manual JSON, source preservation and lifecycle.',
    );
  } else if (scope === '--puzzle-author-only') {
    await puzzleAuthorSmoke();
    console.log(
      'Focused puzzle authoring smoke passed: explicit grades/replies, trial play, JSON, source preservation, locales and lifecycle.',
    );
  } else if (scope === '--puzzle-only') {
    await puzzleSmoke();
    console.log(
      'Focused puzzle smoke passed: authored answers/responses, hints, keyboard/touch, diagrams and owned/borrowed lifecycle.',
    );
  } else if (scope === '--menu-only') {
    await menuSmoke();
    console.log(
      'Focused board menu smoke passed: direct dialogs, immediate tool settings, focus/keyboard, shared Undo, retained sessions and compact touch controls (CDP zoom on Chromium).',
    );
  } else if (scope === '--game-info-only') {
    await scenario('game-info', 'banora-game-info-complete');
    const metadata = await readFile(resolve(output, 'game-info.sgf'), 'utf8');
    for (const value of [
      'XX[preserve]',
      'GN[Other]',
      'Original comment',
      'PB[Black <tag>]',
      'RE[B+R]',
    ])
      if (!metadata.includes(value)) throw Error(`Game information export lost ${value}`);
    console.log(
      'Game information smoke passed: atomic edits, legacy values, Undo/Redo, export/reopen, locales and stale ownership.',
    );
  } else if (scope === '--scoring-only') {
    await scoringSmoke();
    console.log(
      'Focused scoring smoke passed: groups, presets, touch, unchanged previews and explicit undoable RE confirmation.',
    );
  } else if (scope === '--rules-only') {
    await scenario('rules', 'banora-rules-complete');
    console.log('Focused repetition rules smoke passed.');
  } else if (scope === '--drop-only') {
    await dropSmoke();
    console.log('Focused file-drop smoke passed.');
  } else if (scope === '--animation-only') {
    await scenario('animation', 'banora-animation-sdk-complete');
    await animationConsumers();
    console.log('Focused animation smoke passed.');
  } else if (scope === '--texture-only') {
    await scenario('diagram-paint', 'banora-diagram-paint-complete');
    await scenario('texture', 'banora-textures-complete: SDK');
    await textureConsumers();
    console.log('Focused texture smoke passed.');
  } else if (scope === '--share-only') {
    await shareSmoke();
    await scenario('accessibility', 'banora-accessibility-complete');
    console.log('Focused share smoke passed.');
  } else if (scope === '--touch-only') {
    await scenario('touch', 'banora-touch-complete');
    console.log('Focused touch smoke passed.');
  } else if (scope === '--framework-only') {
    await scenario('framework', 'banora-frameworks-complete');
    console.log('Focused framework lifecycle and variation options smoke passed.');
  } else if (scope === '--comparison-only') {
    await scenario('pinned-board', 'banora-pinned-board-complete');
    await scenario('comparison-options', 'banora-comparison-options-complete');
    await scenario('comparison', 'banora-comparison-complete');
    console.log('Focused comparison smoke passed.');
  } else {
    await scenario('game-info', 'banora-game-info-complete');
    await workspaceSmoke();
    await scenario('sound', 'banora-sound-complete');
    await scenario('sizing', 'banora-sizing-complete');
    await scenario('accessibility', 'banora-accessibility-complete');
    await fullscreenSmoke();
    await treeNavigation();
    await supportSmoke();
    await searchSmoke();
    await reviewSmoke();
    await studySmoke();
    await courseSmoke();
    await preferencesSmoke();
    await recoverySmoke();
    await cli('goto', `${address}/studio/`);
    await localeSmoke();
    await menuSmoke();
    await playbackSmoke();
    await scenario('controlled', 'banora-controlled-complete');
    await controlledConsumers();
    await cli('goto', `${address}/studio/`);
    console.log(
      'Controlled-board smoke passed: external state, immutable intentions, masks/overlays, transforms, diagrams and lifecycle.',
    );
    await scenario('browser', 'banora-browser-complete');
    await dropSmoke();
    console.log(
      'File-drop smoke passed: metadata/setup, branch selection, guards, encoding failures and actual export/reopen.',
    );
    await scenario('rules', 'banora-rules-complete');
    console.log(
      'Repetition rules smoke passed: mounted legal/rejected moves, announcements, setup epochs, recorded navigation and controller disposal.',
    );
    await cli('snapshot');
    await scenario('framework', 'banora-frameworks-complete');
    console.log(
      'Framework browser smoke passed: React Strict Mode, Vue refs, Svelte updates, callbacks, owned/shared controllers and unmount/remount.',
    );
    await cli('snapshot');
    await editingSmoke();
    console.log(
      'Extended editor smoke passed: setup/turn, line/arrow, inherited CSS tokens, SGF round-trip and branch remove/reorder Undo.',
    );
    await cli('snapshot');
    await scenario('global', 'banora-global-complete');
    console.log(
      'Classic browser distribution passed: navigation, editing/Undo and external-controller remount without modules/frameworks.',
    );
    await cli('snapshot');
    await scenario('presentation', 'banora-presentation-complete');
    await scenario('hover', 'banora-hover-complete');
    await scenario('comment-paint', 'banora-comment-paint-complete');
    console.log(
      'Presentation smoke passed: eight rectangular/cropped transforms, logical mouse input, screen keyboard axes, upright labels and atomic configuration.',
    );
    await cli('snapshot');
    await scenario('diagram-paint', 'banora-diagram-paint-complete');
    await diagramSmoke();
    console.log(
      'Diagram smoke passed: Studio and three adapters export real SVG/PNG; bounded standalone styles, failure and disposal handling preserve SGF dirty state.',
    );
    await cli('snapshot');
    await scenario('ink', 'banora-ink-complete');
    console.log(
      'Ink smoke passed: logical drag/touch/keyboard, cancellation, Undo/reopen, SVG/PNG pixels and React/Vue/Svelte propagation.',
    );
    await cli('snapshot');
    await scenario('touch', 'banora-touch-complete');
    console.log(
      'Touch smoke passed: magnification, release/confirmation, logical transforms, callbacks, cancellation and keyboard.',
    );
    await cli('snapshot');
    await scenario('comparison', 'banora-comparison-complete');
    console.log(
      'Comparison smoke passed: pinned branches, highlighted differences, exports, generation/deletion handling and lifecycle.',
    );
    await scenario('pinned-board', 'banora-pinned-board-complete');
    await scenario('comparison-options', 'banora-comparison-options-complete');
    await cli('snapshot');
    await shareSmoke();
    console.log(
      'Sharing smoke passed: exact targets, position privacy, clipboard fallback, Export/Discard/Cancel, bounds and native lifecycle.',
    );
    await cli('snapshot');
    await scenario('texture', 'banora-textures-complete: SDK');
    await textureConsumers();
    console.log(
      'Texture smoke passed: normalized files, reusable SVG paints, PNG pixels, bounds, cancellation and local-only resources.',
    );
    await cli('snapshot');
    await scenario('animation', 'banora-animation-sdk-complete');
    await animationConsumers();
    console.log(
      'Animation smoke passed: adjacent placement, cancellation, reduced motion, stable redraws and final diagrams.',
    );
    await cli('snapshot');
    await scoringSmoke();
    console.log(
      'Scoring smoke passed: groups, counting presets, adjustments, touch, lifecycle and unchanged SGF.',
    );
    await cli('snapshot');
    await puzzleSmoke();
    console.log(
      'Puzzle smoke passed: authored answers/responses, hints, keyboard/touch, diagrams and owned/borrowed lifecycle.',
    );
    await analysisSmoke();
    console.log(
      'Analysis smoke passed: candidate metrics/PVs/ownership, exact freshness, manual JSON, source preservation and lifecycle.',
    );
    const exported = await readFile(resolve(output, 'browser-roundtrip.sgf'), 'utf8');
    if (!exported.includes('XG[Banora original sample]'))
      throw new Error('Unknown property lost in browser export');
    console.log(
      'Browser smoke passed: SGF editing/reopen, guards, keyboard, touch, read-only lifecycle, crop, disposal and local-only requests.',
    );
  }
} finally {
  try {
    if (!(scope === '--zoom-only')) await cli('close');
  } finally {
    await server.stop(true);
  }
}
