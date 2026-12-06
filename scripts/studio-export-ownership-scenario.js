// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page) => {
  const verify = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('/studio/', page.url()).href);
  await page.locator('#language').selectOption('en');
  await page.locator('#board svg').waitFor();
  await page.evaluate(() => {
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    const queue = [];
    const downloads = [];
    window.ownedExport = { queue, downloads };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) downloads.push(this.download);
      return click.call(this);
    };
    HTMLCanvasElement.prototype.toBlob = function (callback, ...options) {
      return toBlob.call(
        this,
        (blob) => queue.push((fail) => callback(fail ? null : blob)),
        ...options,
      );
    };
  });
  const tab = (id) => page.locator(`#board-tab-${id}`);
  const waitImage = (count) =>
    page.waitForFunction((n) => window.ownedExport.queue.length === n, count);
  const deliver = (index, fail = false) =>
    page.evaluate(
      async ({ index, fail }) => {
        window.ownedExport.queue[index](fail);
        await new Promise(requestAnimationFrame);
      },
      { index, fail },
    );
  const downloadNames = () => page.evaluate(() => window.ownedExport.downloads);
  const status = () => page.locator('#status').textContent();
  const selected = async (id) => (await tab(id).getAttribute('aria-selected')) === 'true';

  await page.locator('#new').click();
  await page.locator('#png-export').click();
  await waitImage(1);
  await tab(1).click();
  verify(await selected(1), 'The source tab was not switched');
  const destinationStatus = await status();
  await deliver(0);
  verify((await downloadNames()).length === 0, 'A PNG from the previous tab downloaded');
  verify((await status()) === destinationStatus, 'The previous PNG changed the destination notice');

  await tab(2).click();
  await page.locator('#png-export').click();
  await page.locator('#png-export').click();
  await waitImage(3);
  await page.locator('[data-close-board="2"]').click();
  await tab(2).waitFor({ state: 'detached' });
  verify(await selected(1), 'The surviving tab was not selected');
  const freshDownload = page.waitForEvent('download');
  await page.locator('#png-export').click();
  await waitImage(4);
  await deliver(3);
  verify((await freshDownload).suggestedFilename() === 'board-1-move-0.png', 'Wrong PNG owner');
  verify((await status()) === 'Diagram download started.', 'No notice for the current PNG');
  await deliver(1);
  await deliver(2, true);
  verify(
    JSON.stringify(await downloadNames()) === '["board-1-move-0.png"]',
    'An encoder result from a closed tab downloaded',
  );
  verify(
    (await status()) === 'Diagram download started.',
    'A closed tab overwrote the current notice',
  );
  await page.locator('#new').click();
  await tab(1).click();
  const survivingDownload = page.waitForEvent('download');
  await page.locator('#png-export').click();
  await waitImage(5);
  await page.locator('[data-close-board="3"]').click();
  await tab(3).waitFor({ state: 'detached' });
  verify(await selected(1), 'Closing an inactive clean tab changed the current tab');
  await deliver(4);
  verify(
    (await survivingDownload).suggestedFilename() === 'board-1-move-0.png',
    'Closing an inactive tab cancelled the current PNG',
  );
  verify(!errors.length, errors.join(', '));
  return 'banora-studio-export-ownership-complete';
};
