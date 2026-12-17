// oxlint-disable-next-line eslint/no-unused-expressions -- Playwright CLI evaluates this callback expression.
async (page) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('../course-player/', page.url()).href);
  for (const id of ['vanilla', 'react', 'vue', 'svelte']) {
    const section = page.locator('#' + id);
    await section.locator('#lesson-score').filter({ hasText: 'Solved 0' }).waitFor();
    await section.locator('#lesson-start').click();
    await section.locator('[data-puzzle-pass]').click();
    await section.locator('output').filter({ hasText: 'pass · correct' }).waitFor();
    await section.locator('#lesson-session').filter({ hasText: 'Session complete' }).waitFor();
    await section.locator('#lesson-mastery').filter({ hasText: 'Independent streak 1' }).waitFor();
    // Queue two independent answers in one turn, before the first write settles.
    await section.locator('#lesson').evaluate((root) => {
      for (let i = 0; i < 2; i++) {
        root.querySelector('[data-puzzle-restart]').click();
        root.querySelector('[data-puzzle-pass]').click();
      }
    });
    await section.locator('#lesson-score').filter({ hasText: 'Solved 3' }).waitFor();
    await section.locator('#lesson-mastery').filter({ hasText: 'Independent streak 3' }).waitFor();
    await section.getByRole('button', { name: 'Unmount' }).click();
    await section.locator('#lesson').waitFor({ state: 'detached' });
  }
  if (errors.length || (await page.title()) !== 'Banora embedded lessons')
    throw Error('Embedded player lifecycle: ' + errors.join(','));
  return 'banora-course-embed-complete';
};
