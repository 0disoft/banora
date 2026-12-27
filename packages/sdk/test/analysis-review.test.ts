import { DocumentSession } from '../src/document.js';
import { getRuleProfile } from '../src/rules.js';
import { expect, spyOn, test } from 'bun:test';
import { RecordController } from '../src/controller.js';
import {
  AnalysisError,
  AnalysisReviewCache,
  AnalysisReview,
  AnalysisSession,
} from '../src/analysis.js';
import { ANALYSIS_REVIEW_LIMITS, validateAnalysisReviewArchive } from '../src/analysis-review.js';
import type { AnalysisProvider, AnalysisRequest, AnalysisSettings } from '../src/analysis.js';
import type { AnalysisReviewMoveProvider } from '../src/analysis.js';

const settings: AnalysisSettings = { profile: 'japanese-territory' };
const engine = {
  engine: 'KataGo',
  executableSha256: 'a'.repeat(64),
  modelSha256: 'b'.repeat(64),
  configSha256: 'c'.repeat(64),
};
const answer = (request: AnalysisRequest, lead = request.context.moves.length) => ({
  requestId: request.id,
  contextKey: request.context.key,
  root: { winProbabilityBlack: 0.4, scoreLeadBlack: lead, visits: 16 },
  candidates: [
    {
      move: null,
      rank: 0,
      principalVariation: [null],
      scoreLeadBlack: lead,
      winProbabilityBlack: 0.4,
      visits: 16,
    },
  ],
});
const until = async (condition: () => boolean) => {
  for (let i = 0; i < 300; i++) {
    if (condition()) return;
    await Bun.sleep(0);
  }
  throw Error('Expected analysis requests were not made');
};

test('a transient fingerprint failure allows the same review to resume saving and exporting', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[aa];W[bb])' });
  const review = new AnalysisReview(controller, settings);
  await review.run({ id: 'fixture', analyze: async (request) => answer(request) }, engine);
  const failure = new DOMException('Digest interrupted', 'OperationError');
  const digest = spyOn(crypto.subtle, 'digest').mockRejectedValueOnce(failure);
  try {
    const attempts = await Promise.allSettled([review.progressUpdate(), review.save()]);
    for (const attempt of attempts) {
      if (attempt.status !== 'rejected') throw Error('Expected fingerprint failure');
      expect(attempt.reason).toBe(failure);
    }
  } finally {
    digest.mockRestore();
  }
  const update = await review.progressUpdate();
  expect(update.rows.map(({ index }) => index)).toEqual([0, 1, 2]);
  const resumed = await AnalysisReview.openProgress(
    controller,
    settings,
    await review.saveProgress(),
  );
  expect(await resumed.save()).toBe(await review.save());
  await validateAnalysisReviewArchive(controller, settings, await review.save());
});

test('attachment validation accepts alternate layouts and preserves archive read errors', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[aa];W[bb])' });
  const review = new AnalysisReview(controller, settings);
  await review.run({ id: 'fixture', analyze: async (request) => answer(request) }, engine);
  const text = await review.save();
  const { rows, ...header } = JSON.parse(text);
  await expect(validateAnalysisReviewArchive(controller, settings, text)).resolves.toBeUndefined();
  await expect(
    validateAnalysisReviewArchive(controller, settings, JSON.stringify({ rows, ...header })),
  ).resolves.toBeUndefined();

  rows.at(-1).context = 'invalid';
  const damaged = JSON.stringify({ ...header, rows });
  for (const input of [damaged, damaged.slice(0, -2) + ',]}']) {
    const error = await AnalysisReview.open(controller, settings, input).catch((error) => error);
    expect(error).toBeInstanceOf(Error);
    await expect(validateAnalysisReviewArchive(controller, settings, input)).rejects.toThrow(
      error.constructor,
    );
    await expect(validateAnalysisReviewArchive(controller, settings, input)).rejects.toThrow(
      error.message,
    );
  }

  const oversized = JSON.stringify({
    ...header,
    note: 'é'.repeat(ANALYSIS_REVIEW_LIMITS.bytes / 2),
    rows,
  });
  expect(oversized.length).toBeLessThan(ANALYSIS_REVIEW_LIMITS.bytes);
  await expect(validateAnalysisReviewArchive(controller, settings, oversized)).rejects.toThrow(
    RangeError,
  );
});

