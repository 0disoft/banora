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

const automatic = { mergeIndependentDeletions: true };
function branches() {
  const left = DocumentSession.fromSgf(
    '(;SZ[9]XX[keep](;B[aa](;W[ab];B[ac])(;W[ad]))(;B[bb](;W[bc])(;W[bd])))',
  );
  const right = DocumentSession.open(left.createCheckpoint());
  const root = left.getSnapshot();
  const at = (...path: number[]) => root.reference({ gameIndex: 0, path })!;
  return { left, right, base: root.revisionId, at };
}
test('independent prunes are symmetric, opt-in, stable after reopen and undoable', async () => {
  const { left, right, base, at } = branches();
  edit(left, 'left', { op: 'select', target: at(0, 0) }, { op: 'remove' });
  edit(right, 'right', { op: 'select', target: at(1, 1) }, { op: 'remove' });
  const delta = await right.createDelta(base);
  expect((await left.previewMerge(delta)).conflicts[0]?.key).toBe('tree');
  const preview = await left.previewMerge(delta, automatic);
  expect(preview.conflicts).toEqual([]);
  const result = preview.resolve();
  const reverse = (await right.previewMerge(await left.createDelta(base), automatic)).resolve();
  expect(result.exportLegacy().sgf).toBe(reverse.exportLegacy().sgf);
  expect(result.exportLegacy().sgf).toContain('XX[keep]');
  const reopened = DocumentSession.open(result.createCheckpoint());
  const current = reopened.getSnapshot();
  for (const ref of [at(0, 0), at(0, 0, 0), at(1, 1)]) expect(current.getNode(ref)).toBeNull();
  expect(current.locate(at(0, 1))?.path).toEqual([0, 0]);
  expect(current.locate(at(1, 0))?.path).toEqual([1, 0]);
  expect(current.selection).toEqual(left.getSnapshot().selection);
  expect(reopened.undo()).toBe(true);
  expect(reopened.exportLegacy()).toEqual(left.exportLegacy());
  expect(reopened.redo()).toBe(true);
  expect(reopened.exportLegacy()).toEqual(result.exportLegacy());
});
test('automatic pruning never discards an edit or guesses overlapping, reordered or mixed branches', async () => {
  for (const action of ['edit', 'same parent', 'overlap', 'reorder', 'add']) {
    const { left, right, base, at } = branches();
    edit(left, 'left', { op: 'select', target: at(0, 0) }, { op: 'remove' });
    if (action === 'edit')
      edit(right, 'edit', { op: 'select', target: at(0, 0, 0) }, comment('keep'));
    if (action === 'same parent')
      edit(right, 'same', { op: 'select', target: at(0, 1) }, { op: 'remove' });
    if (action === 'overlap')
      edit(right, 'overlap', { op: 'select', target: at(0) }, { op: 'remove' });
    if (action === 'reorder')
      edit(right, 'reorder', { op: 'select', target: at(1, 1) }, { op: 'reorder', index: 0 });
    if (action === 'add')
      edit(right, 'add', { op: 'select', target: at(1, 1) }, { op: 'play', point: null });
    const preview = await left.previewMerge(await right.createDelta(base), automatic);
    expect(preview.conflicts.map((c) => c.key)).toEqual(['tree']);
    expect(preview.inspectConflict('tree').incoming.text).toBe(right.exportLegacy().sgf);
    expect(() => preview.resolve()).toThrow();
  }
});
test('inspection returns complete three-way comments and paths only for fresh conflicts', async () => {
  const { local, other, base, child } = fixture();
  const text = '한글'.repeat(200);
  edit(local, 'a', { op: 'select', target: child }, comment(text + 'A'));
  edit(other, 'b', { op: 'select', target: child }, comment(text + 'B'));
  const preview = await local.previewMerge(await other.createDelta(base));
  const conflict = preview.conflicts[0]!;
  expect(conflict.local).toEqual(conflict.incoming);
  const detail = preview.inspectConflict(conflict.key);
  expect(detail.local.text).toBe(text + 'A');
  expect(detail.incoming.text).toBe(text + 'B');
  expect(detail.base.locator).toEqual({ gameIndex: 0, path: [0] });
  expect(() => preview.inspectConflict('unknown')).toThrow();
  const candidate = preview.resolve({ [conflict.key]: 'incoming' });
  expect(candidate.getSnapshot().getNode(child)?.C).toEqual([text + 'B']);
  expect(local.getSnapshot().getNode(child)?.C).toEqual([text + 'A']);
  edit(local, 'changed', comment('newer'));
  local.undo();
  expect(() => preview.assertFresh()).toThrow('Stale');
  expect(() => preview.inspectConflict(conflict.key)).toThrow('Stale');
});

