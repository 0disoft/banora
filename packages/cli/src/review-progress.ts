import { stat } from 'node:fs/promises';
import { ANALYSIS_REVIEW_LIMITS, AnalysisReview } from '@0disoft/banora/analysis';
import type { AnalysisEngineIdentity, AnalysisSettings } from '@0disoft/banora/analysis';
import type { RecordController } from '@0disoft/banora/controller';
import { CliError, json, readInput, saveOutput } from './io.js';
import type { ReviewJob } from './review-manifest.js';

const schemaVersion = 'banora.review-batch-checkpoint/v1';
const progressLimit = ANALYSIS_REVIEW_LIMITS.bytes + 1024;
const writeInterval = 500;

export class ReviewProgressError extends Error {}

export async function hasFile(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw new CliError('output', 'Could not inspect the output path.');
  }
}

export async function openReviewProgress(
  job: ReviewJob,
  key: string,
  controller: RecordController,
  settings: AnalysisSettings,
  fresh: AnalysisReview,
  engine: AnalysisEngineIdentity,
) {
  if (!(await hasFile(job.progress))) return { review: fresh, existed: false };
  try {
    const saved = json(await readInput(job.progress, progressLimit)) as {
      schemaVersion?: unknown;
      key?: unknown;
      progress?: unknown;
    };
    if (!saved || saved.schemaVersion !== schemaVersion || saved.key !== key) throw Error();
    const review = await AnalysisReview.openProgress(
      controller,
      settings,
      JSON.stringify(saved.progress),
    );
    for (const [actual, expected] of [
      [review.branch, fresh.branch],
      [review.limits, fresh.limits],
      [review.engine, engine],
    ])
      if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error();
    return { review, existed: true };
  } catch {
    throw new ReviewProgressError(
      'Saved progress does not match the source, branch, engine or settings.',
    );
  }
}

export function reviewCheckpoint(
  job: ReviewJob,
  key: string,
  review: AnalysisReview,
  protectedPaths: readonly string[],
  existed: boolean,
  verifyEngine: () => unknown,
) {
  let overwrite = existed;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> | undefined;
  let failure: { error: unknown } | undefined;
  let changed = false;
  let finished = false;
  const save = async () => {
    const body = await review.saveProgress();
    verifyEngine();
    const header = JSON.stringify({ schemaVersion, key });
    await saveOutput(
      job.progress,
      `${header.slice(0, -1)},"progress":${body}}\n`,
      protectedPaths,
      overwrite,
    );
    overwrite = true;
  };
  function schedule() {
    if (timer || writing || finished || failure) return;
    timer = setTimeout(() => {
      timer = undefined;
      changed = false;
      writing = save()
        .catch((error: unknown) => {
          failure = { error };
          review.cancel();
        })
        .finally(() => {
          writing = undefined;
          if (changed) schedule();
        });
    }, writeInterval);
  }
  return {
    notify() {
      changed = true;
      schedule();
    },
    async finish() {
      finished = true;
      clearTimeout(timer);
      await writing;
      if (failure) throw failure.error;
      await save();
    },
  };
}
