// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page, _studioControl, releaseFeature) => {
  const reviewEnabled = Boolean(releaseFeature);
  const direct = releaseFeature === 'workspace-nav';
  const courseEnabled = direct || releaseFeature === 'course';
  const studyEnabled = releaseFeature === 'study' || courseEnabled;
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/studio/`);
  await page.locator('#language').selectOption('en');
  const panel = page.locator('#board-menu-panel');
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const trigger = page.locator('#board-menu');
  const verify = (condition, message) => {
    if (!condition) throw Error(message);
  };
  const open = async (section) => {
    await trigger.click();
    await page.locator(`[data-board-menu-section="${section}"]`).click();
  };
  const close = async () => {
    await panel.locator('[data-close]').click();
    verify((await trigger.getAttribute('aria-expanded')) === 'false', 'Menu remained expanded');
    verify(
      (await panel.locator('.board-menu-content > *').count()) === 0,
      'Borrowed controls not restored',
    );
  };
  const dialogs = {
    ...(courseEnabled && { course: ['#course-dialog', '#course-close'] }),
    'puzzle-author': ['#puzzle-author-dialog', '#puzzle-author-close'],
    drafts: ['#drafts-dialog', '#draft-close'],
    search: ['#search-dialog', '#search-close'],
    support: ['#support-dialog', '#support-close'],
  };
  await trigger.click();
  verify(await panel.locator('#theme').isVisible(), 'Theme required an extra menu step');
  verify(await panel.locator('#animation').isVisible(), 'Animation required an extra menu step');
  verify(await panel.locator('#touch-mode').isVisible(), 'Touch required an extra menu step');
  verify(
    JSON.stringify(
      await panel
        .locator('.board-menu-choices button')
        .evaluateAll((buttons) => buttons.map((button) => button.dataset.boardMenuSection)),
    ) ===
      JSON.stringify([
        'tools',
        'search',
        ...(reviewEnabled ? ['review'] : []),
        ...(studyEnabled ? ['study'] : []),
        ...(courseEnabled ? ['course'] : []),
        'puzzle-author',
        'comparison',
        'scoring',
        'share',
        'drafts',
      ]),
    'Action list omitted or duplicated a direct action',
  );
  verify(
    await panel
      .locator('.board-menu-choices button')
      .evaluateAll((buttons) =>
        buttons.every((button) => getComputedStyle(button, '::before').maskImage !== 'none'),
      ),
    'Missing menu action glyph',
  );
  const initialAnimation = await panel.locator('#animation').isChecked();
  await panel.locator('#animation').setChecked(!initialAnimation);
  verify(
    (await panel.locator('#animation-duration').isDisabled()) === initialAnimation,
    'Inline animation did not update duration',
  );
  await close();
  if (reviewEnabled) {
    await open('review');
    verify(await page.locator('#review-panel').isVisible(), 'Review action did not open its panel');
    verify(
      (await page.evaluate(() => document.activeElement?.id)) === 'review-title',
      'Review action did not move focus to the panel',
    );
    await page.locator('#review-close').click();
  }
  if (studyEnabled) {
    await open('study');
    verify(await page.locator('#study-panel').isVisible(), 'Study action did not open its panel');
    verify(
      (await page.evaluate(() => document.activeElement?.id)) === 'study-title',
      'Study action did not move focus to the panel',
    );
    await page.locator('#study-close').click();
  }
  await trigger.click();
  verify(
    (await panel.locator('#animation').isChecked()) === !initialAnimation,
    'Reopening reset inline preferences',
  );
  await panel.locator('#animation').setChecked(initialAnimation);
  await close();
  if (direct) {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const section of ['drafts', 'search', 'course']) {
      const launch = page.locator('#' + section + '-open');
      verify(await launch.isVisible(), 'Missing desktop action ' + section);
      await launch.press('Enter');
      await page.locator(dialogs[section][0]).waitFor();
      if (section === 'course')
        verify(await page.locator('#course-apply-delta').isVisible(), 'Course update hidden');
      await page.locator(dialogs[section][1]).click();
      await page.waitForFunction((id) => document.activeElement?.id === id, section + '-open');
    }
    await page.locator('.studio-modes #review-open').click();
    for (const id of ['review-budget', 'review-list', 'review-forecast', 'review-estimate'])
      verify(await page.locator('#' + id).isVisible(), 'Review condition hidden ' + id);
    await page.locator('#review-training').press('Enter');
    verify(
      await page.locator('#training-daily').isVisible(),
      'Training shortcut did not open the practice controls',
    );
    verify(
      await page
        .locator('#personal-training > summary')
        .evaluate((el) => el === document.activeElement),
      'Training shortcut lost keyboard focus',
    );
    await page.locator('#review-close').click();
  }
  for (const locale of ['en', 'ko', 'zh', 'ja', 'hi', 'es', 'fr', 'ru', 'id', 'vi', 'th', 'ms']) {
    await page.locator('#language').selectOption(locale);
    await page.locator('html[lang="' + locale + '"]').waitFor({ state: 'attached' });
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await trigger.click();
      verify(await panel.locator('#animation').isVisible(), `Missing inline settings in ${locale}`);
      verify(
        (await panel.locator('.board-menu-textures > [data-ui-text]').textContent()).trim().length >
          0,
        'Missing stone image label',
      );
      verify(
        await panel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
        `Menu overflow in ${locale} at ${width}px`,
      );
      if (width === 1440) {
        verify(
          await panel.evaluate((element) => {
            const actions = element.querySelector('.board-menu-actions').getBoundingClientRect();
            const settings = element.querySelector('.board-menu-settings').getBoundingClientRect();
            return Math.abs(actions.top - settings.top) < 1 && settings.left >= actions.right;
          }),
          'Desktop menu did not retain aligned columns',
        );
      }
      await close();
    }
  }
  await page.locator('#language').selectOption('en');
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const section of [
      'tools',
      'textures',
      'comparison',
      'share',
      'drafts',
      'search',
      'puzzle-author',
      'support',
      'preferences',
      'scoring',
    ]) {
      await open(section);
      const dialog = dialogs[section];
      const surface = dialog ? page.locator(dialog[0]) : panel;
      if (dialog) {
        await surface.waitFor({ state: 'visible' });
        verify(
          !(await panel.evaluate((element) => element.matches(':popover-open'))),
          'Modal retained the intermediate menu',
        );
      }
      const fits = await surface.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return (
          rect.left >= 11 &&
          rect.right <= innerWidth - 11 &&
          rect.top >= 11 &&
          rect.bottom <= innerHeight - 11 &&
          element.scrollWidth <= element.clientWidth + 1
        );
      });
      verify(fits, `${section} menu overflow at ${width}px`);
      if (section === 'tools' || section === 'preferences') {
        verify(
          (await panel.locator('.board-menu-section').count()) === (section === 'tools' ? 3 : 5),
          `${section} lost its grouped controls`,
        );
        if (section === 'preferences') {
          verify(
            !(await panel.locator('[data-texture-file="black"]').isVisible()),
            'Detailed texture uploads cluttered settings by default',
          );
          await panel.locator('details.board-menu-section summary').click();
          verify(
            await panel.locator('[data-texture-file="black"]').isVisible(),
            'Expanded stone image controls were not reachable',
          );
        }
      }
      if (dialog) {
        if (width === 320) await page.keyboard.press('Escape');
        else await page.locator(dialog[1]).click();
        await surface.waitFor({ state: 'hidden' });
        await page.waitForFunction(
          () => document.activeElement === document.getElementById('board-menu'),
        );
        continue;
      }
      if (section === 'comparison')
        verify(
          await panel.locator('#comparison-board').isVisible(),
          'Comparison required a second click',
        );
      if (section === 'scoring')
        verify(
          await panel.locator('#score-profile').isVisible(),
          'Scoring required a second click',
        );
      await close();
    }
  }
  await page.locator('#app-menu').click();
  await page.locator('[data-board-menu-section="tools"]').click();
  verify(
    await panel.locator('#games').isVisible(),
    'Header menu did not expose collection selection',
  );
  verify(
    await page.locator('.workspace-tabs #new').isVisible(),
    'New board action is not visible beside the tabs',
  );
  await panel.locator('[data-close]').click();
  verify(
    await page.locator('#app-menu').evaluate((element) => element === document.activeElement),
    'Header menu did not restore its own focus',
  );
  for (const locale of ['en', 'ko', 'zh', 'ja']) {
    await page.locator('#language').selectOption(locale);
    for (const [section, [dialog, closer]] of Object.entries(dialogs)) {
      await page.locator('#app-menu').click();
      await page.locator(`[data-board-menu-section="${section}"]`).click();
      await page.locator(dialog).waitFor({ state: 'visible' });
      verify(
        (await page.locator('#app-menu').getAttribute('aria-expanded')) === 'false',
        'Header stayed expanded under a modal',
      );
      await page.locator(closer).click();
      await page.waitForFunction(
        () => document.activeElement === document.getElementById('app-menu'),
      );
    }
  }
  await page.locator('#language').selectOption('en');
  await open('drafts');
  await page.locator('#drafts-dialog').waitFor({ state: 'visible' });
  await page.locator('#draft-close').click();
  if (await panel.evaluate((element) => element.matches(':popover-open'))) await close();
  verify(
    (await page.locator('.file-toolbar #drafts-open').count()) === 1,
    'Recovery controls were not restored after opening a modal from the menu',
  );
  await open('tools');
  await panel.locator('#tool').selectOption('play');
  await page.keyboard.press('Escape');
  verify((await trigger.getAttribute('aria-expanded')) === 'false', 'Escape did not close menu');
  verify(
    await trigger.evaluate((element) => element === document.activeElement),
    'Menu lost keyboard focus',
  );
  const dirty = await page.locator('#dirty').textContent();
  const move = await page.locator('#move').textContent();
  await page.locator('#board svg[role="application"]').focus();
  await page.keyboard.press('Enter');
  verify(
    (await page.locator('#dirty').textContent()) !== dirty,
    'Board edit did not reach shared history',
  );
  await open('tools');
  await panel.locator('#undo').click();
  verify(
    (await page.locator('#dirty').textContent()) === dirty &&
      (await page.locator('#move').textContent()) === move,
    'Menu Undo failed to restore shared history',
  );
  await page.keyboard.press('Escape');
  verify(
    (await trigger.getAttribute('aria-expanded')) === 'false' &&
      (await trigger.evaluate((element) => element === document.activeElement)),
    'Escape after the final Undo lost menu focus',
  );
  await open('tools');
  await panel.locator('[data-back]').click();
  await panel.locator('[data-board-menu-section="scoring"]').click();
  await panel.locator('#score-komi').fill('7.5');
  await panel.locator('#score-komi').dispatchEvent('change');
  await close();
  await open('scoring');
  verify((await panel.locator('#score-komi').inputValue()) === '7.5', 'Menu reset scoring session');
  await close();
  const chromium = page.context().browser().browserType().name() === 'chromium';
  const context = await page
    .context()
    .browser()
    .newContext({
      locale: 'en-US',
      viewport: { width: 390, height: 844 },
      isMobile: chromium,
      hasTouch: true,
    });
  try {
    const mobile = await context.newPage();
    await mobile.goto(`${origin}/studio/`);
    await mobile.locator('#board-menu').click();
    // Firefox has no CDP page scale. Exercise touch at the same effective viewport.
    const cdp = chromium ? await context.newCDPSession(mobile) : undefined;
    if (cdp) await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    else await mobile.setViewportSize({ width: 195, height: 422 });
    await mobile.waitForFunction((zoom) => {
      const viewport = visualViewport;
      const panel = document.querySelector('#board-menu-panel');
      const rect = panel.getBoundingClientRect();
      return (
        (zoom ? viewport.scale === 2 : viewport.width === 195 && viewport.height === 422) &&
        rect.left >= viewport.offsetLeft + 11 &&
        rect.right <= viewport.offsetLeft + viewport.width - 11 &&
        rect.top >= viewport.offsetTop + 11 &&
        rect.bottom <= viewport.offsetTop + viewport.height - 11 &&
        panel.scrollWidth <= panel.clientWidth + 1
      );
    }, chromium);
    await mobile.locator('#board-menu-panel [data-close]').tap();
    verify(
      (await mobile.locator('#board-menu').getAttribute('aria-expanded')) === 'false',
      'Zoomed menu close button was not reachable',
    );
    if (cdp) await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    else await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.waitForFunction(() => visualViewport.scale === 1);
    await mobile.locator('#board-menu').click();
    await mobile.locator('#board-menu-panel [data-close]').click();
    verify(
      (await mobile.locator('#board-menu').getAttribute('aria-expanded')) === 'false',
      'Zoomed menu did not remain operable',
    );
  } finally {
    await context.close();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  verify(errors.length === 0, errors.join('; '));
  return 'banora-menu-complete';
};
