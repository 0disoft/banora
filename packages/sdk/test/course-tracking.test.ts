import { expect, test } from 'bun:test';
import { RecordController } from '../src/controller.js';
import { DocumentSession } from '../src/document.js';
import { createStudyProject, serializeStudyProject } from '../src/study-project.js';
import { migrateStudyDocument } from '../src/study-document.js';
import {
  CourseLessonCompiler,
  inspectCourseEdition,
  extractCourseSource,
  refreshCourseEdition,
  createEditionDelta,
  applyEditionDelta,
  openCourseBundle,
  migrateCourseEdition,
  coursePublicationRecord,
} from '../src/course.js';

async function fixture() {
  const compiler = new CourseLessonCompiler();
  const saved = await createStudyProject(
    new RecordController({ sgf: '(;SZ[9]XX[keep](;B[aa])(;B[bb]))' }),
    {
      title: 'Original',
      puzzles: [
        JSON.stringify({
          schemaVersion: 'banora.puzzle/v1',
          id: 'puzzle',
          title: 'Read',
          prompt: 'Find the answer',
          sgf: '(;SZ[5])',
          tree: { id: 'root', children: [{ id: 'answer', move: null, result: 'correct' }] },
        }),
      ],
      positions: [
        { target: { gameIndex: 0, path: [0] }, caption: 'A' },
        { target: { gameIndex: 0, path: [1] }, caption: 'B' },
      ],
    },
  );
  const text = serializeStudyProject(saved);
  const first = await compiler.createChapter(new Blob([text]), {
    id: 'first',
    positions: [0],
    puzzles: ['puzzle'],
  });
  const other = await compiler.createChapter(
    new Blob([serializeStudyProject({ ...saved, title: 'Other' })]),
    { id: 'other', positions: [1], puzzles: [] },
  );
  const draft = {
    title: 'Edition',
    courseId: crypto.randomUUID(),
    assignmentId: crypto.randomUUID(),
    chapters: [first, { ...first, id: 'second', positions: [1] }, other],
  };
  const bundle = await compiler.savePackage(draft);
  const record = coursePublicationRecord(await compiler.prepare(draft))!;
  const { edition, report } = await inspectCourseEdition(bundle);
  const doc = await extractCourseSource(edition, 'first');
  return { draft, edition, bundle, record, report, doc, text };
}
test('tracks a shared revision through variation reorder, assignment history, exact delta and repeat delivery', async () => {
  const { edition, bundle, report, doc, record, draft } = await fixture();
  expect(report.sources).toHaveLength(2);
  expect(report.assignmentId).toBe(draft.assignmentId);
  expect(report.sources[0]!.extractable).toBe(true);
  const session = DocumentSession.open(doc.checkpoint);
  session.transact({
    baseRevision: doc.checkpoint.revisionId,
    transactionId: 'sort',
    operations: [
      { op: 'select', target: doc.positions[1]!.target },
      { op: 'reorder', index: 0 },
      { op: 'comment', text: 'changed' },
    ],
  });
  const checkpoint = JSON.stringify(session.createCheckpoint());
  const next = await refreshCourseEdition(edition, checkpoint, [
    record,
    { ...record, publication: { ...record.publication, courseId: crypto.randomUUID() } },
  ]);
  expect(next.update.chapters).toEqual(['first', 'second']);
  expect(next.update.publications).toEqual([record.publication]);
  expect(next.update.reusedSources).toBe(1);
  const old = await openCourseBundle(bundle),
    fresh = await openCourseBundle(next.legacyPackage);
  expect(fresh.manifest.assignmentId).toBe(old.manifest.assignmentId);
  expect(fresh.manifest.chapters.map((c) => c.positions)).toEqual(
    old.manifest.chapters.map((c) => c.positions),
  );
  const unchanged = old.manifest.sources[1]!.sha256;
  expect(await fresh.sources.get(unchanged)!.text()).toEqual(
    await old.sources.get(unchanged)!.text(),
  );
  const updated = JSON.parse(await fresh.sources.get(next.update.sha256)!.text());
  expect(updated.positions.map((p: { target: { path: number[] } }) => p.target.path)).toEqual([
    [1],
    [0],
  ]);
  expect(updated.checkpoint.sgf).toContain('C[changed]');
  const delta = await createEditionDelta(edition, next.edition);
  expect(await (await applyEditionDelta(edition, delta)).arrayBuffer()).toEqual(
    await next.edition.arrayBuffer(),
  );
  const repeat = await refreshCourseEdition(next.edition, checkpoint);
  expect(repeat.update.changed).toBe(false);
  expect(await repeat.edition.arrayBuffer()).toEqual(await next.edition.arrayBuffer());
  await expect(refreshCourseEdition(next.edition, JSON.stringify(doc.checkpoint))).rejects.toThrow(
    'descend',
  );
  await expect(extractCourseSource(next.edition, 'first')).rejects.toThrow();
});
test('authored study reorders selections without changing chapter IDs and rejects missing selected nodes', async () => {
  const { bundle, text, report } = await fixture();
  const doc = await migrateStudyDocument(text);
  const edition = await migrateCourseEdition(bundle, new Map([[report.sources[0]!.sha256, doc]]));
  const next = await refreshCourseEdition(
    edition,
    JSON.stringify({ ...doc, positions: [...doc.positions].reverse() }),
  );
  const fresh = await openCourseBundle(next.legacyPackage);
  expect(fresh.manifest.sources[0]!.positionIds).toEqual(
    [...report.sources[0]!.positions].reverse().map((p) => p.id),
  );
  expect(fresh.manifest.chapters[0]!.positions).toEqual([report.sources[0]!.positions[0]!.id]);
  await expect(
    refreshCourseEdition(edition, JSON.stringify({ ...doc, positions: doc.positions.slice(1) })),
  ).rejects.toThrow('Missing selected');
  const session = DocumentSession.open(doc.checkpoint);
  session.transact({
    baseRevision: doc.checkpoint.revisionId,
    transactionId: 'remove',
    operations: [{ op: 'select', target: doc.positions[0]!.target }, { op: 'remove' }],
  });
  await expect(
    refreshCourseEdition(edition, JSON.stringify(session.createCheckpoint())),
  ).rejects.toThrow('Unresolved');
});
test('unrelated or forged source checkpoints cannot replace materials', async () => {
  const { doc, bundle } = await fixture();
  const cp = doc.checkpoint;
  await expect(
    refreshCourseEdition(bundle, JSON.stringify({ ...cp, documentId: 'unrelated' })),
  ).rejects.toThrow('linked');
  await expect(
    refreshCourseEdition(
      bundle,
      JSON.stringify({
        ...cp,
        origin: { ...cp.origin, sgf: cp.origin.sgf.replace('keep', 'other') },
      }),
    ),
  ).rejects.toThrow('mismatch');
  const noop = await refreshCourseEdition(bundle, JSON.stringify(cp));
  expect(noop.update.changed).toBe(false);
  expect(await noop.legacyPackage.arrayBuffer()).toEqual(await bundle.arrayBuffer());
});