test('preserved SGF spelling changes count in receipts, history and merge previews', async () => {
  const local = DocumentSession.fromSgf('(;SZ[9];B[aa]XX[x:y])');
  const other = DocumentSession.open(local.createCheckpoint());
  const root = other.getSnapshot();
  const child = root.getChildren(root.selection)[0]!;
  const original = other.exportLegacy();
  const receipt = edit(other, 'spelling', {
    op: 'capture',
    checkpoint: { ...original, sgf: original.sgf.replace('x:y', 'x\\:y') },
    nodeIds: [root.selection.nodeId, child.nodeId],
  });
  expect(other.exportLegacy().sgf).toContain('XX[x\\:y]');
  expect(receipt.changedNodeIds).toEqual([child.nodeId]);
  const reopened = DocumentSession.open(other.createCheckpoint());
  expect(reopened.listRevisions().at(-1)?.changedNodeCount).toBe(1);
  expect(reopened.compareRevisions(receipt.revisionId, root.revisionId).modified).toEqual([child]);
  const selected = edit(reopened, 'select', { op: 'select', target: child });
  expect(selected.changedNodeIds).toEqual([]);
  expect(reopened.compareRevisions(root.revisionId, selected.revisionId).modified).toEqual([child]);
  const preview = await local.previewMerge(await reopened.createDelta(root.revisionId));
  expect(preview.incomingChanges).toBe(1);
  expect(preview.resolve().exportLegacy().sgf).toBe(other.exportLegacy().sgf);
});

test('a deletion cannot silently discard a raw-only SGF edit', async () => {
  const left = DocumentSession.fromSgf('(;SZ[9](;B[aa]XX[x:y])(;B[bb]))');
  const right = DocumentSession.open(left.createCheckpoint());
  const root = left.getSnapshot();
  const ids = [root.selection, ...root.getChildren(root.selection)].map((ref) => ref.nodeId);
  edit(
    left,
    'remove',
    { op: 'select', target: root.getChildren(root.selection)[0]! },
    { op: 'remove' },
  );
  const original = right.exportLegacy();
  edit(right, 'raw', {
    op: 'capture',
    checkpoint: { ...original, sgf: original.sgf.replace('x:y', 'x\\:y') },
    nodeIds: ids,
  });
  const preview = await left.previewMerge(await right.createDelta(root.revisionId), automatic);
  expect(preview.conflicts[0]?.key).toBe('tree');
  expect(preview.resolve({ tree: 'incoming' }).exportLegacy().sgf).toContain('XX[x\\:y]');
});

test('concurrent additions reject duplicate moves on either side and compare passes per game', async () => {
  async function previews(size: number, a: string[], b: string[]) {
    const left = DocumentSession.fromSgf('(;SZ[19])(;SZ[' + size + '])');
    const right = DocumentSession.open(left.createCheckpoint());
    const root = left.getSnapshot();
    const second = root.reference({ gameIndex: 1, path: [] })!;
    for (const [side, moves, label] of [
      [left, a, 'left'],
      [right, b, 'right'],
    ] as const) {
      const sgf =
        '(;SZ[19])(;SZ[' +
        size +
        ']' +
        moves.map((v, i) => '(;B[' + v + ']C[' + label + i + '])').join('') +
        ')';
      edit(side, label, {
        op: 'capture',
        checkpoint: { ...side.exportLegacy(), sgf },
        nodeIds: [root.selection.nodeId, second.nodeId, ...moves.map(() => null)],
      });
    }
    return [
      await left.previewMerge(await right.createDelta(root.revisionId)),
      await right.previewMerge(await left.createDelta(root.revisionId), automatic),
    ];
  }
  for (const plans of [await previews(9, ['aa', 'aa'], ['bb']), await previews(19, [''], ['tt'])]) {
    for (const plan of plans) {
      expect(plan.conflicts.map((c) => c.key)).toEqual(['tree']);
      expect(() => plan.resolve()).toThrow('Unresolved merge conflicts');
      expect(plan.resolve({ tree: 'local' }).exportLegacy().sgf).not.toEqual(
        plan.resolve({ tree: 'incoming' }).exportLegacy().sgf,
      );
    }
  }
  for (const plan of await previews(20, [''], ['tt'])) {
    expect(plan.conflicts).toEqual([]);
    const sgf = plan.resolve().exportLegacy().sgf;
    expect(sgf).toContain('B[]');
    expect(sgf).toContain('B[tt]');
  }
});

