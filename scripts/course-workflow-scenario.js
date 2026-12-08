// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (root, _studio, input) => {
  const { fixtures, samples } = JSON.parse(input);
  const browser = root.context().browser();
  const origin = new URL(root.url()).origin;
  const variants = ['baseline', 'candidate'];
  const phases = ['open', 'publish', 'republish'];
  const results = [];
  async function sample(fixture, variant) {
    const context = await browser.newContext({ locale: 'en-US' });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(45_000);
      await page.addInitScript(() => localStorage.setItem('banora.studio.drafts-enabled', 'false'));
      await page.goto(origin + (variant === 'baseline' ? '/baseline' : '') + '/studio/');
      const loc = (id) => page.locator('#' + id);
      await loc('language').selectOption('en');
      await loc('app-menu').click();
      await page.locator('[data-board-menu-section="course"]').click();
      if (await loc('draft-autosave').isChecked()) throw Error('Expected autosave disabled');
      await page.evaluate(() => {
        const status = document.querySelector('#course-status');
        const meter = { start: 0, end: 0, tasks: [] };
        window.courseMeter = meter;
        const start = () => {
          meter.start = performance.now();
          meter.end = 0;
          meter.tasks = [];
        };
        document.querySelector('#course-file').addEventListener('change', start, true);
        document.querySelector('#course-publish').addEventListener('click', start, true);
        new MutationObserver(() => {
          if (['Course opened.', 'Download started.'].includes(status.textContent))
            meter.end = performance.now();
        }).observe(status, { childList: true });
        new PerformanceObserver((list) => {
          for (const { startTime, duration } of list.getEntries())
            meter.tasks.push([startTime, duration]);
        }).observe({ type: 'longtask' });
      });

      const session = await context.newCDPSession(page);
      const workers = new Set();
      const pending = new Map();
      const readings = {};
      let requestId = 0;
      let phase;
      session.on('Target.attachedToTarget', ({ sessionId, targetInfo }) => {
        if (targetInfo.type === 'worker' && /study-project-worker/.test(targetInfo.url))
          workers.add(sessionId);
      });
      session.on('Target.detachedFromTarget', ({ sessionId }) => workers.delete(sessionId));
      session.on('Target.receivedMessageFromTarget', ({ message }) => {
        const { id, result } = JSON.parse(message);
        const request = pending.get(id);
        if (!request) return;
        pending.delete(id);
        if (Number.isFinite(result?.usedSize))
          readings[request.phase].push(result.usedSize + (result.backingStorageSize ?? 0));
      });
      await session.send('Target.setAutoAttach', {
        autoAttach: true,
        waitForDebuggerOnStart: false,
        flatten: false,
      });
      const meter = setInterval(() => {
        for (const sessionId of workers) {
          if (!phase || [...pending.values()].some((request) => request.sessionId === sessionId))
            continue;
          const id = ++requestId;
          pending.set(id, { phase, sessionId });
          void session
            .send('Target.sendMessageToTarget', {
              sessionId,
              message: JSON.stringify({ id, method: 'Runtime.getHeapUsage' }),
            })
            .catch(() => pending.delete(id));
        }
      }, 20);
      const measure = async (name, action) => {
        phase = name;
        readings[name] = [];
        try {
          const sha256 = await action();
          const timing = await page.evaluate(async () => {
            await new Promise((resolve) => setTimeout(resolve, 60));
            const { start, end, tasks } = window.courseMeter;
            if (end < start) throw Error('Missing course completion time');
            const durations = tasks
              .filter(([time, duration]) => time < end && time + duration >= start)
              .map(([, duration]) => duration);
            return {
              elapsedMs: end - start,
              longestTaskMs: Math.max(0, ...durations),
              totalLongTaskMs: durations.reduce((sum, value) => sum + value, 0),
            };
          });
          return {
            ...timing,
            sha256,
            workerSamples: readings[name].length,
            peakWorkerBytes: readings[name].length ? Math.max(...readings[name]) : null,
          };
        } catch (error) {
          throw Error(
            `${fixture.name} ${variant} ${name}: ${await loc('course-status').textContent()}. ${error}`,
          );
        } finally {
          phase = undefined;
        }
      };
      const publish = async () => {
        const ready = page.waitForEvent('download');
        await loc('course-publish').click();
        const download = await ready;
        const chunks = [];
        for await (const chunk of await download.createReadStream()) chunks.push(chunk);
        await download.delete();
        return page.evaluate(async (html) => {
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(html));
          return Array.from(new Uint8Array(digest), (byte) =>
            byte.toString(16).padStart(2, '0'),
          ).join('');
        }, Buffer.concat(chunks).toString('utf8'));
      };
      try {
        const open = await measure('open', async () => {
          await loc('course-file').setInputFiles(fixture.path);
          await loc('course-status').filter({ hasText: 'Course opened.' }).waitFor();
        });
        const first = await measure('publish', publish);
        const positions = loc('course-positions');
        await positions.locator('input:not(:checked)').first().check();
        await positions.locator('input:checked').first().uncheck();
        const republish = await measure('republish', publish);
        if (first.sha256 === republish.sha256)
          throw Error('Material selection did not change output');
        return { open, publish: first, republish };
      } finally {
        clearInterval(meter);
      }
    } finally {
      await context.close();
    }
  }
  const metrics = ['elapsedMs', 'longestTaskMs', 'totalLongTaskMs', 'peakWorkerBytes'];
  const stats = (values) => {
    const ordered = values.filter((value) => value !== null).sort((a, b) => a - b);
    if (!ordered.length) return null;
    const middle = Math.floor(ordered.length / 2);
    return {
      median: (ordered[middle] + ordered[Math.ceil(ordered.length / 2) - 1]) / 2,
      p95: ordered[Math.ceil(ordered.length * 0.95) - 1],
      samples: ordered.length,
    };
  };
  for (const fixture of fixtures) {
    const runs = { baseline: [], candidate: [] };
    for (let index = 0; index <= samples; index++) {
      for (const variant of index % 2 ? [...variants].reverse() : variants)
        runs[variant].push(await sample(fixture, variant));
      for (const phase of phases) {
        if (runs.baseline[index][phase].sha256 !== runs.candidate[index][phase].sha256)
          throw Error(fixture.name + ' produced different HTML during ' + phase);
      }
    }
    const summarize = (variant) =>
      Object.fromEntries(
        phases.map((phase) => [
          phase,
          Object.fromEntries(
            metrics.map((metric) => [
              metric,
              stats(runs[variant].slice(1).map((entry) => entry[phase][metric])),
            ]),
          ),
        ]),
      );
    results.push({
      name: fixture.name,
      baseline: summarize('baseline'),
      candidate: summarize('candidate'),
      runs,
    });
  }
  return { browser: browser.version(), results };
};
