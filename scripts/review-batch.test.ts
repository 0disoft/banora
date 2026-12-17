import { expect, test } from 'bun:test';
import { copyFile, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { AnalysisReview } from '@0disoft/banora/analysis';
import { RecordController } from '@0disoft/banora/controller';
import { getRuleProfile } from '@0disoft/banora/rules';

const main = resolve(import.meta.dirname, '../packages/cli/src/main.ts');
const fixture = resolve(import.meta.dirname, 'fixtures/review-batch-katago.cjs');
const tick = () => Bun.sleep(20);
const job = (id: string) => ({
  id,
  input: id + '.sgf',
  output: id + '.review.json',
  progress: id + '.progress.json',
  limits: { maxVisits: 4, maxPvLength: 2 },
});

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'banora-review-batch-'));
  const file = (name: string) => join(root, name);
  const manifest = (jobs: unknown[]) =>
    writeFile(
      file('manifest.json'),
      JSON.stringify({
        schemaVersion: 'banora.review-batch/v1',
        engine: {
          binary: process.execPath,
          model: 'model',
          config: 'config',
          perspective: 'black',
        },
        jobs,
      }),
    );
  const cli = (...flags: string[]) =>
    Bun.spawn(
      [process.execPath, main, 'review-batch', '--manifest', file('manifest.json'), ...flags],
      {
        cwd: tmpdir(),
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );
  const finish = async (child: ReturnType<typeof cli>) => {
    const [status, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()]);
    return { status, response: JSON.parse(stdout) };
  };
  const output = async (name: string) => JSON.parse(await readFile(file(name), 'utf8'));
  const queries = async () =>
    (await readFile(file('queries.ndjson'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  await Promise.all([
    copyFile(fixture, file('analysis')),
    writeFile(file('model'), 'test model'),
    writeFile(file('config'), 'test config'),
  ]);
  return { root, file, manifest, cli, finish, output, queries };
}

test('batch resumes a stopped branch and reuses verified archives without rerunning finished positions', async () => {
  const env = await setup();
  let child: ReturnType<typeof env.cli> | undefined;
  try {
    const sgf = '(;SZ[9]KM[7.5];B[aa](;W[bb];B[cc])(;W[bd];B[cc]))';
    await Promise.all([
      writeFile(env.file('first.sgf'), '(;SZ[9]KM[6.5];B[aa])'),
      writeFile(env.file('branch.sgf'), sgf),
      writeFile(env.file('hold-review'), ''),
      env.manifest([job('first'), { ...job('branch'), branch: { gameIndex: 0, path: [0, 1] } }]),
    ]);
    child = env.cli();
    const deadline = Date.now() + 25_000;
    let saved;
    while (Date.now() < deadline && child.exitCode === null) {
      saved = await env.output('branch.progress.json').catch(() => undefined);
      if (saved?.progress.rows.filter((row: { result?: unknown }) => row.result).length === 2)
        break;
      await tick();
    }
    if (!saved && child.exitCode !== null) {
      const stdout = await new Response(child.stdout).text();
      const stderr = await new Response(child.stderr).text();
      throw Error(`Batch exited before writing progress. ${stdout} ${stderr}`);
    }
    expect(saved?.progress.schemaVersion).toBe('banora.analysis-review-progress/v1');
    expect(await Bun.file(env.file('branch.review.json')).exists()).toBe(false);
    const published = await readFile(env.file('first.review.json'));
    child.kill('SIGKILL');
    await child.exited;
    child = undefined;
    await unlink(env.file('hold-review'));
    const before = (await env.queries()).length;

    const result = await env.finish(env.cli());
    expect(result.status).toBe(0);
    expect(result.response.jobs).toMatchObject([
      { id: 'first', ok: true, status: 'reused', reusedPositions: 2 },
      { id: 'branch', ok: true, status: 'published', reusedPositions: 2, positions: 4 },
    ]);
    expect(await readFile(env.file('first.review.json'))).toEqual(published);
    expect(
      (await env.queries())
        .slice(before)
        .filter((query) => query.id.startsWith('review-'))
        .map((query) => query.moves.length)
        .sort(),
    ).toEqual([2, 3]);
    const controller = new RecordController({ sgf });
    try {
      const review = await AnalysisReview.open(
        controller,
        { scoring: getRuleProfile('japanese-territory').scoring },
        await readFile(env.file('branch.review.json'), 'utf8'),
      );
      expect(review.readyCount).toBe(4);
      expect(review.branch.path).toEqual([0, 1, 0]);
    } finally {
      controller.dispose();
    }

    const completeQueries = (await env.queries()).length;
    await writeFile(env.file('branch.sgf'), sgf.replace('SZ[9]', 'SZ[9]C[authored edit]'));
    const changed = await env.finish(env.cli('--force'));
    expect(changed.response.jobs[1].issue.code).toBe('resume-mismatch');
    await writeFile(env.file('branch.sgf'), sgf);
    await writeFile(env.file('config'), 'changed config');
    const reconfigured = await env.finish(env.cli('--force'));
    expect(reconfigured.status).toBe(3);
    expect(
      reconfigured.response.jobs.map((row: { issue: { code: string } }) => row.issue.code),
    ).toEqual(['resume-mismatch', 'resume-mismatch']);
    expect((await env.queries()).length).toBe(completeQueries);
  } finally {
    if (child && child.exitCode === null) child.kill('SIGKILL');
    await child?.exited;
    await rm(env.root, { recursive: true, force: true });
  }
}, 55_000);

test('batch preserves successes and refuses every aliased destination before launching KataGo', async () => {
  const env = await setup();
  try {
    const original = '(;SZ[9]KM[6.5];B[aa])';
    await Promise.all([
      writeFile(env.file('good.sgf'), original),
      writeFile(env.file('fail.sgf'), '(;SZ[9]KM[9.5];B[aa];W[bb])'),
    ]);
    for (const destination of ['good.sgf', 'model', 'manifest.json', 'good.review.json']) {
      await env.manifest([job('good'), { ...job('fail'), progress: destination }]);
      expect((await env.finish(env.cli('--force'))).status).toBe(2);
      expect(await Bun.file(env.file('queries.ndjson')).exists()).toBe(false);
      expect(await readFile(env.file('good.sgf'), 'utf8')).toBe(original);
    }
    await env.manifest([job('fail'), job('good')]);
    const result = await env.finish(env.cli());
    expect(result.status).toBe(3);
    expect(result.response.jobs).toMatchObject([
      { id: 'fail', ok: false, issue: { code: 'incomplete' } },
      { id: 'good', ok: true, status: 'published' },
    ]);
    expect(await Bun.file(env.file('fail.review.json')).exists()).toBe(false);
    expect(
      (await env.output('fail.progress.json')).progress.rows.filter(
        (row: { result?: unknown }) => row.result,
      ),
    ).toHaveLength(2);
    expect((await env.queries()).filter((query) => query.id.startsWith('probe-'))).toHaveLength(1);
  } finally {
    await rm(env.root, { recursive: true, force: true });
  }
}, 55_000);

test('batch opt-in reuses proven requests between distinct output jobs', async () => {
  const env = await setup();
  try {
    await Promise.all(
      ['one', 'two'].map((id) => writeFile(env.file(id + '.sgf'), '(;SZ[9]KM[6.5];B[aa])')),
    );
    await env.manifest([job('one'), job('two')]);
    const result = await env.finish(env.cli('--reuse-analysis'));
    expect(result.status).toBe(0);
    expect(result.response.jobs).toMatchObject([{ reusedPositions: 0 }, { reusedPositions: 2 }]);
    expect((await env.queries()).filter((q) => q.id.startsWith('review-'))).toHaveLength(2);
    expect(await env.output('one.review.json')).toEqual(await env.output('two.review.json'));
  } finally {
    await rm(env.root, { recursive: true, force: true });
  }
}, 55000);
