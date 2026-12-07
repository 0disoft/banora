// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, _studioControl, launcherUrl) => {
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  let engineRequests = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      if (JSON.parse(String(payload)).id?.startsWith('review-')) engineRequests++;
    }),
  );
  const verify = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const loc = (id) => page.locator(`#${id}`);
  const status = (id, expected) =>
    page.waitForFunction(
      ([target, value]) => document.getElementById(target)?.textContent.includes(value),
      [id, expected],
    );
  const upload = (id, name, contents) =>
    loc(id).setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: typeof contents === 'string' ? Buffer.from(contents) : contents,
    });
  const download = async (control, artifact) => {
    const pending = page.waitForEvent('download');
    await control.click();
    const saved = await pending;
    if (artifact) await saved.saveAs(`output/playwright/${artifact}`);
    const chunks = [];
    for await (const chunk of await saved.createReadStream()) chunks.push(chunk);
    return Buffer.concat(chunks);
  };
  try {
    await page.goto(launcherUrl);
    await loc('language').selectOption('en');
    await loc('app-menu').click();
    await page.locator('[data-board-menu-section="study"]').click();
    await loc('study-panel').waitFor({ state: 'visible' });
    await upload(
      'file',
      'source.sgf',
      '(;SZ[9]GN[Class source]KM[6.5]XX[preserve];B[aa];W[bb](;B[cc]C[Better])(;B[dd]C[Worse]))',
    );
    await status('game-name', 'Class source');
    await loc('app-menu').click();
    await page.locator('[data-board-menu-section="review"]').click();
    await loc('review-run').click();
    await status('review-status', 'Review complete');
    await loc('review-position').selectOption('2');
    await loc('review-pin').click();
    await loc('review-attach').click();
    await status('study-status', 'Review attached');
    await loc('review-position').selectOption('0');
    await loc('review-pin').click();
    verify(
      (await loc('study-positions').locator('li').count()) === 2,
      'Expected two review positions',
    );
    const first = loc('study-positions').locator('li').first();
    await first.locator('input').fill('Compare <these> endings');
    await first.getByRole('button', { name: 'Move down' }).click();
    await loc('study-positions')
      .locator('li')
      .last()
      .getByRole('button', { name: 'Create puzzle here' })
      .click();
    await loc('puzzle-author-dialog').waitFor();
    await loc('puzzle-author-id').fill('reading');
    await loc('puzzle-author-question').fill('Black to play');
    await loc('puzzle-author-study').click();
    await status('puzzle-author-status', 'Mark each ending');
    await loc('puzzle-author-tree').selectOption('answer-1');
    await loc('puzzle-author-outcome').selectOption('correct');
    await loc('puzzle-author-tree').selectOption('answer-2');
    await loc('puzzle-author-outcome').selectOption('incorrect');
    await loc('puzzle-author-study').click();
    await loc('puzzle-author-dialog').waitFor({ state: 'hidden' });
    await status('study-puzzles', 'reading');
    await upload(
      'study-puzzle-file',
      'second.puzzle.json',
      JSON.stringify({
        schemaVersion: 'banora.puzzle/v1',
        id: 'warmup',
        title: 'Warm up',
        prompt: 'Play the corner',
        sgf: '(;SZ[9])',
        tree: { id: 'root', children: [{ id: 'answer', move: { x: 0, y: 0 }, result: 'correct' }] },
      }),
    );
    await status('study-puzzles', 'warmup');
    await loc('study-puzzles')
      .locator('li')
      .last()
      .getByRole('button', { name: 'Move up' })
      .click();
    await loc('comment').fill('Unexported annotation');
    await loc('comment').blur();
    await loc('study-name').fill('Class project');
    const project = await download(loc('study-save'), 'v070-study-project.json');
    const projectData = JSON.parse(project.toString('utf8'));
    verify(
      projectData.checkpoint.sgf.includes('XX[preserve]') &&
        projectData.checkpoint.sgf.includes('Unexported annotation') &&
        !projectData.checkpoint.baselineSgf.includes('Unexported annotation') &&
        JSON.parse(projectData.review.archive).engine.modelSha256 === 'b'.repeat(64) &&
        JSON.stringify(projectData.checkpoint.selection.path) === '[0,0]',
      'Saved study lost the SGF, baseline, branch or analysis provenance',
    );
    await loc('study-publish').click();
    await status('study-status', 'Materials are ready');
    const materials = await download(
      loc('study-downloads').getByRole('button', { name: /Download all/ }),
      'v070-study-materials.json',
    );
    const embedText = await download(
      loc('study-downloads').getByRole('button', { name: /web embed/ }),
    );
    const bundle = JSON.parse(materials.toString('utf8'));
    const embed = JSON.parse(embedText.toString('utf8'));
    const svg = await download(loc('study-downloads').getByRole('button', { name: /\.svg$/ }));
    verify(
      JSON.stringify(bundle.embed) === JSON.stringify(embed) &&
        JSON.stringify(embed.positions.map(({ target }) => target.path)) === '[[],[0,0]]' &&
        embed.puzzles.map(({ definition }) => definition.id).join(',') === 'warmup,reading' &&
        svg.toString('utf8') === bundle.book.pages[0].text &&
        svg.toString('utf8').includes('Compare &lt;these&gt; endings') &&
        (await loc('dirty').textContent()) === 'Unsaved changes',
      'Studio publication changed the board or reordered materials',
    );
    const embedPage = await context.newPage();
    await embedPage.goto(new URL('/browser/', rootPage.url()).href);
    const mounted = await embedPage.evaluate((data) => {
      const host = document.createElement('div');
      document.body.append(host);
      try {
        const controller = new window.Banora.RecordController(data.viewer);
        const node = window.Banora.recordNodeAt(
          controller.getState().record,
          data.viewer.selection,
        );
        controller.goTo(node.id);
        const viewerHost = document.createElement('div'),
          puzzleHost = document.createElement('div');
        host.append(viewerHost, puzzleHost);
        const viewer = window.Banora.mountViewer(viewerHost, { controller, editable: false });
        const puzzle = window.Banora.mountPuzzle(puzzleHost, {
          definition: data.puzzles[1].definition,
        });
        puzzle.session.play({ x: 3, y: 3 });
        const ok =
          viewerHost.querySelector('textarea')?.readOnly === true &&
          viewerHost.querySelectorAll('[data-stone]').length === 2 &&
          puzzle.session.getState().status === 'incorrect' &&
          puzzle.session.getState().feedback === 'Worse';
        viewer.dispose();
        puzzle.dispose();
        controller.dispose();
        return ok;
      } finally {
        host.remove();
      }
    }, embed);
    await embedPage.close();
    verify(mounted, 'Existing read-only Viewer or Puzzle View rejected exported data');
    await upload(
      'study-file',
      'broken.json',
      JSON.stringify({
        ...projectData,
        positions: [{ target: { gameIndex: 0, path: [45] } }],
      }),
    );
    await status('study-status', 'Project validation failed');
    verify(
      (await loc('comment').inputValue()) === 'Unexported annotation',
      'Invalid import touched the source',
    );

    await page.evaluate(() => {
      const add = Worker.prototype.addEventListener;
      Worker.prototype.addEventListener = function (type, listener, options) {
        if (type !== 'message') return add.call(this, type, listener, options);
        Worker.prototype.addEventListener = add;
        return add.call(
          this,
          type,
          (event) => {
            window.releaseStudyPublication = () => {
              delete window.releaseStudyPublication;
              listener.call(this, event);
            };
          },
          options,
        );
      };
    });
    await loc('study-publish').click();
    await page.waitForFunction(() => typeof window.releaseStudyPublication === 'function');
    await loc('new').click();
    await page.evaluate(() => window.releaseStudyPublication());
    await upload('file', 'other.sgf', '(;SZ[9]GN[Destination tab])');
    await status('game-name', 'Destination tab');
    verify(
      (await loc('study-downloads').locator('button').count()) === 0,
      'Publishing from another tab exposed its materials on this tab',
    );
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function () {
        if (this.name !== 'delayed.json') return read.call(this);
        return new Promise((done) => {
          window.releaseStudyRead = async () => {
            const bytes = await read.call(this);
            delete window.releaseStudyRead;
            done(bytes);
            return true;
          };
        });
      };
    });
    const hold = async () => {
      await upload('study-file', 'delayed.json', project);
      await page.waitForFunction(() => typeof window.releaseStudyRead === 'function');
    };
    const release = () => page.evaluate(() => window.releaseStudyRead());
    await page.evaluate(() => {
      const post = Worker.prototype.postMessage;
      const add = Worker.prototype.addEventListener;
      const checkpoints = new WeakSet();
      Worker.prototype.postMessage = function (message, ...transfer) {
        if (message.kind === 'checkpoint') checkpoints.add(this);
        return post.call(this, message, ...transfer);
      };
      Worker.prototype.addEventListener = function (type, listener, options) {
        if (type !== 'message') return add.call(this, type, listener, options);
        return add.call(
          this,
          type,
          (result) => {
            if (!checkpoints.has(this)) {
              listener.call(this, result);
              return;
            }
            Worker.prototype.postMessage = post;
            Worker.prototype.addEventListener = add;
            window.releaseStudyCheckpoint = () => {
              delete window.releaseStudyCheckpoint;
              listener.call(this, result);
            };
          },
          options,
        );
      };
    });
    await upload('study-file', 'late-checkpoint.json', project);
    await page.waitForFunction(() => typeof window.releaseStudyCheckpoint === 'function');
    await loc('board-tab-1').click();
    await page.evaluate(() => window.releaseStudyCheckpoint());
    verify(
      (await loc('study-name').inputValue()) === 'Class project' &&
        (await loc('comment').inputValue()) === 'Unexported annotation',
      'Switching tabs adopted a checkpoint prepared for another tab',
    );
    await loc('board-tab-2').click();
    await hold();
    await page.locator('[data-close-board="2"]').click();
    await release();
    await loc('board-tab-2').waitFor({ state: 'detached' });
    verify(
      (await loc('study-positions').locator('li').count()) === 2,
      'Closing the source tab leaked study state',
    );

    await loc('new').click();
    const requestsBefore = engineRequests;
    await upload('study-file', 'saved.banora-study.json', project);
    await status('study-status', 'Study project opened');
    verify(
      (await loc('game-name').textContent()) === 'Class source' &&
        (await loc('comment').inputValue()) === 'Unexported annotation' &&
        (await loc('dirty').textContent()) === 'Unsaved changes',
      'Reopening did not restore the selected dirty checkpoint',
    );
    await loc('study-review').click();
    await status('review-status', 'Saved review opened');
    await loc('review-position').selectOption('2');
    await page.locator('#review-detail [data-analysis-candidates] tbody tr').first().waitFor();
    verify(
      engineRequests === requestsBefore && requestsBefore > 0,
      'Opening an attached review reran the engine',
    );
    const reopened = await download(loc('study-save'));
    verify(
      JSON.stringify(JSON.parse(reopened.toString('utf8'))) === JSON.stringify(projectData),
      'Reopened project changed reference order, source, puzzles or archive',
    );
    await loc('study-publish').click();
    await status('study-status', 'Materials are ready');
    const reopenedMaterials = await download(
      loc('study-downloads').getByRole('button', { name: /Download all/ }),
    );
    verify(reopenedMaterials.equals(materials), 'Publishing a validated study changed its bundle');
    await loc('game-info-open').click();
    await loc('game-info-komi').fill('7.5');
    await loc('game-info-save').click();
    await loc('study-publish').click();
    await status('study-status', 'Project validation failed');
    verify(
      (await loc('study-downloads').locator('button').count()) === 0,
      'Publishing reused analysis validation after the komi changed',
    );
    verify(!errors.length, errors.join(', '));
    return 'banora-study-project-complete';
  } catch (error) {
    const state = await page.evaluate(() => ({
      study: document.querySelector('#study-status')?.textContent,
      review: document.querySelector('#review-status')?.textContent,
      author: document.querySelector('#puzzle-author-status')?.textContent,
      record: document.querySelector('#game-name')?.textContent,
    }));
    throw Error(`${error.message} · ${JSON.stringify({ ...state, errors })}`, { cause: error });
  } finally {
    await context.close();
  }
};
