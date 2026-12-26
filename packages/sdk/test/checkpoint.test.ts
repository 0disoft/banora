import { expect, spyOn, test } from 'bun:test';
import { RecordNavigation } from '../src/record-navigation.js';
import { indexRecord } from '../src/record-runtime.js';
import { RecordController } from '../src/controller.js';
import { CHECKPOINT_SCHEMA, parseRecordCheckpoint } from '../src/checkpoint.js';
import { executeAutomation } from '../src/automation.js';
import * as sgf from '../src/sgf.js';
import releasedCheckpoint from './fixtures/v0.1.3-checkpoint.json';

test('a checkpoint produced by SDK 0.1.3 restores the selected dirty branch and export baseline', () => {
  const source = new RecordController();
  try {
    expect(source.loadCheckpoint(releasedCheckpoint).ok).toBe(true);
    expect<unknown>(source.createCheckpoint()).toEqual(releasedCheckpoint);
    const state = source.getState();
    expect(state.record.games).toHaveLength(2);
    expect(state.record.games[0]?.rawProperties.XX).toEqual([String.raw`hidden\:value`]);
    expect(state.node.properties.C).toEqual(['Draft ☃ 바둑']);
    expect(state.dirty).toBe(true);
    expect(state.canUndo).toBe(false);
    expect(source.setComment('after upgrade').ok).toBe(true);
    expect(source.undo().ok).toBe(true);
    expect<unknown>(source.createCheckpoint()).toEqual(releasedCheckpoint);
  } finally {
    source.dispose();
  }
});

test('canonical checkpoint headers round-trip under short SGF value limits', () => {
  const limits = { maxValueLength: 4 };
  const source = new RecordController({ sgf: '(;SZ[9];B[aa])(;SZ[5])', limits });
  try {
    expect(source.next().ok).toBe(true);
    const checkpoint = source.createCheckpoint();
    expect(sgf.parseSgf(checkpoint.sgf, limits).ok).toBe(false);
    expect(source.loadCheckpoint(checkpoint).ok).toBe(true);
    expect(source.createCheckpoint()).toEqual(checkpoint);
    expect(source.getState().dirty).toBe(false);

    for (const field of ['sgf', 'baselineSgf'] as const) {
      for (const invalid of ['(;CA[UTF-8]C[abcde])', '(;CA[utf-8])', '(;CA[UTF-8];CA[UTF-8])']) {
        expect(parseRecordCheckpoint({ ...checkpoint, [field]: invalid }, limits).ok).toBe(false);
      }
    }
  } finally {
    source.dispose();
  }
});

test('prepared checkpoints require the issuing controller and preserve replacement guards and baseline', async () => {
  const source = new RecordController();
  const other = new RecordController();
  try {
    const prepared = await source.prepareCheckpointAsync(releasedCheckpoint);
    if (!prepared.ok) throw Error('Checkpoint preparation failed');
    expect(source.getState().dirty).toBe(false);
    expect(other.applyCheckpoint(prepared.preview)).toEqual({ ok: false, reason: 'stale-preview' });
    source.setComment('Keep until approved');
    expect(source.applyCheckpoint(prepared.preview)).toEqual({
      ok: false,
      reason: 'unsaved-changes',
    });
    expect(source.applyCheckpoint(prepared.preview, { discardChanges: true }).ok).toBe(true);
    expect(source.applyCheckpoint(prepared.preview, { discardChanges: true })).toEqual({
      ok: false,
      reason: 'stale-preview',
    });
    expect<unknown>(source.createCheckpoint()).toEqual(releasedCheckpoint);
    expect(source.getState()).toMatchObject({ dirty: true, canUndo: false });
    const current = source.getState();
    expect(source.locateNode(current.node.id)).toEqual(releasedCheckpoint.selection);
    expect(source.locateNode('missing')).toBeNull();
    expect(source.getState()).toBe(current);
    const signal = AbortSignal.abort();
    await expect(source.prepareCheckpointAsync(releasedCheckpoint, { signal })).rejects.toBe(
      signal.reason,
    );
    const invalid = await source.prepareCheckpointAsync({
      ...releasedCheckpoint,
      baselineSgf: 'bad',
    });
    expect(invalid).toMatchObject({ ok: false, reason: 'invalid-checkpoint' });
    expect(source.getState()).toBe(current);
  } finally {
    source.dispose();
    other.dispose();
  }
});

