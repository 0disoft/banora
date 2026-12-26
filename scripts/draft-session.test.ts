import { DraftHistory, verifiedHistory } from '../examples/studio/draft-history.js';
import { DocumentSession } from '@0disoft/banora/automation';
import { expect, spyOn, test } from 'bun:test';
import { RecordController } from '@0disoft/banora/controller';
import { DraftAutosave } from '../examples/studio/draft-session.js';
import { DraftError } from '../examples/studio/draft-store.js';
import type { StudioDraft } from '../examples/studio/draft-store.js';
import { StudioWorkspace } from '../examples/studio/workspace.js';
import { TestScheduler } from './test-scheduler.js';

for (const action of ['switch', 'close'] as const)
  test(`explicit ${action} captures edits before the autosave observer receives them`, async () => {
    const workspace = new StudioWorkspace();
    const first = workspace.active;
    const second = workspace.add(9);
    workspace.select(first.id);
    const scheduler = new TestScheduler();
    const saved: StudioDraft[] = [];
    let armed = false;
    let closing: Promise<void> | undefined;
    let autosave: DraftAutosave;
    let sequence = 0;
    const stop = workspace.controller.subscribe((state) => {
      if (!armed || !state.dirty) return;
      armed = false;
      if (action === 'switch') workspace.select(second.id);
      else closing = autosave.close();
    });
    autosave = new DraftAutosave(
      workspace.controller,
      () => workspace.active.filename,
      {
        save: async (draft) => {
          saved.push(draft);
        },
      },
      true,
      () => {},
      { ownerKey: () => workspace.active.draftOwner },
      { now: () => 1234, createId: () => `capture-${++sequence}`, scheduler },
    );
    const stopSwitch = workspace.beforeSwitch(() => {
      void autosave.flush();
    });
    try {
      armed = true;
      expect(workspace.controller.setComment('Latest outgoing edit').ok).toBe(true);
      await (closing ?? autosave.idle());
      expect(saved).toHaveLength(1);
      expect(saved[0]!.filename).toBe(first.filename);
      expect(saved[0]!.checkpoint.sgf).toContain('Latest outgoing edit');
      expect(saved[0]!.revision).toBe(1);
      if (action === 'switch') {
        scheduler.advance(500);
        await autosave.idle();
        expect(saved).toHaveLength(2);
        expect(saved[1]!.filename).toBe(second.filename);
        expect(saved[1]!.id).not.toBe(saved[0]!.id);
        expect(saved[1]!.checkpoint.sgf).toContain('SZ[9]');
        expect(saved[1]!.checkpoint.sgf).not.toContain('Latest outgoing edit');
      } else {
        scheduler.advance(500);
        expect(saved).toHaveLength(1);
        expect(scheduler.pending).toBe(0);
      }
    } finally {
      stop();
      stopSwitch();
      await autosave.close();
      workspace.dispose();
    }
  });

for (const channel of ['workspace', 'controller'] as const)
  test(`${channel} listener failure cannot suppress a committed edit's autosave`, async () => {
    const workspace = new StudioWorkspace();
    const scheduler = new TestScheduler();
    const saved: StudioDraft[] = [];
    const logs = spyOn(console, 'error').mockImplementation(() => {});
    let armed = false;
    const listener = () => {
      if (armed) throw Error('Private observer failure');
    };
    const stop =
      channel === 'workspace'
        ? workspace.subscribe(listener)
        : workspace.controller.subscribe(listener);
    const autosave = new DraftAutosave(
      workspace.controller,
      () => workspace.active.filename,
      {
        save: async (draft) => {
          saved.push(draft);
        },
      },
      true,
      () => {},
      undefined,
      { now: () => 1234, createId: () => 'observer-test', scheduler },
    );
    try {
      armed = true;
      expect(workspace.controller.setComment('Must reach autosave').ok).toBe(true);
      scheduler.advance(500);
      await autosave.idle();
      expect(saved).toHaveLength(1);
      expect(saved[0]!.checkpoint.sgf).toContain('Must reach autosave');
      expect(autosave.getStatus()).toBe('saved');
      expect(logs.mock.calls).toEqual([
        [`Banora workspace ${channel === 'workspace' ? 'change' : 'state'} listener failed`],
      ]);
    } finally {
      stop();
      await autosave.close();
      workspace.dispose();
      logs.mockRestore();
    }
  });

