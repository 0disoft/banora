import { expect, test } from 'bun:test';
import { DocumentSession, executeDocumentAutomation } from '../src/document.js';
import { RecordController } from '../src/controller.js';
import { createStudyProject, serializeStudyProject } from '../src/study-project.js';
import {
  migrateStudyDocument,
  exportLegacyStudyDocument,
  openStudyDocument,
} from '../src/study-document.js';
import {
  CourseLessonCompiler,
  migrateCourseEdition,
  openCourseEdition,
  createEditionDelta,
  applyEditionDelta,
} from '../src/course.js';

const sgf = '(;SZ[9]XX[a\\:b](;B[aa])(;B[bb]))(;SZ[9];B[dd])';
const locator = { gameIndex: 0, path: [1] };
test('stable references survive reorder, removal, branch replay and undo', () => {
  const session = DocumentSession.fromSgf(sgf);
  const start = session.getSnapshot(),
    target = start.reference(locator)!;
  const tx = {
    transactionId: 'one',
    baseRevision: start.revisionId,
    operations: [
      { op: 'select', target },
      { op: 'reorder', index: 0 },
      { op: 'comment', text: 'kept' },
    ],
  } as const;
  let calls = 0;
  const stop = session.subscribe(() => calls++);
  const receipt = session.transact(tx);
  expect(calls).toBe(1);
  expect(receipt.changedNodeIds).toContain(target.nodeId);
  expect(receipt.parentRevisionIds).toEqual([start.revisionId]);
  expect(session.getSnapshot().locate(target)?.path).toEqual([0]);
  expect(start.locate(target)).toEqual(locator);
  expect(session.exportLegacy().sgf).toContain('XX[a\\:b]');
  expect(session.exportLegacy().sgf).not.toContain(start.documentId);
  expect(session.transact(tx)).toEqual(receipt);
  expect(calls).toBe(1);
  expect(() => session.transact({ ...tx, transactionId: 'stale' })).toThrow('Stale');
  expect(() => session.transact({ ...tx, operations: [{ op: 'remove' }] })).toThrow('conflict');
  session.transact({
    baseRevision: receipt.revisionId,
    transactionId: 'two',
    operations: [{ op: 'remove' }],
  });
  expect(session.getSnapshot().getNode(target)).toBeNull();
  expect(session.undo()).toBe(true);
  stop();
  const restored = DocumentSession.open(session.createCheckpoint());
  expect(restored.transact(tx)).toEqual(receipt);
  expect(restored.getSnapshot().getNode(target)?.C).toEqual(['kept']);
  expect(restored.redo()).toBe(true);
  expect(restored.getSnapshot().locate(target)).toBeNull();
  restored.undo();
  restored.undo();
  expect(restored.getSnapshot().locate(target)).toEqual(locator);
  expect(restored.exportLegacy().sgf).toEqual(session.createCheckpoint().origin.sgf);
});
test('invalid transaction, foreign game, invalid history and stale automation do not publish partial edits', () => {
  const session = DocumentSession.fromSgf(sgf),
    start = session.getSnapshot();
  const before = session.createCheckpoint();
  const tx = {
    transactionId: 'a',
    baseRevision: start.revisionId,
    operations: [
      { op: 'comment', text: 'partial' },
      { op: 'play', point: { x: 9, y: 9 } },
    ],
  } as const;
  expect(() => session.transact(tx)).toThrow();
  expect(session.getSnapshot()).toBe(start);
  expect(session.createCheckpoint()).toEqual(before);
  for (const target of [
    { ...start.selection, gameId: start.reference({ gameIndex: 1, path: [] })!.gameId },
    { ...start.selection, documentId: 'other' },
  ]) {
    expect(() => session.transact({ ...tx, operations: [{ op: 'select', target }] })).toThrow();
  }
  const request = {
    schemaVersion: 'banora.automation/v2',
    checkpoint: before,
    transaction: { ...tx, operations: [{ op: 'play', point: null }] },
  };
  const result = executeDocumentAutomation(request);
  const restored = DocumentSession.open(result.checkpoint);
  expect(restored.getSnapshot().getNode(restored.getSnapshot().selection)?.B).toEqual(['']);
  expect(() =>
    DocumentSession.open({
      ...result.checkpoint,
      revisions: [...result.checkpoint.revisions, ...result.checkpoint.revisions],
    }),
  ).toThrow();
  expect(() => DocumentSession.open({ ...before, redo: ['unknown'] })).toThrow();
  expect(() =>
    executeDocumentAutomation({
      ...request,
      checkpoint: result.checkpoint,
      transaction: { ...request.transaction, transactionId: 'b' },
    }),
  ).toThrow('Stale');
});
async function project() {
  return createStudyProject(new RecordController({ sgf }), {
    title: 'Game',
    positions: [{ target: locator, caption: 'Diagram' }],
  });
}
test('study v2 preserves caption and resolves the authored node after reordering', async () => {
  const original = await project(),
    doc = await migrateStudyDocument(serializeStudyProject(original));
  expect(await exportLegacyStudyDocument(doc)).toEqual(original);
  const session = DocumentSession.open(doc.checkpoint);
  session.transact({
    baseRevision: doc.checkpoint.revisionId,
    transactionId: 'sort',
    operations: [
      { op: 'select', target: doc.positions[0]!.target },
      { op: 'reorder', index: 0 },
    ],
  });
  const next = await openStudyDocument(
    JSON.stringify({ ...doc, checkpoint: session.createCheckpoint() }),
  );
  expect((await exportLegacyStudyDocument(next)).positions).toEqual([
    { target: { gameIndex: 0, path: [0] }, caption: 'Diagram' },
  ]);
});
test('course edition retains exact source bytes, shared references and exact-base deltas', async () => {
  const compiler = new CourseLessonCompiler();
  const one = await compiler.createChapter(new Blob([serializeStudyProject(await project())]), {
    id: 'one',
    positions: [0],
    puzzles: [],
  });
  const draft = {
    title: 'First',
    courseId: crypto.randomUUID(),
    chapters: [one, { ...one, id: 'two' }],
  };
  const legacy = await compiler.savePackage(draft),
    base = await migrateCourseEdition(legacy);
  const opened = await openCourseEdition(base);
  const authored = await migrateStudyDocument(serializeStudyProject(await project()));
  const edition = await migrateCourseEdition(
    legacy,
    new Map([[opened.manifest.sources[0]!.sha256, authored]]),
  );
  expect((await openCourseEdition(edition)).manifest.sources[0]!.positions[0]!.target).toEqual(
    authored.positions[0]!.target,
  );
  const corrupted = new Uint8Array(await edition.arrayBuffer());
  corrupted[45] = corrupted[45]! ^ 1;
  await expect(openCourseEdition(new Blob([corrupted]))).rejects.toThrow();
  expect(opened.manifest.sources).toHaveLength(1);
  expect(opened.manifest.sources[0]!.positions).toHaveLength(1);
  expect(await opened.legacyPackage.arrayBuffer()).toEqual(await legacy.arrayBuffer());
  const next = await migrateCourseEdition(
    await compiler.savePackage({ ...draft, title: 'Second' }),
  );
  const update = await createEditionDelta(base, next);
  expect(await update.slice(0, 8).text()).toBe('BANORD2\n');
  expect(await (await applyEditionDelta(base, update)).arrayBuffer()).toEqual(
    await next.arrayBuffer(),
  );
  await expect(applyEditionDelta(next, update)).rejects.toThrow();
});