test('validated edit SGF is reused for checkpoint and export without skipping full validation', () => {
  const source = new RecordController({ sgf: '(;SZ[9]XX[keep])(;SZ[5];B[])' });
  const original = source.createCheckpoint();
  const serializer = spyOn(sgf, 'serializeSgf');
  const parser = spyOn(sgf, 'parseSgf');
  try {
    for (let index = 0; index < 4; index++) {
      expect(source.setMarker({ x: index, y: 0 }, 'label', `한글 ] ${index}`).ok).toBe(true);
      const current = source.getState().record;
      expect(parser).toHaveBeenCalledTimes(index + 1);
      const validatedText = parser.mock.calls[index]![0];
      const state = source.getState();
      const checkpoint = source.createCheckpoint();
      expect(checkpoint.sgf).toBe(validatedText);
      expect(checkpoint.baselineSgf).toBe(original.sgf);
      const ticket = source.prepareExport();
      expect(ticket.text).toBe(validatedText);
      source.cancelExport(ticket.id);
      expect(source.getState()).toBe(state);
      expect(source.getState().dirty).toBe(true);
      // The bounded cache may evict an older baseline after export changes recency;
      // this exact working record must still be serialized only during validation.
      expect(serializer.mock.calls.filter(([record]) => record === current)).toHaveLength(1);
      expect(parser).toHaveBeenCalledTimes(index + 1);
    }
  } finally {
    parser.mockRestore();
    serializer.mockRestore();
    source.dispose();
  }
});

test('rejected edit validation preserves active checkpoint and export cache entries', () => {
  const source = new RecordController({ size: 5, limits: { maxExpandedPoints: 1 } });
  source.createCheckpoint();
  expect(source.setMarker({ x: 0, y: 0 }, 'triangle').ok).toBe(true);
  const before = source.getState();
  const checkpoint = source.createCheckpoint();
  const ticket = source.prepareExport();
  const serializer = spyOn(sgf, 'serializeSgf');
  const parser = spyOn(sgf, 'parseSgf');
  try {
    for (const x of [1, 2]) {
      const calls = parser.mock.calls.length;
      expect(source.setMarker({ x, y: 0 }, 'triangle')).toMatchObject({
        ok: false,
        reason: 'limit',
      });
      expect(parser).toHaveBeenCalledTimes(calls + 1);
      expect(source.getState()).toBe(before);
      const serialized = serializer.mock.calls.length;
      expect(source.createCheckpoint()).toEqual(checkpoint);
      const pending = source.prepareExport();
      expect(pending.text).toBe(ticket.text);
      source.cancelExport(pending.id);
      expect(serializer.mock.calls).toHaveLength(serialized);
    }
    expect(source.acknowledgeExport(ticket.id).ok).toBe(true);
    expect(source.getState().dirty).toBe(false);
  } finally {
    parser.mockRestore();
    serializer.mockRestore();
    source.dispose();
  }
});

