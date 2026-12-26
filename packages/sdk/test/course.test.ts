import { expect, spyOn, test } from 'bun:test';
import { RecordController } from '../src/controller.js';
import {
  applyCourseDelta,
  checkCourse,
  clearCourseMaterialCache,
  compareCourseRevisions,
  COURSE_LIMITS,
  CourseLessonCompiler,
  coursePublicationRecord,
  courseProgressFile,
  createCourseResultsSession,
  createAssignmentResultsSession,
  createCoursePackage,
  createCourseDelta,
  createCourseChapter,
  getCourseChapterDetails,
  getCourseIssue,
  matchingCoursePuzzles,
  mergeCourseHistory,
  migrateCourseBundle,
  openCourseBundle,
  openLegacyCourseBundle,
  exportLegacyCourseBundle,
  prepareCourseLesson,
  renderCourseLessonHtml,
  readCourseHistory,
  reportAssignmentProgress,
  reportCourseProgress,
  summarizeCourseClass,
  serializeCourseBundle,
  serializeCourseHistory,
  serializeCourseProgress,
} from '../src/course.js';
import type { CourseBundle } from '../src/course.js';
import { readCoursePackageParts, writeCoursePackageFile } from '../src/course-package.js';
import { createStudyProject, serializeStudyProject } from '../src/study-project.js';

const escaped = '</script><img id="untrusted">';
const rulesSgf =
  '(;SZ[5]GN[Private teacher title]XX[private root];B[aa]C[' +
  escaped +
  '];W[bb]C[Unselected note])';
const puzzle = (id: string) =>
  JSON.stringify({
    schemaVersion: 'banora.puzzle/v1',
    id,
    title: id,
    prompt: 'Find the authored answer.',
    sgf: '(;SZ[5])',
    tree: { id: 'root', children: [{ id: 'answer', move: null, result: 'correct' }] },
  });

async function study(title: string) {
  const controller = new RecordController({ sgf: rulesSgf });
  try {
    return (
      '\uFEFF' +
      serializeStudyProject(
        await createStudyProject(controller, {
          title,
          positions: [
            { target: { gameIndex: 0, path: [0] }, caption: escaped },
            { target: { gameIndex: 0, path: [0, 0] }, caption: 'Unselected caption' },
          ],
          puzzles: [puzzle('shared'), puzzle('hidden')],
        }),
      )
    );
  } finally {
    controller.dispose();
  }
}

test('revision impact reports shared sources, author-confirmed diagrams, grading and exact published assignments', async () => {
  const compiler = new CourseLessonCompiler();
  const raw = await study('Base');
  const courseId = crypto.randomUUID();
  const assignmentId = crypto.randomUUID();
  const one = await compiler.createChapter(new Blob([raw]), {
    id: 'one',
    positions: [0, 1],
    puzzles: ['shared'],
  });
  const two = { ...one, id: 'two' };
  const original = { title: 'Edition', courseId, assignmentId, chapters: [one, two] };
  const baseline = await compiler.savePackage(original);
  const first = coursePublicationRecord(await compiler.prepare(original))!;
  const otherCourse = coursePublicationRecord(
    await compiler.prepare({ ...original, courseId: crypto.randomUUID() }),
  )!;
  expect(mergeCourseHistory([first], [first])).toEqual([first]);
  const history = readCourseHistory(serializeCourseHistory([first, otherCourse]));
  const update = JSON.parse(raw.slice(1));
  update.checkpoint.sgf = update.checkpoint.sgf.replace('Unselected note', 'Revised note');
  update.positions[0].caption = 'Revised caption';
  update.puzzles = update.puzzles.map((text: string) => {
    const puzzle = JSON.parse(text);
    puzzle.tree.children[0].move = { x: 0, y: 0 };
    return JSON.stringify(puzzle);
  });
  const revised = await compiler.createChapter(new Blob([JSON.stringify(update)]), {
    id: 'one',
    positions: [0],
    puzzles: ['shared'],
  });
  const mapped = { ...revised, positionIds: [one.positionIds![0]!, revised.positionIds![1]!] };
  const after = { ...original, chapters: [two, mapped] };
  const impact = await compiler.compareImpact(baseline, after, history);
  expect(impact.sources).toEqual([
    { sha256: one.sourceSha256, previousChapters: ['one', 'two'], remainingChapters: ['two'] },
  ]);
  expect(impact.chapters).toMatchObject([
    { id: 'two', changes: ['order'], items: [] },
    {
      id: 'one',
      changes: ['order', 'source', 'selection'],
      items: [{ changes: ['caption'] }, { changes: ['reselect'] }, { changes: ['grading'] }],
    },
  ]);
  expect(impact.publications).toEqual(
    history.map(({ publication, title }) => ({ publication, title, chapters: ['one', 'two'] })),
  );
  const sameSgf = JSON.parse(raw.slice(1));
  sameSgf.positions[0].caption = 'Only a caption';
  const caption = await compiler.createChapter(new Blob([JSON.stringify(sameSgf)]), {
    id: 'one',
    positions: [0, 1],
    puzzles: ['shared'],
  });
  expect(
    (await compiler.compareImpact(baseline, { ...original, chapters: [caption, two] })).chapters[0]!
      .items[0],
  ).toMatchObject({ label: 'Only a caption', changes: ['caption'] });
  await expect(
    compiler.compareImpact(baseline, { ...after, courseId: crypto.randomUUID() }),
  ).rejects.toThrow('different courses');
});

