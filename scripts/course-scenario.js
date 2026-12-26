// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page, _studioControl, version) => {
  const verify = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const loc = (id) => page.locator('#' + id);
  const dialog = loc('course-dialog');
  const status = (text) => dialog.getByRole('status').filter({ hasText: text }).waitFor();
  const waitOptions = (count) =>
    page.waitForFunction(
      (size) => document.querySelector('#course-chapter').options.length === size,
      count,
    );
  const escaped = '</script><img id="untrusted-course-mark">';
  const makeStudy = (title, caption, mark) => {
    const sgf =
      '(;FF[4]GM[1]SZ[5]GN[Private teacher title];B[aa]C[' +
      mark +
      '];W[bb]C[Private unselected comment])';
    return JSON.stringify({
      schemaVersion: 'banora.study-project/v1',
      title,
      checkpoint: {
        schemaVersion: 'banora.checkpoint/v1',
        sgf,
        baselineSgf: sgf,
        rules: { suicide: 'forbid', ko: 'simple', passStones: false },
        selection: { gameIndex: 0, path: [0] },
      },
      positions: [
        { target: { gameIndex: 0, path: [0] }, caption },
        { target: { gameIndex: 0, path: [0, 0] }, caption: 'Private unselected position' },
      ],
      puzzles: [
        JSON.stringify({
          schemaVersion: 'banora.puzzle/v1',
          id: 'same-puzzle',
          title: 'Solved by pass',
          prompt: 'Pass.',
          sgf: '(;SZ[5])',
          tree: {
            id: 'root',
            children: [{ id: 'answer', move: null, result: 'correct' }],
          },
        }),
      ],
    });
  };
  const sourceA = makeStudy('First source', 'First diagram', 'First comment');
  const sourceB = makeStudy('Second source', 'Old diagram', 'Old comment');
  const sourceC = makeStudy('Replacement source', escaped, escaped);
  const file = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  const downloaded = async (id) => {
    const pending = page.waitForEvent('download');
    await loc(id).click();
    return pending;
  };
  const readDownload = async (download) => {
    const parts = [];
    for await (const part of await download.createReadStream()) parts.push(part);
    return Buffer.concat(parts).toString('utf8');
  };
  let learner;
  let progressCheck;
  const errors = [];
  const remote = [];
  try {
    await loc('language').selectOption('en');
    const gameTitleBefore = await loc('game-name').textContent();
    await loc('app-menu').click();
    await page.locator('[data-board-menu-section="study"]').click();
    await loc('study-name').fill('Current board source');
    await loc('study-pin').click();
    await loc('study-close').click();
    await loc('app-menu').click();
    await page.locator('[data-board-menu-section="course"]').click();
    await dialog.waitFor();
    await loc('course-name').fill('Offline class');
    await loc('course-current').click();
    await waitOptions(1);
    verify(
      (await loc('course-chapter').locator('option').textContent()).includes(
        'Current board source',
      ) && (await loc('course-positions').locator('input').count()) === 1,
      'The current board study lost its saved position',
    );
    await loc('course-remove').click();
    await loc('course-studies').setInputFiles([
      file('first.json', sourceA),
      file('second.json', sourceB),
    ]);
    await waitOptions(2);
    await status('Choose the material');
    await loc('course-chapter').selectOption({ index: 0 });
    await loc('course-positions').getByText('First diagram').click();
    await loc('course-puzzles').getByText('Solved by pass').click();
    await loc('course-chapter').selectOption({ index: 1 });
    await loc('course-select').click();
    await loc('course-replacement').setInputFiles(file('replacement.json', sourceC));
    await status('Choose the material again');
    verify(
      (await loc('course-material').locator('input:checked').count()) === 0,
      'Replacing the source kept stale selections',
    );
    verify(
      await loc('course-publish').isDisabled(),
      'Publishing omitted an unselected chapter silently',
    );
    await loc('course-positions').getByText(escaped, { exact: true }).click();
    await loc('course-puzzles').getByText('Solved by pass').click();
    await loc('course-up').click();
    const currentFormat = (await loc('course-legacy-save').count()) > 0;
    if (currentFormat)
      await loc('course-legacy-save').locator('xpath=ancestor::details').locator('summary').click();
    const saved = await readDownload(
      await downloaded(currentFormat ? 'course-legacy-save' : 'course-save'),
    );
    const course = JSON.parse(saved);
    verify(
      course.chapters[0].title === 'Replacement source' &&
        course.chapters[0].source === sourceC &&
        course.chapters[1].source === sourceA &&
        course.chapters.every((chapter) => chapter.positions.join(',') === '0'),
      'Download lost the new source, exact native study or chapter order',
    );
    const extracted = await readDownload(await downloaded('course-source'));
    verify(extracted === sourceC, 'Chapter study export changed the source');
    if (currentFormat) page.once('dialog', (prompt) => prompt.accept());
    await loc('course-file').setInputFiles(file('course.banora-course.json', saved));
    await status('Course opened');
    verify(
      (await loc('course-chapter').locator('option').count()) === 2 &&
        (await loc('course-dialog').locator('img').count()) === 0 &&
        (await loc('game-name').textContent()) === gameTitleBefore,
      'Course open modified the board or interpreted authored text as markup',
    );

    const offline = await downloaded('course-publish');
    const html = await readDownload(offline);
    verify(
      !html.includes('Private teacher title') &&
        !html.includes('Private unselected') &&
        !html.includes(escaped),
      'Standalone export included unselected teacher data or active markup',
    );
    const output = (await offline.path()).replace(/[/\\][^/\\]+$/, '/banora-offline-course.html');
    await offline.saveAs(output);
    const fileUrl = 'file:///' + output.replaceAll('\\', '/').replace(/^\/+/, '');
    learner = await page.context().newPage();
    learner.setDefaultTimeout(12_000);
    learner.on('pageerror', (error) => errors.push(error.message));
    learner.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await learner.route(/^https?:\/\//, (route) => {
      remote.push(route.request().url());
      return route.abort();
    });
    await learner.setViewportSize({ width: 360, height: 760 });
    await learner.goto(fileUrl);
    const lesson = (id) => learner.locator('#lesson-' + id);
    const assertProgress = (step, value) => {
      progressCheck = { step, expected: value };
      return learner.waitForFunction(
        (expected) => document.getElementById('lesson-score')?.textContent.includes(expected),
        value,
      );
    };
    await lesson('display').locator('.banora-viewer').waitFor();
    verify(
      (await lesson('comment').textContent()) === escaped &&
        (await learner.locator('#untrusted-course-mark').count()) === 0,
      'Offline diagram lost the comment text or created markup',
    );
    await lesson('item').selectOption({ index: 1 });
    await assertProgress('Open the first chapter puzzle', 'Solved 0');
    await learner.locator('[data-puzzle-pass]').click();
    await assertProgress('Solve the first chapter puzzle by passing', 'Solved 1');
    await lesson('chapter').selectOption({ index: 1 });
    await lesson('item').selectOption({ index: 1 });
    await assertProgress('Open the separate puzzle in the second chapter', 'Solved 0');
    await learner.reload();
    await lesson('item').selectOption({ index: 1 });
    await assertProgress('Reopen the downloaded lesson', 'Solved 1');
    await loc('course-name').fill('Offline class revised');
    const revised = await downloaded('course-publish');
    await revised.saveAs(output);
    await learner.reload();
    await learner.getByRole('heading', { name: 'Offline class revised' }).waitFor();
    await lesson('item').selectOption({ index: 1 });
    await assertProgress(
      'Open the revised lesson',
      !currentFormat && (await lesson('progress-export').count()) ? 'Solved 1' : 'Solved 0',
    );
    if (version === 'batch') {
      const binary = async (download) => {
        const chunks = [];
        for await (const part of await download.createReadStream()) chunks.push(part);
        return Buffer.concat(chunks);
      };
      const base = await binary(await downloaded('course-save'));
      await page.locator('[data-course="trackSource"]').click();
      await loc('course-track-input').setInputFiles(file('base.banora-course', base));
      await loc('course-track-data').waitFor();
      const inputs = [];
      for (let i = 0; i < 2; i++) {
        await loc('course-linked-source').selectOption({ index: i });
        const cp = JSON.parse(await readDownload(await downloaded('course-extract-source')));
        const revisionId = 'revised' + i;
        cp.revisions.push({
          baseRevision: cp.revisionId,
          ...(cp.schemaVersion === 'banora.checkpoint/v3' && {
            parentRevisionIds: [cp.revisionId],
          }),
          revisionId,
          transactionId: 'edit' + i,
          operations: [{ op: 'comment', text: 'Teacher revision ' + i }],
        });
        cp.revisionId = revisionId;
        inputs.push(file('source' + i + '.json', JSON.stringify(cp)));
      }
      await loc('course-refresh-input').setInputFiles(inputs.reverse());
      await loc('course-update-info').filter({ hasText: 'revised0' }).waitFor();
      verify(
        (await loc('course-update-info').textContent()).includes('revised1'),
        'Batch omitted a revision',
      );
      await loc('course-linked-source').selectOption({ index: 0 });
      verify(
        !(await loc('course-save-update').isDisabled()),
        'Changing the inspected source discarded the batch',
      );
      const candidate = await binary(await downloaded('course-save-edition'));
      const delta = await binary(await downloaded('course-save-update'));
      const applied = page.waitForEvent('download');
      await loc('course-delta-files').setInputFiles([
        file('base.banora-course', base),
        file('changes.banora-delta', delta),
      ]);
      verify(
        candidate.equals(await binary(await applied)),
        'Replayed edition differs from reviewed candidate',
      );
      await loc('course-name').fill('Another publication');
      await downloaded('course-publish');
      await loc('course-tracking-changed').waitFor();
      verify(
        (await loc('course-save-update').isDisabled()) &&
          !(await loc('course-update-info').textContent()),
        'Publication change left old impact available',
      );
      await loc('course-track-input').setInputFiles(file('base.banora-course', base));
      await loc('course-track-data').waitFor();
      await loc('course-refresh-input').setInputFiles(inputs);
      await loc('course-update-info').filter({ hasText: 'revised1' }).waitFor();
      await loc('course-refresh-input').setInputFiles([
        inputs[0],
        file('duplicate.json', inputs[0].buffer),
      ]);
      await loc('course-status').filter({ hasText: 'Could not' }).waitFor();
      verify(
        (await loc('course-save-update').isDisabled()) &&
          !(await loc('course-update-info').textContent()),
        'Rejected update retained a stale candidate',
      );
    }
    verify(!remote.length && !errors.length, JSON.stringify({ remote, errors }));
    await learner.close();
    await loc('course-close').click();
    return 'banora-course-complete';
  } catch (error) {
    throw Error(
      error.message +
        ' · ' +
        JSON.stringify({
          status: await loc('course-status')
            .textContent()
            .catch(() => ''),
          chapters: await loc('course-chapter').locator('option').allTextContents(),
          progressCheck,
          learner: learner
            ? await learner
                .locator('body')
                .innerText()
                .catch(() => '')
            : '',
          errors,
          remote,
        }),
      { cause: error },
    );
  }
};
