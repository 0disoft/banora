Object.freeze(async (rootPage, _studioControl, url) => {
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const loc = (id) => page.locator('#' + id);
  const assert = (value, message) => {
    if (!value) throw Error(message);
  };
  const run = async () => {
    await page.goto(url);
    await loc('language').selectOption('en');
    await loc('file').setInputFiles({
      name: 'batch.sgf',
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from('(;SZ[9]KM[11.5];B[aa];W[bb];B[ee];W[ff];B[gg];W[hh];B[ii];W[ai])'),
    });
    await loc('status').filter({ hasText: 'Opened batch.sgf.' }).waitFor();
    await loc('app-menu').click();
    await page.locator('[data-board-menu-section="review"]').click();
    await loc('review-run').click();
    await loc('review-status').filter({ hasText: 'Review complete' }).waitFor();
    await page.locator('#personal-training > summary').click();
    await loc('review-color').selectOption('black');
    await loc('training-pick').filter({ hasText: '· 4' }).waitFor();
    await loc('review-color').selectOption('both');
    await loc('training-pick').filter({ hasText: '· 8' }).click();
  };
  const rows = page.locator('.training-queue > div');
  const save = loc('training-save-batch');
  const approve = async (count) => {
    for (let i = 0; i < count; i++) {
      const row = rows.nth(i);
      await row.locator(':scope > label input').check();
      const answers = row.locator('.training-candidates');
      await answers.waitFor();
      assert(await save.isDisabled(), 'Missing approval accepted');
      await answers.locator('input').first().check();
      if (i % 2) await answers.locator('select').first().selectOption('2');
      else await row.locator(':scope > div > label input').check();
    }
    await save.filter({ hasText: count + ' / ' + count }).waitFor();
  };
  const inspect = async (mode) =>
    page.evaluate(async (mode) => {
      const req = (r) =>
        new Promise((resolve, reject) => {
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      const db = await req(indexedDB.open('banora.studio.personal-training'));
      try {
        const tx = db.transaction(
          ['items', 'summaries', 'blobs', 'metadata'],
          mode ? 'readwrite' : 'readonly',
        );
        const meta = tx.objectStore('metadata');
        const [items, summaries, blobs, usage] = await Promise.all([
          req(tx.objectStore('items').getAll()),
          req(tx.objectStore('summaries').count()),
          req(tx.objectStore('blobs').count()),
          req(meta.get('usage')),
        ]);
        if (mode) await req(meta.put({ ...usage, bytes: mode === 'full' ? 33554432 : 0 }, 'usage'));
        return { items, summaries, blobs, usage };
      } finally {
        db.close();
      }
    }, mode);
  const empty = async () => {
    const state = await inspect();
    assert(
      !state.items.length &&
        !state.summaries &&
        !state.blobs &&
        !Object.keys(state.usage.references).length,
      'Partial write',
    );
  };
  try {
    await run();
    await approve(8);
    await inspect('full');
    await save.click();
    await loc('training-batch').filter({ hasText: 'Training storage limit reached' }).waitFor();
    await empty();
    await inspect('clear');
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (...args) {
        const request = put.apply(this, args);
        if (this.name === 'summaries') {
          IDBObjectStore.prototype.add = put;
          this.transaction.abort();
        }
        return request;
      };
    });
    await save.click();
    await loc('training-batch').filter({ hasText: 'Could not complete' }).waitFor();
    await empty();
    const pauseHash = () =>
      page.evaluate(() => {
        const digest = crypto.subtle.digest.bind(crypto.subtle);
        crypto.subtle.digest = async (...args) => {
          delete crypto.subtle.digest;
          await new Promise((resolve) => {
            window.releaseBatch = resolve;
          });
          return digest(...args);
        };
      });
    await loc('review-position').selectOption('0');
    await page.locator('#training-lines input').first().check();
    await pauseHash();
    await save.click();
    await page.waitForFunction(() => !!window.releaseBatch);
    await loc('training-add').click();
    await loc('training-list').locator('li').waitFor();
    const concurrent = await inspect();
    await page.evaluate(() => {
      window.releaseBatch();
      delete window.releaseBatch;
    });
    await rows.first().filter({ hasText: 'Already saved' }).waitFor();
    await loc('training-batch')
      .locator('[role=status]')
      .filter({ hasText: 'Already saved' })
      .waitFor();
    assert(
      JSON.stringify(concurrent) === JSON.stringify(await inspect()),
      'Concurrent insert was replaced or partially applied',
    );
    page.once('dialog', (dialog) => dialog.accept());
    await loc('training-list').getByRole('button', { name: 'Delete', exact: true }).click();
    await loc('training-list').locator('li').waitFor({ state: 'detached' });
    await empty();
    await pauseHash();
    await save.click();
    await page.waitForFunction(() => !!window.releaseBatch);
    await page.evaluate(() => document.querySelector('#new').click());
    await loc('board-tab-2').waitFor();
    await loc('review-panel').waitFor({ state: 'hidden' });
    await page.evaluate(() => window.releaseBatch());
    await empty();

    await run();
    await approve(8);
    await page.evaluate(() => {
      window.writes = 0;
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (names, mode, ...args) {
        if (this.name === 'banora.studio.personal-training' && mode === 'readwrite')
          window.writes++;
        return transaction.call(this, names, mode, ...args);
      };
    });
    await save.click();
    await loc('training-batch').filter({ hasText: 'Saved for practice. 8' }).waitFor();
    const state = await inspect();
    assert(await page.evaluate(() => window.writes === 1), 'Expected one write transaction');
    assert(
      state.items.length === 8 &&
        state.summaries === 8 &&
        state.blobs === 1 &&
        Object.values(state.usage.references).join() === '8',
      'Incorrect storage',
    );
    assert(
      state.items.filter((i) => i.approved[0].principalVariation.length === 2).length === 4 &&
        state.items.filter((i) => i.tree.children.some((c) => c.id === 'played')).length === 4,
      'Individual approvals lost',
    );
    await loc('training-pick').click();
    await rows.first().locator(':scope > label input').check();
    await rows.first().filter({ hasText: 'Already saved' }).waitFor();
    assert(await save.isDisabled(), 'Existing ID allowed');
    return 'banora-training-batch-complete';
  } catch (e) {
    throw Error(
      e.message +
        ' ' +
        (await loc('training-batch')
          .textContent({ timeout: 1500 })
          .catch(() => '')),
      { cause: e },
    );
  } finally {
    await context.close();
  }
});
