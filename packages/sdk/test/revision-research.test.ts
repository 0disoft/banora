import { expect, test } from 'bun:test';
import { DocumentSession } from '../src/document.js';
import { RecordController } from '../src/controller.js';
import {
  PositionResearch,
  createPositionIndex,
  encodePositionIndex,
} from '../src/record-search.js';
import {
  AnalysisReview,
  AnalysisReviewCache,
  type AnalysisProvider,
  type AnalysisRequest,
} from '../src/analysis.js';

const settings = { profile: 'japanese-territory' } as const;
const engine = {
  engine: 'fixture',
  executableSha256: 'a'.repeat(64),
  modelSha256: 'b'.repeat(64),
  configSha256: 'c'.repeat(64),
};
function provider() {
  const requests: AnalysisRequest[] = [];
  const host: AnalysisProvider = {
    id: 'fixture',
    async analyze(request) {
      requests.push(request);
      return {
        requestId: request.id,
        contextKey: request.context.key,
        root: {
          winProbabilityBlack: 0.45,
          scoreLeadBlack: request.context.moves.length,
          visits: 16,
        },
        candidates: [
          {
            move: null,
            rank: 0,
            principalVariation: [null],
            scoreLeadBlack: 1,
            winProbabilityBlack: 0.45,
            visits: 16,
          },
        ],
      };
    },
  };
  return { host, requests };
}
const pattern = { rows: ['X??', '???', '???'], region: true };
test('packed boards match fresh indexes across metadata, variation order, setup and move number edits', async () => {
  const research = new PositionResearch();
  async function compare(sgf: string) {
    const record = new RecordController({ sgf }).getState().record;
    const update = await research.update(record);
    const cold = createPositionIndex(record);
    expect(encodePositionIndex(update.index)).toEqual(encodePositionIndex(cold));
    expect(update.index.search(pattern).continuations).toEqual(cold.search(pattern).continuations);
    return update;
  }
  const base = '(;SZ[9]RE[B+R];B[aa](;W[bb];B[cc])(;W[dd]))(;SZ[5];B[aa])';
  expect((await compare(base)).replayed).toBe(7);
  const after = await compare(base.replace('B+R', 'W+R').replace('aa]', 'aa]C[note]'));
  expect(after.reused).toBe(7);
  expect(after.replayed).toBe(0);
  expect(after.index.search(pattern).continuations?.find((row) => row.move === 'bb')?.wins).toBe(1);
  expect((await compare(base.replace('bb]', 'bb]MN[30]'))).replayed).toBe(2);
  expect((await compare(base.replace('B[aa]', 'AB[aa]PL[W]'))).replayed).toBe(4);
  expect((await compare(base.replace('SZ[9]', 'SZ[13]'))).replayed).toBe(5);
});
test('revision research preserves stable identities and refreshes mainline continuation and paths', async () => {
  const session = DocumentSession.fromSgf('(;SZ[9];B[aa](;W[bb])(;W[cc]))');
  const research = new PositionResearch(),
    before = session.getSnapshot();
  const second = before.reference({ gameIndex: 0, path: [0, 1] })!;
  await research.update(before);
  session.transact({
    transactionId: 'sort',
    baseRevision: before.revisionId,
    operations: [
      { op: 'select', target: second },
      { op: 'reorder', index: 0 },
    ],
  });
  const next = await research.update(session.getSnapshot());
  expect(next.reused).toBe(4);
  expect(next.index.search(pattern).continuations?.some((row) => row.move === 'cc')).toBe(true);
  expect(
    next.index
      .search(pattern)
      .page()
      .hits.find((hit) => hit.nodeId === second.nodeId)?.target.path,
  ).toEqual([0, 0]);
  session.transact({
    transactionId: 'append',
    baseRevision: next.revisionId!,
    operations: [{ op: 'play', point: null }],
  });
  const added = await research.update(session.getSnapshot());
  expect(added.replayed).toBe(1);
  expect(added.reused).toBe(4);
  expect(added.index.search(pattern).page().hits.at(-2)?.nodeId).toBe(
    session.getSnapshot().selection.nodeId,
  );
  session.undo();
  expect((await research.update(session.getSnapshot())).reused).toBe(4);
  expect((await research.update(DocumentSession.fromSgf('(;SZ[9])').getSnapshot())).reused).toBe(0);
});
test('bounded prefix replay and cancellation do not replace a completed research index', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9]' + ';B[];W[]'.repeat(1200) + ')' });
  const research = new PositionResearch();
  const base = controller.getState().record;
  await research.update(base);
  const cancel = new AbortController();
  await expect(
    research.update(base, { signal: cancel.signal, onProgress: () => cancel.abort() }),
  ).rejects.toThrow();
  let node = base.games[0]!;
  while (node.children[0]) node = node.children[0];
  expect(controller.goTo(node.id).ok).toBe(true);
  expect(controller.play(null).ok).toBe(true);
  const next = await research.update(controller.getState().record);
  expect(next.reused).toBe(2401);
  expect(next.restored).toBeLessThan(256);
  expect(next.replayed).toBe(1);
  expect(encodePositionIndex(next.index)).toEqual(
    encodePositionIndex(createPositionIndex(controller.getState().record)),
  );
  research.clear();
  expect((await research.update(base)).reused).toBe(0);
});
test('verified review rebases from file and analyzes only the added position', async () => {
  const doc = DocumentSession.fromSgf('(;SZ[9]KM[6.5];B[aa];W[bb])');
  const start = doc.getSnapshot();
  const { host, requests } = provider();
  const review = AnalysisReview.forRevision(start, settings);
  await review.run(host, engine);
  expect(requests.length).toBe(3);
  const archive = await AnalysisReview.openRevision(start, settings, await review.save());
  const leaf = start.reference({ gameIndex: 0, path: [0, 0] })!;
  doc.transact({
    transactionId: 'extend',
    baseRevision: start.revisionId,
    operations: [
      { op: 'select', target: leaf },
      { op: 'comment', text: 'note' },
      { op: 'play', point: null },
    ],
  });
  const updated = archive.rebaseRevision(doc.getSnapshot(), settings);
  expect(updated.readyCount).toBe(3);
  expect(updated.referenceAt(2)).toEqual(leaf);
  expect(updated.rows[2]!.origin).toBe('file');
  expect(updated.plan().positions).toEqual([3]);
  await expect(updated.run(host, { ...engine, modelSha256: 'd'.repeat(64) })).rejects.toThrow();
  await updated.run(host, engine);
  expect(requests.length).toBe(4);
  const fresh = AnalysisReview.forRevision(doc.getSnapshot(), settings);
  await fresh.run(host, engine);
  expect(await updated.save()).toEqual(await fresh.save());
  expect(() =>
    updated.rebaseRevision(DocumentSession.fromSgf('(;SZ[9])').getSnapshot(), settings),
  ).toThrow();
});
test('komi changes invalidate all review rows but not packed boards, and undo restores eligibility', async () => {
  const editor = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[aa])' });
  const doc = DocumentSession.migrate(editor.createCheckpoint()),
    capture = doc.bindEditor(editor);
  const { host, requests } = provider();
  const previous = AnalysisReview.forRevision(doc.getSnapshot(), settings);
  await previous.run(host, engine);
  const research = new PositionResearch();
  await research.update(doc.getSnapshot());
  expect(editor.setGameInfo({ komi: 7.5 }).ok).toBe(true);
  capture();
  const changed = previous.rebaseRevision(doc.getSnapshot(), settings);
  expect(changed.readyCount).toBe(0);
  expect((await research.update(doc.getSnapshot())).reused).toBe(2);
  await changed.run(host, engine);
  expect(requests.map((r) => r.context.komi)).toEqual([6.5, 6.5, 7.5, 7.5]);
  doc.undo();
  expect(previous.rebaseRevision(doc.getSnapshot(), settings).readyCount).toBe(2);
  expect(changed.rebaseRevision(doc.getSnapshot(), settings).readyCount).toBe(0);
});
test('opted-in cache hits leave the visit budget available for pending work', async () => {
  const cache = new AnalysisReviewCache(),
    { host, requests } = provider();
  const controller = new RecordController({ sgf: '(;SZ[9];B[aa];W[bb])' });
  await new AnalysisReview(controller, settings).run(host, engine, undefined, {
    cache,
    indices: [0, 2],
  });
  const next = new AnalysisReview(controller, settings);
  await next.run(host, engine, undefined, { cache, budget: 256, reuseBeforeBudget: true });
  expect(requests.length).toBe(3);
  expect(next.rows.map((row) => row.origin)).toEqual(['cache', 'live', 'cache']);
});

