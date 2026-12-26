import { expect, test } from 'bun:test';
import { TabResearch } from '../examples/studio/tab-research.js';
import { StudioWorkspace } from '../examples/studio/workspace.js';
import { createPositionIndex, encodePositionIndex } from '@0disoft/banora/record-search';
test('tab indexes reuse only the same owner and preserve edit replay semantics', async () => {
  const workspace = new StudioWorkspace(),
    cache = new TabResearch(workspace);
  const signal = new AbortController().signal;
  const a = workspace.active;
  try {
    a.controller.play(null);
    const first = await cache.update(signal);
    const b = workspace.add();
    const second = await cache.update(signal);
    expect(second.index).not.toBe(first.index);
    workspace.select(a.id);
    const again = await cache.update(signal);
    expect(again.index).toBe(first.index);
    expect(again.replayed).toBe(0);
    a.controller.setComment('note');
    expect((await cache.update(signal)).index).toBe(first.index);
    a.controller.play(null);
    const edited = await cache.update(signal);
    expect(edited.replayed).toBe(1);
    expect(encodePositionIndex(edited.index)).toEqual(
      encodePositionIndex(createPositionIndex(a.controller.getState().record)),
    );
    const pending = cache.update(signal);
    workspace.select(b.id);
    await expect(pending).rejects.toThrow('Stale');
    expect((await cache.update(signal)).index).toBe(second.index);
    expect(
      b.controller.loadCheckpoint(b.controller.createCheckpoint(), { discardChanges: true }).ok,
    ).toBe(true);
    expect((await cache.update(signal)).index).not.toBe(second.index);
    expect(workspace.close(a.id, true)).toBe(true);
    const abort = new AbortController();
    abort.abort();
    await expect(cache.update(abort.signal)).rejects.toThrow();
  } finally {
    cache.dispose();
    workspace.dispose();
  }
});
test('the fifth small record evicts the least recently searched board', async () => {
  const ws = new StudioWorkspace(),
    cache = new TabResearch(ws),
    signal = new AbortController().signal;
  try {
    const a = ws.active,
      first = await cache.update(signal);
    const b = ws.add(),
      second = await cache.update(signal);
    for (let i = 0; i < 2; i++) {
      ws.add();
      await cache.update(signal);
    }
    ws.select(a.id);
    await cache.update(signal);
    ws.add();
    await cache.update(signal);
    ws.select(a.id);
    expect((await cache.update(signal)).index).toBe(first.index);
    ws.select(b.id);
    expect((await cache.update(signal)).index).not.toBe(second.index);
  } finally {
    cache.dispose();
    ws.dispose();
  }
});
