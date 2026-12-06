import { expect, test } from 'bun:test';
import { AnalysisBatchSession } from '../src/analysis.js';
import { RecordController } from '../src/controller.js';
import { createDiagramBook } from '../src/diagram-book.js';
import type { AnalysisCancellation, AnalysisRequest } from '../src/analysis.js';

const sgf =
  '(;SZ[9]KM[6.5]XX[keep];B[aa]MN[11](;W[bb]C[first])(;W[cc]C[second]))(;SZ[9]KM[-0.5];B[dd])';
const first = { gameIndex: 0, path: [0, 0] };
const second = { gameIndex: 0, path: [0, 1] };
const other = { gameIndex: 1, path: [0] };
const settings = { profile: 'japanese-territory' } as const;

test('diagram book keeps requested order, escapes captions, filters numbers and preserves v1 puzzle bytes', () => {
  const controller = new RecordController({ sgf });
  try {
    controller.setComment('unsaved note');
    const snapshot = controller.getState();
    const before = controller.createCheckpoint();
    const puzzle =
      JSON.stringify(
        {
          schemaVersion: 'banora.puzzle/v1',
          id: 'lesson',
          title: 'Puzzle',
          prompt: 'Play the marked move',
          sgf: '(;SZ[5])',
          tree: {
            id: 'answer',
            children: [{ id: 'correct', move: { x: 2, y: 2 }, result: 'correct' }],
          },
        },
        null,
        2,
      ) + '\n';
    const options = {
      positions: [
        {
          target: second,
          caption: 'Lesson </text><script>oops</script>',
          moveRange: [12, 12] as const,
        },
        { target: first },
        { target: other },
      ],
      title: 'Study & review',
      sourceName: 'Some SGF.sgf',
      perPage: 2,
      puzzles: [puzzle],
    };
    const book = createDiagramBook(controller, options);
    expect(book.pages.map((file) => file.name)).toEqual(['page-01.svg', 'page-02.svg']);
    expect(book.manifest.pages[0]!.positions.map((item) => item.target)).toEqual([second, first]);
    expect(book.manifest.pages[1]!.positions[0]!.target).toEqual(other);
    expect(book.pages[0]!.text).toContain('&lt;script&gt;');
    expect(book.pages[0]!.text).not.toContain('<script>');
    expect(book.pages[0]!.text).toContain('width="210mm"');
    expect(book.pages[0]!.text.match(/data-move-number="11"/g)).toHaveLength(1);
    expect(book.pages[0]!.text.match(/data-move-number="12"/g)).toHaveLength(2);
    expect(book.puzzles).toEqual([{ name: 'lesson.puzzle.json', text: puzzle }]);
    expect(book.manifest.puzzles).toEqual(['lesson.puzzle.json']);
    expect(createDiagramBook(controller, options)).toEqual(book);
    expect(controller.getState()).toBe(snapshot);
    expect(controller.createCheckpoint()).toEqual(before);
    expect(() =>
      createDiagramBook(controller, { positions: [{ target: { ...other, path: [1] } }] }),
    ).toThrow();
    expect(() =>
      createDiagramBook(controller, { positions: [{ target: first }, { target: first }] }),
    ).toThrow();
    expect(() =>
      createDiagramBook(controller, { ...options, puzzles: [puzzle, puzzle] }),
    ).toThrow();
  } finally {
    controller.dispose();
  }
});

function controlledProvider() {
  const pending: {
    request: AnalysisRequest;
    cancellation: AnalysisCancellation;
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
  }[] = [];
  return {
    pending,
    provider: {
      id: 'controlled-fixture',
      analyze(request: AnalysisRequest, cancellation: AnalysisCancellation) {
        return new Promise<unknown>((resolve, reject) =>
          pending.push({ request, cancellation, resolve, reject }),
        );
      },
    },
  };
}
function response(request: AnalysisRequest, overrides: Record<string, unknown> = {}) {
  return {
    requestId: request.id,
    contextKey: request.context.key,
    root: { winProbabilityBlack: 0.6, scoreLeadBlack: request.context.komi, visits: 8 },
    candidates: [],
    ...overrides,
  };
}
const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve));

