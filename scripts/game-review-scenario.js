// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, _studioControl, launcherUrl) => {
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const queries = [];
  const wire = [];
  const terminates = [];
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('websocket', (socket) => {
    socket.on('framesent', ({ payload }) => {
      const command = JSON.parse(String(payload));
      if (wire.length < 20) wire.push(command.action ?? command.id);
      if (command.action === 'terminate') terminates.push(command.terminateId);
      if (command.id.startsWith('review-')) queries.push(command);
    });
  });
  const verify = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const wait = async (condition, message) => {
    const deadline = Date.now() + 12_000;
    while (!condition() && Date.now() < deadline) await new Promise((done) => setTimeout(done, 20));
    verify(condition(), message);
  };
  const loc = (id) => page.locator(`#${id}`);
  const upload = async (name, sgf) => {
    await loc('file').setInputFiles({
      name,
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from(sgf),
    });
    await page.waitForFunction(
      (value) => document.querySelector('#status').textContent === `Opened ${value}.`,
      name,
    );
  };
  const open = async () => {
    await loc('app-menu').click();
    await page.locator('[data-board-menu-section="review"]').click();
    await loc('review-panel').waitFor({ state: 'visible' });
  };
  const status = (contains) =>
    page.waitForFunction(
      (needle) => document.querySelector('#review-status').textContent.includes(needle),
      contains,
    );
  try {
    await page.goto(launcherUrl);
    await loc('language').selectOption('en');
    const moves = Array.from(
      { length: 100 },
      (_, i) => `;B[];W[${String.fromCharCode(97 + (i % 19), 97 + Math.floor(i / 19))}]`,
    ).join('');
    await upload('review.sgf', `(;SZ[19]KM[6.5]GN[Long review]${moves})`);
    await open();
    await loc('review-run').click();
    await wait(() => queries.length === 6, 'Expected four complete and two pending positions');
    await loc('review-cancel').click();
    await wait(
      () => queries.slice(4).every(({ id }) => terminates.includes(id)),
      'Missing scoped termination',
    );
    verify(
      (await loc('review-count').textContent()) === '4 / 201',
      'Late results changed the review',
    );
    const download = page.waitForEvent('download');
    await loc('review-save').click();
    const saved = await download;
    const chunks = [];
    for await (const chunk of await saved.createReadStream()) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    const archive = JSON.parse(buffer.toString('utf8'));
    verify(
      archive.schemaVersion === 'banora.analysis-review/v1' &&
        archive.rows.filter((row) => row.result).length === 4 &&
        archive.limits.maxVisits === 256 &&
        archive.engine.modelSha256 === 'b'.repeat(64),
      'Downloaded review lost results, visits, or engine provenance',
    );
    await loc('review-close').click();
    await loc('comment').fill('Annotated after export');
    await loc('comment').blur();
    await open();
    await loc('review-file').setInputFiles({
      name: saved.suggestedFilename(),
      mimeType: 'application/json',
      buffer,
    });
    await status('Saved review opened');
    verify(queries.length === 6, 'Opening an archive re-ran the engine');
    await loc('review-position').selectOption('2');
    await page.locator('#review-detail [data-analysis-candidates] tbody tr').first().waitFor();
    verify(
      (await loc('move').textContent()) === 'Move 2',
      'Timeline jumped to the wrong record node',
    );
    verify(
      (await loc('review-metrics').textContent()).includes('6.7'),
      'Wrong saved result selected',
    );
    if (new URL(launcherUrl).searchParams.has('previewControls')) {
      const seek = loc('review-seek');
      verify(
        (await seek.inputValue()) === '2' &&
          (await seek.getAttribute('aria-valuetext')).includes('Before move 3'),
        'Missing pre-move context',
      );
      const path = await page.locator('#review-win path').elementHandle();
      const point = await page.locator('#review-win circle[data-index="2"]').elementHandle();
      await seek.press('ArrowLeft');
      verify(
        (await loc('review-position').inputValue()) === '1',
        'Keyboard missed preceding position',
      );
      await seek.press('ArrowRight');
      verify(
        (await loc('review-position').inputValue()) === '2' &&
          (await point.evaluate((e) => e.isConnected && e.getAttribute('r') === '4')) &&
          (await path.evaluate((e) => e.isConnected)),
        'Selection rebuilt the graph or lost the active mark',
      );
      await page.locator('#review-detail [data-analysis-candidates] tbody tr').first().waitFor();
    }
    if (new URL(launcherUrl).searchParams.has('passInputs')) {
      const candidates = page.locator('#review-detail [data-analysis-candidates] tbody tr');
      const original = await candidates.allTextContents();
      await loc('next').click();
      verify(await loc('review-detail').isHidden(), 'Saved candidates followed a different node');
      await loc('previous').click();
      verify((await loc('move').textContent()) === 'Move 2', 'Did not return to the reviewed node');
      verify((await loc('review-position').inputValue()) === '2', 'Review selection changed');
      await candidates.first().waitFor({ timeout: 3000 });
      verify(
        JSON.stringify(await candidates.allTextContents()) === JSON.stringify(original),
        'Navigation changed the saved candidates',
      );
      verify(queries.length === 6, 'Navigation re-ran the engine');
    }
    await loc('review-win').scrollIntoViewIfNeeded();
    const circle = await page.locator('#review-win circle[data-index="0"]').boundingBox();
    await page.mouse.click(circle.x + circle.width / 2, circle.y + circle.height / 2);
    verify(
      (await loc('comment').inputValue()) === 'Annotated after export',
      'Review changed authored text',
    );
    await loc('review-run').click();
    await status('Some positions failed');
    verify(
      (await loc('review-count').textContent()) === '200 / 201',
      'The failed row was not isolated',
    );
    const resumed = queries.slice(6);
    verify(
      resumed.length === 197 && resumed.every((query) => query.moves.length >= 4),
      'Resuming repeated results already present in the archive',
    );
    const checkRetry = new URL(launcherUrl).searchParams.has('passInputs');
    if (checkRetry) {
      await loc('review-position').selectOption('130');
      verify(await loc('review-detail').isHidden(), 'Failed position retained candidates');
    }
    await loc('review-run').click();
    await status('Review complete');
    verify(
      queries.length === 204 &&
        queries.at(-1).moves.length === 130 &&
        (await loc('review-count').textContent()) === '201 / 201',
      'Retry did not process only the previously failed row',
    );
    if (checkRetry) {
      verify((await loc('review-position').inputValue()) === '130', 'Retry changed selection');
      verify(await loc('review-metrics').textContent(), 'Missing retry metrics');
      verify(await loc('review-detail').isVisible(), 'Missing candidates after retry');
      await page.locator('#review-detail [data-analysis-candidates] tbody tr').first().waitFor();
    }
    await loc('review-close').click();
    await loc('new').click();
    await upload('pending.sgf', '(;SZ[9]KM[8.5]GN[Pending];B[aa];W[bb])');
    await open();
    await loc('review-run').click();
    await wait(
      () => queries.filter((query) => query.komi === 8.5).length === 2,
      'Pending review did not start',
    );
    await page.locator('[data-close-board="2"]').click();
    await loc('board-tab-2').waitFor({ state: 'detached' });
    await wait(
      () =>
        queries.filter((query) => query.komi === 8.5).every(({ id }) => terminates.includes(id)),
      'Closing the tab did not stop the review',
    );
    verify(
      (await loc('game-name').textContent()) === 'Long review' &&
        (await loc('review-panel').isHidden()) &&
        (await loc('review-count').textContent()) === '',
      'A closed tab applied review state to the destination',
    );
    if (new URL(launcherUrl).searchParams.has('testPlan')) {
      await loc('new').click();
      await upload('budget.sgf', '(;SZ[9]KM[10.5];B[aa];W[bb])');
      await open();
      verify(
        await page.locator('#review-plan [data-plan="help"]').isVisible(),
        'Review conditions must be visible before running',
      );
      await loc('review-depth').selectOption('32');
      await loc('review-reuse').check();
      await loc('review-turn').selectOption('black');
      await loc('review-budget').fill('32');
      if (checkRetry) {
        await loc('review-position').selectOption('0');
        await loc('last').click();
      }
      verify(
        (await loc('review-estimate').textContent()).includes(
          '1 position · up to 32 visits · 1 deferred',
        ),
        'Invalid plan estimate',
      );
      const before = queries.length;
      const forecast = new URL(launcherUrl).searchParams.has('forecast');
      if (forecast) {
        await loc('review-forecast').click();
        await loc('review-requests')
          .filter({ hasText: 'New requests 1 · Reusable 0 · Deferred 1 · Max visits 32' })
          .waitFor();
        verify(queries.length === before, 'Forecast issued a live query');
      }
      await loc('review-run').click();
      await status('Selection complete');
      verify(
        queries.length === before + 1 && queries.at(-1).maxVisits === 32,
        'Quick pass exceeded budget',
      );
      if (checkRetry) {
        verify((await loc('move').textContent()) === 'Move 2', 'Late result moved the board');
        verify(await loc('review-detail').isHidden(), 'Candidates mounted on a different node');
      }
      await loc('review-turn').selectOption('both');
      await loc('review-budget').fill('');
      await loc('review-run').click();
      await status('Review complete');
      verify(queries.length === before + 3, 'Resuming duplicated completed results');
      await loc('review-refine').click();
      verify((await loc('review-list').inputValue()) === '1,2', 'Incorrect loss ranking');
      await loc('review-budget').fill('256');
      await loc('review-run').click();
      await status('Selection complete');
      verify(
        queries.length === before + 4 && queries.at(-1).maxVisits === 256,
        'Refinement depth or budget incorrect',
      );
      if (new URL(launcherUrl).searchParams.has('passInputs')) {
        for (const key of ['budget', 'from', 'to']) {
          const field = loc('review-' + key);
          await field.fill('');
          await field.press('Minus');
          verify(await field.evaluate((el) => el.validity.badInput), 'Expected incomplete ' + key);
          verify(await loc('review-run').isDisabled(), 'Invalid plan allowed execution');
          await loc('review-swap').click();
          verify(
            (await loc('review-depth').inputValue()) === '256',
            'Switched with invalid ' + key,
          );
          verify(await field.evaluate((el) => el.validity.badInput), 'Lost incomplete ' + key);
          verify(
            await loc('review-run').isDisabled(),
            'Pass switch silently removed invalid ' + key,
          );
          await field.fill(key === 'budget' ? '256' : '');
          verify(await loc('review-run').isEnabled(), 'Corrected selection still blocked');
        }
      }
      await loc('review-swap').click();
      verify((await loc('review-count').textContent()) === '3 / 3', 'Lost quick review');
      await loc('review-reset').click();
      await loc('review-depth').selectOption('32');
      if (forecast) {
        await loc('review-budget').fill('0');
        await loc('review-forecast').click();
        await loc('review-requests')
          .filter({ hasText: 'New requests 0 · Reusable 3 · Deferred 0 · Max visits 0' })
          .waitFor();
        verify(queries.length === before + 4, 'Forecast charged cached work');
      }
      await loc('review-run').click();
      await status('Review complete');
      verify(
        queries.length === before + 4 &&
          (await loc('review-estimate').textContent()).includes('3 reused'),
        'Cache miss',
      );
      await loc('review-position').selectOption('0');
      verify(
        (await loc('review-metrics').textContent()).includes('32 visits · Cache'),
        'Cache attribution missing',
      );
      await loc('review-clear-cache').click();
      verify(
        (await loc('review-estimate').textContent()).includes('0 cached'),
        'Cache not cleared',
      );
    }
    verify(!pageErrors.length, pageErrors.join(', '));
    return 'banora-game-review-complete';
  } catch (error) {
    const snapshot = await page.evaluate(() => ({
      status: document.querySelector('#review-status')?.textContent,
      count: document.querySelector('#review-count')?.textContent,
    }));
    throw Error(
      `${error.message} · ${JSON.stringify({ ...snapshot, queries: queries.length, wire, pageErrors })}`,
      { cause: error },
    );
  } finally {
    await context.close();
  }
};