test('a missing move is measured as a separate, position-bound estimate with cancellation', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[];W[bb];AB[cc]PL[B];B[dd])' });
  const review = new AnalysisReview(controller, settings);
  const calls: { request: AnalysisRequest; move: { x: number; y: number } | null }[] = [];
  const candidate = (
    request: AnalysisRequest,
    move: { x: number; y: number } | null,
    lead: number,
  ) => ({
    ...answer(request, lead),
    candidates: [{ ...answer(request, lead).candidates[0]!, move, principalVariation: [move] }],
  });
  const reference = { x: 0, y: 0 };
  const provider: AnalysisReviewMoveProvider = {
    id: 'estimate-fixture',
    async analyze(request) {
      return candidate(request, reference, 2);
    },
    async analyzeMove(request, _signal, move) {
      calls.push({ request, move });
      return candidate(request, move, move === null ? -3 : 2);
    },
  };
  expect(review.moves[0]?.unavailable).toBe('incomplete');
  await review.run(provider, engine);
  expect(review.moves[0]).toMatchObject({ scoreLoss: null, unavailable: 'candidate-missing' });
  const before = await review.save();
  const signal = new AbortController();
  const estimate = await review.measureMove(0, provider, engine, signal.signal);
  expect(estimate).toMatchObject({
    scoreLoss: 5,
    playedScore: -3,
    referenceScore: 2,
    maxVisits: 64,
  });
  expect(await review.practiceSource(0, estimate)).toMatchObject({
    loss: 5,
    measured: true,
    played: { move: null },
  });
  await expect(
    review.practiceSource(0, { ...estimate, fingerprint: 'f'.repeat(64) }),
  ).rejects.toThrow();
  expect(calls.map(({ move }) => move)).toEqual([null, reference]);
  expect(calls[0]?.request.context).toBe(calls[1]?.request.context);
  expect(calls[0]?.request.limits).toEqual(calls[1]?.request.limits);
  expect(await review.save()).toBe(before);
  const portable = await review.saveMeasurements([estimate]);
  const restored = await AnalysisReview.open(controller, settings, before);
  expect(await restored.practiceId(0)).toBe(await review.practiceId(0));
  expect(await restored.practiceId(1)).not.toBe(await review.practiceId(0));
  expect(await restored.openMeasurements(portable)).toEqual([estimate]);
  const damaged = JSON.parse(portable);
  damaged.entries[0].positionIndex = 1;
  await expect(restored.openMeasurements(JSON.stringify(damaged))).rejects.toThrow();
  await expect(
    restored.measureMove(0, provider, { ...engine, configSha256: 'd'.repeat(64) }, signal.signal),
  ).rejects.toThrow();
  expect(calls).toHaveLength(2);
  let terminated = false;
  const work = restored.measureMove(
    0,
    {
      ...provider,
      analyzeMove(_request, cancel) {
        cancel.onCancel(() => {
          terminated = true;
        });
        return new Promise(() => {});
      },
    },
    engine,
    signal.signal,
  );
  signal.abort();
  await expect(work).rejects.toThrow();
  expect(terminated).toBe(true);
  await expect(
    restored.measureMove(
      0,
      {
        ...provider,
        async analyzeMove(request) {
          return candidate(request, reference, 5);
        },
      },
      engine,
      new AbortController().signal,
    ),
  ).rejects.toThrow('not evaluated');
});

