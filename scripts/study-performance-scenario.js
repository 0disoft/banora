// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, _studioControl, input) => {
  const { fixture, samples, downloads } = JSON.parse(input);
  const origin = new URL(rootPage.url()).origin;
  const variants = Object.keys(downloads);
  const results = Object.fromEntries(variants.map((variant) => [variant, []]));
  const browser = rootPage.context().browser();
  for (let index = 0; index <= samples; index++) {
    for (const variant of index % 2 ? [...variants].reverse() : variants) {
      const context = await browser.newContext({ locale: 'en-US', acceptDownloads: true });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(45_000);
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto(origin + (variant === 'baseline' ? '/baseline/studio/' : '/studio/'));
        await page.locator('#language').selectOption('en');
        await page.locator('#app-menu').click();
        await page.locator('[data-board-menu-section="study"]').click();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Performance.enable');
        const heap = async () =>
          (await cdp.send('Performance.getMetrics')).metrics.find(
            ({ name }) => name === 'JSHeapUsedSize',
          ).value;
        const phase = async (name, trigger) => {
          let sampledMainHeapBytes = await heap();
          let recording = true;
          const sampler = (async () => {
            while (recording) {
              sampledMainHeapBytes = Math.max(sampledMainHeapBytes, await heap());
              await new Promise((resume) => setTimeout(resume, 100));
            }
          })();
          try {
            await trigger();
            await page.waitForFunction((key) => window.studyTimings.phases[key], name);
          } finally {
            recording = false;
            await sampler;
          }
          const timing = await page.evaluate((key) => {
            const { phases, tasks } = window.studyTimings;
            const { start, end } = phases[key];
            const overlapping = tasks.filter(
              ({ startTime, duration }) => startTime < end && startTime + duration > start,
            );
            return {
              elapsedMs: end - start,
              longestTaskMs: Math.max(0, ...overlapping.map(({ duration }) => duration)),
              totalLongTaskMs: overlapping.reduce(
                (sum, { startTime, duration }) =>
                  sum + Math.min(end, startTime + duration) - Math.max(start, startTime),
                0,
              ),
            };
          }, name);
          return { ...timing, sampledMainHeapBytes: Math.max(sampledMainHeapBytes, await heap()) };
        };
        await page.evaluate(() => {
          const measurement = { phases: {}, tasks: [] };
          window.studyTimings = measurement;
          const observer = new PerformanceObserver((list) =>
            measurement.tasks.push(...list.getEntries()),
          );
          observer.observe({ type: 'longtask' });
          const status = document.querySelector('#study-status');
          for (const [name, selector, event, complete] of [
            ['open', '#study-file', 'change', 'Study project opened.'],
            ['export', '#study-publish', 'click', 'Materials are ready to download.'],
          ]) {
            let start;
            document.querySelector(selector).addEventListener(
              event,
              () => {
                start = performance.now();
              },
              { capture: true, once: true },
            );
            const watch = new MutationObserver(() => {
              if (start === undefined || status.textContent !== complete) return;
              watch.disconnect();
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  measurement.tasks.push(...observer.takeRecords());
                  measurement.phases[name] = { start, end: performance.now() };
                }),
              );
            });
            watch.observe(status, { childList: true, subtree: true });
          }
        });
        const open = await phase('open', () => page.locator('#study-file').setInputFiles(fixture));
        const state = await page.evaluate(() => ({
          title: document.querySelector('#game-name').textContent,
          move: document.querySelector('#move').textContent,
          dirty: document.querySelector('#dirty').textContent,
          positions: document.querySelectorAll('#study-positions li').length,
          puzzles: document.querySelectorAll('#study-puzzles li').length,
          visible: document.visibilityState,
        }));
        if (
          state.title !== 'Maximum Study' ||
          state.move !== 'Move 3109' ||
          state.dirty !== 'Unsaved changes' ||
          state.positions !== 32 ||
          state.puzzles !== 8 ||
          state.visible !== 'visible'
        )
          throw Error('Open state differed from the maximum fixture: ' + JSON.stringify(state));
        const exported = await phase('export', () => page.locator('#study-publish').click());
        const pending = page.waitForEvent('download');
        await page.locator('#study-downloads button').first().click();
        await (await pending).saveAs(downloads[variant][index]);
        await page.waitForFunction(
          () => document.getElementById('draft-status').textContent === 'Draft saved',
        );
        if (errors.length) throw Error('Browser errors: ' + JSON.stringify(errors));
        if (index > 0) results[variant].push({ open, export: exported });
      } finally {
        await context.close();
      }
    }
  }
  return { browser: browser.version(), warmups: 1, results };
};
