// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, studioControl, launcherUrl) => {
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const queries = [];
  const terminations = [];
  const replies = [];
  const probes = [];
  let sockets = 0;
  let disconnected = false;
  page.on('websocket', (socket) => {
    sockets++;
    socket.on('framesent', ({ payload }) => {
      const event = JSON.parse(payload);
      if (event.action === 'identify') return;
      if (event.id.startsWith('probe-')) return void probes.push(event);
      (event.action === 'terminate' ? terminations : queries).push(event);
    });
    socket.on('framereceived', ({ payload }) => {
      const reply = JSON.parse(payload);
      if (!reply.type && !reply.id?.startsWith('probe-')) replies.push(reply);
    });
    socket.on('close', () => {
      disconnected = true;
    });
  });
  const check = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const wait = async (condition, message) => {
    const deadline = Date.now() + 10_000;
    while (!condition() && Date.now() < deadline) await new Promise((done) => setTimeout(done, 25));
    check(condition(), message);
  };
  try {
    await page.goto(launcherUrl);
    await page.locator('#board svg').waitFor();
    await page.locator('#new').click();
    await page.locator('#file').setInputFiles({
      name: 'local-engine.sgf',
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from(
        '(;SZ[9]KM[6.5]GN[Local engine];B[aa]C[pick](;W[bb]C[pick])(;W[cc]C[pick]))(;SZ[9]KM[-0.5];B[dd]C[pick])',
      ),
    });
    await page.waitForFunction(
      () => document.querySelector('#game-name').textContent === 'Local engine',
    );
    await studioControl(page, '#search-open', 'search', () => page.locator('#search-open').click());
    await page.locator('#search-field').selectOption('comments');
    await page.locator('#search-query').fill('pick');
    await page.locator('#search-form button[type=submit]').click();
    for (const index of [3, 1, 2]) await page.locator('.search-result input').nth(index).check();
    await page.locator('#batch-analysis-panel summary').click();
    check(
      (await page.locator('#batch-analysis-mode').inputValue()) === 'local' &&
        (await page.locator('#batch-analysis-manual').isHidden()) &&
        sockets === 0,
      'The launcher did not start in opt-in local mode',
    );
    if (await page.locator('#batch-analysis-probe').count()) {
      await page.locator('#batch-analysis-probe').click();
      await page
        .locator('#batch-analysis-connection')
        .filter({ hasText: 'Local KataGo analyzed this position.' })
        .waitFor();
      await page
        .locator('#batch-engine-profile')
        .filter({ hasText: 'Profile Integration' })
        .waitFor();
      check(
        probes.length === 1 && probes[0].maxVisits === 4 && queries.length === 0,
        'Batch diagnosis changed the selected-position queue',
      );
    }

    const start = page.locator('#batch-analysis-start');
    const rows = page.locator('#batch-analysis-results tbody tr');
    await start.click();
    await wait(() => queries.length >= 2, 'Automatic queries did not reach the socket');
    check(queries.length === 2, 'The first two queries should occupy the batch slots');
    await page.locator('#batch-analysis-cancel').click();
    await wait(() => terminations.length >= 2, 'The two queries were not both terminated');
    check(
      terminations.every((event, i) => event.terminateId === queries[i].id),
      'Termination targeted a different batch',
    );
    check(
      (await page.locator('#batch-analysis-results tr[data-status=cancelled]').count()) === 3,
      'Cancelling did not update all three rows',
    );

    await start.click();
    await wait(
      () => replies.length >= 3 || disconnected,
      'The fixture did not return three automatic replies',
    );
    check(!disconnected, 'The local engine disconnected during the batch');
    await page.locator('#batch-analysis-results tr[data-status=ready]').nth(2).waitFor();
    check(
      sockets === 1 &&
        queries.length === 5 &&
        queries
          .slice(2)
          .map((query) => query.komi)
          .join(',') === '-0.5,6.5,6.5',
      'The restarted batch lost connection reuse, game komi or selection order',
    );
    check(
      replies.map((reply) => reply.id).join(',') ===
        queries
          .slice(2)
          .map((query) => query.id)
          .join(','),
      'The bridge forwarded a late or incorrect response',
    );
    check(
      (await rows.first().textContent()).includes('-0.5') &&
        (await rows.nth(1).textContent()).includes('6.5'),
      'The browser assigned results to the wrong rows',
    );
    const search = async () => {
      await studioControl(page, '#search-open', 'search', () =>
        page.locator('#search-open').click(),
      );
      await page.locator('#search-form button[type=submit]').click();
      if ((await page.locator('#batch-analysis-panel').getAttribute('open')) === null)
        await page.locator('#batch-analysis-panel summary').click();
    };
    for (const [action, offset] of [
      ['switch', 5],
      ['close', 7],
    ]) {
      await start.click();
      await wait(() => queries.length === offset + 2, `The engine did not start before ${action}`);
      await page.evaluate((close) => {
        // Switch before the queued Search close handler can clear the batch.
        document.querySelector('#search-dialog').close();
        document.querySelector(close ? '[data-close-board="2"]' : '#board-tab-1').click();
      }, action === 'close');
      if (action === 'close') await page.locator('#board-tab-2').waitFor({ state: 'detached' });
      await wait(
        () =>
          queries.slice(offset).every(({ id }) => terminations.some((q) => q.terminateId === id)),
        `The pending requests were not terminated on ${action}`,
      );
      check(
        (await page.locator('#board-tab-1').getAttribute('aria-selected')) === 'true' &&
          (await rows.count()) === 0 &&
          replies.length === 3,
        `The destination inherited a result after ${action}`,
      );
      if (action === 'switch') {
        await page.locator('#board-tab-2').click();
        await search();
        for (const index of [3, 1, 2])
          await page.locator('.search-result input').nth(index).check();
      }
    }
    await page.locator('#file').setInputFiles({
      name: 'destination.sgf',
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from('(;SZ[9]KM[7.5]GN[Destination];B[ee]C[pick])'),
    });
    await page.waitForFunction(
      () => document.querySelector('#game-name').textContent === 'Destination',
    );
    await search();
    await page.locator('.search-result input').first().check();
    await start.click();
    await page.locator('#batch-analysis-results tr[data-status=ready]').waitFor();
    check(
      sockets === 1 &&
        queries.length === 10 &&
        queries.at(-1).komi === 7.5 &&
        replies.length === 4 &&
        replies.at(-1).id === queries.at(-1).id &&
        (await rows.first().textContent()).includes('7.5'),
      'The surviving board did not receive only its own result on the reused connection',
    );
    await page.locator('#batch-analysis-disconnect').click();
    await wait(() => disconnected, 'Disconnect did not close the local connection');
    if (await page.locator('#batch-analysis-probe').count()) {
      if (await page.locator('#search-close').isVisible())
        await page.locator('#search-close').click();
      await page.locator('#file').setInputFiles({
        name: 'unsupported.sgf',
        mimeType: 'application/x-go-sgf',
        buffer: Buffer.from('(;SZ[9]GN[Unsupported history];B[];W[]C[pick])'),
      });
      await page.locator('#game-name').filter({ hasText: 'Unsupported history' }).waitFor();
      await page.locator('#last').click();
      await search();
      await page.locator('.search-result input').first().check();
      const before = probes.length;
      await page.locator('#batch-analysis-probe').click();
      const guidance = 'KataGo cannot analyze this rule policy or position history.';
      await page.locator('#batch-analysis-connection').filter({ hasText: guidance }).waitFor();
      await page.locator('#search-close').click();
      await page.locator('#app-menu').click();
      await page.locator('[data-board-menu-section="review"]').click();
      await page.locator('#review-probe').click();
      await page.locator('#review-status').filter({ hasText: guidance }).waitFor();
      check(probes.length === before, 'An unsupported position reached the engine');
    }
    return 'banora-studio-katago-complete';
  } finally {
    await context.close();
  }
};
