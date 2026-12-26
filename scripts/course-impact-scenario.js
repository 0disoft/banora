// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page, _control, version) => {
  const loc = (id) => page.locator('#course-' + id);
  const status = (id, text) => loc(id).filter({ hasText: text }).waitFor();
  const open = async () => {
    await page.locator('#language').selectOption('en');
    await page.locator('#app-menu').click();
    await page.locator('[data-board-menu-section="course"]').click();
  };
  const download = async (button) => {
    const ready = page.waitForEvent('download');
    await loc(button).click();
    const file = await ready;
    const chunks = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    await file.delete();
    return Buffer.concat(chunks);
  };
  const upload = (name, value) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(value),
  });
  const sgf = '(;SZ[5];B[aa]C[Opening])';
  const study = JSON.stringify({
    schemaVersion: 'banora.study-project/v1',
    title: 'Opening study',
    checkpoint: {
      schemaVersion: 'banora.checkpoint/v1',
      sgf,
      baselineSgf: sgf,
      rules: { suicide: 'forbid', ko: 'simple', passStones: false },
      selection: { gameIndex: 0, path: [0] },
    },
    positions: [{ target: { gameIndex: 0, path: [0] }, caption: 'Original caption' }],
    puzzles: [],
  });
  await open();
  await loc('name').fill('Publication impact');
  await loc('studies').setInputFiles([upload('first.json', study), upload('second.json', study)]);
  await loc('select').click();
  await loc('chapter').selectOption({ index: 1 });
  await loc('select').click();
  const original = await download('save');
  const assignments = [];
  for (let index = 0; index < 2; index++) {
    await loc('issue-assignment').click();
    assignments.push(await loc('assignment').inputValue());
    await download('publish');
  }
  const history = await download('export-history');
  const { publications } = JSON.parse(history);
  if (
    publications.length !== 2 ||
    assignments.some(
      (id) => !publications.some(({ publication }) => publication.assignmentId === id),
    )
  )
    throw Error('Two issued assignments were not recorded separately');

  await loc('chapter').selectOption({ index: 0 });
  await loc('replacement').setInputFiles(
    upload('replacement.json', study.replace('Original caption', 'Revised caption')),
  );
  await status('status', 'Choose the material again');
  await loc('select').click();
  await status('storage-status', 'Course draft saved');
  await page.reload();
  await open();
  await loc('library').selectOption({ label: 'Publication impact' });
  await loc('recover').click();
  await status('storage-status', 'Local course restored.');
  await loc('compare-file').setInputFiles(upload('original.banora-course', original));
  await loc('impact')
    .getByText(/Revised caption.*Caption changed/)
    .waitFor();
  await loc('impact')
    .getByText(/Still used by chapters.*chapter-2/)
    .waitFor();
  for (const assignment of assignments)
    await loc('impact')
      .getByText(new RegExp('Published edition.*' + assignment))
      .waitFor();
  await loc('history-file').setInputFiles(upload('history.json', history));
  await status('history-status', 'Publication history imported.');
  if (JSON.parse(await download('export-history')).publications.length !== 2)
    throw Error('Importing the same history duplicated publications');
  await loc('chapter').selectOption({ index: 1 });
  if (!(await download('source')).equals(Buffer.from(study)))
    throw Error('Comparing changed the other chapter source');

  await loc('issue-assignment').click();
  const pendingId = await loc('assignment').inputValue();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (this.name === 'drafts' && value?.id?.[0] === 'course-publication-history')
        throw new DOMException('History quota', 'QuotaExceededError');
      return put.call(this, value, ...args);
    };
    window.addEventListener(
      'restore-history-storage',
      () => {
        IDBObjectStore.prototype.put = put;
      },
      { once: true },
    );
  });
  let pending;
  try {
    await download('publish');
    await status('history-status', 'Publication history is available for this session.');
    const temporary = JSON.parse(await download('export-history')).publications;
    pending = temporary.find(({ publication }) => publication.assignmentId === pendingId);
    if (!pending || assignments.includes(pendingId))
      throw Error('Session export lost the assignment published during quota failure');
  } finally {
    await page.evaluate(() => window.dispatchEvent(new Event('restore-history-storage')));
  }

  const verifyMergedHistory = async () => {
    const recovered = JSON.parse(await download('export-history')).publications;
    if (
      recovered.length !== 3 ||
      ![...publications, pending].every((record) =>
        recovered.some((entry) => JSON.stringify(entry) === JSON.stringify(record)),
      )
    )
      throw Error('Recovery lost, changed or duplicated a publication');
  };
  await verifyMergedHistory();
  await page.reload();
  await open();
  await verifyMergedHistory();
  if (version === 'merge' || version === 'recheck') {
    const docs = await page.evaluate(
      async ({ bytes, study }) => {
        const { DocumentSession } = await import('/sdk/index.js');
        const { CourseLessonCompiler, extractCourseSource, refreshCourseEdition } =
          await import('/sdk/course.js');
        const file = new Blob([new Uint8Array(bytes)]);
        const source = await extractCourseSource(file, 'chapter-1');
        const root = source.checkpoint.revisionId;
        const b = DocumentSession.open(source.checkpoint);
        b.transact({
          transactionId: 'parent',
          baseRevision: root,
          operations: [{ op: 'comment', text: 'external' }],
        });
        const published = await refreshCourseEdition(file, JSON.stringify(b.createCheckpoint()));
        const delta = await b.createDelta(root);
        const merge = async (remove) => {
          const a = DocumentSession.open(source.checkpoint);
          const first = a.getSnapshot().reference({ gameIndex: 0, path: [] });
          a.transact({
            transactionId: 'local',
            baseRevision: root,
            operations: remove
              ? [
                  { op: 'select', target: source.positions[0].target },
                  { op: 'remove' },
                  { op: 'play', point: { x: 0, y: 0 } },
                ]
              : [
                  { op: 'select', target: first },
                  { op: 'comment', text: 'local' },
                ],
          });
          const plan = await a.previewMerge(delta);
          return JSON.stringify(
            plan
              .resolve(Object.fromEntries(plan.conflicts.map((c) => [c.key, 'local'])))
              .createCheckpoint(),
          );
        };
        const compiler = new CourseLessonCompiler();
        const chapters = await Promise.all(
          Array.from({ length: 12 }, (_, i) =>
            compiler.createChapter(
              new Blob([i === 11 ? study : study.replace('Opening study', 'Unit ' + i)]),
              { id: 'unit' + i, positions: [0], puzzles: [] },
            ),
          ),
        );
        const course = await compiler.savePackage({
          title: 'Batch',
          courseId: crypto.randomUUID(),
          chapters,
        });
        const batch = await refreshCourseEdition(course, JSON.stringify(b.createCheckpoint()));
        const inputs = [];
        for (const chapter of chapters.slice(0, 11)) {
          const doc = await extractCourseSource(batch.edition, chapter.id);
          const editor = DocumentSession.open(doc.checkpoint);
          editor.transact({
            transactionId: 'note',
            baseRevision: doc.checkpoint.revisionId,
            operations: [{ op: 'comment', text: 'new' }],
          });
          inputs.push(JSON.stringify(editor.createCheckpoint()));
        }
        return {
          batch: [...new Uint8Array(await batch.edition.arrayBuffer())],
          inputs,
          base: [...new Uint8Array(await published.edition.arrayBuffer())],
          valid: await merge(false),
          replaced: await merge(true),
        };
      },
      { bytes: [...original], study },
    );
    await page.locator('[data-course="trackSource"]').click();
    const baseFile = upload('linked.banora-course', docs.base);
    await loc('track-input').setInputFiles(baseFile);
    await loc('track-data').waitFor();
    const refresh = (text) => loc('refresh-input').setInputFiles(upload('merged.json', text));
    await refresh(docs.valid);
    await status('update-info', 'Adopted 1');
    for (const id of ['chapter-1', 'chapter-2'])
      await loc('update-info')
        .getByText(new RegExp(id + '.*Adopted 1.*Removed 0.*Unverified 0'))
        .waitFor();
    const approved = await download('save-edition');
    const delta = await download('save-update');
    const replay = page.waitForEvent('download');
    await loc('delta-files').setInputFiles([baseFile, upload('change.banora-delta', delta)]);
    const chunks = [];
    for await (const chunk of await (await replay).createReadStream()) chunks.push(chunk);
    if (!approved.equals(Buffer.concat(chunks))) throw Error('Second-parent delta replay diverged');
    const outputs = [];
    page.on('download', (file) => outputs.push(file));
    await refresh(docs.replaced);
    await status('status', 'Removed 1');
    if (!(await loc('save-update').isDisabled()) || (await loc('update-info').textContent()))
      throw Error('Replaced node retained an approval');
    await loc('track-input').setInputFiles(upload('batch.banora-course', docs.batch));
    await status('linked-info', 'Batch');
    await loc('refresh-input').setInputFiles(
      [...docs.inputs, docs.replaced].map((text, i) => upload('unit' + i + '.json', text)),
    );
    await status('status', 'unit11');
    if (
      outputs.length ||
      !(await loc('save-update').isDisabled()) ||
      (await loc('update-info').textContent())
    )
      throw Error('A failed twelfth source produced partial output');
    if (version === 'recheck') {
      const checks = loc('source-checks');
      const replace = (n, text) =>
        checks
          .locator('input[data-source="' + n + '"]')
          .setInputFiles(upload('fixed' + n + '.json', text));
      const batch = [...docs.inputs, docs.valid];
      const broken = [...batch];
      broken[1] = '{';
      broken[4] = broken[0];
      broken[11] = docs.replaced;
      await loc('refresh-input').setInputFiles(
        broken.map((text, i) => upload('broken' + i + '.json', text)),
      );
      await status('source-checks', 'broken11.json');
      await status('source-checks', 'Impact unknown');
      await status('source-checks', 'Duplicate document');
      if (
        (await checks.locator('input').count()) !== 4 ||
        outputs.length ||
        !(await loc('save-update').isDisabled())
      )
        throw Error('Wrong source checks');
      for (const n of [2, 5, 12]) await replace(n, batch[n - 1]);
      if ((await loc('status').textContent()).includes('Removed 1'))
        throw Error('Stale merge failure after replacement');
      await loc('recheck').press('Enter');
      await status('update-info', 'SHA-256');
      if (await checks.locator('input').count()) throw Error('Stale retry');
      const fixed = await download('save-edition');
      const patch = await download('save-update');
      const ready = page.waitForEvent('download');
      await loc('delta-files').setInputFiles([
        upload('batch.banora-course', docs.batch),
        upload('fixed.banora-delta', patch),
      ]);
      const bytes = [];
      for await (const chunk of await (await ready).createReadStream()) bytes.push(chunk);
      if (!fixed.equals(Buffer.concat(bytes))) throw Error('Retry replay diverged');
      await loc('refresh-input').setInputFiles(
        batch.map((text, i) => upload('clean' + i + '.json', text)),
      );
      await status('update-info', 'SHA-256');
      if (!fixed.equals(await download('save-edition')))
        throw Error('Retry differs from clean batch');
      await loc('refresh-input').setInputFiles(
        [...batch, batch[0]].map((text, i) => upload('limit' + i + '.json', text)),
      );
      await status('status', '96 MiB');
      if (!(await loc('save-update').isDisabled()) || (await loc('update-info').textContent()))
        throw Error('Oversize batch retained approval');
      outputs.length = 0;
    }
    await loc('track-input').setInputFiles(baseFile);
    await status('linked-info', 'Publication impact');
    if (version === 'recheck') {
      await refresh(docs.replaced);
      await status('source-checks', 'Removed 1');
      await loc('source-checks').locator('input').setInputFiles(upload('retry.json', docs.valid));
    }
    // Commit an independent IndexedDB history change after the initial read and before the real worker responds.
    await page.evaluate(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (job, ...args) {
        if (job.kind !== 'course-refresh-source') return send.call(this, job, ...args);
        Worker.prototype.postMessage = send;
        const request = indexedDB.open('banora.studio.drafts');
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('drafts', 'readwrite');
          const store = tx.objectStore('drafts');
          const read = store.get(['course-publication-history']);
          read.onsuccess = () => {
            const value = read.result;
            const history = JSON.parse(value.text);
            history.publications.pop();
            store.put({ ...value, text: JSON.stringify(history) });
          };
          tx.oncomplete = () => {
            db.close();
            send.call(this, job, ...args);
          };
        };
      };
    });
    if (version === 'recheck') await loc('recheck').click();
    else await refresh(docs.valid);
    await loc('tracking-changed').waitFor();
    if (
      outputs.length ||
      !(await loc('save-update').isDisabled()) ||
      (await loc('update-info').textContent()) ||
      (await loc('track-data').isVisible())
    )
      throw Error('Stale history allowed partial publication');
  }
  return 'banora-course-impact-complete';
};
