// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('../course-player/', page.url()).href);
  for (const id of ['vanilla', 'react', 'vue', 'svelte']) {
    const section = page.locator('#' + id);
    await section.locator('#lesson-score').filter({ hasText: 'Solved 0' }).waitFor();
    await section.locator('#lesson-start').click();
    await section.locator('[data-puzzle-pass]').click();
    await section.locator('output').filter({ hasText: 'pass · correct' }).waitFor();
    await section.locator('#lesson-session').filter({ hasText: 'Session complete' }).waitFor();
    await section.locator('#lesson-mastery').filter({ hasText: 'Independent streak 1' }).waitFor();
    // Queue two independent answers in one turn, before the first write settles.
    await section.locator('#lesson').evaluate((root) => {
      for (let i = 0; i < 2; i++) {
        root.querySelector('[data-puzzle-restart]').click();
        root.querySelector('[data-puzzle-pass]').click();
      }
    });
    await section.locator('#lesson-score').filter({ hasText: 'Solved 3' }).waitFor();
    await section.locator('#lesson-mastery').filter({ hasText: 'Independent streak 3' }).waitFor();
    await section.getByRole('button', { name: 'Unmount' }).click();
    await section.locator('#lesson').waitFor({ state: 'detached' });
  }
  // Exercise the built player with a host store that fails before and after returning.
  await page.evaluate(async () => {
    const { RecordController } = await import('/sdk/controller.js');
    const { createStudyProject, serializeStudyProject } = await import('/sdk/study-project.js');
    const { CourseLessonCompiler } = await import('/sdk/course.js');
    const { mountCoursePlayer, CourseProgressStore } = await import('/sdk/course-player.js');
    const record = new RecordController({ size: 5 });
    const puzzle = JSON.stringify({
      schemaVersion: 'banora.puzzle/v1',
      id: 'pass',
      title: 'Pass',
      prompt: 'Pass.',
      sgf: '(;SZ[5])',
      tree: { id: 'root', children: [{ id: 'done', move: null, result: 'correct' }] },
    });
    const project = await createStudyProject(record, {
      title: 'Pass',
      positions: [],
      puzzles: [puzzle],
    });
    record.dispose();
    const compiler = new CourseLessonCompiler();
    const chapter = await compiler.createChapter(new Blob([serializeStudyProject(project)]), {
      id: 'one',
      positions: [],
      puzzles: ['pass'],
    });
    const course = await compiler.prepare({ title: 'Recovery', chapters: [chapter] });
    const host = document.createElement('section');
    host.id = 'recovery';
    document.body.append(host);
    let attempts = 0,
      commits = 0;
    host.dataset.commits = '0';
    class HostStore extends CourseProgressStore {
      refresh(...args) {
        if (host.dataset.refresh === 'throw') throw Error('Unavailable');
        if (host.dataset.refresh === 'reject') return Promise.reject(new RangeError('Full'));
        return super.refresh(...args);
      }
      async export(keys) {
        if (host.dataset.transfer === 'offline') throw Error('Offline');
        if (host.dataset.transfer === 'full') throw new RangeError('Full');
        // Abort only the puzzle read performed by the real export refresh.
        const original = IDBObjectStore.prototype.getAll;
        try {
          IDBObjectStore.prototype.getAll = function (...args) {
            const request = original.apply(this, args);
            if (this.name === 'puzzles' && this.transaction.mode === 'readonly') {
              this.transaction.abort();
              host.dataset.aborted = 'yes';
            }
            return request;
          };
          return await super.export(keys);
        } finally {
          IDBObjectStore.prototype.getAll = original;
        }
      }
      record(...args) {
        attempts++;
        if (attempts === 1) throw new RangeError('Full');
        if (attempts === 2) return Promise.reject(Error('Write failed'));
        return super.record(...args);
      }
    }
    const player = mountCoursePlayer(host, {
      course,
      reviewPolicy: 'adaptive',
      progressStore: (scope, pub) => new HostStore(scope, false, pub),
      onProgress() {
        host.dataset.commits = String(++commits);
      },
    });
    await player.ready;
    host.addEventListener('unmount', () => player.dispose(), { once: true });
  });
  const host = page.locator('#recovery');
  const start = host.locator('#lesson-start');
  const notice = host.locator('#lesson-transfer');
  const answer = () => host.locator('[data-puzzle-pass]').click();
  const retry = () => host.locator('[data-puzzle-restart]').click();
  const expectFailedWrite = async (message) => {
    await notice.filter({ hasText: message }).waitFor();
    if (
      (await host.getAttribute('data-commits')) !== '0' ||
      !(await host.locator('#lesson-score').textContent()).startsWith('Solved 0 ·') ||
      !(await host.locator('#lesson-mastery').textContent()).startsWith('Independent streak 0 ·')
    )
      throw Error('A failed write credited the learner');
  };
  await answer();
  await expectFailedWrite('progress storage limit');
  if (await start.isDisabled()) throw Error('Synchronous store failure locked review');
  await start.click();
  await answer();
  await expectFailedWrite('Could not save this attempt.');
  await host.locator('#lesson-session').filter({ hasText: 'Remaining 1' }).waitFor();
  await retry();
  await answer();
  await host.locator('#lesson-session').filter({ hasText: 'Session complete' }).waitFor();
  if (
    (await host.getAttribute('data-commits')) !== '1' ||
    (await start.isDisabled()) ||
    (await notice.textContent()) ||
    !(await host.locator('#lesson-score').textContent()).startsWith('Solved 1 ·') ||
    !(await host.locator('#lesson-mastery').textContent()).startsWith('Independent streak 1 ·')
  )
    throw Error('Recovery must commit exactly one attempt and unlock review');
  const refresh = async (fault) =>
    host.evaluate((node, value) => {
      node.dataset.refresh = value;
      window.dispatchEvent(new Event('focus'));
    }, fault);
  await refresh('throw');
  await notice.filter({ hasText: 'Could not refresh progress' }).waitFor();
  await refresh('reject');
  await notice.filter({ hasText: 'progress storage limit' }).waitFor();
  await refresh('recover');
  await notice.filter({ hasText: /^$/ }).waitFor({ state: 'attached' });
  const storage = host.locator('#lesson-storage');
  if (
    (await storage.textContent()).includes('Progress is kept') ||
    !(await host.locator('#lesson-score').textContent()).startsWith('Solved 1 ·')
  )
    throw Error('Refresh did not retain the persistent attempt');
  const transfer = async (fault) => {
    await host.evaluate((node, value) => {
      node.dataset.transfer = value;
    }, fault);
    await host.locator('#lesson-progress-export').click();
  };
  let downloads = 0;
  page.on('download', () => downloads++);
  await transfer('offline');
  await notice.filter({ hasText: 'Could not export progress.' }).waitFor();
  await transfer('full');
  await notice.filter({ hasText: 'progress storage limit' }).waitFor();
  const pending = page.waitForEvent('download');
  await transfer('abort');
  const file = await pending;
  await notice.filter({ hasText: 'Progress download started.' }).waitFor();
  await storage.filter({ hasText: 'Progress is kept while this page is open' }).waitFor();
  const parts = [];
  for await (const part of await file.createReadStream()) parts.push(part);
  const { items } = JSON.parse(Buffer.concat(parts).toString('utf8'));
  if (
    downloads !== 1 ||
    (await host.getAttribute('data-aborted')) !== 'yes' ||
    items.length !== 1 ||
    items[0].puzzle !== 'pass' ||
    items[0].replicas.length !== 1 ||
    items[0].replicas[0].correct !== 1
  )
    throw Error('Failed transfer or aborted read lost or duplicated the saved attempt');
  await host.dispatchEvent('unmount');
  if (errors.length || (await page.title()) !== 'Banora embedded lessons')
    throw Error('Embedded player lifecycle: ' + errors.join(','));
  return 'banora-course-embed-complete';
};
