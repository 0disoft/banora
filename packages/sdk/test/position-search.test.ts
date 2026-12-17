import { expect, test } from 'bun:test';
import { RecordController } from '../src/controller.js';
import { createPositionIndex, createAsyncPositionIndex } from '../src/record-search.js';
import { recordNodeAt } from '../src/sgf.js';

test('every indexed board matches direct replay through capture, setup, variation, pass, MN and game boundaries', async () => {
  const c = new RecordController({
    sgf: '(;SZ[3]AB[ab][ba][cb]AW[bb];B[bc]MN[10](;W[];B[aa])(;W[bb];AE[ba]))(;SZ[4:2]AB[aa:bb];W[ca])',
  });
  try {
    const state = c.getState(),
      record = state.record;
    const index = createPositionIndex(record),
      asyncIndex = await createAsyncPositionIndex(record);
    const expected = [];
    const pending = [...record.games].reverse();
    while (pending.length) {
      const node = pending.pop()!;
      const { position } = c.inspectNode(node.id)!;
      const rows = Array.from({ length: position.height }, (_, y) =>
        position.board
          .slice(y * position.width, (y + 1) * position.width)
          .map((cell) => (cell === 'black' ? 'X' : cell === 'white' ? 'O' : '.'))
          .join(''),
      );
      expected.push({ id: node.id, rows, move: position.moveNumber });
      pending.push(...[...node.children].reverse());
    }
    expect(index.size).toBe(expected.length);
    for (const { rows } of expected) {
      const same = expected.filter((row) => row.rows.join('/') === rows.join('/'));
      const session = index.search({ rows });
      expect(session.page().hits.map((h) => ({ id: h.nodeId, move: h.moveNumber }))).toEqual(
        same.map(({ id, move }) => ({ id, move })),
      );
      for (const hit of session.page().hits)
        expect(recordNodeAt(record, hit.target)?.id).toBe(hit.nodeId);
      expect((await asyncIndex.searchAsync({ rows })).page()).toEqual(session.page());
    }
    expect(c.getState()).toBe(state);
  } finally {
    c.dispose();
  }
});

test('rectangular rotations, reflection, wildcards and translated patterns count each node once', () => {
  const c = new RecordController({
    sgf: '(;SZ[3:2]AB[aa]AW[ba];B[];W[])(;SZ[5]AB[bc][bd]AW[cc][cd])',
  });
  try {
    const index = createPositionIndex(c.getState().record);
    const rows = ['XO.', '...'];
    expect(index.search({ rows }).total).toBe(3);
    expect(index.search({ rows: ['.X', '.O', '..'] }).total).toBe(0);
    expect(index.search({ rows: ['.X', '.O', '..'], rotate: true }).total).toBe(3);
    expect(index.search({ rows: ['.OX', '...'], rotate: true }).total).toBe(0);
    expect(index.search({ rows: ['.OX', '...'], reflect: true }).total).toBe(3);
    expect(index.search({ rows: ['X?', 'XO'], region: true }).total).toBe(1);
    expect(index.search({ rows: ['X.'], region: true, gameIndex: 0 }).total).toBe(0);
    expect(index.search({ rows: ['XO'], region: true, rotate: true, reflect: true }).total).toBe(4);
    const page = index.search({ rows, gameIndex: 0 }).page({ offset: 1, limit: 1 });
    expect(page).toMatchObject({
      total: 3,
      hasMore: true,
      hits: [{ moveNumber: 1, target: { gameIndex: 0, path: [0] } }],
    });
    for (const bad of [[], ['???'], ['X', '..'], ['B'], ['X'.repeat(53)]])
      expect(() => index.search({ rows: bad })).toThrow(TypeError);
    expect(() => index.search({ rows, gameIndex: 2 })).toThrow(TypeError);
  } finally {
    c.dispose();
  }
});

test('cancellation interrupts build and search without poisoning the reusable index', async () => {
  const c = new RecordController({ sgf: '(;SZ[9];B[aa]' + ';W[];B[]'.repeat(1100) + ')' });
  try {
    const record = c.getState().record;
    const stop = new AbortController();
    await expect(
      createAsyncPositionIndex(record, {
        signal: stop.signal,
        onProgress: () => stop.abort(Error('stop')),
      }),
    ).rejects.toThrow('stop');
    const index = await createAsyncPositionIndex(record);
    const scan = new AbortController();
    const rows = ['X'];
    await expect(
      index.searchAsync(
        { rows, region: true },
        { signal: scan.signal, onProgress: () => scan.abort(Error('cancel')) },
      ),
    ).rejects.toThrow('cancel');
    const pending = index.searchAsync({ rows, region: true }, { previewLimit: 1 });
    rows[0] = 'O';
    expect((await pending).total).toBe(2201);
    expect(index.search({ rows, region: true }).total).toBe(0);
  } finally {
    c.dispose();
  }
});