test('compact and captured edits agree on the serialized value, including removal and escapes', async () => {
  for (const [initial, text] of [
    ['old', 'new'],
    ['old', ''],
    ['', 'text ] with bracket'],
  ] as const) {
    const left = DocumentSession.fromSgf(
      '(;SZ[9]XX[x\\:y]' + (initial ? 'C[' + initial + ']' : '') + ')',
    );
    const right = DocumentSession.open(left.createCheckpoint());
    const root = left.getSnapshot();
    edit(left, 'compact', comment(text));
    edit(right, 'captured', {
      op: 'capture',
      checkpoint: left.exportLegacy(),
      nodeIds: [root.selection.nodeId],
    });
    expect(right.exportLegacy().sgf).toBe(left.exportLegacy().sgf);
    for (const [a, b] of [
      [left, right],
      [right, left],
    ] as const) {
      const preview = await a.previewMerge(await b.createDelta(root.revisionId));
      expect(preview.conflicts).toEqual([]);
      expect(preview.resolve().exportLegacy().sgf).toBe(left.exportLegacy().sgf);
    }
  }
});

test('different valid raw spellings still require a choice when the decoded edits agree', async () => {
  const left = DocumentSession.fromSgf('(;SZ[9]C[old])');
  const right = DocumentSession.open(left.createCheckpoint());
  const root = left.getSnapshot();
  edit(left, 'compact', comment('x:y'));
  edit(right, 'captured', {
    op: 'capture',
    checkpoint: { ...right.exportLegacy(), sgf: '(;SZ[9]C[x\\:y])' },
    nodeIds: [root.selection.nodeId],
  });
  const preview = await left.previewMerge(await right.createDelta(root.revisionId));
  expect(preview.conflicts).toHaveLength(1);
  const key = preview.conflicts[0]!.key;
  expect(preview.resolve({ [key]: 'local' }).exportLegacy().sgf).toContain('C[x:y]');
  expect(preview.resolve({ [key]: 'incoming' }).exportLegacy().sgf).toContain('C[x\\:y]');
});
test('a divergent merge retains both parents, imported node identity and deterministic replay', async () => {
  const { local, other, base } = fixture();
  const root = local.createCheckpoint();
  const left = edit(local, 'left', { op: 'play', point: { x: 4, y: 4 } });
  const right = edit(other, 'right', { op: 'play', point: { x: 5, y: 5 } });
  const ref = other.getSnapshot().selection;
  const delta = await other.createDelta(base);
  const result = (await local.previewMerge(delta)).resolve();
  const saved = result.createCheckpoint();
  const merged = DocumentSession.open(saved);
  const head = merged.getSnapshot().revisionId;
  expect(saved.schemaVersion).toBe('banora.checkpoint/v3');
  expect(merged.listRevisions().at(-1)?.parentRevisionIds).toEqual([
    left.revisionId,
    right.revisionId,
  ]);
  expect(merged.exportRevision(right.revisionId)).toEqual(other.exportLegacy());
  expect(merged.exportRevision(left.revisionId)).toEqual(local.exportLegacy());
  expect(merged.getSnapshot().getNode(ref)?.B).toEqual(['ff']);
  expect(merged.ancestryOf(right.revisionId)).toBe('merged');
  expect(merged.undo()).toBe(true);
  expect(merged.getSnapshot().revisionId).toBe(left.revisionId);
  const resumed = DocumentSession.open(merged.createCheckpoint());
  expect(resumed.redo()).toBe(true);
  expect(resumed.getSnapshot().revisionId).toBe(head);
  expect(resumed.restoreRevision(right.revisionId, head).selection).toEqual(ref);
  expect(resumed.redo()).toBe(false);
  const full = await result.createDelta(base);
  expect(full.schemaVersion).toBe('banora.document-delta/v2');
  const replay = (await DocumentSession.open(root).previewMerge(full)).resolve();
  expect(replay.createCheckpoint()).toEqual(saved);
  expect((await replay.previewMerge(delta)).mode).toBe('unchanged');
  for (const parent of [local, other]) {
    const patch = await result.createDelta(parent.getSnapshot().revisionId);
    const restored = (await parent.previewMerge(patch)).resolve();
    expect(restored.exportLegacy()).toEqual(result.exportLegacy());
    expect(restored.getSnapshot().getNode(ref)?.B).toEqual(['ff']);
    expect(restored.listRevisions().at(-1)?.parentRevisionIds).toEqual([
      left.revisionId,
      right.revisionId,
    ]);
  }
  const join = saved.revisions.at(-1)!;
  const invalid = (overrides: object) =>
    DocumentSession.open({
      ...saved,
      revisions: [...saved.revisions.slice(0, -1), { ...join, ...overrides }],
    });
  for (const parent of ['missing', left.revisionId, head])
    expect(() => invalid({ parentRevisionIds: [left.revisionId, parent] })).toThrow();
  expect(() => invalid({ merge: { ...join.merge, commonRevision: right.revisionId } })).toThrow();
  const capture = join.operations[0];
  if (capture?.op !== 'capture') throw Error('Missing merge mapping');
  expect(() =>
    invalid({
      operations: [
        { ...capture, nodeIds: capture.nodeIds.map((id) => (id === ref.nodeId ? 'forged' : id)) },
      ],
    }),
  ).toThrow();
  expect(() =>
    DocumentSession.open({ ...saved, revisions: [join, ...saved.revisions.slice(0, -1)] }),
  ).toThrow();
  expect(result.createCheckpoint()).toEqual(saved);
});

