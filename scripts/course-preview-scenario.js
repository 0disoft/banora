// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page, _control, mode) => {
  const loc = (id) => page.locator('#course-' + id);
  const frame = page.frameLocator('#course-preview-frame');
  const lesson = (view, id) => view.locator('#lesson-' + id);
  const score = (view, count) =>
    lesson(view, 'score')
      .filter({ hasText: 'Solved ' + count })
      .waitFor();
  const verify = (value, message) => {
    if (!value) throw Error(message);
  };
  const sgf = '(;SZ[5];B[aa]C[Opening note])';
  const source = JSON.stringify({
    schemaVersion: 'banora.study-project/v1',
    title: 'Teacher source',
    checkpoint: {
      schemaVersion: 'banora.checkpoint/v1',
      sgf,
      baselineSgf: sgf,
      rules: { suicide: 'forbid', ko: 'simple', passStones: false },
      selection: { gameIndex: 0, path: [0] },
    },
    positions: [{ target: { gameIndex: 0, path: [0] }, caption: 'Opening diagram' }],
    puzzles: [
      JSON.stringify({
        schemaVersion: 'banora.puzzle/v1',
        id: 'pass',
        title: 'Pass puzzle',
        prompt: 'Pass.',
        sgf: '(;SZ[5])',
        tree: { id: 'root', children: [{ id: 'answer', move: null, result: 'correct' }] },
      }),
    ],
  });
  const sourceSha256 = await page.evaluate(
    async (text) =>
      Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
        (byte) => byte.toString(16).padStart(2, '0'),
      ).join(''),
    source,
  );
  const portable = {
    schemaVersion: 'banora.course/v1',
    title: 'Preview course',
    lineage: '9360a4cb-99ec-4f10-aafb-74e1b1b2f5cc',
    chapters: ['Opening', 'Endgame'].map((title, index) => ({
      id: 'chapter-' + index,
      title,
      source,
      sourceSha256,
      positions: [0],
      puzzles: ['pass'],
    })),
  };
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    const stop = Worker.prototype.terminate;
    const createUrl = URL.createObjectURL;
    const held = new WeakSet();
    window.coursePreviewBlobs = new Map();
    URL.createObjectURL = function (blob) {
      const url = createUrl.call(this, blob);
      if (blob.type.startsWith('text/html')) window.coursePreviewBlobs.set(url, blob);
      return url;
    };
    window.coursePreviewTest = { hold: false, sent: 0, stopped: 0 };
    Worker.prototype.postMessage = function (job, ...args) {
      if (job?.kind === 'course-preview' && window.coursePreviewTest.hold) {
        held.add(this);
        window.coursePreviewTest.worker = this;
        window.coursePreviewTest.sent++;
        return;
      }
      return post.call(this, job, ...args);
    };
    Worker.prototype.terminate = function () {
      if (held.has(this)) window.coursePreviewTest.stopped++;
      return stop.call(this);
    };
  });
  await page.reload();
  await page.locator('#language').selectOption('en');
  await page.locator('#app-menu').click();
  await page.locator('[data-board-menu-section="course"]').click();
  const open = async () => {
    await loc('file').setInputFiles({
      name: 'preview.banora-course.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(portable)),
    });
    await loc('status').filter({ hasText: 'Course opened.' }).waitFor();
  };
  await open();
  const pending = page.waitForEvent('download');
  await loc('publish').click();
  const download = await pending;
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const publishedHtml = Buffer.concat(chunks).toString('utf8');
  const path = (await download.path()).replace(/[/\\][^/\\]+$/, '/banora-preview-course.html');
  await download.saveAs(path);
  const url = 'file:///' + path.replaceAll('\\', '/').replace(/^\/+/, '');
  const pupil = await page.context().newPage();
  try {
    if (mode === 'translated') {
      const change = async (code) => {
        await page.locator('#language').evaluate((el, value) => {
          el.value = value;
          el.dispatchEvent(new Event('change'));
        }, code);
        await page.locator('html[lang="' + code + '"]').waitFor({ state: 'attached' });
      };
      await change('ja');
      const file = page.waitForEvent('download');
      await loc('publish').click();
      const translated = await file;
      const dest = path.replace('banora-preview-course.html', 'banora-preview-ja.html');
      await translated.saveAs(dest);
      const isolated = await page.context().browser().newContext();
      try {
        const student = await isolated.newPage();
        await student.route(/^https?:/, (route) => route.abort());
        await student.goto('file:///' + dest.replaceAll('\\', '/').replace(/^\/+/, ''));
        await student.locator('#lesson-chapter').waitFor();
        verify(
          (await student.title()) === 'Preview course' &&
            (await student.locator('html').getAttribute('lang')) === 'ja' &&
            (await student.locator('#lesson').getAttribute('aria-label')) === '囲碁の授業' &&
            (
              await student
                .locator('#lesson-chapter')
                .evaluate((el) => el.parentElement.textContent)
            ).startsWith('章'),
          'Offline Japanese lesson labels missing',
        );
        await student.locator('#lesson-item').selectOption({ index: 1 });
        await student.locator('[data-puzzle-pass]').click();
        await student.locator('#lesson-score').filter({ hasText: '解決済み 1' }).waitFor();
      } finally {
        await isolated.close();
      }
      await change('en');
    }
    await pupil.goto(url);
    const puzzle = (view) => lesson(view, 'item').selectOption({ index: 1 });
    await puzzle(pupil);
    await pupil.locator('[data-puzzle-pass]').click();
    await score(pupil, 1);
    await page.bringToFront();
    await loc('preview').click();
    await frame.getByRole('heading', { name: 'Preview course' }).waitFor();
    verify(
      (await loc('preview-frame').getAttribute('sandbox')) === 'allow-scripts',
      'Preview had a same-origin sandbox',
    );
    const previewHtml = await page.evaluate(() =>
      window.coursePreviewBlobs.get(document.getElementById('course-preview-frame').src).text(),
    );
    verify(
      previewHtml.includes(' data-preview') &&
        previewHtml.replace(' data-preview', '') === publishedHtml,
      'Preview and download differ outside the preview-mode flag',
    );
    verify(
      (await lesson(frame, 'chapter').locator('option').allTextContents()).join('|') ===
        'Opening|Endgame',
      'Preview lost chapter order',
    );
    await lesson(frame, 'item')
      .locator('option')
      .filter({ hasText: 'Opening diagram' })
      .waitFor({ state: 'attached' });
    await puzzle(frame);
    await score(frame, 0);
    verify(
      (await frame.locator('[id^="lesson-progress-"]').count()) === 0,
      'Preview exposed persistent progress controls',
    );
    await loc('preview-frame').evaluate((el) =>
      el.scrollIntoView({ block: 'center', behavior: 'instant' }),
    );
    const pass = frame.locator('[data-puzzle-pass]');
    await pass.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await pass.click();
    await score(frame, 1);
    await loc('close-preview').click();
    verify(!(await loc('preview-frame').getAttribute('src')), 'Close retained the preview URL');
    await loc('preview').click();
    await puzzle(frame);
    await score(frame, 0);
    await loc('close-preview').click();
    await pupil.reload();
    await puzzle(pupil);
    await score(pupil, 1);

    await page.evaluate(() => {
      window.coursePreviewTest.hold = true;
    });
    await loc('preview').click();
    await page.waitForFunction(() => window.coursePreviewTest.sent === 1);
    await loc('new').click();
    await page.waitForFunction(
      () => window.coursePreviewTest.stopped === 1 && !document.querySelector('#course-name').value,
    );
    await page.evaluate((html) => {
      window.coursePreviewTest.worker.dispatchEvent(
        new MessageEvent('message', {
          data: { ok: true, value: new Blob([html], { type: 'text/html' }) },
        }),
      );
    }, previewHtml);
    await loc('preview-panel').waitFor({ state: 'hidden' });
    verify(
      !(await loc('preview-frame').getAttribute('src')),
      'The cancelled preview appeared in the new course',
    );

    await open();
    await loc('preview').click();
    await page.waitForFunction(() => window.coursePreviewTest.sent === 2);
    await loc('close').click();
    await page.waitForFunction(() => window.coursePreviewTest.stopped === 2);
    await loc('preview-panel').waitFor({ state: 'hidden' });
    verify(
      !(await loc('preview-frame').getAttribute('src')),
      'The cancelled preview survived dialog close',
    );
  } finally {
    await pupil.close();
  }
  return 'banora-course-preview-complete';
};