test('checkpoint serialization keeps the active baseline hot across edits and respects baseline replacement', () => {
  const source = new RecordController({ sgf: '(;SZ[5]C[baseline]XX[keep];B[])' });
  const baseline = source.getState().record;
  const serializer = spyOn(sgf, 'serializeSgf');
  try {
    const original = source.createCheckpoint();
    for (let index = 0; index < 6; index++) {
      expect(source.setComment(`edit ${index}`).ok).toBe(true);
      const checkpoint = source.createCheckpoint();
      expect(checkpoint.baselineSgf).toBe(original.sgf);
      expect(checkpoint.sgf).toContain(`C[edit ${index}]`);
      expect(parseRecordCheckpoint(checkpoint).ok).toBe(true);
    }
    expect(serializer.mock.calls.filter(([record]) => record === baseline)).toHaveLength(1);
    const serialized = serializer.mock.calls.length;
    expect(source.next().ok).toBe(true);
    expect(source.createCheckpoint().selection.path).toEqual([0]);
    expect(source.previous().ok).toBe(true);
    source.createCheckpoint();
    expect(serializer.mock.calls).toHaveLength(serialized);

    const ticket = source.prepareExport();
    expect(source.setComment('later').ok).toBe(true);
    expect(source.acknowledgeExport(ticket.id).ok).toBe(true);
    const changedBaseline = source.createCheckpoint();
    expect(changedBaseline.baselineSgf).toBe(ticket.text);
    expect(changedBaseline.sgf).toContain('C[later]');
    expect(source.undo().ok).toBe(true);
    const undone = source.createCheckpoint();
    expect(undone.sgf).toBe(undone.baselineSgf);
    expect(source.redo().ok).toBe(true);
    expect(source.createCheckpoint()).toEqual(changedBaseline);
    expect(source.loadSgf('(;SZ[9]C[import])', { discardChanges: true }).ok).toBe(true);
    const imported = source.createCheckpoint();
    expect(imported.sgf).toContain('C[import]');
    expect(imported.baselineSgf).toBe(imported.sgf);
    expect(source.loadCheckpoint(changedBaseline, { discardChanges: true }).ok).toBe(true);
    expect(source.createCheckpoint()).toEqual(changedBaseline);
  } finally {
    serializer.mockRestore();
    source.dispose();
  }
  expect(() => source.createCheckpoint()).toThrow('disposed');
});

test('checkpoint resumes a collection branch, annotations, unknown data, rules and export baseline', () => {
  const source = new RecordController({
    sgf: '(;SZ[5]XX[keep])(;SZ[9];B[aa](;W[bb])(;W[cc]C[original]))',
    rules: { ko: 'situational-superko', passStones: true },
  });
  source.goTo(source.getState().record.games[1]!.children[0]!.children[1]!.id);
  source.setComment('unfinished 한국어');
  source.addStroke([
    { x: 1.5, y: 2 },
    { x: 3, y: 4 },
  ]);
  const before = source.getState();
  const checkpoint = source.createCheckpoint();
  expect(source.getState()).toBe(before);
  expect(checkpoint.selection).toEqual({ gameIndex: 1, path: [0, 1] });
  expect(Object.isFrozen(checkpoint.selection.path)).toBe(true);
  expect(Object.isFrozen(CHECKPOINT_SCHEMA.properties.rules)).toBe(true);
  const restored = new RecordController();
  expect(restored.loadCheckpoint(JSON.parse(JSON.stringify(checkpoint))).ok).toBe(true);
  const state = restored.getState();
  expect(state.gameIndex).toBe(1);
  expect(state.node.properties.C).toEqual(['unfinished 한국어']);
  expect(state.strokes[0]?.points[0]?.x).toBe(1.5);
  expect(state.record.games[0]?.properties.XX).toEqual(['keep']);
  expect(state.position.rules).toEqual(before.position.rules);
  expect(state.position.board).toEqual(before.position.board);
  expect(state.dirty).toBe(true);
  expect(state.canUndo).toBe(false);
  expect(state.recordGeneration).toBe(1);
  restored.clearStrokes();
  restored.setComment('original');
  expect(restored.getState().dirty).toBe(false);
  restored.setComment('later');
  restored.undo();
  expect(restored.getState().dirty).toBe(false);
  source.dispose();
  restored.dispose();
});

