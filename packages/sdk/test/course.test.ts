import { expect, test } from 'bun:test';
import { RecordController } from '../src/controller.js';
import {
  compareCourseRevisions,
  COURSE_LIMITS,
  CourseLessonCompiler,
  createCourseChapter,
  getCourseChapterDetails,
  matchingCoursePuzzles,
  openCourseBundle,
  prepareCourseLesson,
  renderCourseLessonHtml,
  serializeCourseBundle,
} from '../src/course.js';
import type { CourseBundle } from '../src/course.js';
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

test('cached course compilation preserves the portable output and verifies every supplied source', async () => {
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