test('verified material is reused across distinct package Blobs and cold output stays identical', async () => {
  clearCourseMaterialCache();
  const setup = new CourseLessonCompiler({ reuseMaterials: false });
  const raw = await study('Reusable');
  const chapter = await setup.createChapter(new Blob([raw]), {
    id: 'chapter',
    positions: [0],
    puzzles: ['shared'],
  });
  const file = await setup.savePackage({
    title: 'Course',
    courseId: crypto.randomUUID(),
    chapters: [chapter],
  });
  const cold = new CourseLessonCompiler({ reuseMaterials: false });
  const warm = new CourseLessonCompiler();
  const inspections = spyOn(RecordController.prototype, 'inspectNode');
  try {
    await warm.prepare(await warm.open(file));
    inspections.mockClear();
    const second = new CourseLessonCompiler();
    const cached = await second.prepare(await second.open(new Blob([file])));
    expect(inspections).toHaveBeenCalledTimes(0);
    const rebuilt = await cold.prepare(await cold.open(new Blob([file])));
    expect(inspections.mock.calls.length).toBeGreaterThan(0);
    expect(coursePublicationRecord(cached)).toEqual(coursePublicationRecord(rebuilt));
    expect(await renderCourseLessonHtml(cached, 'void 0;')).toBe(
      await renderCourseLessonHtml(rebuilt, 'void 0;'),
    );
    await expect(second.open(new Blob([file.slice(0, file.size - 1), ' ']))).rejects.toThrow(
      'source has changed',
    );
  } finally {
    inspections.mockRestore();
    clearCourseMaterialCache();
  }
});

test('portable migration preserves exact bytes, shares sources and keeps position IDs across a reorder', async () => {
  const raw = await study('Shared study');
  const source = new Blob([raw]);
  const lineage = crypto.randomUUID();
  const initial = await createCourseChapter(raw, {
    id: 'one',
    positions: [1, 0],
    puzzles: ['shared'],
  });
  const legacy = serializeCourseBundle({
    schemaVersion: 'banora.course/v1',
    title: 'Class',
    lineage,
    chapters: [initial, { ...initial, id: 'two' }],
  });
  const file = await migrateCourseBundle(legacy);
  const { manifest, sources } = await openCourseBundle(file);
  expect(manifest.courseId).toBe(lineage);
  expect(manifest.sources).toHaveLength(1);
  const digest = initial.sourceSha256;
  expect(new Uint8Array(await sources.get(digest)!.arrayBuffer())).toEqual(
    new Uint8Array(await source.arrayBuffer()),
  );
  expect(manifest.chapters[0]!.positions).toEqual([...manifest.sources[0]!.positionIds].reverse());
  expect((await openLegacyCourseBundle(await exportLegacyCourseBundle(file))).chapters[0]).toEqual(
    initial,
  );
  const data = JSON.parse(raw.slice(1));
  data.positions.reverse();
  const compiler = new CourseLessonCompiler();
  const reordered = await compiler.createChapter(new Blob([JSON.stringify(data)]), {
    id: 'one',
    positions: [0, 1],
    puzzles: ['shared'],
  });
  const next = await openCourseBundle(
    await createCoursePackage({ title: 'Class', courseId: lineage, chapters: [reordered] }),
  );
  expect(next.manifest.chapters[0]!.positions).toEqual(manifest.chapters[0]!.positions);
  await expect(openCourseBundle(new Blob([file, 'extra']))).rejects.toThrow(
    'Invalid course package',
  );
  await expect(openCourseBundle(new Blob([file.slice(0, file.size - 1), 'X']))).rejects.toThrow();
});

test('portable chapters share a maximum-size source even when a downgrade cannot inline it', async () => {
  const raw = await study('Large study');
  const source = new Blob([raw, ' '.repeat(COURSE_LIMITS.sourceBytes - new Blob([raw]).size)]);
  const compiler = new CourseLessonCompiler();
  const first = await compiler.createChapter(source, { id: 'one', positions: [0], puzzles: [] });
  const file = await compiler.savePackage({
    title: 'Class',
    chapters: [first, { ...first, id: 'two' }, { ...first, id: 'three' }],
  });
  expect(file.size - source.size).toBeLessThan(2048);
  const checked = await checkCourse(file);
  expect(checked.ok).toBe(true);
  if (checked.ok) expect(checked.chapters).toHaveLength(3);
  await expect(exportLegacyCourseBundle(file)).rejects.toThrow('size limit');
}, 20_000);

