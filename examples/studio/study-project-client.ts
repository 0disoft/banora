import { prepareStudyJob } from './study-project-jobs.js';
import type {
  StudyJob,
  StudyJobInputs,
  StudyJobOutputs,
  StudyJobReply,
} from './study-project-jobs.js';
import type { RecordController } from '@0disoft/banora/controller';
import type { RecordCheckpoint } from '@0disoft/banora/checkpoint';

export async function runStudyJob<Kind extends keyof StudyJobInputs>(
  job: StudyJob & { kind: Kind },
  signal: AbortSignal,
  onCheckpoint?: (checkpoint: RecordCheckpoint) => void,
): Promise<StudyJobOutputs[Kind]> {
  signal.throwIfAborted();
  if (typeof Worker === 'undefined') {
    const value = await prepareStudyJob(job, onCheckpoint);
    signal.throwIfAborted();
    return value as StudyJobOutputs[Kind];
  }
  const worker = new Worker(new URL('./study-project-worker.ts', import.meta.url), {
    type: 'module',
  });
  let cancel: (() => void) | undefined;
  try {
    return await new Promise<StudyJobOutputs[Kind]>((resolve, reject) => {
      const fail = () => reject(Error('Study project worker failed'));
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      worker.addEventListener('error', fail, { once: true });
      worker.addEventListener('messageerror', fail, { once: true });
      worker.addEventListener('message', ({ data }: MessageEvent<StudyJobReply>) => {
        if ('checkpoint' in data) onCheckpoint?.(data.checkpoint);
        else if (data.ok) resolve(data.value as StudyJobOutputs[Kind]);
        else fail();
      });
      worker.postMessage(job, job.kind === 'open' ? [job.input] : []);
    });
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel);
    worker.terminate();
  }
}

/** Prepare the board and validate attachments concurrently, then require both results. */
export async function prepareStudyOpen(
  bytes: ArrayBuffer,
  controller: RecordController,
  signal: AbortSignal,
) {
  const remaining = new AbortController();
  const scopedSignal = AbortSignal.any([signal, remaining.signal]);
  let preparing: ReturnType<RecordController['prepareCheckpointAsync']> | undefined;
  try {
    const study = await runStudyJob({ kind: 'open', input: bytes }, scopedSignal, (checkpoint) => {
      preparing = controller.prepareCheckpointAsync(checkpoint, { signal: scopedSignal });
      // Attachment validation can fail or outlive the checkpoint preparation.
      void preparing.catch(() => {});
    });
    const prepared = await preparing;
    if (!prepared?.ok) throw Error('Invalid study checkpoint');
    return { ...study, preview: prepared.preview };
  } finally {
    remaining.abort();
  }
}
