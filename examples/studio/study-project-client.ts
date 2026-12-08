import { createStudyJobRunner } from './study-project-jobs.js';
import type { CourseCheckIssue } from '@0disoft/banora/course';
import type {
  StudyJob,
  StudyJobInputs,
  StudyJobOutputs,
  StudyJobReply,
} from './study-project-jobs.js';

export class StudyCourseInputError extends Error {
  constructor(readonly issue: CourseCheckIssue) {
    super('Invalid course input');
  }
}

export async function runStudyJob<Kind extends keyof StudyJobInputs>(
  job: StudyJob & { kind: Kind },
  signal: AbortSignal,
): Promise<StudyJobOutputs[Kind]> {
  const client = new StudyJobClient();
  try {
    return await client.run<Kind>(job, signal);
  } finally {
    client.close();
  }
}

/** Owns a single worker with at most one request in flight. */
export class StudyJobClient {
  #worker?: Worker;
  #fallback?: ReturnType<typeof createStudyJobRunner>;
  #busy = false;

  async run<Kind extends keyof StudyJobInputs>(
    job: StudyJob & { kind: Kind },
    signal: AbortSignal,
  ): Promise<StudyJobOutputs[Kind]> {
    signal.throwIfAborted();
    if (this.#busy) throw Error('Study worker is busy');
    this.#busy = true;
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let reply: StudyJobReply;
    try {
      if (typeof Worker === 'undefined') {
        reply = await (this.#fallback ??= createStudyJobRunner())(job);
      } else {
        const worker = (this.#worker ??= new Worker(
          new URL('./study-project-worker.ts', import.meta.url),
          { type: 'module' },
        ));
        reply = await new Promise<StudyJobReply>((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), options);
          worker.addEventListener(
            'error',
            () => reject(Error('Study project worker failed')),
            options,
          );
          worker.addEventListener(
            'messageerror',
            () => reject(Error('Invalid study worker reply')),
            options,
          );
          worker.addEventListener(
            'message',
            ({ data }: MessageEvent<StudyJobReply>) => resolve(data),
            options,
          );
          worker.postMessage(job);
        });
      }
      signal.throwIfAborted();
      if (reply?.ok === true) return reply.value as StudyJobOutputs[Kind];
      if (reply?.ok !== false || !reply.issue) throw Error('Study project could not be prepared');
    } catch (error) {
      this.close();
      throw error;
    } finally {
      this.#busy = false;
      listeners.abort();
    }
    throw new StudyCourseInputError(reply.issue);
  }

  close() {
    this.#worker?.terminate();
    this.#worker = undefined;
    this.#fallback = undefined;
  }
}
