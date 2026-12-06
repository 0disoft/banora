// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage) => {
  const origin = new URL(rootPage.url()).origin;
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const verify = (condition, message) => {
    if (!condition) throw Error(message);
  };
  try {
    await page.addInitScript(() => {
      const NativeWorker = globalThis.Worker;
      const gate = { hold: true, responses: [], stopped: 0 };
      globalThis.importGate = gate;
      globalThis.Worker = class extends NativeWorker {
        constructor(url, options) {
          super(url, options);
          this.isImport = String(url).includes('record-import-worker');
          if (!this.isImport) return;
          this.addEventListener(
            'message',
            (event) => {
              if (!gate.hold) return;
              event.stopImmediatePropagation();
              gate.responses.push(() =>
                this.dispatchEvent(new MessageEvent('message', { data: event.data })),
              );
            },
            { capture: true },
          );
        }
        terminate() {
          if (this.isImport) gate.stopped++;
          super.terminate();
        }
      };
    });
    const upload = async (name, sgf) =>
      page.locator('#file').setInputFiles({
        name,
        mimeType: 'application/x-go-sgf',
        buffer: Buffer.isBuffer(sgf) ? sgf : Buffer.from(sgf),
      });
    const waitResponse = (index) =>
      page
        .waitForFunction((n) => globalThis.importGate.responses.length === n, index)
        .catch((error) => {
          throw Error(`Expected worker response ${index}`, { cause: error });
        });
    const waitStop = (index) =>
      page
        .waitForFunction((n) => globalThis.importGate.stopped === n, index)
        .catch(async (error) => {
          const stopped = await page.evaluate(() => globalThis.importGate.stopped);
          throw Error(`Expected ${index} worker terminations, received ${stopped}`, {
            cause: error,
          });
        });
    const progress = page.locator('#import-progress');
    const gameName = () => page.locator('#game-name').textContent();
    const waitOpened = (name) =>
      page
        .waitForFunction(
          (filename) => document.querySelector('#status').textContent === `Opened ${filename}.`,
          name,
        )
        .catch((error) => {
          throw Error(`Expected successful open of ${name}`, { cause: error });
        });
    const waitHidden = () => progress.waitFor({ state: 'hidden' });
    const late = async (index) => {
      await waitStop(index);
      await waitHidden();
      await page.evaluate((n) => globalThis.importGate.responses[n - 1](), index);
    };
    const make = (title) =>
      Buffer.from(
        `(;FF[4]GM[1]CA[ISO-8859-1]SZ[9]GN[${title}]XX[keep\\]wire]${';B[]C[review move];W[]C[review move]'.repeat(4000)}(;C[fork 1])(;C[fork 2]))`,
        'latin1',
      );
    await page.goto(`${origin}/studio/`);
    await page.locator('#board svg').waitFor();
    await upload('first.sgf', '(;SZ[9]GN[First])');
    await waitOpened('first.sgf');
    verify(
      (await page.evaluate(() => globalThis.importGate.stopped)) === 0,
      'Small file started a worker',
    );
    await page.locator('#new').click();
    await upload('second.sgf', '(;SZ[9]GN[Second])');
    await waitOpened('second.sgf');

    await upload('cancel.sgf', make('Cancelled'));
    await progress.waitFor({ state: 'visible' });
    await waitResponse(1);
    await page.locator('#import-cancel').click();
    await late(1);
    verify((await gameName()) === 'Second', 'Manual cancellation replaced the current record');

    await upload('switch.sgf', make('Switched'));
    await waitResponse(2);
    await page.locator('#board-tab-1').click();
    await late(2);
    verify(
      (await gameName()) === 'First',
      'A result from another tab replaced the selected record',
    );
    await page.locator('#board-tab-2').click();
    verify((await gameName()) === 'Second', 'A revoked import applied when switching back');

    await upload('close.sgf', make('Closed'));
    await waitResponse(3);
    await page.locator('[data-close-board="2"]').click();
    await late(3);
    verify(
      (await gameName()) === 'First',
      'A result from a closed tab replaced the surviving record',
    );

    await page.locator('#comment').fill('Unsaved note');
    await page.locator('#comment').blur();
    await page.evaluate(() => {
      globalThis.importGate.hold = false;
    });
    await upload('dirty.sgf', make('Dirty'));
    await page.locator('#unsaved').waitFor({ state: 'visible' });
    await page.locator('#unsaved button[value="cancel"]').click();
    await waitStop(4);
    await waitHidden();
    verify(
      (await gameName()) === 'First' &&
        (await page.locator('#comment').inputValue()) === 'Unsaved note',
      'A background import bypassed cancellation of dirty-record replacement',
    );
    await page.locator('#undo').click();

    await page.evaluate(() => {
      globalThis.importGate.hold = true;
    });
    await upload('older.sgf', make('Older'));
    await waitResponse(4);
    await page.evaluate(() => {
      globalThis.importGate.hold = false;
    });
    await upload('replacement.sgf', make('Café'));
    await waitOpened('replacement.sgf');
    await waitStop(6);
    await waitHidden();
    await page.evaluate(() => globalThis.importGate.responses[3]());
    verify((await gameName()) === 'Café', 'An older result replaced the newer file');
    const download = page.waitForEvent('download');
    await page.locator('#export').click();
    await (await download).saveAs('output/playwright/background-import.sgf');

    await upload('invalid.sgf', `${make('Invalid').toString('latin1').slice(0, -1)}!`);
    await waitStop(7);
    await waitHidden();
    verify((await gameName()) === 'Café', 'Invalid large SGF replaced the current record');
    verify(
      (await page.locator('#status').textContent()).includes('syntax'),
      'Parser failure was lost',
    );
    verify(!errors.length, `Background import page errors: ${errors.join(', ')}`);
    return 'banora-background-import-complete';
  } finally {
    await context.close();
  }
};