test('a v3 merge revalidates the recorded conflict choice against both parents', async () => {
  const { local, other, base } = fixture();
  edit(local, 'mine', comment('left'));
  edit(other, 'theirs', comment('right'));
  const preview = await local.previewMerge(await other.createDelta(base));
  const key = preview.conflicts[0]!.key;
  const saved = preview.resolve({ [key]: 'incoming' }).createCheckpoint();
  expect(DocumentSession.open(saved).exportLegacy().sgf).toContain('C[right]');
  const entry = saved.revisions.at(-1)!;
  expect(() =>
    DocumentSession.open({
      ...saved,
      revisions: [
        ...saved.revisions.slice(0, -1),
        { ...entry, merge: { ...entry.merge, choices: { [key]: 'local' } } },
      ],
    }),
  ).toThrow('Merge capture');
});

test('2.9 backups retain legacy IDs, incomplete provenance, sibling revisions and redo', async () => {
  const fixture = await Bun.file(new URL('./fixtures/document-2.9.json', import.meta.url)).json();
  const original = JSON.stringify(fixture);
  const converted = DocumentSession.migrate(fixture.merged);
  const saved = converted.createCheckpoint();
  expect(saved.schemaVersion).toBe('banora.checkpoint/v3');
  const restored = DocumentSession.open(saved);
  expect(restored.listRevisions().map((r) => r.selection)).toEqual(fixture.refs);
  expect(
    restored
      .listRevisions()
      .filter((r) => r.incompleteProvenance)
      .map((r) => r.revisionId),
  ).toEqual([fixture.merged.revisionId]);
  expect(restored.exportLegacy().sgf).toBe(fixture.sgf);
  expect(restored.redo()).toBe(true);
  expect(restored.getSnapshot().selection).toEqual(fixture.refs.at(-1));
  const copy = DocumentSession.open(fixture.a);
  const merged = (await copy.previewMerge(fixture.delta)).resolve();
  expect(merged.exportLegacy().sgf).toBe(fixture.sgf);
  expect(merged.listRevisions().at(-1)?.parentRevisionIds).toHaveLength(2);
  expect((await converted.previewMerge(fixture.delta)).mode).toBe('unchanged');
  expect(JSON.stringify(fixture)).toBe(original);
});
test('multi-base delta verifies each supplied parent and excludes unrelated siblings', async () => {
  const { local, other, base } = fixture();
  const a = edit(local, 'a', { op: 'play', point: { x: 4, y: 4 } });
  const b = edit(other, 'b', { op: 'play', point: { x: 5, y: 5 } });
  const merged = (await local.previewMerge(await other.createDelta(base))).resolve();
  const file = merged.createCheckpoint();
  const receiver = DocumentSession.open({
    ...file,
    revisionId: a.revisionId,
    revisions: file.revisions.slice(0, -1),
  });
  const bases = [
    ...(await merged.createDelta(a.revisionId)).bases,
    ...(await merged.createDelta(b.revisionId)).bases,
  ];
  const body = {
    schemaVersion: 'banora.document-delta/v2',
    documentId: file.documentId,
    bases,
    head: file.revisionId,
    entries: file.revisions.slice(-1),
  };
  const seal = async (value: typeof body) => ({
    ...value,
    digest: new Bun.CryptoHasher('sha256').update(JSON.stringify(value)).digest('hex'),
  });
  const delta = await seal(body);
  expect((await receiver.previewMerge(delta)).resolve().createCheckpoint()).toEqual(file);
  await expect(
    receiver.previewMerge(await seal({ ...body, bases: bases.slice(0, 1) })),
  ).rejects.toThrow('lineage');
  await expect(
    receiver.previewMerge(
      await seal({ ...body, bases: [bases[0]!, { ...bases[1]!, digest: '0'.repeat(64) }] }),
    ),
  ).rejects.toThrow('wrong base');
  expect(receiver.getSnapshot().revisionId).toBe(a.revisionId);
});

