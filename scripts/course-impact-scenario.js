// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page) => {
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
  return 'banora-course-impact-complete';
};
