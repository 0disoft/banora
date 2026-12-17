// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, _studioControl, launcherUrl) => {
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const loc = (name) => page.locator('#' + name);
  const expectText = (id, text) => loc(id).filter({ hasText: text }).waitFor();
  const assert = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const open = async (name) => {
    await loc('app-menu').click();
    await page.locator(`[data-board-menu-section="${name}"]`).click();
  };
  const download = async (id) => {
    const pending = page.waitForEvent('download');
    await loc(id).click();
    const chunks = [];
    for await (const chunk of await (await pending).createReadStream()) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  };
  const upload = (id, name, text) =>
    loc(id).setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  const waitCommands = async (test) => {
    const deadline = Date.now() + 10000;
    while (!test() && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 20));
    assert(test(), 'Expected KataGo command was not sent');
  };
  const commands = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      const command = JSON.parse(String(payload));
      if (command.id?.startsWith('measure-') || command.terminateId?.startsWith('measure-'))
        commands.push(command);
    }),
  );
  const personal = new URL(launcherUrl).searchParams.has('personal');
  const checks = page.locator('#review-changes input[type=checkbox]');
  const edit = page.locator('#review-practice-list [data-edit]');
  try {
    await page.goto(launcherUrl);
    await loc('language').selectOption('en');
    await upload(
      'file',
      'practice.sgf',
      '(;SZ[9]KM[10.5]GN[Practice source];B[aa];W[bb];B[];W[ee])',
    );
    await expectText('status', 'Opened practice.sgf.');
    await open('review');
    await loc('review-run').click();
    await expectText('review-status', 'Review complete');
    assert((await checks.count()) === 2, 'Expected two practice candidates');
    if (new URL(launcherUrl).searchParams.has('testDrills')) {
      const saved = await download('review-save');
      const mark = await page.locator('#review-win circle').first().elementHandle();
      await loc('review-color').selectOption('black');
      assert(await mark.evaluate((node) => node.isConnected), 'Filtering rebuilt the graph');
      await loc('review-loss').fill('999');
      assert(await loc('review-drill-start').isDisabled(), 'Loss threshold ignored');
      await loc('review-loss').fill('1');
      await loc('review-drill-unfinished').check();
      await loc('review-drill-start').click();
      await expectText('review-drill-title', '1 / 1');
      await loc('review-drill-pass').click();
      await expectText('review-drill-status', 'Pass');
      await loc('review-drill-retry').click();
      assert(await loc('review-drill-reveal').isDisabled(), 'Retry kept the previous move');
      await page.locator('#review-drill-board svg[role="application"]').click();
      await expectText('review-drill-status', 'Your move · E5');
      await loc('review-drill-reveal').click();
      await expectText('review-drill-status', 'Recommendation C7');
      await loc('review-drill-draft').click();
      await loc('review-drill-next').click();
      assert(await checks.first().isChecked(), 'Drill did not queue the draft');
      assert(await loc('review-drill-start').isDisabled(), 'Completed mistake still pending');
      await loc('review-color').selectOption('both');
      await loc('review-drill-unfinished').uncheck();
      await loc('review-drill-start').click();
      await expectText('review-drill-title', '1 / 2');
      await loc('review-drill-pass').click();
      await loc('review-drill-reveal').click();
      await loc('review-drill-next').click();
      await expectText('review-drill-title', '2 / 2');
      await page.keyboard.press('Escape');
      await loc('review-drill-dialog').waitFor({ state: 'hidden' });
      assert((await download('review-save')) === saved, 'Practice changed review archive');
    }
    await checks.nth(0).check();
    await checks.nth(1).check();
    assert(await loc('review-practice-add').isDisabled(), 'Unapproved drafts can be added');
    for (const index of [0, 1]) {
      await edit.nth(index).click();
      await loc('puzzle-author-dialog').waitFor();
      await loc('puzzle-author-name').fill('Reviewed puzzle ' + (index + 1));
      await loc('puzzle-author-study').click();
      assert(await loc('puzzle-author-dialog').isVisible(), 'An ungraded draft was approved');
      await loc('puzzle-author-tree').selectOption('answer-1');
      await loc('puzzle-author-reply').selectOption('answer-2');
      await loc('puzzle-author-tree').selectOption('answer-3');
      await loc('puzzle-author-outcome').selectOption('correct');
      await loc('puzzle-author-study').click();
      await loc('puzzle-author-dialog').waitFor({ state: 'hidden' });
    }
    await loc('review-practice-add').click();
    await expectText('review-practice-status', 'Approved puzzles added');
    assert(
      (await page
        .locator('#review-practice-list li')
        .filter({ hasText: 'Already added' })
        .count()) === 2,
      'Previously attached positions were not recognized',
    );
    const before = await download('review-save');
    await loc('review-position').selectOption('2');
    await expectText('review-selected-loss', 'Recorded move absent from candidates');
    await loc('review-measure').click();
    await expectText('review-selected-loss', 'Restricted KataGo estimate');
    if (personal) {
      await page.locator('#personal-training > summary').click();
      const candidates = page.locator('#training-lines input');
      await candidates.first().waitFor();
      assert(await loc('training-add').isDisabled(), 'Implicit approval');
      await candidates.first().check();
      await loc('training-wrong').check();
      await loc('training-tag').fill('pass mistake');
      await loc('training-add').click();
      await expectText('training-notice', 'Saved for practice');
      await expectText('training-list', 'pass mistake');
      await loc('training-add').click();
      await expectText('training-notice', 'Already saved');
      assert((await page.locator('#training-list li').count()) === 1, 'Duplicate mistake');
      await loc('training-list')
        .getByRole('button', { name: 'Practice', exact: true })
        .first()
        .click();
      await page.locator('#training-dialog [data-puzzle-pass]').click();
      await expectText('training-result', 'Attempt recorded');
      await loc('training-close').click();
      await loc('training-sort').selectOption('failure');
      await loc('training-list').getByRole('button', { name: 'Open source' }).first().click();
      await expectText('move', 'Move 2');
      assert((await download('review-save')) === before, 'Personal training altered the review');
      await page.locator('#personal-training > summary').click();
    }
    const queries = commands.filter(({ allowMoves }) => allowMoves);
    assert(
      queries.length === 2 &&
        queries[0].allowMoves[0].moves[0] === 'pass' &&
        queries[1].allowMoves[0].moves[0] === 'C7' &&
        queries.every((q) => q.komi === 10.5 && q.maxVisits === 64 && q.analyzeTurns[0] === 2),
      'The two restricted requests did not share the correct position and budget',
    );
    const sidecar = await download('review-measures-save');
    assert(JSON.parse(sidecar).entries[0].scoreLoss === 5, 'Wrong restricted estimate');
    assert((await download('review-save')) === before, 'Measurement changed the v1 review');
    await upload('review-file', 'same-review.json', before);
    await expectText('review-status', 'Saved review opened');
    if (new URL(launcherUrl).searchParams.has('testDrills')) {
      await loc('review-drill-unfinished').check();
      await expectText('review-drill-start', '(2)');
    }
    await loc('review-position').selectOption('2');
    await expectText('review-selected-loss', 'Recorded move absent from candidates');
    await upload('review-measures-file', 'estimates.json', sidecar);
    await expectText('review-selected-loss', 'Restricted KataGo estimate');
    await checks.nth(0).check();
    await page.locator('#review-practice-list li').filter({ hasText: 'Already added' }).waitFor();
    await loc('review-measure').click();
    await waitCommands(() => commands.filter(({ allowMoves }) => allowMoves).length === 3);
    await loc('review-cancel').click();
    await expectText('review-status', 'Analysis cancelled');
    await waitCommands(() => commands.some(({ terminateId }) => terminateId));
    assert(
      (await download('review-measures-save')) === sidecar,
      'Cancellation overwrote the verified estimate',
    );

    await open('course');
    await loc('course-name').fill('Practice course');
    await loc('course-current').click();
    await loc('course-chapter').locator('option').first().waitFor({ state: 'attached' });
    await loc('course-select').click();
    const lesson = await download('course-publish');
    const payload = JSON.parse(lesson.match(/id="lesson-data">([^<]*)<\/script>/)[1]);
    assert(
      payload.chapters[0].puzzles.length === 2 &&
        payload.chapters[0].puzzles.every(
          ({ id, title }) => id.startsWith('review-') && title.startsWith('Reviewed puzzle'),
        ),
      'The generated course did not contain the approved drafts',
    );
    await loc('course-close').click();
    await checks.nth(1).check();
    await page.evaluate(() => document.querySelector('#new').click());
    await loc('review-panel').waitFor({ state: 'hidden' });
    assert(
      (await loc('review-practice-list').locator('li').count()) === 0,
      'Practice drafts crossed tabs',
    );
    await upload(
      'file',
      'second-practice.sgf',
      '(;SZ[9]KM[10.5]GN[Second source];B[aa];W[bb];B[];W[ee])',
    );
    await expectText('status', 'Opened second-practice.sgf.');
    await open('review');
    await upload('review-file', 'matching-review.json', before);
    await expectText('review-status', 'Saved review opened');
    if (personal) {
      await loc('review-position').selectOption('2');
      await upload('review-measures-file', 'measurements.json', sidecar);
      await expectText('review-selected-loss', 'Restricted KataGo estimate');
      await page.locator('#personal-training > summary').click();
      await page.locator('#training-lines input').first().check();
      await loc('training-add').click();
      await expectText('training-notice', 'Already saved');
      await loc('review-position').selectOption('0');
      const boxes = page.locator('#training-lines input');
      await boxes.nth(1).waitFor();
      await boxes.first().check();
      await boxes.nth(1).check();
      assert(await loc('training-wrong').isDisabled(), 'Conflicting approval allowed');
      await page.locator('#training-lines select').first().selectOption('3');
      await loc('training-tag').fill('opening');
      await loc('training-add').click();
      await expectText('training-notice', 'Saved for practice');
      await expectText('training-list', 'opening');
      assert(
        (await page.locator('#training-list li').count()) === 2,
        'Missing cross-game exercise',
      );
      await loc('training-sort').selectOption('failure');
      assert(
        (await page.locator('#training-list li').first().textContent()).includes('pass mistake'),
        'Recent failure not retained',
      );
      await page.locator('#personal-training > summary').click();
    }

    await checks.nth(0).check();
    await edit.first().click();
    await loc('puzzle-author-dialog').waitFor();
    await loc('puzzle-author-tree').selectOption('answer-1');
    await loc('puzzle-author-reply').selectOption('answer-2');
    await loc('puzzle-author-tree').selectOption('answer-3');
    await loc('puzzle-author-outcome').selectOption('correct');
    await loc('puzzle-author-study').click();
    await loc('puzzle-author-dialog').waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...args) {
        if (message?.kind === 'save') {
          Worker.prototype.postMessage = send;
          window.delayedPracticeSave = true;
          setTimeout(() => send.call(this, message, ...args), 750);
          return;
        }
        return send.call(this, message, ...args);
      };
    });
    await loc('review-practice-add').click();
    await page.waitForFunction(() => window.delayedPracticeSave);
    await loc('board-tab-1').click();
    await loc('review-panel').waitFor({ state: 'hidden' });
    assert(
      (await loc('review-practice-list').locator('li').count()) === 0,
      'The old practice job survived its tab activation',
    );
    await loc('board-tab-2').click();
    await open('study');
    assert(
      (await page.locator('#study-puzzles li').count()) === 0,
      'The delayed practice batch was committed after switching tabs',
    );
    if (personal) {
      await page.reload();
      await upload('file', 'practice.sgf', '(;SZ[9]KM[6.5]GN[Changed];B[aa])');
      await expectText('status', 'Opened practice.sgf.');
      await open('review');
      await page.locator('#personal-training > summary').click();
      await expectText('training-list', 'Source mismatch');
      assert(
        (await page.locator('#training-list li').count()) === 2,
        'Training did not survive reload',
      );
      const first = page.locator('#training-list li').filter({ hasText: 'pass mistake' });
      page.once('dialog', (d) => d.accept());
      await first.getByRole('button', { name: 'Delete' }).click();
      await first.waitFor({ state: 'detached' });
      assert((await page.locator('#training-list li').count()) === 1, 'Wrong training deletion');
      await loc('training-list').getByRole('button', { name: 'Open source' }).click();
      await expectText('status', 'Opened second-practice.sgf.');
      assert(
        (await loc('game-name').textContent()) === 'Second source',
        'Wrong saved source opened',
      );
    }
    assert(!errors.length, errors.join(', '));
    return 'banora-review-practice-complete';
  } catch (error) {
    const snapshot = await page.evaluate(() =>
      Object.fromEntries(
        ['review-status', 'review-practice-status', 'puzzle-author-status', 'course-status'].map(
          (id) => [id, document.getElementById(id)?.textContent],
        ),
      ),
    );
    throw Error(error.message + ' · ' + JSON.stringify({ snapshot, commands, errors }), {
      cause: error,
    });
  } finally {
    await context.close();
  }
};