test('a merge that exceeds the combined history budget leaves its parents untouched', async () => {
  const { local, other, base } = fixture();
  for (let i = 0; i < 255; i++) edit(local, 'step' + i, comment('step' + i));
  edit(other, 'remote', { op: 'play', point: null });
  const before = local.createCheckpoint();
  const preview = await local.previewMerge(await other.createDelta(base));
  expect(() => preview.resolve()).toThrow('Document history limit');
  expect(local.createCheckpoint()).toEqual(before);
  expect(other.listRevisions()).toHaveLength(2);
});

test('replacing a deleted move in one transaction cannot redirect its old reference', async () => {
  const { local, base, other } = fixture();
  edit(local, 'create', { op: 'play', point: { x: 4, y: 4 } });
  const removed = local.getSnapshot().selection;
  const replacement = edit(
    local,
    'replace',
    { op: 'remove' },
    { op: 'play', point: { x: 5, y: 5 } },
  );
  for (const doc of [
    local,
    DocumentSession.open(local.createCheckpoint()),
    (await other.previewMerge(await local.createDelta(base))).resolve(),
  ]) {
    const view = doc.getSnapshot();
    expect(view.getNode(removed)).toBeNull();
    expect(view.locate(removed)).toBeNull();
    expect(view.selection.nodeId).toBe(replacement.revisionId + '_p1');
    expect(view.getNode(view.selection)?.B).toEqual(['ff']);
  }
});

test('a second-parent baseline survives B2 and B3, reversed delivery and an actual re-edit', async () => {
  const { local, other, base, child } = fixture();
  edit(local, 'A1', comment('keep'));
  const b1 = edit(other, 'B1', comment('declined')).revisionId;
  const initial = await local.previewMerge(await other.createDelta(base));
  const merged = initial.resolve({ [initial.conflicts[0]!.key]: 'local' });
  const b2 = edit(
    other,
    'B2',
    { op: 'select', target: child },
    comment('remote detail'),
  ).revisionId;
  const patch = await other.createDelta(b1);
  const preview = await merged.previewMerge(patch);
  expect(preview.commonRevision).toBe(b1);
  expect(preview.conflicts).toEqual([]);
  const second = DocumentSession.open(preview.resolve().createCheckpoint());
  expect(second.exportLegacy().sgf).toContain('C[keep]');
  expect(second.getSnapshot().getNode(child)?.C).toEqual(['remote detail']);
  edit(other, 'B3', comment('revised detail'));
  const all = await other.createDelta(base);
  const next = await second.previewMerge(all);
  expect(next.commonRevision).toBe(b2);
  expect(next.alreadyAppliedRevisions).toBe(2);
  expect(next.pendingRevisions).toBe(1);
  expect(next.conflicts).toEqual([]);
  const final = next.resolve();
  expect(final.getSnapshot().getNode(child)?.C).toEqual(['revised detail']);
  const late = await final.previewMerge(patch);
  expect(late.mode).toBe('unchanged');
  expect(late.pendingRevisions).toBe(0);
  expect(late.resolve().createCheckpoint()).toEqual(final.createCheckpoint());
  const skipped = (await merged.previewMerge(all)).resolve();
  expect(skipped.exportLegacy()).toEqual(final.exportLegacy());
  edit(second, 'A2', { op: 'select', target: child }, comment('local detail'));
  const conflict = await second.previewMerge(all);
  expect(conflict.conflicts).toHaveLength(1);
  expect(conflict.inspectConflict(conflict.conflicts[0]!.key).base.text).toBe('remote detail');
  expect(() => conflict.resolve()).toThrow();
});