test('checkpoints retain the acknowledged ticket baseline even after newer edits', () => {
  const source = new RecordController({ sgf: '(;SZ[5]C[import])' });
  source.setComment('downloaded');
  const ticket = source.prepareExport();
  source.setComment('later');
  source.acknowledgeExport(ticket.id);
  const restored = new RecordController();
  restored.loadCheckpoint(source.createCheckpoint());
  expect(restored.getState().dirty).toBe(true);
  restored.setComment('downloaded');
  expect(restored.getState().dirty).toBe(false);
  restored.setComment('import');
  expect(restored.getState().dirty).toBe(true);
  const exportTicket = restored.prepareExport();
  restored.acknowledgeExport(exportTicket.id);
  const clean = source.createCheckpoint();
  const pending = source.prepareExport();
  expect(source.loadCheckpoint(restored.createCheckpoint(), { discardChanges: true }).ok).toBe(
    true,
  );
  expect(source.getState().dirty).toBe(false);
  expect(source.acknowledgeExport(pending.id).ok).toBe(false);
  expect(clean.sgf).toContain('C[later]');
  source.dispose();
  restored.dispose();
});

test('broader host SGF limits cannot emit an unrestorable checkpoint envelope', () => {
  const controller = new RecordController({
    sgf: '(;SZ[5]C[' + 'x'.repeat(5 * 1024 * 1024 + 1) + '])',
    limits: { maxBytes: 6 * 1024 * 1024, maxValueLength: 6 * 1024 * 1024 },
  });
  const before = controller.getState();
  expect(() => controller.createCheckpoint()).toThrow(RangeError);
  expect(controller.getState()).toBe(before);
  expect(controller.prepareExport().text.length).toBeGreaterThan(5 * 1024 * 1024);
  controller.dispose();
});

test('bad, future, oversized or guarded recovery preserves state, history and tickets', () => {
  const source = new RecordController({ size: 5 });
  const valid = source.createCheckpoint();
  source.beginEditGroup();
  source.setComment('first');
  const before = source.getState(),
    ticket = source.prepareExport();
  let notices = 0;
  const unsubscribe = source.subscribe(() => notices++);
  for (const input of [
    null,
    { ...valid, schemaVersion: 'banora.checkpoint/v2' },
    { ...valid, dirty: false },
    { ...valid, rules: { ...valid.rules, ko: 'unknown' } },
    { ...valid, selection: { gameIndex: 0, path: [0] } },
    { ...valid, selection: { gameIndex: 0, path: Array(1) } },
    { ...valid, sgf: 'bad' },
    { ...valid, baselineSgf: 'bad' },
    { ...valid, sgf: 'x'.repeat(5 * 1024 * 1024 + 1) },
  ]) {
    expect(source.loadCheckpoint(input, { discardChanges: true })).toMatchObject({
      ok: false,
      reason: 'invalid-checkpoint',
    });
    expect(source.getState()).toBe(before);
  }
  expect(source.loadCheckpoint(valid)).toEqual({ ok: false, reason: 'unsaved-changes' });
  expect(notices).toBe(1);
  source.setComment('second');
  source.endEditGroup();
  source.undo();
  expect(source.getState().dirty).toBe(false);
  expect(source.acknowledgeExport(ticket.id).ok).toBe(true);
  expect(source.getState().dirty).toBe(true);
  unsubscribe();
  source.dispose();
  const limited = new RecordController({ size: 5, limits: { maxNodes: 1 } });
  expect(limited.loadCheckpoint({ ...valid, baselineSgf: '(;SZ[5];B[aa])' }).ok).toBe(false);
  expect(limited.getState().recordGeneration).toBe(0);
  limited.dispose();
});

test('long checkpoint locations retain superko replay and independently owned input', () => {
  const source = new RecordController({
    sgf: '(;SZ[5]AW[bb][ac][cc][bd]AB[ab][ba][cb];B[bc]' + ';W[];B[]'.repeat(80) + ')',
    rules: { ko: 'positional-superko' },
  });
  for (let i = 0; i < 161; i++) expect(source.next().ok).toBe(true);
  const input = JSON.parse(JSON.stringify(source.createCheckpoint()));
  const parsed = parseRecordCheckpoint(input);
  expect(parsed.ok).toBe(true);
  input.rules.ko = 'none';
  input.selection.path[0] = 999;
  if (!parsed.ok) throw Error('Expected checkpoint');
  expect(parsed.value.rules.ko).toBe('positional-superko');
  expect(parsed.value.selection.path[0]).toBe(0);
  const restored = new RecordController();
  restored.loadCheckpoint(parsed.value);
  expect(restored.getState().position.moveNumber).toBe(161);
  expect(restored.play({ x: 1, y: 1 })).toEqual({ ok: false, reason: 'superko' });
  expect(restored.getState().dirty).toBe(false);
  restored.dispose();
  source.dispose();
});

