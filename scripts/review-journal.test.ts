import { expect, spyOn, test } from 'bun:test';
import { AnalysisReview } from '@0disoft/banora/analysis';
import { RecordController } from '@0disoft/banora/controller';
import { DraftError, DraftStore } from '../examples/studio/draft-store.js';
import { ReviewJournal } from '../examples/studio/review-journal.js';
import type { ReviewLease } from '../examples/studio/review-journal.js';

test('the review journal reports saved only when the newer queued results have committed', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9];B[aa])' });
  const settings = { profile: 'japanese-territory' } as const;
  const review = new AnalysisReview(controller, settings);
  const lease: ReviewLease = {
    source: {
      id: 'review',
      filename: 'review.sgf',
      checkpoint: controller.createCheckpoint(),
      settings,
    },
    revision: undefined,
  };
  const notices: string[] = [];
  const journal = new ReviewJournal((_lease, notice) => notices.push(notice));
  const firstStarted = Promise.withResolvers<void>();
  const secondStarted = Promise.withResolvers<void>();
  const first = Promise.withResolvers<string>();
  const second = Promise.withResolvers<string>();
  const saves = spyOn(DraftStore.prototype, 'saveReviewJob')
    .mockImplementationOnce(() => {
      firstStarted.resolve();
      return first.promise;
    })
    .mockImplementationOnce(() => {
      secondStarted.resolve();
      return second.promise;
    });
  const update = spyOn(review, 'progressUpdate')
    .mockResolvedValueOnce({ base: '{}', rows: [] })
    .mockResolvedValueOnce({ rows: [{ index: 0, text: '{}', bytesAdded: 0 }] });
  try {
    journal.schedule(lease, review);
    const drained = journal.flush();
    await firstStarted.promise;
    journal.schedule(lease, review);
    first.resolve('first');
    await secondStarted.promise;
    expect(notices).toEqual([]);
    second.resolve('second');
    await drained;
    expect(notices).toEqual(['saved']);
    expect(lease.revision).toBe('second');
    expect(lease.committed).toEqual(new Set([0]));
  } finally {
    first.resolve('first');
    second.resolve('second');
    await journal.flush();
    journal.close();
    update.mockRestore();
    saves.mockRestore();
    controller.dispose();
  }
});

test('quota failure preserves the last revision and retries only uncommitted review rows', async () => {
  const controller = new RecordController({ sgf: '(;SZ[9];B[aa];W[bb])' });
  const settings = { profile: 'japanese-territory' } as const;
  const review = new AnalysisReview(controller, settings);
  const lease: ReviewLease = {
    source: {
      id: 'retry',
      filename: 'retry.sgf',
      checkpoint: controller.createCheckpoint(),
      settings,
    },
    revision: 'previous',
    committed: new Set([0]),
  };
  const notices: string[] = [];
  const journal = new ReviewJournal((_lease, notice) => notices.push(notice));
  const saves = spyOn(DraftStore.prototype, 'saveReviewJob')
    .mockRejectedValueOnce(new DraftError('quota'))
    .mockResolvedValue('next');
  try {
    await review.run(
      {
        id: 'fixture',
        analyze: async (request) => ({
          requestId: request.id,
          contextKey: request.context.key,
          root: { winProbabilityBlack: 0.5, scoreLeadBlack: 0, visits: 16 },
          candidates: [],
        }),
      },
      {
        engine: 'KataGo',
        executableSha256: 'a'.repeat(64),
        modelSha256: 'b'.repeat(64),
        configSha256: 'c'.repeat(64),
      },
    );
    const delta = await review.progressUpdate(new Set([0]));
    expect(delta.rows.map(({ index }) => index)).toEqual([1, 2]);
    expect(delta.base).toBeUndefined();

    journal.schedule(lease, review);
    await journal.flush();
    expect(notices).toEqual(['failed']);
    expect(lease.revision).toBe('previous');
    expect(lease.committed).toEqual(new Set([0]));

    journal.schedule(lease, review);
    await journal.flush();
    expect(saves.mock.calls).toEqual([
      [lease.source, 1, delta, 'previous'],
      [lease.source, 1, delta, 'previous'],
    ]);
    expect(notices).toEqual(['failed', 'saved']);
    expect(lease.revision).toBe('next');
    expect(lease.committed).toEqual(new Set([0, 1, 2]));

    journal.schedule(lease, review);
    await journal.flush();
    expect(saves).toHaveBeenCalledTimes(2);
  } finally {
    journal.close();
    saves.mockRestore();
    controller.dispose();
  }
});
