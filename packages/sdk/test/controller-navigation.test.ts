import { expect, spyOn, test } from 'bun:test';
import { RecordController } from '../src/controller.js';
import * as runtime from '../src/record-runtime.js';
import type { SgfNode } from '../src/sgf.js';

function line(root: SgfNode) {
  const ids: string[] = [];
  let node: SgfNode | undefined = root;
  while (node) {
    ids.push(node.id);
    node = node.children[0];
  }
  return ids;
}

test('prepare and navigate agree with synchronous rules and notify only on selection', async () => {
  const sgf = '(;SZ[9]AB[ab][ba][cb]AW[bb];B[bc];W[];PL[B]AB[ee]MN[40];B[dd];W[tt])';
  for (const ko of ['simple', 'positional-superko', 'situational-superko'] as const) {
    const rules = { ko, passStones: true };
    const c = new RecordController({ sgf, rules }),
      reference = new RecordController({ sgf, rules });
    try {
      const root = c.getState(),
        id = line(root.node).at(-1)!;
      const events: string[] = [];
      c.subscribe((s) => events.push(s.node.id));
      const prepared = await c.preparePositionAsync(id);
      if (!prepared) throw Error('Missing prepared position');
      expect(prepared).toEqual(reference.inspectNode(id)!.position);
      expect(c.getState()).toBe(root);
      expect(events).toEqual([root.node.id]);
      expect(await c.goToAsync(id)).toEqual({ ok: true });
      expect(c.getState().position).toBe(prepared);
      expect(c.getState().position.moveNumber).toBe(42);
      expect(c.getState().canUndo).toBe(false);
      expect(c.getState().dirty).toBe(false);
      expect(await c.preparePositionAsync('missing')).toBeNull();
      expect(await c.goToAsync('missing')).toEqual({ ok: false, reason: 'node-not-found' });
      expect(events).toEqual([root.node.id, id]);
    } finally {
      c.dispose();
      reference.dispose();
    }
  }
});

test('cancellation, supersession, edit, replacement and disposal cannot publish a late cursor', async () => {
  const sgf = '(;SZ[9];B[aa];W[bb])';
  const c = new RecordController({ sgf });
  const root = c.getState();
  const [, a, b] = line(root.node);
  if (!a || !b) throw Error('missing moves');
  const stale = { ok: false, reason: 'stale-preview' } as const;
  const abort = new AbortController();
  const first = c.goToAsync(b, { signal: abort.signal });
  abort.abort(Error('stop'));
  await expect(first).rejects.toThrow('stop');
  await expect(c.preparePositionAsync(a, { signal: abort.signal })).rejects.toThrow('stop');
  expect(c.getState()).toBe(root);
  const pending = c.goToAsync(b);
  expect(await c.goToAsync(a)).toEqual({ ok: true });
  expect(await pending).toEqual(stale);
  expect(c.getState().node.id).toBe(a);
  const same = c.goToAsync(b);
  c.goTo(a);
  expect(await same).toEqual(stale);
  const writing = c.goToAsync(b);
  c.setComment('retain');
  expect(await writing).toEqual(stale);
  expect(c.getState().node.properties.C).toEqual(['retain']);
  const preparing = c.preparePositionAsync(b),
    replacing = c.goToAsync(b);
  expect(c.loadSgf(sgf, { discardChanges: true }).ok).toBe(true);
  expect(await preparing).toBeNull();
  expect(await replacing).toEqual(stale);
  expect(c.getState().position.moveNumber).toBe(0);
  const closing = c.goToAsync(b);
  c.dispose();
  expect(await closing).toEqual(stale);
});

test('large preparation yields, stops early and preserves distant anchors on a fresh traversal', async () => {
  const c = new RecordController({ sgf: '(;SZ[5]' + ';B[];W[]'.repeat(10000) + ')' });
  const root = c.getState(),
    ids = line(root.node),
    last = ids.at(-1)!;
  const replay = spyOn(runtime, 'applyRecordNode');
  try {
    const abort = new AbortController();
    const moving = c.goToAsync(last, { signal: abort.signal });
    expect(replay.mock.calls.length).toBeLessThan(20000);
    abort.abort(Error('stop'));
    await expect(moving).rejects.toThrow('stop');
    expect(c.getState()).toBe(root);
    expect((await c.goToAsync(last)).ok).toBe(true);
    expect(c.getState().position.moveNumber).toBe(20000);
    replay.mockClear();
    expect(c.inspectNode(ids[9000]!)!.position.moveNumber).toBe(9000);
    expect(replay.mock.calls.length).toBeLessThan(1024);
  } finally {
    replay.mockRestore();
    c.dispose();
  }
});