test('a 200-move review cancels, reopens after annotation, and retries only missing or failed positions', async () => {
  const sgf = `(;SZ[9]KM[6.5]RU[Japanese]${';B[];W[]'.repeat(100)})`;
  const controller = new RecordController({ sgf });
  const review = new AnalysisReview(controller, settings);
  expect(review.rows).toHaveLength(201);
  const tickets: {
    request: AnalysisRequest;
    resolve: (value: unknown) => void;
    cancelled: boolean;
  }[] = [];
  const hold: AnalysisProvider = {
    id: 'fixture-engine',
    analyze(request, cancellation) {
      return new Promise((resolve) => {
        const ticket = { request, resolve, cancelled: false };
        tickets.push(ticket);
        cancellation.onCancel(() => {
          ticket.cancelled = true;
        });
      });
    },
  };
  const running = review.run(hold, engine);
  await until(() => tickets.length === 2);
  tickets[0]!.resolve(answer(tickets[0]!.request));
  await until(() => tickets.length === 3);
  review.cancel();
  await running;
  expect(tickets.map(({ cancelled }) => cancelled)).toEqual([false, true, true]);
  tickets[1]!.resolve(answer(tickets[1]!.request, 999));
  tickets[2]!.resolve(answer(tickets[2]!.request, 999));
  await Bun.sleep(0);
  expect(review.rows.filter((row) => row.status === 'ready')).toHaveLength(1);
  const file = await review.save();
  expect(controller.getState().dirty).toBe(false);
  controller.setComment('Nondestructive annotation');
  const loaded = await AnalysisReview.open(controller, settings, file);
  expect(loaded.rows[0]?.result?.root.scoreLeadBlack).toBe(0);
  const calls: number[] = [];
  const provider: AnalysisProvider = {
    id: hold.id,
    async analyze(request) {
      const index = request.context.moves.length;
      calls.push(index);
      if (index === 130 && calls.filter((call) => call === 130).length === 1) throw Error();
      return answer(request);
    },
  };
  await expect(loaded.run(provider, { ...engine, modelSha256: 'd'.repeat(64) })).rejects.toThrow(
    'do not match',
  );
  expect(calls).toEqual([]);
  await loaded.run(provider, engine);
  expect(calls).toHaveLength(200);
  expect(calls).not.toContain(0);
  expect(loaded.rows[130]?.status).toBe('error');
  await loaded.run(provider, engine);
  expect(calls.at(-1)).toBe(130);
  expect(calls).toHaveLength(201);
  expect(loaded.rows.every((row) => row.status === 'ready')).toBe(true);
  expect(controller.getState().node.properties.C).toEqual(['Nondestructive annotation']);
  const changedKomi = new RecordController({ sgf: sgf.replace('6.5', '7.5') });
  const changedRules = new RecordController({ sgf: sgf.replace('Japanese', 'Chinese') });
  await expect(AnalysisReview.open(changedKomi, settings, file)).rejects.toThrow('does not match');
  await expect(AnalysisReview.open(changedRules, settings, file)).rejects.toThrow('does not match');
  const editedLimits = JSON.parse(file);
  editedLimits.limits.maxVisits--;
  await expect(
    AnalysisReview.open(controller, settings, JSON.stringify(editedLimits)),
  ).rejects.toThrow('does not match');
});

test('review keeps the selected variation and setup break, and replays exact saved candidates', async () => {
  const controller = new RecordController({
    sgf: '(;SZ[9]KM[6.5];B[aa]MN[7](;W[bb])(;W[cc]MN[7];AB[dd]PL[B];B[ee]))',
  });
  const branch = controller.getState().record.games[0]!.children[0]!.children[1]!;
  controller.goTo(branch.id);
  const review = new AnalysisReview(controller, settings);
  expect(review.branch.path).toEqual([0, 1, 0, 0]);
  expect(
    review.rows
      .map(({ nodeId, moveNumber, breakBefore }) => [nodeId, moveNumber, breakBefore])
      .slice(1, 4),
  ).toEqual([
    [controller.getState().record.games[0]!.children[0]!.id, 7, false],
    [branch.id, 7, false],
    [branch.children[0]!.id, 7, true],
  ]);
  const provider: AnalysisProvider = { id: 'fixture', analyze: async (request) => answer(request) };
  await review.run(provider);
  await expect(review.save()).rejects.toThrow('proven engine');
  await expect(review.run(provider, engine)).rejects.toThrow('do not match');
  const session = new AnalysisSession(controller, review.providerFor(2), settings);
  expect((await session.request(review.limits)).ok).toBe(true);
  expect(session.getState().result?.candidates[0]?.principalVariation).toEqual([null]);
  controller.goTo(branch.children[0]!.id);
  expect((await session.request(review.limits)).ok).toBe(false);
  session.dispose();
});

