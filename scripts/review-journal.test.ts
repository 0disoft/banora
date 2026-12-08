import { expect, spyOn, test } from 'bun:test';
import { AnalysisReview } from '@0disoft/banora/analysis';
import { RecordController } from '@0disoft/banora/controller';
import { DraftStore } from '../examples/studio/draft-store.js';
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
