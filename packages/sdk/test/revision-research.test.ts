import { getRuleProfile } from '../src/rules.js';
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
  expect(
    updated.reuseDiagnostics.map(({ outcome, sources }) => [outcome, sources[0]?.status]),
  ).toEqual([
    ['reused', 'matched'],
    ['reused', 'matched'],
    ['reused', 'matched'],
    ['pending', 'missing'],
  ]);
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
  expect(changed.reuseDiagnostics.map((row) => row.sources[0]?.status)).toEqual([
    'input-mismatch',
    'input-mismatch',
  ]);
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

const studioPolicy = { scoring: getRuleProfile('japanese-territory').scoring };
async function reviewed(session: DocumentSession, indices?: number[], identity = engine) {
  const review = AnalysisReview.forRevision(session.getSnapshot(), studioPolicy);
  await review.run(provider().host, identity, undefined, { indices });
  return review.save();
}
async function mergePair() {
  const left = DocumentSession.fromSgf('(;SZ[9]KM[6.5];B[aa])');
  const right = DocumentSession.open(left.createCheckpoint());
  const base = left.getSnapshot().revisionId;
  left.transact({
    baseRevision: base,
    transactionId: 'note',
    operations: [{ op: 'comment', text: 'left' }],
  });
  const target = right.getSnapshot().reference({ gameIndex: 0, path: [0] })!;
  right.transact({
    baseRevision: base,
    transactionId: 'add',
    operations: [
      { op: 'select', target },
      { op: 'play', point: { x: 1, y: 1 } },
      { op: 'play', point: { x: 2, y: 2 } },
    ],
  });
  const merged = (await left.previewMerge(await right.createDelta(base))).resolve();
  const doc = DocumentSession.open(merged.createCheckpoint());
  return { left, right, doc, id: doc.getSnapshot().revisionId };
}
test('merged review adopts the incoming continuation, preserving both archives and requesting only missing rows', async () => {
  const { left, right, doc, id } = await mergePair();
  const a = await reviewed(left, [0, 1]),
    b = await reviewed(right, [1, 2]);
  const combined = await AnalysisReview.rebaseMerge(doc, id, a, b);
  expect(combined.left).toEqual([0]);
  const evidence = combined.review.reuseDiagnostics;
  expect(evidence.map((row) => row.sources.map((source) => source.status))).toEqual([
    ['matched', 'not-ready'],
    ['matched', 'matched'],
    ['missing', 'matched'],
    ['missing', 'not-ready'],
  ]);
  expect(evidence[0]!.sources.map((source) => source.revisionId)).toEqual([
    left.getSnapshot().revisionId,
    right.getSnapshot().revisionId,
  ]);
  expect(Object.isFrozen(evidence)).toBe(true);
  expect(Object.isFrozen(evidence[0]!.sources[0])).toBe(true);
  expect(combined.shared).toEqual([1]);
  expect(combined.right).toEqual([2]);
  expect(combined.pending).toEqual([3]);
  expect(JSON.parse(await combined.review.save())).not.toHaveProperty('reuseDiagnostics');
  expect(combined.review.referenceAt(2)).toEqual(
    doc.getSnapshot().reference({ gameIndex: 0, path: [0, 0] }),
  );
  const saved = await combined.review.save();
  const reopened = await AnalysisReview.openRevision(doc.getSnapshot(), studioPolicy, saved);
  const { host, requests } = provider();
  await reopened.run(host, engine);
  expect(requests.map((r) => r.context.moves.length)).toEqual([3]);
  expect(await reopened.save()).toBe(await reviewed(doc));
  expect(await reviewed(left, [0, 1])).toBe(a);
  expect(await reviewed(right, [1, 2])).toBe(b);
  await expect(AnalysisReview.rebaseMerge(doc, id, b, a)).rejects.toThrow();
  await expect(
    AnalysisReview.rebaseMerge(doc, left.getSnapshot().revisionId, a, b),
  ).rejects.toThrow();
});
test('conflicts are withheld and models, providers and malformed results cannot contaminate a merge', async () => {
  const { left, right, doc, id } = await mergePair();
  const a = await reviewed(left),
    b = await reviewed(right);
  const changed = JSON.parse(b);
  changed.rows[1].result.root.scoreLeadBlack = 9;
  const combined = await AnalysisReview.rebaseMerge(doc, id, a, JSON.stringify(changed));
  expect(combined.conflicts).toEqual([1]);
  expect(combined.pending).toEqual([1]);
  expect(combined.review.rows[1]!.result).toBeUndefined();
  expect(JSON.parse(await combined.review.save()).rows[1].result).toBeUndefined();
  changed.rows[1].result.root.visits = -1;
  await expect(AnalysisReview.rebaseMerge(doc, id, a, JSON.stringify(changed))).rejects.toThrow();
  for (const identity of [
    { ...engine, modelSha256: 'd'.repeat(64) },
    { ...engine, engine: 'different' },
    { ...engine, configSha256: 'e'.repeat(64) },
  ]) {
    const result = await AnalysisReview.rebaseMerge(
      doc,
      id,
      a,
      await reviewed(right, undefined, identity),
    );
    expect(result.right).toEqual([]);
    expect(result.pending).toEqual([2, 3]);
  }
  const foreign = AnalysisReview.forRevision(right.getSnapshot(), studioPolicy);
  await foreign.run({ ...provider().host, id: 'other' }, engine);
  expect((await AnalysisReview.rebaseMerge(doc, id, a, await foreign.save())).pending).toEqual([
    2, 3,
  ]);
});
test('a changed komi blocks the incoming analysis even on an adopted move', async () => {
  const editor = new RecordController({ sgf: '(;SZ[9]KM[6.5])' });
  const left = DocumentSession.migrate(editor.createCheckpoint()),
    capture = left.bindEditor(editor);
  const right = DocumentSession.open(left.createCheckpoint()),
    base = left.getSnapshot().revisionId;
  expect(editor.setGameInfo({ komi: 7.5 }).ok).toBe(true);
  capture();
  right.transact({
    transactionId: 'add',
    baseRevision: base,
    operations: [{ op: 'play', point: null }],
  });
  const doc = (await left.previewMerge(await right.createDelta(base))).resolve();
  const result = await AnalysisReview.rebaseMerge(
    doc,
    doc.getSnapshot().revisionId,
    await reviewed(left),
    await reviewed(right),
  );
  expect(result.left).toEqual([0]);
  expect(result.right).toEqual([]);
  expect(result.pending).toEqual([1]);
  const { host, requests } = provider();
  await result.review.run(host, engine);
  expect(requests.map((r) => r.context.komi)).toEqual([7.5]);
});
test('removed moves never donate rows to a surviving branch with the same final coordinate', async () => {
  const left = DocumentSession.fromSgf('(;SZ[9](;B[aa];W[bb])(;B[cc];W[bb]))');
  const right = DocumentSession.open(left.createCheckpoint()),
    base = left.getSnapshot().revisionId;
  const target = left.getSnapshot().reference({ gameIndex: 0, path: [0] })!;
  left.transact({
    transactionId: 'remove',
    baseRevision: base,
    operations: [{ op: 'select', target }, { op: 'remove' }],
  });
  right.transact({
    transactionId: 'note',
    baseRevision: base,
    operations: [{ op: 'comment', text: 'keep' }],
  });
  const doc = (await left.previewMerge(await right.createDelta(base))).resolve();
  const result = await AnalysisReview.rebaseMerge(
    doc,
    doc.getSnapshot().revisionId,
    await reviewed(left, [0]),
    await reviewed(right),
  );
  expect(result.shared).toEqual([0]);
  expect(result.right).toEqual([]);
  expect(result.pending).toEqual([1, 2]);
});
