import { prepareStudyJob } from './study-project-jobs.js';
import type {
  StudyJob,
  StudyJobInputs,
  StudyJobOutputs,
  StudyJobReply,
} from './study-project-jobs.js';

export async function runStudyJob<Kind extends keyof StudyJobInputs>(
  job: StudyJob & { kind: Kind },
  signal: AbortSignal,
): Promise<StudyJobOutputs[Kind]> {
  signal.throwIfAborted();
  if (typeof Worker === 'undefined') {
    const value = await prepareStudyJob(job);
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
      worker.addEventListener(
        'message',
        ({ data }: MessageEvent<StudyJobReply>) => {
          if (data.ok) resolve(data.value as StudyJobOutputs[Kind]);
          else fail();
        },
        { once: true },
      );
      worker.postMessage(job, job.kind === 'open' ? [job.input] : []);
    });
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel);
    worker.terminate();
  }
}
