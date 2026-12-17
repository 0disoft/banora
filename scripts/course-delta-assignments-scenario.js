// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page, _control, mode) => {
  const loc = (id) => page.locator('#course-' + id);
  const upload = (name, value) => ({
    name,
    mimeType: name.endsWith('.json') ? 'application/json' : 'application/octet-stream',
    buffer: Buffer.from(value),
  });
  async function download(action) {
    const [file] = await Promise.all([page.waitForEvent('download'), action()]);
    const chunks = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    await file.delete();
    return Buffer.concat(chunks);
  }
  const clickDownload = (id) => download(() => loc(id).click());
  const sgf = '(;SZ[5];B[aa])';
  const study = (size) =>
    JSON.stringify({
      schemaVersion: 'banora.study-project/v1',
      title: 'Pass study',
      checkpoint: {
        schemaVersion: 'banora.checkpoint/v1',
        sgf,
        baselineSgf: sgf,
        rules: { suicide: 'forbid', ko: 'simple', passStones: false },
        selection: { gameIndex: 0, path: [0] },
      },
      positions: [],
      puzzles: [
        JSON.stringify({
          schemaVersion: 'banora.puzzle/v1',
          id: 'pass',
          title: 'Pass puzzle',
          prompt: 'Pass.',
          sgf: '(;SZ[' + size + '])',
          tree: { id: 'root', children: [{ id: 'answer', move: null, result: 'correct' }] },
        }),
      ],
    });
  const progress = (html, correct, assignmentOverride) => {
    const learning = JSON.parse(html.toString().match(/id="lesson-learning">([^<]*)</)[1]);
    const { fingerprints } = learning;
    const publication = { ...learning.publication };
    if (assignmentOverride) publication.assignmentId = assignmentOverride;
    const { courseId, editionId, assignmentId } = publication;
    return JSON.stringify({
      schemaVersion: 'banora.lesson-progress/v3',
      course: `publication:${courseId}:${editionId}:${assignmentId}`,
      publication,
      items: [
        {
          chapter: 'chapter-1',
          puzzle: 'pass',
          fingerprint: fingerprints[0][0],
          replicas: [{ id: 'a'.repeat(32), correct, incorrect: 0, hints: 0 }],
        },
      ],
    });
  };
  await page.locator('#language').selectOption('en');
  await page.locator('#app-menu').click();
  await page.locator('[data-board-menu-section="course"]').click();
  await loc('name').fill('First edition');
  await loc('studies').setInputFiles(upload('first.json', study(5)));
  await loc('select').click();
  await loc('issue-assignment').click();
  const base = await clickDownload('save');
  const firstLesson = await clickDownload('publish');
  const first = progress(firstLesson, 1);
  await loc('issue-assignment').click();
  const siblingId = await loc('assignment').inputValue();
  const sibling = progress(firstLesson, 2, siblingId);

  await loc('name').fill('Revised edition');
  await loc('replacement').setInputFiles(upload('revised.json', study(7)));
  await loc('status').filter({ hasText: 'Choose the material again' }).waitFor();
  await loc('select').click();
  const target = await clickDownload('save');
  const revised = progress(await clickDownload('publish'), 3);
  await page.locator('[data-course="updates"]').click();
  const delta = await download(() =>
    loc('delta-base').setInputFiles(upload('base.banora-course', base)),
  );
  const deltaFile = upload('update.banora-delta', delta);
  let unexpected = false;
  const markDownload = () => {
    unexpected = true;
  };
  page.on('download', markDownload);
  await loc('delta-files').setInputFiles([upload('wrong.banora-course', target), deltaFile]);
  await loc('status').filter({ hasText: 'requires a different base manifest' }).waitFor();
  page.off('download', markDownload);
  if (unexpected) throw Error('Wrong base produced a download');
  const restored = await download(() =>
    loc('delta-files').setInputFiles([deltaFile, upload('base.banora-course', base)]),
  );
  if (!target.equals(restored)) throw Error('Course reconstruction differs from the saved target');
  if ((await loc('name').inputValue()) !== 'Revised edition')
    throw Error('Apply changed the active draft');

  await loc('results').locator('summary').click();
  await loc('results-assignment-files').setInputFiles([
    upload('first.banora-course', base),
    upload('sibling.banora-course', base),
    upload('revised.banora-course', restored),
  ]);
  await loc('results-assignment-inputs').locator('input').nth(1).fill(siblingId);
  await loc('results-name').fill('First learner');
  await loc('results-add').click();
  await loc('results-files').setInputFiles([
    upload('first.json', first),
    upload('same-replica.json', first),
    upload('sibling.json', sibling),
    upload('revised.json', revised),
  ]);
  await loc('results-assignment-run').click();
  await loc('results-assignment-comparisons')
    .getByText(/Correct 1.*Correct 2.*Correct 3/s)
    .waitFor();
  const report = JSON.parse(await clickDownload('results-assignment-download'));
  if (
    report.schemaVersion !== 'banora.assignment-results/v1' ||
    JSON.stringify(report.learners[0].results.map(([cell]) => cell.correct)) !== '[1,2,3]' ||
    JSON.stringify(report.comparisons[0].grading.map(({ entries }) => entries.length)) !== '[2,1]'
  )
    throw Error('Assignments, duplicate replicas, or changed grading were combined incorrectly');
  if (mode === 'incremental') {
    const remove = loc('results-uploads').locator('button');
    await remove.nth(2).click();
    if (await loc('results-assignment-download').isEnabled())
      throw Error('Stale comparison after removal');
    await loc('results-assignment-run').click();
    await loc('results-assignment-download').waitFor();
    const reduced = JSON.parse(await clickDownload('results-assignment-download'));
    if (reduced.learners[0].results[1].length || reduced.learners[0].results[0][0].correct !== 1)
      throw Error('Removal crossed assignment scopes');
    await loc('results-files').setInputFiles(upload('sibling.json', sibling));
    await loc('results-assignment-run').click();
    const restored = JSON.parse(await clickDownload('results-assignment-download'));
    if (JSON.stringify(restored.learners[0].results) !== JSON.stringify(report.learners[0].results))
      throw Error('Replacement did not restore counts');
  }
  return 'banora-course-delta-assignments-complete';
};
