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
      if (new URL(url).searchParams.has('dailyStorage')) {
        assert((await answers.locator('label select').count()) === 0, 'Nested approval controls');
        await answers.locator('select').first().selectOption('2');
        assert(
          (await save.isDisabled()) && !(await answers.locator('input').first().isChecked()),
          'Changing depth approved an answer',
        );
        await answers.locator('select').first().selectOption('1');
      }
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
    if (new URL(url).searchParams.has('resumeDaily')) {
      const openDaily = async (target) => {
        await target.goto(url);
        await target.locator('#language').selectOption('en');
        await target.locator('#app-menu').click();
        await target.locator('[data-board-menu-section="review"]').click();
        await target.locator('#personal-training > summary').click();
        await target.locator('#training-resume').waitFor();
      };
      const answer = async (target) => {
        const svg = target.locator('#training-dialog [data-puzzle-board] svg');
        await svg.scrollIntoViewIfNeeded();
        const screen = await svg.evaluate((board) => {
          const point = board.createSVGPoint();
          point.x = point.y = 3.25;
          const p = point.matrixTransform(board.getScreenCTM());
          return { x: p.x, y: p.y };
        });
        await target.mouse.click(screen.x, screen.y);
      };
      const counter = async (target, n) =>
        target
          .locator('#training-counter')
          .filter({ hasText: n + ' / 3' })
          .waitFor();
      const graded = async () => (await inspect()).items.filter((i) => i.progress);
      await loc('training-limit').fill('3');
      await loc('training-plan').filter({ hasText: 'Over limit 5' }).waitFor();
      if (new URL(url).searchParams.has('dailyStorage')) {
        await page.evaluate(() => {
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name === 'metadata' && args[1] === 'daily-v1') {
              IDBObjectStore.prototype.put = put;
              throw new DOMException('Out of storage', 'QuotaExceededError');
            }
            return put.apply(this, args);
          };
        });
        await loc('training-start').click();
        await loc('training-notice').filter({ hasText: 'Check available space' }).waitFor();
        assert(
          (await loc('training-resume').isHidden()) && (await loc('training-dialog').isHidden()),
          'Failed start exposed an uncommitted queue',
        );
      }
      await loc('training-start').click();
      await counter(page, 1);
      const first = await loc('training-counter').textContent();
      await page.reload();
      await openDaily(page);
      assert(!(await graded()).length, 'Graded an unfinished question');
      await loc('training-resume').click();
      await counter(page, 1);
      assert(first === (await loc('training-counter').textContent()), 'Lost first question');
      const other = await context.newPage();
      await openDaily(other);
      await other.locator('#training-resume').click();
      await counter(other, 1);
      await answer(page);
      await loc('training-notice').filter({ hasText: 'Could not verify' }).waitFor();
      assert(!(await graded()).length, 'Stale tab committed');
      await other.locator('#training-skip').click();
      await counter(other, 2);
      await other.close();
      await openDaily(page);
      await loc('training-resume').click();
      await counter(page, 2);
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          const req = put.apply(this, args);
          if (this.name === 'items') {
            IDBObjectStore.prototype.put = put;
            this.transaction.abort();
          }
          return req;
        };
      });
      await answer(page);
      await loc('training-notice').filter({ hasText: 'Could not verify' }).waitFor();
      await openDaily(page);
      assert(!(await graded()).length, 'Grade survived rollback');
      await loc('training-resume').click();
      await counter(page, 2);
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          const req = put.apply(this, args);
          if (this.name === 'items') {
            IDBObjectStore.prototype.put = put;
            this.transaction.addEventListener('complete', () => location.reload());
          }
          return req;
        };
      });
      await Promise.all([page.waitForEvent('domcontentloaded'), answer(page)]);
      await openDaily(page);
      await loc('training-saved-plan')
        .filter({ hasText: 'Recorded 1' })
        .filter({ hasText: 'Skip 1' })
        .waitFor();
      await loc('training-resume').click();
      await counter(page, 3);
      await loc('training-close').click();
      await loc('training-resume').waitFor();
      page.once('dialog', (d) => d.dismiss());
      await loc('training-start').click();
      await loc('training-resume').click();
      await counter(page, 3);
      await loc('training-skip').click();
      await loc('training-notice').filter({ hasText: 'Recorded 1 / 3' }).waitFor();
      assert(
        (await loc('training-resume').isHidden()) && (await graded()).length === 1,
        'Finished queue or duplicate grade',
      );
      await loc('training-start').click();
      await loc('training-close').click();
      page.once('dialog', (d) => d.accept());
      await loc('training-discard-daily').click();
      await loc('training-resume').waitFor({ state: 'hidden' });
      assert((await graded()).length === 1, 'Queue deletion lost grades');
    }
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
