// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page) => {
  const verify = (value, message) => {
    if (!value) throw Error(message);
  };
  const context = page.context();
  await context.addInitScript(() => {
    window.courseSourceWrites = 0;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (value?.id?.[0] === 'local-course-source') window.courseSourceWrites++;
      if (window.failCourseSave && value?.id?.[0] === 'local-course-draft')
        throw new DOMException('Course test quota', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  const open = async (target) => {
    await target.locator('#language').selectOption('en');
    await target.locator('#app-menu').click();
    await target.locator('[data-board-menu-section="course"]').click();
  };
  const local = (target, text) =>
    target.locator('#course-storage-status').filter({ hasText: text }).waitFor();
  const button = (target, action) => target.locator('#course-' + action);
  const title = (target) => button(target, 'name');
  const restore = async (target, dirty = false) => {
    if (dirty) target.once('dialog', (dialog) => dialog.accept());
    await button(target, 'recover').click();
    await local(target, 'Local course restored.');
  };
  const readDownload = async (target, action) => {
    const ready = target.waitForEvent('download');
    await button(target, action).click();
    const parts = [];
    for await (const part of await (await ready).createReadStream()) parts.push(part);
    return Buffer.concat(parts).toString('utf8');
  };
  const fixture = (name) => {
    const sgf = '(;SZ[5];B[aa];W[bb])';
    return (
      '\ufeff' +
      JSON.stringify({
        schemaVersion: 'banora.study-project/v1',
        title: name,
        checkpoint: {
          schemaVersion: 'banora.checkpoint/v1',
          sgf,
          baselineSgf: sgf,
          rules: { suicide: 'forbid', ko: 'simple', passStones: false },
          selection: { gameIndex: 0, path: [0, 0] },
        },
        positions: [0, 1].map((index) => ({
          target: { gameIndex: 0, path: Array(index + 1).fill(0) },
        })),
        puzzles: [],
      })
    );
  };
  const first = fixture('First chapter');
  const second = fixture('Second chapter');
  const file = (text, name) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.reload();
  const studioUrl = page.url();
  await open(page);
  await button(page, 'recover').click();
  await local(page, 'No local course recovery copy.');
  await button(page, 'studies').setInputFiles([
    file(first, 'first.json'),
    file(second, 'second.json'),
  ]);
  await button(page, 'chapter').locator('option').nth(1).waitFor({ state: 'attached' });
  await button(page, 'chapter').selectOption({ index: 1 });
  await button(page, 'positions').locator('input').nth(1).check();
  await button(page, 'up').click();
  await title(page).fill('Original course');
  await local(page, 'Course draft saved on this browser.');
  verify(
    (await page.evaluate(() => window.courseSourceWrites)) === 2,
    'Expected one write per source',
  );
  await title(page).fill('Renamed course');
  await local(page, 'Course draft saved on this browser.');
  verify(
    (await page.evaluate(() => window.courseSourceWrites)) === 2,
    'Title rewrote the source files',
  );
  await page.reload();
  await open(page);
  await restore(page);
  verify((await title(page).inputValue()) === 'Renamed course', 'Reload lost title');
  verify(
    (await button(page, 'chapter').locator('option').allTextContents()).join('|') ===
      'Second chapter · 1|First chapter · 0',
    'Reload lost draft order or choices',
  );
  verify(
    await button(page, 'positions').locator('input').nth(1).isChecked(),
    'Reload lost position selection',
  );
  verify(
    (await readDownload(page, 'source')) === second,
    'Restored source changed original BOM or bytes',
  );

  const peer = await context.newPage();
  try {
    await peer.goto(studioUrl);
    await open(peer);
    await restore(peer);
    await title(page).fill('Current owner');
    await local(page, 'Course draft saved on this browser.');
    await title(peer).fill('Stale writer');
    await local(peer, 'Another window saved a course.');
    verify(
      JSON.parse(await readDownload(peer, 'save')).title === 'Stale writer',
      'Conflict blocked portable backup',
    );
    verify(await button(peer, 'overwrite').isVisible(), 'Conflict omitted explicit replacement');
    await restore(peer);
    verify(
      (await title(peer).inputValue()) === 'Current owner',
      'Stale write overwrote current revision',
    );

    await page.evaluate(() => {
      window.failCourseSave = true;
    });
    await button(page, 'replacement').setInputFiles(
      file(fixture('Uncommitted chapter'), 'quota.json'),
    );
    await local(page, 'Could not save the local course draft.');
    await restore(peer);
    verify(
      (await readDownload(peer, 'source')) === second,
      'Failed transaction removed the previous source',
    );
    await page.evaluate(() => {
      window.failCourseSave = false;
    });
    await title(peer).fill('New owner');
    await local(peer, 'Course draft saved on this browser.');
    await title(page).fill('Explicit replacement');
    await local(page, 'Another window saved a course.');
    page.once('dialog', (dialog) => dialog.accept());
    await button(page, 'overwrite').click();
    await local(page, 'Course draft saved on this browser.');
    await restore(peer, true);
    verify(
      (await title(peer).inputValue()) === 'Explicit replacement',
      'Explicit replacement was lost',
    );
    verify(
      (await button(peer, 'chapter').locator('option').first().textContent()).includes(
        'Uncommitted chapter',
      ),
      'Explicit replacement lost the new source',
    );

    await button(peer, 'close').click();
    await peer.locator('#app-menu').click();
    await peer.locator('[data-board-menu-section="drafts"]').click();
    await peer.locator('#draft-autosave').uncheck();
    await peer.keyboard.press('Escape');
    await open(peer);
    await title(peer).fill('Autosave disabled');
    await button(peer, 'close').click();
    await page.reload();
    await open(page);
    await restore(page);
    verify(
      (await title(page).inputValue()) === 'Explicit replacement',
      'Autosave opt-out still changed the recovery copy',
    );
  } finally {
    await peer.close();
  }
  return 'banora-course-recovery-complete';
};
