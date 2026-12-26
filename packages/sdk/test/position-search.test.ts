import { expect, test } from 'bun:test';
import { RecordController } from '../src/controller.js';
import {
  selectContinuation,
  decodePositionIndex,
  encodePositionIndex,
  createPositionIndex,
  createAsyncPositionIndex,
} from '../src/record-search.js';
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
    const restored = decodePositionIndex(encodePositionIndex(index));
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
      expect(restored.search({ rows }).page()).toEqual(session.page());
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

test('position cache keeps padded v3 cells, shared passes and malformed base64 errors', () => {
  const controller = new RecordController({ sgf: '(;SZ[2]AB[aa]AW[ba];B[])' });
  try {
    const bytes = encodePositionIndex(createPositionIndex(controller.getState().record));
    const [version, rows] = JSON.parse(new TextDecoder().decode(bytes));
    expect(version).toBe(3);
    expect(rows[0][7]).toBe('CQ==');
    expect(rows[1][7]).toBeNull();
    rows[0][7] = 'CQ';
    const encode = () => new TextEncoder().encode(JSON.stringify([version, rows]));
    expect(encodePositionIndex(decodePositionIndex(encode()))).toEqual(bytes);
    rows[0][7] = 'C%==';
    expect(() => decodePositionIndex(encode())).toThrow(DOMException);
  } finally {
    controller.dispose();
  }
});

test('continuations normalize main-line moves and use only known winners', async () => {
  const c = new RecordController({
    sgf: '(;SZ[3:2]RE[B+R]AB[aa]AW[ba](;B[ca])(;B[ab];W[]))(;SZ[2:3]RE[W+0.5]AB[ba]AW[bb];B[bc])(;SZ[3:2]RE[?]AB[ca]AW[ba];B[aa])(;SZ[3:2]AB[aa]AW[ba];W[])',
  });
  try {
    const index = createPositionIndex(c.getState().record);
    const pattern = { rows: ['XO.', '...'], rotate: true, reflect: true };
    const result = index.search(pattern);
    expect(result.continuations).toEqual([
      { color: 'B', move: 'ca', samples: 3, decided: 2, wins: 1, offset: 0 },
      { color: 'W', move: 'pass', samples: 1, decided: 0, wins: 0, offset: 3 },
    ]);
    expect(index.search({ rows: ['XO'], region: true, gameIndex: 0 }).continuations).toEqual([
      { color: 'B', move: 'outside', samples: 1, decided: 1, wins: 1, offset: 0 },
    ]);
    const bytes = encodePositionIndex(index);
    const restored = await decodePositionIndex(bytes).searchAsync(pattern);
    for (const session of [result, restored]) {
      const samples = selectContinuation(session, { color: 'B', move: 'ca' });
      expect(samples.total).toBe(3);
      expect(samples.page().hits).toEqual(session.page().hits.slice(0, 3));
      expect(selectContinuation(session, { color: 'W', move: 'ca' }).total).toBe(0);
      expect(selectContinuation(session, { color: 'W', move: 'pass' }).page().hits[0]).toEqual(
        session.page().hits[3],
      );
      expect(() => selectContinuation(session, { color: 'B', move: 'invalid' })).toThrow(TypeError);
    }
    expect(restored.continuations).toEqual(result.continuations);
    expect(restored.page()).toEqual(result.page());
    expect(() => decodePositionIndex(bytes.slice(0, -1))).toThrow();
    const invalid = JSON.parse(new TextDecoder().decode(bytes));
    invalid[1][1][5] = 1;
    expect(() => decodePositionIndex(new TextEncoder().encode(JSON.stringify(invalid)))).toThrow();
  } finally {
    c.dispose();
  }
});

test('continuation paging preserves non-contiguous parent paths and independent session order', () => {
  const c = new RecordController({ sgf: '(;SZ[9]AB[aa]' + ';W[];B[]'.repeat(30) + ')' });
  try {
    const session = createPositionIndex(c.getState().record).search({ rows: ['X'], region: true });
    const samples = selectContinuation(session, { color: 'B', move: 'pass' });
    expect(samples.total).toBe(30);
    expect(samples.page({ offset: 10, limit: 10 }).hits.map((h) => h.target.path.length)).toEqual([
      21, 23, 25, 27, 29, 31, 33, 35, 37, 39,
    ]);
    expect(session.page({ offset: 10, limit: 1 }).hits[0]?.moveNumber).toBe(10);
    expect(samples.page({ offset: 30 }).hits).toEqual([]);
  } finally {
    c.dispose();
  }
});