test('course delta reuses exact maximum-source bytes and verifies the base and result', async () => {
  const raw = await study('Large study');
  const source = new Blob([raw, ' '.repeat(COURSE_LIMITS.sourceBytes - new Blob([raw]).size)]);
  const compiler = new CourseLessonCompiler();
  const chapter = await compiler.createChapter(source, { id: 'unit', positions: [0], puzzles: [] });
  const draft = { title: 'First', courseId: crypto.randomUUID(), chapters: [chapter] };
  const base = await compiler.savePackage(draft);
  const revised = await compiler.savePackage({ ...draft, title: 'Second' });
  const { bundle, manifestBytes } = await readCoursePackageParts(revised);
  const pretty = new TextEncoder().encode(
    JSON.stringify(JSON.parse(new TextDecoder().decode(manifestBytes)), null, 2),
  );
  const target = writeCoursePackageFile(bundle, pretty);
  const update = await createCourseDelta(base, target);
  expect(update.size).toBeLessThan(2048);
  const applied = await applyCourseDelta(base, update);
  expect(await applied.arrayBuffer()).toEqual(await target.arrayBuffer());
  expect((await checkCourse(applied)).ok).toBe(true);
  await expect(applyCourseDelta(revised, update)).rejects.toMatchObject({ code: 'wrong-base' });
  await expect(applyCourseDelta(base, new Blob([update, 'extra']))).rejects.toMatchObject({
    code: 'invalid-delta',
  });
  const brokenBase = new Blob([base.slice(0, -1), '!']);
  await expect(applyCourseDelta(brokenBase, update)).rejects.toThrow('source has changed');
  const changed = await compiler.createChapter(new Blob([await study('Changed source')]), {
    id: 'unit',
    positions: [0],
    puzzles: [],
  });
  const full = await compiler.savePackage({ ...draft, chapters: [changed] });
  const replacement = await createCourseDelta(base, full);
  expect(await (await applyCourseDelta(base, replacement)).arrayBuffer()).toEqual(
    await full.arrayBuffer(),
  );
  await expect(applyCourseDelta(brokenBase, replacement)).rejects.toThrow('source has changed');
  await expect(applyCourseDelta(base, new Blob([replacement.slice(0, -1), '!']))).rejects.toThrow(
    'source has changed',
  );
  await expect(applyCourseDelta(base, replacement.slice(0, -1))).rejects.toMatchObject({
    code: 'invalid-delta',
  });
  const unrelated = await compiler.savePackage({ ...draft, courseId: crypto.randomUUID() });
  await expect(createCourseDelta(base, unrelated)).rejects.toMatchObject({
    code: 'different-course',
  });
}, 30_000);

test('assignment results isolate editions, sibling assignments, practice and historical progress', async () => {
  const compiler = new CourseLessonCompiler();
  const courseId = crypto.randomUUID();
  const assignmentId = crypto.randomUUID();
  const chapter = await compiler.createChapter(new Blob([await study('Study')]), {
    id: 'unit',
    positions: [],
    puzzles: ['shared'],
  });
  const draft = { title: 'Class', courseId, lineage: courseId, assignmentId, chapters: [chapter] };
  const prepared = await compiler.prepare(draft);
  const html = await renderCourseLessonHtml(prepared, 'void 0;');
  const learning = JSON.parse(html.match(/id="lesson-learning">([^<]*)</)![1]!);
  const publication = prepared.publication!;
  expect(learning.publication).toEqual(publication);
  const key = { chapter: 'unit', puzzle: 'shared', fingerprint: learning.fingerprints[0][0] };
  const progress = (correct: number) => [
    { ...key, replicas: [{ id: 'f'.repeat(32), correct, incorrect: 0, hints: 0 }] },
  ];
  const current = serializeCourseProgress(courseProgressFile(publication, progress(2)));
  const sibling = serializeCourseProgress(
    courseProgressFile({ ...publication, assignmentId: crypto.randomUUID() }, progress(18)),
  );
  const practice = serializeCourseProgress(
    courseProgressFile({ ...publication, assignmentId: null }, progress(20)),
  );
  const history = serializeCourseProgress(courseProgressFile(courseId, progress(3), true));
  const changed = await compiler.prepare({ ...draft, title: 'Revised' });
  const otherEdition = serializeCourseProgress(
    courseProgressFile(changed.publication!, progress(10)),
  );
  const result = await reportCourseProgress(prepared, [
    { id: 'Learner', submissions: [current, sibling, practice, history, current, otherEdition] },
  ]);
  expect(result.schemaVersion).toBe('banora.course-results/v2');
  expect(result.learners[0]).toMatchObject({
    submissions: [
      'accepted',
      'other-assignment',
      'other-assignment',
      'historical',
      'accepted',
      'other-edition',
    ],
    historical: { correct: 3 },
    results: [{ correct: 2 }],
  });
  const siblingId = JSON.parse(sibling).publication.assignmentId as string;
  const archived = await compiler.savePackage(draft);
  const gradedText = (await study('Changed grading')).replaceAll('(;SZ[5])', '(;SZ[7])');
  const revisedChapter = await compiler.createChapter(new Blob([gradedText]), {
    id: 'unit',
    positions: [],
    puzzles: ['shared'],
  });
  const regraded = await compiler.prepare({ ...draft, chapters: [revisedChapter] });
  const regradedLearning = JSON.parse(
    (await renderCourseLessonHtml(regraded, 'void 0;')).match(/id="lesson-learning">([^<]*)</)![1]!,
  );
  const newKey = { ...key, fingerprint: regradedLearning.fingerprints[0][0] };
  expect(newKey.fingerprint).not.toBe(key.fingerprint);
  const regradedProgress = serializeCourseProgress(
    courseProgressFile(regraded.publication!, [{ ...progress(4)[0]!, ...newKey }]),
  );
  const inputs = [
    { course: archived },
    { course: archived, assignmentId: siblingId },
    { course: changed },
    { course: regraded },
  ];
  const grouped = await reportAssignmentProgress(inputs, [
    {
      id: 'Learner',
      submissions: [current, current, sibling, practice, history, otherEdition, regradedProgress],
    },
    { id: 'Second learner', submissions: [sibling, '{invalid'] },
  ]);
  expect(grouped.schemaVersion).toBe('banora.assignment-results/v1');
  expect(
    grouped.comparisons[0]?.grading.map(({ entries }) =>
      entries.map(({ assignment }) => assignment),
    ),
  ).toEqual([[0, 1, 2], [3]]);
  expect(grouped.learners[0]?.submissions.map(({ status }) => status)).toEqual([
    'accepted',
    'accepted',
    'accepted',
    'other-publication',
    'historical',
    'accepted',
    'accepted',
  ]);
  expect(grouped.learners[0]?.results.map((cells) => cells[0]?.correct)).toEqual([2, 18, 10, 4]);
  expect(grouped.learners[1]?.results.map((cells) => cells[0]?.correct)).toEqual([
    undefined,
    18,
    undefined,
    undefined,
  ]);
  expect(grouped.learners[1]?.submissions[1]?.status).toBe('invalid');
  await expect(reportAssignmentProgress([inputs[0]!, inputs[0]!], [])).rejects.toThrow('Duplicate');
});