test('local progress can recover a job before its first result and remains separate from portable files', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[aa];W[bb])' });
  const review = new AnalysisReview(controller, settings, { maxVisits: 32 });
  const requests: AnalysisRequest[] = [];
  const provider: AnalysisProvider = {
    id: 'fixture-progress',
    analyze(request) {
      requests.push(request);
      return new Promise(() => {});
    },
  };
  const run = review.run(provider, engine);
  await until(() => requests.length === 2);
  const progress = await review.saveProgress();
  expect(JSON.parse(progress).schemaVersion).toBe('banora.analysis-review-progress/v1');
  await expect(AnalysisReview.open(controller, settings, progress)).rejects.toThrow();
  await expect(review.save()).rejects.toThrow();
  review.cancel();
  await run;
  const restored = await AnalysisReview.openProgress(controller, settings, progress);
  expect(restored.readyCount).toBe(0);
  expect(restored.running).toBe(false);
  expect(restored.limits.maxVisits).toBe(32);
  const calls: number[] = [];
  await restored.run(
    {
      id: provider.id,
      async analyze(request) {
        calls.push(request.context.moves.length);
        return answer(request);
      },
    },
    engine,
  );
  expect(calls).toEqual([0, 1, 2]);
  const portable = await restored.save();
  await expect(AnalysisReview.openProgress(controller, settings, portable)).rejects.toThrow();
  expect((await AnalysisReview.open(controller, settings, portable)).readyCount).toBe(3);
  const changed = new RecordController({ sgf: '(;SZ[9]KM[7.5];B[aa];W[bb])' });
  await expect(AnalysisReview.openProgress(changed, settings, progress)).rejects.toThrow();
});

test('export counts UTF-8 rule text without encoding every row or the entire archive', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9]RU[한국식];B[aa];W[bb])' });
  try {
    const review = new AnalysisReview(controller, settings);
    await review.run({ id: 'fixture', analyze: async (request) => answer(request) }, engine);
    const expected = await review.save();
    const encode = spyOn(TextEncoder.prototype, 'encode');
    try {
      const text = await review.save();
      expect(text).toBe(expected);
      const prefix = text.slice(0, text.indexOf(',"rows":[') + ',"rows":['.length);
      expect(prefix).toContain('한국식');
      expect(encode.mock.calls).toEqual([[prefix]]);
      const rows = text.slice(prefix.length);
      expect(Buffer.byteLength(prefix) + rows.length).toBe(Buffer.byteLength(text));
    } finally {
      encode.mockRestore();
    }
  } finally {
    controller.dispose();
  }
});

