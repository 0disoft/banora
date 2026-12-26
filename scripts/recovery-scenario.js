// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, studioControl, version) => {
  const handoffCheck = version === 'handoff-check';
  const reanalysis = handoffCheck || version === 'reanalysis';
  const bulkReview = reanalysis || version === 'bulk-review';
  const asyncComparison = bulkReview || version === 'async-comparison';
  const comparison = asyncComparison || version === 'comparison';
  if (comparison) version = 'graph';
  const address = new URL(rootPage.url()).origin;
  let page = await rootPage.context().newPage();
  await page.goto(`${address}/studio/`);
  const expect = (locator, negate = false) => {
    const verify = async (predicate, expected = '') => {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        if ((await predicate()) !== negate) return;
        await page.waitForTimeout(30);
      }
      await page.screenshot({ path: 'output/playwright/recovery-failed.png' });
      throw Error(
        `Recovery assertion failed: ${locator}; expected=${expected}; actual=${await locator.textContent()}`,
      );
    };
    return {
      get not() {
        return expect(locator, !negate);
      },
      toBeVisible: () => verify(() => locator.isVisible()),
      toBeDisabled: () => verify(() => locator.isDisabled()),
      toBeChecked: () => verify(() => locator.isChecked()),
      toHaveCount: (count) => verify(async () => (await locator.count()) === count),
      toHaveText: (text) => verify(async () => (await locator.textContent()) === text, text),
      toContainText: (text) =>
        verify(async () => (await locator.textContent()).includes(text), text),
      toHaveValue: (value) => verify(async () => (await locator.inputValue()) === value),
      toHaveAttribute: (name, value) =>
        verify(async () => (await locator.getAttribute(name)) === value),
    };
  };
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const records = (target) =>
    target.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('banora.studio.drafts', 1);
          request.onerror = () => reject(Error('Cannot inspect draft database'));
          request.onsuccess = () => {
            const db = request.result,
              transaction = db.transaction(['entries', 'drafts'], 'readonly');
            const entries = transaction.objectStore('entries').getAll(),
              drafts = transaction.objectStore('drafts').getAll();
            transaction.oncomplete = () => {
              db.close();
              resolve({ entries: entries.result, drafts: drafts.result });
            };
            transaction.onabort = () => {
              db.close();
              reject(Error('Draft inspection aborted'));
            };
          };
        }),
    );
  const openDrafts = async (target) => {
    await studioControl(target, '#drafts-open', 'drafts', () =>
      target.locator('#drafts-open').click(),
    );
    await expect(target.locator('#drafts-dialog')).toBeVisible();
  };
  const choose = async (target, id) => {
    await target.locator('#draft-refresh').click();
    await expect(target.locator(`#draft-list option[value="${id}"]`)).toHaveCount(1);
    await target.locator('#draft-list').selectOption(id);
  };
  await page.locator('#language').selectOption('en');
  await page.locator('#file').setInputFiles({
    name: 'recovery.sgf',
    mimeType: 'application/x-go-sgf',
    buffer: Buffer.from(
      '(;SZ[5]GN[Recovery record]XX[keep];B[aa](;W[bb]C[first])(;W[cc]C[original]))',
    ),
  });
  await page.locator('#tree button').filter({ hasText: 'White C3' }).click();
  await page.locator('#comment').fill('unfinished 한국어 <tag>');
  await page.locator('#comment').blur();
  await expect(page.locator('#draft-status')).toHaveText('Draft saved');
  const initial = await records(page);
  const original = initial.drafts.find(
    (item) => item.filename === 'recovery.sgf' && item.checkpoint.sgf.includes('unfinished 한국어'),
  );
  if (
    !original ||
    !original.checkpoint.baselineSgf.includes('C[original]') ||
    original.checkpoint.selection.path.join(',') !== '0,1'
  )
    throw Error('Autosave lost branch or export baseline');
  await openDrafts(page);
  await page.locator('#history-preview').click();
  await expect(page.locator('#history-budget')).toContainText('256 / 2000000');
  const backupEvent = page.waitForEvent('download');
  await page.locator('#backup-save').click();
  const backup = await backupEvent;
  await backup.saveAs('output/playwright/recovery.banora.json');
  await expect(page.locator('#dirty')).toHaveText('Unsaved changes');
  await page.locator('#draft-close').click();
  const context = page.context();
  await page.close();
  page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${address}/studio/`);
  await page.locator('#language').selectOption('en');
  await openDrafts(page);
  await choose(page, original.id);
  await page.locator('#draft-restore').click();
  await expect(page.locator('#drafts-dialog')).not.toBeVisible();
  await expect(page.locator('#comment')).toHaveValue('unfinished 한국어 <tag>');
  await expect(page.locator('#dirty')).toHaveText('Unsaved changes');
  await expect(page.locator('#undo')).toBeDisabled();
  await expect(page.locator('#board [data-stone]')).toHaveCount(2);
  await page.locator('#comment').fill('new session');
  await page.locator('#comment').blur();
  await page.locator('#undo').click();
  await expect(page.locator('#comment')).toHaveValue('unfinished 한국어 <tag>');
  await expect(page.locator('#dirty')).toHaveText('Unsaved changes');

  const second = await page.context().newPage();
  second.on('pageerror', (error) => errors.push(error.message));
  second.on('dialog', (dialog) => dialog.accept());
  await second.goto(`${address}/studio/`);
  await second.locator('#language').selectOption('en');
  await openDrafts(second);
  await choose(second, original.id);
  await second.locator('#draft-restore').click();
  await expect(second.locator('#comment')).toHaveValue('unfinished 한국어 <tag>');
  await page.locator('#comment').fill('first-tab edit');
  await page.locator('#comment').blur();
  await second.locator('#comment').fill('second-tab edit');
  await second.locator('#comment').blur();
  await expect(page.locator('#draft-status')).toHaveText('Draft saved');
  await expect(second.locator('#draft-status')).toHaveText('Draft saved');
  const concurrent = await records(page);
  for (const text of ['unfinished 한국어', 'first-tab edit', 'second-tab edit'])
    if (!concurrent.drafts.some((item) => item.checkpoint.sgf.includes(text)))
      throw Error('Concurrent tabs overwrote a saved draft');
  await second.close();

  await page.evaluate(() => {
    const native = IDBObjectStore.prototype.put;
    window.restoreDraftPut = () => {
      IDBObjectStore.prototype.put = native;
    };
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'drafts')
        throw new DOMException('Fixture quota denial', 'QuotaExceededError');
      return key === undefined ? native.call(this, value) : native.call(this, value, key);
    };
  });
  await page.locator('#comment').fill('quota-kept');
  await page.locator('#comment').blur();
  await expect(page.locator('#draft-status')).toContainText('Storage full.');
  const quota = await records(page);
  if (quota.drafts.some((item) => item.checkpoint.sgf.includes('quota-kept')))
    throw Error('Failed payload write committed partial data');
  if (JSON.stringify(quota.entries) !== JSON.stringify(concurrent.entries))
    throw Error('Failed save did not roll back metadata');
  await expect(page.locator('#comment')).toHaveValue('quota-kept');
  await openDrafts(page);
  await page.evaluate(() => window.restoreDraftPut());
  await page.locator('#draft-retry').click();
  await expect(page.locator('#draft-status')).toHaveText('Draft saved');
  await page.locator('#draft-close').click();
  await page.locator('#undo').click();
  await expect(page.locator('#comment')).toHaveValue('first-tab edit');

  // Fill the real database to its cap without deleting existing sessions.
  await page.evaluate(async () => {
    const request = indexedDB.open('banora.studio.drafts', 1);
    await new Promise((resolve, reject) => {
      request.onsuccess = resolve;
      request.onerror = reject;
    });
    const db = request.result,
      transaction = db.transaction(['entries', 'drafts'], 'readwrite');
    const entries = transaction.objectStore('entries'),
      count = entries.count();
    count.onsuccess = () => {
      for (let i = count.result; i < 20; i++) {
        const entry = {
          schemaVersion: 'banora.studio-draft/v1',
          id: `capacity-${i}`,
          filename: `capacity-${i}.sgf`,
          updatedAt: 0,
          revision: 1,
        };
        entries.put(entry);
        transaction.objectStore('drafts').put({
          ...entry,
          checkpoint: {
            schemaVersion: 'banora.checkpoint/v1',
            sgf: '(;SZ[5])',
            baselineSgf: '(;SZ[5])',
            selection: { gameIndex: 0, path: [] },
            rules: { suicide: 'forbid', ko: 'simple', passStones: false },
          },
        });
      }
    };
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = reject;
    });
    db.close();
  });
  await page.locator('#file').setInputFiles({
    name: 'capacity-replacement.sgf',
    mimeType: 'application/x-go-sgf',
    buffer: Buffer.from('(;SZ[19])'),
  });
  await page.locator('#unsaved button[value="discard"]').click();
  await expect(page.locator('#draft-status')).toHaveText(
    '20 drafts saved. Delete one to continue.',
  );
  await openDrafts(page);
  const capacity = (await records(page)).entries.find((item) => item.id.startsWith('capacity-'));
  await choose(page, capacity.id);
  await page.locator('#draft-delete').click();
  await page.locator('#draft-delete-cancel').click();
  if ((await records(page)).entries.length !== 20) throw Error('Cancelled deletion changed drafts');
  await page.locator('#draft-delete').click();
  await page.locator('#draft-delete').click();
  await expect(page.locator('#draft-message')).toHaveText('Draft deleted.');
  await page.locator('#draft-retry').click();
  await expect(page.locator('#draft-status')).toHaveText('Draft saved');
  if ((await records(page)).entries.length !== 20)
    throw Error('Retry after explicit deletion did not respect the cap');

  // Stored future payloads fail visibly without replacing the active document.
  await page.evaluate(async () => {
    const request = indexedDB.open('banora.studio.drafts', 1);
    await new Promise((resolve) => {
      request.onsuccess = resolve;
    });
    const db = request.result,
      tx = db.transaction(['entries', 'drafts'], 'readwrite');
    const entry = {
      schemaVersion: 'banora.studio-draft/v2',
      id: 'future-draft',
      filename: 'future.sgf',
      updatedAt: 0,
      revision: 1,
    };
    tx.objectStore('entries').put(entry);
    tx.objectStore('drafts').put({ ...entry, checkpoint: {} });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = reject;
    });
    db.close();
  });
  await choose(page, 'future-draft');
  const futureEvent = page.waitForEvent('download');
  await page.locator('#draft-backup').click();
  await (await futureEvent).saveAs('output/playwright/recovery-future.banora.json');
  await page.locator('#draft-restore').click();
  await expect(page.locator('#draft-message')).toHaveText('Invalid backup. Current record kept.');
  await expect(page.locator('#board svg[data-board-width]')).toHaveAttribute(
    'data-board-width',
    '19',
  );
  await page.locator('#draft-delete').click();
  await page.locator('#draft-delete').click();
  await expect(page.locator('#draft-message')).toHaveText('Draft deleted.');

  // Import the actual downloaded portable backup; Cancel retains newer work.
  await choose(page, original.id);
  await page.locator('#draft-delete').click();
  await page.evaluate(async (id) => {
    const request = indexedDB.open('banora.studio.drafts', 1);
    await new Promise((resolve) => {
      request.onsuccess = resolve;
    });
    const db = request.result,
      tx = db.transaction(['entries', 'drafts'], 'readwrite');
    for (const name of ['entries', 'drafts']) {
      const store = tx.objectStore(name),
        value = store.get(id);
      value.onsuccess = () => store.put({ ...value.result, revision: value.result.revision + 1 });
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = reject;
    });
    db.close();
  }, original.id);
  await page.locator('#draft-delete').click();
  await expect(page.locator('#draft-message')).toHaveText('Draft changed. Refresh or retry.');
  if (!(await records(page)).entries.some((entry) => entry.id === original.id))
    throw Error('Stale deletion removed a newer draft');
  await page.locator('#draft-close').click();
  await page.locator('#comment').fill('before restore');
  await page.locator('#comment').blur();
  await openDrafts(page);
  await page.locator('#backup-file').setInputFiles('output/playwright/recovery.banora.json');
  await expect(page.locator('#unsaved')).toBeVisible();
  await page.locator('#unsaved button[value="cancel"]').click();
  await expect(page.locator('#comment')).toHaveValue('before restore');
  await expect(page.locator('#backup-open')).not.toBeDisabled();
  await page.locator('#backup-file').setInputFiles('output/playwright/recovery.banora.json');
  await expect(page.locator('#unsaved')).toBeVisible();
  const guardedEvent = page.waitForEvent('download');
  await page.locator('#unsaved button[value="export"]').click();
  await (await guardedEvent).saveAs('output/playwright/recovery-before-restore.sgf');
  await expect(page.locator('#comment')).toHaveValue('unfinished 한국어 <tag>');
  await expect(page.locator('#dirty')).toHaveText('Unsaved changes');
  await openDrafts(page);
  await page
    .locator('#backup-file')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{bad') });
  await expect(page.locator('#draft-message')).toHaveText('Invalid backup. Current record kept.');
  await expect(page.locator('#comment')).toHaveValue('unfinished 한국어 <tag>');
  // A well-formed backup envelope with invalid SGF must fail before dirty approval.
  await page.locator('#backup-file').setInputFiles({
    name: 'bad-checkpoint.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        schemaVersion: 'banora.studio-draft/v1',
        id: 'invalid-checkpoint',
        filename: 'invalid.sgf',
        updatedAt: 1,
        revision: 1,
        checkpoint: {
          schemaVersion: 'banora.checkpoint/v1',
          sgf: '(;SZ[9];B[invalid])',
          baselineSgf: '(;SZ[9])',
          selection: { gameIndex: 0, path: [] },
          rules: { suicide: 'forbid', ko: 'simple', passStones: false },
        },
      }),
    ),
  });
  await expect(page.locator('#draft-message')).toHaveText('Invalid backup. Current record kept.');
  await expect(page.locator('#unsaved')).not.toBeVisible();
  await expect(page.locator('#comment')).toHaveValue('unfinished 한국어 <tag>');
  // A closed recovery operation must not parse late input or change a reopened dialog.
  await page.evaluate(() => {
    const read = File.prototype.text,
      parse = JSON.parse;
    window.backupParseCount = 0;
    window.restoreBackupRead = () => {
      File.prototype.text = read;
      JSON.parse = parse;
    };
    let pendingText;
    JSON.parse = function (text, ...args) {
      if (text === pendingText) window.backupParseCount++;
      return parse.call(this, text, ...args);
    };
    File.prototype.text = function () {
      if (!this.name.startsWith('delayed-')) return read.call(this);
      return new Promise((resolve, reject) => {
        window.finishBackupRead = async () => {
          if (this.name === 'delayed-error.json') reject(Error('Stale backup read error'));
          else {
            pendingText = await read.call(this);
            resolve(pendingText);
          }
          await new Promise(requestAnimationFrame);
        };
      });
    };
  });
  try {
    for (const name of ['delayed-backup.json', 'delayed-error.json']) {
      await page.locator('#backup-file').setInputFiles({
        name,
        mimeType: 'application/json',
        buffer: Buffer.from('{"staleBackup":true}'),
      });
      await expect(page.locator('#backup-open')).toBeDisabled();
      await page.locator('#draft-close').click();
      await openDrafts(page);
      await expect(page.locator('#draft-message')).toHaveText('');
      if (name === 'delayed-error.json') {
        await page.locator('#backup-file').setInputFiles({
          name: 'newer-invalid.json',
          mimeType: 'application/json',
          buffer: Buffer.from('{bad'),
        });
        await expect(page.locator('#draft-message')).toHaveText(
          'Invalid backup. Current record kept.',
        );
      }
      await page.evaluate(() => window.finishBackupRead());
      await expect(page.locator('#draft-message')).toHaveText(
        name === 'delayed-error.json' ? 'Invalid backup. Current record kept.' : '',
      );
      await expect(page.locator('#backup-open')).not.toBeDisabled();
      await expect(page.locator('#comment')).toHaveValue('unfinished 한국어 <tag>');
      await expect(page.locator('#unsaved')).not.toBeVisible();
    }
    if ((await page.evaluate(() => window.backupParseCount)) !== 0)
      throw Error('Cancelled backup read still parsed its JSON payload');
  } finally {
    await page.evaluate(() => {
      window.restoreBackupRead();
      delete window.restoreBackupRead;
      delete window.finishBackupRead;
      delete window.backupParseCount;
    });
  }
  for (const [locale, label] of [
    ['ko', '로컬 초안'],
    ['zh', '本地草稿'],
    ['ja', 'ローカル下書き'],
    ['en', 'Local drafts'],
  ]) {
    await page.locator('#draft-close').click();
    await page.locator('#language').selectOption(locale);
    await expect(page.locator('#drafts-open')).toHaveText(label);
    await openDrafts(page);
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await page.screenshot({ path: 'output/playwright/recovery-mobile.png' });
  if (
    !(await page
      .locator('#drafts-dialog')
      .evaluate((element) => element.getBoundingClientRect().width <= 296))
  )
    throw Error('Recovery dialog overflowed mobile viewport');
  await page.locator('#draft-close').click();
  await page.setViewportSize({ width: 1440, height: 960 });
  await openDrafts(page);
  await page.screenshot({ path: 'output/playwright/recovery-desktop.png' });
  await page.locator('#draft-close').click();
  const exportEvent = page.waitForEvent('download');
  await page.locator('#export').click();
  await (await exportEvent).saveAs('output/playwright/recovery-reopened.sgf');
  await openDrafts(page);
  await studioControl(page, '#draft-autosave', 'drafts', () =>
    page.locator('#draft-autosave').uncheck(),
  );
  await page.locator('#draft-close').click();
  await page.reload();
  await expect(page.locator('#draft-status')).toHaveText('Autosave off');
  await openDrafts(page);
  await expect(page.locator('#draft-autosave')).not.toBeChecked();
  await studioControl(page, '#draft-autosave', 'drafts', () =>
    page.locator('#draft-autosave').check(),
  );
  await page.locator('#draft-close').click();

  // Isolate lifecycle races from the capacity fixtures and real saved drafts above.
  const historyKey = (await rootPage.locator('#document-save').textContent())?.includes('v3')
    ? 'document-history-v3'
    : 'document-history';
  if (
    version === 'remerge' ||
    version === 'compact' ||
    version === 'reviews' ||
    version === 'graph'
  ) {
    const ctx = await rootPage.context().browser().newContext({ locale: 'en-US' });
    try {
      const tab = await ctx.newPage();
      await tab.goto(address + '/studio/');
      const prefix = comparison ? '긴 해설🙂'.repeat(42) : '';
      const pair = await tab.evaluate(async (start) => {
        const { DocumentSession } = await import('/sdk/index.js');
        const a = DocumentSession.fromSgf('(;SZ[9])');
        const b = DocumentSession.open(a.createCheckpoint());
        const base = a.getSnapshot().revisionId;
        const edit = (doc, text) =>
          doc.transact({
            transactionId: text,
            baseRevision: base,
            operations: [{ op: 'comment', text: start + text }],
          }).revisionId;
        const left = edit(a, 'left'),
          right = edit(b, 'right');
        const join = async (local, remote) => {
          const review = await local.previewMerge(await remote.createDelta(base));
          return review.resolve({ [review.conflicts[0].key]: 'local' });
        };
        return {
          left,
          right,
          checkpoint: (await join(a, b)).createCheckpoint(),
          delta: await (await join(b, a)).createDelta(base),
        };
      }, prefix);
      async function checkChange(selector) {
        const row = tab.locator(selector + ' .revision-change');
        await expect(row).toHaveCount(1);
        const text = await row.textContent();
        if (
          !text.includes('A #1 → B #1') ||
          !text.includes('🙂left') ||
          !text.includes('🙂right') ||
          text.includes(prefix) ||
          text.includes('�')
        )
          throw Error('Expected a compact, Unicode-safe comparison at the first difference');
        const toggle = row.locator('button[aria-expanded]');
        await toggle.click();
        const values = await row.locator('pre').allTextContents();
        if (values[0] !== prefix + 'left' || values[1] !== prefix + 'right')
          throw Error('Full comparison lost comment text');
        await toggle.click();
        await expect(row.locator('pre')).toHaveCount(0);
      }
      const file = (value) => ({
        name: 'exchange.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(value)),
      });
      if (bulkReview) {
        const bulk = await ctx.newPage();
        await bulk.goto(address + '/studio/');
        const data = await bulk.evaluate(async () => {
          const { DocumentSession } = await import('/sdk/index.js');
          function makeConflicts(count) {
            const sgf =
              '(;SZ[9]N[base]' +
              Array.from({ length: count - 1 }, (_, i) => '(;C[base' + i + '])').join('') +
              ')';
            const local = DocumentSession.fromSgf(sgf),
              remote = DocumentSession.open(local.createCheckpoint());
            const base = local.getSnapshot();
            const nodeIds = [base.selection, ...base.getChildren(base.selection)].map(
              (node) => node.nodeId,
            );
            for (const [session, side] of [
              [local, 'local'],
              [remote, 'incoming'],
            ]) {
              const data = session.exportLegacy();
              session.transact({
                transactionId: side,
                baseRevision: base.revisionId,
                operations: [
                  {
                    op: 'capture',
                    checkpoint: { ...data, sgf: data.sgf.replaceAll('base', side) },
                    nodeIds,
                  },
                ],
              });
            }
            return { local, remote, base };
          }
          const { local, remote, base } = makeConflicts(512);
          return {
            checkpoint: local.createCheckpoint(),
            delta: await remote.createDelta(base.revisionId),
          };
        });
        await openDrafts(bulk);
        await bulk.locator('#backup-file').setInputFiles(file(data.checkpoint));
        await bulk.locator('#drafts-dialog').waitFor({ state: 'hidden' });
        await openDrafts(bulk);
        await bulk.locator('#document-history').click();
        const send = () => bulk.locator('#delta-input').setInputFiles(file(data.delta));
        const counts = bulk.locator('#conflict-counts');
        const choices = bulk.locator('#merge-choices select[data-conflict]');
        const preview = bulk.locator('#merge-preview'),
          apply = bulk.locator('#merge-apply');
        await send();
        await expect(counts).toHaveText('Total 512 · Resolved 0 · Unresolved 512');
        await expect(choices).toHaveCount(8);
        await bulk.setViewportSize({ width: 320, height: 700 });
        if (
          !(await bulk
            .locator('#merge-choices')
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        )
          throw Error('Conflict choices overflowed mobile layout');
        await bulk.setViewportSize({ width: 1440, height: 960 });
        await expect(bulk.locator('#merge-choices .merge-comparison dd')).toHaveCount(24);
        await choices.first().selectOption('local');
        await bulk.locator('#conflict-next').click();
        await expect(bulk.locator('#conflict-page')).toHaveText('2 / 64');
        await bulk.locator('#conflict-prev').click();
        await expect(choices.first()).toHaveValue('local');
        await bulk.locator('#merge-cancel').click();
        await send();
        await expect(counts).toHaveText('Total 512 · Resolved 0 · Unresolved 512');
        await expect(choices.first()).toHaveValue('');
        await bulk.locator('#conflict-filter').selectOption('C');
        const reviewed = await bulk.evaluate(() => {
          const seen = new Set();
          for (let page = 0; page < 64; page++) {
            for (const select of document.querySelectorAll(
              '#merge-choices select[data-conflict]',
            )) {
              if (select.value) throw Error('Implicit decision');
              seen.add(select.dataset.conflict);
              select.value = 'incoming';
              select.dispatchEvent(new Event('change', { bubbles: true }));
            }
            const next = document.getElementById('conflict-next');
            if (next.disabled) break;
            next.click();
          }
          return seen.size;
        });
        if (reviewed !== 511) throw Error('Incomplete comment pages');
        await expect(counts).toHaveText('Total 512 · Resolved 511 · Unresolved 1');
        await expect(preview).toBeDisabled();
        await expect(apply).toBeDisabled();
        await bulk.locator('#conflict-jump').click();
        await expect(bulk.locator('#conflict-filter')).toHaveValue('');
        await expect(bulk.locator('#conflict-page')).toHaveText('1 / 64');
        if (!(await choices.first().evaluate((el) => el === document.activeElement)))
          throw Error('Lost unresolved focus');
        await expect(choices.nth(1)).toHaveValue('incoming');
        await choices.first().selectOption('local');
        await expect(counts).toHaveText('Total 512 · Resolved 512 · Unresolved 0');
        await preview.click();
        await expect(apply).not.toBeDisabled();
        await choices.first().selectOption('incoming');
        await expect(apply).toBeDisabled();
        await expect(bulk.locator('#merge-result')).not.toBeVisible();
        await preview.click();
        await apply.click();
        await bulk.locator('#unsaved').waitFor();
        // Simulate a queued change during confirmation, even if the final value agrees.
        await choices.first().evaluate((select) => {
          for (const value of ['local', 'incoming']) {
            select.value = value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
        await bulk.locator('#unsaved button[value="discard"]').click();
        await expect(bulk.locator('#draft-message')).toHaveText('Cannot merge these changes.');
        await expect(apply).toBeDisabled();
        await expect(bulk.locator('#merge-result')).not.toBeVisible();
        await preview.click();
        await apply.click();
        await bulk.locator('#unsaved button[value="discard"]').click();
        await openDrafts(bulk);
        const download = bulk.waitForEvent('download');
        await bulk.locator('#document-save').click();
        const parts = [];
        for await (const chunk of await (await download).createReadStream()) parts.push(chunk);
        const saved = JSON.parse(Buffer.concat(parts));
        const decisions = Object.values(saved.revisions.at(-1).merge.choices);
        if (decisions.length !== 512 || decisions.some((value) => value !== 'incoming'))
          throw Error('Lost paged choices');
        await bulk.locator('#document-history').click();
        await send();
        await bulk.locator('#merge-panel').waitFor();
        await expect(choices).toHaveCount(0);
        await expect(preview).toBeDisabled();
        await expect(apply).toBeDisabled();
        await bulk.close();
      }
      if (comparison) {
        const extra = await ctx.newPage();
        await extra.goto(address + '/studio/');
        const fixture = await extra.evaluate(async () => {
          const { DocumentSession } = await import('/sdk/index.js');
          const doc = DocumentSession.fromSgf('(;SZ[9])(;SZ[9](;B[aa])(;B[bb])(;B[cc]))');
          const start = doc.getSnapshot();
          const root = start.reference({ gameIndex: 1, path: [] });
          const [, keep, remove] = start.getChildren(root);
          const base = doc.transact({
            transactionId: 'position',
            baseRevision: start.revisionId,
            operations: [{ op: 'select', target: root }],
          }).revisionId;
          const checkpoint = doc.createCheckpoint();
          const head = doc.transact({
            transactionId: 'branches',
            baseRevision: base,
            operations: [
              { op: 'select', target: remove },
              { op: 'remove' },
              { op: 'select', target: keep },
              { op: 'reorder', index: 0 },
              { op: 'comment', text: 'ordered' },
              ...Array.from({ length: 9 }, () => ({ op: 'play', point: null })),
            ],
          }).revisionId;
          return { checkpoint, base, head, delta: await doc.createDelta(base) };
        });
        await openDrafts(extra);
        await extra.locator('#backup-file').setInputFiles(file(fixture.checkpoint));
        await extra.locator('#drafts-dialog').waitFor({ state: 'hidden' });
        await openDrafts(extra);
        await extra.locator('#document-history').click();
        await expect(extra.locator('#revision-details')).toHaveText('◎ #2 → #1');
        await extra.locator('#delta-input').setInputFiles(file(fixture.delta));
        if (asyncComparison) {
          await extra.locator('#merge-preview').waitFor();
          await extra.locator('#merge-preview').evaluate((button) => {
            button.click();
            document.getElementById('merge-cancel').click();
          });
          await expect(extra.locator('#merge-result')).not.toBeVisible();
          await expect(extra.locator('#merge-apply')).toBeDisabled();
          await extra.locator('#delta-input').setInputFiles(file(fixture.delta));
        }
        await extra.locator('#merge-preview').click();
        const merged = extra.locator('#merge-result .revision-change');
        await expect(merged).toHaveCount(8);
        const first = await merged.allTextContents();
        if (
          !first[0].startsWith('− ') ||
          !first.some((text) => text.includes('A #2 / 2 → B #2 / 1')) ||
          !first.some((text) => text.includes('Variations'))
        )
          throw Error('Unexpected merge order or locations');
        await extra.locator('#merge-result > button').last().click();
        await expect(merged).toHaveCount(4);
        const all = first.concat(await merged.allTextContents());
        await extra.locator('#merge-apply').click();
        await extra.locator('#drafts-dialog').waitFor({ state: 'hidden' });
        await openDrafts(extra);
        await extra.locator('#document-history').click();
        await extra.locator('#revision-from').selectOption(fixture.base);
        await extra.locator('#revision-to').selectOption(fixture.head);
        if (asyncComparison) {
          await extra.evaluate(({ base, head }) => {
            const to = document.getElementById('revision-to');
            for (const id of [base, head]) {
              to.value = id;
              to.dispatchEvent(new Event('change'));
            }
            document.getElementById('revision-cancel').click();
          }, fixture);
          await expect(extra.locator('#revision-count')).toHaveText('Cancelled');
          await expect(extra.locator('#revision-details')).toHaveText('');
          await extra.locator('#revision-retry').click();
        }
        const normal = extra.locator('#revision-details .revision-change');
        await expect(normal).toHaveCount(10);
        if (
          handoffCheck &&
          (await extra.locator('#revision-count').getAttribute('data-ui-text')) === 'Cancelled'
        )
          throw Error('Retry retained the localized cancellation');
        const pageOne = await normal.allTextContents();
        await extra.locator('#revision-next').click();
        await expect(normal).toHaveCount(2);
        if (
          !pageOne[0].startsWith('+ ') ||
          JSON.stringify(pageOne.concat(await normal.allTextContents()).sort()) !==
            JSON.stringify(all.sort())
        )
          throw Error('Revision and merge rows disagree');
        await extra.close();
      }
      await openDrafts(tab);
      await tab.locator('#backup-file').setInputFiles(file(pair.checkpoint));
      await tab.locator('#drafts-dialog').waitFor({ state: 'hidden' });
      await openDrafts(tab);
      await tab.locator('#document-history').click();
      if (version === 'compact' || version === 'reviews' || version === 'graph') {
        const receive = async (action) => {
          const ready = tab.waitForEvent('download');
          await action();
          const parts = [];
          for await (const part of await (await ready).createReadStream()) parts.push(part);
          return JSON.parse(Buffer.concat(parts));
        };

        if (version === 'reviews' || version === 'graph') {
          const makeArchives = (maxVisits) =>
            tab.evaluate(
              async ({ checkpoint, maxVisits }) => {
                const { DocumentSession, AnalysisReview, getRuleProfile } =
                  await import('/sdk/index.js');
                const doc = DocumentSession.open(checkpoint);
                const target = doc.getSnapshot().revisionId;
                const parents = doc.listRevisions().find((r) => r.current).parentRevisionIds;
                const result = [];
                for (const id of parents) {
                  const review = AnalysisReview.forRevision(
                    doc.getRevision(id),
                    {
                      scoring: getRuleProfile('japanese-territory').scoring,
                    },
                    { maxVisits },
                  );
                  await review.run(
                    {
                      id: 'fixture',
                      async analyze(request) {
                        return {
                          requestId: request.id,
                          contextKey: request.context.key,
                          root: { winProbabilityBlack: 0.45, scoreLeadBlack: 1, visits: 16 },
                          candidates: [
                            {
                              move: null,
                              rank: 0,
                              principalVariation: [null],
                              scoreLeadBlack: 1,
                              winProbabilityBlack: 0.45,
                              visits: 16,
                            },
                          ],
                        };
                      },
                    },
                    {
                      engine: 'fixture',
                      executableSha256: 'a'.repeat(64),
                      modelSha256: 'b'.repeat(64),
                      configSha256: 'c'.repeat(64),
                    },
                  );
                  result.push(JSON.parse(await review.save()));
                }
                return { target, result };
              },
              { checkpoint: pair.checkpoint, maxVisits },
            );
          const archives = await makeArchives(256);
          await tab.locator('#revision-to').selectOption(archives.target);
          await tab.locator('#review-left').setInputFiles(file(archives.result[0]));
          await tab.locator('#review-right').setInputFiles(file(archives.result[1]));
          const combined = await receive(() => tab.locator('#review-combine').click());
          if (
            JSON.stringify(combined.rows) !== JSON.stringify(archives.result[0].rows) ||
            !(await tab.locator('#revision-reuse-count').textContent()).includes('Shared 1')
          )
            throw Error('Incorrect review handoff');
          await tab.evaluate(
            async ({ checkpoint, combined }) => {
              const { DocumentSession, AnalysisReview, getRuleProfile } =
                await import('/sdk/index.js');
              const review = await AnalysisReview.openRevision(
                DocumentSession.open(checkpoint).getSnapshot(),
                { scoring: getRuleProfile('japanese-territory').scoring },
                JSON.stringify(combined),
              );
              if (review.readyCount !== 1 || review.plan().positions.length)
                throw Error('Downloaded review could not be resumed');
            },
            { checkpoint: pair.checkpoint, combined },
          );
          if (reanalysis) {
            const targetTab = await ctx.newPage();
            const sent = [];
            targetTab.on('websocket', (socket) =>
              socket.on('framesent', ({ payload }) => sent.push(String(payload))),
            );
            await targetTab.goto(address + '/studio/');
            const checkpoint = await targetTab.evaluate(async (input) => {
              const { DocumentSession } = await import('/sdk/index.js');
              const doc = DocumentSession.open(input);
              doc.transact({
                baseRevision: doc.getSnapshot().revisionId,
                transactionId: 'later',
                operations: [{ op: 'comment', text: 'Keep until confirmed' }],
              });
              return doc.createCheckpoint();
            }, pair.checkpoint);
            await openDrafts(targetTab);
            const get = (id) => targetTab.locator('#' + id);
            await get('backup-file').setInputFiles(file(checkpoint));
            await get('drafts-dialog').waitFor({ state: 'hidden' });
            if (handoffCheck) {
              await get('app-menu').click();
              await targetTab.locator('[data-board-menu-section="review"]').click();
              await get('review-budget').fill('0');
              await get('review-close').click();
            }
            await openDrafts(targetTab);
            await get('document-history').click();
            await get('revision-to').selectOption(archives.target);
            if (handoffCheck) {
              const large = await makeArchives(257);
              large.result[1].rows[0].result.root.scoreLeadBlack = 3;
              await get('review-left').setInputFiles(file(large.result[0]));
              await get('review-right').setInputFiles(file(large.result[1]));
              await get('review-combine').click();
              await expect(get('revision-analysis')).toContainText('256-visit limit');
              await expect(targetTab.locator('.reuse-rows input')).toBeDisabled();
              if (await get('revision-plan').count())
                throw Error('Over-budget plan offered restoration');
              await expect(get('comment')).toHaveValue('Keep until confirmed');
            }
            const different = JSON.parse(JSON.stringify(archives.result[1]));
            different.rows[0].result.root.scoreLeadBlack = 3;
            await get('review-left').setInputFiles(file(archives.result[0]));
            await get('review-right').setInputFiles(file(different));
            await get('review-combine').click();
            await expect(get('revision-analysis')).toContainText('Conflicting results');
            await expect(get('revision-plan')).toBeDisabled();
            await targetTab.locator('.reuse-rows input').check();
            targetTab.once('dialog', (d) => d.dismiss());
            await get('revision-plan').click();
            await expect(get('comment')).toHaveValue('Keep until confirmed');
            await expect(get('drafts-dialog')).toBeVisible();
            if (handoffCheck) await expect(get('review-budget')).toHaveValue('0');
            targetTab.once('dialog', (d) => d.accept());
            await get('revision-plan').click();
            await targetTab.locator('#unsaved button[value="discard"]').click();
            await expect(get('comment')).toHaveValue(prefix + 'left');
            await expect(get('review-list')).toHaveValue('1');
            if (handoffCheck) {
              await expect(get('review-budget')).toHaveValue('0');
              await expect(get('review-run')).toBeDisabled();
              await get('review-budget').fill('');
            }
            await expect(get('review-run')).not.toBeDisabled();
            await expect(get('review-estimate')).toContainText('1 position');
            await get('new').click();
            await expect(get('review-panel')).not.toBeVisible();
            await expect(get('review-list')).toHaveValue('');
            if (sent.length) throw Error('Preparing a selection sent engine traffic');
            await targetTab.close();
          }
          await tab.locator('#revision-to').selectOption(pair.left);
          if (
            (await tab.locator('#merge-reviews').isVisible()) ||
            (await tab.locator('#review-left').inputValue())
          )
            throw Error('Stale parent files');
        }
        await tab.locator('#revision-from').selectOption(pair.left);
        await tab.locator('#revision-to').selectOption(pair.right);
        if (comparison) await checkChange('#revision-details');
        if (version === 'graph') {
          if (await tab.locator('#delta-compact').isDisabled())
            throw Error('Second parent cannot use an offer');
          const direct = await receive(() => tab.locator('#delta-export').click());
          if (
            direct.bases[0].revisionId !== pair.right ||
            direct.entries.length !== 2 ||
            direct.entries.some((row) => row.revisionId === pair.right)
          )
            throw Error('Second parent export repeated its own history');
        }
        const offer = await receive(() => tab.locator('#delta-bases').click());
        if (offer.bases.length !== 2 || JSON.stringify(offer).includes('SZ['))
          throw Error('Invalid fingerprint exchange');
        await tab.locator('#revision-to').selectOption(pair.checkpoint.initialRevisionId);
        const short = await receive(() => tab.locator('#delta-offer').setInputFiles(file(offer)));
        const full = await receive(() => tab.locator('#delta-export').click());
        if (
          short.entries.length !== 1 ||
          short.bases.length !== 3 ||
          full.entries.length !== 3 ||
          short.head !== full.head
        )
          throw Error('Incorrect revision exclusion or fallback');
      }
      await tab.locator('#delta-input').setInputFiles(file(pair.delta));
      const selector = tab.locator('#merge-common');
      await selector.waitFor();
      if (
        (await selector.inputValue()) ||
        (await tab.locator('#merge-preview').isEnabled()) ||
        (await tab.locator('#merge-apply').isEnabled())
      )
        throw Error('Unconfirmed common revision');
      await selector.selectOption(pair.right);
      await tab.locator('#merge-preview').click();
      await tab.locator('#merge-result').waitFor();
      await selector.selectOption(pair.left);
      if (await tab.locator('#merge-apply').isEnabled())
        throw Error('Old preview remained applicable');
      await tab.locator('#merge-preview').click();
      if (comparison) await checkChange('#merge-result');
      await tab.locator('#merge-apply').click();
      await tab.locator('#unsaved button[value="cancel"]').click();
      await expect(tab.locator('#comment')).toHaveValue(prefix + 'left');
      await tab.locator('#merge-apply').click();
      await tab.locator('#unsaved button[value="discard"]').click();
      await expect(tab.locator('#comment')).toHaveValue(prefix + 'right');
      await openDrafts(tab);
      const ready = tab.waitForEvent('download');
      await tab.locator('#document-save').click();
      const chunks = [];
      for await (const chunk of await (await ready).createReadStream()) chunks.push(chunk);
      const saved = JSON.parse(Buffer.concat(chunks)).revisions.at(-1);
      if (
        saved.merge.commonRevision !== pair.left ||
        saved.parentRevisionIds[1] !== pair.delta.head
      )
        throw Error('Lost selected common revision or second parent');
    } finally {
      await ctx.close();
    }
  }
  const historyContext = await rootPage.context().browser().newContext({ locale: 'en-US' });
  try {
    const originalPage = await historyContext.newPage();
    await originalPage.goto(address + '/studio/');
    await openDrafts(originalPage);
    await expect(originalPage.locator('#history-autosave')).not.toBeChecked();
    await originalPage.locator('#history-autosave').check();
    await expect(originalPage.locator('#draft-status')).toHaveText('Draft saved');
    await originalPage.locator('#draft-close').click();
    await originalPage.locator('#comment').fill('persisted revision');
    await originalPage.locator('#comment').blur();
    await expect(originalPage.locator('#draft-status')).toHaveText('Draft saved');
    const stored = await records(originalPage);
    const id = stored.entries[0].id;
    const linked = stored.drafts.find((row) => Array.isArray(row.id) && row.id[1] === historyKey);
    if (!linked || linked.revision !== stored.entries[0].revision || !linked.historyToken)
      throw Error('Missing atomic history');
    // Force the fallback writer and abort after the sidecar put, before the v1 put.
    await originalPage.evaluate(() => {
      Object.defineProperty(window, 'Worker', { value: undefined });
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, ...args) {
        if (this.name === 'drafts' && value.checkpoint && value.historyToken)
          throw new DOMException('History quota fixture', 'QuotaExceededError');
        return put.call(this, value, ...args);
      };
    });
    await originalPage.locator('#comment').fill('must not replace last good revision');
    await originalPage.locator('#comment').blur();
    await expect(originalPage.locator('#draft-status')).toContainText('Storage full.');
    const failed = await records(originalPage);
    if (
      failed.entries[0].revision !== linked.revision ||
      failed.drafts.some((row) => row.historyToken !== linked.historyToken)
    )
      throw Error('Partial history survived a failed checkpoint write');
    await originalPage.close();
    const reopened = await historyContext.newPage();
    await reopened.goto(address + '/studio/');
    await openDrafts(reopened);
    await choose(reopened, id);
    await reopened.locator('#draft-restore').click();
    await expect(reopened.locator('#comment')).toHaveValue('persisted revision');
    await openDrafts(reopened);
    await expect(reopened.locator('#history-autosave')).toBeChecked();
    reopened.once('dialog', (d) => d.dismiss());
    await reopened.locator('#history-autosave').click();
    await expect(reopened.locator('#history-autosave')).toBeChecked();
    await reopened.locator('#document-history').click();
    await expect(reopened.locator('#revision-to option')).toHaveCount(2);
    await reopened.evaluate(
      async ([draftId, key]) => {
        await new Promise((resolve, reject) => {
          const request = indexedDB.open('banora.studio.drafts', 1);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('drafts', 'readwrite');
            const drafts = tx.objectStore('drafts');
            const row = drafts.get([draftId, key]);
            row.onsuccess = () => drafts.put({ ...row.result, revision: row.result.revision + 1 });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => reject(tx.error);
          };
        });
      },
      [id, historyKey],
    );
    const fallback = await historyContext.newPage();
    await fallback.goto(address + '/studio/');
    await openDrafts(fallback);
    await choose(fallback, id);
    await fallback.locator('#draft-restore').click();
    await expect(fallback.locator('#draft-board-only')).toBeVisible();
    await expect(fallback.locator('#comment')).toHaveValue('');
    await fallback.evaluate(async (draftId) => {
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('banora.studio.drafts', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('drafts', 'readwrite');
          const drafts = tx.objectStore('drafts');
          const row = drafts.get(draftId);
          row.onsuccess = () => drafts.put({ ...row.result, historyToken: crypto.randomUUID() });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      });
    }, id);
    await fallback.locator('#draft-board-only').click();
    await expect(fallback.locator('#draft-message')).toHaveText('Draft changed. Refresh or retry.');
    await expect(fallback.locator('#comment')).toHaveValue('');
    await fallback.locator('#draft-restore').click();
    await expect(fallback.locator('#draft-board-only')).toBeVisible();
    await fallback.locator('#draft-board-only').click();
    await expect(fallback.locator('#comment')).toHaveValue('persisted revision');
    await openDrafts(fallback);
    await expect(fallback.locator('#history-autosave')).not.toBeChecked();
    await fallback.close();
    await choose(reopened, id);
    await reopened.locator('#draft-delete').click();
    await reopened.locator('#draft-delete').click();
    await expect(reopened.locator('#draft-message')).toHaveText('Draft deleted.');
    const after = await records(reopened);
    if (after.drafts.some((row) => row.id === id || row.id[0] === id))
      throw Error('History survived deletion');
  } finally {
    await historyContext.close();
  }

  const lifecycleContext = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const lifecycle = await lifecycleContext.newPage();
  lifecycle.on('pageerror', (error) => errors.push(error.message));
  try {
    await lifecycle.goto(`${address}/studio/`);
    await lifecycle.locator('#comment').fill('lifecycle saved');
    await lifecycle.locator('#comment').blur();
    await expect(lifecycle.locator('#draft-status')).toHaveText('Draft saved');
    const saved = (await records(lifecycle)).drafts[0];
    await openDrafts(lifecycle);
    await choose(lifecycle, saved.id);
    await lifecycle.locator('#draft-close').click();
    // Hold a real write transaction so autosave is pending when deletion waits for it.
    await lifecycle.evaluate(async () => {
      const request = indexedDB.open('banora.studio.drafts', 1);
      await new Promise((resolve, reject) => {
        request.onsuccess = resolve;
        request.onerror = reject;
      });
      const db = request.result;
      const blocker = db.transaction(['entries', 'drafts'], 'readwrite');
      let held = true;
      const deadline = setTimeout(() => {
        held = false;
      }, 7000);
      const finished = new Promise((resolve, reject) => {
        blocker.oncomplete = resolve;
        blocker.onabort = reject;
      });
      const keepAlive = () => {
        if (held) blocker.objectStore('entries').get('lifecycle-lock').onsuccess = keepAlive;
      };
      keepAlive();
      const transaction = IDBDatabase.prototype.transaction;
      const put = IDBObjectStore.prototype.put;
      window.lifecycleWriteStarted = false;
      let failed;
      const saveFailed = new Promise((resolve) => {
        failed = resolve;
      });
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = transaction.apply(this, args);
        if (args[1] === 'readwrite' && !window.lifecycleWriteStarted) {
          window.lifecycleWriteStarted = true;
          tx.addEventListener('abort', failed, { once: true });
        }
        return tx;
      };
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'drafts')
          throw new DOMException('Fixture quota denial', 'QuotaExceededError');
        return put.apply(this, args);
      };
      window.releaseLifecycleWrite = async () => {
        held = false;
        clearTimeout(deadline);
        await finished;
        db.close();
        await saveFailed;
        await new Promise(requestAnimationFrame);
        IDBDatabase.prototype.transaction = transaction;
        IDBObjectStore.prototype.put = put;
      };
    });
    await openDrafts(lifecycle);
    await lifecycle.locator('#draft-restore').click();
    await expect(lifecycle.locator('#draft-restore')).toBeDisabled();
    await lifecycle.locator('#draft-close').click();
    await lifecycle.locator('#comment').fill('lifecycle pending');
    await lifecycle.locator('#comment').blur();
    await lifecycle.waitForFunction(() => window.lifecycleWriteStarted);
    await openDrafts(lifecycle);
    await lifecycle.locator('#draft-delete').click();
    await lifecycle.locator('#draft-delete').click();
    await expect(lifecycle.locator('#draft-autosave')).not.toBeChecked();
    await expect(lifecycle.locator('#draft-delete')).toBeDisabled();
    await lifecycle.locator('#draft-close').click();
    await lifecycle.evaluate(() => window.releaseLifecycleWrite());
    await openDrafts(lifecycle);
    await expect(lifecycle.locator('#draft-message')).toHaveText('');
    const retained = await records(lifecycle);
    if (
      !retained.entries.some((entry) => entry.id === saved.id) ||
      !retained.drafts.some(
        (draft) => draft.id === saved.id && draft.checkpoint.sgf === saved.checkpoint.sgf,
      )
    )
      throw Error('Closing recovery while autosave failed still deleted the saved draft');
    await expect(lifecycle.locator('#comment')).toHaveValue('lifecycle pending');
    await expect(lifecycle.locator('#dirty')).toHaveText('Unsaved changes');
    await choose(lifecycle, saved.id);
    await lifecycle.locator('#draft-delete').click();
    await lifecycle.locator('#draft-delete').click();
    await expect(lifecycle.locator('#draft-message')).toHaveText('Draft deleted.');
    if ((await records(lifecycle)).entries.some((entry) => entry.id === saved.id))
      throw Error('An active confirmed deletion did not remove the saved draft');

    // Another tab removes the selected entry while a refresh is waiting on storage.
    await lifecycle.evaluate(async (draft) => {
      const request = indexedDB.open('banora.studio.drafts', 1);
      await new Promise((resolve, reject) => {
        request.onsuccess = resolve;
        request.onerror = reject;
      });
      const db = request.result;
      const seed = db.transaction(['entries', 'drafts'], 'readwrite');
      for (const id of ['refresh-a', 'refresh-b']) {
        const value = { ...draft, id, filename: `${id}.sgf` };
        const { checkpoint: _checkpoint, ...entry } = value;
        seed.objectStore('entries').put(entry);
        seed.objectStore('drafts').put(value);
      }
      await new Promise((resolve, reject) => {
        seed.oncomplete = resolve;
        seed.onabort = reject;
      });
      db.close();
    }, saved);
    await choose(lifecycle, 'refresh-a');
    await lifecycle.locator('#draft-delete').click();
    await lifecycle.locator('#draft-list').selectOption('refresh-b');
    await expect(lifecycle.locator('#draft-delete')).toHaveText('Delete draft');
    await expect(lifecycle.locator('#draft-message')).toHaveText('');
    await lifecycle.locator('#draft-list').selectOption('refresh-a');
    await lifecycle.locator('#draft-delete').click();
    await lifecycle.evaluate(async () => {
      const request = indexedDB.open('banora.studio.drafts', 1);
      await new Promise((resolve, reject) => {
        request.onsuccess = resolve;
        request.onerror = reject;
      });
      const db = request.result;
      const tx = db.transaction(['entries', 'drafts'], 'readwrite');
      for (const name of ['entries', 'drafts']) tx.objectStore(name).delete('refresh-a');
      let held = true;
      const deadline = setTimeout(() => {
        held = false;
      }, 7000);
      const keepAlive = () => {
        if (held) tx.objectStore('entries').get('refresh-lock').onsuccess = keepAlive;
      };
      keepAlive();
      const finished = new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = reject;
      });
      window.finishDraftRefresh = async () => {
        held = false;
        clearTimeout(deadline);
        await finished;
        db.close();
      };
    });
    await lifecycle.locator('#draft-refresh').click();
    await expect(lifecycle.locator('#draft-delete')).toHaveText('Delete draft');
    await expect(lifecycle.locator('#draft-delete-cancel')).not.toBeVisible();
    await expect(lifecycle.locator('#draft-message')).toHaveText('');
    await lifecycle.locator('#draft-delete').click();
    await lifecycle.evaluate(() => window.finishDraftRefresh());
    await expect(lifecycle.locator('#draft-list')).toHaveValue('refresh-b');
    await expect(lifecycle.locator('#draft-delete')).toHaveText('Delete draft');
    await expect(lifecycle.locator('#draft-message')).toHaveText('');
    await expect(lifecycle.locator('#draft-delete-cancel')).not.toBeVisible();
    await lifecycle.locator('#draft-delete').click();
    await expect(lifecycle.locator('#draft-delete')).toHaveText('Confirm delete');
    if (!(await records(lifecycle)).entries.some((entry) => entry.id === 'refresh-b'))
      throw Error('Refreshed selection was deleted without a new confirmation');
    await lifecycle.locator('#draft-delete').click();
    await expect(lifecycle.locator('#draft-message')).toHaveText('Draft deleted.');
    if ((await records(lifecycle)).entries.some((entry) => entry.id === 'refresh-b'))
      throw Error('Confirmed deletion did not target the refreshed selection');
  } finally {
    await lifecycleContext.close();
  }

  if (rootPage.context().browser().browserType().name() === 'chromium') {
    const closedContext = await rootPage.context().browser().newContext({ locale: 'en-US' });
    const closedPage = await closedContext.newPage();
    let protocol;
    try {
      await closedPage.addInitScript(() => {
        window.draftOpens = 0;
        window.draftCloses = 0;
        const open = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function (...args) {
          const request = open.apply(this, args);
          if (args[0] === 'banora.studio.drafts') {
            window.draftOpens++;
            request.addEventListener('success', () => {
              request.result.addEventListener('close', () => window.draftCloses++);
            });
          }
          return request;
        };
      });
      await closedPage.goto(`${address}/studio/`);
      await closedPage.locator('#comment').fill('Keep editable work after storage closure');
      await closedPage.locator('#comment').blur();
      await expect(closedPage.locator('#draft-status')).toHaveText('Draft saved');
      await openDrafts(closedPage);
      protocol = await closedContext.newCDPSession(closedPage);
      await protocol.send('Storage.clearDataForOrigin', {
        origin: address,
        storageTypes: 'indexeddb',
      });
      await closedPage.waitForFunction(() => window.draftCloses === 1);
      await closedPage.locator('#draft-refresh').click();
      await expect(closedPage.locator('#draft-list')).toHaveText('No saved drafts');
      if ((await closedPage.evaluate(() => window.draftOpens)) !== 2)
        throw Error('Explicit refresh did not reopen the forcibly closed draft connection');
      await expect(closedPage.locator('#comment')).toHaveValue(
        'Keep editable work after storage closure',
      );
      await expect(closedPage.locator('#dirty')).toHaveText('Unsaved changes');
      await closedPage.locator('#draft-close').click();
      await closedPage
        .locator('#comment')
        .fill('Keep editable work after storage closure; continued editing');
      await closedPage.locator('#comment').blur();
      await expect(closedPage.locator('#draft-status')).toHaveText(
        'Draft changed. Refresh or retry.',
      );
      await openDrafts(closedPage);
      await closedPage.locator('#draft-retry').click();
      await expect(closedPage.locator('#draft-status')).toHaveText('Draft saved');
      const resumed = await records(closedPage);
      if (
        resumed.entries.length !== 1 ||
        resumed.drafts.length !== 1 ||
        !resumed.drafts[0].checkpoint.sgf.includes(
          'Keep editable work after storage closure; continued editing',
        )
      )
        throw Error('Explicit retry did not preserve current work after database deletion');
    } finally {
      await protocol?.detach();
      await closedContext.close();
    }
  }

  const denied = await page.context().newPage();
  denied.on('dialog', (dialog) => dialog.accept());
  await denied.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Fixture denial', 'SecurityError');
    };
  });
  await denied.goto(`${address}/studio/`);
  await denied.locator('#comment').fill('denied but editable');
  await denied.locator('#comment').blur();
  await expect(denied.locator('#draft-status')).toHaveText(
    'Local storage unavailable. Download a backup.',
  );
  await openDrafts(denied);
  const deniedEvent = denied.waitForEvent('download');
  await denied.locator('#backup-save').click();
  await (await deniedEvent).saveAs('output/playwright/recovery-denied.banora.json');
  await expect(denied.locator('#dirty')).toHaveText('Unsaved changes');
  await denied.close();
  await page.close();
  if (errors.length) throw Error(`Recovery page errors: ${errors.join('; ')}`);
  return 'banora-recovery-complete';
};