test('courses preserve native sources and publish ordered selected chapters without the teacher record', async () => {
  const first = await study('First');
  const second = await study('Second');
  const before = await createCourseChapter(first, {
    id: 'first',
    positions: [0],
    puzzles: ['shared'],
  });
  const after = await createCourseChapter(second, {
    id: 'second',
    positions: [],
    puzzles: ['shared'],
  });
  const bundle: CourseBundle = {
    schemaVersion: 'banora.course/v1',
    title: 'Offline class',
    chapters: [after, before],
  };
  const serialized = serializeCourseBundle(bundle);
  const opened = await openCourseBundle(serialized);
  expect(opened.chapters.map((chapter) => chapter.source)).toEqual([second, first]);
  expect(serializeCourseBundle(opened)).toBe(serialized);
  expect(getCourseChapterDetails(opened.chapters[1]!).positions[0]).toEqual({
    moveNumber: 1,
    caption: escaped,
  });
  const lesson = await prepareCourseLesson(serialized);
  const lineage = '4060a4cb-99ec-4f10-aafb-74e1b1b2f5cc';
  const identified = serializeCourseBundle({ ...bundle, lineage });
  expect(serializeCourseBundle(await openCourseBundle(identified))).toBe(identified);
  expect(await prepareCourseLesson(identified)).toEqual(lesson);
  expect(Object.keys(lesson)).toEqual(['schemaVersion', 'title', 'chapters', 'version']);
  expect(await renderCourseLessonHtml(identified, 'void 0;')).toContain(`"lineage":"${lineage}"`);
  expect(() => serializeCourseBundle({ ...bundle, lineage: 'invalid' })).toThrow('lineage');
  expect(lesson.chapters.map(({ id }) => id)).toEqual(['second', 'first']);
  expect(lesson.chapters[1]!.positions[0]).toMatchObject({
    moveNumber: 1,
    comment: escaped,
    caption: escaped,
  });
  expect(lesson.chapters[1]!.positions[0]!.sgf).toContain('AB[aa]');
  expect(lesson.chapters[1]!.puzzles.map(({ id }) => id)).toEqual(['shared']);
  for (const omitted of ['Private teacher title', 'private root', 'Unselected', '"hidden"'])
    expect(JSON.stringify(lesson)).not.toContain(omitted);
  expect((await prepareCourseLesson(serialized)).version).toBe(lesson.version);
  expect(
    (await prepareCourseLesson(serializeCourseBundle({ ...bundle, title: 'Updated course' })))
      .version,
  ).not.toBe(lesson.version);
  const html = await renderCourseLessonHtml(serialized, 'void 0;');
  const literal = '</script><img src=x>"&';
  const localized = await renderCourseLessonHtml(serialized, 'void 0;', 'fr', {
    messages: { 'Go lesson': literal, Chapter: 'Chapitre' },
  });
  expect(localized).toContain('<html lang="fr">');
  expect(localized).not.toContain('<img');
  expect(JSON.parse(localized.match(/id="lesson-messages">([^<]*)</)![1]!)).toEqual({
    'Go lesson': literal,
    Chapter: 'Chapitre',
  });
  await expect(
    renderCourseLessonHtml(serialized, 'void 0;', 'fr', { messages: { Chapter: '{unknown}' } }),
  ).rejects.toThrow('Invalid course message');
  expect(html).toContain("default-src 'none'");
  expect(html).toContain('sha256-');
  expect(html).not.toContain(escaped);
  expect(html).toContain('\\u003c/script>');
  await expect(renderCourseLessonHtml(serialized, '</script>')).rejects.toThrow('Unsafe inline');
});