test('progress deltas reconstruct the v1 snapshot exactly and only emit newly terminal rows', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9];B[aa];W[bb];B[cc])' });
  try {
    const review = new AnalysisReview(controller, settings);
    const provider: AnalysisProvider = {
      id: 'delta-fixture',
      async analyze(request) {
        const count = request.context.moves.length;
        if (count === 1) throw new AnalysisError('unsupported', 'Fixture unavailable');
        if (count > 1) return new Promise(() => {});
        return answer(request);
      },
    };
    const running = review.run(provider, engine);
    await until(() => review.rows[0]?.status === 'ready' && review.rows[1]?.status === 'gap');
    review.cancel();
    await running;
    const baseline = await review.progressUpdate();
    expect(baseline.rows.map(({ index }) => index)).toEqual([0, 1]);
    const snapshot = JSON.parse(baseline.base!);
    const committed = new Set<number>();
    const apply = ({ index, text, bytesAdded }: (typeof baseline.rows)[number]) => {
      expect(
        Buffer.byteLength(text) - Buffer.byteLength(JSON.stringify(snapshot.rows[index])),
      ).toBe(bytesAdded);
      snapshot.rows[index] = JSON.parse(text);
      committed.add(index);
    };
    baseline.rows.forEach(apply);
    expect(JSON.stringify(snapshot)).toBe(await review.saveProgress());
    const resumed = await AnalysisReview.openProgress(
      controller,
      settings,
      JSON.stringify(snapshot),
    );
    const requests: number[] = [];
    await resumed.run(
      {
        id: provider.id,
        async analyze(request) {
          requests.push(request.context.moves.length);
          return answer(request);
        },
      },
      engine,
    );
    expect(requests).toEqual([2, 3]);
    const delta = await resumed.progressUpdate(committed);
    expect(delta.base).toBeUndefined();
    expect(delta.rows.map(({ index }) => index)).toEqual([2, 3]);
    delta.rows.forEach(apply);
    expect(JSON.stringify(snapshot)).toBe(await resumed.saveProgress());
    expect((await resumed.progressUpdate(committed)).rows).toEqual([]);
  } finally {
    controller.dispose();
  }
});

test('mistakes use the recorded move and the preceding player perspective across custom numbering', async () => {
  const controller = new RecordController({
    sgf: '(;SZ[9]KM[6.5];B[aa]MN[7];W[bb];B[cc];AB[dd]PL[W];W[ee])',
  });
  const review = new AnalysisReview(controller, settings);
  await review.run({
    id: 'fixture-loss',
    async analyze(request) {
      const result = answer(request, 90);
      const index = request.context.moves.length;
      const best = { ...result.candidates[0]!, scoreLeadBlack: 0 };
      if (index > 1) {
        return { ...result, candidates: [best] };
      }
      const move = { x: index, y: index };
      const actual = {
        ...best,
        move,
        rank: 1,
        principalVariation: [move],
        scoreLeadBlack: index ? 5 : -3,
      };
      return { ...result, candidates: [best, actual] };
    },
  });
  expect(
    review.moves.map(({ color, scoreLoss, alternative }) => [color, scoreLoss, alternative]),
  ).toEqual([
    ['black', 3, [null]],
    ['white', 5, [null]],
    ['black', null, undefined],
    ['white', null, undefined],
  ]);
  expect(review.comparisonAt(0)?.move).toBe(review.moves[0]);
  expect(review.comparisonAt(0)?.played?.rank).toBe(1);
  expect(review.comparisonAt(0)?.recommended).toMatchObject({ rank: 0, move: null });
  expect(review.comparisonAt(2)).toMatchObject({
    played: null,
    recommended: null,
    move: { unavailable: 'candidate-missing' },
  });
  expect(review.comparisonAt(3)).toBeNull();
  expect(review.comparisonAt(4)?.move).toBe(review.moves[3]);
  for (const index of [-1, 0.5, NaN, Infinity, 5]) expect(review.comparisonAt(index)).toBeNull();
  expect(review.mistakes(3)).toEqual([1, 0]);
  expect(review.mistakes(4)).toEqual([1]);
  const rootMove = new RecordController({ sgf: '(;SZ[9]B[aa])' });
  expect(new AnalysisReview(rootMove, settings).moves).toEqual([
    {
      color: 'black',
      moveNumber: 1,
      positionIndex: null,
      scoreLoss: null,
      unavailable: 'unsupported',
    },
  ]);
});

test('review snapshots only replace moves scored by newly received candidates', async () => {
  const review = new AnalysisReview(
    new RecordController({ sgf: '(;SZ[9];B[];W[];B[])' }),
    settings,
  );
  const initial = review.moves;
  expect(Object.isFrozen(initial)).toBe(true);
  let previous = initial;
  await review.run({ id: 'fixture', analyze: async (request) => answer(request) }, engine, () => {
    const current = review.moves;
    expect(review.moves).toBe(current);
    for (const [i, move] of current.entries()) {
      if (previous[i]?.scoreLoss === move.scoreLoss) expect(move).toBe(previous[i]);
    }
    previous = current;
  });
  expect(initial.map((move) => move.scoreLoss)).toEqual([null, null, null]);
  expect(review.moves.map((move) => move.alternative)).toEqual([[null], [null], [null]]);
});

