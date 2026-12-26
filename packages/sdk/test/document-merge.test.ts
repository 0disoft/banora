import { expect, test } from 'bun:test';
import { DocumentSession, type DocumentOperation } from '../src/document.js';
import { RecordController } from '../src/controller.js';
function fixture() {
  const local = DocumentSession.fromSgf('(;SZ[9]XX[x\\:y](;B[aa])(;B[bb]))');
  const base = local.getSnapshot();
  return {
    local,
    other: DocumentSession.open(local.createCheckpoint()),
    base: base.revisionId,
    child: base.getChildren(base.selection)[0]!,
  };
}
function edit(session: DocumentSession, transactionId: string, ...operations: DocumentOperation[]) {
  return session.transact({
    transactionId,
    baseRevision: session.getSnapshot().revisionId,
    operations,
  });
}
const comment = (text: string) => ({ op: 'comment', text }) as const;
test('delta fast-forward retains revisions, rejects wrong content and cannot publish stale previews', async () => {
  const { local, other, base } = fixture();
  edit(other, 'remote', { op: 'play', point: null });
  edit(other, 'note', comment('pass'));
  const delta = await other.createDelta(base);
  const preview = await local.previewMerge(delta);
  expect(preview.mode).toBe('fast-forward');
  const result = preview.resolve();
  expect(result.createCheckpoint()).toEqual(other.createCheckpoint());
  expect((await result.previewMerge(delta)).mode).toBe('unchanged');
  expect(local.getSnapshot().revisionId).toBe(base);
  await expect(fixture().local.previewMerge(delta)).rejects.toThrow();
  await expect(local.previewMerge({ ...delta, digest: 'bad' })).rejects.toThrow();
  const source = local.createCheckpoint();
  const wrong = DocumentSession.open({
    ...source,
    origin: { ...source.origin, sgf: '(;SZ[9]C[other])' },
  });
  await expect(wrong.previewMerge(delta)).rejects.toThrow('wrong base');
  edit(local, 'local', comment('newer'));
  expect(() => preview.resolve()).toThrow('Stale');
  expect(local.undo()).toBe(true);
  expect(local.getSnapshot().revisionId).toBe(base);
  expect(() => preview.resolve()).toThrow('Stale');
});
test('three way merge preserves unrelated edits, unknown SGF, undo and retries after reopening', async () => {
  const { local, other, base, child } = fixture();
  edit(local, 'a', comment('local'));
  edit(other, 'b', { op: 'select', target: child }, comment('remote'));
  const original = local.createCheckpoint();
  const delta = await other.createDelta(base);
  const plan = await local.previewMerge(delta);
  expect(plan.conflicts).toEqual([]);
  const result = plan.resolve();
  expect(result.exportLegacy().sgf).toContain('XX[x\\:y]');
  expect(result.exportLegacy().sgf).toContain('C[local]');
  expect(result.getSnapshot().getNode(child)?.C).toEqual(['remote']);
  expect(local.createCheckpoint()).toEqual(original);
  const saved = result.createCheckpoint();
  const repeat = await DocumentSession.open(saved).previewMerge(delta);
  expect(repeat.mode).toBe('unchanged');
  expect(repeat.resolve().createCheckpoint()).toEqual(saved);
  expect(result.undo()).toBe(true);
  expect(result.exportLegacy()).toEqual(local.exportLegacy());
});
test('different comments require an explicit per-field decision, identical edits agree', async () => {
  const { local, other, base } = fixture();
  edit(local, 'a', comment('one'));
  edit(other, 'b', comment('two'));
  const plan = await local.previewMerge(await other.createDelta(base));
  expect(plan.conflicts).toHaveLength(1);
  const key = plan.conflicts[0]!.key;
  expect(() => plan.resolve()).toThrow();
  expect(() => plan.resolve({ other: 'incoming' })).toThrow();
  expect(plan.resolve({ [key]: 'incoming' }).exportLegacy().sgf).toContain('C[two]');
  expect(plan.resolve({ [key]: 'local' }).exportLegacy().sgf).toContain('C[one]');
  edit(other, 'c', comment('one'));
  expect((await local.previewMerge(await other.createDelta(base))).conflicts).toEqual([]);
});
test('edit vs deletion requires a tree choice and distinct variations combine', async () => {
  const { local, other, base, child } = fixture();
  edit(local, 'a', { op: 'select', target: child }, comment('keep'));
  edit(other, 'b', { op: 'select', target: child }, { op: 'remove' });
  const plan = await local.previewMerge(await other.createDelta(base));
  expect(plan.conflicts.map((c) => c.key)).toEqual(['tree']);
  expect(plan.resolve({ tree: 'local' }).exportLegacy().sgf).toContain('C[keep]');
  expect(plan.resolve({ tree: 'incoming' }).getSnapshot().getNode(child)).toBeNull();
  local.undo();
  other.undo();
  edit(local, 'left', { op: 'play', point: { x: 3, y: 3 } });
  edit(other, 'right', { op: 'play', point: { x: 4, y: 4 } });
  const merged = (await local.previewMerge(await other.createDelta(base))).resolve();
  expect(merged.exportLegacy().sgf).toContain('B[dd]');
  expect(merged.exportLegacy().sgf).toContain('B[ee]');
});
test('omitted sibling entries stay private and original node allocation still replays', async () => {
  const { local, other, base } = fixture();
  const hidden = edit(other, 'hidden', comment('private'));
  other.undo();
  edit(other, 'visible', { op: 'play', point: null });
  const added = other.getSnapshot().selection;
  edit(other, 'annotate', { op: 'select', target: added }, comment('published'));
  await expect(other.createDelta(hidden.revisionId)).rejects.toThrow();
  const delta = await other.createDelta(base);
  expect(JSON.stringify(delta)).not.toContain('private');
  expect((await local.previewMerge(delta)).resolve().exportLegacy().sgf).toContain('C[published]');
});
test('Studio capture merges different SGF properties on a single node', async () => {
  const { local, other, base } = fixture();
  const editor = new RecordController();
  expect(editor.loadCheckpoint(other.exportLegacy()).ok).toBe(true);
  const save = other.bindEditor(editor);
  expect(editor.setMarker({ x: 3, y: 3 }, 'triangle').ok).toBe(true);
  save();
  edit(local, 'note', comment('kept'));
  const merged = (await local.previewMerge(await other.createDelta(base))).resolve();
  expect(merged.exportLegacy().sgf).toContain('TR[dd]');
  expect(merged.exportLegacy().sgf).toContain('C[kept]');
});
test('a cumulative delta starts from the last shared revision, including a newly added node', async () => {
  const { local, other, base } = fixture();
  edit(other, 'move', { op: 'play', point: null });
  const child = other.getSnapshot().selection;
  const partial = (await local.previewMerge(await other.createDelta(base))).resolve();
  edit(other, 'update', comment('later'));
  const full = await other.createDelta(base);
  expect((await partial.previewMerge(full)).resolve().createCheckpoint()).toEqual(
    other.createCheckpoint(),
  );
  edit(partial, 'fork', { op: 'select', target: local.getSnapshot().selection }, comment('local'));
  const merged = (await partial.previewMerge(full)).resolve();
  expect(merged.getSnapshot().getNode(child)?.C).toEqual(['later']);
  expect(merged.exportLegacy().sgf).toContain('C[local]');
});

test('mutually exclusive marker types require one decision rather than creating overlapping marks', async () => {
  const { local, other, base } = fixture();
  for (const [session, kind] of [
    [local, 'square'],
    [other, 'triangle'],
  ] as const) {
    const editor = new RecordController();
    expect(editor.loadCheckpoint(session.exportLegacy()).ok).toBe(true);
    const save = session.bindEditor(editor);
    expect(editor.setMarker({ x: 2, y: 2 }, kind).ok).toBe(true);
    save();
  }
  const preview = await local.previewMerge(await other.createDelta(base));
  expect(preview.conflicts).toHaveLength(1);
  const sgf = preview.resolve({ [preview.conflicts[0]!.key]: 'incoming' }).exportLegacy().sgf;
  expect(sgf).toContain('TR[cc]');
  expect(sgf).not.toContain('SQ[cc]');
});