test('annotation-only revisions reuse an entire immutable index and superseded builds cannot win', async () => {
  const doc = DocumentSession.fromSgf('(;SZ[9];B[aa];W[bb])');
  const research = new PositionResearch();
  const before = await research.update(doc.getSnapshot());
  doc.transact({
    baseRevision: before.revisionId!,
    transactionId: 'annotation',
    operations: [{ op: 'comment', text: 'hello' }],
  });
  const outdated = research.update(doc.getSnapshot());
  const latest = research.update(doc.getSnapshot());
  await expect(outdated).rejects.toThrow('Superseded');
  expect((await latest).index).toBe(before.index);
});

test('read-only estimates match provider calls for both budget modes, zero and partial budgets', async () => {
  for (const reuseBeforeBudget of [false, true])
    for (const budget of [0, 256, 768]) {
      const cache = new AnalysisReviewCache(),
        { host, requests } = provider();
      const controller = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[aa];W[bb])' });
      await new AnalysisReview(controller, settings).run(host, engine, undefined, {
        cache,
        indices: [0, 2],
      });
      const review = new AnalysisReview(controller, settings);
      const selection = { cache, budget, reuseBeforeBudget };
      const rows = review.rows;
      const estimate = review.estimate(host, engine, selection);
      expect(review.estimate(host, engine, selection)).toEqual(estimate);
      expect(review.rows).toEqual(rows);
      expect(review.engine).toBeUndefined();
      expect(cache.size).toBe(2);
      expect(requests).toHaveLength(2);
      const reused = reuseBeforeBudget || budget === 768 ? 2 : budget === 0 ? 0 : 1;
      const live = budget === 768 || (reuseBeforeBudget && budget === 256) ? 1 : 0;
      expect(estimate).toEqual({
        reused,
        requests: live,
        visits: live * 256,
        deferred: 3 - reused - live,
      });
      await review.run(host, engine, undefined, selection);
      expect(requests.length - 2).toBe(estimate.requests);
      expect(review.rows.filter((r) => r.origin === 'cache')).toHaveLength(reused);
      expect(review.rows.filter((r) => r.status === 'queued')).toHaveLength(estimate.deferred);
      controller.dispose();
    }
});
test('forecast follows engine, komi, undo, annotation, extra moves and clear without submitting', async () => {
  const c = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[aa])' });
  const { host, requests } = provider(),
    cache = new AnalysisReviewCache();
  const forecast = () => new AnalysisReview(c, settings).estimate(host, engine, { cache });
  const source = new AnalysisReview(c, settings);
  await source.run(host, engine, undefined, { cache });
  expect(c.setComment('note').ok).toBe(true);
  expect(() => source.estimate(host, engine, { cache })).toThrow('source');
  expect(forecast().reused).toBe(2);
  expect(c.next().ok).toBe(true);
  expect(c.play(null).ok).toBe(true);
  expect(forecast()).toMatchObject({ reused: 2, requests: 1 });
  expect(c.setGameInfo({ komi: 7.5 }).ok).toBe(true);
  expect(forecast().requests).toBe(3);
  c.undo();
  expect(forecast().reused).toBe(2);
  const next = new AnalysisReview(c, settings);
  expect(next.estimate(host, { ...engine, modelSha256: 'd'.repeat(64) }, { cache }).requests).toBe(
    3,
  );
  expect(next.estimate(host, undefined, { cache }).requests).toBe(3);
  expect(
    next.estimate(host, engine, { cache, indices: [2, 0], budget: 256, reuseBeforeBudget: true }),
  ).toMatchObject({ reused: 1, requests: 1, deferred: 0 });
  cache.clear();
  expect(forecast().reused).toBe(0);
  expect(requests).toHaveLength(2);
  c.dispose();
});