test('selection intersects range, turn and priority, and resumes after scoped cancellation', async () => {
  const c = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[aa];W[bb];B[cc];W[dd])' });
  const review = new AnalysisReview(c, settings, { maxVisits: 32 });
  expect(
    review.plan({ from: 1, to: 4, color: 'black', indices: [4, 1, 2, 0], budget: 63 }),
  ).toEqual({ positions: [4], visits: 32, deferred: 1 });
  expect(review.plan({ budget: 31 }).positions).toEqual([]);
  for (const selection of [
    { indices: [0, 0] },
    { indices: [5] },
    { from: 2, to: 1 },
    { from: -1 },
    { budget: 0.1 },
  ])
    expect(() => review.plan(selection)).toThrow();
  const calls: number[] = [];
  const provider: AnalysisProvider = {
    id: 'fixture',
    async analyze(r) {
      calls.push(r.context.moves.length);
      return answer(r);
    },
  };
  await review.run(
    provider,
    engine,
    () => {
      if (review.readyCount === 1) review.cancel();
    },
    { indices: [4, 2, 0] },
  );
  expect(review.readyCount).toBe(1);
  const resumed = await AnalysisReview.openProgress(c, settings, await review.saveProgress());
  calls.length = 0;
  await resumed.run(provider, engine, undefined, { indices: [4, 2, 0] });
  expect(calls).toEqual([2, 0]);
  expect(resumed.rows.map((r) => r.status)).toEqual([
    'ready',
    'queued',
    'ready',
    'queued',
    'ready',
  ]);
  expect(resumed.rows[4]?.origin).toBe('file');
  c.dispose();
});

test('cache rebinds live results only for matching engine, rules, history, komi and limits', async () => {
  const cache = new AnalysisReviewCache();
  let calls = 0;
  const provider: AnalysisProvider = {
    id: 'fixture',
    async analyze(r) {
      calls++;
      return answer(r);
    },
  };
  const sgf = '(;SZ[9]KM[6.5];B[aa];W[bb];B[cc])';
  async function run(
    text = sgf,
    identity: typeof engine | undefined = engine,
    visits = 32,
    policy: AnalysisSettings = settings,
    unverified = false,
  ) {
    const c = new RecordController({ sgf: text });
    try {
      const review = new AnalysisReview(c, policy, { maxVisits: visits });
      await review.run(provider, unverified ? undefined : identity, undefined, {
        indices: [3],
        cache,
      });
      return review.rows[3]!;
    } finally {
      c.dispose();
    }
  }
  const live = await run();
  const cached = await run(sgf.replace('aa]', 'aa]C[annotation]'));
  expect(cached.origin).toBe('cache');
  expect(cached.result?.requestId).not.toBe(live.result?.requestId);
  expect(cached.result?.root).toEqual(live.result?.root);
  expect(calls).toBe(1);
  expect((await run(sgf.replace('6.5', '7.5'))).origin).toBe('live');
  expect((await run(sgf.replace('SZ', 'RU[Chinese]SZ'))).origin).toBe('live');
  expect((await run(sgf.replace('aa', 'cc').replace('B[cc])', 'B[aa])'))).origin).toBe('live');
  for (const field of ['modelSha256', 'configSha256', 'executableSha256'])
    expect((await run(sgf, { ...engine, [field]: 'e'.repeat(64) })).origin).toBe('live');
  expect((await run(sgf, engine, 64)).origin).toBe('live');
  const count = cache.size;
  expect((await run(sgf, engine, 32, settings, true)).origin).toBe('live');
  expect(cache.size).toBe(count);
  cache.clear();
  expect(cache.size).toBe(0);
  expect((await run()).origin).toBe('live');
});