test('continuations count signed finite result margins consistently across edits, imports and cache restores', async () => {
  const overflow = 'B+' + '9'.repeat(310);
  const c = new RecordController({
    sgf:
      '(;SZ[9];B[aa])(;SZ[9]RE[W++3];B[aa])(;SZ[9]RE[' +
      overflow +
      '];B[aa])(;SZ[9]RE[b+resign];B[aa])',
  });
  try {
    expect(c.setGameInfo({ result: 'B++0.5' }).ok).toBe(true);
    expect(c.setGameInfo({ result: overflow }).ok).toBe(false);
    expect(c.setGameInfo({ result: 'b+resign' }).ok).toBe(false);
    const record = c.getState().record;
    const index = createPositionIndex(record);
    const pattern = { rows: ['.'], region: true };
    const expected = [
      { color: 'B', move: 'aa', samples: 4, wins: 2, decided: 3, offset: 0 },
    ] as const;
    expect(index.search(pattern).continuations).toEqual(expected);
    const bytes = encodePositionIndex(index);
    expect((await decodePositionIndex(bytes).searchAsync(pattern)).continuations).toEqual(expected);
    const old = JSON.parse(new TextDecoder().decode(bytes));
    old[0] = 1;
    expect(() => decodePositionIndex(new TextEncoder().encode(JSON.stringify(old)))).toThrow();
    expect(c.undo().ok).toBe(true);
    expect(createPositionIndex(c.getState().record).search(pattern).continuations).toEqual([
      { ...expected[0], wins: 1, decided: 2 },
    ]);
  } finally {
    c.dispose();
  }
});

test('negative margins that underflow to zero cannot become recorded wins', () => {
  const tiny = '0.' + '0'.repeat(323) + '1';
  const c = new RecordController({ sgf: '(;SZ[9]RE[B+-' + tiny + '];B[aa])' });
  try {
    const state = c.getState();
    expect(c.setGameInfo({ gameName: 'Rejected', result: 'W+-' + tiny })).toEqual({
      ok: false,
      reason: 'invalid-edit',
    });
    expect(c.getState()).toBe(state);
    const index = createPositionIndex(state.record);
    const pattern = { rows: ['.'], region: true };
    const bytes = encodePositionIndex(index);
    for (const source of [index, decodePositionIndex(bytes)]) {
      expect(source.search(pattern).continuations).toEqual([
        { color: 'B', move: 'aa', samples: 1, wins: 0, decided: 0, offset: 0 },
      ]);
    }
    const old = JSON.parse(new TextDecoder().decode(bytes));
    old[0] = 2;
    expect(() => decodePositionIndex(new TextEncoder().encode(JSON.stringify(old)))).toThrow();
    for (const result of ['B+-0.00', 'B++' + tiny]) {
      expect(c.setGameInfo({ result }).ok).toBe(true);
      expect(
        createPositionIndex(c.getState().record).search(pattern).continuations?.[0]?.wins,
      ).toBe(1);
    }
  } finally {
    c.dispose();
  }
});