test('Studio capture preserves edited references across a reparse and isolates a replaced tab', () => {
  const editor = new RecordController({ sgf });
  const session = DocumentSession.migrate(editor.createCheckpoint());
  const target = session.getSnapshot().reference(locator)!;
  const save = session.bindEditor(editor);
  expect(editor.goTo(editor.getState().node.children[1]!.id).ok).toBe(true);
  expect(editor.reorderBranch(editor.getState().node.id, 0).ok).toBe(true);
  expect(editor.play(null).ok).toBe(true);
  const first = save();
  expect(save()).toEqual(first);
  const added = session.getSnapshot().selection;
  expect(session.getSnapshot().locate(target)?.path).toEqual([0]);
  expect(editor.setComment('added').ok).toBe(true);
  const restored = DocumentSession.open(save());
  expect(restored.getSnapshot().getNode(added)?.C).toEqual(['added']);
  expect(restored.getSnapshot().locate(target)?.path).toEqual([0]);
  expect(editor.loadCheckpoint(first.origin, { discardChanges: true }).ok).toBe(true);
  expect(() => save()).toThrow('Stale editor');
});

test('durable history compares sibling revisions and restores the original IDs without rewriting the journal', () => {
  const session = DocumentSession.fromSgf(sgf);
  const initial = session.getSnapshot(),
    first = initial.reference(locator)!;
  const remove = session.transact({
    baseRevision: initial.revisionId,
    transactionId: 'remove',
    operations: [{ op: 'select', target: first }, { op: 'remove' }],
  });
  const originalJournal = session.createCheckpoint();
  const events: string[] = [];
  session.subscribe((view) => events.push(view.revisionId));
  expect(session.compareRevisions(initial.revisionId, remove.revisionId).removed).toEqual([first]);
  expect(session.compareRevisions(remove.revisionId, initial.revisionId).added).toEqual([first]);
  expect(session.getRevision(initial.revisionId).getNode(first)?.B).toEqual(['bb']);
  expect(session.getSnapshot().getNode(first)).toBeNull();
  expect(() => session.restoreRevision(initial.revisionId, initial.revisionId)).toThrow('Stale');
  expect(() => session.restoreRevision('missing', remove.revisionId)).toThrow('Unknown');
  expect(session.createCheckpoint()).toEqual(originalJournal);
  expect(events).toEqual([]);
  session.restoreRevision(initial.revisionId, remove.revisionId);
  session.restoreRevision(initial.revisionId, initial.revisionId);
  expect(events).toEqual([initial.revisionId]);
  const checkpoint = session.createCheckpoint();
  expect(checkpoint.revisions).toEqual(originalJournal.revisions);
  const reopened = DocumentSession.open(checkpoint);
  expect(reopened.redo()).toBe(true);
  expect(reopened.getSnapshot().revisionId).toBe(remove.revisionId);
  const edit = session.transact({
    baseRevision: initial.revisionId,
    transactionId: 'edit',
    operations: [
      { op: 'select', target: first },
      { op: 'comment', text: 'survived' },
    ],
  });
  const saved = DocumentSession.open(session.createCheckpoint());
  expect(
    saved.listRevisions().map((item) => [item.transactionId, item.parentRevisionId, item.current]),
  ).toEqual([
    [null, null, false],
    ['remove', initial.revisionId, false],
    ['edit', initial.revisionId, true],
  ]);
  const diff = saved.compareRevisions(remove.revisionId, edit.revisionId);
  expect(diff.added).toEqual([first]);
  expect(diff.modified).toEqual([initial.selection]);
  expect(saved.compareRevisions(initial.revisionId, edit.revisionId).modified).toEqual([first]);
  expect(saved.getRevision(edit.revisionId).getNode(first)?.C).toEqual(['survived']);
  const prior = saved.exportRevision(remove.revisionId);
  saved.restoreRevision(remove.revisionId, edit.revisionId);
  expect(saved.exportLegacy()).toEqual(prior);
  expect(saved.redo()).toBe(false);
  expect(saved.listRevisions()).toHaveLength(3);
  expect(
    DocumentSession.open(saved.createCheckpoint()).getRevision(edit.revisionId).getNode(first)?.C,
  ).toEqual(['survived']);
});
test('restoring ancestors keeps a redo chain and reports selection-only changes without node edits', () => {
  const session = DocumentSession.fromSgf(sgf);
  const initial = session.getSnapshot(),
    target = initial.reference(locator)!;
  const first = session.transact({
    baseRevision: initial.revisionId,
    transactionId: 'select',
    operations: [{ op: 'select', target }],
  });
  const second = session.transact({
    baseRevision: first.revisionId,
    transactionId: 'comment',
    operations: [{ op: 'comment', text: 'note' }],
  });
  const diff = session.compareRevisions(initial.revisionId, first.revisionId);
  expect(diff.before).toEqual(initial.selection);
  expect(diff.after).toEqual(target);
  expect([...diff.modified, ...diff.added, ...diff.removed]).toEqual([]);
  session.undo();
  session.restoreRevision(initial.revisionId, first.revisionId);
  const restored = DocumentSession.open(session.createCheckpoint());
  expect(restored.redo()).toBe(true);
  expect(restored.getSnapshot().revisionId).toBe(first.revisionId);
  expect(restored.redo()).toBe(true);
  expect(restored.getSnapshot().revisionId).toBe(second.revisionId);
});