test('edition previews and replacement suggestions share the published puzzle identity rules', async () => {
  const source = await study('Original');
  const changed = JSON.parse(source.slice(1));
  changed.puzzles = changed.puzzles.map((definition: string) => {
    const entry = JSON.parse(definition);
    entry.prompt = 'New instructions';
    if (entry.id === 'hidden') entry.tree.children[0].move = { x: 0, y: 0 };
    return JSON.stringify(entry);
  });
  const chapter = (text: string, id: string, puzzles: string[]) =>
    createCourseChapter(text, { id, positions: [], puzzles });
  const [previous, replacement, same, removed, added] = await Promise.all([
    chapter(source, 'first', ['shared', 'hidden']),
    chapter(JSON.stringify(changed), 'first', ['shared', 'hidden']),
    chapter(source, 'second', ['shared']),
    chapter(source, 'third', ['shared']),
    chapter(source, 'fourth', ['shared']),
  ]);
  expect(await matchingCoursePuzzles(previous, replacement)).toEqual(['shared']);
  const lineage = '4060a4cb-99ec-4f10-aafb-74e1b1b2f5cc';
  const pack = (title: string, chapters: CourseBundle['chapters'], identity?: string) =>
    serializeCourseBundle({
      schemaVersion: 'banora.course/v1',
      title,
      chapters,
      lineage: identity,
    });
  const old = pack('Old', [previous, same, removed], lineage);
  const next = pack('New', [same, replacement, added], lineage);
  const comparison = await compareCourseRevisions(old, next);
  expect(comparison.continuity).toBe('same-course');
  expect(
    comparison.puzzles.map(({ chapterId, puzzleId, status }) => [chapterId, puzzleId, status]),
  ).toEqual([
    ['second', 'shared', 'retained'],
    ['first', 'shared', 'retained'],
    ['first', 'hidden', 'reset'],
    ['fourth', 'shared', 'added'],
    ['third', 'shared', 'removed'],
  ]);
  const separate = pack('New', [same], '4060a4cb-99ec-4f10-aafb-74e1b1b2f5cd');
  const different = await compareCourseRevisions(old, separate);
  expect(different.continuity).toBe('different-course');
  expect(different.puzzles.map(({ status }) => status)).toEqual([
    'reset',
    'removed',
    'removed',
    'removed',
  ]);
  expect((await compareCourseRevisions(pack('Old', [same]), next)).puzzles[0]?.status).toBe(
    'edition-only',
  );
  const empty = pack('Draft', [{ ...same, puzzles: [] }], lineage);
  expect(
    (await compareCourseRevisions(old, empty)).puzzles.every(({ status }) => status === 'removed'),
  ).toBe(true);
  const damaged = pack('Damaged', [{ ...same, source: source + ' ' }], lineage);
  await expect(compareCourseRevisions(old, damaged)).rejects.toThrow('changed');
});

test('cached course compilation preserves portable output and verifies each new source', async () => {
  const source = await study('Source with BOM');
  const chapter = await createCourseChapter(source, {
    id: 'first',
    positions: [0],
    puzzles: ['shared'],
  });
  const compiler = new CourseLessonCompiler();
  const blob = new Blob([source]);
  for (const [title, positions] of [
    ['Course', [0]],
    ['Renamed', [0]],
    ['New selection', [1]],
  ] as const) {
    const chapters = [
      { ...chapter, positions },
      { ...chapter, id: 'second', positions: [0] },
    ];
    const native = serializeCourseBundle({ schemaVersion: 'banora.course/v1', title, chapters });
    const prepared = await compiler.prepare({
      title,
      chapters: chapters.map((item) => ({ ...item, source: blob })),
    });
    expect(await renderCourseLessonHtml(prepared, 'void 0;', 'ko')).toBe(
      await renderCourseLessonHtml(native, 'void 0;', 'ko'),
    );
  }
  await expect(
    compiler.prepare({
      title: 'Changed bytes',
      chapters: [{ ...chapter, source: new Blob([source + ' ']) }],
    }),
  ).rejects.toThrow('source has changed');
  await expect(
    compiler.prepare({
      title: 'Invalid selection',
      chapters: [{ ...chapter, source: blob, positions: [2] }],
    }),
  ).rejects.toThrow('reference');
  await expect(renderCourseLessonHtml({ version: 'forged' }, 'void 0;')).rejects.toThrow(
    'Invalid prepared',
  );
});