test('a missing assigned puzzle blocks publication and a second valid refresh retains selection IDs', async () => {
  const { bundle, doc, report } = await fixture();
  await expect(
    refreshCourseEdition(bundle, JSON.stringify({ ...doc, puzzles: [] })),
  ).rejects.toThrow();
  const session = DocumentSession.open(doc.checkpoint);
  const root = session.getSnapshot().selection;
  const edit = (text: string) =>
    session.transact({
      transactionId: text,
      baseRevision: session.getSnapshot().revisionId,
      operations: [{ op: 'comment', text }],
    });
  edit('first');
  const project = {
    ...doc,
    checkpoint: session.createCheckpoint(),
    positions: [...doc.positions, { target: root, caption: 'new' }],
  };
  const a = await refreshCourseEdition(bundle, JSON.stringify(project));
  const b = await refreshCourseEdition(bundle, JSON.stringify(project));
  expect(await a.edition.arrayBuffer()).toEqual(await b.edition.arrayBuffer());
  const delta = await createEditionDelta(a.base, a.edition);
  expect(await (await applyEditionDelta(bundle, delta)).arrayBuffer()).toEqual(
    await a.edition.arrayBuffer(),
  );
  edit('second');
  const second = await refreshCourseEdition(a.edition, JSON.stringify(session.createCheckpoint()));
  const verified = await inspectCourseEdition(second.edition);
  expect(verified.report.sources[0]!.revisionId).toBe(session.getSnapshot().revisionId);
  expect(verified.report.sources[0]!.chapters[0]!.positions).toEqual(
    report.sources[0]!.chapters[0]!.positions,
  );
  expect(verified.report.sources[0]!.chapters[0]!.puzzles).toEqual(['puzzle']);
});

test('a legacy source without SGF headers opens, keeps exact bytes on no-op and updates safely', async () => {
  const compiler = new CourseLessonCompiler();
  const sgf = '(;SZ[5]XX[retain];B[aa])';
  const project = await createStudyProject(new RecordController({ sgf }), {
    title: 'Study',
    positions: [{ target: { gameIndex: 0, path: [0] } }],
  });
  const text = JSON.stringify({
    ...project,
    checkpoint: { ...project.checkpoint, sgf, baselineSgf: sgf },
  });
  const chapter = await compiler.createChapter(new Blob(['\uFEFF' + text]), {
    id: 'legacy',
    positions: [0],
    puzzles: [],
  });
  const file = await compiler.savePackage({ title: 'Course', chapters: [chapter] });
  const study = await extractCourseSource(file, 'legacy');
  const noop = await refreshCourseEdition(file, JSON.stringify(study.checkpoint));
  expect(noop.update.changed).toBe(false);
  expect(await noop.legacyPackage.arrayBuffer()).toEqual(await file.arrayBuffer());
  const session = DocumentSession.open(study.checkpoint);
  session.transact({
    baseRevision: study.checkpoint.revisionId,
    transactionId: 'update',
    operations: [{ op: 'comment', text: 'changed' }],
  });
  const updated = await refreshCourseEdition(file, JSON.stringify(session.createCheckpoint()));
  const bundle = await openCourseBundle(updated.legacyPackage);
  expect(await bundle.sources.get(updated.update.sha256)!.text()).toContain('XX[retain]');
});