test('clearing a cache discards pending writes and imported results never seed it', async () => {
  const c = new RecordController({ sgf: '(;SZ[9]KM[6.5])' });
  const cache = new AnalysisReviewCache();
  const first = new AnalysisReview(c, settings);
  const provider: AnalysisProvider = {
    id: 'fixture',
    async analyze(r) {
      cache.clear();
      return answer(r);
    },
  };
  await first.run(provider, engine, undefined, { cache });
  expect(cache.size).toBe(0);
  const loaded = await AnalysisReview.open(c, settings, await first.save());
  await loaded.run(provider, engine, undefined, { cache });
  expect(cache.size).toBe(0);
  c.dispose();
});

test('the session cache retains a full 512-position review with small answers', async () => {
  const moves = Array.from({ length: 511 }, (_, i) =>
    i % 2 === 0
      ? ';B[]'
      : ';W[' + String.fromCharCode(97 + (Math.floor(i / 2) % 19), 97 + Math.floor(i / 38)) + ']',
  ).join('');
  const controller = new RecordController({ sgf: '(;SZ[19]KM[6.5]' + moves + ')' });
  const cache = new AnalysisReviewCache();
  let calls = 0;
  const provider: AnalysisProvider = {
    id: 'fixture',
    async analyze(request) {
      calls++;
      return answer(request);
    },
  };
  try {
    const first = new AnalysisReview(controller, settings);
    expect(
      first.estimate(provider, engine, { cache, reuseBeforeBudget: true, budget: 256 }),
    ).toEqual({
      reused: 0,
      requests: 1,
      deferred: 511,
      visits: 256,
    });
    await first.run(provider, engine, undefined, { cache });
    expect(calls).toBe(512);
    const replay = new AnalysisReview(controller, settings);
    expect(replay.estimate(provider, engine, { cache }).reused).toBe(512);
    await replay.run(provider, engine, undefined, { cache });
    expect(replay.readyCount).toBe(512);
    expect(calls).toBe(512);
  } finally {
    controller.dispose();
  }
});

test('review cache bounds entries and evicts the least recently used answer', async () => {
  const c = new RecordController({ sgf: '(;SZ[9]KM[6.5])' });
  const cache = new AnalysisReviewCache();
  const provider: AnalysisProvider = {
    id: 'fixture',
    async analyze(r) {
      return answer(r);
    },
  };
  const visit = async (maxVisits: number) => {
    const review = new AnalysisReview(c, settings, { maxVisits });
    await review.run(provider, engine, undefined, { cache });
    return review.rows[0]?.origin;
  };
  for (let i = 16; i < 528; i++) await visit(i);
  expect(cache.size).toBe(512);
  expect(await visit(16)).toBe('cache');
  const forecast = new AnalysisReview(c, settings, { maxVisits: 17 });
  expect(forecast.estimate(provider, engine, { cache }).reused).toBe(1);
  expect(await visit(528)).toBe('live');
  expect(await visit(16)).toBe('cache');
  expect(await visit(17)).toBe('live');
  expect(cache.size).toBe(512);
  c.dispose();
});

test('live answers do not evict forecast hits midway through a full-cache run', async () => {
  const c = new RecordController({ sgf: '(;SZ[9]KM[6.5];B[aa];W[bb];B[cc])' });
  const cache = new AnalysisReviewCache();
  let calls = 0;
  const provider: AnalysisProvider = {
    id: 'fixture',
    async analyze(r) {
      calls++;
      return answer(r);
    },
  };
  const review = (maxVisits = 16) => new AnalysisReview(c, settings, { maxVisits });
  await review().run(provider, engine, undefined, { cache, indices: [3] });
  for (let i = 17; i < 528; i++)
    await review(i).run(provider, engine, undefined, { cache, indices: [0] });
  expect(cache.size).toBe(512);
  const run = review();
  expect(run.estimate(provider, engine, { cache }).reused).toBe(1);
  calls = 0;
  await run.run(provider, engine, undefined, { cache });
  expect(calls).toBe(3);
  expect(run.rows[3]?.origin).toBe('cache');
  c.dispose();
});