test('automation can emit and resume checkpoints without silently overriding their input', () => {
  const created = executeAutomation({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    size: 5,
    includeCheckpoint: true,
    operations: [
      { op: 'play', point: { x: 2, y: 2 } },
      { op: 'comment', text: 'draft' },
    ],
  });
  if (!created.ok || created.kind !== 'record' || !created.checkpoint)
    throw Error('Expected checkpoint output');
  const resumed = executeAutomation({
    schemaVersion: 'banora.automation/v1',
    kind: 'record',
    checkpoint: created.checkpoint,
    includeCheckpoint: true,
    operations: [{ op: 'comment', text: 'resumed' }],
  });
  if (!resumed.ok || resumed.kind !== 'record') throw Error('Expected resumed record');
  expect(resumed.snapshot.stones[12]).toBe('black');
  expect(resumed.selected.properties.C).toEqual(['resumed']);
  expect(resumed.history.dirty).toBe(true);
  expect(resumed.checkpoint?.baselineSgf).toBe(created.checkpoint.baselineSgf);
  for (const conflict of [
    { sgf: '(;SZ[5])' },
    { size: 5 },
    { profile: 'aga-area' },
    { selection: { gameIndex: 0, path: [] } },
  ]) {
    expect(
      executeAutomation({
        schemaVersion: 'banora.automation/v1',
        kind: 'record',
        checkpoint: created.checkpoint,
        ...conflict,
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid-request' } });
  }
  expect(
    executeAutomation({
      schemaVersion: 'banora.automation/v1',
      kind: 'record',
      checkpoint: { ...created.checkpoint, baselineSgf: 'bad' },
    }),
  ).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
});

test('locating many study positions scans a wide sibling list only once', () => {
  const source = new RecordController({ sgf: '(;SZ[9]' + '(;B[])'.repeat(4096) + ')' });
  try {
    const { record, node } = source.getState();
    const index = indexRecord(record);
    let reads = 0;
    const children = new Proxy(node.children, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    index.nodes.set(node.id, { ...node, children });
    const nav = new RecordNavigation(index);
    expect(nav.locate(node.children[1]!.id)?.path).toEqual([1]);
    expect(reads).toBeLessThanOrEqual(2);
    for (let i = 4095; i >= 4064; i--) expect(nav.locate(node.children[i]!.id)?.path).toEqual([i]);
    expect(reads).toBeLessThanOrEqual(4096);
  } finally {
    source.dispose();
  }
});

test('wide study locators follow edits, reorder, removal and undo across games', () => {
  const source = new RecordController({ sgf: '(;SZ[9])(;SZ[9];B[aa]' + '(;W[])'.repeat(64) + ')' });
  try {
    const root = source.getState().record.games[1]!;
    const child = root.children[0]!.children[63]!;
    const original = source.locateNode(child.id)!;
    expect(original).toEqual({ gameIndex: 1, path: [0, 63] });
    expect(source.goTo(child.id).ok).toBe(true);
    expect(source.setComment('kept').ok).toBe(true);
    expect(source.locateNode(child.id)).toEqual(original);
    expect(source.reorderBranch(child.id, 0).ok).toBe(true);
    expect(source.locateNode(child.id)).toEqual(source.createCheckpoint().selection);
    expect(source.locateNode(child.id)?.path).toEqual([0, 0]);
    expect(source.removeBranch(child.id).ok).toBe(true);
    expect(source.locateNode(child.id)).toBeNull();
    expect(source.undo().ok).toBe(true);
    expect(source.locateNode(child.id)?.path).toEqual([0, 0]);
    expect(source.undo().ok).toBe(true);
    expect(source.locateNode(child.id)).toEqual(original);
    expect(original.path).toEqual([0, 63]);
  } finally {
    source.dispose();
  }
});
