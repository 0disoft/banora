// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page) => {
  const context = page.context();
  const button = (tab, action) => tab.locator('#course-' + action);
  const verify = (value, problem) => {
    if (!value) throw Error(problem);
  };
  const status = (tab, text) => button(tab, 'storage-status').filter({ hasText: text }).waitFor();
  const choice = (tab, label) =>
    button(tab, 'library').getByRole('option', { name: label, exact: true });
  const select = async (tab, label) => {
    await choice(tab, label).waitFor({ state: 'attached' });
    await button(tab, 'library').selectOption({ label });
  };
  const open = async (tab) => {
    await tab.locator('#language').selectOption('en');
    await tab.locator('#app-menu').click();
    await tab.locator('[data-board-menu-section="course"]').click();
  };
  const load = async (tab, label, dirty = false) => {
    await select(tab, label);
    if (dirty) tab.once('dialog', (dialog) => dialog.accept());
    await button(tab, 'recover').click();
    await status(tab, 'Local course restored.');
  };
  const deleteDraft = async (tab, label) => {
    await select(tab, label);
    tab.once('dialog', (dialog) => dialog.accept());
    await button(tab, 'delete-local').click();
    await status(tab, 'Saved course draft deleted.');
    await choice(tab, label).waitFor({ state: 'detached' });
  };
  const download = async (tab, action) => {
    if (action === 'save' && (await button(tab, 'legacy-save').count())) {
      action = 'legacy-save';
      const menu = button(tab, action).locator('xpath=ancestor::details');
      if (!((await menu.getAttribute('open')) === '')) await menu.locator('summary').click();
    }
    const ready = tab.waitForEvent('download');
    await button(tab, action).click();
    const file = await ready;
    const parts = [];
    for await (const part of await file.createReadStream()) parts.push(part);
    await file.delete();
    return Buffer.concat(parts).toString('utf8');
  };

  await context.addInitScript(() => {
    window.courseReads = 0;
    window.courseWrites = 0;
    window.courseKey = (suffix) =>
      (document.querySelector('#course-legacy-save') ? 'course-library-v2-' : 'course-library-') +
      suffix;
    const get = IDBObjectStore.prototype.get;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.get = function (key) {
      if (Array.isArray(key) && key[0] === window.courseKey('source')) window.courseReads++;
      return get.call(this, key);
    };
    IDBObjectStore.prototype.put = function (value, key) {
      if (value?.id?.[0] === window.courseKey('source')) window.courseWrites++;
      if (window.failCourseSave && value?.id?.[0] === window.courseKey('catalog'))
        throw new DOMException('Fixture course quota', 'QuotaExceededError');
      return put.call(this, value, key);
    };
    window.courseRows = async (mode, use) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('banora.studio.drafts', 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore('entries', { keyPath: 'id' });
          request.result.createObjectStore('drafts', { keyPath: 'id' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const transaction = db.transaction('drafts', mode);
        const result = use(transaction.objectStore('drafts'));
        await new Promise((resolve, reject) => {
          transaction.oncomplete = resolve;
          transaction.onabort = () => reject(transaction.error);
        });
        return result?.map((request) => request.result);
      } finally {
        db.close();
      }
    };
  });
  await page.reload();
  const sgf = '(;SZ[5];B[aa]C[Opening note])';
  const study =
    '\ufeff' +
    JSON.stringify({
      schemaVersion: 'banora.study-project/v1',
      title: 'Source',
      checkpoint: {
        schemaVersion: 'banora.checkpoint/v1',
        sgf,
        baselineSgf: sgf,
        rules: { suicide: 'forbid', ko: 'simple', passStones: false },
        selection: { gameIndex: 0, path: [0] },
      },
      positions: [{ target: { gameIndex: 0, path: [0] }, caption: 'Opening diagram' }],
      puzzles: [],
    });
  const hash = await page.evaluate(async (source) => {
    const sha256 = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))),
      (byte) => byte.toString(16).padStart(2, '0'),
    ).join('');
    await window.courseRows('readwrite', (store) => {
      store.put({ id: ['local-course-source', sha256], source: new Blob([source]) });
      store.put({
        id: ['local-course-draft'],
        schemaVersion: 'banora.studio-course-draft/v1',
        revision: 'legacy-v16',
        title: 'Legacy course',
        lineage: '4060a4cb-99ec-4f10-aafb-74e1b1b2f5cc',
        chapters: [
          { id: 'opening', title: 'Opening', sourceSha256: sha256, positions: [0], puzzles: [] },
        ],
      });
    });
    return sha256;
  }, study);
  await open(page);
  await load(page, 'Legacy course');
  verify((await download(page, 'source')) === study, 'Migration lost the original BOM or bytes');
  const portable = JSON.parse(await download(page, 'save'));
  portable.title = 'Second course';
  await button(page, 'file').setInputFiles({
    name: 'course.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(portable)),
  });
  await status(page, 'Course draft saved on this browser.');
  await choice(page, 'Second course').waitFor({ state: 'attached' });
  verify(
    (await page.evaluate(() => window.courseWrites)) === 1,
    'A shared source was written twice',
  );

  const peer = await context.newPage();
  try {
    await peer.goto(page.url());
    await open(peer);
    await choice(peer, 'Legacy course').waitFor({ state: 'attached' });
    await choice(peer, 'Second course').waitFor({ state: 'attached' });
    verify((await peer.evaluate(() => window.courseReads)) === 0, 'Listing read the source Blobs');
    await load(peer, 'Second course');
    await button(page, 'name').fill('Latest second course');
    await status(page, 'Course draft saved on this browser.');
    verify(
      (await page.evaluate(() => window.courseWrites)) === 1,
      'A title edit rewrote the source',
    );
    await button(peer, 'name').fill('Stale draft');
    await status(peer, 'Another window saved a course.');
    verify(
      JSON.parse(await download(peer, 'save')).title === 'Stale draft',
      'A storage conflict blocked portable backup',
    );
    if (await button(peer, 'legacy-save').count()) peer.once('dialog', (dialog) => dialog.accept());
    await button(peer, 'recover').click();
    await status(peer, 'Local course restored.');
    verify(
      (await button(peer, 'name').inputValue()) === 'Latest second course',
      'Stale edit changed the stored course',
    );

    await page.evaluate(() => {
      window.failCourseSave = true;
    });
    const replacement = study.replace('Opening diagram', 'A changed diagram');
    await button(page, 'replacement').setInputFiles({
      name: 'replacement.json',
      mimeType: 'application/json',
      buffer: Buffer.from(replacement),
    });
    await status(page, 'Could not save the local course draft.');
    const replacementHash = await page.evaluate(
      async (source) =>
        Array.from(
          new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))),
          (byte) => byte.toString(16).padStart(2, '0'),
        ).join(''),
      replacement,
    );
    const orphan = await page.evaluate(
      async (digest) =>
        (
          await window.courseRows('readonly', (store) => [
            store.get([window.courseKey('source'), digest]),
          ])
        )[0] !== undefined,
      replacementHash,
    );
    verify(!orphan, 'A failed catalog transaction left an orphan source');
    await load(peer, 'Latest second course');
    verify(
      (await download(peer, 'source')) === study,
      'A quota failure removed the original source',
    );

    await deleteDraft(peer, 'Legacy course');
    const inspect = (tab) =>
      tab.evaluate(async (digest) => {
        const rows = await window.courseRows('readonly', (store) => [
          store.get([window.courseKey('source'), digest]),
          store.get([window.courseKey('reference'), digest]),
          store.get(['local-course-draft']),
          store.get(['local-course-source', digest]),
        ]);
        return [!!rows[0], rows[1]?.references ?? 0, rows[2]?.revision, !!rows[3]];
      }, hash);
    verify(
      JSON.stringify(await inspect(peer)) === '[true,1,"legacy-v16",true]',
      'Deleting one draft changed another draft or the legacy slot',
    );
    // A restored course can be warm in the worker. A storage swap under the same digest must still fail.
    await peer.evaluate(
      async ({ digest, source }) => {
        await window.courseRows('readwrite', (store) => {
          store.put({
            id: [window.courseKey('source'), digest],
            source: new Blob([source.replace('Opening diagram', 'Corrupt diagram')]),
          });
        });
      },
      { digest: hash, source: study },
    );
    await button(peer, 'recover').click();
    await status(peer, 'Could not restore the local course.');
    await button(peer, 'status')
      .filter({ hasText: 'The source differs from the saved chapter' })
      .waitFor();
    await deleteDraft(peer, 'Latest second course');
    verify(
      JSON.stringify(await inspect(peer)) === '[false,0,"legacy-v16",true]',
      'Last-reference cleanup removed the v1 recovery copy or left the library Blob',
    );
    await peer.reload();
    await open(peer);
    await button(peer, 'recover').click();
    await status(peer, 'No local course recovery copy.');

    const openPortable = async (title) => {
      await button(peer, 'file').setInputFiles({
        name: 'bounded-course.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ ...portable, title })),
      });
    };
    for (let index = 1; index <= 20; index++) {
      const title = 'Draft ' + index;
      await openPortable(title);
      await choice(peer, title).waitFor({ state: 'attached' });
    }
    await button(peer, 'name').fill('Updated at capacity');
    await choice(peer, 'Updated at capacity').waitFor({ state: 'attached' });
    verify(
      JSON.parse(await download(peer, 'save')).title === 'Updated at capacity',
      'An existing draft could not update at capacity',
    );
    if (await button(peer, 'legacy-save').count()) peer.once('dialog', (dialog) => dialog.accept());
    await openPortable('Unsaved at capacity');
    await status(peer, 'The local course library is full.');
    verify(
      (await button(peer, 'library').locator('option').count()) === 20,
      'A full library evicted a draft',
    );
    verify((await choice(peer, 'Draft 1').count()) === 1, 'The oldest draft was evicted');
    verify(
      JSON.parse(await download(peer, 'save')).title === 'Unsaved at capacity',
      'Capacity blocked portable backup',
    );
    await deleteDraft(peer, 'Draft 1');
    await button(peer, 'name').fill('Saved after freeing a slot');
    await choice(peer, 'Saved after freeing a slot').waitFor({ state: 'attached' });
  } finally {
    await peer.close();
  }
  return 'banora-course-library-complete';
};
