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
  refreshCourseSources,
  createVerifiedEditionDelta,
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

async function batch() {
  const { draft, text } = await fixture();
  const compiler = new CourseLessonCompiler();
  const third = await compiler.createChapter(new Blob([text.replace('Original', 'Third')]), {
    id: 'third',
    positions: [0],
    puzzles: [],
  });
  const input = { ...draft, chapters: [...draft.chapters, third] };
  const record = coursePublicationRecord(await compiler.prepare(input))!;
  const edition = await migrateCourseEdition(await compiler.savePackage(input));
  const sources = await Promise.all(
    ['first', 'other', 'third'].map((chapter) => extractCourseSource(edition, chapter)),
  );
  const texts = sources.map((doc, i) => {
    const session = DocumentSession.open(doc.checkpoint);
    session.transact({
      transactionId: 'edit' + i,
      baseRevision: doc.checkpoint.revisionId,
      operations: [{ op: 'comment', text: 'updated ' + i }],
    });
    return JSON.stringify(session.createCheckpoint());
  });
  return { edition, record, sources, texts };
}
test('three sources share one deterministic edition, correct assignment impact and verified delta', async () => {
  const { edition, texts, record } = await batch();
  const foreign = {
    ...record,
    publication: { ...record.publication, courseId: crypto.randomUUID() },
  };
  const candidate = await refreshCourseSources(edition, texts, [record, foreign]);
  const reverse = await refreshCourseSources(edition, [...texts].reverse(), [foreign]);
  expect(candidate.hasHistory).toBe(true);
  expect(reverse.hasHistory).toBe(false);
  expect(reverse.impact.publications).toEqual([]);
  expect(candidate.impact.publications.map((p) => p.publication)).toEqual([record.publication]);
  expect(candidate.impact.publications[0]!.chapters).toEqual(['first', 'second', 'other', 'third']);
  expect(candidate.updates.flatMap((row) => row.chapters)).toEqual([
    'first',
    'second',
    'other',
    'third',
  ]);
  expect(candidate.updates.every((row) => row.reusedSources === 0)).toBe(true);
  expect(reverse.updates.map((row) => row.documentId)).toEqual(
    candidate.updates.map((row) => row.documentId),
  );
  expect(await reverse.edition.arrayBuffer()).toEqual(await candidate.edition.arrayBuffer());
  const delta = await createVerifiedEditionDelta(edition, candidate.edition, candidate);
  expect(await (await applyEditionDelta(edition, delta)).arrayBuffer()).toEqual(
    await candidate.edition.arrayBuffer(),
  );
  const noop = await refreshCourseSources(candidate.edition, texts);
  expect(noop.baseDigest).toBe(noop.targetDigest);
  expect(noop.updates.every((row) => !row.changed)).toBe(true);
  const partial = await refreshCourseSources(edition, texts.slice(0, 1));
  expect(partial.updates[0]!.reusedSources).toBe(2);
  await expect(createVerifiedEditionDelta(edition, partial.edition, candidate)).rejects.toThrow(
    'changed',
  );
  await expect(
    createVerifiedEditionDelta(partial.edition, candidate.edition, candidate),
  ).rejects.toThrow('changed');
  const altered = new Uint8Array(await delta.arrayBuffer());
  altered[altered.length - 1] = altered[altered.length - 1]! ^ 1;
  await expect(applyEditionDelta(edition, new Blob([altered]))).rejects.toThrow();
});
test('reject a bad last source, duplicate documents, identical targets, missing selections and cancellation atomically', async () => {
  const { edition, sources, texts } = await batch();
  const before = await edition.arrayBuffer();
  const wrong = { ...sources[2]!.checkpoint, initialRevisionId: 'other', revisionId: 'other' };
  await expect(
    refreshCourseSources(edition, [...texts.slice(0, 2), JSON.stringify(wrong)]),
  ).rejects.toThrow('descend');
  await expect(refreshCourseSources(edition, [...texts, texts[0]!])).rejects.toThrow('Duplicate');
  const collisions = sources
    .slice(0, 2)
    .map((doc) => JSON.stringify({ ...doc, title: 'Identical' }));
  await expect(refreshCourseSources(edition, collisions)).rejects.toThrow('Duplicate target');
  await expect(
    refreshCourseSources(edition, [
      texts[0]!,
      JSON.stringify({ ...sources[1]!, positions: sources[1]!.positions.slice(0, 1) }),
    ]),
  ).rejects.toThrow('Missing selected');
  const oversized = JSON.stringify({ ...sources[1]!, positions: Array(33).fill(null) });
  await expect(refreshCourseSources(edition, [texts[0]!, oversized])).rejects.toThrow(
    'Unsupported or malformed study project',
  );
  await expect(refreshCourseSources(edition, [])).rejects.toThrow();
  await expect(refreshCourseSources(edition, Array(13).fill(texts[0]))).rejects.toThrow('count');
  const abort = new AbortController();
  const pending = refreshCourseSources(edition, texts, [], abort.signal);
  abort.abort();
  await expect(pending).rejects.toThrow();
  expect(await edition.arrayBuffer()).toEqual(before);
  const again = await refreshCourseSources(edition, texts);
  await expect(
    createVerifiedEditionDelta(edition, again.edition, again, abort.signal),
  ).rejects.toThrow();
  expect(again.updates).toHaveLength(3);
});
test('a course bound only to the second merge parent needs its primary branch', async () => {
  const { edition, doc } = await fixture();
  const root = doc.checkpoint.revisionId;
  const a = DocumentSession.open(doc.checkpoint);
  const b = DocumentSession.open(doc.checkpoint);
  a.transact({
    transactionId: 'local',
    baseRevision: root,
    operations: [{ op: 'comment', text: 'local' }],
  });
  b.transact({
    transactionId: 'source',
    baseRevision: root,
    operations: [{ op: 'comment', text: 'source' }],
  });
  const published = await refreshCourseEdition(edition, JSON.stringify(b.createCheckpoint()));
  const plan = await a.previewMerge(await b.createDelta(root));
  const merged = plan.resolve({ [plan.conflicts[0]!.key]: 'incoming' });
  await expect(
    refreshCourseEdition(published.edition, JSON.stringify(merged.createCheckpoint())),
  ).rejects.toThrow('second merge parent');
});
