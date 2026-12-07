// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (root, _studio, input) => {
  const { fixtures, samples } = JSON.parse(input);
  const browser = root.context().browser();
  const origin = new URL(root.url()).origin;
  const results = {};
  const variants = ['baseline', 'candidate'];
  for (const { name, path } of fixtures) {
    const context = await browser.newContext({ locale: 'en-US' });
    try {
      const runs = { baseline: [], candidate: [] };
      const pages = {};
      for (const variant of variants) {
        const page = await context.newPage();
        page.setDefaultTimeout(45_000);
        await page.addInitScript(() =>
          localStorage.setItem('banora.studio.drafts-enabled', 'false'),
        );
        await page.goto(origin + (variant === 'baseline' ? '/baseline' : '') + '/studio/');
        await page.locator('#language').selectOption('en');
        if (await page.locator('#draft-autosave').isChecked())
          throw Error('Autosave must be disabled');
        await page.locator('#app-menu').click();
        await page.locator('[data-board-menu-section="course"]').click();
        await page.locator('#course-file').setInputFiles(path);
        await page.locator('#course-status').filter({ hasText: 'Course opened.' }).waitFor();
        await page.evaluate(() => {
          const publish = document.querySelector('#course-publish');
          const meter = { start: 0, end: 0, tasks: [] };
          window.courseMeter = meter;
          if (!PerformanceObserver.supportedEntryTypes.includes('longtask'))
            throw Error('Chromium long task observer is unavailable');
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries())
              meter.tasks.push([entry.startTime, entry.duration]);
          }).observe({ type: 'longtask' });
          publish.addEventListener(
            'click',
            () => {
              meter.start = performance.now();
            },
            true,
          );
          new MutationObserver(() => {
            if (document.querySelector('#course-status').textContent === 'Download started.')
              meter.end = performance.now();
          }).observe(document.querySelector('#course-status'), { childList: true });
        });
        pages[variant] = page;
      }
      for (let index = 0; index <= samples; index++) {
        for (const variant of index % 2 ? [...variants].reverse() : variants) {
          const page = pages[variant];
          await page.bringToFront();
          await page.locator('#course-name').fill('Course edition ' + index);
          const ready = page.waitForEvent('download');
          await page.locator('#course-publish').click();
          const download = await ready;
          const parts = [];
          for await (const part of await download.createReadStream()) parts.push(part);
          const bytes = Buffer.concat(parts);
          const result = await page.evaluate(async (html) => {
            await new Promise((resolve) => setTimeout(resolve, 75));
            const { start, end, tasks } = window.courseMeter;
            const durations = tasks
              .filter(([time, duration]) => time < end && time + duration >= start)
              .map(([, duration]) => duration);
            const digest = new Uint8Array(
              await crypto.subtle.digest('SHA-256', new TextEncoder().encode(html)),
            );
            return {
              elapsedMs: end - start,
              longestTaskMs: Math.max(0, ...durations),
              totalLongTaskMs: durations.reduce((sum, value) => sum + value, 0),
              sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
            };
          }, bytes.toString('utf8'));
          runs[variant].push(result);
          await download.delete();
        }
      }
      results[name] = runs;
    } finally {
      await context.close();
    }
  }
  return { browser: browser.version(), results };
};