test('the only closest shared revision can lie on the incoming second parent', async () => {
  const { local, other, base } = fixture();
  const original = DocumentSession.open(other.createCheckpoint());
  edit(local, 'a1', comment('a'));
  const b1 = edit(other, 'b1', comment('b')).revisionId;
  const first = await local.previewMerge(await other.createDelta(base));
  const incoming = first.resolve({ [first.conflicts[0]!.key]: 'incoming' });
  edit(other, 'b2', comment('b2'));
  const delta = await incoming.createDelta(base);
  const preview = await other.previewMerge(delta);
  expect(preview.commonRevision).toBe(b1);
  expect(preview.conflicts).toEqual([]);
  expect(preview.resolve().exportLegacy().sgf).toContain('C[b2]');
  expect((await original.previewMerge(delta)).mode).toBe('fast-forward');
});

test('crossed merges cannot discard edits on a shared branch missing from the chosen base', async () => {
  const local = DocumentSession.fromSgf('(;SZ[9])');
  const base = local.getSnapshot().revisionId;
  const other = DocumentSession.open(local.createCheckpoint());
  const a = edit(local, 'a', comment('root')).revisionId;
  const b = edit(other, 'b', { op: 'play', point: { x: 1, y: 1 } }).revisionId;
  const child = other.getSnapshot().selection;
  const left = (await local.previewMerge(await other.createDelta(base))).resolve();
  const right = (await other.previewMerge(await local.createDelta(base))).resolve();
  const before = left.createCheckpoint();
  expect(
    (await left.previewMerge(await right.createDelta(base), { commonRevision: a })).conflicts,
  ).toHaveLength(0);
  edit(right, 'note', { op: 'select', target: child }, comment('keep'));
  const delta = await right.createDelta(base);
  await expect(left.previewMerge(delta)).rejects.toMatchObject({
    code: 'ambiguous-base',
    candidates: [b],
  });
  await expect(left.previewMerge(delta, { commonRevision: a })).rejects.toMatchObject({
    code: 'invalid-base',
    candidates: [b],
  });
  expect(left.createCheckpoint()).toEqual(before);
  const result = (await left.previewMerge(delta, { commonRevision: b })).resolve();
  const reopened = DocumentSession.open(result.createCheckpoint());
  expect(reopened.exportLegacy().sgf).toContain('B[bb]C[keep]');
  expect(reopened.undo()).toBe(true);
  expect(reopened.exportLegacy()).toEqual(left.exportLegacy());
});