test('debounce boundaries and status failures preserve actual saves and committed revisions', async () => {
  const controller = new RecordController({ size: 9 });
  const scheduler = new TestScheduler();
  const logs = spyOn(console, 'error').mockImplementation(() => {});
  const saved: StudioDraft[] = [];
  const statuses: string[] = [];
  const autosave = new DraftAutosave(
    controller,
    () => 'draft.sgf',
    {
      save: async (draft) => {
        saved.push(draft);
      },
    },
    true,
    (status) => {
      statuses.push(status);
      throw Error('private UI exception');
    },
    undefined,
    { now: () => 1234, createId: () => 'test-owner', scheduler },
  );
  try {
    controller.setComment('first');
    scheduler.advance(499);
    expect(saved).toHaveLength(0);
    controller.setComment('latest');
    scheduler.advance(499);
    expect(saved).toHaveLength(0);
    scheduler.advance(1);
    await autosave.idle();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id: 'test-owner', updatedAt: 1234, revision: 1 });
    expect(saved[0]!.checkpoint.sgf).toContain('latest');
    expect(autosave.getStatus()).toBe('saved');
    expect(statuses).toEqual(['saving', 'saved']);
    controller.setComment('close flush');
    await autosave.close();
    expect(saved[1]!.revision).toBe(2);
    expect(saved[1]!.checkpoint.sgf).toContain('close flush');
    expect(scheduler.pending).toBe(0);
    scheduler.advance(501);
    expect(saved).toHaveLength(2);
    expect(
      logs.mock.calls.every(
        (call) => call.length === 1 && call[0] === 'Banora autosave status listener failed',
      ),
    ).toBe(true);
    expect(controller.getState().dirty).toBe(true);
  } finally {
    await autosave.close();
    logs.mockRestore();
    controller.dispose();
  }
});

