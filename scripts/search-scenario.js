// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, studioControl, version) => {
  const origin = new URL(rootPage.url()).origin;
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const check = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const open = async () => {
    await studioControl(page, '#search-open', 'search', () => page.locator('#search-open').click());
    await page.locator('#search-dialog').waitFor({ state: 'visible' });
  };
  const close = async () => page.locator('#search-close').click();
  const query = async (value) => {
    await page.locator('#search-query').fill(value);
    await page.locator('#search-form button[type="submit"]').click();
  };
  const upload = async (sgf, expectedTitle) => {
    await page.locator('#file').setInputFiles({
      name: 'search.sgf',
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from(sgf),
    });
    // Selecting a file does not await Studio's asynchronous read and import.
    await page.waitForFunction(
      (title) => document.getElementById('game-name')?.textContent === title,
      expectedTitle,
    );
  };
  try {
    await page.goto(`${origin}/studio/`);
    const research = version === 'research',
      indexed = version === 'indexed' || research;
    if (version === 'positions' || indexed) {
      await upload('(;SZ[3:2]GN[Shapes]AB[aa]AW[ba];B[];W[])', 'Shapes');
      await open();
      const panel = page.locator('#position-search');
      const expectSingle = async (stage) => {
        await page.locator('#ps-stop').waitFor({ state: 'hidden' });
        const status = await page.locator('#ps-status').textContent();
        check(
          status.includes('Matching positions: 1'),
          stage +
            ' · ' +
            status +
            ' · ' +
            (await page.locator('#ps-list > div').count()) +
            ' files',
        );
      };
      const expand = async () => {
        await panel.evaluate((el) => {
          el.addEventListener(
            'toggle',
            () => {
              el.dataset.toggled = String(el.open);
            },
            { once: true },
          );
          delete el.dataset.toggled;
        });
        await panel.locator('summary').click();
        await page.locator('#position-search[data-toggled="true"]').waitFor();
        await page.locator('#ps-stop').waitFor({ state: 'hidden' });
      };
      await expand();
      await page.locator('#ps-crop').fill('aa:ba');
      await page.locator('#ps-copy').click();
      check(
        (await page.locator('#ps-rows').inputValue()) === 'XO' &&
          (await page.locator('#ps-region').isChecked()),
        'Area was not copied',
      );
      await page.locator('#ps-crop').fill('');
      await page.locator('#ps-copy').click();
      check((await page.locator('#ps-rows').inputValue()) === 'XO.\n...', 'Incorrect copied shape');
      await page.locator('#ps-current').click();
      await page.locator('#ps-hits strong').filter({ hasText: 'Open record · 3' }).waitFor();
      if (indexed)
        await page
          .locator('#ps-stats button')
          .first()
          .filter({ hasText: 'Pass × 1 · —' })
          .waitFor();
      if (research) {
        await page.locator('#ps-name').fill('Open');
        await page.locator('#ps-save').click();
        await page.locator('#ps-rows').fill('O');
        await page.locator('#ps-run').click();
        await page.locator('#ps-hits strong').filter({ hasText: 'Open record · 3' }).waitFor();
        check(
          (await page.locator('#ps-rows').inputValue()) === 'XO.\n...',
          'Current pattern not restored',
        );
        page.once('dialog', (dialog) => dialog.accept());
        await page.locator('#ps-delete').click();
      }
      await page.locator('#ps-hits button').last().click();
      await page.locator('#move').filter({ hasText: 'Move 2' }).waitFor();
      await open();
      if (research) {
        await panel.evaluate(async (el) => {
          const toggled = new Promise((resolve) =>
            el.addEventListener('toggle', resolve, { once: true }),
          );
          el.querySelector('summary').click();
          const files = new DataTransfer();
          files.items.add(new File(['(;SZ[9]GN[Immediate])'], 'immediate.sgf'));
          const input = el.querySelector('#ps-files');
          input.files = files.files;
          input.dispatchEvent(new Event('change'));
          await toggled;
        });
        await page.locator('#ps-stop').waitFor({ state: 'hidden' });
        check(
          (await page.locator('#ps-status').textContent()).includes(
            'Saved 1 · skipped 0 · failed 0',
          ),
          'Opening panel cancelled the import',
        );
        await page.locator('#ps-list > div').filter({ hasText: 'immediate.sgf' }).waitFor();
      } else await expand();
      const fixture = (name, sgf) => ({
        name,
        mimeType: 'application/x-go-sgf',
        buffer: Buffer.from(sgf),
      });
      const file = fixture(
        'course.sgf',
        '(;SZ[5]GN[Library example]PB[Student]AB[bc];W[cc]C[corner])',
      );
      const add = async (files, text) => {
        await page.locator('#ps-files').setInputFiles(files);
        await page.locator('#ps-stop').waitFor({ state: 'hidden' });
        const status = await page.locator('#ps-status').textContent();
        check(
          status.includes(text),
          'Expected ' + text + ', got ' + status + ' ' + errors.join('; '),
        );
      };
      await add(
        [file, fixture('second.sgf', '(;SZ[9]PB[Other])'), fixture('bad.sgf', 'invalid')],
        'Saved 2 · skipped 0 · failed 1',
      );
      await add([file], 'Saved 0 · skipped 1');
      if (research) {
        // A successful put is provisional until the transaction commits. The reload
        // and "corner" search below must still find the original metadata and bytes.
        await page.evaluate(() => {
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...args) {
            const request = put.apply(this, args);
            if (
              this.transaction.db.name === 'banora.studio.sgf-library' &&
              this.name === 'sources' &&
              args[1] === 'course.sgf'
            ) {
              IDBObjectStore.prototype.put = put;
              const tx = this.transaction;
              tx.addEventListener('abort', () => {
                document.body.dataset.replacementAborted = 'yes';
              });
              request.addEventListener('success', () => tx.abort());
            }
            return request;
          };
        });
        page.once('dialog', (dialog) => dialog.accept());
        await add(
          [fixture('course.sgf', '(;SZ[9]PB[Replacement]C[uncommitted])')],
          'Saved 0 · skipped 0 · failed 1 course.sgf',
        );
        check(
          (await page.locator('body[data-replacement-aborted="yes"]').count()) === 1,
          'Replacement did not abort after writing the source',
        );
        const original = page.locator('#ps-list > div').filter({ hasText: 'course.sgf' });
        check(
          (await original.count()) === 1 && (await original.textContent()).includes('Student'),
          'Aborted replacement changed the original listing',
        );
        // The second file asks to replace the first after its transaction commits.
        await page.evaluate(() => {
          const original = window.confirm;
          window.confirm = () => {
            window.confirm = original;
            document.querySelector('#ps-stop').click();
            return false;
          };
        });
        await page
          .locator('#ps-files')
          .setInputFiles([
            fixture('partial.sgf', '(;SZ[9]GN[Committed])'),
            fixture('partial.sgf', '(;SZ[9]GN[Cancelled])'),
          ]);
        await page.locator('#ps-stop').waitFor({ state: 'hidden' });
        const item = page.locator('#ps-list > div').filter({ hasText: 'partial.sgf' });
        await item.filter({ hasText: 'Committed' }).waitFor();
        check(!(await item.textContent()).includes('Cancelled'), 'Cancelled replacement was shown');

        const stale = await context.newPage();
        stale.on('pageerror', (error) => errors.push(error.message));
        try {
          await stale.goto(`${origin}/studio/`);
          await studioControl(stale, '#search-open', 'search', () =>
            stale.locator('#search-open').click(),
          );
          await stale.locator('#position-search summary').first().click();
          const row = stale.locator('#ps-list > div').filter({ hasText: 'partial.sgf' });
          await row.filter({ hasText: 'Committed' }).waitFor();

          page.once('dialog', (dialog) => dialog.accept());
          await add(
            [fixture('partial.sgf', '(;SZ[9]GN[New edition]C[Retained])')],
            'Saved 1 · skipped 0 · failed 0',
          );
          await item.filter({ hasText: 'New edition' }).waitFor();
          check(
            (await row.textContent()).includes('Committed'),
            'Expected the earlier library entry',
          );
          stale.once('dialog', (dialog) => dialog.accept());
          await row.getByRole('button', { name: 'Remove', exact: true }).click();
          await stale.locator('#ps-stop').waitFor({ state: 'hidden' });
          check(
            (await stale.locator('#ps-status').textContent()).includes('Operation failed'),
            'A stale deletion was not rejected',
          );

          await stale.locator('#ps-refresh').click();
          await row.filter({ hasText: 'New edition' }).waitFor();
          await row.getByRole('button', { name: 'partial.sgf', exact: true }).click();
          await stale.locator('#game-name').filter({ hasText: 'New edition' }).waitFor();
          check(
            (await stale.locator('#comment').inputValue()) === 'Retained',
            'Stale deletion lost the replacement source',
          );
        } finally {
          await stale.close();
        }
      }
      await close();
      await page.reload();
      await open();
      await expand();
      await page.locator('#ps-list').filter({ hasText: 'Student' }).waitFor();
      if (research)
        await page.locator('#ps-list > div').filter({ hasText: 'immediate.sgf' }).waitFor();
      await page.locator('#ps-filter').fill('student');
      check((await page.locator('#ps-list > div').count()) === 1, 'Library filter lost metadata');
      await page.locator('#search-query').fill('corner');
      await page.locator('#ps-text').click();
      await page.locator('#ps-hits strong').filter({ hasText: 'course.sgf · 1' }).waitFor();
      if (research) {
        await page.locator('#ps-name').fill('Notes');
        await page.locator('#ps-save').click();
        await page.locator('#search-query').fill('absent');
        await page.locator('#ps-run').click();
        await expectSingle('saved text');
        check(
          (await page.locator('#search-query').inputValue()) === 'corner',
          'Text was not restored',
        );
      }
      await page.locator('#ps-rows').fill('OX');
      await page.locator('#ps-region').check();
      await page.locator('#ps-reflect').check();
      await page.locator('#ps-all').click();
      await expectSingle('initial');
      const inspectCache = (action) =>
        page.evaluate(
          (action) =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open('banora.studio.position-index');
              request.onerror = () => reject(request.error);
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('indexes', 'readwrite');
                const store = tx.objectStore('indexes');
                const read = store.getAll();
                tx.oncomplete = () => {
                  db.close();
                  resolve(read.result.map((row) => row.mark ?? 'fresh'));
                };
                tx.onabort = () => reject(tx.error);
                read.onsuccess = () => {
                  if (action === 'list') return;
                  for (const row of read.result) {
                    row.mark = action;
                    if (action === 'corrupt') row.bytes[0] ^= 1;
                    store.put(row, row.key);
                  }
                };
              };
            }),
          action,
        );
      if (indexed) {
        const repeat = async () => {
          await close();
          await page.reload();
          await open();
          await expand();
          await page.locator('#ps-filter').fill('student');
          await page.locator('#ps-rows').fill('OX');
          await page.locator('#ps-region').check();
          await page.locator('#ps-reflect').check();
          await page.locator('#ps-all').click();
          await expectSingle('reload');
        };
        check((await inspectCache('keep')).length === 1, 'Position index missing');
        await repeat();
        check((await inspectCache('list')).join() === 'keep', 'Rebuilt valid index');
        await inspectCache('corrupt');
        await repeat();
        check((await inspectCache('list')).join() === 'fresh', 'Corrupt index was reused');
      }
      await page.locator('#ps-hits button').first().click();
      await page.locator('#game-name').filter({ hasText: 'Library example' }).waitFor();
      await page.locator('#move').filter({ hasText: 'Move 1' }).waitFor();
      await open();
      await expand();
      page.once('dialog', (dialog) => dialog.accept());
      await add([fixture('course.sgf', '(;SZ[5]PB[Student]AB[aa])')], 'Saved 1');
      await page.locator('#ps-all').click();
      await page.locator('#ps-status').filter({ hasText: 'Matching positions: 0' }).waitFor();
      if (indexed)
        check((await inspectCache('list')).length === 1, 'Stale index after replacement');
      page.once('dialog', (dialog) => dialog.accept());
      await page
        .locator('#ps-list > div')
        .filter({ hasText: 'course.sgf' })
        .getByText('Remove')
        .click();
      await page.locator('#ps-list').filter({ hasText: 'course.sgf' }).waitFor({ state: 'hidden' });
      if (indexed) {
        check(!(await inspectCache('list')).length, 'Stale index after remove');
        const sgf = '(;SZ[5]GN[Examples]RE[B+R]AB[aa];B[ba]' + ';W[];B[]'.repeat(6) + ')';
        await add(
          [fixture('z.sgf', sgf), fixture('a.sgf', sgf), fixture('b.sgf', sgf.replace('B+R', '?'))],
          'Saved 3',
        );
        await page.locator('#ps-filter').fill('Examples');
        await page.locator('#ps-rows').fill('X?');
        await page.evaluate(() => {
          document.querySelector('#ps-all').click();
          document.querySelector('#ps-stop').click();
        });
        await page.locator('#ps-all').click();
        await page.locator('#ps-status').filter({ hasText: 'Matching positions: 42' }).waitFor();
        check((await inspectCache('list')).length === 2, 'Digest grouping failed');
        check(
          (await page.locator('#ps-hits strong').allTextContents()).join() ===
            'a.sgf · 14,b.sgf · 14,z.sgf · 14',
          'File order changed',
        );
        await page.locator('#ps-hits section').first().getByText('Next →').click();
        await page.locator('#ps-hits button').filter({ hasText: '#14 ·' }).waitFor();
        if (research) {
          await page.locator('#ps-name').fill('Corner');
          await page.locator('#ps-save').click();
          await page.reload();
          await open();
          await expand();
          await page.locator('#ps-presets').selectOption('Corner');
          await page.locator('#ps-run').click();
          await page.locator('#ps-status').filter({ hasText: 'Matching positions: 42' }).waitFor();
          check(
            (await page.locator('#ps-filter').inputValue()) === 'Examples' &&
              (await page.locator('#ps-rows').inputValue()) === 'X?',
            'Research settings lost',
          );
          await add([fixture('more.sgf', '(;SZ[5]GN[Examples]AB[aa])')], 'Saved 1');
          await page.locator('#ps-run').click();
          await page.locator('#ps-status').filter({ hasText: 'Matching positions: 43' }).waitFor();
          await page.getByRole('button', { name: 'Examples ○ Pass', exact: true }).click();
          await page.locator('#ps-examples strong').filter({ hasText: 'a.sgf · 6' }).waitFor();
          await page.locator('#ps-examples select').selectOption({ label: 'b.sgf' });
          await page.locator('#ps-examples strong').filter({ hasText: 'b.sgf · 6' }).waitFor();
          check(
            (await page.locator('#ps-examples button').last().textContent()).includes('Move 11'),
            'Wrong example',
          );
          page.once('dialog', (dialog) => dialog.accept());
          await page.locator('#ps-delete').click();
          check((await page.locator('#ps-presets option').count()) === 1, 'Deletion failed');
          await page.locator('#ps-examples button').last().click();
          await page.locator('#move').filter({ hasText: 'Move 11' }).waitFor();
          await open();
          await expand();
          await page.locator('#ps-filter').fill('Examples');
          await page.locator('#ps-rows').fill('X?');
          await page.locator('#ps-all').click();
        }
        await page.locator('#ps-stats button').filter({ hasText: 'ba × 3 · 100% (2/2)' }).click();
        await page.locator('#game-name').filter({ hasText: 'Examples' }).waitFor();
        await page.reload();
        await open();
        await expand();
        await page.locator('#ps-filter').fill('second.sgf');
        await page.locator('#ps-rows').fill('.');
        await page.locator('#ps-region').check();
        await page.evaluate(() => {
          const Worker = window.Worker;
          window.addEventListener(
            'restore-workers',
            () => {
              window.Worker = Worker;
            },
            { once: true },
          );
          window.Worker = class {
            constructor() {
              throw Error('Worker unavailable');
            }
          };
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (...args) {
            if (this.transaction.db.name === 'banora.studio.position-index') {
              document.body.dataset.quota = 'hit';
              throw new DOMException('Full', 'QuotaExceededError');
            }
            return put.apply(this, args);
          };
        });
        await page.locator('#ps-all').click();
        await expectSingle('quota');
        check(
          (await page.locator('body[data-quota="hit"]').count()) === 1,
          'Missing cache quota fallback',
        );
        await page.evaluate(() => window.dispatchEvent(new Event('restore-workers')));
        await page.locator('#ps-hits button').first().click();
        await page.locator('#search-dialog').waitFor({ state: 'hidden' });
        await page.reload();
        await open();
        if (research) {
          await expand();
          await page.locator('#ps-filter').fill('Examples');
          await page.locator('#search-query').fill('Examples');
          await page.evaluate(() => {
            const send = Worker.prototype.postMessage;
            let failures = 0;
            Worker.prototype.postMessage = function (data, ...args) {
              if (!data?.entry) return send.call(this, data, ...args);
              document.body.dataset.transport = String(++failures);
              if (failures === 1) throw new DOMException('Cannot clone', 'DataCloneError');
              queueMicrotask(() => this.dispatchEvent(new MessageEvent('messageerror')));
            };
          });
          await page.locator('#ps-text').click();
          await page.locator('#ps-stop').waitFor({ state: 'hidden' });
          check(
            (await page.locator('body[data-transport="2"]').count()) === 1,
            'Expected two failed worker transports',
          );
          check(
            (await page.locator('#ps-hits strong').count()) === 4,
            'Worker transport failure lost results',
          );
          await page.locator('#ps-rows').fill('X?');
          await page.locator('#ps-region').check();
          await page.locator('#ps-all').click();
          await page.locator('#ps-status').filter({ hasText: 'Matching positions: 43' }).waitFor();
          await page.reload();
          await open();
          await expand();
          await page.locator('#ps-filter').fill('Examples');
          await page.locator('#search-query').fill('Examples');
          // Leave the listing intact but make the first copy of a duplicated SGF unavailable.
          await page.evaluate(
            () =>
              new Promise((resolve, reject) => {
                const request = indexedDB.open('banora.studio.sgf-library');
                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                  const db = request.result;
                  const tx = db.transaction('sources', 'readwrite');
                  tx.oncomplete = () => {
                    db.close();
                    resolve();
                  };
                  tx.onabort = () => reject(tx.error);
                  tx.objectStore('sources').delete('a.sgf');
                };
              }),
          );
          await page.locator('#ps-text').click();
          await page.locator('#ps-stop').waitFor({ state: 'hidden' });
          check(
            (await page.locator('#ps-status').textContent()) === 'Matching positions: 3 · failed 1',
            'Missing SGF cancelled healthy files',
          );
          check(
            (await page.locator('#ps-hits strong').allTextContents()).join() ===
              'b.sgf · 1,more.sgf · 1,z.sgf · 1',
            'Duplicate survivor or other files were lost',
          );
          check(
            (await page.locator('#ps-hits section').first().textContent()).includes(
              'a.sgf · Operation failed',
            ),
            'Missing file was not identified',
          );
        }
      }
      await close();
      await page.locator('#search-query').evaluate((el) => {
        el.value = '';
      });
    }
    await upload(
      `(;SZ[5]GN[Authored <tag>]XX[keep];B[aa]C[needle original](;W[bb]C[needle second])(;W[cc]C[needle branch]))(;SZ[9]${';B[];W[]'.repeat(300)};C[needle late]MN[700])`,
      'Authored <tag>',
    );
    await open();
    await page.locator('#search-field').selectOption('comments');
    await query('needle');
    check((await page.locator('.search-result').count()) === 4, 'Search omitted a game/branch');
    check(
      (await page.locator('#dirty').textContent()) === 'No changes',
      'Search edited the record',
    );
    check((await page.locator('tag').count()) === 0, 'Authored title became markup');
    await page.locator('#search-limit').selectOption('1');
    for (let index = 0; index < 4; index++) {
      await page.locator('#search-select-page').click();
      if (index < 3) await page.locator('#search-next').click();
    }
    check(
      (await page.locator('#search-selected').textContent()) === '4 / 256',
      'Selections did not survive paging',
    );
    check(
      (await page.locator('.search-result label').textContent()).includes('Move 700'),
      'Search lost MN or long-record move count',
    );
    await page.locator('.search-result button').click();
    check(
      !(await page.locator('#search-dialog').isVisible()) &&
        (await page.locator('#move').textContent()) === 'Move 700',
      'Long search target did not navigate',
    );
    check(
      await page
        .locator('#board svg[role="application"]')
        .evaluate((element) => document.activeElement === element),
      'Search navigation lost board focus',
    );
    await open();
    await page.locator('#search-comment').fill('Edited <img> 한국어');
    await page.locator('#search-preview').click();
    check(
      (await page.locator('.search-change').count()) === 4 &&
        !(await page.locator('#search-apply').isDisabled()),
      'Preview missed selected pages',
    );
    check(
      (await page.locator('#dirty').textContent()) === 'No changes' &&
        (await page.locator('#comment').inputValue()) === 'needle late',
      'Preview changed source',
    );
    check(
      (await page.locator('#search-diff img').count()) === 0,
      'Preview interpreted authored text',
    );
    await page.locator('#search-cancel').click();
    check(
      (await page.locator('#search-apply').isDisabled()) &&
        (await page.locator('#search-comment').inputValue()) === 'Edited <img> 한국어',
      'Cancel discarded typed text or retained Apply',
    );
    await close();
    await page.locator('#comment').fill('needle intervening');
    await page.locator('#comment').blur();
    await open();
    await page.locator('#search-preview').click();
    const staleResult = await page.locator('.search-result button').elementHandle();
    // The modal owns keyboard shortcuts. Trigger the existing Undo action while
    // it is open to represent an external change to the underlying record.
    await page.locator('#undo').evaluate((button) => button.click());
    check(
      (await page.locator('#search-apply').isDisabled()) &&
        (await page.locator('#search-status').textContent()) === 'Record changed. Preview again.',
      'Changed source did not invalidate preview',
    );
    await staleResult.evaluate((button) => button.click());
    check(await page.locator('#search-dialog').isVisible(), 'A stale result navigated after Undo');
    check(
      (await page.locator('#search-comment').inputValue()) === 'Edited <img> 한국어',
      'Stale preview discarded typed text',
    );
    await page.locator('#search-preview').click();
    await page.locator('#search-apply').click();
    check(
      (await page.locator('#search-status').textContent()) === 'Comments updated.' &&
        (await page.locator('#search-apply').isDisabled()),
      'Apply remained repeatable or failed',
    );
    check(
      (await page.locator('#move').textContent()) === 'Move 700' &&
        (await page.locator('#comment').inputValue()) === 'Edited <img> 한국어',
      'Batch changed selected position',
    );
    check(
      (await page.locator('#search-count').textContent()) === '0–0 / 0',
      'Empty results retained an invalid page range',
    );
    await close();
    await page.locator('#undo').click();
    check(
      (await page.locator('#dirty').textContent()) === 'No changes' &&
        (await page.locator('#comment').inputValue()) === 'needle late',
      'Batch was not one Undo unit',
    );
    await page.locator('#redo').click();
    const downloaded = page.waitForEvent('download');
    await page.locator('#export').click();
    await (await downloaded).saveAs('output/playwright/search-edited.sgf');
    await open();
    await page.locator('#search-limit').selectOption('20');
    await query('Edited');
    check(
      (await page.locator('.search-result').count()) === 4,
      'Redo did not restore every batch comment',
    );
    await page.locator('#search-select-page').click();
    await page.locator('#search-comment').fill('');
    await page.locator('#search-preview').click();
    await page.locator('#search-apply').click();
    check(
      (await page.locator('#search-results').textContent()) === 'No results',
      'Cleared comments remained in results',
    );
    await close();
    await page.locator('#undo').click();
    check(
      (await page.locator('#dirty').textContent()) === 'No changes',
      'Undo clear did not restore exported baseline',
    );
    await open();
    await query('missing');
    check(
      (await page.locator('#search-results').textContent()) === 'No results' &&
        (await page.locator('#search-select-page').isDisabled()),
      'Empty state not actionable',
    );
    await query('Edited');
    await page.locator('#search-select-page').click();
    const staleButton = await page.locator('.search-result button').first().elementHandle();
    const staleCheckbox = await page.locator('.search-result input').first().elementHandle();
    await close();
    await upload(`(;SZ[5]GN[Cap review]${';C[cap]'.repeat(300)})`, 'Cap review');
    check(
      await staleButton.evaluate((element) => !element.isConnected),
      'Import did not discard the old search result',
    );
    await staleButton.evaluate((element) => element.click());
    await staleCheckbox.evaluate((element) => {
      element.checked = true;
      element.dispatchEvent(new Event('change'));
    });
    check(
      (await page.locator('#comment').inputValue()) === '' &&
        (await page.locator('#move').textContent()) === 'Move 0',
      'A stale result navigated the newly imported record',
    );
    await open();
    check(
      (await page.locator('#search-selected').textContent()) === '0 / 256',
      'Import retained selection from another record',
    );
    await query('cap');
    await page.locator('#search-limit').selectOption('50');
    for (let index = 0; index < 6; index++) {
      await page.locator('#search-select-page').click();
      if (index < 5) await page.locator('#search-next').click();
    }
    check(
      (await page.locator('#search-selected').textContent()) === '256 / 256' &&
        (await page.locator('#search-select-page').isDisabled()),
      'Selection cap failed',
    );
    check(
      (await page.locator('#search-results input:disabled').count()) === 44,
      'Unselected rows allowed cap overflow',
    );
    await page.locator('#search-comment').fill('x'.repeat(5000));
    await page.locator('#search-preview').click();
    check(
      (await page.locator('#search-status').textContent()) ===
        'Select fewer positions or shorten the comment.' &&
        (await page.locator('#search-apply').isDisabled()),
      'Over-limit batch not rejected',
    );
    check(
      (await page.locator('#search-comment').inputValue()).length === 5000 &&
        (await page.locator('#dirty').textContent()) === 'No changes',
      'Failed preview lost input or changed source',
    );
    await page.locator('#search-clear').click();
    await page.locator('#search-results input:not(:disabled)').first().check();
    await page.locator('#search-comment').fill('Before');
    for (const [locale, previewLabel] of [
      ['en', 'Preview changes'],
      ['ko', '변경 내용 미리보기'],
      ['zh', '预览修改'],
      ['ja', '変更をプレビュー'],
    ]) {
      await close();
      await page.locator('#language').selectOption(locale);
      await open();
      await page.locator('#search-preview').click();
      check(
        (await page.locator('#search-preview').textContent()) === previewLabel &&
          (await page.locator('.search-change pre').last().textContent()) === 'Before',
        'Translation changed authored preview',
      );
      await page.setViewportSize({ width: locale === 'en' ? 1440 : 320, height: 900 });
      check(
        await page.locator('#search-dialog').evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.left >= 11 &&
            rect.right <= innerWidth - 11 &&
            element.scrollWidth <= element.clientWidth + 1
          );
        }),
        'Search modal overflow',
      );
    }
    await page.screenshot({ path: 'output/playwright/search-mobile.png' });
    await page.keyboard.press('Escape');
    check(
      !(await page.locator('#search-dialog').isVisible()) &&
        (await page.locator('#search-apply').isDisabled()),
      'Escape retained an applicable preview',
    );
    await page.locator('#language').selectOption('en');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('#board-menu').click();
    await page.locator('[data-board-menu-section="search"]').click();
    await close();
    if (
      await page
        .locator('#board-menu-panel')
        .evaluate((element) => element.matches(':popover-open'))
    )
      await page.locator('#board-menu-panel [data-close]').click();
    check(
      (await page.locator('.file-toolbar #search-open').count()) === 1,
      'Search menu controls were not restored',
    );
    await open();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'output/playwright/search-desktop.png' });
    await close();
    if (await page.locator('#search-stop').count()) {
      await page.locator('#new').click();
      await upload(
        '(;SZ[9]GN[Progressive];B[]C[' +
          'İ'.repeat(240) +
          'Needle <img>]' +
          ';W[]C[needle]'.repeat(4096) +
          ')',
        'Progressive',
      );
      await open();
      await page.locator('#search-limit').selectOption('20');
      await query('needle');
      await page.locator('#search-count').filter({ hasText: '1–20 / 4097' }).waitFor();
      check(
        (await page.locator('.search-result mark').first().textContent()) === 'Needle' &&
          !(await page.locator('.search-result img').count()),
        'Long literal match was lost or parsed as HTML',
      );
      await page.locator('#search-limit').selectOption('1');
      await page.locator('#search-forward').click();
      check(
        (await page.locator('#search-count').textContent()) === '2–2 / 4097',
        'Next match did not cross page',
      );
      await page.keyboard.press('Shift+F3');
      check(
        (await page.locator('#search-count').textContent()) === '1–1 / 4097',
        'Previous match did not restore page',
      );
      await page.evaluate(() => {
        document.querySelector('#search-query').value = 'fresh-edit';
        document.querySelector('#search-form').requestSubmit();
        if (document.querySelector('#search-stop').hidden) throw Error('Expected pending miss');
        const comment = document.querySelector('#comment');
        comment.value = 'fresh-edit';
        comment.dispatchEvent(new Event('input'));
      });
      await page.locator('#search-count').filter({ hasText: '1–1 / 1' }).waitFor();
      check(
        (await page.locator('.search-result mark').textContent()) === 'fresh-edit',
        'Edit lost new search',
      );
      await page.locator('#undo').evaluate((button) => button.click());
      await page.locator('#search-count').filter({ hasText: '0–0 / 0' }).waitFor();
      for (const action of ['cancel', 'replace', 'switch', 'close']) {
        await page.evaluate((action) => {
          const form = document.querySelector('#search-form');
          const input = document.querySelector('#search-query');
          input.value = action === 'cancel' ? 'absent' : 'Needle';
          form.requestSubmit();
          if (document.querySelector('#search-stop').hidden)
            throw Error('Search was not in flight');
          if (action === 'cancel') document.querySelector('#search-stop').click();
          else if (action === 'replace') {
            input.value = 'absent';
            form.requestSubmit();
          } else {
            // Switch before the queued native close event can cancel the scan.
            document.querySelector('#search-dialog').close();
            document
              .querySelector(action === 'switch' ? '#board-tab-1' : '[data-close-board="2"]')
              .click();
          }
        }, action);
        if (action === 'replace')
          await page.locator('#search-count').filter({ hasText: '0–0 / 0' }).waitFor();
        if (action === 'switch' || action === 'close') {
          if (action === 'close') await page.locator('#board-tab-2').waitFor({ state: 'detached' });
          await page.locator('#board-tab-1[aria-selected=true]').waitFor();
          check(!(await page.locator('#search-dialog').isVisible()), 'Search dialog crossed tabs');
        }
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        check(!(await page.locator('.search-result').count()), 'Stale results survived ' + action);
        if (action === 'switch') {
          await page.locator('#board-tab-2').click();
          await open();
          await query('absent');
          await page.locator('#search-count').filter({ hasText: '0–0 / 0' }).waitFor();
        }
      }
    }
    check(errors.length === 0, `Search page errors: ${errors.join('; ')}`);
    return 'banora-search-complete';
  } finally {
    await context.close();
  }
};
