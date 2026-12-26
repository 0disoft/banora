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
  if (mode === 'growth') {
    await loc('results-files').evaluate((input) => {
      input.addEventListener(
        'change',
        () => {
          const file = input.files[0];
          Object.defineProperty(file, 'arrayBuffer', {
            configurable: true,
            value: async () => {
              throw new DOMException('Read interrupted', 'NotReadableError');
            },
          });
          input.addEventListener(
            'restore-read',
            () => {
              delete file.arrayBuffer;
            },
            { once: true },
          );
        },
        { once: true, capture: true },
      );
    });
  }
  await loc('results-files').setInputFiles([
    upload('first.json', first),
    upload('same-replica.json', first),
    upload('sibling.json', sibling),
    upload('revised.json', revised),
  ]);
  if (mode === 'growth') {
    const retry = upload('first.json', first);
    try {
      await loc('roster-files').setInputFiles(retry);
      await loc('roster-status').filter({ hasText: 'Check the roster' }).waitFor();
    } finally {
      await loc('results-files').dispatchEvent('restore-read');
    }
    await loc('roster-files').setInputFiles(retry);
    const duplicate = loc('roster-preview')
      .getByText(/Duplicate content/)
      .locator('select');
    if ((await duplicate.inputValue()) !== '')
      throw Error('Retry must skip an existing duplicate after read recovery');
  }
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
  if (mode === 'incremental' || mode === 'class' || mode === 'growth') {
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
  if (mode === 'class' || mode === 'growth') {
    await loc('results-uploads')
      .getByText(/Duplicate content/)
      .waitFor();
    const roster = await clickDownload('roster-save');
    if (roster.toString().includes('replicas')) throw Error('Roster contains progress');
    await loc('results-remove').click();
    await loc('roster-input').setInputFiles(upload('roster.json', roster));
    await loc('roster-status').filter({ hasText: 'Roster merged' }).waitFor();
    await loc('roster-files').setInputFiles([
      upload('first.json', first),
      upload('same-replica.json', first),
      upload('revised.json', revised),
      upload('sibling.json', sibling),
    ]);
    const matches = loc('roster-preview').locator('select');
    await matches.nth(3).waitFor();
    if (
      (await matches.first().inputValue()) !== 'First learner' ||
      (await matches.nth(1).inputValue()) !== '' ||
      (await loc('results-uploads').locator('li').count())
    )
      throw Error('File matching must be reviewed before attaching');
    await loc('roster-confirm').click();
    await loc('results-name').fill('No submission');
    await loc('results-add').click();
    await loc('results-assignment-run').click();
    await loc('class-table').getByText('50%').waitFor();
    const stats = JSON.parse(await clickDownload('class-download'));
    const a = stats.assignments[0].puzzles[0],
      b = stats.assignments[2].puzzles[0];
    if (
      a.fingerprint === b.fingerprint ||
      a.correct !== 1 ||
      b.correct !== 3 ||
      a.unattempted !== 1 ||
      a.attemptRate !== 0.5 ||
      a.correctRate !== 1
    )
      throw Error('Incorrect class totals or grading');
    await loc('class-filter').selectOption('incorrect');
    if (!(await loc('class-review').isDisabled())) throw Error('Empty filter published');
    await loc('class-filter').selectOption('unattempted');
    await loc('class-sort').selectOption('unattempted');
    await loc('class-review').click();
    const box = loc('class-selection').locator('input').first();
    await box.uncheck();
    if (!(await loc('class-publish').isDisabled())) throw Error('Approval allowed empty draft');
    await box.check();
    const supplement = await clickDownload('class-publish');
    const learning = JSON.parse(supplement.toString().match(/id="lesson-learning">([^<]*)</)[1]);
    if (
      learning.fingerprints[0][0] !== a.fingerprint ||
      !learning.publication.assignmentId ||
      stats.assignments.some(
        (row) => row.publication.assignmentId === learning.publication.assignmentId,
      ) ||
      learning.publication.courseId !== stats.assignments[0].publication.courseId
    )
      throw Error('Invalid supplement scope');
    if (
      (await loc('name').inputValue()) !== 'Revised edition' ||
      !(await clickDownload('save')).equals(target) ||
      JSON.stringify(JSON.parse(await clickDownload('class-download'))) !== JSON.stringify(stats)
    )
      throw Error('Publishing modified original material or results');
  }
  if (mode === 'growth') {
    await page.locator('#growth > summary').click();
    const growth = JSON.parse(await download(() => page.locator('#growth-download').click()));
    if (
      growth.learner !== 'First learner' ||
      growth.rows.map((r) => r.status).join(',') !== 'baseline,maintained,changed' ||
      growth.rows.some((r) => r.observed !== null)
    )
      throw Error('Growth classification failed');
    const firstScore = JSON.parse(first);
    const item = firstScore.items[0];
    const sidecar = {
      schemaVersion: 'banora.learning-summary/v1',
      publication: firstScore.publication,
      items: [
        {
          key: [item.chapter, item.puzzle, item.fingerprint].join('/'),
          correct: 1,
          incorrect: 0,
          hints: 0,
          independent: 1,
        },
      ],
    };
    const events = page.locator('#growth-events');
    await events.setInputFiles(upload('counts.json', JSON.stringify(sidecar)));
    await page
      .locator('#growth-rows')
      .filter({ hasText: 'Independent / attempts 1 / 1' })
      .waitFor();
    await page.locator('#growth-learner').selectOption('No submission');
    await events.setInputFiles(upload('unmatched.json', JSON.stringify(sidecar)));
    await page.locator('#growth-status').filter({ hasText: 'Rejected' }).waitFor();
    await loc('results-name').fill('Another recipient');
    await loc('results-add').click();
    await loc('results-assignment-run').click();
    await page.locator('#supplements > summary').click();
    const follow = (id) => page.locator('#supplement-' + id);
    if (!(await follow('publish').isDisabled())) throw Error('Published without approval');
    await follow('mode').selectOption('group');
    if ((await follow('target').locator('option').count()) !== 1) throw Error('Missing weak group');
    await follow('mode').selectOption('individual');
    for (const index of [0, 1]) {
      await follow('target').selectOption({ index });
      await follow('queue').click();
    }
    await follow('publish').click();
    const mapping = JSON.parse(await download(() => follow('manifest').click()));
    if (
      mapping.records.length !== 2 ||
      new Set(mapping.records.map((row) => row.publication.assignmentId)).size !== 2
    )
      throw Error('Invalid batch identities');
    for (const [i, row] of mapping.records.entries()) {
      const html = (
        await download(() => follow('output').locator('p button').nth(i).click())
      ).toString();
      const published = JSON.parse(html.match(/id="lesson-learning">([^<]*)</)[1]);
      if (
        row.status !== 'ready' ||
        row.source.assignmentId !== firstScore.publication.assignmentId ||
        row.publication.assignmentId !== published.publication.assignmentId ||
        html.includes('Another recipient') ||
        html.includes('No submission')
      )
        throw Error('Broken batch provenance or privacy');
    }
    if (!(await clickDownload('save')).equals(target)) throw Error('Batch modified original');
  }
  return 'banora-course-delta-assignments-complete';
};