for (const firstStatus of ['saved', 'quota'] as const)
  test(`autosave drains checkpoints queued after ${firstStatus} before completing close or retry`, async () => {
    const controller = new RecordController({ size: 5 });
    const calls: { draft: StudioDraft; expected: number }[] = [];
    let closing: Promise<void> | undefined;
    let release = () => {};
    const autosave = new DraftAutosave(
      controller,
      () => 'draft.sgf',
      {
        save(draft, expected) {
          calls.push({ draft, expected });
          if (calls.length === 2)
            return new Promise<void>((resolve) => {
              release = resolve;
            });
          return calls.length === 1 && firstStatus === 'quota'
            ? Promise.reject(new DraftError('quota'))
            : Promise.resolve();
        },
      },
      true,
      (status) => {
        if (status !== firstStatus || calls.length !== 1) return;
        queueMicrotask(() => {
          if (firstStatus === 'saved') {
            controller.setComment('latest before closing');
            closing = autosave.close();
          } else autosave.retry();
        });
      },
    );
    try {
      controller.setComment('first');
      let finished = false;
      const running = autosave.flush().then(() => {
        finished = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(calls).toHaveLength(2);
      expect(finished).toBe(false);
      release();
      await running;
      await closing;
      await autosave.idle();
      expect(calls).toHaveLength(2);
      expect(calls[1]!.expected).toBe(firstStatus === 'saved' ? 1 : 0);
      expect(calls[1]!.draft.revision).toBe(firstStatus === 'saved' ? 2 : 1);
      expect(calls[1]!.draft.id).toBe(calls[0]!.draft.id);
      expect(calls[1]!.draft.checkpoint.sgf).toContain(
        firstStatus === 'saved' ? 'latest before closing' : 'C[first]',
      );
      expect(autosave.getStatus()).toBe('saved');
    } finally {
      release();
      await autosave.close();
      controller.dispose();
    }
  });

for (const firstWrite of ['saved', 'failed'] as const)
  test(`capture failure during close preserves queued work after a ${firstWrite} first write`, async () => {
    const controller = new RecordController({ size: 5 });
    const scheduler = new TestScheduler();
    const calls: { draft: StudioDraft; expected: number }[] = [];
    const committed: StudioDraft[] = [];
    const statuses: string[] = [];
    let storeClosed = false;
    let blockedWrites = 0;
    let release = () => {};
    const first = new Promise<void>((resolve) => {
      release = resolve;
    });
    const autosave = new DraftAutosave(
      controller,
      () => 'draft.sgf',
      {
        async save(draft, expected) {
          calls.push({ draft, expected });
          if (storeClosed) {
            blockedWrites++;
            throw new DraftError('unavailable');
          }
          if (calls.length === 1) {
            await first;
            if (firstWrite === 'failed') throw new DraftError('quota');
          }
          committed.push(draft);
        },
      },
      true,
      (status) => statuses.push(status),
      undefined,
      { scheduler },
    );
    controller.setComment('first valid checkpoint');
    const running = autosave.flush();
    controller.setComment('second valid checkpoint');
    void autosave.flush();
    controller.setComment('uncaptured latest edit');
    const capture = spyOn(controller, 'createCheckpoint').mockImplementation(() => {
      throw Error('Checkpoint capture failed');
    });
    try {
      // This mirrors recovery-controls: close the store only after autosave closes.
      const closing = autosave.close().finally(() => {
        storeClosed = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      const closedBeforeWriteFinished = storeClosed;
      release();
      await Promise.all([running, closing]);
      expect(closedBeforeWriteFinished).toBe(false);
      expect(blockedWrites).toBe(0);
      expect(calls).toHaveLength(2);
      expect(committed).toHaveLength(firstWrite === 'saved' ? 2 : 1);
      expect(committed.at(-1)!.checkpoint.sgf).toContain('second valid checkpoint');
      expect(calls[1]!.expected).toBe(firstWrite === 'saved' ? 1 : 0);
      expect(calls[1]!.draft.revision).toBe(firstWrite === 'saved' ? 2 : 1);
      expect(autosave.getStatus()).toBe('invalid');
      expect(statuses).not.toContain('saved');
      expect(controller.getState().node.properties.C).toEqual(['uncaptured latest edit']);
      expect(controller.getState().dirty).toBe(true);
      expect(scheduler.pending).toBe(0);
      scheduler.advance(1000);
      expect(calls).toHaveLength(2);
    } finally {
      release();
      capture.mockRestore();
      await autosave.close();
      await autosave.idle();
      controller.dispose();
    }
  });

test('failed capture flush waits for existing work and permits explicit retry afterward', async () => {
  const controller = new RecordController({ size: 5 });
  const scheduler = new TestScheduler();
  const saved: StudioDraft[] = [];
  let release = () => {};
  const autosave = new DraftAutosave(
    controller,
    () => 'draft.sgf',
    {
      async save(draft) {
        saved.push(draft);
        if (saved.length === 1)
          await new Promise<void>((resolve) => {
            release = resolve;
          });
      },
    },
    true,
    () => {},
    undefined,
    { scheduler },
  );
  controller.setComment('accepted');
  const running = autosave.flush();
  controller.setComment('retry this edit');
  const capture = spyOn(controller, 'createCheckpoint').mockImplementation(() => {
    throw Error('Checkpoint capture failed');
  });
  try {
    let flushed = false;
    const failedFlush = autosave.flush().then(() => {
      flushed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const flushedBeforeWriteFinished = flushed;
    release();
    await Promise.all([running, failedFlush]);
    expect(flushedBeforeWriteFinished).toBe(false);
    expect(autosave.getStatus()).toBe('invalid');
    expect(saved).toHaveLength(1);
    // With no work pending, capture failure still completes and reports invalid.
    await autosave.flush();
    expect(saved).toHaveLength(1);
    expect(autosave.getStatus()).toBe('invalid');
    capture.mockRestore();
    autosave.retry();
    await autosave.idle();
    expect(saved).toHaveLength(2);
    expect(saved[1]!.revision).toBe(2);
    expect(saved[1]!.checkpoint.sgf).toContain('retry this edit');
    expect(autosave.getStatus()).toBe('saved');
  } finally {
    release();
    capture.mockRestore();
    await autosave.close();
    controller.dispose();
  }
});

test('rapid board switches preserve every queued draft and reuse each board revision', async () => {
  const workspace = new StudioWorkspace();
  const calls: { draft: StudioDraft; expected: number; resolve(): void }[] = [];
  const autosave = new DraftAutosave(
    workspace.controller,
    () => workspace.active.filename,
    {
      save: (draft, expected) =>
        new Promise<void>((resolve) => calls.push({ draft, expected, resolve })),
    },
    true,
    () => {},
    { ownerKey: () => workspace.active.draftOwner },
  );
  workspace.beforeSwitch(() => {
    void autosave.flush();
  });
  const first = workspace.active.id;
  workspace.controller.setComment('first');
  workspace.add(13);
  workspace.controller.setComment('second');
  workspace.add(9);
  workspace.controller.setComment('third');
  const running = autosave.flush();
  expect(calls).toHaveLength(1);
  calls[0]!.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(calls[1]!.draft.checkpoint.sgf).toContain('second');
  calls[1]!.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(calls[2]!.draft.checkpoint.sgf).toContain('third');
  calls[2]!.resolve();
  await running;
  workspace.select(first);
  workspace.controller.setComment('first revised');
  const revised = autosave.flush();
  expect(calls[3]!.draft.id).toBe(calls[0]!.draft.id);
  expect(calls[3]!.expected).toBe(1);
  calls[3]!.resolve();
  await revised;
  await autosave.close();
  workspace.dispose();
});

test('serial draft saves isolate replaced records and never report an old completion as current', async () => {
  const controller = new RecordController({ size: 5 });
  const calls: { draft: StudioDraft; expected: number; resolve(): void }[] = [];
  const statuses: string[] = [];
  const autosave = new DraftAutosave(
    controller,
    () => 'draft.sgf',
    {
      save(draft, expected) {
        return new Promise<void>((resolve) => calls.push({ draft, expected, resolve }));
      },
    },
    true,
    (value) => statuses.push(value),
  );
  controller.setComment('old');
  const old = autosave.flush();
  expect(calls).toHaveLength(1);
  controller.loadSgf('(;SZ[9]C[new])', { discardChanges: true });
  const newer = autosave.flush();
  expect(calls).toHaveLength(1);
  calls[0]!.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(calls).toHaveLength(2);
  expect(calls[1]!.draft.id).not.toBe(calls[0]!.draft.id);
  expect(calls[1]!.expected).toBe(0);
  expect(autosave.getStatus()).toBe('saving');
  calls[1]!.resolve();
  await Promise.all([old, newer]);
  expect(autosave.getStatus()).toBe('saved');
  expect(controller.getState().dirty).toBe(false);
  await autosave.close();
  expect(calls).toHaveLength(2);
  controller.dispose();
});
test('queued saves advance actual revisions, and disabling prevents queued work or false success', async () => {
  const controller = new RecordController({ size: 5 });
  const calls: { draft: StudioDraft; expected: number; resolve(): void }[] = [];
  const autosave = new DraftAutosave(
    controller,
    () => 'draft.sgf',
    {
      save(draft, expected) {
        return new Promise<void>((resolve) => calls.push({ draft, expected, resolve }));
      },
    },
    true,
    () => {},
  );
  controller.setComment('first');
  const running = autosave.flush();
  controller.setComment('second');
  void autosave.flush();
  calls[0]!.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(calls[1]!.expected).toBe(1);
  expect(calls[1]!.draft.revision).toBe(2);
  expect(calls[1]!.draft.checkpoint.sgf).toContain('C[second]');
  controller.setComment('third');
  void autosave.flush();
  autosave.setEnabled(false);
  calls[1]!.resolve();
  await running;
  expect(calls).toHaveLength(2);
  expect(autosave.getStatus()).toBe('off');
  expect(controller.getState().dirty).toBe(true);
  await autosave.close();
  controller.dispose();
});
test('draft failures are actionable and retry is explicit; unchanged initialization stays ephemeral', async () => {
  const controller = new RecordController({ size: 5 });
  let count = 0;
  const autosave = new DraftAutosave(
    controller,
    () => 'draft.sgf',
    {
      save() {
        count++;
        return count === 1 ? Promise.reject(new DraftError('quota')) : Promise.resolve();
      },
    },
    true,
    () => {},
  );
  await autosave.flush();
  expect(count).toBe(0);
  controller.setComment('unsaved');
  await autosave.flush();
  expect(autosave.getStatus()).toBe('quota');
  await autosave.flush();
  expect(count).toBe(1);
  autosave.retry();
  await autosave.idle();
  expect(autosave.getStatus()).toBe('saved');
  expect(controller.getState().dirty).toBe(true);
  await autosave.close();
  expect(count).toBe(2);
  controller.dispose();
});

test('a queued history stays paired with the outgoing board and stale completion cannot publish success', async () => {
  const ws = new StudioWorkspace(),
    a = ws.active,
    histories = new DraftHistory();
  histories.enable(a, true);
  const saved: string[] = [];
  let finish!: () => void;
  const first = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const auto = new DraftAutosave(
    ws.controller,
    () => ws.active.filename,
    {
      async save(draft, expected, _study, history) {
        saved.push(draft.id);
        if (saved.length === 1) {
          expect(expected).toBe(0);
          expect(history?.revisions).toHaveLength(1);
          expect(verifiedHistory(history, draft.checkpoint).exportLegacy().sgf).toContain('C[A]');
          await first;
        } else expect(history).toBeUndefined();
      },
    },
    true,
    () => {},
    { ownerKey: () => ws.active.draftOwner, captureHistory: () => histories.capture(ws.active) },
  );
  const stop = ws.beforeSwitch(() => {
    void auto.flush();
  });
  try {
    a.controller.setComment('A');
    const b = ws.add(9);
    expect(histories.enabled(b)).toBe(false);
    b.controller.setComment('B');
    const done = auto.flush();
    expect(auto.getStatus()).toBe('saving');
    finish();
    await done;
    expect(new Set(saved).size).toBe(2);
    expect(auto.getStatus()).toBe('saved');
    ws.select(a.id);
    expect(histories.entry(a).save().revisions).toHaveLength(1);
    expect(
      a.controller.loadCheckpoint(b.controller.createCheckpoint(), { discardChanges: true }).ok,
    ).toBe(true);
    expect(histories.enabled(a)).toBe(false);
    expect(histories.capture(a)).toBeUndefined();
  } finally {
    finish();
    stop();
    await auto.close();
    ws.dispose();
  }
});
test('a restored history keeps a sibling, selected branch and redo, rejecting mismatched heads', () => {
  const ws = new StudioWorkspace(),
    board = ws.active,
    owner = new DraftHistory();
  const session = DocumentSession.fromSgf('(;SZ[9](;B[aa])(;B[bb]))');
  const root = session.getSnapshot(),
    branch = root.reference({ gameIndex: 0, path: [1] })!;
  session.transact({
    baseRevision: root.revisionId,
    transactionId: 'sibling',
    operations: [{ op: 'comment', text: 'first' }],
  });
  session.undo();
  session.transact({
    baseRevision: root.revisionId,
    transactionId: 'select',
    operations: [{ op: 'select', target: branch }],
  });
  session.transact({
    baseRevision: session.getSnapshot().revisionId,
    transactionId: 'future',
    operations: [{ op: 'comment', text: 'redo' }],
  });
  session.undo();
  const checkpoint = session.exportLegacy();
  expect(board.controller.loadCheckpoint(checkpoint, { discardChanges: true }).ok).toBe(true);
  owner.attach(board, session, true);
  const history = owner.capture(board);
  expect(() => verifiedHistory(history, new RecordController().createCheckpoint())).toThrow();
  const restored = verifiedHistory(history, checkpoint);
  expect(restored.listRevisions()).toHaveLength(4);
  expect(restored.getSnapshot().selection).toEqual(branch);
  expect(restored.redo()).toBe(true);
  expect(restored.getSnapshot().getNode(branch)?.C).toEqual(['redo']);
  owner.enable(board, false);
  expect(owner.capture(board)).toBeUndefined();
  ws.dispose();
});
