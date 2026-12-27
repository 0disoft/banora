// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (studio, _control, mode) => {
  const assert = (value, message) => {
    if (!value) throw Error(message);
  };
  const browser = studio.context().browser();
  const locator = (page, id) => page.locator('#' + id);
  const expectText = (page, id, value) => locator(page, id).filter({ hasText: value }).waitFor();
  const file = (name, contents) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(contents),
  });
  const read = async (download) => {
    const parts = [];
    for await (const part of await download.createReadStream()) parts.push(part);
    return Buffer.concat(parts).toString('utf8');
  };
  const download = async (page, id) => {
    const pending = page.waitForEvent('download');
    await locator(page, id).click();
    return pending;
  };
  const pass = (page) => page.locator('[data-puzzle-pass]').click();
  const score = (page, value) => expectText(page, 'lesson-score', value);
  const choose = (page, index) => locator(page, 'lesson-item').selectOption({ index });
  const privateText = 'Teacher source marker';
  const sgf = '(;SZ[9]GN[' + privateText + '])';
  const study = (revised) =>
    JSON.stringify({
      schemaVersion: 'banora.study-project/v1',
      title: 'Example chapter',
      checkpoint: {
        schemaVersion: 'banora.checkpoint/v1',
        sgf,
        baselineSgf: sgf,
        rules: { suicide: 'forbid', ko: 'simple', passStones: false },
        selection: { gameIndex: 0, path: [] },
      },
      positions: [],
      puzzles: ['alpha', 'beta'].map((id) =>
        JSON.stringify({
          schemaVersion: 'banora.puzzle/v1',
          id,
          title: id === 'alpha' ? 'Alpha' : 'Beta',
          prompt: revised ? 'Edited instructions' : 'Original instructions',
          sgf: revised ? '(;SZ[9]C[Updated text])' : '(;SZ[9])',
          tree: {
            id: revised ? 'renamed-root' : 'root',
            hints: [{ text: 'Take another look.' }],
            children: [
              {
                id: 'pass-answer',
                move: null,
                result: id === 'alpha' || revised ? 'correct' : 'incorrect',
              },
              {
                id: 'board-answer',
                move: { x: 0, y: 0 },
                result: id === 'alpha' || revised ? 'incorrect' : 'correct',
              },
            ],
          },
        }),
      ),
    });
  const htmlData = (html, id) => JSON.parse(html.match(new RegExp('id="' + id + '">([^<]*)<'))[1]);
  const contexts = [];
  const remote = [];
  const errors = [];
  const newPage = async () => {
    const context = await browser.newContext({
      locale: 'en-US',
      viewport: { width: 360, height: 740 },
    });
    contexts.push(context);
    await context.route(/^https?:\/\//, (route) => {
      remote.push(route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    return page;
  };
  const progressFile = (record) => file('progress.json', JSON.stringify(record));
  const importProgress = async (page, record, notice) => {
    await locator(page, 'lesson-progress-file').setInputFiles(progressFile(record));
    await expectText(page, 'lesson-transfer', notice);
    await page.waitForFunction(() => !document.querySelector('#lesson-progress-import').disabled);
  };
  try {
    await locator(studio, 'language').selectOption('en');
    await locator(studio, 'app-menu').click();
    await studio.locator('[data-board-menu-section="course"]').click();
    const revisions = (await locator(studio, 'course-compare').count()) > 0;
    const currentFormat = (await locator(studio, 'course-legacy-publish').count()) > 0;
    if (currentFormat)
      await locator(studio, 'course-legacy-publish')
        .locator('xpath=ancestor::details')
        .locator('summary')
        .click();
    const publish = currentFormat ? 'course-legacy-publish' : 'course-publish';
    const save = currentFormat ? 'course-legacy-save' : 'course-save';
    await locator(studio, 'course-name').fill('First edition');
    await locator(studio, 'course-studies').setInputFiles(file('first.json', study(false)));
    await locator(studio, 'course-select').click();
    const initial = await download(studio, publish);
    const initialHtml = await read(initial);
    const original = htmlData(initialHtml, 'lesson-data');
    const learning = htmlData(initialHtml, 'lesson-learning');
    assert(
      learning.lineage && learning.fingerprints[0].length === 2,
      'Lesson identity is incomplete',
    );
    const native = JSON.parse(await read(await download(studio, save)));
    assert(native.lineage === learning.lineage, 'The teacher download lost the course identity');
    await expectText(studio, 'course-storage-status', 'Course draft saved');
    await studio.reload();
    await locator(studio, 'app-menu').click();
    await studio.locator('[data-board-menu-section="course"]').click();
    await locator(studio, 'course-recover').click();
    await expectText(studio, 'course-storage-status', 'Local course restored.');
    if (currentFormat)
      await locator(studio, 'course-legacy-save')
        .locator('xpath=ancestor::details')
        .locator('summary')
        .click();
    const recovered = JSON.parse(await read(await download(studio, save)));
    assert(recovered.lineage === native.lineage, 'Recovery lost the course identity');
    const path = (await initial.path()).replace(/[/\\][^/\\]+$/, '/banora-learning-course.html');
    await initial.saveAs(path);
    const url = 'file:///' + path.replaceAll('\\', '/').replace(/^\/+/, '');
    const learner = await newPage();
    if (revisions)
      await learner.addInitScript(() => {
        window.lessonRequests = { put: 0, getAll: 0 };
        for (const method of ['put', 'getAll']) {
          const original = IDBObjectStore.prototype[method];
          IDBObjectStore.prototype[method] = function (...args) {
            if (this.name === 'puzzles') window.lessonRequests[method]++;
            return original.apply(this, args);
          };
        }
      });
    await learner.addInitScript(
      ({ version, chapter }) => {
        localStorage.setItem(
          'banora.lesson/v1/' + version + '/' + chapter + '/alpha',
          JSON.stringify({ correct: 4, incorrect: 2 }),
        );
      },
      { version: original.version, chapter: original.chapters[0].id },
    );
    await learner.goto(url);
    await score(learner, 'Solved 4 · Incorrect 2 · Hints 0');
    const review = learner.locator('#lesson-review');
    await review.locator('summary').click();
    const beta = review.getByRole('button', { name: /Beta/ });
    await beta.focus();
    await learner.keyboard.press('Enter');
    assert(
      await locator(learner, 'lesson-item').evaluate((select) => select.selectedIndex === 1),
      'The keyboard review button did not select the puzzle',
    );
    assert(
      await learner.evaluate(() => document.activeElement?.textContent?.includes('Puzzle · Beta')),
      'Focus did not move to the selected puzzle',
    );
    const beforeAttempt = revisions && (await learner.evaluate(() => window.lessonRequests));
    await pass(learner);
    await score(learner, 'Incorrect 1');
    if (beforeAttempt) {
      const afterAttempt = await learner.evaluate(() => window.lessonRequests);
      assert(
        afterAttempt.put === beforeAttempt.put + 1 && afterAttempt.getAll === beforeAttempt.getAll,
        'An attempt rewrote or reread the entire course',
      );
    }
    await review.getByRole('button').first().filter({ hasText: 'Beta · Review mistake' }).waitFor();
    await choose(learner, 0);
    await learner.locator('[data-puzzle-hint]').click();
    await score(learner, 'Hints 1');
    await review.getByRole('button').first().filter({ hasText: 'Alpha · Hint used' }).waitFor();
    await pass(learner);
    await score(learner, 'Solved 5 · Incorrect 2 · Hints 1');
    const progress = JSON.parse(await read(await download(learner, 'lesson-progress-export')));
    const alpha = progress.items.find(({ puzzle }) => puzzle === 'alpha');
    const prior = alpha.replicas.find(({ id }) => id.startsWith('legacy:'));
    assert(
      prior.correct === 4 && prior.incorrect === 2 && !prior.last && !prior.hintAt,
      'Legacy totals changed or gained an invented date',
    );
    assert(
      alpha.replicas.some(({ last }) => last?.assisted && last.outcome === 'correct'),
      'The attempted hint did not reach the scheduling record',
    );
    assert(
      progress.schemaVersion === 'banora.lesson-progress/v1' &&
        !JSON.stringify(progress).includes(privateText) &&
        !JSON.stringify(progress).includes('Example chapter'),
      'The portable record includes lesson content',
    );
    await importProgress(learner, progress, '2 matching puzzles · 0 skipped');
    await importProgress(learner, progress, '2 matching puzzles · 0 skipped');
    await score(learner, 'Solved 5 · Incorrect 2 · Hints 1');
    await importProgress(
      learner,
      { ...progress, course: 'unrelated' },
      'Could not import progress',
    );
    await score(learner, 'Solved 5 · Incorrect 2 · Hints 1');

    await locator(studio, 'course-file').setInputFiles(file('native.json', JSON.stringify(native)));
    await expectText(studio, 'course-status', 'Course opened.');
    await locator(studio, 'course-name').fill('Revised edition');
    await locator(studio, 'course-replacement').setInputFiles(file('revised.json', study(true)));
    await expectText(studio, 'course-status', 'Choose the material again');
    if (revisions) {
      await locator(studio, 'course-matches').click();
      const selections = locator(studio, 'course-puzzles');
      assert(
        await selections.getByRole('checkbox', { name: /Alpha/ }).isChecked(),
        'Alpha was not suggested',
      );
      assert(
        !(await selections.getByRole('checkbox', { name: /Beta/ }).isChecked()),
        'Changed Beta was suggested',
      );
    }
    await locator(studio, 'course-select').click();
    if (revisions) {
      const oldFile = file('previous.json', JSON.stringify(native));
      const compare = locator(studio, 'course-compare-file');
      await compare.setInputFiles(oldFile);
      const rows = locator(studio, 'course-compare-rows');
      await rows.locator('[data-status=retained]').filter({ hasText: 'Alpha' }).waitFor();
      await rows.locator('[data-status=reset]').filter({ hasText: 'Beta' }).waitFor();
      assert(
        (await locator(studio, 'course-name').inputValue()) === 'Revised edition',
        'Preview changed the draft',
      );
      await locator(studio, 'course-name').fill('Edited after comparison');
      await locator(studio, 'course-comparison').waitFor({ state: 'hidden' });
      await locator(studio, 'course-name').fill('Revised edition');

      await studio.evaluate(() => {
        const original = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (job, ...args) {
          if (job?.kind === 'course-compare') {
            Worker.prototype.postMessage = original;
            window.delayedComparison = true;
            setTimeout(() => original.call(this, job, ...args), 600);
            return;
          }
          return original.call(this, job, ...args);
        };
      });
      await compare.setInputFiles(oldFile);
      await studio.waitForFunction(() => window.delayedComparison);
      await locator(studio, 'course-close').click();
      await locator(studio, 'app-menu').click();
      await studio.locator('[data-board-menu-section="course"]').click();
      await locator(studio, 'course-comparison').waitFor({ state: 'hidden' });
      assert(
        (await locator(studio, 'course-name').inputValue()) === 'Revised edition',
        'Closing changed the draft',
      );
    }
    const revised = await download(studio, publish);
    const revisedLearning = htmlData(await read(revised), 'lesson-learning');
    assert(
      revisedLearning.lineage === learning.lineage &&
        revisedLearning.fingerprints[0][0] === learning.fingerprints[0][0] &&
        revisedLearning.fingerprints[0][1] !== learning.fingerprints[0][1],
      'Edited text or a changed solution got the wrong fingerprint',
    );
    await revised.saveAs(path);
    await learner.reload();
    await learner.getByRole('heading', { name: 'Revised edition' }).waitFor();
    await score(learner, 'Solved 5 · Incorrect 2 · Hints 1');
    await choose(learner, 1);
    await score(learner, 'Solved 0 · Incorrect 0 · Hints 0');
    await importProgress(learner, progress, '1 matching puzzles · 1 skipped');
    await score(learner, 'Solved 0 · Incorrect 0 · Hints 0');

    const peer = await newPage();
    await peer.goto(url);
    await score(peer, 'Solved 0');
    await importProgress(peer, progress, '1 matching puzzles · 1 skipped');
    await score(peer, 'Solved 5');
    await pass(peer);
    await score(peer, 'Solved 6');
    const combined = JSON.parse(await read(await download(peer, 'lesson-progress-export')));
    await importProgress(learner, combined, '1 matching puzzles · 0 skipped');
    await choose(learner, 0);
    await score(learner, 'Solved 6 · Incorrect 2 · Hints 1');
    await importProgress(learner, combined, '1 matching puzzles · 0 skipped');
    await score(learner, 'Solved 6 · Incorrect 2 · Hints 1');

    const parallel = await learner.context().newPage();
    await parallel.goto(url);
    await score(parallel, 'Solved 6');
    await Promise.all([pass(learner), pass(parallel)]);
    await Promise.all([score(learner, /Solved [78]/), score(parallel, /Solved [78]/)]);
    await learner.reload();
    await score(learner, 'Solved 8 · Incorrect 2 · Hints 1');
    await parallel.close();

    if (revisions) {
      const archivePage = await newPage();
      await archivePage.goto(url);
      await score(archivePage, 'Solved 0');
      const archive = {
        ...progress,
        schemaVersion: 'banora.lesson-progress/v2',
        items: Array.from({ length: 220 }, (_, index) => ({
          chapter: native.chapters[0].id,
          puzzle: 'old-' + index,
          fingerprint: 'a'.repeat(64),
          replicas: [{ id: '3'.repeat(32), correct: 1, incorrect: 0, hints: 0 }],
        })),
      };
      await importProgress(
        archivePage,
        archive,
        '0 matching puzzles · 220 kept for other editions',
      );
      await score(archivePage, 'Solved 0');
      await pass(archivePage);
      await score(archivePage, 'Solved 1');
      await importProgress(
        archivePage,
        archive,
        '0 matching puzzles · 220 kept for other editions',
      );
      const all = JSON.parse(await read(await download(archivePage, 'lesson-progress-archive')));
      const active = JSON.parse(await read(await download(archivePage, 'lesson-progress-export')));
      assert(
        all.schemaVersion === archive.schemaVersion && all.items.length === 221,
        'Archive lost past editions or duplicated entries',
      );
      assert(
        active.schemaVersion === progress.schemaVersion && active.items.length === 1,
        'Current backup lost v1 compatibility',
      );
    }

    const memory = await newPage();
    await memory.addInitScript(() => {
      const denied = () => {
        throw new DOMException('Storage disabled', 'SecurityError');
      };
      for (const key of ['indexedDB', 'localStorage'])
        Object.defineProperty(window, key, { get: denied });
    });
    await memory.goto(url);
    await expectText(memory, 'lesson-storage', 'Progress is kept while this page is open');
    await pass(memory);
    await score(memory, 'Solved 1');
    assert(
      JSON.parse(await read(await download(memory, 'lesson-progress-export'))).items.length === 1,
      'Memory-only progress could not be downloaded',
    );
    await importProgress(memory, combined, '1 matching puzzles · 0 skipped');
    await score(memory, 'Solved 7 · Incorrect 2 · Hints 1');
    await memory.reload();
    await score(memory, 'Solved 0');

    await initial.saveAs(path);
    await learner.reload();
    await learner.getByRole('heading', { name: 'First edition' }).waitFor();
    await choose(learner, 1);
    await score(learner, 'Solved 0 · Incorrect 1');
    if (mode === 'daily' || mode === 'backup') {
      const daily = await newPage();
      await daily.goto(url);
      await score(daily, 'Solved 0');
      const control = (id) => locator(daily, 'lesson-' + id);
      assert((await control('policy').inputValue()) === 'classic', 'Default schedule changed');
      if (mode === 'backup') {
        await control('learning-tools').locator('summary').click();
        await expectText(daily, 'lesson-statistics', 'Independent solves not measured');
        await control('events').check();
      }
      await control('policy').selectOption('adaptive');
      await control('size').selectOption('10');
      await control('start').click();
      await expectText(daily, 'lesson-session', 'Remaining 2');
      const first = await daily.locator('#lesson-review li button').first().elementHandle();
      await pass(daily);
      await expectText(daily, 'lesson-mastery', 'Independent streak 1');
      await expectText(daily, 'lesson-session', 'Remaining 1');
      assert(
        await first.evaluate((node) => node.isConnected),
        'Unchanged review node was replaced',
      );
      if (mode === 'backup') {
        const backup = JSON.parse(await read(await download(daily, 'lesson-backup-export')));
        assert(
          backup.schemaVersion === 'banora.learning-backup/v1' &&
            backup.events.length === 1 &&
            backup.review.queue.length === 1,
          'Personal backup lost review state',
        );
        const fresh = await newPage();
        await fresh.goto(url);
        await score(fresh, 'Solved 0');
        const tool = (id) => locator(fresh, 'lesson-' + id);
        await tool('learning-tools').locator('summary').click();
        await tool('backup-review').check();
        await tool('backup-history').check();
        for (let i = 0; i < 2; i++) {
          await tool('backup-file').setInputFiles(progressFile(backup));
          await expectText(
            fresh,
            'lesson-backup-notice',
            'Backup restored. Skipped conflicting entries 0',
          );
          await score(fresh, 'Solved 1');
          await expectText(fresh, 'lesson-session', 'Remaining 1');
          await expectText(fresh, 'lesson-mastery', 'Independent streak 1');
          await expectText(
            fresh,
            'lesson-statistics',
            'Attempts 1 · Hints 0 · Independent solves 100%',
          );
        }
        assert(!(await tool('events').isChecked()), 'Import enabled recording');
        await fresh.reload();
        await expectText(fresh, 'lesson-session', 'Remaining 1');
        assert(
          (await tool('policy').inputValue()) === 'adaptive' &&
            (await tool('size').inputValue()) === '10',
          'Restored schedule lost',
        );
        await tool('resume').click();
        assert(
          await tool('item').evaluate((select) => select.selectedIndex === 1),
          'Wrong restored puzzle',
        );
        await pass(fresh);
        await expectText(fresh, 'lesson-session', 'Session complete');
        const submission = JSON.parse(await read(await download(fresh, 'lesson-progress-export')));
        assert(
          !submission.events &&
            !submission.review &&
            !submission.scope &&
            submission.schemaVersion === 'banora.lesson-progress/v1',
          'Personal data leaked to submissions',
        );

        const recovery = await newPage();
        await recovery.goto(url);
        await score(recovery, 'Solved 0');
        await pass(recovery);
        await score(recovery, 'Solved 1');
        await recovery.evaluate(() => {
          const original = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name === 'puzzles') {
              IDBObjectStore.prototype.put = original;
              throw Error('Transient storage failure');
            }
            return original.apply(this, args);
          };
        });
        await recovery.locator('[data-puzzle-restart]').click();
        await pass(recovery);
        await score(recovery, 'Solved 2');
        await expectText(recovery, 'lesson-storage', 'Back up now');
        await locator(recovery, 'lesson-learning-tools').locator('summary').click();
        await locator(recovery, 'lesson-recover').click();
        await expectText(recovery, 'lesson-backup-notice', 'Storage recovered');
        await recovery.reload();
        await score(recovery, 'Solved 2');
        await locator(recovery, 'lesson-learning-tools').locator('summary').click();
        const recording = locator(recovery, 'lesson-events');
        await recording.check();
        await recovery.evaluate(() => {
          const key = Object.keys(localStorage).find((name) =>
            name.startsWith('banora.learning-events/v1/'),
          );
          if (!key) throw Error('Missing saved recording preference');
          localStorage.removeItem(key);
        });
        const days = locator(recovery, 'lesson-days');
        await days.fill('7');
        await days.press('Tab');
        assert(
          !(await recording.isChecked()),
          'Retention edit restored a deleted recording preference',
        );
        await pass(recovery);
        await score(recovery, 'Solved 3');
        await expectText(recovery, 'lesson-statistics', 'Attempts 0');
      }
      await daily.reload();
      await expectText(daily, 'lesson-session', 'Remaining 1');
      await expectText(daily, 'lesson-mastery', 'Independent streak 1');
      await control('resume').click();
      assert(
        await control('item').evaluate((select) => select.selectedIndex === 1),
        'Did not resume on Beta',
      );
      await pass(daily);
      await expectText(daily, 'lesson-session', 'Session complete');
      await control('mode').selectOption('mistakes');
      await control('start').click();
      await expectText(daily, 'lesson-session', 'Remaining 1');
      await control('end').click();
      await control('mode').selectOption('hints');
      await control('start').click();
      await expectText(daily, 'lesson-session', 'No puzzles');
      await daily.locator('[data-puzzle-restart]').click();
      await daily.locator('[data-puzzle-hint]').click();
      await score(daily, 'Hints 1');
      await control('start').click();
      await expectText(daily, 'lesson-session', 'Remaining 1');
      const exported = await read(await download(daily, 'lesson-progress-export'));
      assert(
        !exported.includes('streak') && !exported.includes('queue'),
        'Schedule leaked to backup',
      );
    }
    assert(!remote.length && !errors.length, JSON.stringify({ remote, errors }));
    return 'banora-course-learning-complete';
  } finally {
    for (const context of contexts) await context.close();
  }
};
