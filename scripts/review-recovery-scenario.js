// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, _studioControl, launcherUrl) => {
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const queries = [];
  const probes = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('websocket', (socket) => {
    socket.on('framesent', ({ payload }) => {
      const query = JSON.parse(String(payload));
      if (query.id.startsWith('review-')) queries.push(query);
      if (query.id.startsWith('probe-')) probes.push(query);
    });
  });
  const verify = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const loc = (id) => page.locator(`#${id}`);
  const wait = (id, text) =>
    page.waitForFunction(
      ([key, expected]) => document.getElementById(key)?.textContent.includes(expected),
      [id, text],
    );
  const open = async () => {
    await loc('app-menu').click();
    await page.locator('[data-board-menu-section="review"]').click();
    await loc('review-panel').waitFor({ state: 'visible' });
  };
  const sgf = (komi, title) =>
    `(;SZ[9]KM[${komi}]GN[${title}];B[aa];W[bb];B[cc];W[dd];B[ee];W[ff])`;
  const upload = async (name, komi, title) => {
    await loc('file').setInputFiles({
      name,
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from(sgf(komi, title)),
    });
    await wait('status', `Opened ${name}.`);
  };
  try {
    await page.goto(launcherUrl);
    await loc('language').selectOption('en');
    await upload('saved.sgf', 7.5, 'Saved review');
    await open();
    await loc('review-probe').click();
    await wait('review-status', 'Local KataGo analyzed this position');
    verify(
      probes.length === 1 &&
        probes[0].maxVisits === 4 &&
        probes[0].komi === 7.5 &&
        queries.length === 0,
      'The probe changed the review or ignored the current context',
    );
    await loc('review-run').click();
    await wait('review-count', '4 / 7');
    await wait('review-storage-status', 'Review progress saved');
    await loc('review-color').selectOption('white');
    verify(
      (await loc('review-changes').locator('button').count()) === 0,
      'The color filter included Black',
    );
    await wait('review-unscored', 'Loss unavailable');
    await loc('review-color').selectOption('black');
    await loc('review-loss').fill('5');
    verify(
      (await loc('review-changes').locator('button').count()) === 0,
      'The loss filter ignored the threshold',
    );
    await loc('review-loss').fill('3');
    await loc('review-changes').getByRole('button', { name: 'Black · 1 · −4' }).click();
    verify(
      (await loc('review-position').inputValue()) === '0',
      'The mistake did not select the preceding position',
    );
    await loc('review-author').click();
    await loc('puzzle-author-tree').waitFor({ state: 'visible' });
    verify(
      (await loc('puzzle-author-tree').getByRole('option', { name: /pass/i }).count()) === 1 &&
        (await loc('puzzle-author-outcome').inputValue()) === 'continue',
      'The suggested PV did not become an ungraded draft',
    );
    await loc('puzzle-author-close').click();
    verify(queries.length === 6, 'Expected two pending requests during browser reload');
    await page.reload();
    await open();
    await loc('review-restore').click();
    await wait('review-status', 'Local review restored');
    verify(
      (await loc('review-count').textContent()) === '4 / 7' &&
        (await loc('game-name').textContent()).includes('Saved review') &&
        queries.length === 6,
      'Reload did not restore the SGF and four committed results in a paused state',
    );
    await loc('review-run').click();
    await wait('review-status', 'Review complete');
    await wait('review-storage-status', 'Review progress saved');
    verify(
      JSON.stringify(
        queries
          .slice(6)
          .map((query) => query.moves.length)
          .sort(),
      ) === '[4,5,6]',
      'Resume repeated completed positions or skipped unfinished ones',
    );

    await loc('review-close').click();
    await loc('new').click();
    await upload('stopped.sgf', 9.5, 'Stopped review');
    await open();
    await loc('review-run').click();
    await wait('review-status', 'The engine stopped');
    await wait('review-storage-status', 'Review progress saved');
    const stopped = queries.length;
    await page.reload();
    await open();
    await loc('review-restore').click();
    await wait('review-status', 'Local review restored');
    verify(
      (await loc('game-name').textContent()).includes('Stopped review') &&
        parseInt(await loc('review-count').textContent(), 10) >= 3 &&
        queries.length === stopped,
      'An engine exit did not preserve the last committed results',
    );

    const second = await context.newPage();
    await second.goto(launcherUrl);
    await second.locator('#file').setInputFiles({
      name: 'newest.sgf',
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from(sgf(7.5, 'Newest review')),
    });
    await second.getByText('Opened newest.sgf.', { exact: true }).waitFor();
    await second.locator('#app-menu').click();
    await second.locator('[data-board-menu-section="review"]').click();
    await second.locator('#review-run').click();
    await second.getByText('Review complete.', { exact: true }).waitFor();
    await second.getByText('Review progress saved on this browser.', { exact: true }).waitFor();
    await second.close();
    const { origin } = new URL(launcherUrl);
    const deadline = Date.now() + 10_000;
    for (;;) {
      const response = await page.request.get(origin + '/__banora/katago', {
        headers: { Origin: origin },
      });
      if (response.status() === 426) break;
      verify(Date.now() < deadline, 'The second window did not release the engine');
      await new Promise((done) => setTimeout(done, 50));
    }
    if (await loc('review-saved-jobs').count()) {
      await loc('review-close').click();
      await open();
      await loc('review-saved-jobs')
        .locator('option')
        .filter({ hasText: 'newest.sgf' })
        .waitFor({ state: 'attached' });
      verify(
        (await loc('review-saved-jobs').locator('option').allTextContents()).some((caption) =>
          caption.includes('stopped.sgf'),
        ),
        'Another job replaced the stopped review',
      );
      await loc('review-restore').click();
      await wait('review-status', 'Local review restored');
      await wait('game-name', 'Newest review');
      await wait('review-count', '7 / 7');
      verify(
        (await loc('game-name').textContent()).includes('Newest review') &&
          (await loc('review-count').textContent()) === '7 / 7',
        'Latest review was not restored',
      );
      verify(!errors.length, errors.join(', '));
      return 'banora-review-recovery-complete';
    }
    await loc('review-run').click();
    await wait('review-storage-status', 'Another window updated the saved review');
    await wait('review-status', 'The engine stopped');
    await loc('review-restore').click();
    await wait('review-status', 'Local review restored');
    verify(
      (await loc('game-name').textContent()).includes('Newest review') &&
        (await loc('review-count').textContent()) === '7 / 7',
      'A stale writer replaced the newer window’s local review',
    );
    verify(!errors.length, errors.join(', '));
    return 'banora-review-recovery-complete';
  } catch (error) {
    throw Error(
      `${error.message} · ${JSON.stringify({
        queries: queries.map(({ komi, moves }) => [komi, moves.length]),
        status: await loc('review-status')
          .textContent()
          .catch(() => ''),
        storage: await loc('review-storage-status')
          .textContent()
          .catch(() => ''),
        count: await loc('review-count')
          .textContent()
          .catch(() => ''),
        errors,
      })}`,
      { cause: error },
    );
  } finally {
    await context.close();
  }
};
