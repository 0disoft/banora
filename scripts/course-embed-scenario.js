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
  // Exercise the built player with a host store that fails before and after returning.
  await page.evaluate(async () => {
    const { RecordController } = await import('/sdk/controller.js');
    const { createStudyProject, serializeStudyProject } = await import('/sdk/study-project.js');
    const { CourseLessonCompiler } = await import('/sdk/course.js');
    const { mountCoursePlayer, CourseProgressStore } = await import('/sdk/course-player.js');
    const record = new RecordController({ size: 5 });
    const puzzle = JSON.stringify({
      schemaVersion: 'banora.puzzle/v1',
      id: 'pass',
      title: 'Pass',
      prompt: 'Pass.',
      sgf: '(;SZ[5])',
      tree: { id: 'root', children: [{ id: 'done', move: null, result: 'correct' }] },
    });
    const project = await createStudyProject(record, {
      title: 'Pass',
      positions: [],
      puzzles: [puzzle],
    });
    record.dispose();
    const compiler = new CourseLessonCompiler();
    const chapter = await compiler.createChapter(new Blob([serializeStudyProject(project)]), {
      id: 'one',
      positions: [],
      puzzles: ['pass'],
    });
    const course = await compiler.prepare({ title: 'Recovery', chapters: [chapter] });
    const host = document.createElement('section');
    host.id = 'recovery';
    document.body.append(host);
    let attempts = 0,
      commits = 0;
    host.dataset.commits = '0';
    class HostStore extends CourseProgressStore {
      record(...args) {
        attempts++;
        if (attempts === 1) throw new RangeError('Full');
        if (attempts === 2) return Promise.reject(Error('Write failed'));
        return super.record(...args);
      }
    }
    const player = mountCoursePlayer(host, {
      course,
      reviewPolicy: 'adaptive',
      progressStore: (scope, pub) => new HostStore(scope, true, pub),
      onProgress() {
        host.dataset.commits = String(++commits);
      },
    });
    await player.ready;
    host.addEventListener('unmount', () => player.dispose(), { once: true });
  });
  const host = page.locator('#recovery');
  const start = host.locator('#lesson-start');
  const notice = host.locator('#lesson-transfer');
  const answer = () => host.locator('[data-puzzle-pass]').click();
  const retry = () => host.locator('[data-puzzle-restart]').click();
  const expectFailedWrite = async (message) => {
    await notice.filter({ hasText: message }).waitFor();
    if (
      (await host.getAttribute('data-commits')) !== '0' ||
      !(await host.locator('#lesson-score').textContent()).startsWith('Solved 0 ·') ||
      !(await host.locator('#lesson-mastery').textContent()).startsWith('Independent streak 0 ·')
    )
      throw Error('A failed write credited the learner');
  };
  await answer();
  await expectFailedWrite('progress storage limit');
  if (await start.isDisabled()) throw Error('Synchronous store failure locked review');
  await start.click();
  await answer();
  await expectFailedWrite('Could not save this attempt.');
  await host.locator('#lesson-session').filter({ hasText: 'Remaining 1' }).waitFor();
  await retry();
  await answer();
  await host.locator('#lesson-session').filter({ hasText: 'Session complete' }).waitFor();
  if (
    (await host.getAttribute('data-commits')) !== '1' ||
    (await start.isDisabled()) ||
    (await notice.textContent()) ||
    !(await host.locator('#lesson-score').textContent()).startsWith('Solved 1 ·') ||
    !(await host.locator('#lesson-mastery').textContent()).startsWith('Independent streak 1 ·')
  )
    throw Error('Recovery must commit exactly one attempt and unlock review');
  await host.dispatchEvent('unmount');
  if (errors.length || (await page.title()) !== 'Banora embedded lessons')
    throw Error('Embedded player lifecycle: ' + errors.join(','));
  return 'banora-course-embed-complete';
};
