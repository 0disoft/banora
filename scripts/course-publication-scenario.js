// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page, _control, mode) => {
  const assert = (value, message) => {
    if (!value) throw new Error(message);
  };
  const input = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  const course = (id) => page.locator('#course-' + id);
  const download = async (tab, button) => {
    const ready = tab.waitForEvent('download');
    await button.click();
    return ready;
  };
  const bytes = async (file) => {
    const parts = [];
    for await (const part of await file.createReadStream()) parts.push(part);
    return Buffer.concat(parts);
  };
  const sgf = '(;FF[4]SZ[5]XX[retain];B[aa])';
  const study =
    '\uFEFF' +
    JSON.stringify({
      schemaVersion: 'banora.study-project/v1',
      title: 'Original',
      checkpoint: {
        schemaVersion: 'banora.checkpoint/v1',
        sgf,
        baselineSgf: sgf,
        rules: { suicide: 'forbid', ko: 'simple', passStones: false },
        selection: { gameIndex: 0, path: [0] },
      },
      positions: [],
      puzzles: [
        JSON.stringify({
          schemaVersion: 'banora.puzzle/v1',
          id: 'pass',
          title: 'Pass',
          prompt: 'Pass.',
          sgf: '(;SZ[5])',
          tree: { id: 'root', children: [{ id: 'answer', move: null, result: 'correct' }] },
        }),
      ],
    });
  const lineage = '9360a4cb-99ec-4f10-aafb-74e1b1b2f4ad';
  const hash = await page.evaluate(
    async ({ study, lineage }) => {
      const digest = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(study))),
        (byte) => byte.toString(16).padStart(2, '0'),
      ).join('');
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
        const tx = db.transaction('drafts', 'readwrite');
        const store = tx.objectStore('drafts');
        const entry = {
          id: 'old',
          revision: 'baseline',
          title: 'From 0.20',
          updatedAt: 1,
          chapters: 2,
        };
        store.put({
          id: ['course-library-catalog'],
          schemaVersion: 'banora.studio-course-library/v1',
          entries: [entry],
        });
        store.put({
          id: ['course-library-draft', entry.id],
          schemaVersion: 'banora.studio-course-library-draft/v1',
          lineage,
          title: entry.title,
          chapters: ['first', 'second'].map((id) => ({
            id,
            title: id,
            sourceSha256: digest,
            puzzles: ['pass'],
            positions: [],
          })),
        });
        store.put({ id: ['course-library-source', digest], source: new Blob([study]) });
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
        return digest;
      } finally {
        db.close();
      }
    },
    { study, lineage },
  );
  const open = async () => {
    await page.locator('#language').selectOption('en');
    await page.locator('#app-menu').click();
    await page.locator('[data-board-menu-section="course"]').click();
  };
  await open();
  await course('library').selectOption({ label: 'From 0.20' });
  await course('recover').click();
  await course('storage-status').filter({ hasText: 'Local course restored.' }).waitFor();
  await course('name').fill('Assigned class');
  await course('issue-assignment').click();
  const assignment = await course('assignment').inputValue();
  await course('storage-status').filter({ hasText: 'Course draft saved' }).waitFor();
  const portable = await bytes(await download(page, course('save')));
  assert(
    portable.subarray(0, 8).toString() === 'BANORA2\n',
    'Studio did not save the portable format',
  );
  const end = 12 + portable.readUInt32BE(8);
  const manifest = JSON.parse(portable.subarray(12, end));
  assert(
    manifest.courseId === lineage && manifest.assignmentId === assignment,
    'Publication metadata was lost',
  );
  assert(
    manifest.sources.length === 1 && manifest.sources[0].sha256 === hash,
    'The study was stored twice',
  );
  assert(
    portable.subarray(end).equals(Buffer.from(study)),
    'The original BOM or study text was changed',
  );
  await course('file').setInputFiles(input('course.banora-course', portable));
  await course('status').filter({ hasText: 'Course opened.' }).waitFor();
  assert(
    (await course('assignment').inputValue()) === assignment,
    'Reopening the package changed its assignment',
  );
  const published = await download(page, course('publish'));
  const location = (await published.path()).replace(/[/\\][^/\\]+$/, '/assignment-one.html');
  await published.saveAs(location);
  await course('issue-assignment').click();
  const other = await download(page, course('publish'));
  const otherLocation = location.replace('assignment-one', 'assignment-two');
  await other.saveAs(otherLocation);
  const browser = page.context().browser();
  const context = await browser.newContext({ locale: 'en-US' });
  try {
    await context.route(/^https?:\/\//, (route) => route.abort());
    const learner = await context.newPage();
    const url = (path) => 'file:///' + path.replaceAll('\\', '/').replace(/^\/+/, '');
    const score = () => learner.locator('#lesson-score');
    await learner.goto(url(location));
    if (mode === 'growth') {
      await learner.locator('#lesson-learning-tools summary').click();
      await learner.locator('#lesson-events').check();
    }
    await learner.locator('[data-puzzle-pass]').click();
    await score().filter({ hasText: 'Solved 1' }).waitFor();
    if (mode === 'growth') {
      const summary = JSON.parse(
        await bytes(await download(learner, learner.locator('#lesson-share-counts'))),
      );
      assert(
        summary.schemaVersion === 'banora.learning-summary/v1' &&
          summary.publication.assignmentId === assignment &&
          summary.items.length === 1 &&
          summary.items[0].independent === 1 &&
          !summary.events &&
          !summary.items[0].at &&
          !summary.items[0].id,
        'Event summary failed',
      );
    }
    const save = learner.locator('#lesson-progress-export');
    const backup = await bytes(await download(learner, save));
    const submitted = JSON.parse(backup);
    assert(
      submitted.schemaVersion === 'banora.lesson-progress/v3' &&
        submitted.publication.assignmentId === assignment,
      'The learner backup used the wrong scope',
    );
    await learner.goto(url(otherLocation));
    await score().filter({ hasText: 'Solved 0' }).waitFor();
    const transfer = learner.locator('#lesson-progress-file');
    await transfer.setInputFiles(input('other.json', backup));
    await learner
      .locator('#lesson-transfer')
      .filter({ hasText: 'Could not import progress' })
      .waitFor();
    const { items } = submitted;
    await transfer.setInputFiles(
      input(
        'history.json',
        JSON.stringify({ schemaVersion: 'banora.lesson-progress/v2', course: lineage, items }),
      ),
    );
    await learner.locator('#lesson-progress-history').filter({ hasText: 'Solved 1' }).waitFor();
    await score().filter({ hasText: 'Solved 0' }).waitFor();
    await learner.goto(url(location));
    await score().filter({ hasText: 'Solved 1' }).waitFor();
  } finally {
    await context.close();
  }
  const original = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('banora.studio.drafts', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const request = db
          .transaction('drafts')
          .objectStore('drafts')
          .get(['course-library-draft', 'old']);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
  assert(
    original.title === 'From 0.20' && !original.assignmentId,
    'Editing the migrated draft changed the rollback copy',
  );
  return 'banora-course-publication-complete';
};