test('opening and comparing keep the current source proof for changed material selections', async () => {
  const source = await study('Proof');
  const chapter = await createCourseChapter(source, {
    id: 'first',
    positions: [0],
    puzzles: ['shared'],
  });
  const native = serializeCourseBundle({
    schemaVersion: 'banora.course/v1',
    title: 'Class',
    chapters: [chapter],
  });
  const file = new Blob([native]);
  const reads = spyOn(Blob.prototype, 'arrayBuffer');
  try {
    const compiler = new CourseLessonCompiler();
    const opened = await compiler.open(file);
    const fullReads = () =>
      reads.mock.contexts.filter((blob) => blob instanceof Blob && blob.size > 8).length;
    expect(fullReads()).toBe(1);
    const draft = { ...opened, chapters: [{ ...opened.chapters[0]!, positions: [1] }] };
    await compiler.prepare(opened);
    expect(await compiler.compare(file, draft)).toEqual(
      await compareCourseRevisions(native, native),
    );
    const prepared = await compiler.prepare(draft);
    const changed = serializeCourseBundle({
      schemaVersion: 'banora.course/v1',
      title: 'Class',
      chapters: [{ ...chapter, positions: [1] }],
    });
    expect(await renderCourseLessonHtml(prepared, 'void 0;')).toBe(
      await renderCourseLessonHtml(changed, 'void 0;'),
    );
    expect(fullReads()).toBe(2);
    await compiler.prepare({
      ...draft,
      chapters: [{ ...draft.chapters[0]!, source: new Blob([source]) }],
    });
    expect(fullReads()).toBe(3);
    await expect(
      compiler.prepare({
        ...draft,
        chapters: [{ ...draft.chapters[0]!, source: new Blob([source + ' ']) }],
      }),
    ).rejects.toThrow(TypeError);
    expect(fullReads()).toBe(4);
    const original = await opened.chapters[0]!.source.arrayBuffer();
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(original)).toBe(source);
  } finally {
    reads.mockRestore();
  }
});

test('course readiness reports the failing chapter and can publish the checked lesson', async () => {
  const source = await study('Check');
  const chapter = await createCourseChapter(source, { id: 'first', positions: [0], puzzles: [] });
  const pack = (selected: typeof chapter) =>
    serializeCourseBundle({
      schemaVersion: 'banora.course/v1',
      title: 'Class',
      chapters: [selected],
    });
  expect(await checkCourse(pack({ ...chapter, positions: [] }))).toEqual({
    ok: false,
    issue: { code: 'empty-selection', chapter: 'first' },
  });
  expect(await checkCourse(pack({ ...chapter, positions: [2] }))).toEqual({
    ok: false,
    issue: { code: 'invalid-selection', chapter: 'first' },
  });
  expect(await checkCourse(pack({ ...chapter, source: source + ' ' }))).toEqual({
    ok: false,
    issue: { code: 'source-changed', chapter: 'first' },
  });
  const checked = await checkCourse(new Blob([pack(chapter)]));
  expect(checked).toMatchObject({
    ok: true,
    title: 'Class',
    chapters: [{ id: 'first', positions: 1, puzzles: 0 }],
  });
  if (!checked.ok) throw Error('Expected a course ready to publish');
  expect(await renderCourseLessonHtml(checked.lesson, 'void 0;')).toBe(
    await renderCourseLessonHtml(pack(chapter), 'void 0;'),
  );
});

test('a validated source can project material on demand and reuse it after a correction', async () => {
  const source = await study('Source');
  const chapter = await createCourseChapter(source, { id: 'first', positions: [0], puzzles: [] });
  const pack = (positions: readonly number[]) =>
    serializeCourseBundle({
      schemaVersion: 'banora.course/v1',
      title: 'Class',
      chapters: [{ ...chapter, positions }],
    });
  const native = await renderCourseLessonHtml(pack([1]), 'void 0;');
  const compiler = new CourseLessonCompiler();
  const opened = {
    title: 'Class',
    chapters: [{ ...chapter, source: new Blob([source]) }],
  };
  await compiler.compare(new Blob([pack([0])]), opened);
  const sourceReads = spyOn(Blob.prototype, 'arrayBuffer');
  const digests = spyOn(crypto.subtle, 'digest');
  const selected = { ...opened, chapters: [{ ...opened.chapters[0]!, positions: [1] }] };
  try {
    const invalid = { ...opened, chapters: [{ ...opened.chapters[0]!, positions: [] }] };
    const error = await compiler.prepare(invalid).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(RangeError);
    expect(getCourseIssue(error)).toEqual({ code: 'empty-selection', chapter: 'first' });
    expect(sourceReads).toHaveBeenCalledTimes(0);
    for (let index = 0; index < 2; index++) {
      expect(await renderCourseLessonHtml(await compiler.prepare(selected), 'void 0;')).toBe(
        native,
      );
    }
    expect(sourceReads).toHaveBeenCalledTimes(1);
    const sourceBytes = new Blob([source]).size;
    expect(digests.mock.calls.some(([, input]) => input.byteLength === sourceBytes)).toBe(false);
  } finally {
    digests.mockRestore();
    sourceReads.mockRestore();
  }
});

