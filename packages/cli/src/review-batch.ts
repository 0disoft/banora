import { createHash } from 'node:crypto';
import {
  AnalysisReviewCache,
  AnalysisReview,
  ANALYSIS_REVIEW_LIMITS,
} from '@0disoft/banora/analysis';
import type { AnalysisEngineIdentity } from '@0disoft/banora/analysis';
import { RecordController } from '@0disoft/banora/controller';
import { getRuleProfile } from '@0disoft/banora/rules';
import { DEFAULT_SGF_LIMITS } from '@0disoft/banora/sgf';
import { CliError, readInput, saveOutput } from './io.js';
import { EngineFileError, inspectKataGoFiles } from './katago-host/identity.js';
import { createReviewEngine, ReviewEngineError } from './review-engine.js';
import { readReviewManifest } from './review-manifest.js';
import type { ReviewJob } from './review-manifest.js';
import {
  hasFile,
  openReviewProgress,
  reviewCheckpoint,
  ReviewProgressError,
} from './review-progress.js';

type Issue = {
  code: 'input' | 'output' | 'engine' | 'resume-mismatch' | 'incomplete' | 'interrupted';
  message: string;
};
type Result = { id: string; output: string; progress: string } & (
  | { ok: true; status: 'published' | 'reused'; positions: number; reusedPositions: number }
  | { ok: false; issue: Issue }
);

function jobIssue(error: unknown, signal: AbortSignal): Issue {
  if (signal.aborted) return { code: 'interrupted', message: 'Review batch was interrupted.' };
  if (error instanceof ReviewProgressError)
    return { code: 'resume-mismatch', message: error.message };
  if (error instanceof ReviewEngineError || error instanceof EngineFileError)
    return { code: 'engine', message: error.message };
  if (error instanceof CliError)
    return { code: error.code === 'output' ? 'output' : 'input', message: error.message };
  return {
    code: 'incomplete',
    message: 'Review could not be completed; check the saved progress.',
  };
}

const complete = (review: AnalysisReview) =>
  review.readyCount > 0 &&
  review.rows.every(({ status }) => status === 'ready' || status === 'gap');

function prepareRecord(bytes: Uint8Array, job: ReviewJob) {
  let controller: RecordController | undefined;
  try {
    controller = new RecordController({ sgf: bytes });
    const root = controller.getState().record.games[job.branch.gameIndex];
    if (!root || !controller.goTo(root.id).ok) throw Error();
    const { rules } = controller.getState().position;
    // Match the scoring policy used when this game is opened in Studio's review panel.
    const profile = rules.passStones
      ? 'aga-area'
      : rules.suicide === 'allow'
        ? 'tromp-taylor'
        : 'japanese-territory';
    const settings = { scoring: getRuleProfile(profile).scoring };
    return {
      controller,
      settings,
      fresh: new AnalysisReview(controller, settings, job.limits, job.branch),
    };
  } catch {
    controller?.dispose();
    throw new CliError('input', 'SGF or review branch is invalid or exceeds its limits.');
  }
}

async function runJob(
  job: ReviewJob,
  identity: AnalysisEngineIdentity,
  hostKey: string,
  verify: () => unknown,
  connect: ReturnType<typeof createReviewEngine>['connect'],
  inputs: readonly string[],
  force: boolean,
  signal: AbortSignal,
  cache: AnalysisReviewCache | undefined,
): Promise<Result> {
  const row = { id: job.id, output: job.output, progress: job.progress };
  const bytes = await readInput(job.input, DEFAULT_SGF_LIMITS.maxBytes);
  signal.throwIfAborted();
  const { controller, settings, fresh } = prepareRecord(bytes, job);
  try {
    const key = createHash('sha256')
      .update(JSON.stringify([hostKey, identity, settings, fresh.branch, fresh.limits]))
      .update(bytes)
      .digest('hex');
    const { review, existed } = await openReviewProgress(
      job,
      key,
      controller,
      settings,
      fresh,
      identity,
    );
    const reusedPositions = review.readyCount;
    const outputExists = await hasFile(job.output);
    if (outputExists && !force && !complete(review))
      throw new CliError('output', 'Output already exists; use a new path or --force.');
    if (!complete(review)) {
      const engine = await connect(signal);
      const stop = AbortSignal.any([signal, engine.health]);
      stop.throwIfAborted();
      const cancel = () => review.cancel();
      const checkpoint = reviewCheckpoint(
        job,
        key,
        review,
        [...inputs, job.output],
        existed,
        verify,
      );
      stop.addEventListener('abort', cancel, { once: true });
      try {
        await review.run(engine.provider, identity, checkpoint.notify, { cache });
      } finally {
        stop.removeEventListener('abort', cancel);
        await checkpoint.finish();
      }
      stop.throwIfAborted();
    }
    if (!complete(review))
      return {
        ...row,
        ok: false,
        issue: {
          code: 'incomplete',
          message: 'Some positions failed or none could be reviewed. Progress was saved.',
        },
      };
    const archive = (await review.save()) + '\n';
    signal.throwIfAborted();
    verify();
    const result = {
      ...row,
      ok: true as const,
      positions: review.readyCount,
      reusedPositions: reusedPositions + review.rows.filter((row) => row.origin === 'cache').length,
    };
    if (outputExists) {
      const existing = await readInput(job.output, ANALYSIS_REVIEW_LIMITS.bytes + 1).catch(
        () => undefined,
      );
      if (existing?.equals(Buffer.from(archive))) return { ...result, status: 'reused' };
    }
    // Recheck cancellation after comparing an earlier output and before publication.
    signal.throwIfAborted();
    verify();
    await saveOutput(job.output, archive, [...inputs, job.progress], force);
    return { ...result, status: 'published' };
  } finally {
    controller.dispose();
  }
}

export async function reviewBatchCommand(
  path: string | boolean | undefined,
  force: boolean,
  reuse = false,
) {
  const cache = reuse ? new AnalysisReviewCache() : undefined;
  const manifest = await readReviewManifest(path);
  const task = new AbortController();
  const signal = task.signal;
  const interrupt = () => task.abort(Error('Review batch was interrupted.'));
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  const results: Result[] = [];
  let shutdown: Issue | undefined;
  try {
    const checked = await inspectKataGoFiles(manifest.engine);
    const host = createReviewEngine(manifest.engine, checked.identity);
    const hostKey = JSON.stringify(manifest.engine);
    try {
      for (const job of manifest.jobs) {
        try {
          signal.throwIfAborted();
          results.push(
            await runJob(
              job,
              checked.identity(),
              hostKey,
              checked.identity,
              host.connect,
              manifest.inputs,
              force,
              signal,
              cache,
            ),
          );
        } catch (error) {
          results.push({
            id: job.id,
            output: job.output,
            progress: job.progress,
            ok: false,
            issue: jobIssue(error, signal),
          });
        }
      }
    } finally {
      try {
        await host.stop();
      } catch (error) {
        shutdown = jobIssue(error, signal);
      }
    }
  } finally {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
  }
  const ok = !shutdown && !signal.aborted && results.every((row) => row.ok);
  if (!ok) process.exitCode = 3;
  return {
    schemaVersion: 'banora.cli/v1',
    kind: 'review-batch',
    ok,
    interrupted: signal.aborted,
    jobs: results,
    ...(shutdown && { issue: shutdown }),
  };
}