test('batch limits provider concurrency and reports sorted per-position outcomes without touching the board', async () => {
  const controller = new RecordController({ sgf });
  const { provider, pending } = controlledProvider();
  const batch = new AnalysisBatchSession(controller, provider, settings, [second, other, first], {
    concurrency: 2,
    request: { maxVisits: 32 },
  });
  try {
    const source = controller.getState();
    expect(batch.getState().rows.map((row) => row.status)).toEqual(['queued', 'queued', 'queued']);
    expect(pending).toHaveLength(0);
    const complete = batch.start();
    expect(pending.map(({ request }) => request.context.komi)).toEqual([6.5, -0.5]);
    expect(controller.getState()).toBe(source);
    pending[1]!.resolve(response(pending[1]!.request));
    await tick();
    expect(pending).toHaveLength(3);
    expect(batch.getState().rows.map((row) => row.status)).toEqual(['running', 'ready', 'running']);
    pending[2]!.resolve(response(pending[2]!.request, { contextKey: 'wrong' }));
    pending[0]!.reject(new Error('private engine path should stay hidden'));
    const state = await complete;
    expect(state.status).toBe('complete');
    expect(state.rows.map((row) => row.target)).toEqual([second, other, first]);
    expect(state.rows[0]).toMatchObject({
      status: 'error',
      error: { reason: 'provider', message: 'Analysis provider failed.' },
    });
    expect(state.rows[1]).toMatchObject({
      status: 'ready',
      result: { root: { scoreLeadBlack: -0.5 } },
    });
    expect(state.rows[2]).toMatchObject({ status: 'error', error: { reason: 'invalid-result' } });
    expect(controller.getState()).toBe(source);
  } finally {
    batch.dispose();
    controller.dispose();
  }
});

test('komi changes revoke completed and pending rows, and Undo cannot revive an older request', async () => {
  const controller = new RecordController({ sgf });
  const { provider, pending } = controlledProvider();
  const batch = new AnalysisBatchSession(controller, provider, settings, [first, second, other], {
    concurrency: 1,
  });
  try {
    const finished = batch.start();
    pending[0]!.resolve(response(pending[0]!.request));
    await tick();
    expect(batch.getState().rows[0]!.status).toBe('ready');
    controller.next();
    expect(batch.getState().status).toBe('running');
    const cancelled: boolean[] = [];
    pending[1]!.cancellation.onCancel(() => cancelled.push(true));
    expect(controller.setGameInfo({ komi: -2.5 }).ok).toBe(true);
    expect((await finished).status).toBe('stale');
    expect(cancelled).toEqual([true]);
    expect(batch.getState().rows.map((row) => row.status)).toEqual([
      'cancelled',
      'cancelled',
      'cancelled',
    ]);
    expect(controller.undo().ok).toBe(true);
    pending[1]!.resolve(response(pending[1]!.request));
    await tick();
    expect(pending).toHaveLength(2);
    expect((await batch.start()).status).toBe('stale');
    const retry = new AnalysisBatchSession(controller, provider, settings, [second], {
      concurrency: 1,
    });
    const result = retry.start();
    expect(pending[2]!.request.context.komi).toBe(6.5);
    retry.cancel();
    expect(pending[2]!.cancellation.cancelled).toBe(true);
    expect((await result).status).toBe('cancelled');
    retry.dispose();
  } finally {
    batch.dispose();
    controller.dispose();
  }
});

test('changing the source from the running notification prevents dispatch', async () => {
  const controller = new RecordController({ sgf });
  const { provider, pending } = controlledProvider();
  const batch = new AnalysisBatchSession(controller, provider, settings, [first, second]);
  try {
    batch.subscribe((state) => {
      if (state.rows[0]?.status === 'running') controller.loadSgf('(;SZ[9]KM[-6.5])');
    });
    expect((await batch.start()).status).toBe('stale');
    expect(pending).toHaveLength(0);
  } finally {
    batch.dispose();
    controller.dispose();
  }
});
