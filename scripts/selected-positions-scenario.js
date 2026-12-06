// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (rootPage, studioControl) => {
  const context = await rootPage.context().browser().newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const check = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const download = async (selector, name) => {
    const saved = page.waitForEvent('download');
    await page.locator(selector).click();
    await (await saved).saveAs(`output/playwright/${name}`);
  };
  const queries = async () =>
    (await page.locator('#batch-analysis-outgoing').inputValue())
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(JSON.parse)
      .filter((event) => !event.action);
  const reply = async (query, score) => {
    await page.locator('#batch-analysis-incoming').fill(
      JSON.stringify({
        id: query.id,
        turnNumber: query.analyzeTurns[0],
        isDuringSearch: false,
        rootInfo: { currentPlayer: 'B', visits: 12, winrate: 0.6, scoreLead: score },
        moveInfos: [],
      }),
    );
    await page.locator('#batch-analysis-receive').click();
  };
  try {
    await page.goto(`${new URL(rootPage.url()).origin}/studio/`);
    await page.locator('#board svg').waitFor();
    await page.locator('#new').click();
    await page.locator('#file').setInputFiles({
      name: 'lesson.sgf',
      mimeType: 'application/x-go-sgf',
      buffer: Buffer.from(
        '(;SZ[9]KM[6.5]GN[Lesson]XX[keep];B[aa]C[pick](;W[bb]C[pick])(;W[cc]C[pick]))(;SZ[9]KM[-0.5];B[dd]C[pick])',
      ),
    });
    await page.waitForFunction(() => document.querySelector('#game-name').textContent === 'Lesson');
    await studioControl(page, '#search-open', 'search', () => page.locator('#search-open').click());
    const selections = page.locator('.search-result input');
    await page.locator('#search-query').fill('pick');
    await page.locator('#search-form button[type=submit]').click();
    await selections.nth(3).check();
    await selections.nth(1).check();
    await selections.nth(2).check();
    await page.locator('#diagram-book-panel summary').click();
    await page.locator('#diagram-book-size').selectOption('2');
    await page.locator('#diagram-book-title').fill('Lesson & exercises');
    await page.locator('#diagram-book-captions input').first().fill('An <authored> caption');
    await page.locator('#diagram-book-puzzle').setInputFiles({
      name: 'authored.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        '{"schemaVersion":"banora.puzzle/v1","id":"class-puzzle","title":"Class","prompt":"Play","sgf":"(;SZ[5])","tree":{"id":"root","children":[{"id":"answer","move":{"x":2,"y":2},"result":"correct"}]}}\n',
      ),
    });
    await page.locator('#diagram-book-build').click();
    await download('#diagram-book-output button:nth-child(1)', 'selected-book.json');
    await download('#diagram-book-output button:nth-child(2)', 'selected-book-page-01.svg');
    await download('#diagram-book-output button:nth-child(3)', 'selected-book-page-02.svg');
    await download('#diagram-book-output button:nth-child(4)', 'selected-book-puzzle.json');
    await page.locator('#diagram-book-panel summary').click();
    await page.locator('#batch-analysis-panel summary').click();
    await page.locator('#batch-analysis-start').click();
    const [first, second] = await queries();
    check(
      (await queries()).length === 2 && first.komi === -0.5 && second.komi === 6.5,
      'Batch lost selection order, per-game komi, or concurrency cap',
    );
    await reply(second, 4.5);
    await page.waitForFunction(
      () => document.querySelectorAll('#batch-analysis-results tr[data-status=ready]').length === 1,
    );
    check((await queries()).length === 3, 'Batch failed to advance when one provider slot settled');
    check(
      (await page.locator('#batch-analysis-results tbody tr').nth(1).textContent()).includes('4.5'),
      'Out-of-order response annotated the wrong row',
    );
    await page.locator('#search-close').click();
    await page.locator('#board-tab-1').click();
    check(
      (await page.locator('#board-tab-1').getAttribute('aria-selected')) === 'true',
      'Studio did not switch to the other tab',
    );
    check(
      await page.locator('#batch-analysis-results').isHidden(),
      'Tab change retained old results',
    );
    check(
      !(await page.locator('#batch-analysis-outgoing').inputValue()),
      'Tab change retained outgoing source data',
    );
    check(
      (await page.locator('#diagram-book-output button').count()) === 0,
      'Tab change retained old downloads',
    );
    check(
      await page.locator('#batch-analysis-receive').isDisabled(),
      'Tab change retained an accepting provider',
    );
    await page.locator('#board-tab-2').click();
    await studioControl(page, '#search-open', 'search', () => page.locator('#search-open').click());
    await page.locator('#search-form button[type=submit]').click();
    await selections.nth(1).check();
    if ((await page.locator('#batch-analysis-panel').getAttribute('open')) === null) {
      await page.locator('#batch-analysis-panel summary').click();
    }
    await page.locator('#batch-analysis-start').click();
    check((await queries())[0].id !== first.id, 'Reopening analysis reused a wire request ID');
    await reply(first, 99);
    check(
      (await page
        .locator('#batch-analysis-results tbody tr')
        .first()
        .getAttribute('data-status')) === 'running',
      'A prior tab batch response was applied to the new batch',
    );
    check(!errors.length, errors.join('; '));
    return 'banora-selected-positions-complete';
  } finally {
    await context.close();
  }
};