test('crossed merges refuse every base when neither covers both changed child lists', async () => {
  const local = DocumentSession.fromSgf('(;SZ[9])');
  const base = local.getSnapshot().revisionId;
  const other = DocumentSession.open(local.createCheckpoint());
  const a = edit(
    local,
    'line-a',
    { op: 'play', point: { x: 0, y: 0 } },
    { op: 'play', point: { x: 2, y: 2 } },
  ).revisionId;
  const original = local.getSnapshot().selection;
  const b = edit(other, 'line-b', { op: 'play', point: { x: 1, y: 1 } }).revisionId;
  const branch = other.getSnapshot().selection;
  const left = (await local.previewMerge(await other.createDelta(base))).resolve();
  const right = (await other.previewMerge(await local.createDelta(base))).resolve();

  edit(left, 'extend-b', { op: 'select', target: branch }, { op: 'play', point: null });
  const fromLeft = await left.createDelta(base);
  await expect(right.previewMerge(fromLeft)).rejects.toMatchObject({
    code: 'ambiguous-base',
    candidates: [b],
  });

  // Replaying the same coordinate changes only the child identity, not its SGF.
  const sgf = right.exportLegacy().sgf;
  const prior = right.getSnapshot().revisionId;
  const parent = local.getSnapshot().reference({ gameIndex: 0, path: [0] })!;
  const replacement = edit(
    right,
    'replace-child',
    { op: 'select', target: original },
    { op: 'remove' },
    { op: 'play', point: { x: 2, y: 2 } },
  );
  expect(right.exportLegacy().sgf).toBe(sgf);
  expect(right.getSnapshot().getNode(original)).toBeNull();
  expect(right.getSnapshot().selection.nodeId).not.toBe(original.nodeId);
  expect(right.compareRevisions(prior, replacement.revisionId)).toMatchObject({
    added: [right.getSnapshot().selection],
    removed: [original],
    modified: [parent],
  });

  for (const [session, delta] of [
    [left, await right.createDelta(base)],
    [right, fromLeft],
  ] as const) {
    const before = session.createCheckpoint();
    for (const options of [{}, { commonRevision: a }, { commonRevision: b }]) {
      await expect(session.previewMerge(delta, options)).rejects.toMatchObject({
        code: 'invalid-base',
        candidates: [],
      });
      expect(session.createCheckpoint()).toEqual(before);
    }
  }
});

test('crossed merges require an explicit maximal common base and stale choices cannot publish', async () => {
  const { local, other, base } = fixture();
  const a = edit(local, 'a', comment('one')).revisionId;
  const b = edit(other, 'b', comment('two')).revisionId;
  const pa = await local.previewMerge(await other.createDelta(base));
  const pb = await other.previewMerge(await local.createDelta(base));
  const left = pa.resolve({ [pa.conflicts[0]!.key]: 'local' });
  const right = pb.resolve({ [pb.conflicts[0]!.key]: 'local' });
  const delta = await right.createDelta(base);
  const candidates = [a, b].sort();
  for (const [doc, patch] of [
    [left, delta],
    [right, await left.createDelta(base)],
  ] as const) {
    await expect(doc.previewMerge(patch)).rejects.toMatchObject({
      code: 'ambiguous-base',
      candidates,
    });
    await expect(doc.previewMerge(patch, { commonRevision: base })).rejects.toMatchObject({
      code: 'invalid-base',
      candidates,
    });
  }
  const fromA = await left.previewMerge(delta, { commonRevision: a });
  const fromB = await left.previewMerge(delta, { commonRevision: b });
  expect(fromA.resolve().exportLegacy().sgf).toContain('C[two]');
  expect(fromB.resolve().exportLegacy().sgf).toContain('C[one]');
  const result = DocumentSession.open(fromA.resolve().createCheckpoint());
  expect(result.createCheckpoint().revisions.at(-1)?.merge?.commonRevision).toBe(a);
  expect(result.undo()).toBe(true);
  expect(result.exportLegacy()).toEqual(left.exportLegacy());
  edit(left, 'after', comment('unrelated'));
  expect(() => fromA.assertFresh()).toThrow('Stale');
  expect(() => fromA.resolve()).toThrow('Stale');
});

test('legacy captures need one shared checkpoint before new divergent exchanges', async () => {
  const source = await Bun.file(new URL('./fixtures/document-2.9.json', import.meta.url)).json();
  const local = DocumentSession.open(source.merged);
  const old = DocumentSession.open(source.a);
  edit(old, 'new', comment('later'));
  await expect(
    local.previewMerge(await old.createDelta(source.a.revisionId)),
  ).rejects.toMatchObject({ code: 'incomplete-history' });
  const shared = local.createCheckpoint();
  const partner = DocumentSession.open(shared);
  edit(local, 'post-left', comment('left'));
  edit(partner, 'post-right', comment('right'));
  const review = await local.previewMerge(await partner.createDelta(shared.revisionId));
  expect(review.commonRevision).toBe(shared.revisionId);
  expect(review.conflicts).toHaveLength(1);
});