test('only direct main-line moves count after branch promotion, undo and redo', async () => {
  const c = new RecordController({
    sgf: '(;SZ[3]AB[aa]RE[W+R](;C[original];B[];W[bb])(;C[alternative];W[];B[cc]))',
  });
  try {
    const root = c.getState().record.games[0]!;
    const original = root.children[0]!,
      alternative = root.children[1]!;
    const pattern = { rows: ['X..', '...', '...'] };
    const before = createPositionIndex(c.getState().record).search(pattern);
    async function check(promoted: boolean) {
      const main = promoted ? alternative : original,
        side = promoted ? original : alternative;
      const record = c.getState().record;
      const index = createPositionIndex(record);
      const restored = decodePositionIndex(encodePositionIndex(index));
      for (const session of [index.search(pattern), await restored.searchAsync(pattern)]) {
        expect(session.page().hits.map((h) => h.nodeId)).toEqual([
          root.id,
          main.id,
          main.children[0]!.id,
          side.id,
          side.children[0]!.id,
        ]);
        expect(session.continuations).toEqual([
          {
            color: promoted ? 'W' : 'B',
            move: 'pass',
            offset: 1,
            samples: 1,
            decided: 1,
            wins: promoted ? 1 : 0,
          },
          {
            color: promoted ? 'B' : 'W',
            move: promoted ? 'cc' : 'bb',
            offset: 2,
            samples: 1,
            decided: 1,
            wins: promoted ? 0 : 1,
          },
        ]);
        const examples = selectContinuation(session, {
          color: promoted ? 'B' : 'W',
          move: promoted ? 'cc' : 'bb',
        });
        expect(examples.total).toBe(1);
        const hit = examples.page().hits[0]!;
        expect(hit.target).toEqual({ gameIndex: 0, path: [0, 0] });
        expect(hit.nodeId).toBe(main.children[0]!.id);
        expect(recordNodeAt(record, hit.target)?.id).toBe(hit.nodeId);
        expect(
          selectContinuation(session, { color: promoted ? 'W' : 'B', move: promoted ? 'bb' : 'cc' })
            .total,
        ).toBe(0);
      }
    }
    await check(false);
    expect(c.reorderBranch(alternative.id, 0).ok).toBe(true);
    await check(true);
    expect(selectContinuation(before, { color: 'W', move: 'bb' }).page().hits[0]?.nodeId).toBe(
      original.children[0]!.id,
    );
    expect(c.undo().ok).toBe(true);
    await check(false);
    expect(c.redo().ok).toBe(true);
    await check(true);
  } finally {
    c.dispose();
  }
});

test('translated rectangular continuations map all eight orientations to the same player and point', async () => {
  // The 3x2 crop starts at bc. Each white reply occupies the original bottom right (cb).
  const games = [
    '(;SZ[7]AB[bc][bd]AW[cc]RE[W+R];W[dd])',
    '(;SZ[7]AB[cc][bc]AW[cd]RE[B+R];W[be])',
    '(;SZ[7]AB[dd][dc]AW[cd]RE[W+R];W[bc])',
    '(;SZ[7]AB[be][ce]AW[bd]RE[B+R];W[cc])',
    '(;SZ[7]AB[dc][dd]AW[cc]RE[W+R];W[bd])',
    '(;SZ[7]AB[ce][be]AW[cd]RE[B+R];W[bc])',
    '(;SZ[7]AB[bd][bc]AW[cd]RE[W+R];W[dc])',
    '(;SZ[7]AB[bc][cc]AW[bd]RE[B+R];W[ce])',
  ];
  const c = new RecordController({ sgf: games.join('') });
  try {
    const record = c.getState().record;
    const index = createPositionIndex(record);
    const pattern = { rows: ['XO.', 'X..'], region: true, rotate: true, reflect: true };
    for (const session of [
      index.search(pattern),
      await decodePositionIndex(encodePositionIndex(index)).searchAsync(pattern),
    ]) {
      expect(session.continuations).toEqual([
        { color: 'W', move: 'cb', samples: 8, decided: 8, wins: 4, offset: 0 },
      ]);
      const examples = selectContinuation(session, { color: 'W', move: 'cb' });
      expect(examples.page().hits.map((hit) => hit.target)).toEqual(
        games.map((_, gameIndex) => ({ gameIndex, path: [] })),
      );
      expect(examples.page().hits.map((hit) => hit.nodeId)).toEqual(
        record.games.map((root) => root.id),
      );
    }
  } finally {
    c.dispose();
  }
});

test('first orientation then row and column choose a single sample even if a later match contains the move', () => {
  // Mirrored at aa. Unmirrored at fc, jc and be. Only fc determines the move.
  const setup = '(;SZ[12]AB[ca][cb][fc][fd][jc][jd][be][bf]AW[ba][gc][kc][ce]';
  const c = new RecordController({ sgf: setup + ';W[hd])' + setup + ';W[ld])' });
  try {
    const session = createPositionIndex(c.getState().record).search({
      rows: ['XO.', 'X..'],
      region: true,
      rotate: true,
      reflect: true,
    });
    expect(session.total).toBe(4);
    expect(session.continuations).toEqual([
      { color: 'W', move: 'cb', samples: 1, decided: 0, wins: 0, offset: 0 },
      { color: 'W', move: 'outside', samples: 1, decided: 0, wins: 0, offset: 2 },
    ]);
    expect(
      selectContinuation(session, { color: 'W', move: 'outside' }).page().hits[0]?.target,
    ).toEqual({ gameIndex: 1, path: [] });
  } finally {
    c.dispose();
  }
});

