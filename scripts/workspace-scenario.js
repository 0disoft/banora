// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page, studioControl) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/studio/`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#language').selectOption('en');
  const verify = (ok, message) => {
    if (!ok) throw Error(message);
  };
  for (const id of ['turn', 'captures', 'board-info', 'dirty'])
    verify(await page.locator('#' + id).isVisible(), id + ' hidden outside menu');
  const width = () => page.locator('#board svg').getAttribute('data-board-width');
  const tab = (id) => page.locator(`[data-board-id="${id}"] [role="tab"]`);
  const close = (id) => page.locator(`[data-close-board="${id}"]`);
  const exportCurrent = async (name) => {
    const download = page.waitForEvent('download');
    await page.locator('#export').click();
    await (await download).saveAs(`output/playwright/${name}.sgf`);
  };
  verify((await width()) === '19', 'Default board is not 19 × 19');
  await page.locator('#file').setInputFiles({
    name: 'board-1.sgf',
    mimeType: 'application/x-go-sgf',
    buffer: Buffer.from('(;SZ[19]GN[])'),
  });
  await page.waitForFunction(
    () => document.querySelector('#status').textContent === 'Opened board-1.sgf.',
  );
  const emptyTitleFallback = (await tab(1).textContent()) === 'Board 1';
  await page.locator('#board svg').focus();
  await page.keyboard.press('Enter');
  await page.evaluate(() => {
    globalThis.workspaceStableTab = document.querySelector('#board-tab-1');
  });
  await page.locator('#comment').fill('First board note');
  await page.locator('#comment').blur();
  const retainedTab = await page.evaluate(
    () => globalThis.workspaceStableTab === document.querySelector('#board-tab-1'),
  );
  verify(
    emptyTitleFallback && retainedTab,
    `Workspace tabs: empty title fallback=${emptyTitleFallback}, retained after comment=${retainedTab}`,
  );
  await page.locator('#new-board-size').selectOption('13');
  await page.locator('#new').click();
  verify(
    (await width()) === '13' && (await page.locator('[role="tab"]').count()) === 2,
    '13-line tab not added',
  );
  verify(
    !(await page.locator('#unsaved').isVisible()),
    'Adding a tab asked to discard another board',
  );
  await page.locator('#board svg').focus();
  await page.keyboard.press('Enter');
  await page.locator('#comment').fill('Second board note');
  await page.locator('#comment').blur();
  await page.locator('#new-board-size').selectOption('9');
  await page.locator('#new').click();
  verify((await width()) === '9', '9-line tab not added');
  verify(
    await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }),
    'Inactive dirty board was omitted from exit guard',
  );
  await tab(1).click();
  verify(
    (await width()) === '19' && (await page.locator('#move').textContent()) === 'Move 1',
    'First position lost',
  );
  verify((await page.locator('#comment').inputValue()) === 'First board note', 'First note lost');
  await page.locator('#undo').click();
  verify((await page.locator('#comment').inputValue()) === '', 'Per-board Undo lost');
  await page.locator('#redo').click();
  await tab(2).click();
  verify(
    (await page.locator('#comment').inputValue()) === 'Second board note',
    'Second note overwritten',
  );
  await exportCurrent('workspace-second');
  await page.locator('#file').setInputFiles({
    name: 'replay.sgf',
    mimeType: 'application/x-go-sgf',
    buffer: Buffer.from('(;SZ[13]GN[Replay <tag>];B[aa];W[bb])'),
  });
  await page.waitForFunction(
    () => document.querySelector('#game-name').textContent === 'Replay <tag>',
  );
  await page.evaluate(() => {
    globalThis.workspaceStableTab = document.querySelector('#board-tab-2');
  });
  await page.locator('#next').click();
  await page.locator('#previous').click();
  verify(
    await page.evaluate(
      () => globalThis.workspaceStableTab === document.querySelector('#board-tab-2'),
    ),
    'Move navigation rebuilt unchanged workspace tabs',
  );
  await page.getByRole('button', { name: 'Play record', exact: true }).click();
  await tab(3).click();
  await page.waitForTimeout(1100);
  verify((await page.locator('#move').textContent()) === 'Move 0', 'Playback advanced another tab');
  await tab(2).click();
  verify((await page.locator('#move').textContent()) === 'Move 0', 'Inactive playback continued');
  await close(1).click();
  await page.locator('#unsaved button[value="cancel"]').click();
  verify((await page.locator('[role="tab"]').count()) === 3, 'Cancelled close removed a tab');
  verify(
    (await page.locator('#comment').inputValue()) === 'First board note',
    'Cancelled close lost the note',
  );
  await close(1).click();
  const guarded = page.waitForEvent('download');
  await page.locator('#unsaved button[value="export"]').click();
  const downloaded = await guarded;
  verify(downloaded.suggestedFilename() === 'board-1.sgf', 'Export used another tab filename');
  await downloaded.saveAs('output/playwright/workspace-first.sgf');
  await page.waitForFunction(() => document.querySelectorAll('[role="tab"]').length === 2);
  await tab(2).focus();
  await page.keyboard.press('ArrowRight');
  verify(
    (await tab(3).getAttribute('aria-selected')) === 'true',
    'Arrow navigation did not activate next tab',
  );
  await page.keyboard.press('Home');
  verify((await tab(2).getAttribute('aria-selected')) === 'true', 'Home did not select first tab');
  for (const [locale, label] of [
    ['ko', '새 바둑판'],
    ['zh', '新建棋盘'],
    ['ja', '新しい碁盤'],
    ['en', 'New board'],
  ]) {
    await page.locator('#language').selectOption(locale);
    await page.locator('html[lang="' + locale + '"]').waitFor({ state: 'attached' });
    verify((await page.locator('#new').textContent()) === label, 'New-board translation missing');
    verify(
      (await tab(2).textContent()) === 'Replay <tag>',
      'Authored tab title translated or treated as HTML',
    );
  }
  for (const viewport of [
    { width: 320, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (let count = 0; count < 3; count++) await page.locator('#new').click();
    verify(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Tab strip overflowed narrow page',
    );
  }
  await page.screenshot({ path: 'output/playwright/workspace-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await tab(2).click();
  await tab(2).focus();
  await page.keyboard.press('End');
  const active = page.locator('#board-tabs [aria-selected="true"]');
  const selectedId = await active.getAttribute('id');
  verify(
    selectedId === (await page.locator('#board-tabs [role=tab]').last().getAttribute('id')),
    'End did not select last tab',
  );
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForFunction(
      (orientation) => {
        const strip = document.querySelector('#board-tabs');
        if (strip.getAttribute('aria-orientation') !== orientation) return false;
        const bounds = strip.getBoundingClientRect();
        const tab = strip
          .querySelector('[aria-selected="true"]')
          .closest('.workspace-tab')
          .getBoundingClientRect();
        return (
          tab.left >= bounds.left - 1 &&
          tab.right <= bounds.right + 1 &&
          tab.top >= bounds.top - 1 &&
          tab.bottom <= bounds.bottom + 1
        );
      },
      width > 1000 ? 'vertical' : 'horizontal',
    );
    verify(
      await active.evaluate(
        (node, id) => node.id === id && document.activeElement === node,
        selectedId,
      ),
      'Resizing changed the selected tab or keyboard focus',
    );
  }
  await tab(2).click();
  verify(
    await page
      .locator('.navigation')
      .evaluate((element) => element.getBoundingClientRect().bottom <= innerHeight),
    'Tabs pushed default playback dock out of view',
  );
  await page.screenshot({ path: 'output/playwright/workspace-desktop.png', fullPage: true });

  const checkpointSgf = '(;SZ[9]GN[Late replacement]C[Foreign comment])';
  const backup = Buffer.from(
    JSON.stringify({
      schemaVersion: 'banora.studio-draft/v1',
      id: 'workspace-late',
      filename: 'late-replacement.sgf',
      updatedAt: 1,
      revision: 1,
      checkpoint: {
        schemaVersion: 'banora.checkpoint/v1',
        sgf: checkpointSgf,
        baselineSgf: checkpointSgf,
        selection: { gameIndex: 0, path: [] },
        rules: { suicide: 'forbid', ko: 'simple', passStones: false },
      },
    }),
  );
  const snapshot = () =>
    page.evaluate(() => ({
      tab: document.querySelector('[role="tab"][aria-selected="true"]').textContent,
      title: document.querySelector('#game-name').textContent,
      comment: document.querySelector('#comment').value,
      dirty: document.querySelector('#dirty').textContent,
    }));
  const sameTab = async (expected, description) => {
    verify(JSON.stringify(await snapshot()) === JSON.stringify(expected), description);
  };
  const startReplacement = async (kind, prefix) => {
    if (kind === 'backup') {
      await studioControl(page, '#drafts-open', 'drafts', () =>
        page.locator('#drafts-open').click(),
      );
      await page.locator('#backup-file').setInputFiles({
        name: `${prefix}.json`,
        mimeType: 'application/json',
        buffer: backup,
      });
    } else {
      await page.locator('#file').setInputFiles({
        name: `${prefix}.sgf`,
        mimeType: 'application/x-go-sgf',
        buffer: Buffer.from(checkpointSgf),
      });
    }
  };
  await tab(3).click();
  await page.locator('#comment').fill('Keep this edit in the destination tab');
  await page.locator('#comment').blur();
  const destination = await snapshot();
  await page.evaluate(() => {
    const { arrayBuffer, text } = File.prototype;
    const defer = (read) =>
      function () {
        if (!this.name.startsWith('owned-read-')) return read.call(this);
        return new Promise((resolve) => {
          window.finishOwnedRead = async () => {
            delete window.finishOwnedRead;
            resolve(await read.call(this));
            await new Promise(requestAnimationFrame);
          };
        });
      };
    File.prototype.arrayBuffer = defer(arrayBuffer);
    File.prototype.text = defer(text);
    window.restoreOwnedRead = () => Object.assign(File.prototype, { arrayBuffer, text });
  });
  try {
    for (const kind of ['sgf', 'backup']) {
      for (const action of ['switch', 'close']) {
        await page.locator('#new').click();
        const id = Number(
          (await page.locator('[role="tab"][aria-selected="true"]').getAttribute('id'))
            .split('-')
            .at(-1),
        );
        const source = await snapshot();
        await startReplacement(kind, 'owned-read-late');
        await page.waitForFunction(() => typeof window.finishOwnedRead === 'function');
        await page.evaluate(
          ({ id, action, kind }) => {
            if (kind === 'backup') document.querySelector('#drafts-dialog').close();
            document
              .querySelector(action === 'switch' ? '#board-tab-3' : `[data-close-board="${id}"]`)
              .click();
          },
          { id, action, kind },
        );
        if (action === 'close') {
          await tab(id).waitFor({ state: 'detached' });
          await tab(3).click();
        }
        verify(
          (await tab(3).getAttribute('aria-selected')) === 'true',
          'Destination tab was not selected',
        );
        await page.evaluate(() => window.finishOwnedRead());
        await sameTab(destination, `Late ${kind} read after ${action} changed the destination`);
        verify(
          !(await page.locator('#unsaved').isVisible()),
          `Late ${kind} read opened an approval`,
        );
        if (action === 'switch') {
          await tab(id).click();
          await sameTab(source, `Late ${kind} read changed the original tab`);
          await close(id).click();
          await tab(id).waitFor({ state: 'detached' });
        }
        await tab(3).click();
      }
    }
  } finally {
    await page.evaluate(() => {
      window.restoreOwnedRead();
      delete window.restoreOwnedRead;
      delete window.finishOwnedRead;
    });
  }

  await tab(2).click();
  await page.locator('#comment').fill('Keep this unsaved edit');
  await page.locator('#comment').blur();
  const source = await snapshot();
  const unexpectedDownloads = [];
  const onDownload = (download) => unexpectedDownloads.push(download.suggestedFilename());
  page.on('download', onDownload);
  try {
    for (const kind of ['sgf', 'backup']) {
      await startReplacement(kind, 'queued-approval');
      await page.locator('#unsaved').waitFor({ state: 'visible' });
      // A native close is queued. Switch before the approval handler sees it.
      await page.evaluate(async (kind) => {
        const approval = document.querySelector('#unsaved');
        const closed = new Promise((resolve) =>
          approval.addEventListener('close', resolve, { once: true }),
        );
        approval.close('export');
        if (kind === 'backup') document.querySelector('#drafts-dialog').close();
        document.querySelector('#board-tab-3').click();
        await closed;
        await new Promise(requestAnimationFrame);
      }, kind);
      verify(
        (await tab(3).getAttribute('aria-selected')) === 'true',
        'Queued approval blocked the tab switch',
      );
      await sameTab(destination, `Queued ${kind} approval changed or saved the destination`);
      await tab(2).click();
      await sameTab(source, `Queued ${kind} approval changed or saved the original tab`);
    }
    await page.locator('#new').click();
    const closeId = Number(
      (await page.locator('[role="tab"][aria-selected="true"]').getAttribute('id'))
        .split('-')
        .at(-1),
    );
    await page.locator('#comment').fill('Discard only on close');
    await page.locator('#comment').blur();
    await startReplacement('sgf', 'approval-before-close');
    await page.locator('#unsaved').waitFor({ state: 'visible' });
    await page.evaluate(async (id) => {
      const approval = document.querySelector('#unsaved');
      const closed = new Promise((resolve) =>
        approval.addEventListener('close', resolve, { once: true }),
      );
      approval.close('export');
      document.querySelector(`[data-close-board="${id}"]`).click();
      await closed;
    }, closeId);
    await page.locator('#unsaved button[value="discard"]').click();
    await tab(closeId).waitFor({ state: 'detached' });
    await tab(3).click();
    await sameTab(destination, 'Closing the source during approval changed the destination');
  } finally {
    page.off('download', onDownload);
  }
  verify(unexpectedDownloads.length === 0, 'A stale approval exported a tab');
  verify(errors.length === 0, errors.join('; '));
  return 'banora-workspace-complete';
};