test('a fully disputed merge queues a fresh request and cannot export either answer', async () => {
  const left = DocumentSession.fromSgf('(;SZ[9])'),
    right = DocumentSession.open(left.createCheckpoint());
  const base = left.getSnapshot().revisionId;
  const policy = { scoring: getRuleProfile('japanese-territory').scoring };
  const archive = async (doc: DocumentSession, lead: number, visits = 16) => {
    doc.transact({
      baseRevision: base,
      transactionId: 'note' + lead,
      operations: [{ op: 'comment', text: String(lead) }],
    });
    const review = AnalysisReview.forRevision(doc.getSnapshot(), policy, { maxVisits: visits });
    await review.run({ id: 'fixture', analyze: async (request) => answer(request, lead) }, engine);
    return review.save();
  };
  const a = await archive(left, 1),
    b = await archive(right, 2);
  const preview = await left.previewMerge(await right.createDelta(base));
  const merged = preview.resolve({ [preview.conflicts[0]!.key]: 'local' });
  const id = merged.getSnapshot().revisionId;
  const result = await AnalysisReview.rebaseMerge(merged, id, a, b);
  expect(result.review.reuseDiagnostics[0]).toMatchObject({
    index: 0,
    outcome: 'conflict',
    sources: [{ status: 'matched' }, { status: 'matched' }],
  });
  expect(result.conflicts).toEqual([0]);
  expect(result.pending).toEqual([0]);
  expect(result.review.readyCount).toBe(0);
  await expect(result.review.save()).rejects.toThrow();
  const requests: AnalysisRequest[] = [];
  await result.review.run(
    {
      id: 'fixture',
      analyze: async (request) => {
        requests.push(request);
        return answer(request, 3);
      },
    },
    engine,
  );
  expect(requests).toHaveLength(1);
  expect(result.review.rows[0]!.result?.root.scoreLeadBlack).toBe(3);
  expect(result.review.reuseDiagnostics[0]!.outcome).toBe('conflict');
  const other = AnalysisReview.forRevision(right.getSnapshot(), policy, { maxVisits: 32 });
  await other.run({ id: 'fixture', analyze: async (request) => answer(request, 2) }, engine);
  const different = await AnalysisReview.rebaseMerge(merged, id, a, await other.save());
  expect(different.left).toEqual([0]);
  expect(different.conflicts).toEqual([]);
});

test('comparison follows the next row, keeps ties and never changes the v1 archive', async () => {
  const controller = new RecordController({ sgf: '(;SZ[19]KM[6.5];B[pi];W[])' });
  const review = new AnalysisReview(controller, settings);
  const initial = review.comparisonAt(0);
  expect(initial?.move.unavailable).toBe('incomplete');
  await review.run(
    {
      id: 'pair',
      async analyze(request) {
        const result = answer(request, 0);
        const candidate = result.candidates[0]!;
        const move = { x: 15, y: 8 };
        const best = { x: 16, y: 8 };
        return {
          ...result,
          candidates: request.context.moves.length
            ? [candidate]
            : [
                { ...candidate, move: best, principalVariation: [best] },
                { ...candidate, rank: 1, move, principalVariation: [move] },
              ],
        };
      },
    },
    engine,
  );
  const saved = await review.save();
  const pair = review.comparisonAt(0)!;
  expect(pair).not.toBe(initial);
  expect(review.comparisonAt(0)).toBe(pair);
  expect(pair.played).toMatchObject({ rank: 1, scoreLoss: 0 });
  expect(pair.recommended?.rank).toBe(0);
  expect(review.comparisonAt(1)?.played?.move).toBeNull();
  expect(review.comparisonAt(2)).toBeNull();
  expect(await review.save()).toBe(saved);
  const restored = await AnalysisReview.open(controller, settings, saved);
  expect(restored.comparisonAt(0)).toEqual(pair);
  controller.dispose();
});