test('course open rejects changed sources, invalid references, duplicate IDs and limits before publication', async () => {
  const source = await study('Source');
  const chapter = await createCourseChapter(source, {
    id: 'original',
    positions: [0],
    puzzles: [],
  });
  const pack = (...chapters: CourseBundle['chapters']) =>
    serializeCourseBundle({ schemaVersion: 'banora.course/v1', title: 'Course', chapters });

  await expect(
    openCourseBundle(pack({ ...chapter, source: await study('Changed') })),
  ).rejects.toThrow('changed');
  await expect(openCourseBundle(pack({ ...chapter, positions: [2] }))).rejects.toThrow('reference');
  await expect(openCourseBundle(pack({ ...chapter, positions: [0, 0] }))).rejects.toThrow(
    'chapter',
  );
  await expect(openCourseBundle(pack({ ...chapter, puzzles: ['SHARED'] }))).rejects.toThrow(
    'reference',
  );
  await expect(openCourseBundle(pack(chapter, { ...chapter, id: 'ORIGINAL' }))).rejects.toThrow(
    'Duplicate',
  );
  await expect(
    openCourseBundle(
      pack(
        ...Array.from({ length: COURSE_LIMITS.chapters + 1 }, (_, index) => ({
          ...chapter,
          id: 'source-' + index,
        })),
      ),
    ),
  ).rejects.toThrow('bundle');

  const replacement = await createCourseChapter(await study('New source'), {
    id: chapter.id,
    positions: [],
    puzzles: [],
  });
  expect((await openCourseBundle(pack(replacement))).chapters[0]!.positions).toEqual([]);
  await expect(prepareCourseLesson(pack(replacement))).rejects.toThrow('Select at least one');
  await expect(openCourseBundle(' '.repeat(COURSE_LIMITS.bytes + 1))).rejects.toThrow('size limit');
  await expect(
    createCourseChapter(' '.repeat(COURSE_LIMITS.sourceBytes + 1), {
      id: 'oversized',
      positions: [],
      puzzles: [],
    }),
  ).rejects.toThrow('size limit');
});

test('incremental reports match full collection for 32 learners and 256 submissions', async () => {
  const compiler = new CourseLessonCompiler();
  const courseId = crypto.randomUUID();
  const assignmentId = crypto.randomUUID();
  const chapter = await compiler.createChapter(new Blob([await study('Study')]), {
    id: 'unit',
    positions: [],
    puzzles: ['shared'],
  });
  const draft = { title: 'Class', courseId, lineage: courseId, assignmentId, chapters: [chapter] };
  const prepared = await compiler.prepare(draft);
  const html = await renderCourseLessonHtml(prepared, 'void 0;');
  const learning = JSON.parse(html.match(/id="lesson-learning">([^<]*)</)![1]!);
  const publication = prepared.publication!;
  expect(learning.publication).toEqual(publication);
  const key = { chapter: 'unit', puzzle: 'shared', fingerprint: learning.fingerprints[0][0] };
  const progress = (correct: number) => [
    { ...key, replicas: [{ id: 'f'.repeat(32), correct, incorrect: 0, hints: 0 }] },
  ];

  const file = await compiler.savePackage(draft);
  const assignments = Array.from({ length: 8 }, (_, i) => ({
    course: new Blob([file]),
    assignmentId: i ? crypto.randomUUID() : assignmentId,
  }));
  let reads = 0;
  class Submission extends Blob {
    override async arrayBuffer() {
      reads++;
      return super.arrayBuffer();
    }
  }
  const backup = (n: number) =>
    new Submission([serializeCourseProgress(courseProgressFile(publication, progress(n)))]);
  const learners = Array.from({ length: 32 }, (_, i) => ({
    id: 'Student ' + i,
    submissions: Array.from({ length: 8 }, (_, j) => backup(j + 1)),
  }));
  const one = await createCourseResultsSession(prepared);
  const many = await createAssignmentResultsSession(assignments);
  // Each string occupies 32 MiB in UTF-8, but only slightly over 16 Mi UTF-16 units.
  const large =
    'a'.repeat(65535) + '🍀' + 'a'.repeat(65533) + '한a'.repeat(8 * 1024 * 1024 - 32768);
  const exact = [{ id: 'A', submissions: [large, large] }];
  const over = [...exact, { id: 'B', submissions: [new Blob(['x'])] }];
  expect((await reportCourseProgress(prepared, exact)).learners[0]?.submissions).toEqual([
    'limit',
    'limit',
  ]);
  await expect(reportCourseProgress(prepared, over)).rejects.toThrow(
    'Course submissions are too large',
  );
  await expect(one.update(over)).rejects.toThrow('Course submissions are too large');
  await expect(many.update(over)).rejects.toThrow('Course submissions are too large');
  const expected = await reportCourseProgress(prepared, learners);
  const sample = serializeCourseProgress(
    courseProgressFile(publication, [
      { ...key, replicas: [{ id: 'a'.repeat(32), correct: 3, incorrect: 1, hints: 2 }] },
    ]),
  );
  const hint = serializeCourseProgress(
    courseProgressFile(publication, [
      { ...key, replicas: [{ id: 'b'.repeat(32), correct: 0, incorrect: 0, hints: 1 }] },
    ]),
  );
  const classInput = [
    { id: 'A', submissions: [sample, sample] },
    { id: 'B', submissions: [hint] },
    { id: 'C', submissions: [] },
  ];
  const single = summarizeCourseClass(await reportCourseProgress(prepared, classInput));
  const multi = summarizeCourseClass(await reportAssignmentProgress(assignments, classInput));
  expect(multi.assignments[0]).toEqual(single.assignments[0]);
  expect(single.assignments[0]!.puzzles[0]).toMatchObject({
    correct: 3,
    incorrect: 1,
    hints: 3,
    attempted: 1,
    unattempted: 2,
    attemptRate: 1 / 3,
    correctRate: 0.75,
  });
  expect(multi.assignments[1]!.puzzles[0]).toMatchObject({
    correct: 0,
    attempted: 0,
    unattempted: 3,
    correctRate: null,
  });
  expect(
    summarizeCourseClass(await reportCourseProgress(prepared, [])).assignments[0]!.puzzles[0]!
      .attemptRate,
  ).toBeNull();
  const grouped = await reportAssignmentProgress(assignments, learners);
  reads = 0;
  const result = await one.update(learners);
  expect(result).toEqual(expected);
  expect(await many.update(learners)).toEqual(grouped);
  expect(reads).toBe(512);
  reads = 0;
  learners.reverse();
  learners[0]!.submissions.pop();
  learners[1]!.submissions[7] = backup(13);
  const changed = await one.update(learners);
  const combined = await many.update(learners);
  expect(reads).toBe(2);
  expect(changed.learners[0]!.results[0]!.correct).toBe(7);
  expect(changed.learners[1]!.results[0]!.correct).toBe(13);
  expect(changed).toEqual(await reportCourseProgress(prepared, learners));
  expect(combined).toEqual(await reportAssignmentProgress(assignments, learners));
  await expect(one.update([...learners, learners[0]!])).rejects.toThrow('Too many');
  reads = 0;
  expect(await one.update(learners)).toEqual(changed);
  expect(reads).toBe(0);
  one.clear();
  await one.update(learners);
  expect(reads).toBe(255);
  const pending = one.update([{ id: 'New', submissions: [backup(1)] }]);
  one.clear();
  await expect(pending).rejects.toThrow('superseded');
  expect((await many.update([])).learners).toEqual([]);
  class Transient extends Blob {
    private first = true;
    override async arrayBuffer() {
      if (this.first) {
        this.first = false;
        throw Error('Transient read error');
      }
      return super.arrayBuffer();
    }
  }
  for (const session of [one, many]) {
    const shared = new Transient([backup(3)]);
    const roster = [
      { id: 'First', submissions: [shared] },
      { id: 'Second', submissions: [shared] },
    ];
    const failed = await session.update(roster);
    expect(failed.learners[0]!.submissions).not.toEqual(failed.learners[1]!.submissions);
    const recovered = await session.update(roster);
    const expectedReport =
      session === one
        ? await reportCourseProgress(prepared, roster)
        : await reportAssignmentProgress(assignments, roster);
    expect(recovered).toEqual(expectedReport);
  }
}, 30000);