test('rotated regional searches keep the last column across mask and packed widths', async () => {
  const games = [19, 32, 33].flatMap((width) => {
    const x = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'[width - 1];
    return [`(;SZ[${width}:4]AB[${x}a]AW[${x}c];B[${x}b])`, `(;SZ[${width}:4]AB[${x}a]AW[ac])`];
  });
  const controller = new RecordController({ sgf: games.join('') });
  try {
    const index = createPositionIndex(controller.getState().record);
    const pattern = { rows: ['X.O'], region: true, rotate: true };
    for (const session of [
      index.search(pattern),
      await decodePositionIndex(encodePositionIndex(index)).searchAsync(pattern),
    ]) {
      expect(session.page().hits.map(({ target }) => target)).toEqual(
        [0, 2, 4].map((gameIndex) => ({ gameIndex, path: [] })),
      );
      expect(session.continuations).toEqual([
        { color: 'B', move: 'ba', samples: 3, wins: 0, decided: 0, offset: 0 },
      ]);
    }
  } finally {
    controller.dispose();
  }
});

test('regional search preserves row boundaries and first coordinates across packed word offsets', async () => {
  const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const games: string[] = [];
  const expected: number[] = [];
  for (const width of [10, 11, 17, 18, 19, 20, 33, 34, 35, 52]) {
    for (const x of new Set([0, 7, 8, 14, 15, 16, 17, 30, 31, 32, 47, width - 3])) {
      if (x + 2 >= width) continue;
      for (let y = 0; y < 4; y++) {
        const row = letters[y]!;
        expected.push(games.length);
        games.push(
          '(;SZ[' +
            width +
            ':4]AB[' +
            letters[x] +
            row +
            ']AW[' +
            letters[x + 2] +
            row +
            '];B[' +
            letters[x + 1] +
            row +
            '])',
        );
      }
    }
    // A linear scan across a row end would incorrectly find X.O.
    games.push('(;SZ[' + width + ':4]AB[' + letters[width - 1] + 'a]AW[bb])');
  }
  const c = new RecordController({ sgf: games.join('') });
  try {
    const index = createPositionIndex(c.getState().record);
    const pattern = { rows: ['X.O'], region: true };
    for (const result of [
      index.search(pattern),
      await decodePositionIndex(encodePositionIndex(index)).searchAsync(pattern),
    ]) {
      expect(result.total).toBe(expected.length);
      expect(result.continuations).toEqual([
        { color: 'B', move: 'ba', samples: expected.length, offset: 0, wins: 0, decided: 0 },
      ]);
      const found: number[] = [];
      for (let offset = 0; offset < result.total; offset += 100)
        for (const hit of result.page({ offset, limit: 100 }).hits)
          found.push(hit.target.gameIndex);
      expect(found).toEqual(expected);
    }
  } finally {
    c.dispose();
  }
});

test('cache preserves packed byte order, high bits and shared pass boards at maximum width', () => {
  const c = new RecordController({ sgf: '(;SZ[52]AB[aa][ca]AW[ba][da][ZZ];B[])' });
  try {
    const bytes = encodePositionIndex(createPositionIndex(c.getState().record));
    const [, rows] = JSON.parse(new TextDecoder().decode(bytes));
    // Low to high: B W B W. The last intersection is W in bits 6-7.
    const binary = String.fromCharCode(0x99) + '\0'.repeat(674) + String.fromCharCode(0x80);
    expect(rows[0][7]).toBe(btoa(binary));
    expect(rows[1][7]).toBeNull();
    const restored = decodePositionIndex(bytes);
    const pattern = [
      'XOXO' + '.'.repeat(48),
      ...Array<string>(50).fill('.'.repeat(52)),
      '.'.repeat(51) + 'O',
    ];
    expect(restored.search({ rows: pattern }).total).toBe(2);
    expect(encodePositionIndex(restored)).toEqual(bytes);
  } finally {
    c.dispose();
  }
});
