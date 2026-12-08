// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page) => {
  const assert = (value, reason) => {
    if (!value) throw Error(reason);
  };
  const loc = (id) => page.locator('#course-' + id);
  const results = (id) => loc('results-' + id);
  const file = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  const read = async (download) => {
    const parts = [];
    for await (const part of await download.createReadStream()) parts.push(part);
    return Buffer.concat(parts).toString();
  };
  const download = async (button) => {
    const pending = page.waitForEvent('download');
    await button.click();
    return read(await pending);
  };
  const puzzle = (id) =>
    JSON.stringify({
      schemaVersion: 'banora.puzzle/v1',
      id,
      title: id,
      prompt: 'Pass.',
      sgf: '(;SZ[5])',
      tree: { id: 'root', children: [{ id: 'pass', move: null, result: 'correct' }] },
    });
  const sgf = '(;SZ[5])';
  const study = JSON.stringify({
    schemaVersion: 'banora.study-project/v1',
    title: 'Lesson source',
    checkpoint: {
      schemaVersion: 'banora.checkpoint/v1',
      sgf,
      baselineSgf: sgf,
      rules: { suicide: 'forbid', ko: 'simple', passStones: false },
      selection: { gameIndex: 0, path: [] },
    },
    positions: [],
    puzzles: ['Pass', 'Revised', 'New'].map(puzzle),
  });
  const open = async () => {
    await page.locator('#language').selectOption('en');
    await page.locator('#app-menu').click();
    await page.locator('[data-board-menu-section="course"]').click();
  };
  await open();
  await loc('name').fill('Teacher class');
  await loc('studies').setInputFiles(file('study.json', study));
  await loc('select').click();
  const publicationMode = (await loc('assignment').count()) > 0;
  if (publicationMode) await loc('issue-assignment').click();
  const html = await download(loc('publish'));
  const learning = JSON.parse(html.match(/id="lesson-learning">([^<]*)</)[1]);
  const lesson = JSON.parse(html.match(/id="lesson-data">([^<]*)</)[1]);
  const chapter = lesson.chapters[0].id;
  const publication = learning.publication;
  const scopeOf = ({ courseId, editionId, assignmentId }) =>
    `publication:${courseId}:${editionId}:${assignmentId ?? 'practice'}`;
  const backup = (version, correct, scope = learning.lineage, identity = publication) =>
    JSON.stringify({
      schemaVersion: 'banora.lesson-progress/v' + version,
      course: version === 3 ? scopeOf(identity) : scope,
      ...(version === 3 && { publication: identity }),
      items: [
        ['Pass', learning.fingerprints[0][0]],
        ['Revised', 'a'.repeat(64)],
      ].map(([puzzleId, fingerprint]) => ({
        chapter,
        puzzle: puzzleId,
        fingerprint,
        replicas: [{ id: 'b'.repeat(32), correct, incorrect: 0, hints: 0 }],
      })),
    });
  await loc('results').locator('summary').click();
  const enrollment = async (id) => {
    await results('name').fill(id);
    await results('add').click();
  };
  await enrollment('Student one');
  await results('files').setInputFiles([
    file('v1.json', backup(1, 1)),
    file('v2.json', backup(2, 2)),
    file('duplicate.json', backup(2, 2)),
    file('another.json', backup(2, 5, '9360a4cb-99ec-4f10-aafb-74e1b1b2f4ad')),
    ...(publicationMode
      ? [
          file('assignment.json', backup(3, 7)),
          file(
            'sibling.json',
            backup(3, 99, undefined, {
              ...publication,
              assignmentId: '9360a4cb-99ec-4f10-aafb-74e1b1b2f4ad',
            }),
          ),
        ]
      : []),
  ]);
  await enrollment('Student two');
  await results('files').setInputFiles(file('v1.json', backup(1, 1)));
  await enrollment('Student three');
  await results('run').click();
  await results('puzzles')
    .getByText(/New.*No matching attempts/)
    .waitFor();
  await results('learners').selectOption('Student one');
  await results('puzzles')
    .getByText(publicationMode ? /Pass.*Matched.*Correct 7/ : /Pass.*Matched.*Correct 2/)
    .waitFor();
  await results('puzzles')
    .getByText(
      publicationMode
        ? /Revised.*No matching attempts.*Correct 0/
        : /Revised.*Different grading.*Correct 0/,
    )
    .waitFor();
  await results('submissions').getByText('Other course or edition').waitFor();
  const report = JSON.parse(await download(results('download')));
  assert(
    report.learners.length === 3 &&
      report.learners[1].results[0].correct === (publicationMode ? 0 : 1) &&
      report.learners[2].results.every(({ status }) => status === 'unattempted'),
    'Results mixed learners or dropped an empty learner',
  );
  if (publicationMode) {
    assert(
      report.schemaVersion === 'banora.course-results/v2',
      'The assignment report used the legacy schema',
    );
    assert(
      report.learners[0].historical.correct === 4,
      'Historical work was lost or counted twice',
    );
    await results('submissions').getByText('Other assignment').waitFor();
    await loc('legacy-save').locator('xpath=ancestor::details').locator('summary').click();
  }
  const save = publicationMode ? 'legacy-save' : 'save';
  const portable = JSON.parse(await download(loc(save)));
  await loc('name').fill('Edited class');
  assert(await results('download').isDisabled(), 'The previous report survived an edit');
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (job, ...rest) {
      if (job?.kind === 'course-results') {
        window.heldCourseResults = this;
        return;
      }
      return send.call(this, job, ...rest);
    };
  });
  await results('run').click();
  await page.waitForFunction(() => window.heldCourseResults instanceof Worker);
  await loc('close').click();
  await page.evaluate(
    (value) =>
      window.heldCourseResults.dispatchEvent(
        new MessageEvent('message', { data: { ok: true, value } }),
      ),
    report,
  );
  await open();
  await loc('results').locator('summary').click();
  assert(
    (await results('learners').locator('option').count()) === 0 &&
      (await results('download').isDisabled()),
    'Closing left learner files or applied the delayed result',
  );
  page.once('dialog', (prompt) => prompt.accept());
  delete portable.lineage;
  await loc('file').setInputFiles(file('legacy-course.json', JSON.stringify(portable)));
  await loc('status').filter({ hasText: 'Course opened.' }).waitFor();
  assert(
    !JSON.parse(await download(loc(save))).lineage,
    'Opening an edition-only course changed its scope',
  );
  return 'banora-course-results-complete';
};