test('assignment-only preparation reuses verified material and rebuilds publication references', async () => {
  const compiler = new CourseLessonCompiler();
  const raw = await study('Original');
  const chapter = await compiler.createChapter(new Blob([raw]), {
    id: 'a',
    positions: [1, 0],
    puzzles: ['shared', 'hidden'],
  });
  const draft = {
    title: 'Original',
    courseId: crypto.randomUUID(),
    assignmentId: crypto.randomUUID(),
    chapters: [chapter],
  };
  const original = await compiler.prepare(draft);
  const other = {
    ...draft,
    assignmentId: crypto.randomUUID(),
    chapters: [{ ...chapter, source: new Blob([raw]), positionIds: ['new0', 'new1'] }],
  };
  const next = await compiler.prepare(other);
  const cold = await new CourseLessonCompiler({ reuseMaterials: false }).prepare(other);
  expect(next).toEqual(cold);
  expect(next.version).toBe(original.version);
  expect(next.publication!.editionId).toBe(original.publication!.editionId);
  expect(next.publication!.assignmentId).toBe(other.assignmentId);
  expect(coursePublicationRecord(next)?.chapters[0]?.positions).toEqual(['new1', 'new0']);
  expect(await renderCourseLessonHtml(next, 'void 0;')).toBe(
    await renderCourseLessonHtml(cold, 'void 0;'),
  );
  for (const edit of [
    { title: 'Changed' },
    { chapters: [{ ...chapter, positions: [0, 1] }] },
    { chapters: [{ ...chapter, puzzles: ['hidden', 'shared'] }] },
    { chapters: [{ ...chapter, title: 'Other' }] },
  ]) {
    const input = { ...other, ...edit };
    const warm = await compiler.prepare(input);
    expect(warm.version).not.toBe(original.version);
    expect(warm).toEqual(await new CourseLessonCompiler({ reuseMaterials: false }).prepare(input));
  }
  await expect(
    compiler.prepare({ ...other, chapters: [{ ...chapter, source: new Blob([raw, ' ']) }] }),
  ).rejects.toThrow('source has changed');
});
