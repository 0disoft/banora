import { createStudyJobRunner } from './study-project-jobs.js';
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
    try {
      if (typeof Worker === 'undefined') {
        const value = await (this.#fallback ??= createStudyJobRunner())(job);
        signal.throwIfAborted();
        return value as StudyJobOutputs[Kind];
      }
      const worker = (this.#worker ??= new Worker(
        new URL('./study-project-worker.ts', import.meta.url),
        { type: 'module' },
      ));
      return await new Promise<StudyJobOutputs[Kind]>((resolve, reject) => {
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
          ({ data }: MessageEvent<StudyJobReply>) => {
            if (data.ok) resolve(data.value as StudyJobOutputs[Kind]);
            else reject(Error('Study project could not be prepared'));
          },
          options,
        );
        worker.postMessage(job);
      });
    } catch (error) {
      this.close();
      throw error;
    } finally {
      this.#busy = false;
      listeners.abort();
    }
  }

  close() {
    this.#worker?.terminate();
    this.#worker = undefined;
    this.#fallback = undefined;
  }
}
