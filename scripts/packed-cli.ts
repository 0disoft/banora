import { mkdir, mkdtemp, readFile, writeFile, access, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { releaseInput } from './release-artifacts.js';
import { packedCliDiagrams } from './packed-cli-diagrams.js';

const root = process.cwd();
await mkdir(resolve(root, '.tmp'), { recursive: true });
const directory = await mkdtemp(resolve(root, '.tmp/packed-cli-'));
function run(command: string[], cwd: string) {
  const result = Bun.spawnSync(command, { cwd, stdout: 'pipe', stderr: 'pipe' });
  if (result.exitCode !== 0)
    throw Error(`${command[0]} failed: ${result.stdout.toString()}${result.stderr.toString()}`);
}
const release = await releaseInput();
for (const name of ['sdk', 'cli']) {
  if (release)
    await copyFile(resolve(release, `packages/${name}.tgz`), resolve(directory, `${name}.tgz`));
  else
    run(
      [
        process.execPath,
        'pm',
        'pack',
        '--filename',
        resolve(directory, `${name}.tgz`),
        '--ignore-scripts',
      ],
      resolve(root, 'packages', name),
    );
}
await writeFile(
  resolve(directory, 'package.json'),
  JSON.stringify({
    private: true,
    type: 'module',
    dependencies: { '@0disoft/banora': './sdk.tgz', '@0disoft/banora-cli': './cli.tgz' },
  }),
);
run(['npm', 'install', '--ignore-scripts', '--no-audit', '--no-fund'], directory);
let checks = 0;
const check = (value: unknown, message: string) => {
  if (!value) throw Error(message);
  checks++;
};
const cliPath = resolve(directory, 'node_modules/@0disoft/banora-cli/dist/main.js');
function cli(args: string[], exit = 0, input?: string) {
  const result = spawnSync('node', [cliPath, ...args], {
    cwd: directory,
    input,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    timeout: 15_000,
  });
  check(
    result.status === exit && !result.error,
    `CLI exit mismatch ${args[0]}: ${result.status} ${result.error ?? ''} ${result.stdout}`,
  );
  check(result.stderr === '', 'CLI printed unstructured stderr');
  check(
    result.stdout.trim().split('\n').length === 1,
    'CLI stdout was not exactly one JSON response',
  );
  return JSON.parse(result.stdout);
}
const bin = spawnSync(
  process.platform === 'win32' ? 'cmd.exe' : resolve(directory, 'node_modules/.bin/banora'),
  process.platform === 'win32'
    ? ['/d', '/s', '/c', 'node_modules\\.bin\\banora.cmd --help']
    : ['--help'],
  { cwd: directory, encoding: 'utf8', timeout: 15_000 },
);
check(
  bin.status === 0 &&
    JSON.parse(bin.stdout).commands.some((item: { name: string }) => item.name === 'run'),
  'Installed executable shim failed',
);
check(cli(['schema']).oneOf.length === 2, 'Missing request discovery');
check(JSON.stringify(cli(['schema'])).includes('comment-batch'), 'Missing comment-batch discovery');
check(
  cli(['--help']).commands.some((item: { name: string }) => item.name === 'search'),
  'Missing search command discovery',
);
check(
  cli(['--help']).commands.some((item: { name: string }) => item.name === 'recipe'),
  'Missing recipe command discovery',
);
const recipeNames = [
  'create-study',
  'inspect-branches',
  'review-preview',
  'score-agreed',
  'occupied-point',
];
const catalog = cli(['recipe']);
check(
  catalog.schemaVersion === 'banora.cli-recipes/v1' &&
    JSON.stringify(catalog.recipes.map((item: { name: string }) => item.name)) ===
      JSON.stringify(recipeNames) &&
    catalog.recipes.at(-1).expected === 'command-failed',
  'Incomplete recipe catalog or unmarked failure fixture',
);
const recipe = (name: string) => cli(['recipe', '--name', name]);
const automate = (request: unknown, exit = 0) => cli(['run'], exit, JSON.stringify(request));
const createdStudy = automate(recipe('create-study'));
check(
  createdStudy.snapshot.moveNumber === 2 &&
    createdStudy.snapshot.stones[20] === 'black' &&
    createdStudy.snapshot.stones[60] === 'white' &&
    createdStudy.results[0].value.total === 1 &&
    createdStudy.history.dirty &&
    createdStudy.checkpoint &&
    createdStudy.sgf.includes('CR[cc]'),
  'Create/annotate/search/checkpoint recipe did not produce its authored study',
);
const resumedStudy = automate({
  schemaVersion: 'banora.automation/v1',
  kind: 'record',
  checkpoint: createdStudy.checkpoint,
});
check(
  resumedStudy.sgf === createdStudy.sgf &&
    resumedStudy.history.dirty &&
    !resumedStudy.history.canUndo &&
    JSON.stringify(resumedStudy.selection) === JSON.stringify(createdStudy.selection),
  'Recipe checkpoint did not resume across actual processes with a fresh Undo boundary',
);
const inspectedBranches = automate(recipe('inspect-branches'));
check(
  inspectedBranches.games.length === 2 &&
    inspectedBranches.results[0].value.total === 3 &&
    inspectedBranches.selected.properties.C[0] === 'Original branch note' &&
    !inspectedBranches.history.dirty &&
    inspectedBranches.sgf.includes('XX[keep]'),
  'Read-only collection/branch recipe edited or omitted its authored data',
);
const previewRequest = recipe('review-preview');
const previewResult = automate(previewRequest);
check(
  !previewResult.results[0].value.applied &&
    previewResult.results[0].value.edits.length === 2 &&
    !previewResult.history.dirty &&
    previewResult.sgf.includes('C[Obsolete note]'),
  'Preview recipe applied changes prematurely',
);
const approvedRequest = {
  ...previewRequest,
  operations: [
    { ...previewRequest.operations[0], previewOnly: false, expectedSgf: previewResult.sgf },
  ],
};
const approved = automate(approvedRequest);
check(
  approved.results[0].value.applied &&
    approved.history.dirty &&
    approved.sgf.includes('C[Reviewed note]') &&
    !approved.sgf.includes('C[Obsolete note]') &&
    approved.sgf.includes('XX[keep]') &&
    JSON.stringify(approved.selection) === JSON.stringify(previewResult.selection),
  'Explicit approval recipe failed to preserve selection/unknown properties',
);
check(
  automate({ ...approvedRequest, operations: [...approvedRequest.operations, { op: 'undo' }] })
    .sgf === previewResult.sgf,
  'Approved recipe batch did not Undo as one request-local edit',
);
const staleApproval = automate(
  { ...approvedRequest, sgf: previewRequest.sgf.replace('XX[keep]', 'XX[changed]') },
  3,
);
check(
  staleApproval.error.reason === 'stale-preview' && !('sgf' in staleApproval),
  'Recipe approval silently accepted intervening changes or exposed partial edits',
);
const agreedScore = automate(recipe('score-agreed'));
check(
  agreedScore.results[0].value.method === 'area' &&
    agreedScore.results[0].value.winner === 'white' &&
    agreedScore.results[0].value.margin === 6.5 &&
    !agreedScore.history.dirty,
  'Explicitly agreed area-score recipe used incorrect values or edited input',
);
const occupiedRecipe = automate(recipe('occupied-point'), 3);
check(
  occupiedRecipe.error.code === 'command-failed' &&
    occupiedRecipe.error.operationIndex === 1 &&
    !('sgf' in occupiedRecipe) &&
    !('snapshot' in occupiedRecipe),
  'Failure recipe returned partial authored state or an incorrect failed operation',
);
for (const args of [
  ['recipe', '--name', '../outside'],
  ['recipe', '--name', 'missing'],
  ['recipe', '--name', 'create-study', '--name', 'score-agreed'],
  ['recipe', '--output', 'recipe.json'],
])
  check(
    cli(args, 2).error.code === 'usage',
    'Recipe discovery accepted invalid flags or a filesystem lookup',
  );
const toolsSgf =
  '(;SZ[5]XX[keep];B[aa](;W[bb]C[Needle first])(;W[cc]C[needle second]))(;SZ[9]C[needle other])';
check(
  cli(['--help']).commands.some((item: { name: string }) => item.name === 'diagnose'),
  'Missing diagnostic command discovery',
);
const diagnosticRequest = JSON.stringify({
  schemaVersion: 'banora.automation/v1',
  kind: 'record',
  sgf: '(;SZ[5]PB[PRIVATE PLAYER]C[PRIVATE COMMENT])',
  stateKey: 'PRIVATE KEY',
  includeTree: true,
  operations: [
    { op: 'search', query: 'PRIVATE QUERY' },
    { op: 'play', point: { x: 0, y: 0 } },
    { op: 'play', point: { x: 0, y: 0 } },
  ],
});
await writeFile(resolve(directory, 'private-request.json'), diagnosticRequest);
const diagnosed = cli(
  ['diagnose', '--request', 'private-request.json', '--output', 'failure-report.json'],
  3,
);
check(
  diagnosed.schemaVersion === 'banora.cli-diagnostics/v1' &&
    diagnosed.operationIndex === 2 &&
    diagnosed.diagnostics.events.at(-1).failure.code === 'occupied',
  'Missing actual failure evidence/index',
);
check(
  !/PRIVATE|sgf|snapshot|properties|message|stack|output|query/.test(JSON.stringify(diagnosed)),
  'Diagnostic output included private request or error data',
);
check(
  diagnosed.diagnostics.environment.runtime === 'node' &&
    diagnosed.diagnostics.environment.runtimeMajor ===
      Number(
        spawnSync('node', ['-p', 'process.versions.node.split(".")[0]'], {
          encoding: 'utf8',
        }).stdout.trim(),
      ) &&
    diagnosed.durationMs >= 0 &&
    diagnosed.durationMs <= 86_400_000,
  'Missing safe execution environment/timing',
);
check(
  JSON.stringify(JSON.parse(await readFile(resolve(directory, 'failure-report.json'), 'utf8'))) ===
    JSON.stringify(diagnosed),
  'Failed SDK report was not explicitly saved',
);
check(
  (await readFile(resolve(directory, 'private-request.json'), 'utf8')) === diagnosticRequest,
  'Diagnostic execution overwrote input',
);
check(
  cli(['diagnose', '--request', 'private-request.json', '--output', 'failure-report.json'], 4).error
    .code === 'output',
  'Diagnostic report replaced an existing output without force',
);
const blockedDiagnostic = cli(
  ['diagnose', '--request', 'private-request.json', '--output', 'private-request.json', '--force'],
  4,
);
check(
  blockedDiagnostic.error.code === 'output' &&
    blockedDiagnostic.operationIndex === 2 &&
    blockedDiagnostic.diagnostics.events.at(-1).failure.code === 'occupied',
  'Publication failure lost actual SDK evidence',
);
check(
  (await readFile(resolve(directory, 'private-request.json'), 'utf8')) === diagnosticRequest,
  'Forced diagnostic publication replaced input',
);
check(
  cli(
    ['diagnose', '--request', 'private-request.json', '--output', 'failure-report.json', '--force'],
    3,
  ).operationIndex === 2,
  'Explicit diagnostic replacement failed',
);
const successfulDiagnostic = cli(
  ['diagnose', '--output', 'success-report.json'],
  0,
  JSON.stringify({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    size: 9,
    operations: [{ op: 'comment', text: 'PRIVATE EDIT' }],
    includeCheckpoint: true,
  }),
);
check(
  successfulDiagnostic.ok &&
    !('sgf' in successfulDiagnostic) &&
    successfulDiagnostic.diagnostics.events.at(-1).operation === 'checkpoint',
  'Successful stdin diagnostic failed',
);
for (const [args, input, code] of [
  [['diagnose'], 'PRIVATE MALFORMED JSON', 'input'],
  [['diagnose', '--request', 'PRIVATE MISSING PATH'], undefined, 'input'],
  [['diagnose', '--PRIVATE'], undefined, 'usage'],
  [['diagnose', '--force'], undefined, 'usage'],
  [['diagnose', '--request', 'private-request.json', '--request', 'PRIVATE'], undefined, 'usage'],
] as const) {
  const rejected = cli([...args], 2, input);
  check(
    rejected.schemaVersion === 'banora.cli-diagnostics/v1' &&
      rejected.error.code === code &&
      !/PRIVATE|message|stack/.test(JSON.stringify(rejected)),
    'Transport diagnostic leaked content or wrong envelope',
  );
}
check(
  cli(['diagnose'], 3, '{}').diagnostics.events[0].failure.code === 'invalid-request',
  'Schema diagnostic failure was not projected',
);
await writeFile(resolve(directory, 'tools.sgf'), toolsSgf);
if (
  !release ||
  Bun.semver.satisfies(
    (await Bun.file(resolve(release, 'manifest.json')).json()).packages[0].version,
    '>=1.10.0',
  )
) {
  const sgf = '(;SZ[3:2]AB[aa]AW[ba];B[];W[])';
  const result = cli(
    [
      'position-search',
      '--input',
      '-',
      '--pattern',
      '.X/.O/..',
      '--rotate',
      '--limit',
      '1',
      '--offset',
      '1',
    ],
    0,
    sgf,
  );
  check(
    result.total === 3 &&
      result.hits.length === 1 &&
      result.hasMore &&
      result.hits[0].target.path.join(',') === '0',
    'Position search lost transform or paging',
  );
  check(
    cli(['position-search', '--input', '-', '--pattern', 'OX', '--region', '--reflect'], 0, sgf)
      .total === 3,
    'Position search lost reflected region',
  );
  check(
    cli(['position-search', '--input', '-', '--pattern', 'X/OO'], 2, sgf).error.code === 'usage',
    'Position search accepted ragged rows',
  );
}
const searched = cli([
  'search',
  '--input',
  'tools.sgf',
  '--query',
  'needle',
  '--properties',
  'C',
  '--limit',
  '2',
]);
check(
  searched.results[0].value.total === 3 &&
    searched.results[0].value.hasMore &&
    !searched.history.dirty &&
    searched.results[0].value.hits[1].target.path.join(',') === '0,1',
  'Installed search lost branches/pagination/selection',
);
check(
  cli(['search', '--input', 'tools.sgf', '--query', '', '--properties', 'C']).results[0].value
    .total === 3,
  'Installed explicit empty search query failed',
);
const caseSearch = cli(
  ['search', '--input', '-', '--query', 'Needle', '--case-sensitive'],
  0,
  toolsSgf,
);
check(caseSearch.results[0].value.total === 1, 'Installed case-sensitive stdin search failed');
check(
  cli(['search', '--input', 'tools.sgf', '--properties', 'C', '--game', '1']).results[0].value
    .total === 1,
  'Installed comment enumeration/game filter failed',
);
check(
  cli(['search', '--input', 'tools.sgf', '--offset', '-1'], 2).error.code === 'usage',
  'Negative search offset not rejected',
);
check(
  cli(['search', '--input', 'tools.sgf', '--limit', '101'], 3).error.code === 'invalid-request',
  'Search limit not rejected',
);
const changes = searched.results[0].value.hits.map((hit: { target: unknown; excerpt: string }) => ({
  target: hit.target,
  text: 'Reviewed 한국어',
  expectedText: hit.excerpt,
}));
const toolRequest = {
  schemaVersion: 'banora.automation/v1',
  kind: 'record',
  sgf: toolsSgf,
  selection: changes[1]!.target,
  operations: [{ op: 'comment-batch', changes, previewOnly: true }],
};
const previewed = cli(['run'], 0, JSON.stringify(toolRequest));
check(
  !previewed.history.dirty &&
    previewed.results[0].value.applied === false &&
    previewed.results[0].value.edits.length === 2 &&
    previewed.sgf.includes('C[Needle first]'),
  'Installed preview changed source',
);
await writeFile(
  resolve(directory, 'tool-ops.json'),
  JSON.stringify([{ op: 'comment-batch', changes, expectedSgf: previewed.sgf }]),
);
const appliedTools = cli([
  'edit',
  '--input',
  'tools.sgf',
  '--operations',
  'tool-ops.json',
  '--output',
  'tools-edited.sgf',
]);
check(
  appliedTools.history.dirty &&
    appliedTools.results[0].value.applied &&
    appliedTools.sgf.includes('XX[keep]'),
  'Installed batch apply failed',
);
check(
  cli(['search', '--input', 'tools-edited.sgf', '--query', 'Reviewed']).results[0].value.total ===
    2,
  'Installed edited SGF reopen lost batch comments',
);
const undoneTools = cli(
  ['run'],
  0,
  JSON.stringify({
    ...toolRequest,
    operations: [{ op: 'comment-batch', changes }, { op: 'undo' }],
  }),
);
check(
  !undoneTools.history.dirty &&
    undoneTools.history.canRedo &&
    undoneTools.selection.path.join(',') === '0,1',
  'Installed batch Undo changed selection or baseline',
);
await writeFile(
  resolve(directory, 'stale-tools.json'),
  JSON.stringify({
    ...toolRequest,
    operations: [{ op: 'comment-batch', changes: [{ ...changes[0], expectedText: 'stale' }] }],
  }),
);
const staleTools = cli(['run', '--request', 'stale-tools.json', '--output', 'stale-tools.sgf'], 3);
check(
  staleTools.error.reason === 'stale-preview' && !Object.hasOwn(staleTools, 'sgf'),
  'Installed stale batch returned partial output',
);
check(
  !(await Bun.file(resolve(directory, 'stale-tools.sgf')).exists()),
  'Failed batch published an output file',
);
check(
  (await readFile(resolve(directory, 'tools.sgf'), 'utf8')) === toolsSgf,
  'Record-tool commands changed the input file',
);
const replacedSource = cli(
  ['run'],
  3,
  JSON.stringify({
    ...toolRequest,
    sgf: toolsSgf.replace('XX[keep]', 'XX[intervening]'),
    operations: [{ op: 'comment-batch', changes, expectedSgf: previewed.sgf }],
  }),
);
check(
  replacedSource.error.reason === 'stale-preview' && !Object.hasOwn(replacedSource, 'sgf'),
  'Installed exact source guard accepted unrelated intervening changes',
);
const lateSgf = `(;SZ[5]${';B[];W[]'.repeat(180)};C[late needle])`;
await writeFile(resolve(directory, 'late-tools.sgf'), lateSgf);
const lateTools = cli(['search', '--input', 'late-tools.sgf', '--query', 'late needle']);
const lateTarget = lateTools.results[0].value.hits[0].target;
check(lateTarget.path.length === 361, 'Installed search truncated a long locator');
const lateEdited = cli(
  ['run'],
  0,
  JSON.stringify({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    sgf: lateSgf,
    selection: lateTarget,
    operations: [
      {
        op: 'comment-batch',
        changes: [{ target: lateTarget, text: 'continued late', expectedText: 'late needle' }],
      },
    ],
  }),
);
check(
  lateEdited.selection.path.length === 361 &&
    lateEdited.selected.properties.C[0] === 'continued late',
  'Installed returned locator could not resume/apply',
);
const checkpointResult = cli(
  ['run'],
  0,
  JSON.stringify({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    size: 5,
    includeCheckpoint: true,
    operations: [
      { op: 'play', point: { x: 2, y: 2 } },
      { op: 'comment', text: 'interrupted' },
    ],
  }),
);
check(
  checkpointResult.checkpoint?.schemaVersion === 'banora.checkpoint/v1',
  'Checkpoint discovery/output failed',
);
await writeFile(
  resolve(directory, 'resume.json'),
  JSON.stringify({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    checkpoint: checkpointResult.checkpoint,
    includeCheckpoint: true,
    operations: [{ op: 'comment', text: 'continued' }],
  }),
);
const graphDocuments = Bun.semver.satisfies(cli(['--version']).version, '>=3.0.0');
if (graphDocuments) {
  const fixture = JSON.parse(
    await readFile(resolve(root, 'packages/sdk/test/fixtures/document-2.9.json'), 'utf8'),
  );
  const original = JSON.stringify(fixture.merged);
  await writeFile(resolve(directory, 'legacy-v2.json'), original);
  const migrate = ['document-migrate', '--input', 'legacy-v2.json', '--output'];
  cli([...migrate, 'legacy-v2.json', '--force'], 4);
  cli([...migrate, 'converted-v3.json']);
  const approved = await readFile(resolve(directory, 'converted-v3.json'));
  cli(
    ['document-migrate', '--input', '-', '--output', 'converted-v3.json', '--force'],
    2,
    JSON.stringify({ ...fixture.merged, schemaVersion: 'banora.checkpoint/v99' }),
  );
  check(
    approved.equals(await readFile(resolve(directory, 'converted-v3.json'))),
    'Unknown version replaced a converted document',
  );
  const converted = JSON.parse(await readFile(resolve(directory, 'converted-v3.json'), 'utf8'));
  check(
    converted.schemaVersion === 'banora.checkpoint/v3' &&
      JSON.stringify(converted.redo) === JSON.stringify(fixture.merged.redo),
    'Migration changed redo',
  );
  const reopened = cli(['document-history', '--input', 'converted-v3.json']);
  check(
    JSON.stringify(reopened.revisions.map((row: { selection: unknown }) => row.selection)) ===
      JSON.stringify(fixture.refs),
    'Migration changed references',
  );
  check(
    cli(['document-export', '--input', 'converted-v3.json']).checkpoint.sgf === fixture.sgf,
    'Migration changed the selected SGF',
  );
  check(
    (await readFile(resolve(directory, 'legacy-v2.json'), 'utf8')) === original,
    'Migration touched the original',
  );
}
if (Bun.semver.satisfies(cli(['--version']).version, '>=2.0.0')) {
  const migrated = cli(
    ['document-migrate', '--input', '-'],
    0,
    JSON.stringify(checkpointResult.checkpoint),
  );
  const request = {
    schemaVersion: graphDocuments ? 'banora.automation/v3' : 'banora.automation/v2',
    checkpoint: migrated.checkpoint,
    transaction: {
      baseRevision: migrated.checkpoint.revisionId,
      transactionId: 'packed',
      operations: [{ op: 'comment', text: 'verified' }],
    },
  };
  const edited = cli(['document-run', '--input', '-'], 0, JSON.stringify(request));
  check(
    edited.schemaVersion === (graphDocuments ? 'banora.cli/v3' : 'banora.cli/v2') &&
      edited.receipt.revisionId === edited.checkpoint.revisionId,
    'Missing document receipt or CLI envelope',
  );
  const retry = cli(
    ['document-run', '--input', '-'],
    0,
    JSON.stringify({ ...request, checkpoint: edited.checkpoint }),
  );
  check(
    retry.checkpoint.revisions.length === 1 &&
      retry.receipt.revisionId === edited.receipt.revisionId,
    'Repeated document transaction',
  );
  if (Bun.semver.satisfies(cli(['--version']).version, '>=2.1.0')) {
    const input = JSON.stringify(edited.checkpoint);
    if (Bun.semver.satisfies(cli(['--version']).version, '>=2.4.0')) {
      const research = cli(
        [
          'document-position-search',
          '--input',
          '-',
          '--from',
          request.transaction.baseRevision,
          '--pattern',
          '.',
          '--region',
        ],
        0,
        input,
      );
      check(
        research.ok &&
          research.reused > 0 &&
          research.replayed === 0 &&
          research.revisionId === edited.receipt.revisionId,
        'Revision position research missed an unchanged board',
      );
    }
    const history = cli(['document-history', '--input', '-'], 0, input);
    const [base, head] = history.revisions;
    check(
      history.revisions.length === 2 &&
        head.current &&
        (graphDocuments
          ? head.parentRevisionIds.length === 1 && head.parentRevisionIds[0] === base.revisionId
          : head.parentRevisionId === base.revisionId),
      'Incorrect document history',
    );
    const diff = cli(
      ['document-compare', '--input', '-', '--from', base.revisionId, '--to', head.revisionId],
      0,
      input,
    );
    check(diff.comparison.modified.length === 1, 'Missing revision change');
    if (Bun.semver.satisfies(cli(['--version']).version, '>=2.2.0')) {
      const args = ['--input', '-', '--delta', 'document.delta.json'];
      const baseline = JSON.stringify(migrated.checkpoint);
      cli(
        [
          'document-delta',
          '--input',
          '-',
          '--base',
          base.revisionId,
          '--output',
          'document.delta.json',
        ],
        0,
        input,
      );
      const preview = cli(['document-merge-preview', ...args], 0, baseline);
      check(
        preview.mode === 'fast-forward' && preview.conflicts.length === 0,
        'Invalid merge preview',
      );
      if (Bun.semver.satisfies(cli(['--version']).version, '>=3.1.0')) {
        const second = cli(
          ['document-run', '--input', '-'],
          0,
          JSON.stringify({
            ...request,
            transaction: {
              ...request.transaction,
              transactionId: 'parallel',
              operations: [{ op: 'play', point: null }],
            },
          }),
        ).checkpoint;
        const peer = JSON.stringify(second);
        const saveDelta = (file: string, source: string) =>
          cli(
            ['document-delta', '--input', '-', '--base', base.revisionId, '--output', file],
            0,
            source,
          );
        saveDelta('parallel.json', peer);
        const left = cli(
          ['document-merge', '--input', '-', '--delta', 'parallel.json', '--base', head.revisionId],
          0,
          input,
        ).checkpoint;
        const right = cli(
          ['document-merge', ...args, '--base', second.revisionId],
          0,
          peer,
        ).checkpoint;
        saveDelta('cross.json', JSON.stringify(right));
        const cross = ['--input', '-', '--delta', 'cross.json'];
        const source = JSON.stringify(left);
        if (Bun.semver.satisfies(cli(['--version']).version, '>=3.2.0')) {
          const ids = head.revisionId + ',' + second.revisionId;
          cli(
            ['document-bases', '--input', '-', '--revisions', ids, '--output', 'known.json'],
            0,
            source,
          );
          const summary = cli(
            [
              'document-delta',
              '--input',
              '-',
              '--base',
              base.revisionId,
              '--offer',
              'known.json',
              '--output',
              'compact.json',
            ],
            0,
            JSON.stringify(right),
          );
          check(summary.entries === 1 && summary.bases === 3, 'Repeated the two shared branches');
          const compact = ['--input', '-', '--delta', 'compact.json'];
          const missing = cli(['document-merge-preview', ...compact], 2, input);
          check(
            missing.error.reason === 'request-full-delta' &&
              missing.error.baseRevision === base.revisionId,
            'Missing full delta request',
          );
          const options = ['--common', head.revisionId];
          const fullPreview = cli(['document-merge-preview', ...cross, ...options], 0, source);
          const shortPreview = cli(['document-merge-preview', ...compact, ...options], 0, source);
          check(
            shortPreview.commonRevision === fullPreview.commonRevision &&
              JSON.stringify(shortPreview.conflicts) === JSON.stringify(fullPreview.conflicts),
            'Compact merge changed conflict decisions',
          );
        }
        const blocked = cli(['document-merge-preview', ...cross], 2, source);
        check(
          blocked.error.reason === 'ambiguous-base' &&
            blocked.error.candidates.length === 2 &&
            blocked.error.candidates.includes(head.revisionId) &&
            blocked.error.candidates.includes(second.revisionId),
          'Missing crossed merge candidates',
        );
        const apply = ['document-merge', ...cross, '--base', left.revisionId];
        check(
          cli([...apply, '--common', base.revisionId], 2, source).error.reason === 'invalid-base',
          'Accepted a dominated common ancestor',
        );
        const confirmed = cli([...apply, '--common', second.revisionId], 0, source);
        check(
          confirmed.checkpoint.revisions.at(-1).merge.commonRevision === second.revisionId,
          'Did not retain the explicit common revision',
        );
      }
      const merged = cli(['document-merge', ...args, '--base', base.revisionId], 0, baseline);
      check(merged.checkpoint.revisionId === head.revisionId, 'Failed to fast forward');
      check(
        !cli(['document-merge', ...args, '--base', 'stale'], 2, baseline).ok,
        'Applied a stale delta',
      );
    }
    const rollback = cli(
      [
        'document-restore',
        '--input',
        '-',
        '--base',
        head.revisionId,
        '--revision',
        base.revisionId,
      ],
      0,
      input,
    );
    check(
      rollback.checkpoint.revisionId === base.revisionId &&
        rollback.checkpoint.redo[0] === head.revisionId,
      'Lost head after restore',
    );
    check(
      !cli(
        [
          'document-restore',
          '--input',
          '-',
          '--base',
          base.revisionId,
          '--revision',
          head.revisionId,
        ],
        2,
        input,
      ).ok,
      'Stale restore succeeded',
    );
  }
  const legacy = cli(['document-export', '--input', '-'], 0, JSON.stringify(edited.checkpoint));
  check(legacy.checkpoint.sgf.includes('C[verified]'), 'Document legacy export lost changes');
}
const checkpointResumed = cli(['run', '--request', 'resume.json', '--output', 'resumed.sgf']);
check(
  checkpointResumed.snapshot.stones[12] === 'black' &&
    checkpointResumed.history.dirty &&
    checkpointResumed.selected.properties.C[0] === 'continued' &&
    checkpointResumed.checkpoint.baselineSgf === checkpointResult.checkpoint.baselineSgf,
  'Installed CLI checkpoint resume lost content or export baseline',
);
check(
  (await readFile(resolve(directory, 'resumed.sgf'), 'utf8')).includes('C[continued]'),
  'Checkpoint CLI output was not saved',
);
const releasedRequest = await readFile(
  resolve(root, 'scripts/fixtures/v0.1.3-cli-request.json'),
  'utf8',
);
const upgraded = cli(['run', '--output', 'resumed-from-v0.1.3.sgf'], 0, releasedRequest);
check(
  upgraded.ok &&
    upgraded.history.dirty &&
    upgraded.checkpoint.baselineSgf === JSON.parse(releasedRequest).checkpoint.baselineSgf,
  'Installed CLI did not resume the 0.1.3 export baseline',
);
check(
  (await readFile(resolve(directory, 'resumed-from-v0.1.3.sgf'), 'utf8')) ===
    '(;CA[UTF-8]FF[4]GM[1]SZ[5];B[cc]C[Resumed draft])\n',
  'Resumed SGF differs from CLI 0.1.3 output',
);
check(
  cli(
    ['run'],
    3,
    JSON.stringify({
      schemaVersion: 'banora.automation/v1',
      kind: 'record',
      checkpoint: { ...checkpointResult.checkpoint, schemaVersion: 'banora.checkpoint/v99' },
    }),
  ).error.code === 'invalid-request',
  'Future checkpoints must not be silently migrated',
);
const installedCliMetadata = JSON.parse(
  await readFile(resolve(directory, 'node_modules/@0disoft/banora-cli/package.json'), 'utf8'),
);
const expectedCliVersion = release
  ? JSON.parse(await readFile(resolve(release, 'manifest.json'), 'utf8')).packages.find(
      (item: { name: string; version: string }) => item.name === '@0disoft/banora-cli',
    )?.version
  : JSON.parse(await readFile(resolve(root, 'packages/cli/package.json'), 'utf8')).version;
check(
  installedCliMetadata.name === '@0disoft/banora-cli' &&
    installedCliMetadata.version === expectedCliVersion,
  'Installed CLI metadata disagrees with the source or reviewed release version',
);
check(
  cli(['--version']).version === installedCliMetadata.version,
  'CLI version disagrees with its installed package metadata',
);
check(cli(['create', '--size', '5', '--output', 'new.sgf']).snapshot.width === 5, 'Create failed');
await writeFile(resolve(directory, 'source.sgf'), '(;SZ[5]XX[retain])');
await writeFile(
  resolve(directory, 'shift-jis.sgf'),
  Buffer.from([
    ...Buffer.from('(;SZ[5]CA[Shift_JIS]PB['),
    0x83,
    0x5c,
    0x95,
    0x5c,
    ...Buffer.from(']C['),
    0x83,
    0x5c,
    0x95,
    0x5c,
    ...Buffer.from(']LB[aa:'),
    0x83,
    0x5c,
    ...Buffer.from('])'),
  ]),
);
const japanese = cli(['inspect', '--input', 'shift-jis.sgf']);
check(
  japanese.selected.properties.PB[0] === 'ソ表' &&
    japanese.selected.properties.C[0] === 'ソ表' &&
    japanese.snapshot.markers[0].label === 'ソ',
  'Installed CLI lost multibyte comments, player name or label',
);
await writeFile(
  resolve(directory, 'ops.json'),
  JSON.stringify([
    { op: 'play', point: { x: 2, y: 2 } },
    { op: 'comment', text: 'Agent 日本' },
    { op: 'marker', point: { x: 3, y: 1 }, kind: 'label', label: '<text>' },
  ]),
);
const edited = cli([
  'edit',
  '--input',
  'source.sgf',
  '--operations',
  'ops.json',
  '--output',
  'edited.sgf',
]);
cli(['edit', '--input', 'shift-jis.sgf', '--operations', 'ops.json', '--output', 'japanese.sgf']);
check(
  (await readFile(resolve(directory, 'japanese.sgf'), 'utf8')).includes('PB[ソ表]') &&
    cli(['inspect', '--input', 'japanese.sgf']).selected.properties.C[0] === 'ソ表',
  'Installed CLI edit/export/reopen lost Japanese root data',
);
check(
  edited.snapshot.stones[12] === 'black' && edited.sgf.includes('XX[retain]'),
  'Edit did not preserve record/state',
);
const reopened = cli(
  ['run'],
  0,
  JSON.stringify({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    sgf: await readFile(resolve(directory, 'edited.sgf'), 'utf8'),
    selection: edited.selection,
  }),
);
check(
  reopened.snapshot.stones[12] === 'black' && reopened.selected.properties.C[0] === 'Agent 日本',
  'Portable selection/reopen failed',
);
const longRecord = cli(
  ['run'],
  0,
  JSON.stringify({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    sgf: '(;SZ[5]XX[long]' + ';B[];W[]'.repeat(65) + ')',
    operations: Array.from({ length: 130 }, () => ({ op: 'next' })),
  }),
);
check(
  longRecord.selection.path.length === 130 && longRecord.snapshot.moveNumber === 130,
  'Long record replay returned the wrong location',
);
const resumed = cli(
  ['run', '--output', 'long-resumed.sgf'],
  0,
  JSON.stringify({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    sgf: longRecord.sgf,
    selection: longRecord.selection,
    operations: [{ op: 'comment', text: 'Resumed past move 128' }],
  }),
);
check(
  resumed.snapshot.moveNumber === 130 &&
    resumed.selected.properties.C[0] === 'Resumed past move 128',
  'Returned long location could not resume through installed CLI',
);
check(
  (await readFile(resolve(directory, 'long-resumed.sgf'), 'utf8')).includes(
    'C[Resumed past move 128]',
  ),
  'Resumed long record was not saved',
);
check(
  cli(['inspect', '--input', 'edited.sgf', '--tree']).games.length === 1,
  'Tree discovery failed',
);
const snapshot = {
  key: 'host/7',
  width: 2,
  height: 3,
  stones: Array(6).fill(null),
  visiblePoints: [],
};
check(
  cli(['snapshot', '--input', '-', '--output', 'snapshot.json'], 0, JSON.stringify(snapshot))
    .snapshot.key === 'host/7',
  'Snapshot stdin failed',
);
check(
  JSON.parse(await readFile(resolve(directory, 'snapshot.json'), 'utf8')).visiblePoints.length ===
    0,
  'Snapshot file failed',
);
const failed = cli(
  ['run', '--output', 'must-not-exist.sgf'],
  3,
  JSON.stringify({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    size: 5,
    operations: [
      { op: 'play', point: { x: 0, y: 0 } },
      { op: 'play', point: { x: 0, y: 0 } },
    ],
  }),
);
check(
  failed.error.reason === 'occupied' && failed.error.operationIndex === 1 && !('sgf' in failed),
  'Batch rejection leaked partial state',
);
check(
  await access(resolve(directory, 'must-not-exist.sgf')).then(
    () => false,
    () => true,
  ),
  'Failed batch wrote a file',
);
const original = await readFile(resolve(directory, 'edited.sgf'), 'utf8');
check(
  cli(['create', '--output', 'edited.sgf'], 4).error.code === 'output',
  'Overwrite was not exclusive',
);
check(
  (await readFile(resolve(directory, 'edited.sgf'), 'utf8')) === original,
  'Existing output was damaged',
);
check(
  cli(
    [
      'edit',
      '--input',
      'source.sgf',
      '--operations',
      'ops.json',
      '--output',
      'source.sgf',
      '--force',
    ],
    4,
  ).error.code === 'output',
  'Input overwrite was allowed',
);
check(
  (await readFile(resolve(directory, 'source.sgf'), 'utf8')) === '(;SZ[5]XX[retain])',
  'Input changed',
);
check(
  cli(['create', '--size', '9', '--output', 'edited.sgf', '--force']).snapshot.width === 9,
  'Explicit output replacement failed',
);
check(cli(['create', '--unexpected'], 2).error.code === 'usage', 'Unknown flag accepted');
check(
  cli(['create', '--size', '5', '--size', '9'], 2).error.code === 'usage',
  'Repeated flag accepted',
);
check(cli(['run'], 2, '{broken').error.code === 'input', 'Invalid JSON handling failed');
check(
  cli(['run'], 2, ' '.repeat(8 * 1024 * 1024 + 1)).error.code === 'limit',
  'Input bound failed',
);
check(
  cli(
    ['run'],
    3,
    JSON.stringify({
      schemaVersion: 'banora.automation/v1',
      kind: 'record',
      operations: [{ op: 'eval', code: 'throw 1' }],
    }),
  ).error.code === 'invalid-request',
  'Unknown command accepted',
);
await readFile(resolve(directory, 'node_modules/@0disoft/banora-cli/LICENSE'));
await packedCliDiagrams(directory, cli, check);
const studySgf = '(;SZ[5]XX[retain];B[aa])';
const studyText = JSON.stringify({
  schemaVersion: 'banora.study-project/v1',
  title: 'Class materials',
  checkpoint: {
    schemaVersion: 'banora.checkpoint/v1',
    sgf: studySgf,
    baselineSgf: studySgf,
    rules: { suicide: 'forbid', ko: 'simple', passStones: false },
    selection: { gameIndex: 0, path: [0] },
  },
  positions: [
    { target: { gameIndex: 0, path: [0] }, caption: 'Read <this> first' },
    { target: { gameIndex: 0, path: [] } },
  ],
  puzzles: [],
});
await writeFile(resolve(directory, 'study.json'), studyText);
const study = cli(['study-export', '--input', '-'], 0, studyText).materials;
check(
  study.schemaVersion === 'banora.study-materials/v1' &&
    study.embed.viewer.sgf === studySgf &&
    !study.embed.viewer.editable &&
    study.book.pages[0].text.includes('Read &lt;this&gt; first') &&
    JSON.stringify(
      study.embed.positions.map(({ target }: { target: { path: number[] } }) => target.path),
    ) === '[[0],[]]',
  'Installed CLI study export lost ordered positions or SGF',
);
cli(['study-export', '--input', 'study.json', '--output', 'materials.json']);
check(
  (await readFile(resolve(directory, 'materials.json'), 'utf8')) === JSON.stringify(study) + '\n',
  'Installed CLI material differs between stdout and file',
);
check(
  cli(['study-export', '--input', 'study.json', '--output', 'study.json', '--force'], 4).error
    .code === 'output' && (await readFile(resolve(directory, 'study.json'), 'utf8')) === studyText,
  'Study export overwrote its input',
);
check(
  cli(['study-export', '--input', '-', '--output', 'bad-materials.json'], 2, '{}').error.code ===
    'input' &&
    !(await access(resolve(directory, 'bad-materials.json')).then(
      () => true,
      () => false,
    )),
  'Malformed study output was partially published',
);
if (Bun.semver.satisfies(expectedCliVersion, '>=0.10.0')) {
  const source = {
    id: 'class-reading',
    title: 'Class reading',
    source: studyText,
    sourceSha256: createHash('sha256').update(studyText).digest('hex'),
    positions: [0],
    puzzles: [],
  };
  const bundle = JSON.stringify({
    schemaVersion: 'banora.course/v1',
    title: 'Installed offline lesson',
    chapters: [source],
  });
  await writeFile(resolve(directory, 'course.json'), bundle);
  if (Bun.semver.satisfies(expectedCliVersion, '>=1.14.0')) {
    cli(['course-migrate', '--input', 'course.json', '--output', 'comparison.banora-course']);
    if (Bun.semver.satisfies(expectedCliVersion, '>=2.3.0')) {
      const sourceFile = 'comparison.banora-course';
      const original = cli(['document-course-inspect', '--input', sourceFile]).report;
      const extracted = cli([
        'document-course-source',
        '--input',
        sourceFile,
        '--chapter',
        'class-reading',
        '--checkpoint',
        '--output',
        'record-v3.json',
      ]);
      check(
        extracted.documentId === original.sources[0].documentId,
        'Missing linked course source',
      );
      const input = JSON.parse(await readFile(resolve(directory, 'record-v3.json'), 'utf8'));
      cli(
        ['document-run', '--input', '-', '--output', 'advanced-v3.json'],
        0,
        JSON.stringify({
          schemaVersion: graphDocuments ? 'banora.automation/v3' : 'banora.automation/v2',
          checkpoint: input,
          transaction: {
            baseRevision: input.revisionId,
            transactionId: 'advance',
            operations: [{ op: 'comment', text: 'new' }],
          },
        }),
      );
      const args = [
        'document-course-refresh',
        '--input',
        sourceFile,
        '--source',
        'advanced-v3.json',
      ];
      const changed = cli([...args, '--output', 'tracked.banora-course']);
      check(changed.update.chapters[0] === 'class-reading', 'Missing affected chapter');
      cli([...args, '--delta', '--output', 'tracked.banora-delta']);
      cli([
        'document-course-apply',
        '--base',
        sourceFile,
        '--input',
        'tracked.banora-delta',
        '--output',
        'rebuilt.banora-course',
      ]);
      check(
        (await readFile(resolve(directory, 'rebuilt.banora-course'))).equals(
          await readFile(resolve(directory, 'tracked.banora-course')),
        ),
        'Rebuilt course differs',
      );
    }
    const manifest = JSON.stringify({
      schemaVersion: 'banora.assignment-submissions/v1',
      assignments: [1, 2].map(() => ({
        course: 'comparison.banora-course',
        assignmentId: crypto.randomUUID(),
      })),
      learners: [{ id: 'L1', files: [] }],
    });
    const args = ['assignment-results', '--manifest', '-', '--growth'];
    const growth = cli(args, 0, manifest).report;
    check(
      growth.schemaVersion === 'banora.class-growth/v1' &&
        growth.learners[0].learner === 'L1' &&
        growth.learners[0].publications.length === 2,
      'Installed assignment growth failed',
    );
    check(
      cli([...args, '--class-summary'], 2, manifest).error.code === 'usage',
      'Ambiguous growth flags accepted',
    );
  }
  cli(['course-export', '--input', 'course.json', '--output', 'course.html']);
  const html = await readFile(resolve(directory, 'course.html'), 'utf8');
  check(
    html.includes('Installed offline lesson') &&
      html.includes('banora.course-lesson/v1') &&
      html.includes('Content-Security-Policy') &&
      !html.includes('XX[retain]'),
    'Installed CLI did not publish the selected standalone lesson',
  );
  cli([
    'course-chapter',
    '--input',
    'course.json',
    '--chapter',
    source.id,
    '--output',
    'course-source.json',
  ]);
  check(
    (await readFile(resolve(directory, 'course-source.json'), 'utf8')) === studyText,
    'Installed CLI altered the native study source',
  );
  check(
    cli(['course-export', '--input', 'course.json', '--output', 'course.json', '--force'], 4).error
      .code === 'output' && (await readFile(resolve(directory, 'course.json'), 'utf8')) === bundle,
    'Course export overwrote its input',
  );
  check(
    cli(
      ['course-chapter', '--input', '-', '--chapter', 'absent', '--output', 'absent.json'],
      2,
      bundle,
    ).error.code === 'input' &&
      !(await access(resolve(directory, 'absent.json')).then(
        () => true,
        () => false,
      )),
    'Installed CLI partially extracted an unknown chapter',
  );
  if (Bun.semver.satisfies(expectedCliVersion, '>=0.16.0')) {
    const version = cli(['course-check', '--input', '-'], 0, bundle).version;
    check(typeof version === 'string' && html.includes(version), 'Course check has wrong edition');
    const invalid = JSON.stringify({
      ...JSON.parse(bundle),
      chapters: [{ ...source, positions: [] }],
    });
    await writeFile(resolve(directory, 'draft-course.json'), invalid);
    const issue = cli(['course-check', '--input', 'draft-course.json'], 2).issue;
    check(
      issue.code === 'empty-selection' && issue.chapter === source.id,
      'Course check did not identify an empty chapter',
    );
    const manifest = (courses: { input: string; output: string; locale?: string }[]) =>
      JSON.stringify({ schemaVersion: 'banora.course-publish/v1', courses });
    const publication = manifest([
      { input: './course.json', output: './batch-valid.html' },
      { input: './draft-course.json', output: './batch-invalid.html' },
      { input: './course.json', output: './batch-ko.html', locale: 'ko' },
    ]);
    await writeFile(resolve(directory, 'publish.json'), publication);
    const batch = cli(['course-publish-batch', '--manifest', 'publish.json'], 3);
    check(
      batch.kind === 'course-publish-batch' &&
        !batch.ok &&
        batch.courses[0].ok &&
        batch.courses[0].index === 0 &&
        batch.courses[0].version === version &&
        batch.courses[1].issue.code === 'empty-selection' &&
        batch.courses[2].ok,
      'Batch did not report ordered partial success',
    );
    check(
      (await readFile(resolve(directory, 'batch-valid.html'), 'utf8')) === html &&
        (await readFile(resolve(directory, 'batch-ko.html'), 'utf8')).includes(
          '<html lang="ko">',
        ) &&
        !(await Bun.file(resolve(directory, 'batch-invalid.html')).exists()),
      'Batch output differs from course-export or left a failed output',
    );
    const collisions = cli(['course-publish-batch', '--manifest', 'publish.json'], 3);
    check(
      collisions.courses[0].issue.code === 'output' &&
        collisions.courses[2].issue.code === 'output',
      'Batch replaced an existing file without --force',
    );
    const overwrite = cli(
      ['course-publish-batch', '--manifest', '-', '--force'],
      3,
      manifest([
        { input: 'course.json', output: 'draft-course.json' },
        { input: 'draft-course.json', output: 'batch-invalid.html' },
        { input: 'course.json', output: 'batch-valid.html' },
      ]),
    );
    check(
      overwrite.courses[0].issue.code === 'output' &&
        overwrite.courses[2].ok &&
        (await readFile(resolve(directory, 'draft-course.json'), 'utf8')) === invalid,
      'Forced batch overwrote a later input or could not replace an explicit output',
    );
    const protectedManifest = manifest([{ input: 'course.json', output: './protected.json' }]);
    await writeFile(resolve(directory, 'protected.json'), protectedManifest);
    check(
      cli(['course-publish-batch', '--manifest', 'protected.json', '--force'], 3).courses[0].issue
        .code === 'output' &&
        (await readFile(resolve(directory, 'protected.json'), 'utf8')) === protectedManifest,
      'Forced batch overwrote its manifest',
    );
    check(
      cli(
        ['course-publish-batch', '--manifest', '-'],
        2,
        manifest([
          { input: 'course.json', output: 'duplicate.html' },
          { input: 'course.json', output: './duplicate.html' },
        ]),
      ).error.code === 'input' && !(await Bun.file(resolve(directory, 'duplicate.html')).exists()),
      'Duplicate destinations were not rejected before output',
    );
  }
}
check(
  (
    await readFile(resolve(directory, 'node_modules/@0disoft/banora-cli/README.md'), 'utf8')
  ).includes('banora schema'),
  'Packaged guide missing',
);
console.log(
  `Packed CLI passed ${checks} checks on ${process.platform}: installed bin, Node JSON/stdin, editing/reopen, snapshots, schema/errors, atomic output and input preservation.`,
);
