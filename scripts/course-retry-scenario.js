// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page) => {
  const loc = (id) => page.locator('#course-' + id);
  const status = (text) => loc('status').filter({ hasText: text }).waitFor();
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    const terminate = Worker.prototype.terminate;
    const workers = new Set();
    const stopped = new Set();
    window.courseWorkerCounts = () => [workers.size, stopped.size];
    Worker.prototype.postMessage = function (job, ...args) {
      if (job?.kind?.startsWith('course-')) workers.add(this);
      if (job?.kind === 'course-publish' && window.failCourseTransport) {
        window.failCourseTransport = false;
        queueMicrotask(() => this.dispatchEvent(new Event('messageerror')));
        return;
      }
      return post.call(this, job, ...args);
    };
    Worker.prototype.terminate = function () {
      if (workers.has(this)) stopped.add(this);
      return terminate.call(this);
    };
  });
  await page.locator('#language').selectOption('en');
  await page.locator('#app-menu').click();
  await page.locator('[data-board-menu-section="course"]').click();

  const comment = '<'.repeat(65_536);
  const sgf =
    '(;SZ[5]' +
    Array.from({ length: 32 }, (_, i) => (i % 2 ? ';W[]' : ';B[]') + 'C[' + comment + ']').join(
      '',
    ) +
    ')';
  const source = JSON.stringify({
    schemaVersion: 'banora.study-project/v1',
    title: 'Large chapter',
    checkpoint: {
      schemaVersion: 'banora.checkpoint/v1',
      sgf,
      baselineSgf: sgf,
      rules: { suicide: 'forbid', ko: 'simple', passStones: false },
      selection: { gameIndex: 0, path: [] },
    },
    positions: Array.from({ length: 32 }, (_, index) => ({
      target: { gameIndex: 0, path: Array(index + 1).fill(0) },
    })),
    puzzles: [],
  });
  const file = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  await loc('name').fill('Course retry');
  await loc('studies').setInputFiles(file('study.json', source));
  await status('Choose the material');
  await loc('select').click();
  await loc('publish').click();
  await status('The lesson is too large. Deselect some material and try again.');

  await loc('clear').click();
  await loc('positions').locator('input').first().check();
  const downloaded = page.waitForEvent('download');
  await loc('publish').click();
  await (await downloaded).delete();
  await status('Download started.');

  const saved = page.waitForEvent('download');
  await loc('save').click();
  const portable = await saved;
  const chunks = [];
  for await (const chunk of await portable.createReadStream()) chunks.push(chunk);
  await portable.delete();
  const payload = Buffer.concat(chunks);
  if (payload.subarray(0, 8).toString() === 'BANORA2\n') {
    payload[payload.length - 1] = 32;
    await loc('compare-file').setInputFiles(file('broken.banora-course', payload));
  } else {
    const course = JSON.parse(payload.toString('utf8'));
    course.chapters[0].sourceSha256 = '0'.repeat(64);
    await loc('compare-file').setInputFiles(file('broken.json', JSON.stringify(course)));
  }
  await status('Large chapter · The source differs from the saved chapter.');
  if ((await page.evaluate(() => window.courseWorkerCounts().join(','))) !== '1,0')
    throw Error('Correcting a course input error spun up a different worker');
  if ((await loc('name').inputValue()) !== 'Course retry')
    throw Error('Invalid previous edition changed the active course');

  await page.evaluate(() => (window.failCourseTransport = true));
  await loc('publish').click();
  await status('Could not read or publish the course');
  if ((await page.evaluate(() => window.courseWorkerCounts().join(','))) !== '1,1')
    throw Error('A failed transport left its worker alive');
  const retried = page.waitForEvent('download');
  await loc('publish').click();
  await (await retried).delete();
  await status('Download started.');
  if ((await page.evaluate(() => window.courseWorkerCounts().join(','))) !== '2,1')
    throw Error('Retry after a transport failure did not start a fresh worker');
  return 'banora-course-retry-complete';
};
