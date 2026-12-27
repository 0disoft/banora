// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, _studioControl, launcherUrl) => {
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const loc = (name) => page.locator('#' + name);
  const expectText = (id, text) => loc(id).filter({ hasText: text }).waitFor();
  const assert = (condition, message) => {
    if (!condition) throw Error(message);
  };
  // Abort only the summary read following the committed grade.
  const abortNextSummaryRead = () =>
    page.evaluate(() => {
      const getAll = IDBObjectStore.prototype.getAll;
      IDBObjectStore.prototype.getAll = function (...args) {
        const request = getAll.apply(this, args);
        if (this.name === 'summaries' && this.transaction.mode === 'readonly') {
          IDBObjectStore.prototype.getAll = getAll;
          this.transaction.abort();
        }
        return request;
      };
    });
  const open = async (name) => {
    await loc('app-menu').click();
    await page.locator(`[data-board-menu-section="${name}"]`).click();
  };
  const download = async (id) => {
    const pending = page.waitForEvent('download');
    await loc(id).click();
    const chunks = [];
    for await (const chunk of await (await pending).createReadStream()) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  };
  const upload = (id, name, text) =>
    loc(id).setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  const waitCommands = async (test) => {
    const deadline = Date.now() + 10000;
    while (!test() && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 20));
    assert(test(), 'Expected KataGo command was not sent');
  };
  const commands = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      const command = JSON.parse(String(payload));
      if (command.id?.startsWith('measure-') || command.terminateId?.startsWith('measure-'))
        commands.push(command);
    }),
  );
  const personal = new URL(launcherUrl).searchParams.has('personal');
  const resumeDaily = new URL(launcherUrl).searchParams.has('resumeDaily');
  const daily = new URL(launcherUrl).searchParams.has('dailyTraining');
  const pooled = new URL(launcherUrl).searchParams.has('pooledTraining');
  const checks = page.locator('#review-changes input[type=checkbox]');
  const edit = page.locator('#review-practice-list [data-edit]');
  try {
    await page.goto(launcherUrl);
    await loc('language').selectOption('en');
    await upload(
      'file',
      'practice.sgf',
      '(;SZ[9]KM[10.5]GN[Practice source];B[aa];W[bb];B[];W[ee])',
    );
    await expectText('status', 'Opened practice.sgf.');
    await open('review');
    await loc('review-run').click();
    await expectText('review-status', 'Review complete');
    assert((await checks.count()) === 2, 'Expected two practice candidates');
    if (new URL(launcherUrl).searchParams.has('testDrills')) {
      const saved = await download('review-save');
      const mark = await page.locator('#review-win circle').first().elementHandle();
      await loc('review-color').selectOption('black');
      assert(await mark.evaluate((node) => node.isConnected), 'Filtering rebuilt the graph');
      await loc('review-loss').fill('999');
      assert(await loc('review-drill-start').isDisabled(), 'Loss threshold ignored');
      await loc('review-loss').fill('1');
      await loc('review-drill-unfinished').check();
      await loc('review-drill-start').click();
      await expectText('review-drill-title', '1 / 1');
      await loc('review-drill-pass').click();
      await expectText('review-drill-status', 'Pass');
      await loc('review-drill-retry').click();
      assert(await loc('review-drill-reveal').isDisabled(), 'Retry kept the previous move');
      await page.locator('#review-drill-board svg[role="application"]').click();
      await expectText('review-drill-status', 'Your move · E5');
      await loc('review-drill-reveal').click();
      await expectText('review-drill-status', 'Recommendation C7');
      await loc('review-drill-draft').click();
      await loc('review-drill-next').click();
      assert(await checks.first().isChecked(), 'Drill did not queue the draft');
      assert(await loc('review-drill-start').isDisabled(), 'Completed mistake still pending');
      await loc('review-color').selectOption('both');
      await loc('review-drill-unfinished').uncheck();
      await loc('review-drill-start').click();
      await expectText('review-drill-title', '1 / 2');
      await loc('review-drill-pass').click();
      await loc('review-drill-reveal').click();
      await loc('review-drill-next').click();
      await expectText('review-drill-title', '2 / 2');
      await page.keyboard.press('Escape');
      await loc('review-drill-dialog').waitFor({ state: 'hidden' });
      assert((await download('review-save')) === saved, 'Practice changed review archive');
    }
    await checks.nth(0).check();
    await checks.nth(1).check();
    assert(await loc('review-practice-add').isDisabled(), 'Unapproved drafts can be added');
    for (const index of [0, 1]) {
      await edit.nth(index).click();
      await loc('puzzle-author-dialog').waitFor();
      await loc('puzzle-author-name').fill('Reviewed puzzle ' + (index + 1));
      await loc('puzzle-author-study').click();
      assert(await loc('puzzle-author-dialog').isVisible(), 'An ungraded draft was approved');
      await loc('puzzle-author-tree').selectOption('answer-1');
      await loc('puzzle-author-reply').selectOption('answer-2');
      await loc('puzzle-author-tree').selectOption('answer-3');
      await loc('puzzle-author-outcome').selectOption('correct');
      await loc('puzzle-author-study').click();
      await loc('puzzle-author-dialog').waitFor({ state: 'hidden' });
    }
    await loc('review-practice-add').click();
    await expectText('review-practice-status', 'Approved puzzles added');
    assert(
      (await page
        .locator('#review-practice-list li')
        .filter({ hasText: 'Already added' })
        .count()) === 2,
      'Previously attached positions were not recognized',
    );
    const before = await download('review-save');
    await loc('review-position').selectOption('2');
    await expectText('review-selected-loss', 'Recorded move absent from candidates');
    await loc('review-measure').click();
    await expectText('review-selected-loss', 'Restricted KataGo estimate');
    if (personal) {
      await page.locator('#personal-training > summary').click();
      const candidates = page.locator('#training-lines input');
      await candidates.first().waitFor();
      assert(await loc('training-add').isDisabled(), 'Implicit approval');
      await candidates.first().check();
      await loc('training-wrong').check();
      await loc('training-tag').fill('pass mistake');
      await loc('training-add').click();
      await expectText('training-notice', 'Saved for practice');
      await expectText('training-list', 'pass mistake');
      await loc('training-add').click();
      await expectText('training-notice', 'Already saved');
      assert((await page.locator('#training-list li').count()) === 1, 'Duplicate mistake');
      if (daily) {
        await loc('training-edit').click();
        await loc('training-compare').waitFor();
        await loc('training-tag').fill('unsaved edit');
        await loc('training-compare').click();
        await loc('training-confirm').waitFor();
        page.once('dialog', (d) => d.accept());
        await loc('training-list').getByRole('button', { name: 'Delete', exact: true }).click();
        await page.locator('#training-list li').waitFor({ state: 'detached' });
        assert(
          (await loc('training-confirm').count()) === 0,
          'Deleted approval remained actionable',
        );
        assert(await loc('training-compare').isHidden(), 'Still editing a deleted exercise');
        assert(
          (await loc('training-tag').inputValue()) === '',
          'Deleted exercise retained its edit',
        );
        await candidates.first().waitFor();
        assert(await loc('training-add').isDisabled(), 'Previous approval survived deletion');
        await candidates.first().check();
        await loc('training-wrong').check();
        await loc('training-tag').fill('pass mistake');
        await loc('training-add').click();
        await expectText('training-notice', 'Saved for practice');
        await expectText('training-list', 'pass mistake');
      }
      await loc('training-list')
        .getByRole('button', { name: 'Practice', exact: true })
        .first()
        .click();
      await page.locator('#training-dialog [data-puzzle-pass]').click();
      await expectText('training-result', 'Attempt recorded');
      await loc('training-close').click();
      if (daily) {
        await expectText('training-list', 'Latest failure');
        const teaching = new URL(launcherUrl).searchParams.has('teaching');
        if (teaching) {
          // Simulate loss of the pooled blob while the verified v1 copy is still available.
          await page.evaluate(async () => {
            const db = await new Promise((resolve, reject) => {
              const request = indexedDB.open('banora.studio.personal-training');
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            const tx = db.transaction(['items', 'metadata', 'sources', 'blobs'], 'readwrite');
            const meta = tx.objectStore('metadata'),
              read = meta.get('usage');
            read.onsuccess = () => meta.put({ ...read.result, legacy: true }, 'usage');
            const items = tx.objectStore('items').getAll();
            items.onsuccess = () => {
              const [item] = items.result;
              const blobs = tx.objectStore('blobs'),
                original = blobs.get(item.digest);
              original.onsuccess = () => {
                tx.objectStore('sources').add(original.result, item.id);
                blobs.delete(item.digest);
              };
            };
            await new Promise((resolve, reject) => {
              tx.oncomplete = resolve;
              tx.onabort = () => reject(tx.error);
            });
            db.close();
          });
          await loc('training-backup').click();
          await loc('training-all').click();
          assert(
            (await download('training-apply')).includes('pass mistake'),
            'Backup lost the v1 source',
          );
        }
        await loc('training-edit').click();
        await loc('training-compare').waitFor();
        assert(await loc('training-wrong').isChecked(), 'Old approval missing');
        await loc('training-tag').fill('pass mistake edited');
        await loc('training-compare').click();
        await loc('training-confirm').click();
        await expectText('training-list', 'pass mistake edited');
        if (teaching) {
          const counts = await page.evaluate(async () => {
            const req = (r) =>
              new Promise((resolve, reject) => {
                r.onsuccess = () => resolve(r.result);
                r.onerror = () => reject(r.error);
              });
            const db = await req(indexedDB.open('banora.studio.personal-training'));
            const tx = db.transaction(['metadata', 'sources', 'blobs']);
            const [meta, sources, blobs] = await Promise.all([
              req(tx.objectStore('metadata').get('usage')),
              req(tx.objectStore('sources').count()),
              req(tx.objectStore('blobs').count()),
            ]);
            db.close();
            return [meta.legacy, sources, blobs];
          });
          assert(
            counts.join() === 'false,0,1',
            'First edit lost the pooled source or kept legacy storage',
          );
        }
        await expectText('training-list', 'Latest failure');
        await loc('training-edit').click();
        await loc('training-compare').waitFor();
        await loc('training-wrong').uncheck();
        await loc('training-compare').click();
        await expectText('training-comparison', 'Not marked incorrect');
        await expectText('training-comparison', 'SHA-256');
        assert(await loc('training-confirm').isDisabled(), 'Reset without backup');
        const stale = await context.newPage();
        await stale.goto(launcherUrl);
        await stale.locator('#language').selectOption('en');
        await stale.locator('#app-menu').click();
        await stale.locator('[data-board-menu-section="review"]').click();
        await stale.locator('#personal-training > summary').click();
        await stale
          .locator('#training-list li')
          .filter({ hasText: 'pass mistake edited' })
          .waitFor();
        await stale.locator('#training-start').click();
        await stale.locator('#training-dialog [data-puzzle-pass]').waitFor();
        const old = await download('training-previous');
        page.once('dialog', (d) => d.accept());
        await loc('training-confirm').click();
        await page
          .locator('#training-list li')
          .filter({ hasText: 'Latest failure' })
          .waitFor({ state: 'detached' });
        await stale.locator('#training-dialog [data-puzzle-pass]').click();
        await stale.locator('#training-notice').filter({ hasText: 'Could not verify' }).waitFor();
        await stale.close();
        await loc('training-refresh').click();
        await loc('training-new').uncheck();
        await loc('training-start').click();
        await expectText('training-notice', 'No matching questions');
        await loc('training-new').check();
        if (resumeDaily) {
          await loc('training-paused').waitFor();
          assert(await loc('training-resume').isDisabled(), 'Stale revision resumed');
          page.once('dialog', (d) => d.accept());
        }
        await loc('training-start').click();
        await expectText('training-counter', '1 / 1');
        await page.locator('#training-dialog [data-puzzle-pass]').click();
        assert(await loc('training-dialog').isVisible(), 'Unlisted pass was graded');
        await loc('training-skip').click();
        await expectText('training-notice', 'Recorded 0 / 1');
        if (resumeDaily) {
          await loc('training-start').click();
          await expectText('training-counter', '1 / 1');
          await loc('training-close').click();
          await loc('training-resume').waitFor();
          assert(await loc('training-resume').isEnabled(), 'Unable to resume before restore');
        }
        await upload('training-file', 'previous.banora-training', old);
        await expectText('training-transfer-status', 'Conflicts 1');
        await page.locator('#training-options select').selectOption('replace');
        await loc('training-apply').click();
        await expectText('training-list', 'Latest failure');
        if (resumeDaily) {
          await expectText('training-saved-plan', 'Review or problems changed');
          assert(await loc('training-resume').isDisabled(), 'Restored revision resumed');
          page.once('dialog', (d) => d.accept());
        }
        await loc('training-filter').selectOption('pass mistake edited');
        await loc('training-new').uncheck();
        await loc('training-start').click();
        await expectText('training-counter', '1 / 1');
        await abortNextSummaryRead();
        await page.locator('#training-dialog [data-puzzle-pass]').click();
        await expectText('training-notice', 'Recorded 1 / 1');
        await expectText('training-notice', 'Could not refresh the training list');
        await loc('training-start').click();
        await expectText('training-counter', '1 / 1');
        await loc('training-close').click();
        await loc('training-edit').click();
        await loc('training-compare').waitFor();
        await loc('training-tag').fill('pass mistake');
        await loc('training-compare').click();
        await loc('training-confirm').click();
        await page
          .locator('#training-list li')
          .filter({ hasText: 'edited' })
          .waitFor({ state: 'detached' });
        await loc('training-filter').selectOption('');
        await loc('training-new').check();
      }
      await loc('training-sort').selectOption('failure');
      await loc('training-list').getByRole('button', { name: 'Open source' }).first().click();
      await expectText('move', 'Move 2');
      assert((await download('review-save')) === before, 'Personal training altered the review');
      await page.locator('#personal-training > summary').click();
    }
    const queries = commands.filter(({ allowMoves }) => allowMoves);
    assert(
      queries.length === 2 &&
        queries[0].allowMoves[0].moves[0] === 'pass' &&
        queries[1].allowMoves[0].moves[0] === 'C7' &&
        queries.every((q) => q.komi === 10.5 && q.maxVisits === 64 && q.analyzeTurns[0] === 2),
      'The two restricted requests did not share the correct position and budget',
    );
    const sidecar = await download('review-measures-save');
    assert(JSON.parse(sidecar).entries[0].scoreLoss === 5, 'Wrong restricted estimate');
    assert((await download('review-save')) === before, 'Measurement changed the v1 review');
    await upload('review-file', 'same-review.json', before);
    await expectText('review-status', 'Saved review opened');
    if (new URL(launcherUrl).searchParams.has('testDrills')) {
      await loc('review-drill-unfinished').check();
      await expectText('review-drill-start', '(2)');
    }
    await loc('review-position').selectOption('2');
    await expectText('review-selected-loss', 'Recorded move absent from candidates');
    await upload('review-measures-file', 'estimates.json', sidecar);
    await expectText('review-selected-loss', 'Restricted KataGo estimate');
    await checks.nth(0).check();
    await page.locator('#review-practice-list li').filter({ hasText: 'Already added' }).waitFor();
    await loc('review-measure').click();
    await waitCommands(() => commands.filter(({ allowMoves }) => allowMoves).length === 3);
    await loc('review-cancel').click();
    await expectText('review-status', 'Analysis cancelled');
    await waitCommands(() => commands.some(({ terminateId }) => terminateId));
    assert(
      (await download('review-measures-save')) === sidecar,
      'Cancellation overwrote the verified estimate',
    );

    await open('course');
    await loc('course-name').fill('Practice course');
    await loc('course-current').click();
    await loc('course-chapter').locator('option').first().waitFor({ state: 'attached' });
    await loc('course-select').click();
    const lesson = await download('course-publish');
    const payload = JSON.parse(lesson.match(/id="lesson-data">([^<]*)<\/script>/)[1]);
    assert(
      payload.chapters[0].puzzles.length === 2 &&
        payload.chapters[0].puzzles.every(
          ({ id, title }) => id.startsWith('review-') && title.startsWith('Reviewed puzzle'),
        ),
      'The generated course did not contain the approved drafts',
    );
    await loc('course-close').click();
    await checks.nth(1).check();
    await page.evaluate(() => document.querySelector('#new').click());
    await loc('review-panel').waitFor({ state: 'hidden' });
    assert(
      (await loc('review-practice-list').locator('li').count()) === 0,
      'Practice drafts crossed tabs',
    );
    await upload(
      'file',
      'second-practice.sgf',
      '(;SZ[9]KM[10.5]GN[Second source];B[aa];W[bb];B[];W[ee])',
    );
    await expectText('status', 'Opened second-practice.sgf.');
    await open('review');
    await upload('review-file', 'matching-review.json', before);
    await expectText('review-status', 'Saved review opened');
    if (personal) {
      await loc('review-position').selectOption('2');
      await upload('review-measures-file', 'measurements.json', sidecar);
      await expectText('review-selected-loss', 'Restricted KataGo estimate');
      await page.locator('#personal-training > summary').click();
      await page.locator('#training-lines input').first().check();
      await loc('training-add').click();
      await expectText('training-notice', 'Already saved');
      if (daily) {
        await loc('training-edit').click();
        await expectText('training-notice', 'Reopen the original SGF');
        assert(await loc('training-compare').isHidden(), 'Mismatched source allowed editing');
      }
      await loc('review-position').selectOption('0');
      const boxes = page.locator('#training-lines input');
      await boxes.nth(1).waitFor();
      await boxes.first().check();
      await boxes.nth(1).check();
      assert(await loc('training-wrong').isDisabled(), 'Conflicting approval allowed');
      await page.locator('#training-lines select').first().selectOption('3');
      await loc('training-tag').fill('opening');
      await loc('training-add').click();
      await expectText('training-notice', 'Saved for practice');
      await expectText('training-list', 'opening');
      assert(
        (await page.locator('#training-list li').count()) === 2,
        'Missing cross-game exercise',
      );
      if (daily) {
        if (resumeDaily) {
          await loc('training-paused').waitFor();
          page.once('dialog', (d) => d.accept());
        }
        await loc('training-start').click();
        await expectText('training-counter', '1 / 2');
        await loc('training-skip').click();
        await expectText('training-counter', '2 / 2');
        await page.locator('#training-dialog [data-puzzle-pass]').click();
        await expectText('training-notice', 'Recorded 1 / 2');
      }
      if (new URL(launcherUrl).searchParams.has('trainingTransfer')) {
        await loc('training-backup').click();
        await page.locator('#training-options input').first().check();
        await expectText('training-transfer-panel', '1 SGF');
        await loc('training-all').click();
        await expectText('training-transfer-panel', '2 SGF');
        const backup = await download('training-apply');
        assert(backup.startsWith('banora.personal-training/v1\n'), 'Wrong training format');
        const fresh = await rootPage.context().browser().newContext({ locale: 'en-US' });
        try {
          const target = await fresh.newPage();
          await target.goto(launcherUrl);
          const get = (id) => target.locator('#training-' + id);
          await target.locator('#language').selectOption('en');
          await target.locator('#app-menu').click();
          await target.locator('[data-board-menu-section="review"]').click();
          await target.locator('#personal-training > summary').click();
          await get('backup').waitFor();
          const load = async (text, expected) => {
            await get('file').setInputFiles({
              name: 'personal.banora-training',
              mimeType: 'application/octet-stream',
              buffer: Buffer.from(text),
            });
            await get('transfer-status').filter({ hasText: expected }).waitFor();
          };
          const rows = get('list').locator('li');
          await load(backup.slice(0, -1) + '!', 'Invalid');
          assert((await rows.count()) === 0, 'Partial invalid restore');
          await load(backup, 'New 2');
          await get('cancel').click();
          assert((await rows.count()) === 0, 'Cancelled restore wrote data');
          await load(backup, 'New 2');
          await get('apply').click();
          await get('transfer-status').filter({ hasText: 'Restored 2' }).waitFor();
          const saved = rows.filter({ hasText: 'pass mistake' });
          await saved.filter({ hasText: 'Latest failure' }).waitFor();
          assert((await rows.count()) === 2, 'Missing restored mistakes');
          if (new URL(launcherUrl).searchParams.has('teaching')) {
            const backupItems = JSON.parse(
              Buffer.from(backup)
                .subarray(102, 102 + parseInt(backup.split('\n')[1], 16))
                .toString('utf8'),
            ).items;
            const privateId = backupItems[0].id;
            const restoredId = backupItems.find((item) => item.tag === 'pass mistake').id;
            target.once('dialog', (d) => d.accept());
            await saved.getByRole('button', { name: 'Delete', exact: true }).click();
            await saved.waitFor({ state: 'detached' });
            const teacher = await fresh.newPage();
            await teacher.goto(launcherUrl);
            const ui = (id) => teacher.locator('#' + id);
            const menu = async (key) => {
              await ui('app-menu').click();
              await teacher.locator('[data-board-menu-section="' + key + '"]').click();
            };
            await ui('language').selectOption('en');
            await menu('review');
            await teacher.locator('#personal-training > summary').click();
            await ui('training-list').locator('li').filter({ hasText: 'opening' }).waitFor();
            await ui('training-teach').click();
            const studentPreview = new URL(launcherUrl).searchParams.has('studentPreview');
            const moveAt = async (view, n) => {
              const board = view.locator('[data-puzzle-board] svg');
              await board.scrollIntoViewIfNeeded();
              const point = await board.evaluate((svg, n) => {
                const p = svg.createSVGPoint();
                p.x = p.y = n + 1.25;
                const target = p.matrixTransform(svg.getScreenCTM());
                window.scrollBy({ top: target.y - window.innerHeight / 2, behavior: 'instant' });
                const screen = p.matrixTransform(svg.getScreenCTM()),
                  rect = svg.getBoundingClientRect();
                return { x: screen.x - rect.left, y: screen.y - rect.top };
              }, n);
              await board.click({ position: point });
            };
            const exerciseAlternatives = async (view) => {
              await moveAt(view, 4);
              await view
                .locator('[data-puzzle-feedback]')
                .filter({ hasText: 'outside the authored answer tree' })
                .waitFor();
              await view.locator('[data-puzzle-status=active]').waitFor();
              await view.locator('[data-puzzle-pass]').click();
              await view.locator('[data-puzzle-status=incorrect]').waitFor();
              await view.locator('[data-puzzle-restart]').click();
            };
            const picks = ui('training-picks').locator(':scope > div');
            await picks.locator('input[type=checkbox]').check();
            await picks
              .locator('input:not([type=checkbox])')
              .first()
              .fill(restoredId.toUpperCase());
            if (studentPreview) {
              await teacher.evaluate(() => {
                const send = Worker.prototype.postMessage;
                Worker.prototype.postMessage = function (message, ...args) {
                  if (message?.blobs instanceof Map) {
                    Worker.prototype.postMessage = send;
                    const reply = this.onmessage;
                    window.lateConversion = () => reply({ data: [{ kind: 'failed' }] });
                    return;
                  }
                  return send.call(this, message, ...args);
                };
              });
              await ui('training-check').click();
              await teacher.waitForFunction(() => !!window.lateConversion);
              await picks.locator('input[type=checkbox]').uncheck();
              await picks.locator('input[type=checkbox]').check();
              await picks
                .locator('input:not([type=checkbox])')
                .first()
                .fill(restoredId.toUpperCase());
              await ui('training-check').click();
              await picks.filter({ hasText: 'Approved' }).waitFor();
              await teacher.evaluate(() => window.lateConversion());
              assert(
                (await picks.textContent()).includes('Approved'),
                'Old conversion replaced a newer selection',
              );
            }
            await load(backup, 'New 1');
            await get('apply').click();
            await get('transfer-status').filter({ hasText: 'Restored 1' }).waitFor();
            await ui('training-attach').click();
            await ui('training-capacity').filter({ hasText: 'personal ID' }).waitFor();
            assert(
              await ui('training-attach').isDisabled(),
              'Reused a private ID restored in another tab',
            );
            await ui('training-exit').click();
            await ui('training-refresh').click();
            await ui('training-list').locator('li').nth(1).waitFor();
            await ui('training-teach').click();
            for (const [index, tag] of ['pass mistake', 'opening'].entries()) {
              const row = picks.filter({ hasText: tag });
              await row.locator('input[type=checkbox]').check();
              const fields = row.locator('input:not([type=checkbox])');
              await fields.nth(0).fill(index ? 'LESSON-A' : 'lesson-a');
              await fields.nth(1).fill('Example ' + (index + 1));
              await fields.nth(2).fill('Find the move');
            }
            await ui('training-capacity').filter({ hasText: 'already' }).waitFor();
            assert(await ui('training-attach').isDisabled(), 'Case collision allowed');
            await picks
              .filter({ hasText: 'opening' })
              .locator('input:not([type=checkbox])')
              .first()
              .fill('lesson-b');
            const lessonId = picks
              .filter({ hasText: 'opening' })
              .locator('input:not([type=checkbox])')
              .first();
            await lessonId.fill(privateId);
            await ui('training-capacity').filter({ hasText: 'personal ID' }).waitFor();
            assert(await ui('training-attach').isDisabled(), 'Private identifier reused');
            await lessonId.fill('lesson-b');
            if (studentPreview) {
              assert(await ui('training-attach').isDisabled(), 'Unchecked selection allowed');
              await teacher.evaluate(() => {
                const send = Worker.prototype.postMessage;
                Worker.prototype.postMessage = function (message, ...args) {
                  if (message?.blobs instanceof Map) {
                    Worker.prototype.postMessage = send;
                    message.blobs.delete(message.items[0].digest);
                  }
                  return send.call(this, message, ...args);
                };
              });
              await ui('training-check').click();
              await picks.filter({ hasText: 'Source verification failed' }).waitFor();
              await picks.filter({ hasText: 'Approved' }).waitFor();
              assert(await ui('training-attach').isDisabled(), 'Partial conversion allowed');
              await ui('training-check').click();
              const preview = ui('training-preview');
              const revisions = () =>
                teacher.evaluate(async () => {
                  const read = (r) =>
                    new Promise((resolve, reject) => {
                      r.onsuccess = () => resolve(r.result);
                      r.onerror = () => reject(r.error);
                    });
                  const db = await read(indexedDB.open('banora.studio.personal-training'));
                  try {
                    return JSON.stringify(
                      await read(db.transaction('items').objectStore('items').getAll()),
                    );
                  } finally {
                    db.close();
                  }
                });
              const prior = await revisions();
              for (const [i, tag] of ['pass mistake', 'opening'].entries()) {
                await picks
                  .filter({ hasText: tag })
                  .getByRole('button', { name: 'Preview as learner' })
                  .click();
                await preview
                  .filter({ hasText: i ? 'lesson-b' : 'lesson-a' })
                  .filter({ hasText: 'Remaining' })
                  .filter({ hasText: 'Example ' + (i + 1) })
                  .filter({ hasText: 'Find the move' })
                  .waitFor();
                if (!i) await exerciseAlternatives(preview);
                await moveAt(preview, i ? 0 : 2);
                await preview.locator('[data-puzzle-status=correct]').waitFor();
                await ui('training-preview-close').click();
              }
              assert(prior === (await revisions()), 'Preview changed private training');
            }

            await ui('training-attach')
              .click({ timeout: 10000 })
              .catch(async (e) => {
                throw Error(e.message + (await ui('training-lessons').textContent()));
              });
            await ui('training-added').filter({ hasText: 'added' }).waitFor();
            await ui('review-close').click();
            await menu('study');
            assert((await ui('study-puzzles').locator('li').count()) === 2, 'Wrong study count');
            await ui('study-close').click();
            await menu('course');
            await ui('course-name').fill('Teaching');
            await ui('course-current').click();
            await ui('course-chapter').locator('option').first().waitFor({ state: 'attached' });
            await ui('course-select').click();
            const pairedReview = new URL(launcherUrl).searchParams.has('pairedReview');
            if (pairedReview) await ui('course-issue-assignment').click();
            const solve = async (view) => {
              const select = view.locator('#lesson-item');
              for (const [i, title] of ['Example 1', 'Example 2'].entries()) {
                const options = select.locator('option');
                await options.filter({ hasText: title }).waitFor({ state: 'attached' });
                const index = (await options.allTextContents()).findIndex((text) =>
                  text.includes(title),
                );
                await select.selectOption({ index });
                await view.locator('#lesson-score').filter({ hasText: 'Solved 0' }).waitFor();
                if (studentPreview && !i) await exerciseAlternatives(view);
                await moveAt(view, i ? 0 : 2);
                await view.locator('[data-puzzle-status=correct]').waitFor();
                await view.locator('#lesson-score').filter({ hasText: 'Solved 1' }).waitFor();
              }
            };
            await ui('course-preview').click();
            const frame = ui('course-preview-frame');
            await frame.waitFor({ state: 'visible' });
            await frame.evaluate((el) =>
              el.scrollIntoView({ block: 'center', behavior: 'instant' }),
            );
            await solve(teacher.frameLocator('#course-preview-frame'));
            await ui('course-close-preview').click();
            const pending = teacher.waitForEvent('download');
            await ui('course-publish').click();
            const published = await pending;
            const parts = [];
            for await (const chunk of await published.createReadStream()) parts.push(chunk);
            const html = Buffer.concat(parts).toString('utf8');
            const payload = JSON.parse(html.match(/id="lesson-data">([^<]*)<\/script>/)[1]);
            assert(payload.chapters[0].puzzles.length === 2, 'Teaching bundle missing puzzles');
            for (const secret of [
              'practice.sgf',
              'Practice source',
              'Second source',
              'pass mistake',
              'KataGo-fixture',
              'mistake-',
              'a'.repeat(64),
            ])
              assert(!html.includes(secret), 'Leaked training data: ' + secret);
            // The bundled player has its own progress implementation; inspect
            // the serialized lesson data for private fields separately.
            for (const field of [
              'lastAttempt',
              'independentAt',
              'lastFailure',
              'executableSha256',
              'sourceBytes',
              'providerId',
            ]) {
              assert(
                !JSON.stringify(payload).includes('"' + field + '"'),
                'Private field in lesson: ' + field,
              );
            }
            const path = (await published.path()).replace(
              /[/\\][^/\\]+$/,
              '/personal-teaching.html',
            );
            await published.saveAs(path);
            const offline = await rootPage
              .context()
              .browser()
              .newContext({ locale: 'en-US', offline: true });
            try {
              const learner = await offline.newPage();
              await learner.goto('file:///' + path.replaceAll('\\', '/').replace(/^\/+/, ''));
              await solve(learner);
            } finally {
              await offline.close();
            }
            if (pairedReview) {
              const downloadFromTeacher = async (button) => {
                const [file] = await Promise.all([
                  teacher.waitForEvent('download'),
                  button.click(),
                ]);
                const chunks = [];
                for await (const chunk of await file.createReadStream()) chunks.push(chunk);
                return Buffer.concat(chunks);
              };
              const material = await downloadFromTeacher(ui('course-save'));
              const learning = JSON.parse(html.match(/id="lesson-learning">([^<]*)</)[1]);
              const initial = learning.publication;
              await ui('course-issue-assignment').click();
              const later = {
                ...initial,
                assignmentId: await ui('course-assignment').inputValue(),
              };
              const handIn = (publication, solved) => ({
                name: publication.assignmentId + '.json',
                mimeType: 'application/json',
                buffer: Buffer.from(
                  JSON.stringify({
                    schemaVersion: 'banora.lesson-progress/v3',
                    course:
                      'publication:' +
                      publication.courseId +
                      ':' +
                      publication.editionId +
                      ':' +
                      publication.assignmentId,
                    publication,
                    items: [
                      {
                        chapter: payload.chapters[0].id,
                        puzzle: 'lesson-a',
                        fingerprint: learning.fingerprints[0][0],
                        replicas: [
                          { id: 'c'.repeat(32), correct: solved ? 2 : 0, incorrect: 1, hints: 0 },
                        ],
                      },
                    ],
                  }),
                ),
              });
              await ui('course-results').locator('summary').first().click();
              await ui('course-results-assignment-files').setInputFiles(
                ['first', 'second'].map((name) => ({
                  name: name + '.banora-course',
                  mimeType: 'application/octet-stream',
                  buffer: material,
                })),
              );
              await ui('course-results-assignment-inputs')
                .locator('input')
                .nth(1)
                .fill(later.assignmentId);
              for (let i = 0; i < 10; i++) {
                await ui('course-results-name').fill('Student ' + i);
                await ui('course-results-add').click();
                if (i < 6)
                  await ui('course-results-files').setInputFiles([
                    handIn(initial, i >= 2 && i <= 4),
                    handIn(later, i <= 2),
                  ]);
              }
              await ui('course-results-assignment-run').click();
              await ui('course-class-assignment').selectOption('1');
              await ui('pair-before').selectOption('0');
              const row = ui('pair-rows').locator('li').filter({ hasText: 'lesson-a' });
              await row
                .filter({ hasText: 'Improved 2 / 6' })
                .filter({ hasText: 'No submission 4' })
                .waitFor();
              assert(
                (await ui('supplement-target').locator('option').count()) === 0,
                'Comparison included unselected learners',
              );
              await row.locator('[data-status=stalled]').check();
              await ui('supplement-queue').click();
              await ui('course-class-assignment').selectOption('0');
              assert(
                (await ui('supplement-publish').isDisabled()) &&
                  (await ui('supplement-target').locator('option').count()) === 0,
                'Switching assignments broadened the comparison or kept a stale queue',
              );
              await ui('pair-clear').click();
              assert(
                (await ui('supplement-target').locator('option').count()) > 0,
                'Manual recommendations did not return',
              );
              await ui('course-class-assignment').selectOption('1');
              await ui('pair-before').selectOption('0');
              await row.locator('[data-status=relapsed]').check();
              await ui('supplement-mode').selectOption('group');
              await ui('supplement-excluded').filter({ hasText: 'Excluded learners 8' }).waitFor();
              await ui('supplement-queue').click();
              await ui('supplement-pending')
                .filter({ hasText: 'Student 3, Student 4' })
                .filter({ hasText: 'Unsolved' })
                .waitFor();
              await ui('supplement-publish').click();
              const receipt = JSON.parse(await downloadFromTeacher(ui('supplement-manifest')));
              const [entry] = receipt.records;
              assert(
                receipt.records.length === 1 &&
                  entry.status === 'ready' &&
                  entry.source.assignmentId === later.assignmentId &&
                  entry.publication.assignmentId !== later.assignmentId &&
                  entry.recipients.join(',') === 'Student 3,Student 4' &&
                  entry.puzzles.length === 1 &&
                  entry.puzzles[0].puzzle === 'lesson-a',
                'Wrong paired recipients or selection',
              );
              const followup = (
                await downloadFromTeacher(ui('supplement-output').locator('p button'))
              ).toString();
              const publishedPuzzles = JSON.parse(
                followup.match(/id="lesson-data">([^<]*)<\/script>/)[1],
              ).chapters.flatMap((chapter) => chapter.puzzles);
              assert(
                publishedPuzzles.length === 1 && publishedPuzzles[0].id === 'lesson-a',
                'Wrong published puzzle set',
              );
              assert(
                !followup.includes('Student 3') &&
                  !followup.includes('mistake-') &&
                  !followup.includes('pass mistake') &&
                  !followup.includes('"lesson-b"'),
                'Supplement leaked private or excluded content',
              );
            }
            await ui('course-close').click();
            await teacher.evaluate(() => document.querySelector('#new').click());
            await ui('board-tab-2').waitFor();
            for (const mode of ['close', 'edit']) {
              await menu('review');
              const training = teacher.locator('#personal-training');
              if (!(await training.evaluate((el) => el.open)))
                await training.locator('summary').click();
              await ui('training-list').locator('li').nth(1).waitFor();
              await ui('training-teach').click();
              await picks.first().locator('input[type=checkbox]').check();
              await picks.nth(1).locator('input[type=checkbox]').check();
              if (studentPreview) await ui('training-check').click();
              await teacher.evaluate((action) => {
                const send = Worker.prototype.postMessage;
                Worker.prototype.postMessage = function (message, ...args) {
                  if (message?.kind === 'save') {
                    Worker.prototype.postMessage = send;
                    if (action === 'close') {
                      // Workspace tabs become actionable only after the modal is dismissed.
                      document.querySelector('#training-lessons').close();
                      document.querySelector('[data-close-board="2"]').click();
                    } else {
                      const field = document.querySelector('#study-name');
                      field.value = 'Changed during validation';
                      field.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                  }
                  return send.call(this, message, ...args);
                };
              }, mode);
              await ui('training-attach').click();
              if (mode === 'close') {
                await ui('board-tab-2').waitFor({ state: 'detached' });
                await ui('review-panel').waitFor({ state: 'hidden' });
              } else {
                await ui('training-capacity').filter({ hasText: 'changed' }).waitFor();
                await ui('training-exit').click();
                await ui('review-close').click();
              }
              await menu('study');
              assert(
                (await ui('study-puzzles').locator('li').count()) === 2,
                'Stale teaching batch changed target',
              );
              await ui('study-close').click();
            }
            await teacher.close();
          }
          await load(backup, 'Identical 2');
          assert(await get('apply').isDisabled(), 'Identical restore permitted a write');
          await get('cancel').click();
          const practice = async () => {
            await saved.getByRole('button', { name: 'Practice', exact: true }).click();
            await get('dialog').locator('[data-puzzle-pass]').click();
            await get('result').filter({ hasText: 'Attempt recorded' }).waitFor();
            await get('close').click();
          };
          await practice();
          await load(backup, 'Conflicts 1');
          assert(await get('apply').isDisabled(), 'Implicit conflict replacement');
          await get('options').locator('select').selectOption('keep');
          assert(await get('apply').isDisabled(), 'Keeping local rewrote data');
          await get('options').locator('select').selectOption('replace');
          const other = await fresh.newPage();
          await other.goto(launcherUrl);
          const readProgress = () =>
            target.evaluate(async () => {
              const req = indexedDB.open('banora.studio.personal-training');
              return new Promise((resolve, reject) => {
                req.onerror = () => reject(req.error);
                req.onsuccess = () => {
                  const db = req.result;
                  const read = db.transaction('items').objectStore('items').getAll();
                  read.onsuccess = () => {
                    const item = read.result.find((i) => i.tag === 'pass mistake');
                    resolve({ revision: item.revision, at: item.progress.lastAttempt });
                  };
                  read.onerror = () => reject(read.error);
                  db.close();
                };
              });
            });
          const beforeAttempt = await readProgress();
          await other.locator('#language').selectOption('en');
          await other.locator('#app-menu').click();
          await other.locator('[data-board-menu-section="review"]').click();
          await other.locator('#personal-training > summary').click();
          await other
            .locator('#training-list li')
            .filter({ hasText: 'pass mistake' })
            .getByRole('button', { name: 'Practice', exact: true })
            .click();
          await other.locator('#training-dialog [data-puzzle-pass]').click();
          await other.locator('#training-result').filter({ hasText: 'Attempt recorded' }).waitFor();
          const afterAttempt = await readProgress();
          assert(
            afterAttempt.revision !== beforeAttempt.revision && afterAttempt.at > beforeAttempt.at,
            'Other tab did not advance practice',
          );
          await other.close();
          await get('apply').click();
          await get('transfer-status').filter({ hasText: 'retry' }).waitFor();
          await get('refresh').click();
          assert(
            (await readProgress()).revision === afterAttempt.revision,
            'Concurrent practice overwritten',
          );
          await load(backup, 'Conflicts 1');
          await get('options').locator('select').selectOption('replace');
          await get('apply').click();
          await get('transfer-status').filter({ hasText: 'Restored 1' }).waitFor();
          await load(backup, 'Identical 2');
          await get('cancel').click();
          await rows
            .filter({ hasText: 'opening' })
            .getByRole('button', { name: 'Open source' })
            .click();
          await target
            .locator('#status')
            .filter({ hasText: 'Opened second-practice.sgf.' })
            .waitFor();
        } finally {
          await fresh.close();
        }
      }
      const retained = pooled
        ? await loc('training-list').locator('li').filter({ hasText: 'opening' }).elementHandle()
        : null;
      await loc('training-sort').selectOption('failure');
      if (pooled) {
        assert(
          await retained.evaluate((el) => el.isConnected),
          'Sort replaced the saved training row',
        );
        const info = page
          .locator('#training-list li')
          .filter({ hasText: 'opening' })
          .locator('details');
        assert((await info.locator('p').count()) === 0, 'Approval details loaded before expansion');
        await info.locator('summary').click();
        await info.locator('p').filter({ hasText: 'SHA-256' }).waitFor();
        await info.locator('summary').click();
      }
      assert(
        (await page.locator('#training-list li').first().textContent()).includes('pass mistake'),
        'Recent failure not retained',
      );
      await page.locator('#personal-training > summary').click();
    }

    await checks.nth(0).check();
    await edit.first().click();
    await loc('puzzle-author-dialog').waitFor();
    await loc('puzzle-author-tree').selectOption('answer-1');
    await loc('puzzle-author-reply').selectOption('answer-2');
    await loc('puzzle-author-tree').selectOption('answer-3');
    await loc('puzzle-author-outcome').selectOption('correct');
    await loc('puzzle-author-study').click();
    await loc('puzzle-author-dialog').waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...args) {
        if (message?.kind === 'save') {
          Worker.prototype.postMessage = send;
          window.delayedPracticeSave = true;
          setTimeout(() => send.call(this, message, ...args), 750);
          return;
        }
        return send.call(this, message, ...args);
      };
    });
    await loc('review-practice-add').click();
    await page.waitForFunction(() => window.delayedPracticeSave);
    await loc('board-tab-1').click();
    await loc('review-panel').waitFor({ state: 'hidden' });
    assert(
      (await loc('review-practice-list').locator('li').count()) === 0,
      'The old practice job survived its tab activation',
    );
    await loc('board-tab-2').click();
    await open('study');
    assert(
      (await page.locator('#study-puzzles li').count()) === 0,
      'The delayed practice batch was committed after switching tabs',
    );
    if (personal) {
      await page.reload();
      await upload('file', 'practice.sgf', '(;SZ[9]KM[6.5]GN[Changed];B[aa])');
      await expectText('status', 'Opened practice.sgf.');
      await open('review');
      await page.locator('#personal-training > summary').click();
      await expectText('training-list', 'Source mismatch');
      assert(
        (await page.locator('#training-list li').count()) === 2,
        'Training did not survive reload',
      );
      const first = page.locator('#training-list li').filter({ hasText: 'pass mistake' });
      page.once('dialog', (d) => d.accept());
      await first.getByRole('button', { name: 'Delete' }).click();
      await first.waitFor({ state: 'detached' });
      assert((await page.locator('#training-list li').count()) === 1, 'Wrong training deletion');
      await loc('training-list').getByRole('button', { name: 'Open source' }).click();
      await expectText('status', 'Opened second-practice.sgf.');
      assert(
        (await loc('game-name').textContent()) === 'Second source',
        'Wrong saved source opened',
      );
    }
    if (pooled) {
      // Recreate the v1 layout in this scenario's isolated profile using a real approved answer.
      await page.evaluate(async () => {
        const name = 'banora.studio.personal-training';
        const request = (req) =>
          new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
        const db = await request(indexedDB.open(name));
        const tx = db.transaction(['items', 'blobs']);
        const [items, blobs] = await Promise.all([
          request(tx.objectStore('items').getAll()),
          request(tx.objectStore('blobs').getAll()),
        ]);
        db.close();
        if (items.length !== 1 || blobs.length !== 1) throw Error('Deleted item left an orphan');
        const original = new Blob([await blobs[0].arrayBuffer()]);
        await request(indexedDB.deleteDatabase(name));
        const open = indexedDB.open(name, 1);
        open.onupgradeneeded = () => {
          const entries = open.result.createObjectStore('items', { keyPath: 'id' });
          const sources = open.result.createObjectStore('sources');
          for (const id of ['original', 'another']) {
            entries.add({
              ...items[0],
              id,
              tag: id,
              progress: { stage: 1, streak: 1, lastAttempt: 0, due: 259200000, independentAt: 0 },
            });
            sources.add(id === 'original' ? original : new Blob(['damaged']), id);
          }
        };
        (await request(open)).close();
      });
      await page.reload();
      await open('review');
      await page.locator('#personal-training > summary').click();
      await expectText('training-notice', 'Could not verify');
      await page.evaluate(async () => {
        const req = indexedDB.open('banora.studio.personal-training');
        const db = await new Promise((resolve, reject) => {
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        if (db.version !== 1 || db.objectStoreNames.length !== 2)
          throw Error('Failed migration altered legacy database');
        const tx = db.transaction('sources', 'readwrite');
        const sources = tx.objectStore('sources');
        const read = sources.get('original');
        read.onsuccess = () => sources.put(read.result, 'another');
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
        db.close();
      });
      await loc('training-refresh').click();
      await expectText('training-list', 'another');
      const retained = await page
        .locator('#training-list li')
        .filter({ hasText: 'another' })
        .elementHandle();
      const counts = () =>
        page.evaluate(async () => {
          const db = await new Promise((resolve, reject) => {
            const r = indexedDB.open('banora.studio.personal-training');
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
          });
          const stores = ['items', 'summaries', 'blobs', 'sources'];
          const tx = db.transaction(stores);
          const sizes = await Promise.all(
            stores.map(
              (name) =>
                new Promise((resolve, reject) => {
                  const r = tx.objectStore(name).count();
                  r.onsuccess = () => resolve(r.result);
                  r.onerror = () => reject(r.error);
                }),
            ),
          );
          db.close();
          return sizes.join();
        });
      assert(
        (await counts()) === '2,2,1,2',
        'Migration lost originals or duplicated shared source',
      );
      const original = page.locator('#training-list li').filter({ hasText: 'original' });
      const solveOriginal = async (beforeAnswer) => {
        await original.getByRole('button', { name: 'Practice', exact: true }).click();
        const svg = loc('training-dialog').locator('[data-puzzle-board] svg');
        await svg.scrollIntoViewIfNeeded();
        const point = await svg.evaluate((board) => {
          const p = board.createSVGPoint();
          p.x = p.y = 1.25;
          const screen = p.matrixTransform(board.getScreenCTM());
          return { x: screen.x, y: screen.y };
        });
        if (beforeAnswer) await beforeAnswer();
        await page.mouse.click(point.x, point.y);
        await expectText('training-result', 'Attempt recorded');
        await loc('training-close').click();
      };
      await solveOriginal();
      await expectText('training-list', 'Stage 2');
      assert(
        await retained.evaluate((el) => el.isConnected),
        'Progress update replaced an unrelated row',
      );
      await solveOriginal(abortNextSummaryRead);
      await expectText('training-notice', 'Could not refresh the training list');
      const dueDate = await page.evaluate(async () => {
        const request = (req) =>
          new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
        const db = await request(indexedDB.open('banora.studio.personal-training'));
        try {
          const tx = db.transaction(['items', 'summaries']);
          const [item, summary] = await Promise.all(
            ['items', 'summaries'].map((name) => request(tx.objectStore(name).get('original'))),
          );
          for (const row of [item, summary]) {
            const { stage, streak, due, lastAttempt } = row.progress;
            if (stage !== 3 || streak !== 3 || due - lastAttempt !== 14 * 86400000)
              throw Error('Committed practice did not advance exactly once');
          }
          if (item.revision !== summary.revision || item.progress.due !== summary.progress.due)
            throw Error('Practice summary differs from the saved grade');
          return new Intl.DateTimeFormat('en').format(item.progress.due);
        } finally {
          db.close();
        }
      });
      await original.filter({ hasText: 'Stage 3' }).filter({ hasText: dueDate }).waitFor();
      await original.getByRole('button', { name: 'Practice', exact: true }).click();
      await loc('training-dialog').waitFor();
      await loc('training-close').click();
      assert(await retained.evaluate((el) => el.isConnected), 'Recovery replaced an unrelated row');
      for (const tag of ['original', 'another']) {
        const row = page.locator('#training-list li').filter({ hasText: tag });
        page.once('dialog', (d) => d.accept());
        await row.getByRole('button', { name: 'Delete' }).click();
        await row.waitFor({ state: 'detached' });
        assert(
          (await counts()) === (tag === 'original' ? '1,1,1,0' : '0,0,0,0'),
          'Incorrect shared source lifetime',
        );
      }
    }
    assert(!errors.length, errors.join(', '));
    return 'banora-review-practice-complete';
  } catch (error) {
    const snapshot = await page.evaluate(() =>
      Object.fromEntries(
        [
          'training-notice',
          'training-counter',
          'training-transfer-status',
          'review-status',
          'review-practice-status',
          'puzzle-author-status',
          'course-status',
        ].map((id) => [id, document.getElementById(id)?.textContent]),
      ),
    );
    throw Error(error.message + ' · ' + JSON.stringify({ snapshot, commands, errors }), {
      cause: error,
    });
  } finally {
    await context.close();
  }
};