test('independent merges of one delivery can be exchanged even at equal journal depths', async () => {
  const { local, other, base } = fixture();
  const peer = DocumentSession.open(local.createCheckpoint());
  edit(other, 'review', comment('review'));
  const delivery = await other.createDelta(base);
  const join = async (doc: DocumentSession, text: string) => {
    edit(doc, text, comment(text));
    const first = await doc.previewMerge(delivery);
    return DocumentSession.open(
      first.resolve({ [first.conflicts[0]!.key]: 'local' }).createCheckpoint(),
    );
  };
  const a = await join(local, 'left'),
    b = await join(peer, 'right');
  const incoming = await b.createDelta(delivery.head);
  const next = await a.previewMerge(incoming);
  expect(next.commonRevision).toBe(delivery.head);
  expect(next.conflicts).toHaveLength(1);
  const merged = DocumentSession.open(
    next.resolve({ [next.conflicts[0]!.key]: 'incoming' }).createCheckpoint(),
  );
  expect(merged.exportLegacy().sgf).toContain('C[right]');
  expect((await merged.previewMerge(incoming)).mode).toBe('unchanged');
  expect(merged.undo()).toBe(true);
  expect(merged.exportLegacy()).toEqual(a.exportLegacy());
});

function makeConflicts(count: number) {
  const sgf =
    '(;SZ[9]N[base]' +
    Array.from({ length: count - 1 }, (_, i) => '(;C[base' + i + '])').join('') +
    ')';
  const local = DocumentSession.fromSgf(sgf),
    remote = DocumentSession.open(local.createCheckpoint());
  const base = local.getSnapshot();
  const nodeIds = [base.selection, ...base.getChildren(base.selection)].map((node) => node.nodeId);
  for (const [session, side] of [
    [local, 'local'],
    [remote, 'incoming'],
  ] as const) {
    const data = session.exportLegacy();
    session.transact({
      transactionId: side,
      baseRevision: base.revisionId,
      operations: [
        { op: 'capture', checkpoint: { ...data, sgf: data.sgf.replaceAll('base', side) }, nodeIds },
      ],
    });
  }
  return { local, remote, base };
}
test('all 512 choices are required, keyed to the preview, and stale approvals cannot publish', async () => {
  const { local, remote, base } = makeConflicts(512);
  const delta = await remote.createDelta(base.revisionId);
  const preview = await local.previewMerge(delta);
  expect(preview.conflicts).toHaveLength(512);
  for (const { key } of preview.conflicts) {
    const detail = preview.inspectConflict(key);
    expect(detail.base.text).toContain('base');
    expect(detail.local.text).toContain('local');
    expect(detail.incoming.text).toContain('incoming');
  }
  expect(() => preview.inspectConflict('missing')).toThrow('Unknown merge conflict');
  const [first, ...rest] = preview.conflicts;
  const choices = Object.fromEntries(rest.map((item) => [item.key, 'incoming' as const]));
  expect(() => preview.resolve(choices)).toThrow('Unresolved merge conflicts');
  const approved = { ...choices, [first!.key]: 'local' as const };
  const merged = preview.resolve(approved);
  expect(merged.exportLegacy().sgf).toContain('N[local]');
  expect(merged.exportLegacy().sgf.match(/C\[incoming/g)).toHaveLength(511);
  const replay = DocumentSession.open(merged.createCheckpoint());
  const duplicate = await replay.previewMerge(delta);
  expect(duplicate.mode).toBe('unchanged');
  expect(duplicate.resolve().createCheckpoint()).toEqual(merged.createCheckpoint());
  edit(local, 'late', comment('new local change'));
  expect(() => preview.assertFresh()).toThrow('Stale revision');
  expect(() => preview.inspectConflict(first!.key)).toThrow('Stale revision');
  expect(() => preview.resolve(approved)).toThrow('Stale revision');
  expect(local.exportLegacy().sgf).toContain('C[new local change]');
});

test('one conflict requires a decision and overflow refuses the entire preview', async () => {
  const one = makeConflicts(1);
  const single = await one.local.previewMerge(await one.remote.createDelta(one.base.revisionId));
  expect(single.conflicts).toHaveLength(1);
  expect(() => single.resolve()).toThrow('Unresolved merge conflicts');
  const many = makeConflicts(513);
  const before = many.local.createCheckpoint();
  await expect(
    many.local.previewMerge(await many.remote.createDelta(many.base.revisionId)),
  ).rejects.toThrow('Too many merge conflicts');
  expect(many.local.createCheckpoint()).toEqual(before);
});
