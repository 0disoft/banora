// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (root, _studio, url) => {
  const context = await root.context().browser().newContext({ locale: 'en-US' });
  const origin = new URL(url).origin;
  const assert = (value, message) => {
    if (!value) throw Error(message);
  };
  await context.addInitScript(() => {
    const add = IDBObjectStore.prototype.add;
    window.reviewWrites = [];
    IDBObjectStore.prototype.add = function (record) {
      if (record?.id?.[0] === 'local-review-base' || record?.id?.[0] === 'local-review-result')
        window.reviewWrites.push(record.id);
      return add.call(this, record);
    };
  });
  const first = await context.newPage();
  const second = await context.newPage();
  const sent = new Map([
    [first, []],
    [second, []],
  ]);
  const stale = new URL(url).searchParams.has('deleteActive') ? await context.newPage() : undefined;
  if (stale) sent.set(stale, []);
  const selector = (page, id) => page.locator('#' + id);
  const wait = (page, id, value) => selector(page, id).filter({ hasText: value }).waitFor();
  const click = (page, id) => selector(page, id).click();
  const jobs = (page) => selector(page, 'review-saved-jobs');
  const titles = (page) => jobs(page).locator('option').allTextContents();
  const open = async (page) => {
    await click(page, 'app-menu');
    await page.locator('[data-board-menu-section="review"]').click();
    await selector(page, 'review-panel').waitFor();
  };
  const upload = async (page, name, komi) => {
    await selector(page, 'file').setInputFiles({
      name: name + '.sgf',
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from(
        '(;SZ[9]KM[' + komi + ']GN[' + name + '];B[aa];W[bb];B[cc];W[dd];B[ee];W[ff])',
      ),
    });
    await wait(page, 'status', 'Opened ' + name + '.sgf.');
  };
  const choose = async (page, filename) => {
    const item = jobs(page).locator('option').filter({ hasText: filename });
    await item.waitFor({ state: 'attached' });
    await jobs(page).selectOption(await item.getAttribute('value'));
  };
  const release = async (page) => {
    await click(page, 'review-disconnect');
    const deadline = Date.now() + 10_000;
    for (;;) {
      const reply = await page.request.get(origin + '/__banora/katago', {
        headers: { Origin: origin },
      });
      if (reply.status() === 426) return;
      assert(Date.now() < deadline, 'KataGo connection did not release');
      await new Promise((done) => setTimeout(done, 50));
    }
  };
  try {
    for (const page of sent.keys()) {
      page.on('websocket', (socket) =>
        socket.on('framesent', ({ payload }) => {
          const query = JSON.parse(String(payload));
          if (query.id.startsWith('review-')) sent.get(page).push(query.moves.length);
        }),
      );
      await page.goto(url);
      await selector(page, 'language').selectOption('en');
    }
    await upload(first, 'Partial', 7.5);
    await open(first);
    await click(first, 'review-run');
    await wait(first, 'review-count', '4 / 7');
    await wait(first, 'review-storage-status', 'Review progress saved');
    await wait(first, 'review-engine-profile', 'Profile Integration');
    await release(first);
    const writes = await first.evaluate(() => window.reviewWrites);
    assert(
      writes.filter(([kind]) => kind === 'local-review-base').length === 1,
      'Source or base was rewritten',
    );
    assert(
      writes
        .filter(([kind]) => kind === 'local-review-result')
        .map((key) => key[2])
        .sort()
        .join() === '0,1,2,3',
      'The paused review rewrote or lost completed rows',
    );

    // Rebuild the v0.11 single-slot IndexedDB representation before opening it in a second window.
    await first.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const open = indexedDB.open('banora.studio.drafts', 1);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const request = (query) =>
        new Promise((resolve, reject) => {
          query.onsuccess = () => resolve(query.result);
          query.onerror = () => reject(query.error);
        });
      try {
        const read = db.transaction('drafts', 'readonly').objectStore('drafts');
        const records = await request(read.getAll());
        const [{ id, revision }] = records.find(
          (record) => record.id?.[0] === 'local-review-catalog',
        ).jobs;
        const base = records.find((record) => record.id?.[0] === 'local-review-base');
        const rows = records.filter((record) => record.id?.[0] === 'local-review-result');
        const progress = JSON.parse(await base.progress.text());
        for (const row of rows) progress.rows[row.index] = JSON.parse(await row.text.text());
        const write = db.transaction('drafts', 'readwrite');
        const done = new Promise((resolve, reject) => {
          write.oncomplete = resolve;
          write.onabort = () => reject(write.error);
        });
        const store = write.objectStore('drafts');
        for (const row of rows) store.delete(row.id);
        store.delete(base.id);
        store.delete(['local-review-catalog']);
        store.put({ id: ['local-review-source'], source: base.source });
        store.put({
          id: ['local-review-job'],
          schemaVersion: 'banora.studio-review-job/v1',
          revision,
          jobId: id,
          progress: new Blob([JSON.stringify(progress)]),
        });
        await done;
      } finally {
        db.close();
      }
    });
    await open(second);
    await choose(second, 'Partial.sgf');
    if (new URL(url).searchParams.has('deleteActive')) {
      const before = await selector(second, 'game-name').textContent();
      await second.evaluate(() => {
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (stores, mode, ...rest) {
          if (
            this.name === 'banora.studio.drafts' &&
            mode === 'readonly' &&
            stores.includes('drafts')
          ) {
            IDBDatabase.prototype.transaction = transaction;
            throw new DOMException('Storage access denied', 'SecurityError');
          }
          return transaction.call(this, stores, mode, ...rest);
        };
      });
      await click(second, 'review-restore');
      await second.waitForFunction(() => !document.getElementById('review-restore').disabled);
      const failure = await selector(second, 'review-status').textContent();
      assert(
        failure.includes('Local storage unavailable'),
        'Unexpected restore failure: ' + failure,
      );
      assert(
        (await selector(second, 'game-name').textContent()) === before,
        'Failed restore replaced the board',
      );
    }
    await click(second, 'review-restore');
    await wait(second, 'review-status', 'Local review restored');
    await wait(second, 'review-count', '4 / 7');
    assert(!sent.get(second).length, 'Restoring a legacy review started the engine');
    if (stale) {
      await open(stale);
      await choose(stale, 'Partial.sgf');
    }
    await click(second, 'review-run');
    await wait(second, 'review-status', 'Review complete');
    await wait(second, 'review-storage-status', 'Review progress saved');
    assert(
      sent.get(second).sort().join() === '4,5,6',
      'Legacy restore reanalyzed completed positions',
    );
    await release(second);

    if (stale) {
      // The selection predates the second window's migration and progress commit.
      const selectedId = await jobs(stale).inputValue();
      assert(selectedId, 'Expected a specific recovery copy');
      stale.once('dialog', (dialog) => dialog.accept());
      await click(stale, 'review-remove');
      await wait(stale, 'review-storage-status', 'Another window updated');
      assert((await jobs(stale).inputValue()) === selectedId, 'Lost the updated recovery copy');
      await click(stale, 'review-restore');
      await wait(stale, 'review-status', 'Local review restored');
      await wait(stale, 'game-name', 'Partial');
      await wait(stale, 'review-count', '7 / 7');
      assert(!sent.get(stale).length, 'Restoring after a delete conflict re-ran analysis');
      await stale.close();
    }

    await click(first, 'review-run');
    await wait(first, 'review-status', 'Review complete');
    await wait(first, 'review-storage-status', 'Another window updated');
    await release(first);
    await click(second, 'review-close');
    await click(second, 'new');
    await upload(second, 'Independent', 7.5);
    await open(second);
    await click(second, 'review-run');
    await wait(second, 'review-status', 'Review complete');
    await wait(second, 'review-storage-status', 'Review progress saved');
    await release(second);
    await first.reload();
    await open(first);
    await choose(first, 'Partial.sgf');
    await click(first, 'review-restore');
    await wait(first, 'review-status', 'Local review restored');
    await wait(first, 'review-count', '7 / 7');
    await wait(first, 'game-name', 'Partial');
    await choose(first, 'Independent.sgf');
    await click(first, 'review-restore');
    await wait(first, 'game-name', 'Independent');
    await wait(first, 'review-status', 'Local review restored');
    await wait(first, 'review-count', '7 / 7');
    if (new URL(url).searchParams.has('deleteActive')) await choose(second, 'Partial.sgf');
    await choose(first, 'Partial.sgf');
    first.once('dialog', (dialog) => dialog.accept());
    await click(first, 'review-remove');
    await wait(first, 'review-status', 'recovery copy deleted');
    assert(
      (await titles(first)).every((label) => !label.includes('Partial.sgf')),
      'A deleted review was listed again',
    );
    assert(
      (await titles(first)).some((label) => label.includes('Independent.sgf')),
      'Deleting one job removed a different job',
    );
    if (new URL(url).searchParams.has('deleteActive')) {
      second.once('dialog', (dialog) => dialog.accept());
      await click(second, 'review-remove');
      await jobs(second)
        .locator('option')
        .filter({ hasText: 'Partial.sgf' })
        .waitFor({ state: 'detached' });
      await second.waitForFunction(() => !document.getElementById('review-saved-jobs').disabled);
      assert(
        (await selector(second, 'review-storage-status').textContent()).includes(
          'Review progress saved',
        ),
        'Removing an already deleted copy reported a conflict on the independent review',
      );
      await wait(second, 'review-status', 'recovery copy deleted');
      assert(
        (await titles(second)).some((label) => label.includes('Independent.sgf')),
        'Repeated deletion lost the independent recovery copy',
      );
      await wait(second, 'review-count', '7 / 7');
    }
    for (let index = 2; index <= 5; index++) {
      await click(first, 'review-close');
      await click(first, 'new');
      await upload(first, 'Capacity-' + index, 7.5);
      await open(first);
      await click(first, 'review-run');
      await wait(first, 'review-status', 'Review complete');
      await wait(
        first,
        'review-storage-status',
        index <= 4 ? 'Review progress saved' : 'Local review storage is full',
      );
    }
    const kept = await titles(first);
    assert(
      kept.length === 5 &&
        kept.some((label) => label.includes('Independent.sgf')) &&
        kept.every((label) => !label.includes('Capacity-5')),
      'Capacity evicted an existing review',
    );
    if (new URL(url).searchParams.has('deleteActive')) {
      await choose(first, 'Capacity-4.sgf');
      first.once('dialog', (dialog) => dialog.accept());
      await click(first, 'review-remove');
      await wait(first, 'review-storage-status', 'Review progress saved');
      await choose(first, 'Capacity-5.sgf');
      first.once('dialog', (dialog) => dialog.accept());
      await click(first, 'review-remove');
      await jobs(first)
        .locator('option')
        .filter({ hasText: 'Capacity-5.sgf' })
        .waitFor({ state: 'detached' });
      await wait(first, 'review-status', 'recovery copy deleted');
      assert(
        (await selector(first, 'review-storage-status').textContent()) === '',
        'Deleted active review still reports saved progress',
      );
      await wait(first, 'review-count', '7 / 7');

      await choose(second, 'Independent.sgf');
      await click(second, 'review-close');
      await choose(first, 'Independent.sgf');
      first.once('dialog', (dialog) => dialog.accept());
      await click(first, 'review-remove');
      await jobs(first)
        .locator('option')
        .filter({ hasText: 'Independent.sgf' })
        .waitFor({ state: 'detached' });
      await open(second);
      await jobs(second)
        .locator('option')
        .filter({ hasText: 'Independent.sgf' })
        .waitFor({ state: 'detached' });
      assert(
        !(await selector(second, 'review-storage-status').textContent()).includes(
          'Review progress saved',
        ),
        'After refresh the other window still reports a deleted review as saved',
      );
      await wait(second, 'review-storage-status', 'recovery copy deleted');
      await wait(second, 'review-count', '7 / 7');

      await choose(second, 'Capacity-2.sgf');
      await choose(first, 'Capacity-2.sgf');
      first.once('dialog', (dialog) => dialog.accept());
      await click(first, 'review-remove');
      await jobs(first)
        .locator('option')
        .filter({ hasText: 'Capacity-2.sgf' })
        .waitFor({ state: 'detached' });
      await click(second, 'review-restore');
      await wait(second, 'review-status', 'recovery copy deleted');
      await second.waitForFunction(() => !document.getElementById('review-saved-jobs').disabled);
      assert((await jobs(second).inputValue()) === '', 'A missing selection targeted another copy');
      assert(
        await selector(second, 'review-remove').isDisabled(),
        'Missing job can still be deleted',
      );
      const remaining = await titles(second);
      assert(
        !remaining.some((label) => label.includes('Capacity-2.sgf')),
        'Restore still offers the deleted recovery copy',
      );
      assert(
        remaining.some((label) => label.includes('Capacity-3.sgf')),
        'Lost another recovery copy',
      );
      assert(
        (await selector(second, 'game-name').textContent()) === 'Independent',
        'Missing selection restored another job',
      );
      await wait(second, 'review-count', '7 / 7');
    }
    return 'banora-review-library-complete';
  } finally {
    await context.close();
  }
};
